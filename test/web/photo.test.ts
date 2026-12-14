import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PHOTO_SETTINGS,
  ENCODE_STEPS,
  fitRect,
  PHOTO_MAX_CHARS,
  PHOTO_MAX_EDGE,
  readPhoto,
  readPhotoSettings,
  scaledSize,
  veilColor,
} from '../../src/web/photo.js';

describe('배경 사진 설정 읽기', () => {
  it('저장된 값이 없거나 깨졌으면 기본값', () => {
    // then
    expect(readPhotoSettings(null)).toEqual(DEFAULT_PHOTO_SETTINGS);
    expect(readPhotoSettings('{not json')).toEqual(DEFAULT_PHOTO_SETTINGS);
    expect(readPhotoSettings('"text"')).toEqual(DEFAULT_PHOTO_SETTINGS);
  });

  it('범위를 넘는 값은 끝으로 맞추고 모르는 값은 항목별로 기본값', () => {
    // when
    const settings = readPhotoSettings(
      JSON.stringify({ fit: 'stretch', blur: 99, veil: -5, pixelate: 'yes' }),
    );
    // then
    expect(settings).toEqual({
      fit: DEFAULT_PHOTO_SETTINGS.fit,
      blur: 12,
      veil: 0,
      pixelate: DEFAULT_PHOTO_SETTINGS.pixelate,
    });
  });

  it('올바른 값은 그대로(소수는 반올림)', () => {
    // when
    const settings = readPhotoSettings(
      JSON.stringify({ fit: 'contain', blur: 4.6, veil: 60, pixelate: false }),
    );
    // then
    expect(settings).toEqual({ fit: 'contain', blur: 5, veil: 60, pixelate: false });
  });
});

describe('저장된 사진 읽기', () => {
  it('webp·jpeg·png base64 data URL만 쓴다', () => {
    // then
    expect(readPhoto('data:image/webp;base64,AAAA')).toBe('data:image/webp;base64,AAAA');
    expect(readPhoto('data:image/jpeg;base64,AA+/Aw==')).toBe('data:image/jpeg;base64,AA+/Aw==');
    expect(readPhoto(null)).toBeNull();
    expect(readPhoto('data:image/svg+xml;base64,AAAA')).toBeNull();
    expect(readPhoto('data:text/html;base64,AAAA')).toBeNull();
    expect(readPhoto('https://example.com/a.png')).toBeNull();
    expect(readPhoto('data:image/png;base64,AA AA')).toBeNull();
  });

  it('상한을 넘는 값은 버린다', () => {
    // given
    const big = `data:image/webp;base64,${'A'.repeat(PHOTO_MAX_CHARS)}`;
    // then
    expect(readPhoto(big)).toBeNull();
  });
});

describe('줄일 크기', () => {
  it('긴 변을 1440px로 맞추고 비율을 지킨다', () => {
    // then
    expect(PHOTO_MAX_EDGE).toBe(1440);
    expect(scaledSize(4032, 3024)).toEqual({ width: 1440, height: 1080 });
    expect(scaledSize(3024, 4032)).toEqual({ width: 1080, height: 1440 });
  });

  it('작은 사진은 키우지 않는다', () => {
    // then
    expect(scaledSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('아주 가는 사진도 0px이 되지 않는다', () => {
    // then
    expect(scaledSize(10_000, 2)).toEqual({ width: 1440, height: 1 });
  });

  it('상한을 넘으면 크기·품질을 차례로 낮춘다', () => {
    // then
    const edges = ENCODE_STEPS.map((s) => s.edge);
    expect(edges[0]).toBe(PHOTO_MAX_EDGE);
    expect([...edges].sort((a, b) => b - a)).toEqual(edges);
  });
});

describe('맞추기', () => {
  it('cover는 상자를 가득 채우고 가운데를 남긴다', () => {
    // when: 세로 사진을 가로 상자에
    const rect = fitRect(1000, 2000, 400, 200, 'cover');
    // then
    expect(rect).toEqual({ x: 0, y: -300, width: 400, height: 800 });
  });

  it('contain은 사진 전부가 보이게 가운데 둔다', () => {
    // when
    const rect = fitRect(1000, 2000, 400, 200, 'contain');
    // then
    expect(rect).toEqual({ x: 150, y: 0, width: 100, height: 200 });
  });
});

describe('덮개 색', () => {
  it('주간은 흰색, 야간은 어두운 색, 농도는 0~80%', () => {
    // then
    expect(veilColor('day', 25)).toBe('rgba(255,255,255,0.25)');
    expect(veilColor('night', 40)).toBe('rgba(14,17,28,0.40)');
    expect(veilColor('day', 200)).toBe('rgba(255,255,255,0.80)');
  });
});
