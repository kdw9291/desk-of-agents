// dist/ 폴더를 지운다. 운영체제마다 다른 rm 명령 대신 Node로 처리한다.
import { rmSync } from 'node:fs';

rmSync(new URL('../dist', import.meta.url), { recursive: true, force: true });
