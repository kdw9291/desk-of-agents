// 테스트 서버용 빈 포트. OS에게 받으므로 Windows가 예약해 둔 포트 범위
// (netsh interface ipv4 show excludedportrange)를 고르지 않는다.
// 무작위 포트는 예약 범위에 걸리면 EACCES로 서버가 뜨지 않아 테스트가 가끔 실패했다.
import { createServer } from 'node:net';

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() =>
        port > 0 ? resolve(port) : reject(new Error('빈 포트를 받지 못했습니다.')),
      );
    });
  });
}
