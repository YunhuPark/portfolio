// 하트 선. 반쪽 하트(src/heart.js)와 마지막 연락 화면(src/ending.js)이 함께 씀
// 좌표는 중심이 (0, 0)인 왼쪽 반쪽: 위 오목한 곳 → 아래 끝. 오른쪽은 x를 뒤집어 씀
const heartAt = s => { const t = s * Math.PI; return [-16 * Math.sin(t) ** 3 / 16, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16]; };
export const TOP = heartAt(0)[1], TIP = heartAt(1)[1];

const clamp = v => Math.min(1, Math.max(0, v));
const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** 점 목록을 길이가 고른 n+1개 점으로 다시 나눔 */
export function resample(list, n) {
  const reach = [0];
  for (let i = 1; i < list.length; i++) reach.push(reach[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]));
  const total = reach.at(-1), out = [];
  for (let i = 0, j = 0; i <= n; i++) {
    const want = total * i / n;
    while (j < reach.length - 2 && reach[j + 1] < want) j++;
    out.push(between(list[j], list[j + 1], clamp((want - reach[j]) / ((reach[j + 1] - reach[j]) || 1))));
  }
  return { list: out, total };
}

/** 선 위의 한 곳(0~1): [x, y, 선에 수직인 방향 x, y] */
export function pathPoint(path, s) {
  const at = clamp(s) * (path.length - 1), i = Math.min(path.length - 2, at | 0), a = path[i], b = path[i + 1];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  return [...between(a, b, at - i), -dy / l, dx / l];
}

export const IDEAL = resample(Array.from({ length: 200 }, (_, i) => heartAt(i / 199)), 80).list;

/** 손님이 그린 반쪽. 연락 화면에서 다시 보여 줌 (서버로 보내거나 저장하지 않음) */
export const keepsake = { path: null, side: -1 };

/** 반듯한 반쪽에 손맛을 k만큼 섞음 */
export const withHand = (hand, k) => IDEAL.map(([x, y], i) => (hand ? [Math.min(0, x + (hand[i][0] - x) * k), y + (hand[i][1] - y) * k] : [x, y]));
