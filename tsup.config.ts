import { defineConfig } from 'tsup';

// dist/ 정리는 build 스크립트(scripts/clean.mjs)가 먼저 한다.
// 두 설정이 같은 폴더를 동시에 쓰므로 tsup의 clean은 끈다.
export default defineConfig([
  {
    // 서버·CLI 진입점
    entry: { cli: 'src/cli/index.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node22',
    outDir: 'dist',
    clean: false,
    sourcemap: false,
    // node: 접두사를 유지한다(collector-bundle 테스트가 내장 모듈만 쓰는지 이 접두사로 확인).
    removeNodeProtocol: false,
    banner: { js: '#!/usr/bin/env node' },
  },
  {
    // collector: hook마다 실행되는 단일 파일. 모든 내부 모듈을 한 파일로 묶는다.
    entry: { collector: 'src/collector/index.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node22',
    outDir: 'dist',
    clean: false,
    sourcemap: false,
    // node: 접두사를 유지한다(collector-bundle 테스트가 내장 모듈만 쓰는지 이 접두사로 확인).
    removeNodeProtocol: false,
    noExternal: [/.*/],
    outExtension: () => ({ js: '.mjs' }),
  },
  {
    // 브라우저 화면. 정적 파일(index.html, app.css)은 publicDir에서 그대로 복사한다.
    entry: { app: 'src/web/index.ts' },
    format: ['esm'],
    platform: 'browser',
    target: 'es2022',
    outDir: 'dist/web',
    clean: false,
    sourcemap: false,
    publicDir: 'src/web/static',
  },
]);
