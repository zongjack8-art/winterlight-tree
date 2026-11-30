import {
  CanvasTexture, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, OrthographicCamera,
  PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three';

const PAPER = '#f5efe0';
export const PRINT_RESOLUTION = 840;

export function drawAlbumCover(target: HTMLCanvasElement, cover: HTMLCanvasElement, resolution: number) {
  target.width = target.height = resolution;
  const context = target.getContext('2d', { alpha: false })!;
  context.fillStyle = PAPER;
  context.fillRect(0, 0, resolution, resolution);
  context.imageSmoothingQuality = 'high';
  context.drawImage(cover, 0, 0, resolution, resolution);
}

// Render the photo face once per print. The existing CSS transform moves the whole card.
export class PolaroidPrint {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly material = new MeshBasicMaterial({ toneMapped: false, transparent: true });
  private renderer: WebGLRenderer | null | undefined;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.camera.position.z = 1;
    this.scene.add(new Mesh(new PlaneGeometry(2, 2), this.material));
  }

  show(cover: HTMLCanvasElement) {
    this.release();
    if (this.renderer === undefined) this.renderer = this.createRenderer();
    const renderer = this.renderer;
    if (!renderer || renderer.getContext().isContextLost()) return false;

    const texture = new CanvasTexture(cover);
    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1);
    this.material.map = texture;
    this.material.needsUpdate = true;
    const resolution = Math.min(PRINT_RESOLUTION, cover.width);
    if (this.canvas.width !== resolution || this.canvas.height !== resolution) {
      renderer.setSize(resolution, resolution, false);
    }
    renderer.render(this.scene, this.camera);
    return true;
  }

  release() {
    this.material.map?.dispose();
    this.material.map = null;
  }

  private createRenderer() {
    try {
      const context = this.canvas.getContext('webgl2', {
        alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true,
      });
      if (!context) return null;
      const renderer = new WebGLRenderer({ canvas: this.canvas, context, antialias: false });
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.setClearColor(PAPER);
      return renderer;
    } catch {
      return null;
    }
  }
}
