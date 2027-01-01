/*
 * 하트에서 풀려나온 선. 프로젝트마다 단어 하나를 쓰고, 그다음 화면의 테두리가 됩니다.
 *
 * 모양은 모두 같은 개수의 점으로 이루어져서 어떤 모양에서든 다음 모양으로 풀려 갈 수 있습니다.
 * 점마다 [x, y, 진하기]. 획과 획을 잇는 구간은 진하기가 0이라 안 보입니다.
 */
import { IDEAL } from './heart-curve.js';

const COUNT = 260;
/** 단어를 쓰는 시간, 머무는 시간, 풀려서 테두리가 되는 시간(초) */
export const TIME = { write: 0.6, hold: 0.34, frame: 0.7 };
/** 단어가 나온 뒤 화면이 켜지기까지(초) */
export const WAIT = TIME.write + TIME.hold;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };

// ── 한 줄로 쓴 한글 ──
// 낱자는 0~1 상자 안의 획 목록. arc는 동그라미
const arc = (cx, cy, rx, ry) => Array.from({ length: 33 }, (_, i) => { const t = -Math.PI / 2 - i / 32 * Math.PI * 2; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]; });
const sweep = (a, c, b) => Array.from({ length: 11 }, (_, i) => { const t = i / 10, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; });
const JAMO = {
  ㄱ: [[[0, 0], [1, 0], ...sweep([1, 0], [0.98, 0.62], [0.10, 1])]], 받침ㄱ: [[[0, 0], [1, 0], [1, 1]]], ㄴ: [[[0, 0], [0, 1], [1, 1]]], ㅁ: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]],
  ㅅ: [sweep([0.52, 0], [0.48, 0.62], [0, 1]), sweep([0.50, 0.36], [0.66, 0.78], [1, 1])],
  ㅈ: [[[0.04, 0], [0.96, 0]], sweep([0.52, 0], [0.48, 0.66], [0, 1]), sweep([0.50, 0.40], [0.66, 0.80], [1, 1])],
  ㅊ: [[[0.36, 0], [0.64, 0]], [[0.04, 0.27], [0.96, 0.27]], sweep([0.52, 0.27], [0.48, 0.78], [0, 1]), sweep([0.50, 0.56], [0.66, 0.86], [1, 1])],
  ㅇ: [arc(0.5, 0.5, 0.5, 0.5)], ㅎ: [[[0.34, 0], [0.66, 0]], [[0, 0.25], [1, 0.25]], arc(0.5, 0.71, 0.34, 0.29)],
  ㅏ: [[[0.3, 0], [0.3, 1]], [[0.3, 0.46], [1, 0.46]]], ㅓ: [[[0, 0.46], [0.75, 0.46]], [[0.75, 0], [0.75, 1]]], ㅣ: [[[0.5, 0], [0.5, 1]]],
  ㅐ: [[[0.2, 0.04], [0.2, 0.96]], [[0.2, 0.48], [0.85, 0.48]], [[0.85, 0], [0.85, 1]]], ㅕ: [[[0, 0.30], [0.75, 0.30]], [[0, 0.66], [0.75, 0.66]], [[0.75, 0], [0.75, 1]]],
  ㅗ: [[[0.5, 0], [0.5, 0.9]], [[0, 0.95], [1, 0.95]]], ㅡ: [[[0, 0.5], [1, 0.5]]]
};
// 글자마다 [낱자, x, y, 너비, 높이] (글자 상자는 1 × 1)
const LETTER = {
  정: [['ㅈ', 0.02, 0.04, 0.50, 0.46], ['ㅓ', 0.58, 0, 0.40, 0.56], ['ㅇ', 0.26, 0.64, 0.56, 0.36]],
  산: [['ㅅ', 0.02, 0.03, 0.56, 0.52], ['ㅏ', 0.62, 0, 0.36, 0.64], ['ㄴ', 0.20, 0.70, 0.66, 0.28]],
  총: [['ㅊ', 0.20, 0, 0.60, 0.40], ['ㅗ', 0.04, 0.43, 0.92, 0.17], ['ㅇ', 0.24, 0.68, 0.52, 0.32]],
  액: [['ㅇ', 0.02, 0.08, 0.44, 0.42], ['ㅐ', 0.54, 0, 0.44, 0.60], ['받침ㄱ', 0.22, 0.70, 0.68, 0.30]],
  검: [['ㄱ', 0.04, 0.05, 0.46, 0.46], ['ㅓ', 0.60, 0, 0.38, 0.58], ['ㅁ', 0.24, 0.67, 0.64, 0.32]],
  색: [['ㅅ', 0.00, 0.03, 0.48, 0.52], ['ㅐ', 0.54, 0, 0.44, 0.60], ['받침ㄱ', 0.22, 0.70, 0.68, 0.30]],
  승: [['ㅅ', 0.20, 0, 0.60, 0.38], ['ㅡ', 0.02, 0.48, 0.96, 0.10], ['ㅇ', 0.24, 0.65, 0.52, 0.35]],
  인: [['ㅇ', 0.04, 0.04, 0.50, 0.48], ['ㅣ', 0.70, 0, 0.30, 0.66], ['ㄴ', 0.20, 0.72, 0.68, 0.27]],
  화: [['ㅎ', 0.06, 0, 0.52, 0.58], ['ㅗ', 0.02, 0.64, 0.62, 0.22], ['ㅏ', 0.66, 0, 0.34, 1]],
  면: [['ㅁ', 0.04, 0.05, 0.44, 0.46], ['ㅕ', 0.52, 0, 0.44, 0.62], ['ㄴ', 0.20, 0.70, 0.68, 0.28]]
};

/** 획 목록을 점 COUNT개짜리 한 줄로 */
function thread(strokes) {
  const long = list => list.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - list[i - 1][0], p[1] - list[i - 1][1]) : 0), 0);
  const gap = 3, lengths = strokes.map(long), total = lengths.reduce((a, b) => a + b, 0), room = COUNT - gap * (strokes.length - 1), out = [];
  strokes.forEach((list, n) => {
    const last = n === strokes.length - 1, points = last ? COUNT - out.length : Math.max(3, Math.round(room * lengths[n] / total)), step = lengths[n] / (points - 1);
    for (let i = 0, j = 0, walked = 0; i < points; i++) {
      const want = step * i;
      let side = Math.hypot(list[j + 1][0] - list[j][0], list[j + 1][1] - list[j][1]);
      while (j < list.length - 2 && walked + side < want) { walked += side; j++; side = Math.hypot(list[j + 1][0] - list[j][0], list[j + 1][1] - list[j][1]); }
      const t = clamp((want - walked) / (side || 1));
      out.push([mix(list[j][0], list[j + 1][0], t), mix(list[j][1], list[j + 1][1], t), 1]);
    }
    if (!last) { const a = list.at(-1), b = strokes[n + 1][0]; for (let i = 1; i <= gap; i++) out.push([mix(a[0], b[0], i / (gap + 1)), mix(a[1], b[1], i / (gap + 1)), 0]); }
  });
  return out;
}
function wordShape(word) {
  const strokes = [];
  [...word].forEach((letter, n) => { for (const [name, x, y, w, h] of LETTER[letter]) for (const stroke of JAMO[name]) strokes.push(stroke.map(([a, b]) => [n * 1.2 + x + a * w, y + b * h])); });
  return { line: thread(strokes), wide: word.length * 1.2 - 0.2 };
}
const HEART = thread([[...IDEAL, ...IDEAL.slice(0, -1).reverse().map(([x, y]) => [-x, y])]]);
const FRAME = thread([[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]);

export function createLine(canvas, words) {
  const pen = canvas.getContext('2d'), shapes = words.map(word => (word ? wordShape(word) : null));
  // 함께 움직이는 가닥. 첫 가닥이 중심이고 나머지는 움직일 때만 넓게 퍼짐
  const strands = [[0, 0, 2.4, '236,253,255', 1], [1.3, 2.1, 1.1, '141,238,255', 0.75], [4.0, 1.4, 1, '70,214,240', 0.6], [2.6, 2.9, 1, '70,214,240', 0.5], [5.4, 1.7, 0.9, '141,238,255', 0.45]];
  let size = null, now = HEART.map(() => [0, 0, 0]), from = now, word = null, age = 99, clock = 0;

  const place = (shape, x, y, w, h) => shape.map(([a, b, on]) => [x + a * w, y + b * h, on]);
  function target(stage) {
    const { screen } = size, pad = size.w < 768 ? 6 : 10;
    if (stage === 'word' && word) {
      const tall = Math.min(screen.h * 0.52, screen.w * 0.62 / word.wide);
      return place(word.line, screen.x + (screen.w - tall * word.wide) / 2, screen.y + (screen.h - tall) / 2, tall, tall);
    }
    return place(FRAME, screen.x - pad, screen.y - pad, screen.w + pad * 2, screen.h + pad * 2);
  }

  return {
    /** screen: 프로젝터가 비추는 화면의 자리 */
    layout(w, h, screen) {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
      size = { w, h, ratio, screen };
      if (age > WAIT + TIME.frame) now = target('frame');
    },
    /** 지금 모양에서 풀려나와 i번째 단어를 씀. heart면 하트 모양에서 시작 */
    write(i, heart) {
      if (!size) return;
      if (heart) { const r = Math.min(size.w, size.h) * 0.27; now = place(HEART, size.w / 2, size.h * 0.48, r, r); }
      from = now; word = shapes[i]; age = 0;
    },
    /** shown이 아니면 지우기만 함(하트가 아직 덜 열렸을 때) */
    draw(dt, shown) {
      if (!size) return;
      clock += dt; age += dt;
      if (!shown) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, canvas.width, canvas.height); return; }
      const { w, h, ratio } = size, thin = w < 768 ? 0.7 : 1, writing = age < WAIT, t = writing ? age / TIME.write : (age - WAIT) / TIME.frame;
      if (!writing && age - dt < WAIT) from = now;
      const to = target(writing ? 'word' : 'frame'), moving = t < 1;
      const swell = [];
      now = to.map((goal, i) => {
        const late = i / COUNT * 0.42, e = smooth((t - late) / 0.58), start = from[i];
        swell.push(Math.sin(e * Math.PI));
        return [mix(start[0], goal[0], e), mix(start[1], goal[1], e), mix(start[2], goal[2], e > 0.5 ? (e - 0.5) * 2 : 0) + swell[i] * 0.45];
      });
      if (moving) { // 풀려 있는 구간은 이웃한 점과 평균을 내서 모서리가 각지지 않고 실처럼 흐르게
        const raw = now;
        now = raw.map((point, i) => {
          const reach = Math.round(swell[i] * 14);
          if (!reach) return point;
          let x = 0, y = 0, n = 0;
          for (let k = Math.max(0, i - reach); k <= Math.min(COUNT - 1, i + reach); k++) { x += raw[k][0]; y += raw[k][1]; n++; }
          return [x / n, y / n, point[2]];
        });
      }
      const calm = writing ? 1 : mix(1, 0.34, smooth((t - 0.5) * 2)); // 테두리가 되면 은은하게
      pen.setTransform(ratio, 0, 0, ratio, 0, 0); pen.clearRect(0, 0, w, h);
      pen.globalCompositeOperation = 'lighter'; pen.lineJoin = 'round'; pen.lineCap = 'round';
      const run = clock * 0.16 % 1; // 테두리를 도는 빛
      strands.forEach(([phase, spread, width, color, strength], n) => {
        if (!moving && !writing && n > 1) return;
        const points = now.map(([x, y, a], i) => {
          const k = swell[i] * Math.min(w, h) * 0.075 * spread / 2 + (n ? 1.3 * spread : 0), s = i / COUNT * 9 + phase;
          const near = Math.abs(((i / COUNT - run + 1.5) % 1) - 0.5), lit = writing || moving ? 0 : Math.max(0, 1 - near * 14);
          return [x + Math.sin(s + clock * 1.1) * k, y + Math.cos(s * 1.23 + clock * 0.9) * k, clamp(a) * strength * mix(calm, 1, lit)];
        });
        // 진하기가 비슷한 구간끼리 한 번에 그림
        for (let i = 0; i < COUNT - 1;) {
          const level = Math.round(Math.min(points[i][2], points[i + 1][2]) * 8);
          let j = i + 1;
          while (j < COUNT - 1 && Math.round(Math.min(points[j][2], points[j + 1][2]) * 8) === level) j++;
          if (level > 0) {
            pen.beginPath(); pen.moveTo(points[i][0], points[i][1]);
            for (let k = i + 1; k <= j; k++) pen.lineTo(points[k][0], points[k][1]);
            const a = level / 8;
            if (n === 0) { pen.strokeStyle = `rgba(70,214,240,${a * 0.10})`; pen.lineWidth = 20 * thin; pen.stroke(); pen.strokeStyle = `rgba(70,214,240,${a * 0.26})`; pen.lineWidth = 8 * thin; pen.stroke(); }
            pen.strokeStyle = `rgba(${color},${a})`; pen.lineWidth = width * thin; pen.stroke();
          }
          i = j;
        }
      });
    }
  };
}
