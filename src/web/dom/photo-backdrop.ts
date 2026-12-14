// 오피스 배경 사진 그리기. 사진·설정·테마·캔버스 크기가 바뀔 때만 배경 한 장을 만들어 두고,
// 매 프레임에는 그 한 장을 먼저 깐 뒤 스킨이 그 위에 그린다(스킨은 사진을 모른다).
import { fitRect, veilColor, type PhotoSettings, DEFAULT_PHOTO_SETTINGS } from '../photo.js';
import type { ThemeId } from '../theme.js';

export class PhotoBackdrop {
  private image: HTMLImageElement | null = null;
  private loaded = false;
  private settings: PhotoSettings = DEFAULT_PHOTO_SETTINGS;
  private theme: ThemeId = 'day';
  private cache: HTMLCanvasElement | null = null;
  private cacheKey = '';
  private listeners: (() => void)[] = [];

  /** 사진을 다 읽었거나 지웠을 때(스킨을 사진용으로 바꿔 끼우려고) */
  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  /** 사진이 읽혀 그릴 수 있는가 */
  get active(): boolean {
    return this.loaded;
  }

  setPhoto(dataUrl: string | null): void {
    this.cacheKey = '';
    this.loaded = false;
    if (dataUrl === null) {
      this.image = null;
      this.emit();
      return;
    }
    const image = new Image();
    this.image = image;
    image.addEventListener('load', () => {
      if (this.image !== image) return; // 그 사이 다른 사진을 골랐다
      this.loaded = true;
      this.cacheKey = '';
      this.emit();
    });
    image.addEventListener('error', () => {
      if (this.image !== image) return;
      this.image = null;
      this.emit();
    });
    image.src = dataUrl;
  }

  setSettings(settings: PhotoSettings): void {
    this.settings = settings;
  }

  setTheme(theme: ThemeId): void {
    this.theme = theme;
  }

  /**
   * 캔버스 크기(width×height)에 맞춘 배경 한 장. 사진이 없으면 null.
   * logical: 사무실 논리 해상도(픽셀 느낌일 때 이 크기로 줄였다가 보간 없이 키운다)
   */
  render(
    width: number,
    height: number,
    logicalWidth: number,
    logicalHeight: number,
  ): HTMLCanvasElement | null {
    const image = this.image;
    if (!image || !this.loaded) return null;
    const s = this.settings;
    const key = [width, height, logicalWidth, s.fit, s.blur, s.veil, s.pixelate, this.theme].join(
      '|',
    );
    if (this.cache && key === this.cacheKey) return this.cache;

    const canvas = this.cache ?? document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, width, height);
    if (s.pixelate) {
      // 논리 해상도로 줄여 그린 뒤 보간 없이 키운다. 흐림도 줄인 비율만큼 줄인다
      const small = document.createElement('canvas');
      small.width = logicalWidth;
      small.height = logicalHeight;
      const sctx = small.getContext('2d');
      if (!sctx) return null;
      drawFitted(sctx, image, logicalWidth, logicalHeight, s, (s.blur * logicalWidth) / width);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, width, height);
    } else {
      drawFitted(ctx, image, width, height, s, s.blur);
    }
    ctx.fillStyle = veilColor(this.theme, s.veil);
    ctx.fillRect(0, 0, width, height);
    this.cache = canvas;
    this.cacheKey = key;
    return canvas;
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

function drawFitted(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  settings: PhotoSettings,
  blur: number,
): void {
  const rect = fitRect(image.naturalWidth, image.naturalHeight, width, height, settings.fit);
  // 흐리면 가장자리가 비쳐 보이므로 채우기일 때는 흐림만큼 넓혀 그린다
  const grow = settings.fit === 'cover' ? blur * 2 : 0;
  if (blur > 0) ctx.filter = `blur(${blur.toFixed(2)}px)`;
  ctx.drawImage(image, rect.x - grow, rect.y - grow, rect.width + grow * 2, rect.height + grow * 2);
  ctx.filter = 'none';
}
