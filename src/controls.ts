import type { SpinDirection } from './hands/types';

type ControlElements = {
  canvas: HTMLCanvasElement;
  hold: HTMLButtonElement;
  lock: HTMLButtonElement;
  lockLabel: HTMLElement;
  formLabel: HTMLElement;
};

type Actions = {
  togglePhoto: () => void;
  closePhoto: () => void;
  startDrag: () => void;
  orbit: (dx: number, dy: number, elapsed: number) => void;
  endDrag: () => void;
};

type CanvasPress = {
  id: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  timer: number;
  dragging: boolean;
  held: boolean;
};

const HOLD_DELAY = 310;
const DRAG_THRESHOLD = 7;

export class Controls {
  isNebula = false;
  private space = false;
  private holdButton = false;
  private locked: boolean | null = null;
  private press: CanvasPress | undefined;
  private handOpen = false;
  private handSpin: SpinDirection = 0;

  constructor(private readonly ui: ControlElements, private readonly actions: Actions) {
    const { canvas, hold, lock } = ui;
    canvas.addEventListener('pointerdown', this.pointerDown);
    canvas.addEventListener('pointermove', this.pointerMove);
    canvas.addEventListener('pointerup', this.pointerUp);
    canvas.addEventListener('pointercancel', this.cancelPress);
    canvas.addEventListener('lostpointercapture', this.cancelPress);
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    hold.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      hold.setPointerCapture(event.pointerId);
      this.holdButton = true;
      this.refresh();
    });
    const releaseHold = () => {
      this.holdButton = false;
      this.refresh();
    };
    hold.addEventListener('pointerup', releaseHold);
    hold.addEventListener('pointercancel', releaseHold);
    hold.addEventListener('lostpointercapture', releaseHold);
    hold.addEventListener('contextmenu', event => event.preventDefault());
    lock.addEventListener('click', () => this.toggleLock());
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.clearTransient);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearTransient();
    });
  }

  get nebulaSpin() {
    return this.isNebula && this.handOpen ? this.handSpin : 0;
  }

  setHandShape(open: boolean, spin: SpinDirection) {
    if (open === this.handOpen && spin === this.handSpin) return;
    this.handOpen = open;
    this.handSpin = spin;
    this.refresh();
  }

  private refresh() {
    const held = this.space || this.holdButton || !!this.press?.held;
    const nebula = this.locked ?? (held || this.handOpen);
    if (this.isNebula !== nebula) {
      this.isNebula = nebula;
      this.ui.formLabel.textContent = nebula ? '星云态' : '聚拢态';
    }
    this.ui.hold.setAttribute('aria-pressed', String(held));
  }

  private toggleLock() {
    this.locked = this.locked === null ? this.isNebula : null;
    const latched = this.locked !== null;
    this.ui.lockLabel.textContent = latched ? '解锁' : '锁定';
    this.ui.lock.setAttribute('aria-label', latched ? '解锁形态' : '锁定当前形态');
    this.ui.lock.setAttribute('aria-pressed', String(latched));
    this.refresh();
  }

  private keyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space') {
      if (
        event.target instanceof HTMLButtonElement && event.target !== this.ui.hold
        && event.target.matches(':focus-visible')
      ) return;
      event.preventDefault();
      this.space = true;
      this.refresh();
      return;
    }
    if (event.repeat) return;
    if (event.code === 'KeyT') this.toggleLock();
    if (event.code === 'KeyE') this.actions.togglePhoto();
    if (event.code === 'Escape') this.actions.closePhoto();
  };

  private keyUp = (event: KeyboardEvent) => {
    if (event.code !== 'Space' || !this.space) return;
    event.preventDefault();
    this.space = false;
    this.refresh();
  };

  private pointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || this.press) return;
    this.ui.canvas.setPointerCapture(event.pointerId);
    const press: CanvasPress = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastTime: performance.now(),
      timer: 0,
      dragging: false,
      held: false,
    };
    press.timer = window.setTimeout(() => {
      press.held = true;
      this.refresh();
    }, HOLD_DELAY);
    this.press = press;
  };

  private pointerMove = (event: PointerEvent) => {
    const press = this.press;
    if (!press || event.pointerId !== press.id) return;
    if (!press.dragging) {
      const dist = Math.hypot(event.clientX - press.startX, event.clientY - press.startY);
      if (dist < DRAG_THRESHOLD) return;
      clearTimeout(press.timer);
      press.dragging = true;
      this.ui.canvas.dataset.dragging = 'true';
      this.actions.startDrag();
    }
    const now = performance.now();
    this.actions.orbit(event.clientX - press.lastX, event.clientY - press.lastY, (now - press.lastTime) / 1000);
    press.lastX = event.clientX;
    press.lastY = event.clientY;
    press.lastTime = now;
  };

  private pointerUp = (event: PointerEvent) => {
    const press = this.press;
    if (!press || event.pointerId !== press.id) return;
    const click = !press.dragging && !press.held;
    this.endPress();
    if (click) this.actions.togglePhoto();
  };

  private cancelPress = (event: PointerEvent) => {
    if (event.pointerId === this.press?.id) this.endPress();
  };

  private clearTransient = () => {
    this.space = false;
    this.holdButton = false;
    this.endPress();
  };

  private endPress() {
    const press = this.press;
    this.press = undefined;
    if (press) {
      clearTimeout(press.timer);
      if (press.dragging) {
        delete this.ui.canvas.dataset.dragging;
        this.actions.endDrag();
      }
      if (this.ui.canvas.hasPointerCapture(press.id)) this.ui.canvas.releasePointerCapture(press.id);
    }
    this.refresh();
  }
}
