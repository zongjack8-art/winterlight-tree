import { HAND_GESTURES, MOSAIC_GESTURES as config } from './config';
import type { Point } from './types';

export type MosaicGestureMode = 'empty' | 'ready' | 'active';
export type MosaicAction = 'reveal' | 'gather' | 'burst';

export type MosaicHand = {
  track: object;
  landmarks: readonly Point[];
  palmSize: number;
  extension: number;
  pinch: number;
};

type Observation = { reservesPalm: boolean; action?: MosaicAction; awaitingRelease?: boolean };
const IDLE: Observation = { reservesPalm: false };
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];

function distance(a: Point, b: Point, aspect: number) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y, (a.z - b.z) * aspect);
}

function fingers(hand: MosaicHand, aspect: number) {
  const { landmarks: points, palmSize } = hand;
  return FINGERS.map(([base, joint, tip]) => {
    const direct = distance(points[base], points[tip], aspect);
    const path = distance(points[base], points[joint], aspect) + distance(points[joint], points[tip], aspect);
    return {
      reach: distance(points[0], points[tip], aspect) / palmSize,
      span: direct / palmSize,
      straight: path > 0 ? direct / path : 0,
    };
  });
}

export class MosaicGestures {
  private mode: MosaicGestureMode = 'empty';
  private track: object | undefined;
  private lastSeen = -Infinity;
  private wasVisible = false;
  private v = false;
  private held = 0;
  private rejectedSince: number | undefined;
  private latched = false;
  private lastReveal = -Infinity;
  private activeSince = -Infinity;
  private fistSince: number | undefined;
  private rapidSince: number | undefined;
  private readonly bent: { at: number; extension: number }[] = [];

  reset(newSession = false) {
    this.mode = 'empty';
    this.clearMotion();
    if (newSession) {
      this.latched = false;
      this.lastReveal = -Infinity;
    }
  }

  update(mode: MosaicGestureMode, hand: MosaicHand | undefined, at: number, aspect: number): Observation {
    if (mode === 'empty') {
      if (this.mode !== 'empty') this.reset(true);
      return IDLE;
    }
    if (mode !== this.mode) {
      this.mode = mode;
      this.activeSince = at;
      this.held = 0;
      this.clearExit();
    }

    const trackingGap = this.wasVisible ? config.continuousGapMs : config.lostMs;
    if (hand && (hand.track !== this.track || at - this.lastSeen > trackingGap)) this.clearMotion();
    if (!hand) {
      if (at - this.lastSeen > config.lostMs) this.clearMotion();
      this.wasVisible = false;
      this.clearExit();
      return IDLE;
    }

    const elapsed = this.wasVisible ? Math.min(at - this.lastSeen, config.maxCountedFrameMs) : 0;
    this.track = hand.track;
    this.lastSeen = at;
    this.wasVisible = true;

    if (this.rejectedSince !== undefined) {
      const rejectedFor = at - this.rejectedSince;
      if (rejectedFor >= config.poseGraceMs) {
        this.v = false;
        this.held = 0;
      }
      if (rejectedFor >= config.releaseMs) this.latched = false;
    }

    const digits = fingers(hand, aspect);
    const [index, middle, ring, pinky] = digits;
    const limits = this.v ? config.retain : config.enter;
    const straight = (finger: typeof index) => finger.reach >= limits.reach
      && finger.span >= limits.span && finger.straight >= limits.straight;
    const folded = (finger: typeof index) => finger.reach <= limits.foldedReach
      && (finger.straight <= limits.foldedStraight || finger.span <= limits.foldedSpan);
    const spread = distance(hand.landmarks[8], hand.landmarks[12], aspect) / hand.palmSize;
    const v = hand.pinch >= limits.thumbGap && spread >= limits.spread
      && straight(index) && straight(middle) && folded(ring) && folded(pinky);
    if (v) {
      // Count consecutive positive samples. A brief wobble pauses the hold.
      if (this.v && this.rejectedSince === undefined && mode === 'ready') this.held += elapsed;
      this.v = true;
      this.rejectedSince = undefined;
    } else {
      this.rejectedSince ??= at;
    }

    if (mode === 'ready') {
      if (v && !this.latched && this.held >= config.holdMs && at - this.lastReveal >= config.cooldownMs) {
        this.latched = true;
        this.lastReveal = at;
        return { reservesPalm: true, action: 'reveal' };
      }
      return { reservesPalm: this.v, awaitingRelease: this.v && this.latched };
    }

    if (v) this.latched = true;
    const allCurled = !v && digits.every(finger => finger.reach <= config.fistFingerReach);
    const allExtended = digits.every(finger =>
      finger.reach >= config.rapidOpen.fingerReach && finger.straight >= config.rapidOpen.fingerStraight);
    const action = this.exitGesture(hand, allCurled, allExtended, at);
    if (action) this.clearExit();
    return { reservesPalm: v, action };
  }

  private exitGesture(hand: MosaicHand, allCurled: boolean, allExtended: boolean, at: number): MosaicAction | undefined {
    const arm = at - this.activeSince >= config.exitArmMs;
    const fistCutoff = HAND_GESTURES.fist + (this.fistSince === undefined ? 0 : 0.06);
    this.fistSince = arm && allCurled && hand.extension <= fistCutoff ? this.fistSince ?? at : undefined;
    if (this.fistSince !== undefined && at - this.fistSince >= config.fistConfirmMs) return 'gather';

    const limits = config.rapidOpen;
    while (this.bent.length && at - this.bent[0].at > limits.windowMs) this.bent.shift();
    if (hand.extension <= limits.startMax) this.bent.push({ at, extension: hand.extension });
    const open = allExtended && hand.extension >= limits.endMin && hand.pinch > HAND_GESTURES.pinchOut;
    if (!open) this.rapidSince = undefined;
    else if (arm && this.bent.some(sample => hand.extension - sample.extension >= limits.rise)) {
      this.rapidSince ??= at;
    }
    if (this.rapidSince !== undefined && at - this.rapidSince >= limits.confirmMs) return 'burst';
    return undefined;
  }

  private clearMotion() {
    this.track = undefined;
    this.lastSeen = -Infinity;
    this.wasVisible = false;
    this.v = false;
    this.held = 0;
    this.rejectedSince = undefined;
    this.clearExit();
  }

  private clearExit() {
    this.fistSince = undefined;
    this.rapidSince = undefined;
    this.bent.length = 0;
  }
}
