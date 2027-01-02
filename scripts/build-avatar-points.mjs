// 반쪽 하트 화면(src/heart.js)에서 아바타를 이루는 입자의 자리를 미리 정해 assets/media/avatar-points.bin으로 저장합니다.
// avatar-head.bin이나 avatar-body.bin이 바뀌면 실행하세요:  node scripts/build-avatar-points.mjs
// --check: 저장된 파일이 지금의 두 파일로 만든 것인지만 확인 (CI에서 사용)
// 표면에 고르게 흩되(서로 일정 거리 이상), 넓은 간격부터 채워서 앞쪽 일부만 그려도 고르게 보입니다.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

const media = name => new URL(`../assets/media/${name}.bin`, import.meta.url), output = media('avatar-points');
const mark = createHash('sha256').update(readFileSync(media('avatar-head'))).update(readFileSync(media('avatar-body'))).digest('hex').slice(0, 16);

if (process.argv.includes('--check')) {
  if (gunzipSync(readFileSync(output)).subarray(8, 24).toString() !== mark) { console.error('avatar-points.bin이 아바타 형태와 맞지 않습니다. node scripts/build-avatar-points.mjs를 실행하세요.'); process.exit(1); }
  console.log('avatar-points.bin 확인 완료');
  process.exit(0);
}

globalThis.fetch = async url => new Response(readFileSync(url)); // avatar-parts.js가 파일을 읽을 수 있게
const { loadParts } = await import('../src/avatar-parts.js');
const shapes = { ...await loadParts('avatar-head'), ...await loadParts('avatar-body') };

// ── 삼각형 목록 (화면에 안 나오는 아래쪽과 뒷면은 뺌) ──
const NAMES = { head: 1, hair: 1, phones: 1, pads: 1, jacket: 0, knit: 0, collar: 0 }; // 1이면 고개와 함께 움직임
const faces = [], reach = [];
let total = 0, seed = 7;
const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
for (const [name, part] of Object.entries(NAMES)) {
  const { verts: v, index } = shapes[name];
  for (let i = 0; i < index.length; i += 3) {
    const corners = [index[i] * 8, index[i + 1] * 8, index[i + 2] * 8], [a, b, c] = corners;
    const y = (v[a + 1] + v[b + 1] + v[c + 1]) / 3, back = v[a + 5] + v[b + 5] + v[c + 5] < -1.5;
    if (y < -2.9 || back || (name === 'collar' && y < -1.77)) continue;
    const e = [0, 1, 2].map(k => v[b + k] - v[a + k]), f = [0, 1, 2].map(k => v[c + k] - v[a + k]);
    const area = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2;
    if (!(area > 0)) continue;
    total += area * (part ? 2.2 : 1);
    reach.push(total); faces.push({ v, corners, part, name });
  }
}
// 눈·눈썹·입은 촘촘하게, 옷은 성기게
function spacing(name, x, y, z) {
  const near = (cx, cy, rx, ry) => ((Math.abs(x) - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
  if (name === 'head') {
    if (z > 0.4 && near(0.318, 0, 0.24, 0.13)) return 0.42;
    if (z > 0.4 && near(0.33, 0.2, 0.27, 0.08)) return 0.6;
    if (z > 0.5 && near(0, -0.575, 0.33, 0.12)) return 0.48;
    return 0.74;
  }
  return { hair: 0.8, phones: 0.72, pads: 0.72, jacket: 1.2 }[name] || 0.95;
}

const points = [];
for (const gap of [0.06, 0.043, 0.031, 0.0235, 0.0195]) {
  const cell = gap * 1.2, grid = new Map();
  const key = (x, y, z) => (x + 500) * 1048576 + (y + 500) * 1024 + z + 500, at = p => [0, 1, 2].map(k => Math.floor(p[k] / cell));
  const put = p => { const k = key(...at(p)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); };
  const crowded = (p, limit) => {
    const [x, y, z] = at(p);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      if (grid.get(key(x + i, y + j, z + k))?.some(q => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2 < limit)) return true;
    }
    return false;
  };
  points.forEach(put);
  for (let miss = 0; miss < 400;) {
    const pick = random() * total;
    let low = 0, high = reach.length - 1;
    while (low < high) { const middle = (low + high) >> 1; if (reach[middle] < pick) low = middle + 1; else high = middle; }
    const { v, corners: [a, b, c], part, name } = faces[low];
    let s = random(), t = random();
    if (s + t > 1) { s = 1 - s; t = 1 - t; }
    const p = [0, 1, 2, 3, 4, 5].map(k => v[a + k] + (v[b + k] - v[a + k]) * s + (v[c + k] - v[a + k]) * t);
    p.push(part);
    if (crowded(p, (gap * spacing(name, p[0], p[1], p[2])) ** 2)) { miss++; continue; }
    points.push(p); put(p); miss = 0;
  }
}

const n = points.length, scale = points.reduce((most, p) => Math.max(most, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])), 0), data = Buffer.alloc(24 + n * 10);
data.writeUInt32LE(n, 0); data.writeFloatLE(scale, 4); data.write(mark, 8);
points.forEach((p, i) => {
  const long = Math.hypot(p[3], p[4], p[5]) || 1;
  for (let k = 0; k < 3; k++) {
    data.writeInt16LE(Math.round(p[k] / scale * 32767), 24 + (k * n + i) * 2);
    data.writeInt8(Math.round(p[3 + k] / long * 127), 24 + n * 6 + k * n + i);
  }
  data[24 + n * 9 + i] = p[6];
});
const file = gzipSync(data, { level: 9 });
writeFileSync(output, file);
console.log(`avatar-points.bin ${(file.length / 1024).toFixed(0)}KB, 점 ${n}개`);
