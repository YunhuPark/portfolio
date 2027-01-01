/*
 * 마지막 연락 화면: 반쪽만 남은 하트.
 *
 * 손님이 그린 반쪽(안 그렸으면 반듯한 반쪽)이 다시 나오고, 나머지는 점선으로 비어 있습니다.
 * 이메일에 마우스를 올리거나 초점을 두면 그 자리에서 입자가 날아와 나머지를 채웁니다.
 */
import { keepsake, pathPoint, withHand } from './heart-curve.js';

const section = document.querySelector('.contact-section'), canvas = section?.querySelector('.ending-canvas');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('reducedMotion') === '1';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, rand = (a, b) => a + Math.random() * (b - a);
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const pen = canvas?.getContext('2d');
if (pen) start();

function start() {
  const mail = section.querySelector('a'), COUNT = 760, FLY = 0.55; // 반쪽을 이루는 입자 수, 입자 하나가 나는 시간(전체를 1로)
  const dots = Array.from({ length: COUNT * 2 }, (_, i) => {
    const wide = Math.random(), off = (Math.random() + Math.random() + Math.random() - 1.5) * (wide < 0.74 ? 2.6 : wide < 0.95 ? 8 : 18);
    return { theirs: i < COUNT, s: Math.random(), off, size: wide < 0.74 ? rand(1.3, 2.9) : rand(0.9, 1.7), a: wide < 0.74 ? rand(0.5, 1) : rand(0.2, 0.55), k: rand(0, 50), w: rand(0.6, 2.4), late: Math.random(), from: rand(0, 1), bend: rand(-1, 1) };
  });
  // 미리 그려 둔 빛 알갱이 (매번 그러데이션을 만들지 않게)
  const glow = (color, soft) => {
    const image = document.createElement('canvas'), ink = image.getContext('2d'), wash = ink.createRadialGradient(16, 16, 0, 16, 16, 16);
    image.width = image.height = 32;
    for (const [at, a] of soft ? [[0, 0.16], [0.5, 0.05], [1, 0]] : [[0, 1], [0.45, 0.95], [0.9, 0]]) wash.addColorStop(at, `rgba(${color},${a})`);
    ink.fillStyle = wash; ink.fillRect(0, 0, 32, 32);
    return image;
  };
  const white = [glow('240,255,255'), glow('205,246,255', true)], teal = [glow('70,214,240'), glow('70,214,240', true)];

  let size = null, clock = 0, fill = 0, show = still ? 1 : 0, wanted = false, raf = 0, last = 0, onScreen = false, met = still;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2), wide = innerWidth >= 768;
    if (!w || !h) return;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    const box = canvas.getBoundingClientRect(), pill = mail.getBoundingClientRect(), r = wide ? Math.min(h * 0.29, w * 0.17) : Math.min(w * 0.30, 130);
    size = { w, h, ratio, r, x: w * (wide ? 0.72 : 0.5), y: wide ? h * 0.47 : h - r * 1.06 - 84, pill: { x: pill.left - box.left, y: pill.top - box.top + pill.height / 2, w: pill.width } };
  }

  function draw() {
    const { w, h, ratio, r, pill } = size, path = withHand(keepsake.path, 0.45), side = keepsake.side;
    const beat = still ? 0 : clock * 0.95 * Math.PI * 2, pulse = 1 + smooth(fill * 2 - 1) * 0.035 * Math.max(0, Math.sin(beat)) ** 6, k = r * pulse;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0); pen.clearRect(0, 0, w, h);
    const spot = (s, whose) => { const [x, y, nx, ny] = pathPoint(path, s), flip = whose < 0 ? 1 : -1; return [size.x + x * flip * k, size.y + y * k, nx * flip, ny]; };

    // 비어 있는 반쪽: 점선과 그 위를 지나가는 빛
    const empty = show * (1 - smooth(fill * 1.4));
    if (empty > 0.01) {
      const run = (clock * 0.34) % 1.6;
      for (let i = 1; i < 44; i++) {
        const [x, y] = spot(i / 44, -side), lit = still ? 0 : Math.max(0, 1 - Math.abs(i / 44 - run) * 9);
        pen.globalAlpha = empty * (0.42 + 0.58 * lit); pen.fillStyle = lit > 0 ? '#8deeff' : '#cfeef4';
        pen.beginPath(); pen.arc(x, y, 1.15 + lit * 1.5, 0, 7); pen.fill();
      }
    }
    pen.globalCompositeOperation = 'lighter';
    for (const p of dots) {
      const drift = still ? 0 : Math.sin(clock * p.w + p.k) * 1.5, twinkle = still ? 0.9 : 0.78 + 0.22 * Math.sin(clock * p.w * 2.2 + p.k);
      let [x, y, nx, ny] = spot(p.s, p.theirs ? side : -side), a = p.a * twinkle, size_ = p.size;
      x += nx * (p.off + drift); y += ny * (p.off + drift);
      if (p.theirs) a *= smooth((show * 1.5 - p.s) * 2.4);
      else {
        const t = clamp((fill * (1 + 0.12) - p.s * (1 - FLY) - p.late * 0.12) / FLY);
        if (t <= 0) continue;
        const e = 1 - (1 - t) ** 2.4, sx = pill.x + pill.w * p.from, dx = x - sx, dy = y - pill.y, arc = Math.sin(t * Math.PI);
        x = mix(sx, x, e) + dy * arc * 0.10 * p.bend; y = mix(pill.y, y, e) - Math.abs(dx) * arc * (0.10 + 0.06 * p.late);
        a *= smooth(t * 4);
      }
      if (a <= 0.01) continue;
      const [dot, halo] = p.theirs ? white : teal;
      pen.globalAlpha = a; pen.drawImage(dot, x - size_ * 0.8, y - size_ * 0.8, size_ * 1.6, size_ * 1.6);
      if (p.late < 0.45) pen.drawImage(halo, x - size_ * 7, y - size_ * 7, size_ * 14, size_ * 14);
    }
    pen.globalCompositeOperation = 'source-over'; pen.globalAlpha = 1;
  }

  function frame(now) {
    raf = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016; last = now;
    if (met) { clock += dt; show = Math.min(1, show + dt / 1.5); }
    fill = clamp(fill + (wanted ? dt / 1.7 : -dt / 0.9));
    draw(); loop();
  }
  function loop() { if (!raf && onScreen && !still && !document.hidden) raf = requestAnimationFrame(frame); }
  function pause() { cancelAnimationFrame(raf); raf = last = 0; }
  const want = on => { wanted = on; if (still && size) { fill = on ? 1 : 0; draw(); } };
  mail.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') want(true); });
  mail.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') want(document.activeElement === mail && mail.matches(':focus-visible')); });
  mail.addEventListener('focus', () => want(true)); mail.addEventListener('blur', () => want(false));
  mail.addEventListener('click', () => want(true));

  new ResizeObserver(() => { resize(); if (size) draw(); }).observe(canvas);
  new IntersectionObserver(entries => {
    const entry = entries.at(-1); // 한꺼번에 여러 번 알려 주면 마지막이 지금 상태
    onScreen = entry.isIntersecting; met ||= entry.intersectionRatio > 0.4;
    if (onScreen) { resize(); loop(); if (still && size) draw(); } else pause();
  }, { threshold: [0, 0.41] }).observe(section);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else loop(); });
}
