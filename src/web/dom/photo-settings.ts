// 설정 패널의 "배경 사진": 사진 고르기·지우기, 맞추기·블러(흐림)·투명도(덮개)·픽셀 느낌.
// 고른 사진은 브라우저 안에서 긴 변 1440px 이하로 줄여 WebP(안 되면 JPEG)로 다시 인코딩한다.
// 원본·파일 이름·경로·사진 메타데이터(촬영 위치 등)는 남지 않는다. 서버로 보내지 않고 localStorage에만 둔다.
import { t } from '../i18n.js';
import {
  ENCODE_STEPS,
  PHOTO_FITS,
  PHOTO_KEY,
  PHOTO_MAX_CHARS,
  PHOTO_SETTINGS_KEY,
  readPhoto,
  readPhotoSettings,
  scaledSize,
  type PhotoFit,
  type PhotoSettings,
} from '../photo.js';
import type { PhotoBackdrop } from './photo-backdrop.js';
import { byId, el, readStored, writeStored } from './page-kit.js';

/** 이보다 큰 파일은 읽지 않는다(디코딩에 메모리를 너무 씀) */
const MAX_FILE_BYTES = 40 * 1024 * 1024;

type PhotoError = 'read' | 'tooBig' | 'storage';

export interface PhotoControls {
  /** 언어가 바뀌면 선택지 이름을 다시 붙인다 */
  relabel(): void;
}

/** 파일을 줄여 data URL로. 상한을 넘으면 크기·품질을 낮춰 다시 해 본다. 끝내 넘으면 null */
export async function encodePhoto(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file); // 촬영 방향(EXIF)은 브라우저가 적용한다
  try {
    for (const step of ENCODE_STEPS) {
      const size = scaledSize(bitmap.width, bitmap.height, step.edge);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, size.width, size.height);
      let url = canvas.toDataURL('image/webp', step.quality);
      // WebP 인코딩을 못 하는 브라우저는 PNG를 돌려준다 → JPEG로
      if (!url.startsWith('data:image/webp')) url = canvas.toDataURL('image/jpeg', step.quality);
      if (url.length <= PHOTO_MAX_CHARS && readPhoto(url) !== null) return url;
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export function setupPhotoSettings(backdrop: PhotoBackdrop): PhotoControls {
  const file = byId('photo-file') as HTMLInputElement;
  const clear = byId('photo-clear') as HTMLButtonElement;
  const fit = byId('photo-fit') as HTMLSelectElement;
  const blur = byId('photo-blur') as HTMLInputElement;
  const veil = byId('photo-veil') as HTMLInputElement;
  const pixelate = byId('photo-pixelate') as HTMLInputElement;
  const error = byId('photo-error');

  let settings: PhotoSettings = readPhotoSettings(readStored(PHOTO_SETTINGS_KEY));
  let hasPhoto = false;

  function showError(kind: PhotoError | null): void {
    error.hidden = kind === null;
    error.textContent = kind === null ? '' : t().page.photoErrors[kind];
  }

  function sync(): void {
    fit.value = settings.fit;
    blur.value = String(settings.blur);
    veil.value = String(settings.veil);
    pixelate.checked = settings.pixelate;
    for (const control of [clear, fit, blur, veil, pixelate]) control.disabled = !hasPhoto;
  }

  function applySettings(next: PhotoSettings, save: boolean): void {
    settings = readPhotoSettings(JSON.stringify(next));
    backdrop.setSettings(settings);
    // 사진은 그대로 두고, 다음 프레임에 새 설정으로 배경을 다시 만든다
    if (save) writeStored(PHOTO_SETTINGS_KEY, JSON.stringify(settings));
  }

  function usePhoto(dataUrl: string | null): void {
    hasPhoto = dataUrl !== null;
    backdrop.setPhoto(dataUrl);
    sync();
  }

  for (const value of PHOTO_FITS) {
    const option = el('option');
    option.value = value;
    fit.append(option);
  }

  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = ''; // 같은 파일을 다시 골라도 change가 오게
    if (!chosen) return;
    showError(null);
    if (chosen.size > MAX_FILE_BYTES) return showError('tooBig');
    encodePhoto(chosen)
      .then((dataUrl) => {
        if (dataUrl === null) return showError('tooBig');
        try {
          window.localStorage.setItem(PHOTO_KEY, dataUrl);
        } catch {
          showError('storage'); // 이번 화면에는 보여 준다
        }
        usePhoto(dataUrl);
      })
      .catch(() => showError('read'));
  });

  clear.addEventListener('click', () => {
    try {
      window.localStorage.removeItem(PHOTO_KEY);
    } catch {
      // 저장소를 쓸 수 없으면 이번 화면에서만 지운다
    }
    showError(null);
    usePhoto(null);
  });

  fit.addEventListener('change', () => {
    applySettings({ ...settings, fit: fit.value as PhotoFit }, true);
  });
  for (const [input, key] of [
    [blur, 'blur'],
    [veil, 'veil'],
  ] as const) {
    // 끄는 동안(input)은 바로 보여 주고, 놓으면(change) 저장한다
    input.addEventListener('input', () =>
      applySettings({ ...settings, [key]: Number(input.value) }, false),
    );
    input.addEventListener('change', () =>
      applySettings({ ...settings, [key]: Number(input.value) }, true),
    );
  }
  pixelate.addEventListener('change', () => {
    applySettings({ ...settings, pixelate: pixelate.checked }, true);
  });

  function relabel(): void {
    for (const option of fit.options) {
      option.textContent = t().page.photoFits[option.value as PhotoFit] ?? option.value;
    }
  }

  backdrop.setSettings(settings);
  relabel();
  usePhoto(readPhoto(readStored(PHOTO_KEY)));
  return { relabel };
}
