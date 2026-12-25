/*
 * 히어로 캐릭터의 형태. 구·타원체·캡슐을 부드럽게 이어 붙여 빚고(SDF) 메시로 바꿉니다.
 * avatar.js가 이 파일을 웹 워커로 실행합니다. 얼굴·머리 모양을 바꾸려면 sculpt()를 고치세요.
 */

// 눈: 중심, 안구 반지름, 눈꺼풀이 열린 폭의 절반, 눈꼬리 기울기
export const EYE = { x: 0.318, y: 0.0, z: 0.545, r: 0.235, half: 0.182, slant: 0.075 };
// 노트북: 경첩 위치, 화면이 뒤로 젖혀진 각도, 뚜껑과 화면의 크기
export const LAPTOP = { hinge: [0, -3.02, 0.98], tilt: 0.14, w: 2.16, h: 1.40, depth: 1.36, bezel: 0.055 };
export const LIGHT = normalize3([0.52, 0.62, 0.72]);

function normalize3(v) { const l = Math.hypot(...v); return v.map(n => n / l); }

// ── 형태 빚기 ────────────────────────────────────────────────
function sculpt() {
  const { sqrt, min, max, abs, sin, cos } = Math;
  const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
  const smax = (a, b, k) => -smin(-a, -b, k);
  const ball = (x, y, z, cx, cy, cz, r) => sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - r;
  const egg = (x, y, z, cx, cy, cz, rx, ry, rz) => {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
    const k0 = sqrt(px * px + py * py + pz * pz);
    const k1 = sqrt((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2);
    return k1 < 1e-6 ? -min(rx, ry, rz) : k0 * (k0 - 1) / k1;
  };
  const rod = (x, y, z, a, b, ra, rb) => {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
    const h = max(0, min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
    return sqrt((px - bx * h) ** 2 + (py - by * h) ** 2 + (pz - bz * h) ** 2) - ra - (rb - ra) * h;
  };
  // 베지어를 따라가는 머리 가닥
  const lock = (p0, p1, p2, r0, r1, r2, n = 30) => {
    const at = t => [0, 1, 2].map(i => (1 - t) ** 2 * p0[i] + 2 * t * (1 - t) * p1[i] + t * t * p2[i]);
    const rad = t => (1 - t) ** 2 * r0 + 2 * t * (1 - t) * r1 + t * t * r2;
    const segs = [];
    for (let i = 0; i < n; i++) segs.push([at(i / n), at((i + 1) / n), rad(i / n), rad((i + 1) / n)]);
    // 여섯 마디씩 묶어 둘러싼 구를 만들고, 결과에 영향을 못 주는 묶음은 건너뜀
    const groups = [];
    for (let i = 0; i < n; i += 6) {
      const part = segs.slice(i, i + 6), c = at(Math.min(1, (i + part.length / 2) / n));
      const from = p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
      groups.push({ c, part, reach: max(...part.map(q => max(from(q[0]) + q[2], from(q[1]) + q[3]))) });
    }
    return (x, y, z, limit = 9) => {
      let d = limit;
      for (const { c, part, reach } of groups) {
        if (ball(x, y, z, c[0], c[1], c[2], reach) >= d) continue;
        for (const q of part) d = min(d, rod(x, y, z, q[0], q[1], q[2], q[3]));
      }
      return d;
    };
  };

  // 얼굴은 인형처럼 단순하게: 큰 덩어리 몇 개만 부드럽게 잇고 잔주름은 만들지 않음
  const SLIM = [1.0, 1.03, 1.065, 1.09, 1.125, 1.175, 1.235, 1.27, 1.25, 1.15]; // y = -0.10부터 0.10 간격으로 좁히는 정도
  const slim = y => {
    const at = min(SLIM.length - 1.001, max(0, (-0.10 - y) / 0.10)), i = Math.floor(at), f = at - i;
    const [a, b, c, e] = [-1, 0, 1, 2].map(k => SLIM[min(SLIM.length - 1, max(0, i + k))]);
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - e + f * (3 * (b - c) + e - a)));
  };
  const head = (x0, y, z) => {
    // 눈 아래부터 턱까지 서서히 좁혀 날렵한 얼굴선을 만듦 (목은 그대로)
    const x = x0 * slim(y), s = abs(x);
    let d = egg(x, y, z, 0, 0.24, -0.10, 0.82, 0.92, 0.92);
    d = smin(d, egg(x, y, z, 0, -0.30, 0.13, 0.665, 0.62, 0.66), 0.36);
    d = smin(d, ball(s, y, z, 0.25, -0.54, 0.20, 0.255), 0.28);
    d = smin(d, egg(x, y, z, 0, -0.825, 0.40, 0.190, 0.165, 0.19), 0.27);
    d = smin(d, ball(s, y, z, 0.36, -0.24, 0.47, 0.25), 0.28);
    // 얕은 눈자리와 안구를 덮은 눈꺼풀. 눈이 열린 모양은 avatar.js의 셰이더가 그림
    d = smax(d, -egg(s, y, z, EYE.x + 0.01, EYE.y + 0.01, 0.94, 0.27, 0.15, 0.175), 0.18);
    d = smin(d, egg(s, y, z, EYE.x, EYE.y, EYE.z, EYE.r + 0.03, EYE.r - 0.015, EYE.r + 0.010), 0.10);
    // 코: 낮은 콧대, 둥근 코끝, 양옆 콧방울
    d = smin(d, rod(x, y, z, [0, 0.02, 0.785], [0, -0.205, 0.858], 0.026, 0.042), 0.14);
    d = smin(d, egg(x, y, z, 0, -0.246, 0.874, 0.070, 0.060, 0.066), 0.075);
    d = smin(d, egg(s, y, z, 0.074, -0.264, 0.838, 0.038, 0.037, 0.046), 0.045);
    // 입술: 코 바로 아래의 작고 도톰한 입. 산 모양 윗입술과 가운데가 볼록한 아랫입술
    const upper = smin(egg(s, y, z, 0.050, -0.533, 0.708, 0.105, 0.036, 0.064), egg(s, y, z, 0.160, -0.552, 0.676, 0.080, 0.020, 0.052), 0.04);
    const lower = egg(x, y, z, 0, -0.612, 0.676, 0.178, 0.046, 0.066);
    d = smin(d, smin(upper, lower, 0.010), 0.045);
    // 귀 (헤드폰에 가려짐)
    d = smin(d, egg(s, y, z, 0.835, -0.05, -0.06, 0.070, 0.190, 0.120), 0.07);
    return smin(d, rod(x0, y, z, [0, -0.66, -0.17], [0, -1.80, -0.20], 0.325, 0.400), 0.07);
  };

  // 가운데 가르마에서 양옆으로 둥글게 떨어지는 머리. 좌우를 조금 다르게 해서 자연스럽게
  const side = (m, dx, dy) => [
    lock([m * 0.120, 1.115, 0.52], [m * 0.37, 1.18, 0.96], [m * (0.520 + dx), 0.385 + dy, 0.770], 0.130, 0.165, 0.058),
    lock([m * 0.140, 1.135, 0.38], [m * 0.62, 1.22, 0.80], [m * (0.655 + dx), 0.31 + dy, 0.630], 0.160, 0.205, 0.085),
    lock([m * 0.150, 1.145, 0.18], [m * 0.84, 1.22, 0.54], [m * 0.775, 0.25 + dy, 0.420], 0.180, 0.230, 0.110),
    lock([m * 0.150, 1.125, -0.06], [m * 1.04, 1.16, 0.16], [m * 0.830, 0.21, 0.160], 0.190, 0.240, 0.125),
    lock([m * 0.140, 1.080, -0.34], [m * 1.04, 1.12, -0.26], [m * 0.850, 0.12, -0.200], 0.190, 0.250, 0.110)
  ];
  const locks = [...side(1, 0, 0), ...side(-1, 0.02, -0.035)];
  const hair = (x, y, z) => {
    const s = abs(x);
    let d = egg(x, y, z, 0, 0.30, -0.16, 0.90, 0.875, 0.97);
    d = smax(d, -egg(x, y, z, 0, -0.34, 0.86, 0.74, 1.145, 0.80), 0.10); // 얼굴
    d = smax(d, -egg(s, y, z, 0.93, -0.27, 0.06, 0.32, 0.42, 0.27), 0.05); // 귀 주변
    d = smax(d, -(y + 0.44 - 0.25 * z), 0.10);
    if (d < 0.6) for (const f of locks) d = smin(d, f(x, y, z, d + 0.13), 0.13);
    return smax(d, -rod(x, y, z, [0, 1.30, 0.95], [0, 1.36, -0.30], 0.085, 0.030), 0.10); // 가르마
  };

  const RAISE = 0.24; // 몸을 올려 목 길이를 조절
  const torso = (x, y0, z) => {
    const s = abs(x), y = y0 - RAISE;
    let d = egg(x, y, z, 0, -2.95, -0.24, 1.22, 1.32, 0.74);
    d = smin(d, rod(s, y, z, [0.62, -2.10, -0.26], [1.30, -2.52, -0.22], 0.40, 0.42), 0.30);
    d = smin(d, rod(x / 1.12, y, z * 1.45, [0, -3.0, -0.34], [0, -7, -0.34], 0.98, 0.98) * 0.68, 0.25);
    return smin(d, rod(s, y0, z, [0.30, -1.50, -0.26], [0.95, -1.92, -0.26], 0.18, 0.30), 0.22);
  };
  // 겉옷: 앞을 연 나일론 블루종. 소매는 넉넉하고 손목에서 조여짐
  const jacket = (x, y0, z) => {
    const s = abs(x);
    let d = torso(x, y0, z) - 0.035;
    d = smin(d, rod(s, y0, z, [1.24, -2.42, -0.22], [1.63, -3.58, 0.20], 0.43, 0.40), 0.12);
    d = smin(d, rod(s, y0, z, [1.63, -3.58, 0.20], [1.36, -3.40, 1.18], 0.40, 0.30), 0.16);
    d = smin(d, ball(s, y0, z, 1.40, -3.44, 1.10, 0.305), 0.10);
    // 천이 접히는 큰 주름
    const w = sin(y0 * 9 + s * 5 + z * 4) * sin(z * 7 - y0 * 3) * 0.022 * min(1, max(0, (s - 0.8) * 2));
    d += w;
    d = smax(d, -rod(x, y0, z, [0, -0.9, -0.15], [0, -1.90, -0.10], 0.66, 0.60), 0.06);
    const open = 0.20 + max(0, -1.45 - y0) * 0.10; // 앞여밈
    return smax(d, -max(s - open, -(z - 0.05)), 0.05);
  };
  // 안에 받쳐 입은 골지 터틀넥: 접어 내린 목, 가슴판, 소매 끝
  const knit = (x, y0, z) => {
    const s = abs(x);
    let d = max(torso(x, y0, z) + 0.02, s - 0.8);
    const c = cos(0.22), n = sin(0.22), hy = (y0 + 1.33) * c + (z + 0.17) * n, hz = (z + 0.17) * c - (y0 + 1.33) * n;
    const ring = sqrt(x * x + (hz * 0.96) ** 2) - (0.475 - hy * 0.16);
    d = smin(d, slab(ring, hy, 0, 0.088, 0.235, 1, 0.085), 0.05);
    return min(d, rod(s, y0, z, [1.355, -3.395, 1.20], [1.285, -3.345, 1.52], 0.215, 0.200));
  };
  // 헤드폰: 머리띠와 컵은 금속, 귀 닿는 쿠션은 검정
  const arc = lock([1.00, 0.10, -0.03], [1.12, 1.50, -0.03], [0, 1.335, -0.03], 0.052, 0.050, 0.060, 30);
  const cup = (x, y, z, cx, half, r) => {
    const s = abs(x), q = sqrt((y + 0.03) ** 2 + ((z + 0.03) * 1.12) ** 2);
    return smax(q - r, abs(s - cx) - half, 0.055);
  };
  const phones = (x, y, z) => {
    const d = y > 0 ? arc(abs(x), y, (z + 0.03) * 0.52 - 0.03) : 9;
    return smin(d, cup(x, y, z, 1.035, 0.070, 0.285), 0.04);
  };
  const pads = (x, y, z) => cup(x, y, z, 0.905, 0.085, 0.300);

  // 손은 avatar-body.bin에서 옴. 여기서는 노트북에 엄지 그림자를 구울 때만 씀
  const hands = (x, y, z) => rod(abs(x), y, z, [1.34, -2.96, 1.58], [0.96, -2.945, 1.82], 0.075, 0.062);
  // 모서리를 둥글린 얇은 판
  const slab = (u, v, t, hu, hv, ht, corner) => {
    const qu = abs(u) - hu + corner, qv = abs(v) - hv + corner;
    const flat = sqrt(max(qu, 0) ** 2 + max(qv, 0) ** 2) + min(max(qu, qv), 0) - corner;
    return smax(flat, abs(t) - ht, 0.02);
  };
  const [, hy, hz] = LAPTOP.hinge, tc = cos(LAPTOP.tilt), ts = sin(LAPTOP.tilt);
  const base = (x, y, z) => min(rod(x, y, z, [-0.85, hy, hz], [0.85, hy, hz], 0.036, 0.036), slab(x, z - hz - LAPTOP.depth / 2, y - hy + 0.036, LAPTOP.w / 2, LAPTOP.depth / 2, 0.036, 0.09));
  const lid = (x, y, z) => {
    const dy = y - hy, dz = z - hz;
    return slab(x, dy * tc - dz * ts - LAPTOP.h / 2, dy * ts + dz * tc, LAPTOP.w / 2, LAPTOP.h / 2, 0.024, 0.09);
  };

  const browLine = lock([0.140, 0.284, 0.795], [0.35, 0.345, 0.842], [0.530, 0.268, 0.715], 0.040, 0.050, 0.024, 12);
  const brows = (x, y, z) => {
    const s = abs(x);
    return browLine(s, y, z);
  };
  const collar = (x, y0, z) => {
    const c = cos(0.22), n = sin(0.22), hy = (y0 + 1.33) * c + (z + 0.17) * n, hz = (z + 0.17) * c - (y0 + 1.33) * n;
    return slab(sqrt(x * x + (hz * 0.96) ** 2) - (0.475 - hy * 0.16), hy + 0.06, 0, 0.088, 0.295, 1, 0.085);
  };
  return { head, hair, jacket, knit, collar, phones, pads, brows, hands, base, lid };
}

// SDF → 메시 (surface nets). 표면 근처 블록만 계산해서 빠르게 끝냄
function toMesh(sdf, lo, hi, cell, occluder, soften = 0) {
  const B = 4;
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell / B) * B + 1);
  const [nx, ny, nz] = n, sx = 1, sy = nx, sz = nx * ny;
  const val = new Float32Array(nx * ny * nz).fill(NaN);
  const id = new Int32Array(nx * ny * nz).fill(-1);
  const get = (i, j, k) => {
    const at = i + j * sy + k * sz;
    let v = val[at];
    if (v !== v) v = val[at] = sdf(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    return v;
  };
  const pos = [], cells = [], c = new Float32Array(8), half = B * cell * 0.5;
  for (let bk = 0; bk < nz - 1; bk += B) for (let bj = 0; bj < ny - 1; bj += B) for (let bi = 0; bi < nx - 1; bi += B) {
    if (Math.abs(sdf(lo[0] + bi * cell + half, lo[1] + bj * cell + half, lo[2] + bk * cell + half)) > half * 2.7) continue;
    for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
      let mask = 0;
      for (let q = 0; q < 8; q++) { c[q] = get(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)); if (c[q] < 0) mask |= 1 << q; }
      if (mask === 0 || mask === 255) continue;
      let px = 0, py = 0, pz = 0, hits = 0;
      for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
        const b = a | bit;
        if (b === a || (c[a] < 0) === (c[b] < 0)) continue;
        const t = c[a] / (c[a] - c[b]);
        px += (a & 1) + (bit === 1 ? t : 0); py += ((a >> 1) & 1) + (bit === 2 ? t : 0); pz += (a >> 2) + (bit === 4 ? t : 0);
        hits++;
      }
      id[i + j * sy + k * sz] = pos.length / 3;
      pos.push(lo[0] + (i + px / hits) * cell, lo[1] + (j + py / hits) * cell, lo[2] + (k + pz / hits) * cell);
      cells.push(i, j, k);
    }
  }
  const index = [];
  const quad = (a, b, d, e, flip) => {
    if (a < 0 || b < 0 || d < 0 || e < 0) return;
    if (flip) index.push(a, b, d, b, e, d); else index.push(a, d, b, b, d, e);
  };
  for (let v = 0; v < cells.length; v += 3) {
    const i = cells[v], j = cells[v + 1], k = cells[v + 2], at = i + j * sy + k * sz, s = val[at] < 0;
    if (j && k && s !== val[at + sx] < 0) quad(id[at], id[at - sy], id[at - sz], id[at - sy - sz], s);
    if (i && k && s !== val[at + sy] < 0) quad(id[at], id[at - sz], id[at - sx], id[at - sz - sx], s);
    if (i && j && s !== val[at + sz] < 0) quad(id[at], id[at - sx], id[at - sy], id[at - sx - sy], s);
  }
  const count = pos.length / 3, out = new Float32Array(count * 8), e = 0.006;
  for (let v = 0; v < count; v++) {
    let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), g = sdf(x - e, y + e, z - e), h = sdf(x + e, y + e, z + e);
    const [gx, gy, gz] = normalize3([a - b - g + h, -a - b + g + h, -a + b - g + h]);
    const d = (a + b + g + h) / 4;
    x -= gx * d; y -= gy * d; z -= gz * d;
    // 틈새 차폐와 주광 그림자를 미리 구워 둠
    let ao = 0, sh = 1;
    for (const [t, w] of [[0.05, 5], [0.13, 2.2], [0.30, 0.9]]) ao += w * Math.max(0, t - occluder(x + gx * t, y + gy * t, z + gz * t));
    for (let t = 0.07; t < 1.0 && sh > 0; t *= 1.55) {
      sh = Math.min(sh, 0.5 + 0.5 * occluder(x + gx * 0.03 + LIGHT[0] * t, y + gy * 0.03 + LIGHT[1] * t, z + gz * 0.03 + LIGHT[2] * t) / (0.16 * t + 0.012));
    }
    out.set([x, y, z, gx, gy, gz, Math.exp(-ao * 1.25), Math.max(0, sh)], v * 8);
  }
  // 가닥 이음매가 가로줄로 비치지 않게 법선을 이웃과 고르게 섞음
  for (let pass = 0; pass < soften; pass++) {
    const sum = new Float32Array(count * 3);
    for (let i = 0; i < index.length; i += 3) for (let c = 0; c < 3; c++) {
      const n = out[index[i] * 8 + 3 + c] + out[index[i + 1] * 8 + 3 + c] + out[index[i + 2] * 8 + 3 + c];
      sum[index[i] * 3 + c] += n; sum[index[i + 1] * 3 + c] += n; sum[index[i + 2] * 3 + c] += n;
    }
    for (let v = 0; v < count; v++) out.set(normalize3([sum[v * 3], sum[v * 3 + 1], sum[v * 3 + 2]]), v * 8 + 3);
  }
  return { verts: out, index: new Uint32Array(index) };
}

export function build() {
  const form = sculpt();
  // 그림자 계산용: 높이에 따라 닿을 수 있는 부위만 봄
  const everything = (x, y, z) => {
    let d = y > -2 ? form.head(x, y, z) : 9;
    if (y > -0.75) d = Math.min(d, form.hair(x, y, z), form.pads(x, y, z), form.phones(x, y, z));
    if (y < -0.75) d = Math.min(d, form.knit(x, y, z), form.jacket(x, y, z));
    if (y < -1.3 && z > 0.3) d = Math.min(d, form.base(x, y, z), form.lid(x, y, z), y < -2.5 ? form.hands(x, y, z) : 9);
    return d;
  };
  return {
    collar: toMesh(form.collar, [-0.75, -1.95, -1.0], [0.75, -0.8, 0.65], 0.040, everything),
    phones: toMesh(form.phones, [-1.25, -0.45, -0.5], [1.25, 1.65, 0.5], 0.030, everything),
    pads: toMesh(form.pads, [-1.1, -0.45, -0.5], [1.1, 0.4, 0.5], 0.034, everything),
    base: toMesh(form.base, [-1.2, -3.2, 0.9], [1.2, -2.9, 2.45], 0.034, everything),
    lid: toMesh(form.lid, [-1.2, -3.15, 0.65], [1.2, -1.5, 1.1], 0.032, everything),
    head: toMesh(form.head, [-1.15, -1.85, -1.15], [1.15, 1.25, 1.15], 0.022, everything),
    hair: toMesh(form.hair, [-1.25, -0.75, -1.3], [1.25, 1.5, 1.2], 0.022, everything, 5),
    brows: toMesh(form.brows, [-0.7, 0.12, 0.5], [0.7, 0.45, 1.0], 0.018, everything)
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = () => {
    const shapes = build();
    self.postMessage(shapes, Object.values(shapes).flatMap(m => [m.verts.buffer, m.index.buffer]));
  };
}
