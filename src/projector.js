/*
 * 대표 프로젝트를 빔프로젝터로 상영하는 섹션.
 *
 * 카드(HTML)는 그대로 쓰고, 스크롤에 따라 한 장씩 벽에 비춥니다.
 * 빛줄기는 렌즈에서 화면까지 광선을 따라가며 지금 비추는 이미지의 색을 더해 만들고(WebGL2),
 * 프로젝터는 같은 셰이더에서 광선 행진으로 그립니다.
 * WebGL2가 없거나 '동작 줄이기'가 켜져 있으면 원래의 카드 목록으로 보입니다.
 */
import { finishProgram, slowness, startProgram } from './gl.js';
import { WAIT, createLine } from './guide-line.js';

const section = document.querySelector('.projector');
const beam = section?.querySelector('.projector__beam');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('reducedMotion') === '1';
const context = beam && !still ? beam.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true }) : null;
if (context) project(context);

function project(gl) {
  section.classList.add('is-projecting');

  const stage = section.querySelector('.featured-inner');
  const slides = [...section.querySelectorAll('.featured-item')];
  section.style.setProperty('--slides', slides.length);
  const line = createLine(section.querySelector('.projector__line'), slides.map(slide => slide.dataset.word)); // 프로젝트마다 단어를 쓰는 선

  // ── 상영 목록 ─────────────────────────────────────────────
  const reel = document.createElement('nav');
  reel.className = 'projector__reel';
  reel.setAttribute('aria-label', '상영할 프로젝트 선택');
  const buttons = slides.map((slide, i) => {
    const button = document.createElement('button');
    const number = document.createElement('span'), name = document.createElement('b');
    button.type = 'button';
    number.textContent = String(i + 1).padStart(2, '0');
    name.textContent = slide.querySelector('.featured-card__name').textContent;
    button.append(number, name);
    button.addEventListener('click', () => scrollTo({ top: section.offsetTop + trackAt(i), behavior: 'smooth' }));
    reel.append(button);
    return button;
  });
  // 비춘 화면에 마우스를 올리면 안내가 커서를 따라다님
  const hint = document.createElement('span');
  hint.className = 'projector__cursor';
  hint.setAttribute('aria-hidden', 'true');
  let hovering = false, resting = 0;
  slides.forEach(slide => {
    const media = slide.querySelector('.featured-card__media');
    const label = '사례 자세히 보기 →';
    media.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      const box = stage.getBoundingClientRect();
      hovering = true;
      hint.textContent = label;
      hint.style.transform = `translate(${Math.min(event.clientX - box.left + 18, box.width - hint.offsetWidth - 12)}px, ${event.clientY - box.top + 18}px)`;
      hint.classList.add('is-on');
      clearTimeout(resting);
      resting = setTimeout(() => hint.classList.remove('is-on'), 1100); // 가만히 있으면 영상을 가리지 않게 숨김
    });
    media.addEventListener('pointerleave', () => { hovering = false; hint.classList.remove('is-on'); });
  });
  stage.append(reel, hint);

  // ── 이미지에서 빛 색 뽑기 (작게 줄인 그림이면 충분) ───────
  const wordLight = () => { // 단어를 비추는 동안의 빛
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([40, 150, 172, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    return texture;
  };
  const lightOf = slide => {
    const texture = gl.createTexture(), small = document.createElement('canvas');
    small.width = 48; small.height = 27;
    const pen = small.getContext('2d');
    const upload = () => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, small);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    };
    const image = slide.querySelector('img');
    if (image) {
      const paint = () => { pen.drawImage(image, 0, 0, 48, 27); upload(); };
      pen.fillStyle = '#9fb3bd'; pen.fillRect(0, 0, 48, 27); upload();
      image.loading = 'eager';
      if (image.complete && image.naturalWidth) paint(); else image.addEventListener('load', paint, { once: true });
    } else {
      // 흐름도 슬라이드: 네 칸짜리 푸른 빛
      const wash = pen.createLinearGradient(0, 0, 0, 27);
      wash.addColorStop(0, '#2d6f93'); wash.addColorStop(1, '#17394c');
      pen.fillStyle = wash; pen.fillRect(0, 0, 48, 27);
      pen.fillStyle = '#a9ecf8';
      for (let i = 0; i < 4; i++) pen.fillRect(3 + i * 11.4, 10, 8, 7);
      upload();
    }
    return texture;
  };

  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  let current = -1, previous = 0, changed = -9, clock = 0, last = 0, raf = 0, onScreen = false, layout = null, power = 0;
  let quality = 1;
  let program = null, uniforms = null, textures = null, glowTexture = null, preparing = false, open = false, writing = true;
  // 빛줄기는 부드러워서 작게 그려 늘려도 티가 안 남. 프로젝터만 또렷하게 그려 휴대폰에서도 깨지지 않게 함
  const haze = { texture: gl.createTexture(), buffer: gl.createFramebuffer(), w: 0, h: 0 };
  const pointer = { x: 0, y: 0 }, tilt = { x: 0, y: 0 };

  function measure() {
    const box = stage.getBoundingClientRect(), css = getComputedStyle(stage);
    const px = name => parseFloat(css.getPropertyValue(name)) / 100;
    // 화면 자리는 CSS가 정하고, 여기서는 그 결과를 읽기만 함
    const media = slides[0].querySelector('.featured-card__media');
    let x = 0, y = 0;
    for (let node = media; node && node !== stage; node = node.offsetParent) { x += node.offsetLeft; y += node.offsetTop; }
    layout = { w: box.width, h: box.height, x, y, sw: media.offsetWidth, sh: media.offsetHeight, px: px('--unit-x') * box.width, py: px('--unit-y') * box.height, size: parseFloat(css.getPropertyValue('--unit-size')), door: section.querySelector('.projector__start')?.offsetTop || 0 };
    line.layout(box.width, box.height, { x, y, w: layout.sw, h: layout.sh });
    if (!program) return;
    const ratio = Math.min(devicePixelRatio || 1, 2) * Math.max(quality, 0.7);
    beam.width = Math.round(box.width * ratio); beam.height = Math.round(box.height * ratio);
    const soft = (box.width < 768 ? 0.6 : 0.75) * quality;
    haze.w = Math.max(1, Math.round(box.width * soft)); haze.h = Math.max(1, Math.round(box.height * soft));
    gl.bindTexture(gl.TEXTURE_2D, haze.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, haze.w, haze.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, haze.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, haze.texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // 고정 구간: 하트가 열리는 동안(door)은 첫 장면에 머물고, 그 뒤 앞부분은 켜지는 시간, 나머지를 슬라이드가 나눠 가짐
  const trackLength = () => section.offsetHeight - layout.h - layout.door;
  const LEAD = 0.05;
  function trackAt(i) { return layout.door + trackLength() * (LEAD + (1 - LEAD) * (i + 0.45) / slides.length); }

  // 단어를 쓰는 동안은 화면과 영상을 가려 두고, 선이 풀리는 순간 함께 켬. 시간은 선과 같은 시계를 씀
  function setWriting(on) {
    writing = on; section.classList.toggle('is-writing', on);
    if (!on && onScreen) slides[current].querySelector('[data-card-preview]')?.dispatchEvent(new Event('preview:play'));
  }

  function show(i) {
    if (i === current) return;
    previous = Math.max(current, 0); current = i; changed = clock;
    if (open) line.write(i);
    setWriting(true);
    slides.forEach((slide, n) => {
      const on = n === i;
      slide.classList.toggle('is-live', on);
      const media = slide.querySelector('[data-card-preview]');
      if (!media) return;
      if (onScreen && (on || n === i + 1)) media.querySelector('video').preload = 'auto'; // 다음 장면까지 미리 받아 둠
      media.dispatchEvent(new Event('preview:stop')); // 영상은 단어가 풀린 뒤 setWriting에서 시작
    });
    buttons.forEach((button, n) => (n === i ? button.setAttribute('aria-current', 'true') : button.removeAttribute('aria-current')));
  }

  function draw() {
    const { w, h, x, y, sw, sh, px, py, size } = layout;
    const since = clock - changed;
    // 장면이 바뀔 때 셔터가 닫혔다 열리듯 빛이 끊김
    const shutter = since < 0.10 ? 1 - since / 0.10 : writing ? Math.min(0.5, (since - 0.10) * 1.4) : Math.min(1, 0.1 + (since - WAIT) / 0.45);
    const flicker = 1 - 0.035 * Math.sin(clock * 47) * Math.sin(clock * 13.7);
    gl.useProgram(program);
    gl.uniform4f(uniforms.uLight, power * (0.15 + 0.85 * shutter) * flicker, clock, tilt.x, tilt.y);
    gl.uniform1i(uniforms.uSlide, 0);
    gl.uniform1i(uniforms.uHaze, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, writing && (!open || since >= 0.10) ? glowTexture : textures[since < 0.10 ? previous : Math.max(current, 0)]);
    const pass = (target, width, height, final) => {
      const k = width / w;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, final ? haze.texture : null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, width, height);
      gl.uniform1f(uniforms.uFinal, final);
      gl.uniform2f(uniforms.uRes, width, height);
      gl.uniform4f(uniforms.uScreen, x * k, (h - y - sh) * k, sw * k, sh * k);
      gl.uniform3f(uniforms.uUnit, px * k, (h - py) * k, size * k);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0);
    };
    pass(haze.buffer, haze.w, haze.h, 0);
    pass(null, beam.width, beam.height, 1);
    stage.style.setProperty('--power', power.toFixed(3));
  }

  const tooSlow = slowness();
  function frame(now) {
    raf = 0;
    const raw = last ? (now - last) / 1000 : 0.016, dt = Math.min(raw, 0.05);
    last = now; clock += dt;
    const top = section.getBoundingClientRect().top, { door } = layout;
    const progress = Math.min(1, Math.max(0, (-top - door) / Math.max(1, trackLength())));
    show(Math.min(slides.length - 1, Math.max(0, Math.floor((progress - LEAD) / (1 - LEAD) * slides.length))));
    const lit = (door ? -top > door * 0.2 : top < layout.h * 0.45) ? 1 : 0; // 하트가 열리기 시작하면 켜짐
    const opened = door ? -top > door * (layout.w < layout.h ? 0.88 : 0.56) : Boolean(lit); // 첫 단어가 보일 만큼 하트가 열렸는지. 세로 화면은 하트 가운데 골이 늦게 걷힘
    if (opened !== open) { // 하트가 열리면 하트 선이 첫 단어를 씀
      open = opened; section.classList.toggle('is-dark', !open);
      if (open) { const at = current; current = -1; show(at); line.write(at, true); }
    }
    if (writing && open && clock - changed >= WAIT) setWriting(false);
    line.draw(dt, open);
    power += (lit * (hovering ? 1.02 : 1) - power) * (1 - Math.exp(-dt * (lit ? 3.2 : 6)));
    tilt.x += (pointer.x - tilt.x) * (1 - Math.exp(-dt * 4));
    tilt.y += (pointer.y - tilt.y) * (1 - Math.exp(-dt * 4));
    // 해상도를 바꾸면 캔버스가 지워지므로 그리기 전에 바꿈
    if (tooSlow(raw) && quality > 0.45) { quality *= 0.75; measure(); }
    draw();
    loop();
  }
  function loop() { if (!raf && program && onScreen && !document.hidden) raf = requestAnimationFrame(frame); }
  function pause() { cancelAnimationFrame(raf); raf = 0; last = 0; }

  // 그리는 준비는 무거워서 오프닝이 끝난 뒤에, 또는 이 섹션이 가까워지면 바로 함
  async function prepare() {
    if (preparing) return;
    preparing = true;
    try {
      const { id, u } = await finishProgram(gl, startProgram(gl, ...shaders()));
      uniforms = u; textures = slides.map(lightOf); glowTexture = wordLight(); program = id;
      measure(); loop();
    } catch (error) {
      console.warn('[projector]', error);
      pause(); section.classList.remove('is-projecting');
    }
  }
  import('./opening.js').then(({ quiet }) => quiet).then(prepare, prepare);
  const nearby = new IntersectionObserver(entries => { const entry = entries.at(-1); if (entry.isIntersecting) { nearby.disconnect(); prepare(); } }, { rootMargin: '60% 0px' });
  nearby.observe(section);

  section.classList.add('is-dark');
  show(0);
  new ResizeObserver(() => { measure(); if (program && onScreen) draw(); }).observe(stage);
  new IntersectionObserver(entries => {
    const entry = entries.at(-1); // 한꺼번에 여러 번 알려 주면 마지막이 지금 상태
    onScreen = entry.isIntersecting;
    section.classList.toggle('is-on-screen', onScreen);
    if (onScreen) { const at = current; current = -1; show(Math.max(at, 0)); loop(); }
    else { pause(); slides.forEach(slide => slide.querySelector('[data-card-preview]')?.dispatchEvent(new Event('preview:stop'))); }
  }).observe(stage);
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : loop()));
  addEventListener('pointermove', event => { pointer.x = event.clientX / innerWidth * 2 - 1; pointer.y = event.clientY / innerHeight * 2 - 1; }, { passive: true });
  beam.addEventListener('webglcontextlost', () => { pause(); section.classList.remove('is-projecting'); });
}

function shaders() {
  const vertex = `#version 300 es
layout(location=0) in vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }`;
  const fragment = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec4 uScreen; uniform vec3 uUnit; uniform vec4 uLight; // 밝기, 시간, 커서 x, y
uniform sampler2D uSlide, uHaze; uniform float uFinal; out vec4 o;
float sat(float x){ return clamp(x,0.,1.); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
vec3 lin(vec3 c){ return c*c; }

// ── 프로젝터: 뒤쪽 위에서 내려다본 모습 ──
float slab(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
vec2 pick(vec2 a, vec2 b){ return a.x<b.x?a:b; }
vec2 scene(vec3 p){
  vec2 d=vec2(slab(p,vec3(1.,.30,.72),.17),0.);
  d.x=max(d.x,-slab(p-vec3(0.,.30,.70),vec3(.80,.016,.60),.01));                          // 윗판 둘레 홈
  vec3 q=p-vec3(-.42,.02,-.70);
  d=pick(d,vec2(max(length(q.xy)-.27,abs(q.z)-.20)-.02,1.));                                // 렌즈 통
  d.x=max(d.x,-max(length(q.xy)-.20,q.z+.06));
  d=pick(d,vec2(max(length(p.xz-vec2(.52,.10))-.20,abs(p.y-.325)-.035)-.012,1.));           // 조절 다이얼
  float k=clamp(floor((p.x+.62)/.2+.5),0.,3.);
  d=pick(d,vec2(max(length(p.xz-vec2(-.62+k*.2,.12))-.055,abs(p.y-.305)-.02)-.008,1.));     // 버튼
  d=pick(d,vec2(slab(p-vec3(0.,-.33,.0),vec3(.86,.06,.58),.04),1.));                        // 바닥 받침
  float v=abs(fract(p.x*9.)-.5);
  if(p.z>.55&&abs(p.x)<.55&&abs(p.y+.02)<.12) d.x=max(d.x,(.16-v)*.1+(p.z-.70));            // 뒷면 통풍구
  return d;
}
vec4 machine(vec2 uv, vec3 spill, float power, vec2 tilt){
  float ya=.42+tilt.x*.10, xa=.50+tilt.y*.04, cy=cos(ya), sy=sin(ya), cx=cos(xa), sx=sin(xa);
  mat3 m=mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy)*mat3(1.,0.,0., 0.,cx,-sx, 0.,sx,cx);
  vec3 ro=m*vec3(uv*.92,6.), rd=m*vec3(uv*.02,-1.); rd=normalize(rd);
  float t=3.8, mat=0.; vec2 h; float hit=0., near=9.;
  for(int i=0;i<64;i++){ h=scene(ro+rd*t); near=min(near,h.x); if(h.x<.002){ hit=1.; break; } t+=h.x*.85; if(t>8.6) break; }
  float a=hit>.5?1.:sat(1.-near/.018)*step(near,.018);
  if(a<=0.) return vec4(0.);
  vec3 p=ro+rd*t; vec2 e=vec2(.003,0.);
  vec3 n=normalize(vec3(scene(p+e.xyy).x-scene(p-e.xyy).x,scene(p+e.yxy).x-scene(p-e.yxy).x,scene(p+e.yyx).x-scene(p-e.yyx).x));
  float ao=sat(scene(p+n*.10).x/.10)*.6+.4;
  vec3 alb=h.y>.5?vec3(.030,.033,.038):vec3(.44,.45,.46);
  // 벽에서 되돌아오는 화면 빛 + 아주 약한 방 조명
  float wall=sat(dot(n,normalize(vec3(.15,.75,-.85)))), room=sat(dot(n,normalize(vec3(-.5,.7,.6))));
  vec3 c=alb*(spill*wall*1.5*power+vec3(.055,.068,.085)*(.35+room)+spill*.10*power)*ao;
  float rim=pow(1.-sat(dot(n,-rd)),3.); c+=spill*rim*.35*power*sat(n.y+.2)*ao;
  vec3 r=reflect(rd,n); c+=spill*pow(sat(dot(r,normalize(vec3(.1,.55,-.85)))),18.)*.35*power;
  float led=1.-smoothstep(.018,.030,length(p.xz-vec2(.52,.46))); if(p.y>.28) c+=led*mix(vec3(.5,.10,.05),vec3(.15,1.1,.9),step(.3,power))*1.2;
  return vec4(sqrt(max(c,0.)),a);
}

void main(){
  vec2 px=gl_FragCoord.xy; float power=uLight.x, time=uLight.y;
  vec3 mean=lin(texture(uSlide,vec2(.25,.6)).rgb)+lin(texture(uSlide,vec2(.75,.6)).rgb)+lin(texture(uSlide,vec2(.5,.25)).rgb); mean/=3.;
  mean=mix(mean,vec3(dot(mean,vec3(.33))),.15)+.05;
  float u=uUnit.z;
  vec2 inside=(px-uScreen.xy)/uScreen.zw;
  if(uFinal>.5){
    float on=step(0.,inside.x)*step(inside.x,1.)*step(0.,inside.y)*step(inside.y,1.);
    vec3 c=texture(uHaze,px/uRes).rgb*mix(1.,.26,on);           // 상영 화면 위에서는 옅게
    c=max(c+(hash(px+time)-.5)/255.*2.,0.);
    o=vec4(c,max(c.r,max(c.g,c.b)));                            // 알파를 빛 세기에 맞춤 (0이면 일부 휴대폰 브라우저가 빛을 지움)
    vec2 uv=(px-uUnit.xy)/u;
    if(abs(uv.x)<1.5&&abs(uv.y)<1.1){ vec4 m=machine(uv,mean*vec3(.42,.45,.48),power,uLight.zw); o=mix(o,vec4(m.rgb,1.),m.a); }
    return;
  }
  // 렌즈가 놓인 자리
  vec2 lens=uUnit.xy+vec2(-.16,.40)*u;
  // 화면의 각 점으로 가는 광선이 이 픽셀을 지나는지 거리별로 더함
  vec3 beam=vec3(0.); const int N=20; float jitter=hash(px+fract(time));
  for(int i=0;i<N;i++){
    float s=(float(i)+jitter)/float(N); s=.03+.97*s*s;
    vec2 q=(lens+(px-lens)/s-uScreen.xy)/uScreen.zw;
    vec2 edge=smoothstep(vec2(-.012),vec2(.012),q)*smoothstep(vec2(-.012),vec2(.012),1.-q);
    float in1=edge.x*edge.y; if(in1<=0.) continue;
    float smoke=.55+.9*noise(px/u*1.6+vec2(time*.10,-time*.05)+s*7.)*noise(px/u*3.7-vec2(time*.07,time*.09)+s*3.);
    beam+=lin(texture(uSlide,q).rgb)*in1*smoke*(.35+.18/(s+.10));
  }
  beam*=power*.62/float(N);                                    // 영상보다 앞서지 않게 은은하게
  // 빛 속에 떠다니는 먼지
  float bright=dot(beam,vec3(.4));
  for(int i=0;i<3;i++){
    float z=float(i), cell=u*(.20+.11*z); vec2 g=px/cell+vec2(time*(.05+.03*z),-time*(.035+.02*z))+z*17.; vec2 id=floor(g);
    vec2 at=vec2(hash(id),hash(id+7.7))*.8+.1; float tw=.5+.5*sin(time*(.6+hash(id+3.))+hash(id)*40.);
    beam+=mean*smoothstep(.045,.0,length(fract(g)-at))*step(.72,hash(id+1.3))*tw*bright*4.;
  }
  // 화면에서 벽으로 번지는 빛
  vec2 away=max(max(uScreen.xy-px,px-uScreen.xy-uScreen.zw),0.)/uScreen.w;
  vec3 glow=mean*power*(.018*exp(-dot(away,away)*14.)+.003*exp(-length(away)*2.));
  // 렌즈 불빛
  float ld=length(px-lens)/u; glow+=mean*power*(.030/(ld*ld*3.+.05));
  o=vec4(sqrt(max(beam+glow,0.))*.98,1.);
}`;
  return [vertex, fragment];
}
