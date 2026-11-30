import type { GestureFrame } from './gestureState';
import type { Connection, PhysicalHand } from './types';

export type PreviewElements = {
  panel: HTMLElement;
  feed: HTMLElement;
  video: HTMLVideoElement;
  skeleton: HTMLCanvasElement;
  mode: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
  collapse: HTMLButtonElement;
  calibrate: HTMLButtonElement;
};

const waiting = '等待入镜';
const absent = '未检测';

function show(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}

export class HandPreviewPanel {
  private readonly context: CanvasRenderingContext2D | null;
  private connections: Connection[] = [];
  private collapsed = false;
  sourceMirrored = false;

  constructor(private readonly ui: PreviewElements, onCalibrate: () => void) {
    this.context = ui.skeleton.getContext('2d');
    ui.video.addEventListener('resize', () => this.resize());
    ui.collapse.addEventListener('click', () => this.setCollapsed(!this.collapsed));
    ui.calibrate.addEventListener('click', () => {
      this.sourceMirrored = !this.sourceMirrored;
      ui.feed.dataset.sourceMirrored = String(this.sourceMirrored);
      ui.calibrate.setAttribute('aria-pressed', String(this.sourceMirrored));
      onCalibrate();
    });
  }

  setActive(active: boolean, connections: Connection[] = []) {
    this.connections = connections;
    this.ui.panel.hidden = !active;
    this.ui.collapse.hidden = !active;
    if (active) {
      this.resize();
      this.setCollapsed(this.collapsed);
    } else {
      this.clear();
    }
  }

  private setCollapsed(collapsed: boolean) {
    this.collapsed = collapsed;
    this.ui.panel.dataset.collapsed = String(collapsed);
    this.ui.panel.inert = collapsed;
    this.ui.collapse.textContent = collapsed ? '展开预览' : '收起预览';
    this.ui.collapse.setAttribute('aria-expanded', String(!collapsed));
  }

  private resize() {
    const { videoWidth, videoHeight } = this.ui.video;
    if (!videoWidth || !videoHeight) return;
    this.ui.feed.style.aspectRatio = videoWidth + ' / ' + videoHeight;
    const scale = Math.min(1, 480 / Math.max(videoWidth, videoHeight));
    this.ui.skeleton.width = Math.max(1, Math.round(videoWidth * scale));
    this.ui.skeleton.height = Math.max(1, Math.round(videoHeight * scale));
  }

  clear() {
    show(this.ui.mode, waiting);
    show(this.ui.left, absent);
    show(this.ui.right, absent);
    this.context?.clearRect(0, 0, this.ui.skeleton.width, this.ui.skeleton.height);
  }

  paint(frame: GestureFrame) {
    const { context } = this;
    if (this.collapsed || !context) return;
    const { width, height } = this.ui.skeleton;
    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = Math.max(2, width * 0.0075);

    for (const { side, landmarks } of frame.hands) {
      const color = side === 'Left' ? '#9cdcff' : side === 'Right' ? '#ffcf83' : '#d2dbe3';
      context.strokeStyle = color;
      context.beginPath();
      for (const { start, end } of this.connections) {
        context.moveTo(landmarks[start].x * width, landmarks[start].y * height);
        context.lineTo(landmarks[end].x * width, landmarks[end].y * height);
      }
      context.stroke();
      context.fillStyle = color;
      for (const point of landmarks) {
        context.beginPath();
        context.arc(point.x * width, point.y * height, context.lineWidth * 0.73, 0, Math.PI * 2);
        context.fill();
      }
    }

    const mode = frame.mode === 'single' ? '单手模式' : frame.mode === 'dual' ? '双手模式' : waiting;
    const spin = frame.controls.spin < 0 ? ' · 向左旋转' : frame.controls.spin > 0 ? ' · 向右旋转' : '';
    show(this.ui.mode, mode + spin);
    const status = (side: PhysicalHand) => {
      if (!frame.hands.some(hand => hand.side === side)) return absent;
      if (frame.photoHand === side && frame.pinchPose) return '捏合';
      if (frame.sceneHand === side && frame.pose === 'open') return '张开';
      if (frame.sceneHand === side && frame.pose === 'fist') return '握拳';
      return frame.photoHand === side ? '松开' : '已识别';
    };
    show(this.ui.left, status('Left'));
    show(this.ui.right, status('Right'));
  }
}
