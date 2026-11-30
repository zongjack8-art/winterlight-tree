import { readAlbumPhoto, releaseAlbumPhotos, type AlbumPhoto } from './albumPhotos';

const MAX_PHOTOS = 9;

type AlbumControlsElements = {
  file: HTMLInputElement;
  restore: HTMLButtonElement;
  status: HTMLElement;
};

export function bindAlbumControls(
  { file, restore, status }: AlbumControlsElements,
  replace: (photos: readonly AlbumPhoto[] | null) => void,
) {
  let requestId = 0;

  function showStatus(message = '', error = false) {
    status.textContent = message;
    status.hidden = !message;
    status.dataset.error = String(error);
  }

  file.addEventListener('change', async () => {
    const selection = Array.from(file.files ?? []);
    file.value = '';
    if (!selection.length) return;

    const batch = ++requestId;
    const isCurrent = () => batch === requestId;
    const limited = selection.length > MAX_PHOTOS ? '只读取前 9 张。' : '';
    const photos: AlbumPhoto[] = [];
    let skipped = 0;
    showStatus(limited + '正在读取相册…');

    for (const image of selection.slice(0, MAX_PHOTOS)) {
      try {
        const photo = await readAlbumPhoto(image, isCurrent);
        if (photo) photos.push(photo);
      } catch {
        skipped++;
      }
      if (!isCurrent()) {
        releaseAlbumPhotos(photos);
        return;
      }
    }

    if (!photos.length) {
      showStatus(limited + '这批照片无法读取。', true);
      return;
    }
    replace(photos);
    restore.hidden = false;
    const notice = limited + (skipped ? `已跳过 ${skipped} 张无法读取的照片。` : '');
    showStatus(notice);
    if (notice) window.setTimeout(() => {
      if (isCurrent()) showStatus();
    }, 5000);
  });

  restore.addEventListener('click', () => {
    requestId++;
    file.value = '';
    replace(null);
    restore.hidden = true;
    showStatus();
  });
}
