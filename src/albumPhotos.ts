import { releasePhotoCanvas } from './photoSampling';

const MAX_PHOTO_EDGE = 960;

export type AlbumPhoto = {
  source: HTMLCanvasElement;
  cover: HTMLCanvasElement;
};

function copyImage(image: CanvasImageSource, x: number, y: number, width: number, height: number) {
  const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建相册照片。');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function preparePhoto(image: CanvasImageSource, width: number, height: number): AlbumPhoto {
  if (width < 1 || height < 1) throw new Error('相册照片尺寸无效。');
  const source = copyImage(image, 0, 0, width, height);
  if (width === height) return { source, cover: source };

  // The photo window is square. Keep a separate uncropped source for the mosaic.
  const edge = Math.min(width, height);
  try {
    const cover = copyImage(image, (width - edge) / 2, (height - edge) / 2, edge, edge);
    return { source, cover };
  } catch (error) {
    releasePhotoCanvas(source);
    throw error;
  }
}

export async function readAlbumPhoto(file: File, isCurrent: () => boolean) {
  let bitmap: ImageBitmap | undefined;
  if (typeof createImageBitmap === 'function') {
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // The image element may support formats the bitmap decoder cannot open.
    }
  }
  if (bitmap) {
    try {
      if (isCurrent()) return preparePhoto(bitmap, bitmap.width, bitmap.height);
      return;
    } finally {
      bitmap.close();
    }
  }
  if (!isCurrent()) return;

  const image = new Image();
  image.decoding = 'async';
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    if (isCurrent()) return preparePhoto(image, image.naturalWidth, image.naturalHeight);
  } finally {
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

export function releaseAlbumPhotos(photos: readonly AlbumPhoto[]) {
  for (const { source, cover } of photos) {
    if (cover !== source) releasePhotoCanvas(cover);
    releasePhotoCanvas(source);
  }
}
