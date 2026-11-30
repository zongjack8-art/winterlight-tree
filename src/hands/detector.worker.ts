import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { DetectedHand, HandDelegate, WorkerReply, WorkerRequest } from './types';

let detector: HandLandmarker | undefined;

function send(message: WorkerReply) {
  self.postMessage(message);
}

async function load(wasmRoot: string, model: string) {
  try {
    send({ type: 'loading', step: 'model' });
    const response = await fetch(model);
    if (!response.ok) throw new Error('Hand model request failed');
    const modelAssetBuffer = new Uint8Array(await response.arrayBuffer());

    send({ type: 'loading', step: 'runtime' });
    const wasm = await FilesetResolver.forVisionTasks(wasmRoot);
    const create = (delegate: HandDelegate) => HandLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetBuffer, delegate },
      canvas: new OffscreenCanvas(1, 1),
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    });
    let delegate: HandDelegate = 'GPU';
    try {
      detector = await create(delegate);
    } catch {
      delegate = 'CPU';
      detector = await create(delegate);
    }
    send({ type: 'ready', connections: HandLandmarker.HAND_CONNECTIONS, delegate });
  } catch (error) {
    send({ type: 'failed', stage: 'load', detail: String(error) });
  }
}

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === 'start') {
    void load(data.wasmRoot, data.model);
    return;
  }

  const { bitmap, timestamp } = data;
  try {
    if (!detector) throw new Error('Hand detector is still loading');
    const { landmarks, handedness } = detector.detectForVideo(bitmap, timestamp);
    const hands = landmarks.map((points, index): DetectedHand => {
      const category = handedness[index]?.[0];
      const name = category?.categoryName;
      return {
        landmarks: points,
        side: name === 'Left' || name === 'Right' ? name : null,
        score: category?.score ?? 0,
      };
    });
    send({ type: 'frame', hands, timestamp, aspect: bitmap.width / bitmap.height });
  } catch (error) {
    send({ type: 'failed', stage: 'tracking', detail: String(error) });
  } finally {
    bitmap.close();
  }
};
