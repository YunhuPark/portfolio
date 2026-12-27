// 아바타의 얼굴·머리·헤드폰·노트북을 미리 계산해 assets/media/avatar-head.bin으로 저장합니다.
// src/avatar-shape.js를 고친 뒤 실행하세요:  node scripts/build-avatar.mjs
// --check: 저장된 파일이 지금의 avatar-shape.js로 만든 것인지만 확인 (CI에서 사용)
// 형식: gzip 안에 [머리말 길이][머리말 JSON][성분별 차이값]. 읽는 쪽은 avatar.js의 loadParts()
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

const source = new URL('../src/avatar-shape.js', import.meta.url), output = new URL('../assets/media/avatar-head.bin', import.meta.url);
const hash = createHash('sha256').update(readFileSync(source, 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);

if (process.argv.includes('--check')) {
  const data = gunzipSync(readFileSync(output)), { source: made } = JSON.parse(data.subarray(4, 4 + data.readUInt32LE(0)).toString());
  if (made !== hash) { console.error('avatar-head.bin이 avatar-shape.js와 맞지 않습니다. node scripts/build-avatar.mjs를 실행하세요.'); process.exit(1); }
  console.log('avatar-head.bin 확인 완료');
  process.exit(0);
}

const { build } = await import(source.href);
const shapes = Object.entries(build()), info = { source: hash, scale: 0, units: [16383, 511], parts: {} }, chunks = [];
for (const [, { verts }] of shapes) for (let i = 0; i < verts.length; i += 8) info.scale = Math.max(info.scale, Math.abs(verts[i]), Math.abs(verts[i + 1]), Math.abs(verts[i + 2]));
// 16비트: 앞 값과의 차이를 부호 없는 수로 바꿔 아래 바이트끼리, 위 바이트끼리 모음 (압축이 잘 됨)
const words = (n, k, value) => {
  const out = Buffer.alloc(n * k * 2);
  for (let c = 0; c < k; c++) for (let i = 0, last = 0; i < n; i++) {
    const v = value(i, c), d = (v - last) << 16 >> 16, z = ((d << 1) ^ (d >> 31)) & 65535;
    out[c * n + i] = z & 255; out[n * k + c * n + i] = z >> 8; last = v;
  }
  chunks.push(out);
};
const bytes = (n, k, value) => {
  const out = Buffer.alloc(n * k);
  for (let c = 0; c < k; c++) for (let i = 0, last = 0; i < n; i++) { const v = value(i, c); out[c * n + i] = v - last & 255; last = v; }
  chunks.push(out);
};
for (const [name, { verts, index }] of shapes) {
  const n = verts.length / 8;
  if (n > 65536) throw new Error(`${name}: 꼭짓점이 너무 많음 (${n})`);
  info.parts[name] = { n, i: index.length };
  words(n, 3, (i, c) => Math.round(verts[i * 8 + c] / info.scale * info.units[0]));
  words(n, 3, (i, c) => Math.round(verts[i * 8 + 3 + c] * info.units[1])); // 얼굴의 윤기가 층지지 않게 손·옷(8비트)보다 곱게
  bytes(n, 2, (i, c) => Math.round(Math.min(1, verts[i * 8 + 6 + c]) * 255));
  words(index.length, 1, i => index[i]);
}
const head = Buffer.from(JSON.stringify(info)), size = Buffer.alloc(4);
size.writeUInt32LE(head.length);
const file = gzipSync(Buffer.concat([size, head, ...chunks]), { level: 9 });
writeFileSync(output, file);
console.log(`avatar-head.bin ${(file.length / 1024).toFixed(0)}KB`, info.parts);
