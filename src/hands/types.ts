export type Point = { x: number; y: number; z: number };
export type PhysicalHand = 'Left' | 'Right';
export type SpinDirection = -1 | 0 | 1;
export type HandDelegate = 'GPU' | 'CPU';

export type DetectedHand = {
  landmarks: Point[];
  side: PhysicalHand | null;
  score: number;
};

export type HandPreview = {
  landmarks: readonly Point[];
  side: PhysicalHand | null;
};

export type Connection = { start: number; end: number };

export type WorkerRequest =
  | { type: 'start'; wasmRoot: string; model: string }
  | { type: 'frame'; bitmap: ImageBitmap; timestamp: number };

export type WorkerReply =
  | { type: 'loading'; step: 'model' | 'runtime' }
  | { type: 'ready'; connections: Connection[]; delegate: HandDelegate }
  | { type: 'frame'; hands: DetectedHand[]; timestamp: number; aspect: number }
  | { type: 'failed'; stage: 'load' | 'tracking'; detail?: string };
