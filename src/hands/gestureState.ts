import { HAND_CAMERA, HAND_GESTURES as thresholds } from './config';
import { MosaicGestures, type MosaicAction, type MosaicGestureMode } from './mosaicGesture';
import type { DetectedHand, HandPreview, PhysicalHand, Point, SpinDirection } from './types';

type ScenePose = 'neutral' | 'open' | 'fist';
export type MosaicFeedback = 'show-hand' | 'one-hand-only' | 'form-v' | 'holding-v' | 'release-v';

export type HandControls = {
  nebula: boolean;
  spin: SpinDirection;
  pinched: boolean;
  tilt: { x: number; y: number } | null;
  mosaicAction?: MosaicAction;
  mosaicFeedback?: MosaicFeedback;
};

export type GestureFrame = {
  controls: HandControls;
  hands: HandPreview[];
  sceneHand: PhysicalHand | null;
  photoHand: PhysicalHand | null;
  pose: ScenePose;
  pinchPose: boolean;
  mode: 'none' | 'single' | 'dual';
};

const FINGERTIPS = [8, 12, 16, 20];
const PALM_LANDMARKS = [0, 5, 9, 13, 17];
const FRAME_INTERVAL = 1000 / HAND_CAMERA.frameRate;
const clampTilt = (value: number) => Math.max(-1, Math.min(1, value));

function palmCenter(points: readonly Point[]) {
  let x = 0;
  let y = 0;
  for (const index of PALM_LANDMARKS) {
    x += points[index].x;
    y += points[index].y;
  }
  return { x: x / PALM_LANDMARKS.length, y: y / PALM_LANDMARKS.length };
}

function distance(a: Point, b: Point, aspect: number) {
  // MediaPipe normalizes x and z by image width and y by image height.
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y, (a.z - b.z) * aspect);
}

class Confirmed<T> {
  private pending: T | undefined;
  private since = 0;

  constructor(public value: T, private readonly confirmMs = thresholds.confirmMs) {}

  observe(next: T, at: number) {
    if (next === this.value) {
      this.cancel();
    } else if (this.pending !== next) {
      this.pending = next;
      this.since = at;
    } else if (at - this.since >= this.confirmMs) {
      this.reset(next);
    }
  }

  cancel() {
    this.pending = undefined;
  }

  reset(next: T) {
    this.value = next;
    this.cancel();
  }
}

type Observation = DetectedHand & { palm: ReturnType<typeof palmCenter> };

class HandTrack {
  readonly side = new Confirmed<PhysicalHand | null>(null, thresholds.identityConfirmMs);
  readonly landmarks: Point[];
  palm: ReturnType<typeof palmCenter>;
  rawPalm: ReturnType<typeof palmCenter>;
  lastSeen: number;
  observedSide: PhysicalHand | null = null;

  constructor(sample: Observation, at: number) {
    this.landmarks = sample.landmarks.map(point => ({ ...point }));
    this.palm = sample.palm;
    this.rawPalm = sample.palm;
    this.lastSeen = at;
    this.label(sample, at);
  }

  observe(sample: Observation, at: number) {
    const gap = at - this.lastSeen;
    const alpha = 1 - (1 - thresholds.emaAlpha) ** (gap / FRAME_INTERVAL);
    for (let i = 0; i < this.landmarks.length; i++) {
      const point = this.landmarks[i];
      const next = sample.landmarks[i];
      point.x += (next.x - point.x) * alpha;
      point.y += (next.y - point.y) * alpha;
      point.z += (next.z - point.z) * alpha;
    }
    this.palm = palmCenter(this.landmarks);
    this.rawPalm = sample.palm;
    this.lastSeen = at;
    if (gap > thresholds.lostMs) this.side.cancel();
    this.label(sample, at);
  }

  private label(sample: Observation, at: number) {
    if (sample.score >= 0.66 && sample.side !== null) {
      this.observedSide = sample.side;
      this.side.observe(sample.side, at);
    } else {
      this.side.cancel();
    }
  }

  ratios(aspect: number) {
    const points = this.landmarks;
    const palmSize = distance(points[0], points[9], aspect);
    if (palmSize < 0.015) return undefined;
    const extension = FINGERTIPS.reduce((sum, tip) => sum + distance(points[tip], points[0], aspect), 0);
    return {
      palmSize,
      pinch: distance(points[4], points[8], aspect) / palmSize,
      extension: extension / (FINGERTIPS.length * palmSize),
    };
  }
}

class PalmSteering {
  private readonly heading = new Confirmed<SpinDirection>(0);
  private reference: number | undefined;
  private at = 0;

  get direction() {
    return this.heading.value;
  }

  observe(position: number, palmSize: number, at: number) {
    if (this.reference === undefined) this.reference = position;
    const shift = (position - this.reference) / palmSize;
    const direction = Math.abs(shift) >= thresholds.swipeDeadZone ? (shift < 0 ? -1 : 1) : 0;
    const previous = this.heading.value;
    if (direction && direction !== previous) {
      this.heading.observe(direction, at);
      if (this.heading.value !== previous) this.reference = position;
    } else {
      this.heading.cancel();
      const alpha = direction ? 1 : 1 - Math.exp(-(at - this.at) / 340);
      this.reference += (position - this.reference) * alpha;
    }
    this.at = at;
  }

  rebase() {
    this.reference = undefined;
    this.heading.cancel();
  }

  reset() {
    this.heading.reset(0);
    this.rebase();
  }
}

export class GestureState {
  private tracks: HandTrack[] = [];
  private readonly twoHands = new Confirmed(false, thresholds.identityConfirmMs);
  private readonly pose = new Confirmed<ScenePose>('neutral');
  private readonly pinch = new Confirmed(false);
  private readonly steering = new PalmSteering();
  private readonly mosaic = new MosaicGestures();
  private sceneTrack: HandTrack | undefined;
  private photoTrack: HandTrack | undefined;
  private pinchActive = false;
  private drawArmed = true;
  private pinchOrigin: ReturnType<typeof palmCenter> | undefined;
  private lastDraw = -Infinity;
  private lastFrame = -Infinity;

  reset(newSession = false) {
    if (newSession) {
      this.drawArmed = true;
      this.lastDraw = -Infinity;
    }
    this.tracks = [];
    this.sceneTrack = undefined;
    this.photoTrack = undefined;
    this.pinchActive = false;
    this.pinchOrigin = undefined;
    this.twoHands.reset(false);
    this.pose.reset('neutral');
    this.pinch.reset(!this.drawArmed);
    this.steering.reset();
    this.mosaic.reset(newSession);
    this.lastFrame = -Infinity;
  }

  update(
    detections: readonly DetectedHand[], at: number, aspect: number, sourceMirrored: boolean,
    mosaicMode: MosaicGestureMode = 'empty',
  ): GestureFrame {
    const previousFrame = this.lastFrame;
    const gap = at - previousFrame;
    if (gap > thresholds.staleFrameMs) this.reset();
    else if (gap > thresholds.lostMs) {
      this.twoHands.cancel();
      this.pose.cancel();
      this.pinch.cancel();
      this.steering.rebase();
    }
    this.lastFrame = at;
    this.match(detections, at, aspect, sourceMirrored, previousFrame);

    if (this.tracks.length < 2) this.twoHands.reset(false);
    else if (this.tracks.every(track => track.lastSeen === at)) this.twoHands.observe(true, at);
    else this.twoHands.cancel();
    const priorShared = this.sceneTrack && this.sceneTrack === this.photoTrack && this.tracks.includes(this.sceneTrack)
      ? this.sceneTrack : undefined;
    const shared = this.tracks.length === 1 ? this.tracks[0] : this.twoHands.value ? undefined : priorShared;
    const single = shared !== undefined;
    const scene = shared ?? this.find('Right', this.sceneTrack);
    const photo = shared ?? this.find('Left', this.photoTrack);
    if (scene !== this.sceneTrack) {
      this.sceneTrack = scene;
      this.pose.reset('neutral');
      this.steering.reset();
    }
    if (photo !== this.photoTrack) {
      this.photoTrack = photo;
      this.pinch.reset(!this.drawArmed);
      this.pinchActive = false;
      this.pinchOrigin = undefined;
    }

    const sceneRatios = scene?.lastSeen === at ? scene.ratios(aspect) : undefined;
    const seesTwoHands = detections.length > 1 || this.tracks.length > 1;
    const mosaicHand = mosaicMode !== 'empty' && single && detections.length === 1 && !seesTwoHands
      && scene && sceneRatios ? { track: scene, landmarks: scene.landmarks, ...sceneRatios } : undefined;
    const mosaic = this.mosaic.update(mosaicMode, mosaicHand, at, aspect);
    const vReservesPinch = mosaicMode === 'ready' && mosaic.reservesPalm;
    let mosaicFeedback: MosaicFeedback | undefined;
    if (mosaicMode === 'ready') {
      if (seesTwoHands) mosaicFeedback = 'one-hand-only';
      else if (!mosaicHand) mosaicFeedback = 'show-hand';
      else if (mosaic.awaitingRelease) mosaicFeedback = 'release-v';
      else mosaicFeedback = mosaic.reservesPalm ? 'holding-v' : 'form-v';
    }

    const photoRatios = photo?.lastSeen === at ? photo.ratios(aspect) : undefined;
    const singleFist = single && photoRatios !== undefined && photoRatios.extension <= thresholds.fist;
    let pinchCandidate = this.pinch.value;
    if (photo && photoRatios) {
      pinchCandidate = !vReservesPinch && (this.pinch.value
        ? photoRatios.pinch <= thresholds.pinchOut
        : photoRatios.pinch < thresholds.pinchIn && !singleFist);
      this.pinch.observe(pinchCandidate, at);
      if (!this.pinch.value) {
        this.pinchActive = false;
        this.drawArmed = true;
      } else if (this.drawArmed && pinchCandidate && at - this.lastDraw >= thresholds.photoCooldownMs) {
        this.pinchActive = true;
        this.drawArmed = false;
        this.lastDraw = at;
        this.pinchOrigin = photo.palm;
      }
    } else {
      this.pinch.cancel();
    }

    // Pinching reserves the shared hand's motion for the photo. A full fist still gathers the tree.
    const pinchingSharedHand = single && (pinchCandidate || this.pinch.value);
    if (scene && sceneRatios && !mosaic.reservesPalm && (!pinchingSharedHand || sceneRatios.extension <= thresholds.fist)) {
      const { extension, pinch, palmSize } = sceneRatios;
      let pose = this.pose.value;
      if (extension <= thresholds.fist) pose = 'fist';
      else if (extension >= thresholds.open && pinch > thresholds.pinchOut) pose = 'open';
      this.pose.observe(pose, at);
      if (this.pose.value === 'fist') this.steering.reset();
      else if (this.pose.value === 'open' && pose === 'open' && pinch > thresholds.pinchOut) {
        this.steering.observe(scene.palm.x * aspect, palmSize, at);
      } else {
        this.steering.rebase();
      }
    } else {
      this.pose.cancel();
      this.steering.rebase();
    }

    const nebula = this.pose.value === 'open';
    let tilt = null;
    if (photo && photoRatios && this.pinchActive && this.pinchOrigin) {
      const size = photoRatios.palmSize;
      tilt = {
        x: clampTilt((photo.palm.x - this.pinchOrigin.x) * aspect / size),
        y: clampTilt((photo.palm.y - this.pinchOrigin.y) / size),
      };
    }
    return {
      controls: {
        nebula,
        spin: nebula && !pinchingSharedHand ? this.steering.direction : 0,
        pinched: this.pinchActive,
        tilt,
        ...(mosaic.action ? { mosaicAction: mosaic.action } : {}),
        ...(mosaicFeedback ? { mosaicFeedback } : {}),
      },
      hands: this.tracks.filter(track => track.lastSeen === at).map(track => ({
        landmarks: track.landmarks, side: track.side.value,
      })),
      sceneHand: scene?.side.value ?? null,
      photoHand: photo?.side.value ?? null,
      pose: this.pose.value,
      pinchPose: this.pinch.value,
      mode: single ? 'single' : this.tracks.length ? 'dual' : 'none',
    };
  }

  private find(side: PhysicalHand, previous: HandTrack | undefined) {
    if (previous?.side.value === side && this.tracks.includes(previous)) return previous;
    return this.tracks.find(track => track.side.value === side);
  }

  private match(
    detections: readonly DetectedHand[], at: number, aspect: number, sourceMirrored: boolean, previousFrame: number,
  ) {
    const fresh = this.tracks.filter(track => at - track.lastSeen < thresholds.lostMs || track.lastSeen === previousFrame);
    const observations = detections.slice(0, 2).flatMap((detection): Observation[] => {
      if (detection.landmarks.length !== 21) return [];
      const landmarks = detection.landmarks.map(point => ({
        x: sourceMirrored ? point.x : 1 - point.x, y: point.y, z: point.z,
      }));
      let side = detection.side;
      // Tasks Vision labels the subject in an unmirrored input frame.
      if (sourceMirrored && side) side = side === 'Left' ? 'Right' : 'Left';
      return [{ landmarks, side, score: detection.score, palm: palmCenter(landmarks) }];
    });

    const matches = observations.flatMap(sample => fresh.map(track => {
      const shift = Math.hypot((track.rawPalm.x - sample.palm.x) * aspect, track.rawPalm.y - sample.palm.y);
      const side = track.side.value ?? track.observedSide;
      const mismatch = sample.score >= 0.66 && side && sample.side && sample.side !== side;
      const age = (at - track.lastSeen) / thresholds.lostMs;
      return { sample, track, shift, cost: shift + (mismatch ? 0.24 : 0) + age * 0.075 };
    })).filter(pair => pair.shift < 0.43).sort((a, b) => a.cost - b.cost);
    const seen = new Set<HandTrack>();
    const assigned = new Set<Observation>();
    for (const { sample, track } of matches) {
      if (seen.has(track) || assigned.has(sample)) continue;
      track.observe(sample, at);
      seen.add(track);
      assigned.add(sample);
    }
    for (const sample of observations) {
      if (!assigned.has(sample)) seen.add(new HandTrack(sample, at));
    }
    // Retain an occluded hand briefly so one missed frame cannot switch control roles.
    const missing = fresh.filter(track => !seen.has(track) && at - track.lastSeen < thresholds.lostMs);
    this.tracks = [...seen, ...missing].slice(0, 2);
  }
}
