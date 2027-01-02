/*
 * 히어로의 3D 캐릭터 — 3D 라이브러리 없이 WebGL2로만 그립니다.
 *
 * 형태는 미리 만들어 둔 avatar-head.bin(얼굴·머리·노트북)과 avatar-body.bin(손·옷)에서 읽습니다. 여기서는 그 메시를 매 프레임 돌려 그립니다.
 * 장면: 아바타가 노트북을 들고 있고, 스크롤하면 카메라가 노트북 화면 속으로 들어갑니다.
 *       화면 속 내용은 실제 HTML(#introduction)이라 다 들어가면 그대로 자기소개 섹션이 됩니다.
 * 동작: 고개와 눈이 커서/손가락을 따라가고, 깜빡이고, 음악을 듣듯 몸을 흔들고, 링크 위에서는 눈썹을 올리며 웃습니다.
 * WebGL2를 쓸 수 없으면 정지 이미지(avatar-still.webp)를 대신 보여 줍니다.
 */

import { LOOK, SWAY_Y, shaders } from './avatar-look.js';
import { loadShapes } from './avatar-parts.js';
import { EYE, LAPTOP } from './avatar-shape.js';
import { BPM, beats } from './music.js';
import { opening } from './opening.js';
import { breathe, finishProgram, slowness, startProgram } from './gl.js';

// ── 자주 바꿀 값 (색은 avatar-look.js) ──────────────────────
const MOTION = {
  eyeYaw: 0.46, eyePitch: 0.28,   // 눈동자 최대 각도(라디안)
  headYaw: 0.46, headPitch: 0.22, // 고개 최대 각도
  eyeSpeed: 14, headSpeed: 4.6,   // 클수록 빨리 따라감 (눈이 먼저, 고개가 나중)
  groove: 1,                      // 음악에 맞춘 몸 흔들기 (0이면 멈춤). 음악을 켜면 더 크게 흔듦
  blinkEvery: [2.6, 6],
  idleAfter: 5,                   // 입력이 없을 때 혼자 둘러보기까지의 시간(초)
  maxPixelRatio: 2,
  maxPixels: 2.6e6 // 큰 화면에서는 이만큼만 그려서 가볍게 (배율 1 아래로는 안 내려감)
};

// ── 실행 ─────────────────────────────────────────────────────
async function start(el) {
  const gl = el.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  const hero = el.closest('.intro-section'), panel = hero.querySelector('.intro-screen'), copy = hero.querySelector('.intro-panel');
  const noMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    || new URLSearchParams(location.search).get('reducedMotion') === '1';
  if (!gl) { hero.classList.add('has-still'); return; }
  hero.classList.add('has-avatar');
  if (!noMotion) hero.classList.add('is-zoom'); // 스크롤 고정 레이아웃은 CSS가 담당
  const programs = {};
  let shapes;
  try {
    const body = startProgram(gl, ...shaders().body);
    shapes = await loadShapes(['avatar-head', 'avatar-body']);
    programs.body = await finishProgram(gl, body);
  } catch (error) {
    console.warn('[avatar] 3D 캐릭터를 준비하지 못해 생략합니다.', error);
    hero.classList.remove('has-avatar', 'is-zoom');
    hero.classList.add('has-still');
    return;
  }

  const layout = [['aPos', 3, 0], ['aNormal', 3, 12], ['aBake', 2, 24]];
  const solid = name => bind(gl, programs.body, shapes[name], 32, layout);
  const parts = [
    { name: 'jacket', part: 0, mat: 6, color: LOOK.jacket },
    { name: 'knit', part: 0, mat: 7, color: LOOK.knit },
    { name: 'collar', part: 0, mat: 7, color: LOOK.knit },
    { name: 'cuffs', part: 0, mat: 7, color: LOOK.knit },
    { name: 'phones', part: 1, mat: 3, color: LOOK.silver },
    { name: 'pads', part: 1, mat: 2, color: LOOK.pad },
    { name: 'hands', part: 2, mat: 0, color: LOOK.skin },
    { name: 'base', part: 2, mat: 4, color: LOOK.metal },
    { name: 'lid', part: 2, mat: 5, color: LOOK.metal },
    { name: 'head', part: 1, mat: 0, color: LOOK.skin },
    { name: 'hair', part: 1, mat: 1, color: LOOK.hair },
    { name: 'brows', part: 1, mat: 1, color: LOOK.brow, brow: true }
  ];
  for (const part of parts) { // 큰 덩어리는 한 프레임에 하나씩 올림
    Object.assign(part, solid(part.name));
    if (part.count > 60000) await breathe();
  }

  const state = {
    look: [0, 0], head: [0, 0, 0], body: 0, breath: 0, sway: 0, bounce: 0, beatHead: [0, 0], beat: 0, mood: 0, cheer: 0, blink: 0,
    pointer: null, lastInput: -1e9, hot: false, idle: { x: 0, y: 0, until: 0 },
    blinkStart: -9, blinkNext: 1.6
  };
  // 소개 글을 단어로 나눔 (스크롤 줌이 있을 때만)
  const words = [];
  let lastRead = -1;
  if (!noMotion) panel.querySelectorAll('.about-copy p').forEach(paragraph => {
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT), texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach(text => text.replaceWith(...text.data.split(/(\s+)/).filter(Boolean).map(piece => {
      if (!piece.trim()) return piece;
      const word = document.createElement('span');
      word.textContent = piece; words.push(word);
      return word;
    })));
  });

  let quality = 1, lastTime = 0, clock = 0, raf = 0, onScreen = true, lost = false;
  // 마지막 연락 화면에서는 같은 캔버스를 옮겨 씀 (3D를 두 번 띄우지 않음)
  const contact = document.querySelector('.contact-section'), stage = contact?.querySelector('.contact-stage'), note = contact?.querySelector('.contact-screen');
  const home = document.createComment('avatar');
  let guest = false;
  let size = null, zoom = 0, camera = null, headAt = [0, 0];

  // 노트북 화면의 중심과 크기 (베젤 안쪽)
  const { hinge, tilt, bezel } = LAPTOP;
  const screenW = LAPTOP.w - bezel * 2, screenH = LAPTOP.h - bezel * 2, aspect = screenW / screenH;
  const onLid = (x, up, out = 0.026) => [x, hinge[1] + up * Math.cos(tilt) + out * Math.sin(tilt), hinge[2] - up * Math.sin(tilt) + out * Math.cos(tilt)];
  const target = onLid(0, LAPTOP.h / 2);

  function resize() {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, MOTION.maxPixelRatio, Math.max(1, Math.sqrt(MOTION.maxPixels / (w * h)))) * quality;
    const pw = Math.round(w * ratio), ph = Math.round(h * ratio);
    if (el.width !== pw || el.height !== ph) { el.width = pw; el.height = ph; }
    const css = getComputedStyle(el);
    const read = (name, fallback) => parseFloat(css.getPropertyValue(name)) || fallback;
    const laptop = Math.min(read('--laptop-width', 0.24) * w, read('--laptop-max', 0.42) * h); // 노트북의 화면상 폭(px)
    // 다 들어갔을 때 화면이 뷰포트를 꽉 채우도록 자기소개 패널을 노트북 비율로 키움
    const cover = Math.max(w, h * aspect);
    size = { w, h, laptop, x: read('--laptop-x', 0.5), y: read('--laptop-y', 0.7), cover };
    if (!noMotion && !guest) {
      panel.style.width = cover + 'px';
      panel.style.height = cover / aspect + 'px';
    }
  }

  // 카메라는 늘 노트북 화면을 정면으로 보고, 거리만 지수적으로 줄어 일정한 속도로 빨려 들어감
  // 정지 모델 좌표 → 지금 자세의 월드 좌표 (셰이더 pose()의 머리 부분과 같음)
  function headPoint([x, y, z]) {
    const [yaw, pitch, roll] = [state.head[0], state.head[1] + state.beatHead[0], state.head[2] + state.beatHead[1]];
    y += 0.80; z += 0.14;
    [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
    [y, z] = [y * Math.cos(pitch) + z * Math.sin(pitch), -y * Math.sin(pitch) + z * Math.cos(pitch)];
    [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
    x *= 0.84; y = y * 0.84 - 0.80 - 0.155 + state.breath * 0.022 + state.bounce - SWAY_Y; z = z * 0.84 - 0.14;
    const c = Math.cos(state.sway), s = Math.sin(state.sway);
    return [x * c - y * s, x * s + y * c + SWAY_Y, z];
  }
  function aimCamera() {
    const { w, h, laptop, cover } = size, far = 12.5;
    const focal = laptop / LAPTOP.w * 2 * far / h;
    const near = screenW * focal * h / (2 * cover);
    const e = zoom * zoom * (3 - 2 * zoom), d = far ** (1 - e) * near ** e;
    const c = Math.cos(tilt), s = Math.sin(tilt);
    let eye = [target[0], target[1] + s * d, target[2] + c * d], n = 0.4;
    let off = ((d - near) / (far - near)) ** 2.2; // 노트북을 먼저 가운데로 옮겨 얼굴은 일찍 화면 밖으로
    if (opening.dive > 0) { // 오른쪽 눈동자를 향해, 거리를 지수적으로 줄이며 다가감
      const look = tilt - state.head[1], pupil = headPoint([EYE.x, EYE.y + EYE.r * Math.sin(look), EYE.z + EYE.r * Math.cos(look)]);
      const k = opening.dive * opening.dive * (3 - 2 * opening.dive), from = eye.map((v, i) => v - pupil[i]), reach = from[1] * s + from[2] * c;
      const close = 0.17, at = reach * (close / reach) ** k, center = Math.min(1, k * 1.5), aside = at / reach * (1 - center * center * (3 - 2 * center)); // 눈을 먼저 가운데로 옮김
      const lat = [from[0], from[1] - reach * s, from[2] - reach * c];
      eye = [0, s, c].map((v, i) => pupil[i] + v * at + lat[i] * aside); off *= 1 - center * center * (3 - 2 * center); n = Math.min(0.4, at * 0.25);
    }
    const shift = [(size.x * 2 - 1) * off, (1 - size.y * 2) * off];
    const fx = focal * h / w, f = 40, A = -(f + n) / (f - n), B = -2 * f * n / (f - n);
    // 뷰: x축은 그대로, y=(0,c,-s), z=(0,s,c)
    const ty = -(eye[1] * c - eye[2] * s), tz = -(eye[1] * s + eye[2] * c);
    const row = [
      [fx, -shift[0] * s, -shift[0] * c, -fx * eye[0] - shift[0] * tz],
      [0, focal * c - shift[1] * s, -focal * s - shift[1] * c, focal * ty - shift[1] * tz],
      [0, A * s, A * c, A * tz + B],
      [0, -s, -c, -tz]
    ];
    camera = { eye, matrix: [0, 1, 2, 3].flatMap(j => row.map(r => r[j])), row };
  }
  // 월드 좌표 → 캔버스 안의 픽셀
  function toPixel([x, y, z]) {
    const [cx, cy, , cw] = camera.row.map(r => r[0] * x + r[1] * y + r[2] * z + r[3]);
    return [(cx / cw + 1) * size.w / 2, (1 - cy / cw) * size.h / 2];
  }

  // 자기소개 패널(HTML)을 노트북 화면의 네 꼭짓점에 맞춰 붙임
  function placePanel() {
    if (noMotion) return;
    panel.style.opacity = opening.dive > 0.34 ? 0 : '';
    if (guest) { pin(note, note.offsetWidth, note.offsetHeight); return; }
    if (zoom >= 1) { panel.style.transform = `translate(${(size.w - size.cover) / 2}px, ${(size.h - size.cover / aspect) / 2}px)`; return; }
    pin(panel, size.cover, size.cover / aspect);
  }
  function pin(sheet, W, H) {
    const cy = Math.cos(state.body), sy = Math.sin(state.body);
    const [p0, p1, p2, p3] = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => {
      const [x, y, z] = onLid(a * screenW / 2, LAPTOP.h / 2 + b * screenH / 2);
      const px = x * cy + z * sy, py = y - SWAY_Y, cr = Math.cos(state.sway), sr = Math.sin(state.sway);
      return toPixel([px * cr - py * sr, px * sr + py * cr + SWAY_Y, z * cy - x * sy]);
    });
    const dx1 = p1[0] - p2[0], dx2 = p3[0] - p2[0], dx3 = p0[0] - p1[0] + p2[0] - p3[0];
    const dy1 = p1[1] - p2[1], dy2 = p3[1] - p2[1], dy3 = p0[1] - p1[1] + p2[1] - p3[1];
    const det = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / det, k = (dx1 * dy3 - dx3 * dy1) / det;
    const m = [p1[0] - p0[0] + g * p1[0], p1[1] - p0[1] + g * p1[1], g, p3[0] - p0[0] + k * p3[0], p3[1] - p0[1] + k * p3[1], k];
    sheet.style.transform = `matrix3d(${[m[0] / W, m[1] / W, 0, m[2] / W, m[3] / H, m[4] / H, 0, m[5] / H, 0, 0, 1, 0, p0[0], p0[1], 0, 1].map(v => v.toFixed(7)).join()})`;
  }

  function render() {
    aimCamera();
    placePanel();
    headAt = toPixel([0, 0, 0.6]);
    if (zoom >= 1 && !guest && !opening.dive || opening.covered) return; // 패널이나 오프닝이 화면을 다 덮음
    gl.viewport(0, 0, el.width, el.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const use = name => {
      const { id, u } = programs[name];
      gl.useProgram(id);
      gl.uniformMatrix4fv(u.uCamera, false, camera.matrix);
      gl.uniform3fv(u.uEyePoint, camera.eye);
      gl.uniform3f(u.uHead, state.head[0], state.head[1] + state.beatHead[0], state.head[2] + state.beatHead[1]);
      gl.uniform4f(u.uBody, state.body, state.breath, state.sway, state.bounce);
      gl.uniform1f(u.uCheer, state.cheer);
      return u;
    };
    const draw = mesh => { gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0); };

    const u = use('body');
    // 두 눈이 살짝 모이고, 위를 볼 때 더 뜨고, 웃을 때 아래 눈꺼풀이 올라옴
    const [yaw, pitch] = state.look, inward = 0.05;
    gl.uniform4f(u.uGaze, yaw + inward, yaw - inward, pitch, 0.42 + 0.09 * state.cheer + 0.56 * opening.dive ** 4);
    gl.uniform1f(u.uDive, opening.dive);
    gl.uniform3f(u.uLids, 0.075 + 0.036 * Math.max(-0.35, pitch) + 0.006 * state.cheer, 0.043 - 0.024 * pitch - 0.012 * state.cheer, state.blink);
    LOOK.iris.forEach((c, i) => gl.uniform3fv(u['uI' + i], c));
    for (const p of parts) {
      gl.uniform1f(u.uPart, p.part); gl.uniform1f(u.uMat, p.mat); gl.uniform3fv(u.uColor, p.color);
      gl.uniform1f(u.uLift, p.brow ? 0.030 * state.cheer + 0.04 * pitch - 0.014 * state.blink : 0);
      draw(p);
    }
  }

  const rand = (a, b) => a + Math.random() * (b - a);

  function followScroll(dt) {
    // 스크롤 진행도: 고정 구간의 58%에서 줌이 끝나고, 나머지는 소개 글이 한 단어씩 밝아지는 구간
    const track = hero.offsetHeight - size.h;
    const travelled = track > 0 ? -hero.getBoundingClientRect().top / track : 0;
    const scrolled = Math.min(1, Math.max(0, travelled / 0.58));
    const read = Math.max(0, Math.min(1, (travelled - 0.54) / 0.36)) * (words.length + 5);
    if (read !== lastRead) { lastRead = read; words.forEach((word, i) => { word.style.opacity = 0.2 + 0.8 * Math.min(1, Math.max(0, (read - i) / 5)); }); }
    if (opening.zoom !== null) zoom = Math.max(opening.zoom, scrolled);
    else zoom += (scrolled - zoom) * (1 - Math.exp(-dt * 16));
    if (Math.abs(scrolled - zoom) < 0.0006) zoom = scrolled;
    copy.style.opacity = Math.max(0, 1 - zoom * 4.5);
    hero.style.setProperty('--spread', Math.min(1, Math.max(zoom * 3.2, opening.dive * 1.3)).toFixed(4)); // 이름 글자가 양옆으로 갈라짐
    copy.style.transform = `translateY(${-zoom * 120}px)`;
    copy.style.visibility = zoom > 0.23 ? 'hidden' : '';
    document.documentElement.classList.toggle('in-screen', zoom > 0.72);
  }

  // 연락 화면이 보이면 그쪽으로, 벗어나면 첫 화면으로
  function visit(there) {
    if (there === guest) return;
    guest = there;
    if (there) { el.before(home); stage.prepend(el); } else home.replaceWith(el);
    contact.classList.toggle('is-here', there);
    zoom = there ? 0 : 1;
    resize();
    if (size && !lost) render();
    loop();
  }

  function step(dt) {
    clock += dt;
    opening.step(dt);
    let x, y; // -1..1
    if (opening.active) x = y = 0;
    else if (state.pointer && clock - state.lastInput < MOTION.idleAfter) {
      const box = el.getBoundingClientRect();
      const ex = box.left + headAt[0], ey = box.top + headAt[1];
      x = Math.tanh((state.pointer.x - ex) / (Math.max(window.innerWidth, 700) * 0.34));
      y = Math.tanh((ey - state.pointer.y) / (window.innerHeight * 0.42));
    } else {
      if (clock > state.idle.until) {
        const front = Math.random() < 0.7;
        state.idle = { x: front ? 0 : rand(-0.45, 0.45), y: front ? 0 : rand(-0.12, 0.3), until: clock + rand(1.4, 3.4) };
      }
      ({ x, y } = state.idle);
    }
    if (guest) zoom = 0; else followScroll(dt);
    const calm = 1 - Math.min(1, Math.max(zoom * 1.6, opening.dive * 4)); // 들어갈수록 몸이 멈춤
    const ease = rate => 1 - Math.exp(-dt * rate);
    const toward = (list, i, to, rate) => { list[i] += (to - list[i]) * ease(rate); };
    // 오프닝에서는 카메라를 똑바로 바라봄
    toward(state.look, 0, opening.active ? 0.05 : x * MOTION.eyeYaw, MOTION.eyeSpeed);
    toward(state.look, 1, opening.active ? tilt - state.head[1] : y * MOTION.eyePitch, MOTION.eyeSpeed);
    toward(state.head, 0, x * MOTION.headYaw, MOTION.headSpeed);
    toward(state.head, 1, y * MOTION.headPitch + 0.05, MOTION.headSpeed);
    toward(state.head, 2, -x * 0.05 + (state.hot ? 0.05 : 0), 3);
    state.body += (x * 0.13 * calm - state.body) * ease(2.2);
    state.cheer += ((state.hot ? 1 : 0) - state.cheer) * ease(7);
    state.breath = Math.sin(clock * 1.5);
    // 두 박자에 한 번 좌우로, 박자마다 고개를 까딱. 줌이 시작되면 잦아듦
    const heard = beats();
    state.beat += dt * BPM / 60;
    if (heard !== null) { // 실제 음악의 박자로 서서히 맞춤
      const gap = ((heard - state.beat) % 2 + 3) % 2 - 1;
      state.beat += gap * (1 - Math.exp(-dt * 5));
    }
    state.mood += ((heard !== null ? 1 : 0) - state.mood) * (1 - Math.exp(-dt * 2));
    const beat = state.beat * Math.PI, groove = MOTION.groove * (1 + 0.7 * state.mood) * calm * Math.min(1, clock / 2);
    const soft = v => Math.sin(v) * (1 - 0.18 * Math.cos(v * 2)); // 양 끝에서 살짝 머무름
    state.sway = soft(beat) * 0.020 * groove;
    state.bounce = (Math.cos(beat * 2) * 0.5 - 0.5) * 0.045 * groove;
    state.beatHead = [(0.5 - 0.5 * Math.cos(beat * 2 - 0.5)) * 0.060 * groove, soft(beat - 0.45) * 0.055 * groove];

    if (clock > state.blinkNext) {
      state.blinkStart = clock;
      state.blinkNext = clock + (Math.random() < 0.15 ? 0.32 : rand(...MOTION.blinkEvery));
    }
    if (opening.dive > 0) state.blinkNext = clock + 1.2;
    const t = clock - state.blinkStart;
    if (t < 0.08) state.blink = Math.sin((t / 0.08) * Math.PI / 2);
    else if (t < 0.11) state.blink = 1;
    else { const o = Math.min((t - 0.11) / 0.17, 1); state.blink = 1 - o * o * (3 - 2 * o); }
  }

  const tooSlow = slowness();
  function frame(now) {
    raf = 0;
    const raw = lastTime ? (now - lastTime) / 1000 : 0.016;
    lastTime = now;
    step(Math.min(raw, 0.05));
    render();
    // 느린 기기에서는 해상도를 낮춤
    if (tooSlow(raw) && quality > 0.65) { quality *= 0.8; resize(); render(); }
    loop();
  }
  function loop() { if (!raf && onScreen && !lost && !document.hidden && !noMotion) raf = requestAnimationFrame(frame); }
  function pause() { if (raf) cancelAnimationFrame(raf); raf = 0; lastTime = 0; }

  resize();
  if (noMotion) { state.head = [-0.2, 0, 0]; state.look = [-0.12, 0]; }
  if (size) render();
  el.classList.add('is-ready');
  new ResizeObserver(() => { resize(); if (size && !lost) render(); }).observe(el);
  if (noMotion) return;

  const look = event => { state.pointer = { x: event.clientX, y: event.clientY }; state.lastInput = clock; };
  window.addEventListener('pointermove', event => {
    look(event);
    state.hot = event.pointerType !== 'touch' && event.target instanceof Element && Boolean(event.target.closest('a, button'));
  }, { passive: true });
  window.addEventListener('pointerdown', event => { look(event); state.blinkNext = clock; }, { passive: true });
  window.addEventListener('touchmove', event => { if (event.touches[0]) look(event.touches[0]); }, { passive: true });
  // 키보드로 이동할 때는 초점이 간 요소를 바라봄
  document.addEventListener('focusin', event => {
    if (!event.target.matches(':focus-visible')) return;
    const box = event.target.getBoundingClientRect();
    look({ clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 });
  });
  new IntersectionObserver(entries => { const entry = entries.at(-1); onScreen = entry.isIntersecting; if (onScreen) loop(); else pause(); }).observe(el);
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : loop()));
  el.addEventListener('webglcontextlost', () => { lost = true; pause(); opening.stop(); el.classList.remove('is-ready'); document.body.classList.remove('has-guest'); });
  if (stage) {
    document.body.classList.add('has-guest');
    new IntersectionObserver(entries => visit(entries.at(-1).isIntersecting), { rootMargin: '15% 0px 15% 0px' }).observe(contact);
  }
  loop();
  opening.begin();
}

// ── WebGL 도우미 ─────────────────────────────────────────────
function bind(gl, program, { verts, index }, stride, attributes) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  for (const [name, size, offset] of attributes) {
    const at = gl.getAttribLocation(program.id, name);
    if (at < 0) continue;
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, offset);
  }
  gl.bindVertexArray(null);
  return { vao, count: index.length };
}

const canvas = document.querySelector('#heroAvatar');
if (canvas) start(canvas);
