/*
 * 첫 화면 아바타 뒤의 입체 이름 (three.js).
 * 글자가 커서 쪽으로 고개를 돌리고 조명이 커서를 따라다닙니다. 커서가 쉬면 스스로 움직입니다.
 * 좌표는 화면 픽셀과 같게 맞춰, 글자가 원래의 CSS 이름 자리에 그대로 놓입니다.
 * 3D를 쓸 수 없으면 CSS 글자(.intro-word)가 그대로 보입니다.
 */
import * as THREE from './vendor/three.js';
import { slowness } from './gl.js';
import { BPM, beats } from './music.js';

// Anton 글꼴의 외곽선 (한 글자 = 2048 단위)
const GLYPHS = {
  Y: [914, 'M291 0V579L10 1760H359L457 1164L555 1760H903L623 579V0Z'],
  U: [970, 'M485 -16Q265 -16 161 107.5Q57 231 57 471V1760H399V485Q399 441 404 400.5Q409 360 427 334Q445 308 485 308Q526 308 544 333.5Q562 359 566.5 400Q571 441 571 485V1760H913V471Q913 231 809 107.5Q705 -16 485 -16Z'],
  N: [1020, 'M78 0V1760H440L602 917V1760H942V0H598L422 880V0Z'],
  H: [1022, 'M78 0V1760H428V1131H594V1760H944V0H594V798H428V0Z']
};
const WORD = [...'YUNHU'], CAP = 1760, EM = 2048;
const SPREAD = [-46, -26, 0, 26, 46]; // 스크롤할 때 글자가 갈라지는 방향 (styles.css의 --dir과 같음)

function toShape(path) {
  const shape = new THREE.Shape();
  let x = 0, y = 0;
  for (const [, op, rest] of path.matchAll(/([MLHVQZ])([^MLHVQZ]*)/g)) {
    const n = rest.trim().split(/[\s,]+/).map(Number);
    if (op === 'M') shape.moveTo(x = n[0], y = n[1]);
    if (op === 'L') shape.lineTo(x = n[0], y = n[1]);
    if (op === 'H') shape.lineTo(x = n[0], y);
    if (op === 'V') shape.lineTo(x, y = n[0]);
    if (op === 'Q') shape.quadraticCurveTo(n[0], n[1], x = n[2], y = n[3]);
  }
  return shape;
}

function letters(scene) {
  const group = new THREE.Group();
  const face = new THREE.MeshStandardMaterial({ color: '#56626a', metalness: 0.2, roughness: 0.55 });
  const side = new THREE.MeshStandardMaterial({ color: '#6c8088', metalness: 0.35, roughness: 0.4 });
  const cache = {};
  const items = WORD.map(name => {
    const [width, path] = GLYPHS[name];
    cache[name] ??= new THREE.ExtrudeGeometry(toShape(path), { depth: 430, bevelEnabled: true, bevelThickness: 34, bevelSize: 26, bevelOffset: -26, bevelSegments: 4, curveSegments: 18 }).translate(-width / 2, -CAP / 2, -430);
    const mesh = new THREE.Mesh(cache[name], [face, side]);
    group.add(mesh);
    return { mesh, turn: 0, tilt: 0, lift: 0 };
  });
  const lamp = new THREE.PointLight('#d3e8ef', 1, 0, 0), back = new THREE.DirectionalLight('#a5d5e2', 1.5), fill = new THREE.HemisphereLight('#b4c6cf', '#1a2329', 1.35);
  group.add(lamp, back, fill);
  back.position.set(-0.35, 1, 0.12);
  scene.add(group);
  return {
    frame({ dt, time, mouse, view, word, spread, beat, mood }) {
      const reach = view.h * 0.5;
      lamp.position.set(mouse.x, mouse.y, reach * 0.95);
      lamp.distance = Math.max(view.w * 0.75, reach * 2);
      lamp.intensity = 1.55;
      const ease = 1 - Math.exp(-dt * 5);
      items.forEach((item, i) => {
        const at = word.slots[i];
        const dx = (mouse.x - at.x) / view.w, dy = (mouse.y - at.y) / view.h;
        const near = Math.exp(-(dx * dx) * 9);
        const idle = Math.sin(time * 0.55 + i * 0.9);
        item.turn += (Math.tanh(dx * 2.4) * 0.56 + idle * 0.09 - item.turn) * ease;
        item.tilt += (-Math.tanh(dy * 1.6) * 0.2 * near + Math.cos(time * 0.45 + i * 1.3) * 0.035 - item.tilt) * ease;
        const bump = Math.max(0, Math.cos(beat * Math.PI * 2 - i * 0.7)) ** 3 * mood;
        item.lift += (near * 34 + bump * 46 - item.lift) * (1 - Math.exp(-dt * 8));
        const { mesh } = item;
        mesh.scale.setScalar(word.scale);
        mesh.position.set(at.x + spread * SPREAD[i] * view.w * 0.01, at.y, item.lift + spread * 160);
        mesh.rotation.set(item.tilt, item.turn + spread * Math.sign(SPREAD[i]) * -1.1, 0);
      });
    }
  };
}

function start(stage) {
  const hero = stage.closest('.intro-section'), type = stage.querySelector('.intro-word');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('reducedMotion') === '1';
  const canvas = document.createElement('canvas');
  canvas.className = 'intro-backdrop'; canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch { return; }
  stage.prepend(canvas);
  const scene = new THREE.Scene(), name = letters(scene), camera = new THREE.PerspectiveCamera(34, 1, 20, 8000);
  const view = { w: 1, h: 1, distance: 1 }, word = { scale: 1, slots: WORD.map(() => ({ x: 0, y: 0 })) };
  const mouse = new THREE.Vector2(), aim = new THREE.Vector2();
  let quality = 1, raf = 0, last = 0, time = 0, touched = -9, beat = 0, mood = 0, onScreen = true, lost = false, ready = false;
  const ratio = () => Math.min(devicePixelRatio || 1, 1.5) * quality;

  function resize() {
    const w = stage.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    Object.assign(view, { w, h, distance: h / 2 / Math.tan(camera.fov * Math.PI / 360) });
    renderer.setPixelRatio(ratio()); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.position.z = view.distance; camera.updateProjectionMatrix();
    // CSS 글자와 같은 자리 계산
    const css = getComputedStyle(type), size = parseFloat(css.fontSize), k = size / EM, track = parseFloat(css.letterSpacing) || 0;
    const widths = WORD.map(name => GLYPHS[name][0] * k), total = widths.reduce((a, b) => a + b + track, 0);
    const baseline = type.offsetTop + size * 0.9236;
    let x = -total / 2;
    const y = h / 2 - baseline + CAP * k / 2;
    word.scale = k;
    widths.forEach((width, i) => { word.slots[i] = { x: x + width / 2, y }; x += width + track; });
  }
  function draw(dt) {
    const spread = parseFloat(hero.style.getPropertyValue('--spread')) || 0;
    canvas.style.opacity = Math.max(0, 1 - spread ** 2);
    if (spread >= 1) return;
    name.frame({ dt, time, mouse, view, word, spread, beat, mood });
    renderer.render(scene, camera);
  }
  const tooSlow = slowness();
  function frame(now) {
    raf = 0;
    const raw = last ? (now - last) / 1000 : 0.016, dt = Math.min(raw, 0.05);
    last = now; time += dt;
    if (time - touched > 3.5) aim.set(Math.sin(time * 0.42) * view.w * 0.36, view.h * 0.14 + Math.sin(time * 0.31) * view.h * 0.16); // 커서가 쉬면 스스로 움직임
    mouse.lerp(aim, 1 - Math.exp(-dt * (time - touched > 3.5 ? 1.4 : 7)));
    const heard = beats();
    beat = heard ?? beat + dt * BPM / 60;
    mood += ((heard !== null ? 1 : 0) - mood) * (1 - Math.exp(-dt * 2));
    draw(dt);
    if (tooSlow(raw) && quality > 0.6) { quality *= 0.8; resize(); draw(0); } // 해상도를 바꾸면 지워지므로 바로 다시 그림
    loop();
  }
  function loop() { if (!raf && ready && onScreen && !lost && !document.hidden && !still) raf = requestAnimationFrame(frame); }
  function pause() { if (raf) cancelAnimationFrame(raf); raf = last = 0; }

  addEventListener('pointermove', event => {
    const box = canvas.getBoundingClientRect();
    aim.set(event.clientX - box.left - view.w / 2, view.h / 2 - (event.clientY - box.top)); touched = time;
  }, { passive: true });
  new ResizeObserver(() => { resize(); if (ready) draw(0); }).observe(canvas);
  new IntersectionObserver(entries => { const entry = entries.at(-1); onScreen = entry.isIntersecting; if (onScreen) loop(); else pause(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : loop()));
  canvas.addEventListener('webglcontextlost', () => { lost = true; pause(); hero.classList.remove('has-backdrop'); canvas.remove(); });
  resize();
  renderer.compileAsync(scene, camera).then(() => { // 준비되는 동안은 CSS 글자가 보임
    if (lost) return;
    ready = true;
    draw(0);
    hero.classList.add('has-backdrop');
    loop();
  });
}

const stage = document.querySelector('.home .intro-stage');
if (stage) start(stage);
