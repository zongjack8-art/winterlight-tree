import { MathUtils, Vector3 } from 'three';
import { releaseAlbumPhotos, type AlbumPhoto } from './albumPhotos';
import { damp, Spring } from './motion';
import { PHOTO_NODES } from './ornaments';
import { drawAlbumCover, PolaroidPrint, PRINT_RESOLUTION } from './polaroidPrint';
import type { WinterScene } from './scene';
import { drawWinterArt, photos, printNumber } from './winterArt';

type AlbumElements = {
  card: HTMLElement;
  orb: HTMLElement;
  print: HTMLCanvasElement;
  printSurface: HTMLCanvasElement;
  title: HTMLElement;
  number: HTMLElement;
  preview: HTMLCanvasElement;
  counter: HTMLElement;
  button: HTMLButtonElement;
  buttonLabel: HTMLElement;
  shade: HTMLElement;
  greeting: HTMLElement;
};

export class Polaroid {
  private readonly travel = new Spring(9.4);
  private readonly projection = new Vector3();
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly printSurface: PolaroidPrint;
  private customPhotos: readonly AlbumPhoto[] | null = null;
  private phase: 'idle' | 'open' | 'returning' = 'idle';
  private openSource: 'manual' | 'hand' | null = null;
  private handPinched = false;
  private handAim: { x: number; y: number } | null = null;
  private index = -1;
  private node = -1;
  private nextNode = 0;
  private originX = 0.5;
  private originY = 0.52;
  private tiltX = 0;
  private tiltY = 0;
  private cursorX = 0;
  private cursorY = 0;

  constructor(private readonly ui: AlbumElements) {
    this.printSurface = new PolaroidPrint(ui.printSurface);
    ui.printSurface.addEventListener('webglcontextlost', () => {
      if (this.phase !== 'idle') this.showPrint(Math.max(0, this.index));
    });
    this.showPreview(0);
  }

  get mosaicSource() {
    return this.customPhotos?.[this.phase === 'open' ? this.index : 0]?.source;
  }

  replacePhotos(photos: readonly AlbumPhoto[] | null) {
    const previous = this.customPhotos;
    this.customPhotos = photos;
    this.index = this.phase === 'open' ? 0 : -1;
    this.showPreview(0);
    if (this.phase !== 'idle') this.showPrint(0);
    if (previous) releaseAlbumPhotos(previous);
  }

  private get count() {
    return this.customPhotos?.length ?? photos.length;
  }

  toggle() {
    this.setOpen(this.openSource === null ? 'manual' : null);
  }

  close() {
    this.setOpen(null);
  }

  setHandPinch(pinched: boolean, aim: { x: number; y: number } | null, allowDraw = true) {
    this.handAim = pinched ? aim ?? this.handAim : null;
    if (this.handPinched === pinched) return;
    this.handPinched = pinched;
    if (pinched && this.openSource === null && allowDraw) this.setOpen('hand');
    if (!pinched && this.openSource === 'hand') this.close();
  }

  private setOpen(source: 'manual' | 'hand' | null) {
    this.openSource = source;
    const open = source !== null;
    this.ui.button.setAttribute('aria-expanded', String(open));
    this.ui.buttonLabel.textContent = open ? '收回照片' : '抽取照片';
    if (!open && this.phase === 'open') this.phase = 'returning';
  }

  private showPreview(index: number) {
    const photo = this.customPhotos?.[index];
    if (photo) drawAlbumCover(this.ui.preview, photo.cover, 128);
    else drawWinterArt(this.ui.preview, index, 128);
    this.ui.counter.textContent = printNumber(index) + ' / ' + printNumber(this.count - 1);
  }

  private showPrint(index: number) {
    const { print, printSurface, title, number } = this.ui;
    const photo = this.customPhotos?.[index];
    const label = printNumber(index);
    let textured = false;
    let description: string;
    if (photo) {
      title.textContent = `Memory ${label}`;
      description = `相册照片 ${label}`;
      textured = this.printSurface.show(photo.cover);
      if (!textured) drawAlbumCover(print, photo.cover, PRINT_RESOLUTION);
    } else {
      this.printSurface.release();
      title.textContent = photos[index].title;
      description = photos[index].description;
      drawWinterArt(print, index, PRINT_RESOLUTION);
    }
    number.textContent = 'N° ' + label;
    print.hidden = textured;
    printSurface.hidden = !textured;
    (textured ? printSurface : print).setAttribute('aria-label', description);
  }

  private begin(view?: WinterScene) {
    this.index = (this.index + 1) % this.count;
    this.node = view?.findNode(this.nextNode) ?? -1;
    if (this.node >= 0) this.nextNode = (this.node + 1) % PHOTO_NODES;
    this.originX = 0.5;
    this.originY = 0.57;
    this.showPrint(this.index);
    this.ui.card.hidden = false;
    this.ui.orb.hidden = false;
    this.phase = 'open';
  }

  advance(delta: number, view?: WinterScene) {
    const speed = this.reducedMotion.matches ? 2.3 : 1;
    if (this.phase === 'returning') {
      this.travel.step(0, delta * speed);
      if (this.travel.value === 0) {
        this.phase = 'idle';
        this.ui.card.hidden = true;
        this.ui.orb.hidden = true;
        this.printSurface.release();
        this.node = -1;
        this.showPreview((this.index + 1) % this.count);
      }
    }
    if (this.phase === 'idle' && this.openSource !== null) this.begin(view);
    if (this.phase === 'open') this.travel.step(1, delta * speed);

    return { node: this.node, travel: MathUtils.clamp(this.travel.value, 0, 1) };
  }

  aim(x: number, y: number) {
    this.cursorX = x;
    this.cursorY = y;
  }

  paint(delta: number, width: number, height: number, view?: WinterScene) {
    const t = MathUtils.clamp(this.travel.value, 0, 1);
    const dim = MathUtils.smoothstep(t, 0.06, 0.82);
    this.ui.shade.style.opacity = String(dim);
    this.ui.greeting.style.opacity = String(1 - dim * 0.42);
    if (this.phase === 'idle') return;

    if (view && this.node >= 0) {
      const { x, y, z } = view.projectNode(this.node, this.projection);
      if (z >= -1 && z <= 1) {
        this.originX = MathUtils.clamp(x * 0.5 + 0.5, 0.013, 0.987);
        this.originY = MathUtils.clamp(0.5 - y * 0.5, 0.013, 0.987);
      }
    }

    const reduced = this.reducedMotion.matches;
    const direction = this.originX >= 0.5 ? 1 : -1;
    const curve = Math.sin(t * Math.PI) * (reduced ? 0.34 : 1);
    const x = MathUtils.lerp(this.originX * width, width / 2, t) + curve * direction * Math.min(60, width * 0.13);
    const centerY = height * 0.5 + Math.max(0, 650 - height) * 0.077;
    const y = MathUtils.lerp(this.originY * height, centerY, t) - curve * Math.min(118, height * 0.14);
    const paper = MathUtils.smoothstep(t, 0.05, 0.94);
    const open = MathUtils.smoothstep(t, 0.18, 0.87);
    const scale = 0.045 + paper * 0.955;
    const roll = direction * (11 * (1 - paper) + 6 * curve) - 4.4 * open;
    const tip = reduced ? 0 : 1;
    const hand = this.openSource === 'hand' ? this.handAim : null;
    this.tiltX = damp(this.tiltX, -(hand?.y ?? this.cursorY) * 7 * open * tip, 9, delta);
    this.tiltY = damp(this.tiltY, (hand?.x ?? this.cursorX) * 9 * open * tip, 9, delta);
    const pitch = this.tiltX + curve * 14;
    const yaw = this.tiltY + direction * (1 - paper) * 49;

    this.ui.card.style.opacity = String(MathUtils.smoothstep(t, 0.085, 0.39));
    this.ui.card.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) perspective(970px) rotateX(${pitch}deg) rotateY(${yaw}deg) rotateZ(${roll}deg) scale(${scale})`;
    this.ui.orb.style.opacity = String((1 - MathUtils.smoothstep(t, 0.08, 0.47)) * MathUtils.smoothstep(t, 0, 0.065));
    this.ui.orb.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${0.92 + curve * 0.73})`;
  }
}
