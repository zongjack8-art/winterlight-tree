import DetectorWorker from './detector.worker?worker&inline';
import { HAND_ASSETS, HAND_CAMERA, HAND_GESTURES } from './config';
import { GestureState, type HandControls } from './gestureState';
import type { MosaicGestureMode } from './mosaicGesture';
import { HandPreviewPanel, type PreviewElements } from './preview';
import type { WorkerReply, WorkerRequest } from './types';

type CameraElements = PreviewElements & {
  toggle: HTMLButtonElement;
  toggleLabel: HTMLElement;
  status: HTMLElement;
};

type Session = {
  stream?: MediaStream;
  worker?: Worker;
  ready: boolean;
  busy: boolean;
  frameId: number;
  loadTimeout: number;
  nextFrameAt: number;
  lastResult: number;
  hasResult: boolean;
  videoTime: number;
  validAfter: number;
  tracking: boolean;
};

const MODEL_FAILURE = '模型加载失败。检查网络或模型文件路径后重试。';
const TRACKING_FAILURE = '手势识别已中断。可重新开启。';
const NEUTRAL: HandControls = { nebula: false, spin: 0, pinched: false, tilt: null };
const FRAME_INTERVAL = 1000 / HAND_CAMERA.frameRate;

function createDetectorWorker() {
  if (!import.meta.env.DEV) return new DetectorWorker();

  // Vite serves modules in dev. The MediaPipe WASM loader uses importScripts in a classic worker.
  const source = new URL('./detector.worker.ts', import.meta.url).href;
  const bootstrap = `
    const pending = [];
    self.onmessage = event => pending.push(event);
    import(${JSON.stringify(source)}).then(() => {
      for (const event of pending) self.onmessage(event);
      pending.length = 0;
    }).catch(() => self.postMessage({ type: 'failed', stage: 'load' }));
  `;
  const url = URL.createObjectURL(new Blob([bootstrap], { type: 'text/javascript' }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function cameraError(error: unknown) {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '未获得摄像头权限。可在浏览器中允许后重试。';
    case 'NotFoundError':
      return '没有找到可用的摄像头。';
    case 'OverconstrainedError':
      return '摄像头无法使用当前采集设置。请重新连接摄像头后重试。';
    case 'NotReadableError':
    case 'AbortError':
      return '浏览器未能启动摄像头。请关闭正在使用摄像头的应用或标签页，再重试。';
    default:
      return '摄像头启动失败。可重新开启。';
  }
}

export class HandCamera {
  private readonly gestures = new GestureState();
  private readonly preview: HandPreviewPanel;
  private session: Session | undefined;

  constructor(
    private readonly ui: CameraElements,
    private readonly apply: (controls: HandControls) => void,
    private readonly mosaicMode: () => MosaicGestureMode,
  ) {
    this.preview = new HandPreviewPanel(ui, () => this.resetTracking());
    ui.toggle.addEventListener('click', () => {
      if (this.session) this.stop();
      else void this.start();
    });
    window.addEventListener('pagehide', () => this.stop());
    document.addEventListener('visibilitychange', () => {
      const session = this.session;
      if (!session?.ready) return;
      if (document.hidden) {
        cancelAnimationFrame(session.frameId);
        session.frameId = 0;
        this.resetTracking();
      } else if (!session.frameId) {
        session.lastResult = performance.now();
        this.schedule(session);
      }
    });
  }

  private setStatus(text: string, error = false) {
    this.ui.status.textContent = text;
    this.ui.status.dataset.error = String(error);
    this.ui.status.hidden = text === '';
  }

  private setButton(active: boolean, text: string) {
    this.ui.toggle.setAttribute('aria-pressed', String(active));
    this.ui.toggleLabel.textContent = text;
  }

  private async requestCamera(session: Session) {
    const { width, height, frameRate } = HAND_CAMERA;
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: width, max: width },
          height: { ideal: height, max: height },
          frameRate: { ideal: frameRate, max: frameRate },
        },
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (this.session !== session || !['OverconstrainedError', 'NotReadableError', 'AbortError'].includes(name)) {
        throw error;
      }
      this.setStatus('1 / 3 正在尝试兼容采集模式');
      return await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }
  }

  private async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setStatus('此页面无法使用摄像头。请用 localhost 或 HTTPS 打开。', true);
      return;
    }
    if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') {
      this.setStatus('当前浏览器不支持手势识别所需的画布接口。', true);
      return;
    }

    const session: Session = {
      ready: false, busy: false, frameId: 0, loadTimeout: 0, nextFrameAt: -Infinity,
      lastResult: 0, hasResult: false, videoTime: -1, validAfter: 0, tracking: false,
    };
    this.session = session;
    this.setButton(true, '取消开启');
    this.setStatus('1 / 3 等待摄像头权限');

    try {
      const stream = await this.requestCamera(session);
      if (this.session !== session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      session.stream = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (this.session === session) this.stop('摄像头已断开。');
        }, { once: true });
      }
      this.ui.video.srcObject = stream;
      await this.ui.video.play();
    } catch (error) {
      if (this.session === session) this.stop(cameraError(error));
      return;
    }

    if (this.session !== session) return;
    this.setStatus('2 / 3 下载手部模型');
    try {
      session.worker = createDetectorWorker();
      session.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => this.receive(session, data);
      session.worker.onerror = event => {
        event.preventDefault();
        if (this.session === session) this.stop(session.ready ? TRACKING_FAILURE : MODEL_FAILURE);
      };
      const request: WorkerRequest = {
        type: 'start',
        wasmRoot: new URL(HAND_ASSETS.wasmRoot, document.baseURI).href.replace(/\/$/, ''),
        model: new URL(HAND_ASSETS.model, document.baseURI).href,
      };
      session.worker.postMessage(request);
      session.loadTimeout = window.setTimeout(() => {
        if (this.session === session) this.stop(MODEL_FAILURE);
      }, 45_000);
    } catch {
      if (this.session === session) this.stop(MODEL_FAILURE);
    }
  }

  private receive(session: Session, data: WorkerReply) {
    if (this.session !== session) return;
    switch (data.type) {
      case 'loading':
        this.setStatus(data.step === 'model' ? '2 / 3 下载手部模型' : '3 / 3 初始化识别');
        break;
      case 'ready':
        clearTimeout(session.loadTimeout);
        session.ready = true;
        session.lastResult = performance.now();
        this.setButton(true, '关闭手势');
        this.setStatus('3 / 3 正在预热识别');
        this.ui.panel.dataset.delegate = data.delegate;
        this.preview.setActive(true, data.connections);
        if (!document.hidden) this.schedule(session);
        break;
      case 'frame': {
        session.busy = false;
        if (!session.hasResult) {
          session.hasResult = true;
          this.setStatus('');
        }
        session.lastResult = performance.now();
        if (document.hidden || data.timestamp < session.validAfter) return;
        const frame = this.gestures.update(
          data.hands, data.timestamp, data.aspect, this.preview.sourceMirrored, this.mosaicMode(),
        );
        session.tracking = frame.mode !== 'none';
        this.apply(frame.controls);
        this.preview.paint(frame);
        break;
      }
      case 'failed':
        if (import.meta.env.DEV && data.detail) console.warn('HandLandmarker', data.detail);
        this.stop(data.stage === 'load' ? MODEL_FAILURE : TRACKING_FAILURE);
        break;
    }
  }

  private schedule(session: Session) {
    session.frameId = requestAnimationFrame(now => {
      if (this.session !== session || document.hidden) return;
      const sinceResult = now - session.lastResult;
      if (sinceResult > HAND_GESTURES.staleFrameMs && session.tracking) this.resetTracking();
      // GPU shader compilation can delay the first result on a cold start.
      if (sinceResult > (session.hasResult ? 6_000 : 25_000)) {
        if (import.meta.env.DEV) console.warn('HandLandmarker frame timed out');
        this.stop(TRACKING_FAILURE);
        return;
      }
      const video = this.ui.video;
      if (!session.busy && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        now >= session.nextFrameAt && video.currentTime !== session.videoTime) {
        const scheduled = now - session.nextFrameAt < FRAME_INTERVAL ? session.nextFrameAt : now;
        session.nextFrameAt = scheduled + FRAME_INTERVAL;
        session.videoTime = video.currentTime;
        session.busy = true;
        void this.capture(session, now);
      }
      this.schedule(session);
    });
  }

  private async capture(session: Session, timestamp: number) {
    const video = this.ui.video;
    try {
      const scale = Math.min(1, HAND_CAMERA.width / video.videoWidth, HAND_CAMERA.height / video.videoHeight);
      const bitmap = scale === 1 ? await createImageBitmap(video) : await createImageBitmap(video, {
        resizeWidth: Math.max(1, Math.round(video.videoWidth * scale)),
        resizeHeight: Math.max(1, Math.round(video.videoHeight * scale)),
        resizeQuality: 'low',
      });
      if (this.session !== session || !session.worker || document.hidden || timestamp < session.validAfter) {
        bitmap.close();
        session.busy = false;
        return;
      }
      try {
        const request: WorkerRequest = { type: 'frame', bitmap, timestamp };
        session.worker.postMessage(request, [bitmap]);
      } catch (error) {
        bitmap.close();
        throw error;
      }
    } catch (error) {
      if (import.meta.env.DEV) console.warn('HandLandmarker frame capture', error);
      if (this.session === session) this.stop(TRACKING_FAILURE);
    }
  }

  private resetTracking(newSession = false) {
    if (this.session) {
      this.session.validAfter = performance.now();
      this.session.tracking = false;
    }
    this.gestures.reset(newSession);
    this.preview.clear();
    this.apply(NEUTRAL);
  }

  private stop(message = '') {
    const session = this.session;
    this.session = undefined;
    if (session) {
      cancelAnimationFrame(session.frameId);
      clearTimeout(session.loadTimeout);
      session.worker?.terminate();
      session.stream?.getTracks().forEach(track => track.stop());
      this.ui.video.pause();
      this.ui.video.srcObject = null;
    }
    this.resetTracking(true);
    delete this.ui.panel.dataset.delegate;
    this.preview.setActive(false);
    this.setButton(false, '开启手势控制');
    this.setStatus(message, Boolean(message));
  }
}
