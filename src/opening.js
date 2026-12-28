/*
 * 사이트를 열거나 새로고침할 때 나오는 오프닝 (상세 페이지에서 홈으로 돌아올 때는 나오지 않음).
 * 아바타의 눈 속으로 들어감 → 프로젝트 화면이 떠 있는 공간을 지나감 → 뒤로 빠지면 아바타가 든 노트북 화면.
 * 카메라(dive, zoom)는 avatar.js가 이 값을 읽어 움직이고, 눈 속 공간은 여기서 three.js로 그립니다.
 * 스크롤·클릭·키보드로 언제든 건너뜀. '동작 줄이기'이거나 기기가 느리면 나오지 않음.
 */
import * as THREE from './vendor/three.js';
import { breathe } from './gl.js';

const T = { hold: 0.6, dive: 1.8, world: 2.8, land: 0.4, back: 1.6 }; // 구간별 길이(초)
const SCREENS = ['travel-dutch-screen', 'topic-ai-screen', 'hoebusim-screen', 'devorch-screen', 'shorts-studio-card', 'tactile-ui-screen', 'medi-matrix-card', 'algo-pipeline-card', 'topic-ai-search', 'medi-hospitals', 'tactile-home', 'devorch-gate'];
const clamp = v => Math.max(0, Math.min(1, v)), smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };

// dive: 0 평소 → 1 눈동자 안, zoom: null이면 스크롤을 따름, 아니면 이 값(1 = 노트북 화면이 꽉 참)
// covered: 눈 속 공간이 화면을 다 덮어서 아바타를 그릴 필요가 없음
export const opening = { active: false, dive: 0, zoom: null, covered: false, step() {}, begin() {}, stop() {} };

let calm;
/** 오프닝이 끝나거나 나오지 않기로 정해지면 풀림. 첫 화면에 안 보이는 무거운 준비는 이 뒤에 함 */
export const quiet = new Promise(go => { calm = go; });
setTimeout(calm, 15000);

// 이미지는 뒤에서 풀고, 가장 크게 보일 때의 크기까지만 줄여 둠
async function loadScreen(name) {
  const file = await fetch(new URL(`../assets/images/${name}.webp`, import.meta.url));
  if (!file.ok) throw new Error(`${name} ${file.status}`);
  const picture = await createImageBitmap(await file.blob());
  const map = new THREE.Texture(picture);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.flipY = false; map.needsUpdate = true;
  return map;
}

// 준비를 잘게 나눠 화면이 멈추지 않게 함
async function eyeWorld(stage, images) {
  await breathe();
  const canvas = document.createElement('canvas');
  canvas.className = 'intro-world'; canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor('#04080b');
  stage.append(canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(64, 1, 0.05, 90), END = 50;
  let seed = 11; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  // 프로젝트 화면들
  const plane = new THREE.PlaneGeometry(1.6, 1);
  const cards = images.map((_, i) => {
    const uniforms = { uMap: { value: null }, uCrop: { value: 1 }, uNear: { value: 0 } };
    const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({ uniforms, transparent: true, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D uMap; uniform float uCrop,uNear; varying vec2 vUv;
        void main(){ vec2 uv=vec2(vUv.x,(1.-vUv.y)*uCrop); vec3 c=min(texture2D(uMap,uv).rgb,vec3(.78));
          vec2 e=max(abs(vUv-.5)*vec2(1.6,1.)-vec2(.75,.45),0.); float d=length(e)-.05, aa=fwidth(d);
          float edge=smoothstep(-.012-aa,-.012,d); c=mix(c*mix(.25,.95,uNear),vec3(.36,.86,1.)*(.35+uNear),edge*.8);
          gl_FragColor=linearToOutputTexel(vec4(c,smoothstep(0.,.25,uNear)*(1.-smoothstep(-aa,aa,d)))); }` }));
    const side = i % 2 ? 1 : -1, high = [0.55, -0.7, -0.35, 0.8][i % 4];
    mesh.userData = { side, high, z: -5.2 - i * 3.35 }; scene.add(mesh);
    return mesh;
  });
  await breathe();
  // 카드 사이를 누비는 빛의 선
  const path = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.55, 1), ...cards.map(({ userData: u }) => new THREE.Vector3(u.side * 1.15, u.high * 0.55 - 0.45, u.z)), new THREE.Vector3(0, 0, -END + 0.5)]);
  const flow = { value: 0 };
  const beam = (radius, core) => {
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, 420, radius, 10), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uFlow: flow, uCore: { value: core } },
      vertexShader: 'varying vec3 vN,vV; varying float vS; void main(){ vS=uv.x; vec4 p=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-p.xyz; gl_Position=projectionMatrix*p; }',
      fragmentShader: `varying vec3 vN,vV; varying float vS; uniform float uFlow,uCore;
        void main(){ float f=abs(dot(normalize(vN),normalize(vV))); float beat=pow(.5+.5*sin(vS*95.-uFlow*13.),10.);
          float far=1.-smoothstep(9.,30.,length(vV)), near=smoothstep(.25,1.1,length(vV));
          vec3 c=mix(vec3(.10,.62,.78),vec3(.75,.97,1.),beat); c*=1.-smoothstep(.93,.985,vS); gl_FragColor=vec4(c*mix(pow(f,3.)*.30*(.5+beat),.55+.9*beat,uCore)*far*near,1.); }` }));
    mesh.frustumCulled = false; scene.add(mesh);
  };
  beam(0.018, 1); beam(0.14, 0);
  await breathe();
  // 떠다니는 점과 옅은 연결선
  const N = 1500, at = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const a = random() * Math.PI * 2, r = 0.9 + random() ** 0.6 * 6.5; at.set([Math.cos(a) * r, Math.sin(a) * r * 0.7, 1 - random() * (END + 4)], i * 3); }
  const dust = new THREE.BufferGeometry(); dust.setAttribute('position', new THREE.BufferAttribute(at, 3));
  const grain = { value: 1 };
  scene.add(new THREE.Points(dust, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSize: grain },
    vertexShader: 'uniform float uSize; varying float vA; varying float vK; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; float d=-p.z; vK=fract(position.x*17.3+position.y*9.1); gl_PointSize=uSize*(.010+.022*vK*vK)/max(d,.3); vA=smoothstep(.3,1.4,d)*(1.-smoothstep(9.,24.,d)); }',
    fragmentShader: 'varying float vA,vK; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(mix(vec3(.25,.75,.9),vec3(1.,.62,.45),step(.86,vK))*smoothstep(.5,.0,r)*vA*1.3,1.); }' })));
  await breathe();
  const near = [];
  for (let i = 0; i < N; i += 2) for (let j = i + 1, hits = 0; j < N && hits < 2; j++) { const d = Math.hypot(at[i * 3] - at[j * 3], at[i * 3 + 1] - at[j * 3 + 1], at[i * 3 + 2] - at[j * 3 + 2]); if (d < 1.05) { near.push(at[i * 3], at[i * 3 + 1], at[i * 3 + 2], at[j * 3], at[j * 3 + 1], at[j * 3 + 2]); hits++; } }
  const web = new THREE.BufferGeometry(); web.setAttribute('position', new THREE.BufferAttribute(new Float32Array(near), 3));
  scene.add(new THREE.LineSegments(web, new THREE.LineBasicMaterial({ color: '#2b7f93', transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending })));
  // 마지막에 다가오는 화면 = 노트북 화면
  const last = new THREE.Mesh(plane, new THREE.ShaderMaterial({ transparent: true, uniforms: {},
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; void main(){ vec2 e=max(abs(vUv-.5)*vec2(1.6,1.)-vec2(.77,.47),0.); float d=length(e)-.03, aa=fwidth(d); vec3 c=mix(vec3(.0035,.0075,.011),vec3(.0045,.011,.022),vUv.x); c=mix(c,vec3(.36,.86,1.),smoothstep(-.006-aa,-.006,d)*.8); gl_FragColor=linearToOutputTexel(vec4(c,1.-smoothstep(-aa,aa,d))); }' }));
  last.position.set(0, 0, -END); scene.add(last);

  let size = '';
  function draw(t) { // t: 0 눈에 막 들어옴 → 1 마지막 화면 앞
    const w = stage.clientWidth, h = canvas.clientHeight, wide = w > h, ratio = Math.min(devicePixelRatio || 1, 1.5);
    if (size !== `${w}x${h}`) {
      size = `${w}x${h}`; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix(); grain.value = h * ratio;
      const push = wide ? 1 : 0.42, big = wide ? 2.05 : 1.25;
      cards.forEach(card => { const { side, high, z } = card.userData; card.position.set(side * (2.35 * push + (wide ? 0.3 : 0.25)), high * (wide ? 1 : 2.1), z); card.scale.setScalar(big); card.rotation.set(high * 0.08, -side * (wide ? 0.62 : 0.5), side * high * 0.05); });
      const fit = Math.max(w / h / 1.6, 1) * 1.12; last.scale.set(fit * 2, fit * 2, 1);
    }
    // 빠르게 빨려 들어가 가운데서는 화면이 보일 만큼 늦추고, 끝에서 부드럽게 멈춤
    const go = 0.5 * (1 - (1 - t) ** 2.4) + 0.5 * smooth(t), z = 1.2 - go * (END - 0.72 + 1.2), sway = Math.sin(clamp(t) * Math.PI);
    camera.position.set(Math.sin(go * 9) * 0.34 * sway, Math.cos(go * 7) * 0.2 * sway, z);
    camera.rotation.set(Math.sin(go * 7) * 0.03 * sway, -Math.cos(go * 9) * 0.07 * sway, Math.sin(go * 9) * -0.09 * sway);
    flow.value = t * 2.6;
    for (const card of cards) { const d = z - card.position.z; card.material.uniforms.uNear.value = smooth((21 - d) / 15); card.visible = d > 0.1 && d < 22 && Boolean(card.material.uniforms.uMap.value); }
    renderer.render(scene, camera);
  }
  function free() { // 끝나면 그래픽 메모리를 돌려줌
    scene.traverse(item => { item.geometry?.dispose(); if (item.material) { item.material.uniforms?.uMap?.value?.dispose(); item.material.dispose(); } });
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
  }
  try {
    const late = new Promise(go => setTimeout(go, 4000)); // 늦는 이미지는 빼고 시작
    let count = 0;
    for (const [i, image] of images.entries()) {
      const map = await Promise.race([image, late]);
      if (!map) continue;
      const { uniforms } = cards[i].material;
      uniforms.uMap.value = map; uniforms.uCrop.value = Math.min(1, map.image.width / map.image.height / 1.6); count++;
      renderer.initTexture(map); // 한 프레임에 하나씩 올림
      await breathe();
    }
    if (count < 4) throw new Error('보여 줄 화면이 부족함');
    await renderer.compileAsync(scene, camera);
    draw(0);
    await breathe();
  } catch (error) { free(); throw error; }
  return { canvas, draw, free };
}

const hero = document.querySelector('.home .intro-section'), stage = hero?.querySelector('.intro-stage'), root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('reducedMotion') === '1';
// 새로 열었거나 새로고침했을 때만. 상세 페이지에서 돌아온 경우는 뺌
const entry = performance.getEntriesByType('navigation')[0]?.type;
const fresh = entry === 'reload' || (entry !== 'back_forward' && !document.referrer.startsWith(location.origin + '/'));
const wanted = Boolean(stage) && !still && fresh && !location.hash;
// 눈 속 공간은 아바타와 함께 미리 준비해 둠
const building = wanted ? eyeWorld(stage, SCREENS.map(name => loadScreen(name).catch(() => null))).catch(() => null) : null;
let world = null, clock = 0, frames = 0, quick = null;
const skipping = new AbortController();

function play() {
  opening.active = true;
  root.classList.add('is-opening');
}
function finish() {
  opening.active = opening.covered = false; opening.dive = 0; opening.zoom = null;
  root.classList.remove('is-opening'); skipping.abort(); world.free(); world = null; calm();
}
function skip() {
  if (!opening.active || quick) return;
  quick = { at: 0, dive: opening.dive, zoom: opening.zoom, fade: Number(world.canvas.style.opacity) || 0 };
  root.classList.remove('is-opening');
}
opening.step = dt => {
  if (!opening.active) return;
  if (scrollY > 10) skip(); // 스크롤바를 끌어도 건너뜀
  opening.covered = false;
  if (quick) { // 건너뛰기: 0.45초 안에 첫 화면으로
    quick.at += dt / 0.45; const k = 1 - smooth(quick.at);
    opening.dive = quick.fade > 0.5 ? 0 : quick.dive * k; opening.zoom = quick.zoom === null ? null : quick.zoom * k; world.canvas.style.opacity = quick.fade * k;
    if (quick.at >= 1) finish();
    return;
  }
  clock += dt; frames++;
  if (clock >= T.hold && !opening.dive && clock / frames > 0.045) { finish(); return; } // 1초에 20장도 못 그리는 기기
  const a = T.hold, b = a + T.dive, c = b + T.world, d = c + T.land, e = d + T.back;
  opening.dive = clock < c ? clamp((clock - a) / T.dive) : 0;
  opening.zoom = clock < b + 0.4 ? null : clock < d ? 1 : 1 - clamp((clock - d) / T.back);
  const fade = smooth((clock - b + 0.12) / 0.22) * (1 - smooth((clock - c) / T.land));
  world.canvas.style.visibility = fade > 0 ? 'visible' : 'hidden'; world.canvas.style.opacity = fade; opening.covered = fade >= 1;
  if (fade > 0) world.draw(clamp((clock - b + 0.12) / (T.world + 0.12)));
  if (clock > d + T.back * 0.55) root.classList.remove('is-opening');
  if (clock >= e) finish();
};
opening.stop = () => { if (opening.active) finish(); };

/** avatar.js가 3D 준비를 마치면 부름. 그 사이 스크롤했으면 재생하지 않음 */
opening.begin = async () => {
  world = await building;
  // 화면이 고르게 그려지기 시작할 때까지 기다림 (길어도 1초)
  for (let even = 0, last = 0, until = performance.now() + 1000; world && even < 5 && last < until;) {
    const now = await new Promise(requestAnimationFrame);
    even = now - last < 36 ? even + 1 : 0; last = now;
  }
  if (!world || scrollY > 10) { world?.free(); world = null; calm(); return; }
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) addEventListener(type, skip, { passive: true, signal: skipping.signal });
  play();
};
