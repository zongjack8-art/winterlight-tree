import { seeded } from './sceneMath';

const MAX_SAMPLE_EDGE = 420;
const MAX_TEXTURE_EDGE = 1536;
const EDGE_FRACTION = 0.065;

type Grid = { columns: number; rows: number };

export type SampledPhoto = {
  positions: Float32Array;
  colors: Uint8Array;
  width: number;
  height: number;
  grid: Grid;
  canvas: HTMLCanvasElement;
};

function chooseGrid(widthRatio: number, heightRatio: number, count: number): Grid {
  const wide = widthRatio >= heightRatio;
  const aspect = wide ? widthRatio / heightRatio : heightRatio / widthRatio;
  const lower = Math.max(1, Math.floor(Math.sqrt(count / aspect)));
  const upper = Math.min(count, lower + 1);
  const error = (side: number) => Math.abs(Math.log(Math.floor(count / side) / (side * aspect)));
  const short = error(upper) < error(lower) ? upper : lower;
  const long = Math.floor(count / short);
  return wide ? { columns: long, rows: short } : { columns: short, rows: long };
}

function samplePixels(image: ImageData, widthRatio: number, heightRatio: number, grid: Grid, count: number) {
  const { width, height, data } = image;
  const { columns, rows } = grid;
  const cells = columns * rows;
  const stepX = widthRatio / columns;
  const stepY = heightRatio / rows;
  const positions = new Float32Array(count * 4);
  const colors = new Uint8Array(count * 4);
  const random = seeded(340428);
  const edgeCount = Math.round(cells * EDGE_FRACTION);
  const interior = (layer: number) => Math.max(0, columns - layer * 2) * Math.max(0, rows - layer * 2);
  let layers = 0;
  while (cells - interior(layers + 1) <= edgeCount) layers++;
  const partialLayer = (edgeCount - cells + interior(layers)) / (interior(layers) - interior(layers + 1));
  let edgeStride = 0.5;

  for (let i = 0; i < cells; i++) {
    const column = i % columns;
    const row = Math.floor(i / columns);
    const x = Math.floor((column + 0.5) * width / columns);
    const y = Math.floor((row + 0.5) * height / rows);
    const offset = i * 4;
    const source = (y * width + x) * 4;
    positions[offset] = (column + 0.5 + (random() - 0.5) * 0.20) * stepX - widthRatio * 0.5;
    positions[offset + 1] = heightRatio * 0.5 - (row + 0.5 + (random() - 0.5) * 0.20) * stepY;
    positions[offset + 2] = (random() - 0.5) * 0.19;
    const layer = Math.min(column, row, columns - 1 - column, rows - 1 - row);
    if (layer < layers) positions[offset + 3] = 1;
    if (layer === layers) {
      edgeStride += partialLayer;
      if (edgeStride >= 1) {
        positions[offset + 3] = 1;
        edgeStride--;
      }
    }
    colors[offset] = data[source];
    colors[offset + 1] = data[source + 1];
    colors[offset + 2] = data[source + 2];
    colors[offset + 3] = data[source + 3];
  }
  // Spare points follow the same transition and stay transparent in the settled grid.
  for (let i = cells; i < count; i++) {
    const source = Math.floor((i - cells) * cells / (count - cells)) * 4;
    positions.set(positions.subarray(source, source + 3), i * 4);
  }
  return { positions, colors };
}

export function releasePhotoCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

function sampleImage(image: CanvasImageSource, width: number, height: number, count: number): SampledPhoto {
  if (width < 1 || height < 1) throw new Error('照片尺寸无效。');
  const sampleCanvas = document.createElement('canvas');
  let textureCanvas: HTMLCanvasElement | undefined;
  try {
    const longest = Math.max(width, height);
    const widthRatio = width / longest;
    const heightRatio = height / longest;
    const grid = chooseGrid(widthRatio, heightRatio, count);
    const samplingScale = Math.min(1, MAX_SAMPLE_EDGE / Math.max(grid.columns, grid.rows));
    sampleCanvas.width = Math.max(1, Math.round(grid.columns * samplingScale));
    sampleCanvas.height = Math.max(1, Math.round(grid.rows * samplingScale));
    const context = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('浏览器无法读取图片像素。');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, sampleCanvas.width, sampleCanvas.height);
    const pixels = context.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
    const samples = samplePixels(pixels, widthRatio, heightRatio, grid, count);

    textureCanvas = document.createElement('canvas');
    const textureEdge = Math.min(longest, MAX_TEXTURE_EDGE);
    textureCanvas.width = Math.max(1, Math.round(widthRatio * textureEdge));
    textureCanvas.height = Math.max(1, Math.round(heightRatio * textureEdge));
    const textureContext = textureCanvas.getContext('2d');
    if (!textureContext) throw new Error('浏览器无法创建照片底图。');
    textureContext.imageSmoothingQuality = 'high';
    textureContext.drawImage(image, 0, 0, textureCanvas.width, textureCanvas.height);
    if (!samples.colors.some((alpha, i) => i % 4 === 3 && alpha > 0)) {
      const rgba = textureContext.getImageData(0, 0, textureCanvas.width, textureCanvas.height).data;
      if (!rgba.some((alpha, i) => i % 4 === 3 && alpha > 0)) {
        throw new Error('这张图片完全透明，请选择有可见内容的照片。');
      }
    }
    return { ...samples, width: widthRatio, height: heightRatio, grid, canvas: textureCanvas };
  } catch (error) {
    if (textureCanvas) releasePhotoCanvas(textureCanvas);
    throw error;
  } finally {
    releasePhotoCanvas(sampleCanvas);
  }
}

export function samplePhotoCanvas(canvas: HTMLCanvasElement, count: number): SampledPhoto {
  return sampleImage(canvas, canvas.width, canvas.height, count);
}

export async function samplePhoto(file: File, count: number, signal: AbortSignal): Promise<SampledPhoto> {
  signal.throwIfAborted();
  const image = new Image();
  image.decoding = 'async';
  const url = URL.createObjectURL(file);
  const releaseImage = () => image.removeAttribute('src');
  signal.addEventListener('abort', releaseImage, { once: true });
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      signal.throwIfAborted();
      throw new Error('无法读取这张图片，请试试 JPG、PNG 或 WebP。');
    }
    signal.throwIfAborted();
    return sampleImage(image, image.naturalWidth, image.naturalHeight, count);
  } finally {
    signal.removeEventListener('abort', releaseImage);
    releaseImage();
    URL.revokeObjectURL(url);
  }
}
