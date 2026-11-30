import {
  CanvasTexture, DirectionalLight, EquirectangularReflectionMapping, Group, HemisphereLight,
  MathUtils, PerspectiveCamera, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
  ACESFilmicToneMapping,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createAtmosphere, createSky, createStardustFloor } from './atmosphere';
import type { SpinDirection } from './hands/types';
import { damp, Spring } from './motion';
import { createOrnaments, PHOTO_NODES } from './ornaments';
import { particleFrame } from './particleMaterial';
import { PhotoMosaic } from './photoMosaic';
import { createRibbons } from './ribbons';
import { TREE_CENTER } from './sceneMath';
import { Themes, type ThemeName } from './themes';
import { createTopper } from './topper';
import { createTreeParticles } from './treeParticles';

type Framing = {
  width: number;
  height: number;
  top: number;
  bottom: number;
  photoBottom: number;
  photoFooter: number;
  photoWidthBetweenDocks: number;
};

function studioReflection() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d')!;
  const sky = context.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#54677a');
  sky.addColorStop(0.35, '#263941');
  sky.addColorStop(0.54, '#3e3026');
  sky.addColorStop(1, '#141c2b');
  context.fillStyle = sky;
  context.fillRect(0, 0, 256, 128);

  function softbox(x: number, y: number, width: number, height: number, color: string) {
    context.save();
    context.translate(x, y);
    context.scale(width, height);
    const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, color);
    glow.addColorStop(0.42, color);
    glow.addColorStop(1, 'transparent');
    context.fillStyle = glow;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  }
  softbox(96, 40, 44, 26, '#fff0d7');
  softbox(183, 39, 23, 46, '#d1ebff');
  softbox(49, 58, 26, 13, '#dba56d');
  softbox(224, 75, 35, 20, '#718d9d');

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.mapping = EquirectangularReflectionMapping;
  return texture;
}

export class WinterScene {
  private readonly renderer: WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(37, 1, 0.12, 100);
  private readonly root = new Group();
  private readonly themes = new Themes();
  private readonly frame = particleFrame();
  private readonly tree = createTreeParticles(this.frame, this.themes.colors);
  private readonly ribbons = createRibbons(this.frame, this.themes.colors);
  readonly mosaic = new PhotoMosaic(this.tree);
  private readonly bloom = new UnrealBloomPass(new Vector2(1, 1), 0.37, 0.56, 0.91);
  private readonly sky = createSky(this.frame, this.themes.colors);
  private readonly atmosphere = createAtmosphere(this.frame, this.themes.colors);
  private readonly floor = createStardustFloor(this.frame, this.themes.colors);
  private readonly ornaments = createOrnaments(this.frame, this.themes);
  private readonly topper = createTopper(this.frame, this.themes.colors);
  private readonly key = new DirectionalLight(this.themes.colors.key, 2.85);
  private readonly fill = new DirectionalLight(this.themes.colors.fill, 1.6);
  private readonly hemi = new HemisphereLight(this.themes.colors.snow, this.themes.colors.haze, 0.82);
  private readonly morph = new Spring(6.15);
  private readonly lookAt = new Vector3(0, TREE_CENTER, 0);
  private readonly probe = new Vector3();
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private width = 1;
  private height = 1;
  private treeDistance = 23;
  private framingDistance = 23;
  private time = 0;
  private yaw = 0.14;
  private yawTarget = 0.14;
  private pitch = 0.132;
  private pitchTarget = 0.132;
  private yawVelocity = 0;
  private rootAngle = 0;
  private rootSpeed = 0.098;
  private lastDragged = 0;
  private dragging = false;
  private maxDpr = 1;
  private dpr = 1;
  private frameWindow = 0;
  private frameCount = 0;
  private fastWindows = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas, alpha: false, antialias: false, powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene.environment = studioReflection();
    this.scene.environmentIntensity = 1.37;
    this.key.position.set(-4, 12, 8);
    this.fill.position.set(4, 7, -6);
    this.scene.add(
      this.sky.mesh, this.key, this.fill, this.hemi, this.root,
      this.atmosphere.group, this.floor.group, this.mosaic.underlay,
    );
    this.root.add(
      this.tree,
      this.ribbons,
      this.ornaments.group,
      this.topper.group,
    );

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize({ width, height, top, bottom, photoBottom, photoFooter, photoWidthBetweenDocks }: Framing) {
    const sizeChanged = width !== this.width || height !== this.height;
    this.width = width;
    this.height = height;
    const fov = MathUtils.degToRad(this.camera.fov);
    const fit = 2 * Math.tan(fov / 2);
    const available = Math.max(height * 0.37, bottom - top);
    const verticalDistance = height * 10.24 / (available * fit);
    const horizontalDistance = height * 8.35 / (width * 0.96 * fit);
    this.treeDistance = Math.max(verticalDistance, horizontalDistance);
    this.framingDistance = this.treeDistance * MathUtils.lerp(1, 0.71, this.morph.value);

    const midpoint = (top + bottom) / 2;
    this.camera.setViewOffset(width, height, 0, height * 0.5 - midpoint, width, height);
    this.sky.framing.set(Math.max(1, width / height), 1 - midpoint / height);
    this.mosaic.resize({
      width,
      height,
      top,
      dockTop: Math.max(top + Math.min(92, height * 0.24), photoBottom),
      footerTop: photoFooter,
      widthBetweenDocks: photoWidthBetweenDocks,
      cameraCenter: midpoint,
      pixelScale: height / fit,
    });

    if (sizeChanged) {
      this.maxDpr = Math.min(window.devicePixelRatio || 1, 1.65, Math.sqrt(1_850_000 / (width * height)));
      this.dpr = Math.max(0.5, this.maxDpr);
      this.resizeBuffers();
    }
  }

  private resizeBuffers() {
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(this.width, this.height);
    this.frame.uDpr.value = this.dpr;
    this.frame.uPixelScale.value = this.height * this.dpr / (2 * Math.tan(MathUtils.degToRad(this.camera.fov / 2)));
  }

  selectTheme(name: ThemeName) {
    this.themes.select(name);
  }

  startDrag() {
    this.dragging = true;
    this.yawVelocity = 0;
  }

  orbit(dx: number, dy: number, duration: number) {
    const turn = -dx * 0.0061;
    this.yawTarget += turn;
    this.pitchTarget = MathUtils.clamp(this.pitchTarget + dy * 0.0038, -0.09, 0.36);
    const velocity = MathUtils.clamp(turn / Math.max(0.011, duration), -4.5, 4.5);
    this.yawVelocity = MathUtils.lerp(this.yawVelocity, velocity, 0.57);
    this.lastDragged = performance.now();
  }

  endDrag() {
    this.dragging = false;
    if (performance.now() - this.lastDragged > 90 || this.reducedMotion.matches) this.yawVelocity = 0;
  }

  update(delta: number, nebula: boolean, activeNode: number, travel: number, spin: SpinDirection) {
    const reduced = this.reducedMotion.matches;
    this.time += delta * (reduced ? 0.28 : 1);
    this.mosaic.update(delta);
    const shownNebula = this.mosaic.exitShape ?? nebula;
    const morph = MathUtils.clamp(this.morph.step(Number(shownNebula), delta * (reduced ? 2.2 : 1)), 0, 1);
    this.frame.uTime.value = this.time;
    this.frame.uMorph.value = morph;

    if (this.themes.update(delta)) {
      this.key.color.copy(this.themes.colors.key);
      this.fill.color.copy(this.themes.colors.fill);
      this.hemi.color.copy(this.themes.colors.snow);
      this.hemi.groundColor.copy(this.themes.colors.haze);
      this.ornaments.updateColors();
    }

    if (!this.dragging) {
      this.yawTarget += this.yawVelocity * delta;
      this.yawVelocity *= Math.exp(-4.55 * delta);
    }
    this.yaw = damp(this.yaw, this.yawTarget, 12, delta);
    this.pitch = damp(this.pitch, this.pitchTarget, 11, delta);
    this.framingDistance = damp(this.framingDistance, this.treeDistance * (1 - morph * 0.29), 11, delta);
    const radius = this.framingDistance * Math.cos(this.pitch);
    this.camera.position.set(
      Math.sin(this.yaw) * radius,
      TREE_CENTER + Math.sin(this.pitch) * this.framingDistance,
      Math.cos(this.yaw) * radius,
    );
    this.camera.lookAt(this.lookAt);
    this.camera.updateMatrixWorld();
    const spinTarget = shownNebula && spin ? spin * 0.52 : 0.098;
    this.rootSpeed = damp(this.rootSpeed, spinTarget, 7.5, delta);
    this.rootAngle += this.rootSpeed * delta * (reduced ? 0.28 : 1);
    this.root.rotation.y = this.rootAngle + Math.sin(morph * Math.PI / 2) * 0.47;
    const appearance = this.mosaic.appearance;
    const decorations = 1 - MathUtils.smoothstep(appearance, 0.04, 0.93);
    this.bloom.strength = 0.37 * (1 - appearance * 0.72);
    this.atmosphere.display.value = 1 - appearance * 0.55;
    this.floor.display.value = 1 - appearance * 0.91;
    this.ribbons.visible = decorations > 0;
    this.ribbons.material.uniforms.uDisplay.value = decorations;
    this.ornaments.update(this.time, morph, activeNode, travel, decorations);
    this.topper.update(this.time, morph, this.yaw - this.root.rotation.y, decorations);
    this.root.updateMatrixWorld();
  }

  projectNode(index: number, out: Vector3) {
    return out.copy(this.ornaments.nodes[index].position).applyMatrix4(this.root.matrixWorld).project(this.camera);
  }

  findNode(from: number) {
    let nearest = from % PHOTO_NODES;
    let closest = Infinity;
    for (let i = 0; i < PHOTO_NODES; i++) {
      const index = (i + from) % PHOTO_NODES;
      const { x, y, z } = this.projectNode(index, this.probe);
      if (z < -1 || z > 1) continue;
      if (Math.abs(x) < 0.78 && Math.abs(y) < 0.67) return index;
      const distance = Math.hypot(x, y);
      if (distance < closest) {
        nearest = index;
        closest = distance;
      }
    }
    return nearest;
  }

  render(delta: number, elapsed: number) {
    this.composer.render(delta);
    if (this.time < 1.2 || elapsed > 0.5) return;
    this.frameWindow += elapsed;
    this.frameCount++;
    if (this.frameWindow < 2.0) return;
    const rate = this.frameCount / this.frameWindow;
    const floor = Math.min(0.67, this.maxDpr);
    let next = this.dpr;
    this.fastWindows = rate > 55 ? this.fastWindows + 1 : 0;
    if (rate < 49) {
      next = Math.max(floor, this.dpr * 0.86);
    } else if (this.fastWindows >= 4) {
      next = Math.min(this.maxDpr, this.dpr * 1.08);
      this.fastWindows = 0;
    }
    if (Math.abs(next - this.dpr) > 0.02) {
      this.dpr = next;
      this.resizeBuffers();
    }
    this.frameWindow = 0;
    this.frameCount = 0;
  }
}
