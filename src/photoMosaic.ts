import {
  BufferAttribute, CanvasTexture, CustomBlending, LinearFilter, MathUtils, Mesh, NormalBlending,
  OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Vector2,
} from 'three';
import { PHOTO_MOSAIC } from './photoMosaicConfig';
import { mosaicUnderlayFragment, mosaicUnderlayVertex } from './photoMosaicShader';
import { releasePhotoCanvas, type SampledPhoto } from './photoSampling';
import type { createTreeParticles } from './treeParticles';

const DURATION = 1.5;
const PHOTO_HEIGHT = 0.62;
const UNDERLAY_START = 0.70;
const UNDERLAY_EXIT_SECONDS = 0.18;

export type MosaicExit = 'return' | 'gather' | 'burst';
type MosaicFraming = {
  width: number;
  height: number;
  top: number;
  dockTop: number;
  footerTop: number;
  widthBetweenDocks: number;
  cameraCenter: number;
  pixelScale: number;
};
type Transition = {
  target: number;
  from: number;
  gather: number;
  burst: number;
  elapsed: number;
  underlayFrom: number;
  underlayLead: number;
  exit: MosaicExit;
};

export class PhotoMosaic {
  private readonly original;
  private readonly material;
  private readonly uniforms = {
    uMosaicBlend: { value: 0 },
    uMosaicGather: { value: 0 },
    uMosaicBurst: { value: 0 },
    uMosaicScale: { value: 0 },
    uMosaicCenterY: { value: 0 },
    uMosaicPointSize: { value: 1 },
    uPhotoAspect: { value: new Vector2(1, 1) },
    uMosaicStep: { value: new Vector2(1, 1) },
  };
  private readonly underlayUniforms = {
    uMosaicScale: this.uniforms.uMosaicScale,
    uMosaicCenterY: this.uniforms.uMosaicCenterY,
    uPhotoAspect: this.uniforms.uPhotoAspect,
    uPhoto: { value: null as CanvasTexture | null },
    uUnderlayOpacity: { value: 0 },
  };
  readonly underlay: Mesh<PlaneGeometry, ShaderMaterial>;
  private positions: BufferAttribute | undefined;
  private colors: BufferAttribute | undefined;
  private underlayCanvas: HTMLCanvasElement | undefined;
  private widthRatio = 0;
  private heightRatio = 0;
  private framing: MosaicFraming | undefined;
  private pendingPhoto: SampledPhoto | null | undefined;
  private transition: Transition | undefined;
  active = false;

  constructor(private readonly points: ReturnType<typeof createTreeParticles>) {
    this.original = points.material;
    this.material = this.original.clone();
    // Keep the live theme uniforms shared. The original material and its colors are preserved.
    this.material.uniforms = { ...this.original.uniforms, ...this.uniforms };
    this.material.defines = { ...this.material.defines, PHOTO_MOSAIC: 1 };
    this.material.blending = CustomBlending;
    this.material.blendSrc = OneFactor;
    this.material.blendDst = OneMinusSrcAlphaFactor;
    this.underlay = new Mesh(new PlaneGeometry(), new ShaderMaterial({
      uniforms: this.underlayUniforms,
      vertexShader: mosaicUnderlayVertex,
      fragmentShader: mosaicUnderlayFragment,
      transparent: true,
      blending: NormalBlending,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }));
    this.underlay.frustumCulled = false;
    this.underlay.renderOrder = points.renderOrder - 0.5;
    this.underlay.visible = false;
  }

  get particleCount() {
    return this.points.geometry.attributes.position.count;
  }

  get hasPhoto() {
    return this.pendingPhoto === undefined ? this.widthRatio > 0 : this.pendingPhoto !== null;
  }

  get canReveal() {
    return !this.active && this.pendingPhoto === undefined && this.widthRatio > 0;
  }

  get displayed() {
    return this.active || this.points.material === this.material;
  }

  get appearance() {
    return Math.max(this.uniforms.uMosaicBlend.value, this.uniforms.uMosaicGather.value);
  }

  get exitShape() {
    switch (this.transition?.exit) {
      case 'gather': return false;
      case 'burst': return true;
      default: return undefined;
    }
  }

  resize(framing: MosaicFraming) {
    this.framing = framing;
    this.fitPhoto();
  }

  replace(photo: SampledPhoto | null) {
    if (this.pendingPhoto && this.pendingPhoto !== photo) releasePhotoCanvas(this.pendingPhoto.canvas);
    this.pendingPhoto = photo;
    this.exit();
    if (!this.displayed) this.applyPhoto();
  }

  reveal() {
    if (!this.canReveal) return false;
    this.active = true;
    this.points.material = this.material;
    this.animate(1, 'return');
    return true;
  }

  exit(exit: MosaicExit = 'return') {
    if (!this.active) return;
    this.active = false;
    if (this.appearance > 0) this.animate(0, exit);
    else this.restore();
  }

  update(delta: number) {
    const transition = this.transition;
    if (!transition) return;
    transition.elapsed += delta;
    const progress = MathUtils.clamp(
      (transition.elapsed - transition.underlayLead) / (DURATION - transition.underlayLead), 0, 1,
    );
    const ease = MathUtils.smoothstep(progress, 0, 1);
    const blend = MathUtils.lerp(transition.from, transition.target, ease);
    this.uniforms.uMosaicBlend.value = blend;
    if (this.active) {
      const opacity = MathUtils.clamp(PHOTO_MOSAIC.underlayOpacity, 0, 1)
        * MathUtils.smoothstep(blend, UNDERLAY_START, 1);
      this.setUnderlayOpacity(MathUtils.lerp(transition.underlayFrom, opacity, ease));
    } else {
      const fade = transition.underlayLead > 0
        ? 1 - MathUtils.smoothstep(transition.elapsed, 0, transition.underlayLead)
        : 0;
      this.setUnderlayOpacity(transition.underlayFrom * fade);
    }
    const pulse = MathUtils.smoothstep(progress, 0, 0.4)
      * (1 - MathUtils.smoothstep(progress, 0.48, 1));
    this.uniforms.uMosaicGather.value = transition.exit === 'gather'
      ? MathUtils.lerp(transition.gather, 1, pulse) * (1 - MathUtils.smoothstep(progress, 0.48, 1))
      : transition.gather * (1 - ease);
    this.uniforms.uMosaicBurst.value = transition.exit === 'burst'
      ? MathUtils.lerp(transition.burst * (1 - ease), 1, pulse)
      : transition.burst * (1 - ease);
    if (progress === 1) {
      this.transition = undefined;
      if (!this.active) this.restore();
    }
  }

  private animate(target: number, exit: MosaicExit) {
    const underlayFrom = this.underlayUniforms.uUnderlayOpacity.value;
    this.transition = {
      target,
      from: this.uniforms.uMosaicBlend.value,
      gather: this.uniforms.uMosaicGather.value,
      burst: this.uniforms.uMosaicBurst.value,
      elapsed: 0,
      underlayFrom,
      underlayLead: target === 0 && underlayFrom > 0 ? UNDERLAY_EXIT_SECONDS : 0,
      exit,
    };
  }

  private restore() {
    this.transition = undefined;
    this.uniforms.uMosaicBlend.value = 0;
    this.uniforms.uMosaicGather.value = 0;
    this.uniforms.uMosaicBurst.value = 0;
    this.setUnderlayOpacity(0);
    this.points.material = this.original;
    this.applyPhoto();
  }

  private applyPhoto() {
    const photo = this.pendingPhoto;
    if (photo === undefined) return;
    this.pendingPhoto = undefined;
    this.widthRatio = photo?.width ?? 0;
    this.heightRatio = photo?.height ?? 0;
    this.setUnderlayTexture(photo?.canvas);
    if (photo) {
      this.uniforms.uPhotoAspect.value.set(photo.width, photo.height);
      this.uniforms.uMosaicStep.value.set(photo.width / photo.grid.columns, photo.height / photo.grid.rows);
    }
    if (photo && !this.positions) {
      this.positions = new BufferAttribute(photo.positions, 4);
      this.colors = new BufferAttribute(photo.colors, 4, true);
      this.points.geometry.setAttribute('aPhotoPosition', this.positions);
      this.points.geometry.setAttribute('aPhotoColor', this.colors);
    } else if (this.positions && this.colors) {
      if (photo) {
        this.positions.array.set(photo.positions);
        this.colors.array.set(photo.colors);
      } else {
        this.positions.array.fill(0);
        this.colors.array.fill(0);
      }
      this.positions.needsUpdate = true;
      this.colors.needsUpdate = true;
    }
    this.fitPhoto();
  }

  private fitPhoto() {
    if (!this.framing || !this.widthRatio || !this.heightRatio) return;
    const { width, height, top, dockTop, footerTop, widthBetweenDocks, cameraCenter, pixelScale } = this.framing;
    const widest = width * 0.86;
    const fit = (maxWidth: number, bottom: number) => {
      const available = Math.max(1, bottom - top) * 0.97;
      return Math.min(maxWidth / this.widthRatio, Math.min(height * PHOTO_HEIGHT, available) / this.heightRatio);
    };
    const above = fit(widest, dockTop);
    const between = fit(Math.min(widest, widthBetweenDocks), footerTop);
    const size = Math.max(above, between);
    const bottom = between > above ? footerTop : dockTop;
    this.uniforms.uMosaicCenterY.value = (cameraCenter - (top + bottom) * 0.5) / pixelScale;
    this.uniforms.uMosaicScale.value = size / pixelScale;
    const step = this.uniforms.uMosaicStep.value;
    this.uniforms.uMosaicPointSize.value = size * Math.max(step.x, step.y) * PHOTO_MOSAIC.pointSizeMultiplier;
  }

  private setUnderlayOpacity(opacity: number) {
    this.underlayUniforms.uUnderlayOpacity.value = opacity;
    this.underlay.visible = opacity > 0 && this.underlayUniforms.uPhoto.value !== null;
  }

  private setUnderlayTexture(canvas: HTMLCanvasElement | undefined) {
    if (canvas === this.underlayCanvas) return;
    this.underlayUniforms.uPhoto.value?.dispose();
    if (this.underlayCanvas) releasePhotoCanvas(this.underlayCanvas);
    this.underlayCanvas = canvas;
    const texture = canvas ? new CanvasTexture(canvas) : null;
    if (texture) {
      // The photo shader decodes the encoded RGB shared with the particle samples.
      texture.minFilter = LinearFilter;
      texture.generateMipmaps = false;
    }
    this.underlayUniforms.uPhoto.value = texture;
  }
}
