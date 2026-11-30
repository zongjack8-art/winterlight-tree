import type { MosaicFeedback } from './hands/gestureState';
import type { MosaicAction, MosaicGestureMode } from './hands/mosaicGesture';
import type { MosaicExit, PhotoMosaic } from './photoMosaic';
import { releasePhotoCanvas, samplePhoto, samplePhotoCanvas } from './photoSampling';

type MosaicElements = {
  file: HTMLInputElement;
  toggle: HTMLButtonElement;
  clear: HTMLButtonElement;
  album: HTMLButtonElement;
  status: HTMLElement;
};

const HAND_FEEDBACK: Record<MosaicFeedback, string> = {
  'show-hand': '请让一只手完整入镜',
  'one-hand-only': '请只留一只手入镜',
  'form-v': '单手比耶，保持半秒',
  'holding-v': '已识别比耶，请保持',
  'release-v': '先松开，再比耶',
};

export class MosaicControls {
  private loading: AbortController | undefined;
  private standalonePhoto = false;
  private error = '';
  private presentation = '';
  private handFeedback: MosaicFeedback | undefined;

  constructor(
    private readonly ui: MosaicElements,
    private readonly mosaic: PhotoMosaic | undefined,
    private readonly closeAlbum: () => void,
    private readonly albumPhoto: () => HTMLCanvasElement | undefined,
  ) {
    ui.file.disabled = !mosaic;
    ui.file.addEventListener('change', () => {
      const file = ui.file.files?.[0];
      ui.file.value = '';
      if (file) void this.load(file);
    });
    ui.toggle.addEventListener('click', () => {
      if (mosaic?.active) this.exit();
      else this.applyGesture('reveal');
      this.sync();
    });
    ui.clear.addEventListener('click', () => {
      this.loading?.abort();
      this.loading = undefined;
      this.standalonePhoto = false;
      this.error = '';
      ui.file.value = '';
      mosaic?.replace(null);
      this.sync();
    });
    this.sync();
  }

  get gestureMode(): MosaicGestureMode {
    // Preserve the V latch while a borrowed photo finishes its exit animation.
    if (this.mosaic?.active || (!this.standalonePhoto && this.blocksAlbum && this.albumPhoto())) return 'active';
    return this.canReveal ? 'ready' : 'empty';
  }

  get blocksAlbum() {
    return this.mosaic?.displayed ?? false;
  }

  setHandFeedback(feedback: MosaicFeedback | undefined) {
    this.handFeedback = feedback;
  }

  albumChanged() {
    if (!this.standalonePhoto && this.mosaic?.hasPhoto) this.mosaic.replace(null);
    this.sync();
  }

  applyGesture(action: MosaicAction | undefined) {
    if (!this.mosaic) return;
    switch (action) {
      case 'reveal':
        this.reveal();
        break;
      case 'gather':
      case 'burst':
        this.exit(action);
        break;
    }
  }

  sync() {
    const active = this.mosaic?.active ?? false;
    const hasPhoto = this.mosaic?.hasPhoto ?? false;
    const canReveal = this.canReveal;
    const canClear = hasPhoto || !!this.loading || !!this.error;
    let status = '';
    if (this.loading) status = '正在读取照片…';
    else if (this.error) status = this.error;
    else if (active) status = '握拳或快速张手退出';
    else if (canReveal && this.handFeedback) status = HAND_FEEDBACK[this.handFeedback];
    else if (canReveal && this.standalonePhoto) status = '开启手势后可比耶显影';
    else if (hasPhoto) status = '正在切换照片…';
    const blocksAlbum = this.blocksAlbum;
    const key = [active, canReveal, canClear, blocksAlbum, status].join('|');
    if (key === this.presentation) return;
    this.presentation = key;
    this.ui.toggle.disabled = !active && !canReveal;
    this.ui.toggle.textContent = active ? '退出拼图' : '显影';
    this.ui.toggle.setAttribute('aria-pressed', String(active));
    this.ui.clear.disabled = !canClear;
    this.ui.album.disabled = blocksAlbum;
    this.ui.status.textContent = status;
    this.ui.status.hidden = !status;
    this.ui.status.dataset.error = String(!!this.error);
  }

  private get canReveal() {
    if (this.loading || !this.mosaic) return false;
    return this.standalonePhoto ? this.mosaic.canReveal : !this.mosaic.displayed && !!this.albumPhoto();
  }

  private reveal() {
    const mosaic = this.mosaic;
    if (!mosaic || !this.canReveal) return;
    if (!this.standalonePhoto) {
      const source = this.albumPhoto();
      if (!source) return;
      try {
        mosaic.replace(samplePhotoCanvas(source, mosaic.particleCount));
        this.error = '';
      } catch (error) {
        this.error = error instanceof Error ? error.message : '无法读取这张相册照片。';
        this.sync();
        return;
      }
    }
    if (mosaic.reveal()) this.closeAlbum();
  }

  private exit(action?: MosaicExit) {
    this.mosaic?.exit(action);
    // An album sample belongs to this reveal. The next reveal samples the currently shown print.
    if (!this.standalonePhoto) this.mosaic?.replace(null);
  }

  private async load(file: File) {
    if (!this.mosaic) return;
    this.loading?.abort();
    const controller = new AbortController();
    this.loading = controller;
    this.error = '';
    this.sync();
    try {
      const photo = await samplePhoto(file, this.mosaic.particleCount, controller.signal);
      if (controller.signal.aborted) releasePhotoCanvas(photo.canvas);
      else {
        this.standalonePhoto = true;
        this.mosaic.replace(photo);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        this.error = error instanceof Error ? error.message : '无法读取这张图片。';
      }
    } finally {
      if (this.loading === controller) {
        this.loading = undefined;
        this.sync();
      }
    }
  }
}
