import './style.css';
import { bindAlbumControls } from './albumControls';
import { Controls } from './controls';
import { HandCamera } from './hands/camera';
import { MosaicControls } from './mosaicControls';
import { Polaroid } from './polaroid';
import { WinterScene } from './scene';
import type { ThemeName } from './themes';

function element<T extends HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error('Missing element ' + selector);
  return node;
}

const app = element('#app');
const canvas = element<HTMLCanvasElement>('#scene');
const greeting = element('.greeting');
const footer = element('.controls');
const gestureDock = element('.gesture-dock');
const mosaicDock = element('.mosaic-dock');
const button = element<HTMLButtonElement>('#draw');

if (/MicroMessenger/i.test(navigator.userAgent)) {
  const wechatNote = element('#wechat-camera-note');
  wechatNote.hidden = false;
  element('#dismiss-wechat-camera-note').addEventListener('click', () => {
    wechatNote.hidden = true;
  });
}

const album = new Polaroid({
  card: element('#polaroid'),
  orb: element('.flight-orb'),
  print: element<HTMLCanvasElement>('#photo'),
  printSurface: element<HTMLCanvasElement>('#photo-texture'),
  preview: element<HTMLCanvasElement>('#album-preview'),
  title: element('#photo-title'),
  number: element('#photo-index'),
  counter: element('#album-count'),
  button,
  buttonLabel: element('#draw-label'),
  shade: element('.scene-shade'),
  greeting,
});

let scene: WinterScene | undefined;
try {
  scene = new WinterScene(canvas);
} catch (error) {
  element('.graphics-message').hidden = false;
  console.warn('WebGL 场景初始化失败', error);
}

const mosaic = new MosaicControls({
  file: element<HTMLInputElement>('#mosaic-file'),
  toggle: element<HTMLButtonElement>('#mosaic-toggle'),
  clear: element<HTMLButtonElement>('#mosaic-clear'),
  album: button,
  status: element('#mosaic-status'),
}, scene?.mosaic, () => album.close(), () => album.mosaicSource);

bindAlbumControls({
  file: element<HTMLInputElement>('#album-file'),
  restore: element<HTMLButtonElement>('#album-restore'),
  status: element('#album-import-status'),
}, photos => {
  album.replacePhotos(photos);
  mosaic.albumChanged();
});

const hideInterface = element<HTMLButtonElement>('#ui-hide');
const restoreInterface = element<HTMLButtonElement>('#ui-restore');
function showInterface(visible: boolean) {
  app.dataset.uiHidden = String(!visible);
  restoreInterface.hidden = visible;
}
hideInterface.addEventListener('click', () => showInterface(false));
restoreInterface.addEventListener('click', () => showInterface(true));
window.addEventListener('keydown', event => {
  if (event.code !== 'KeyH' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target instanceof HTMLElement && event.target.closest('input:not([type="file"]), textarea, select, [contenteditable]')) return;
  showInterface(app.dataset.uiHidden === 'true');
});

function togglePhoto() {
  if (!mosaic.blocksAlbum) album.toggle();
}

const controls = new Controls({
  canvas,
  hold: element<HTMLButtonElement>('#hold'),
  lock: element<HTMLButtonElement>('#lock'),
  formLabel: element('#form-label'),
  lockLabel: element('#lock-label'),
}, {
  togglePhoto,
  closePhoto: () => album.close(),
  startDrag: () => scene?.startDrag(),
  orbit: (dx, dy, elapsed) => scene?.orbit(dx, dy, elapsed),
  endDrag: () => scene?.endDrag(),
});

button.addEventListener('click', togglePhoto);

new HandCamera({
  toggle: element<HTMLButtonElement>('#gesture-toggle'),
  toggleLabel: element('#gesture-toggle-label'),
  status: element('#gesture-status'),
  panel: element('#gesture-preview'),
  feed: element('#gesture-feed'),
  video: element<HTMLVideoElement>('#gesture-video'),
  skeleton: element<HTMLCanvasElement>('#gesture-skeleton'),
  mode: element('#gesture-mode'),
  left: element('#gesture-left'),
  right: element('#gesture-right'),
  collapse: element<HTMLButtonElement>('#gesture-preview-toggle'),
  calibrate: element<HTMLButtonElement>('#gesture-calibrate'),
}, ({ nebula, spin, pinched, tilt, mosaicAction, mosaicFeedback }) => {
  controls.setHandShape(nebula, spin);
  mosaic.setHandFeedback(mosaicFeedback);
  mosaic.applyGesture(mosaicAction);
  album.setHandPinch(pinched, tilt, !mosaic.blocksAlbum);
}, () => mosaic.gestureMode);

const themeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]'));
for (const themeButton of themeButtons) {
  themeButton.addEventListener('click', () => {
    const name = themeButton.dataset.themeChoice as ThemeName;
    app.dataset.theme = name;
    scene?.selectTheme(name);
    for (const option of themeButtons) option.setAttribute('aria-pressed', String(option === themeButton));
  });
}

let width = app.clientWidth;
let height = app.clientHeight;
function resize() {
  const bounds = app.getBoundingClientRect();
  const footerTop = footer.getBoundingClientRect().top - bounds.top;
  width = Math.max(1, Math.round(bounds.width));
  height = Math.max(1, Math.round(bounds.height));
  app.style.setProperty('--footer-height', (height - footerTop) + 'px');
  const bottom = footerTop - (width > 610 ? 40 : 24);
  const mosaicBounds = mosaicDock.getBoundingClientRect();
  const cameraBounds = gestureDock.getBoundingClientRect();
  const dockTop = Math.min(mosaicBounds.top, cameraBounds.top) - bounds.top - 10;
  const center = bounds.left + width / 2;
  const dockClearance = Math.min(center - cameraBounds.right, mosaicBounds.left - center) - 10;
  scene?.resize({
    width,
    height,
    top: greeting.getBoundingClientRect().bottom - bounds.top + 7,
    bottom,
    photoBottom: Math.min(bottom, dockTop),
    photoFooter: footerTop - 8,
    photoWidthBetweenDocks: 2 * Math.max(0, dockClearance),
  });
}

const observer = new ResizeObserver(resize);
observer.observe(app);
observer.observe(greeting);
observer.observe(footer);
observer.observe(gestureDock);
observer.observe(mosaicDock);
window.addEventListener('resize', resize);
resize();

app.addEventListener('pointermove', event => {
  album.aim(event.clientX * 2 / width - 1, event.clientY * 2 / height - 1);
}, { passive: true });
app.addEventListener('pointerleave', () => album.aim(0, 0));

let last = performance.now();
function tick(now: number) {
  const elapsed = Math.max(0, (now - last) / 1000);
  const delta = Math.min(elapsed, 0.12);
  last = now;
  const { node, travel } = album.advance(delta, scene);
  scene?.update(delta, controls.isNebula, node, travel, controls.nebulaSpin);
  mosaic.sync();
  album.paint(delta, width, height, scene);
  scene?.render(delta, elapsed);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
