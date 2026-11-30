export const HAND_ASSETS = {
  wasmRoot: `${import.meta.env.BASE_URL}mediapipe/wasm`,
  model: `${import.meta.env.BASE_URL}mediapipe/hand_landmarker.task`,
};

export const HAND_CAMERA = {
  width: 640,
  height: 480,
  frameRate: 30,
};

export const HAND_GESTURES = {
  pinchIn: 0.43,
  pinchOut: 0.58,
  fist: 1.30,
  open: 1.50,
  confirmMs: 45,
  identityConfirmMs: 120,
  photoCooldownMs: 220,
  lostMs: 250,
  // A GPU scheduling stall should not look like a confirmed hand release.
  staleFrameMs: 900,
  emaAlpha: 0.5,
  swipeDeadZone: 0.17,
};

export const MOSAIC_GESTURES = {
  holdMs: 400,
  releaseMs: 95,
  poseGraceMs: 90,
  cooldownMs: 820,
  lostMs: 170,
  continuousGapMs: 320,
  maxCountedFrameMs: 125,
  enter: {
    reach: 1.32, span: 0.44, straight: 0.84, foldedReach: 1.57, foldedStraight: 0.88, foldedSpan: 0.38,
    spread: 0.23, thumbGap: 0.25,
  },
  retain: {
    reach: 1.24, span: 0.37, straight: 0.77, foldedReach: 1.65, foldedStraight: 0.93, foldedSpan: 0.46,
    spread: 0.18, thumbGap: 0.19,
  },
  exitArmMs: 210,
  fistConfirmMs: 85,
  fistFingerReach: 1.53,
  rapidOpen: {
    windowMs: 235, confirmMs: 45, startMax: 1.59, endMin: 1.64, rise: 0.28, fingerReach: 1.45, fingerStraight: 0.81,
  },
};
