/*
 * 반쪽 하트: 자기소개와 대표 프로젝트 사이.
 *
 * 손님이 하트를 반쪽 그리면 입자로 된 아바타가 나머지를 채웁니다. 그리지 않아도 스크롤하면 저절로 채워집니다.
 * 완성되면 아바타가 하트로 모이고, 하트 모양으로 뚫린 구멍이 커지면서 뒤에 겹쳐 둔 대표 프로젝트가 나타납니다.
 *
 * 입자: 지금 아바타를 안 보이는 화면에 한 번 그리고, 표면의 점들이 그 색을 읽어 빛납니다.
 *       그래서 눈 깜빡임·시선·입 모양이 입자에서도 그대로 살아 있습니다.
 */
import { LOOK, shaders } from './avatar-look.js';
import { loadShapes } from './avatar-parts.js';
import { breathe, finishProgram, slowness, startProgram } from './gl.js';

const section = document.querySelector('.half-section');
const SAY = {
  ready: '하트를 반쪽만 그려 보세요. 나머지는 제가 채울게요.',
  filling: '나머지는 제가 채울게요.',
  done: '이제 하트 속으로 들어가 볼게요.'
};
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const range = (v, a, b) => clamp((v - a) / (b - a));
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2, HALF = 1500; // 하트 반쪽을 이루는 입자 수

// ── 셰이더 ───────────────────────────────────────────────────
const { common, body } = shaders();
const DEEP = 'vec3(.020,.105,.135)', TEAL = 'vec3(.10,.62,.74)', ICE = 'vec3(.80,.97,1.)';
const pointVS = common + `
in vec3 aPos, aNormal; in float aPart;
uniform sampler2D uClay, uDepth;
uniform float uScatter, uPull, uTime, uDot, uAlive, uFloor;
uniform vec2 uRes;    // 화면 크기(px)
uniform vec4 uHeart;  // 하트 중심(px), 크기, 기울기
uniform vec3 uTouch;  // 커서(px), 세기
out vec4 vC;
float h1(float n){ return fract(sin(n*12.9898)*43758.5453); }
void main(){
  float id=float(gl_VertexID), a=h1(id+.13), b=h1(id+.71), c=h1(id+1.37);
  vec3 p=aPos, n=normalize(aNormal);
  pose(p,n,aPart);
  vec3 v=normalize(uEyePoint-p);
  p+=n*(.006+.010*sin(uTime*1.3+a*40.)*b); // 표면에서 아주 조금 떠다님
  vec4 clip=project(p); vec3 q=clip.xyz/clip.w; vec2 uv=q.xy*.5+.5;
  vec3 clay=textureLod(uClay,uv,0.).rgb;
  float near=.4, far=40.;
  float zs=near*far/(far-textureLod(uDepth,uv,0.).r*(far-near)), zp=near*far/(far-(q.z*.5+.5)*(far-near));
  float seen=(1.-smoothstep(.05,.09,zp-zs))*smoothstep(-.05,.18,dot(n,v));

  float lum=dot(clay,vec3(.30,.55,.15)); lum=mix(lum,smoothstep(.40,.80,lum)*.95+.03,smoothstep(.34,.50,lum)); // 밝은 곳(얼굴)의 명암을 또렷하게
  float rim=pow(1.-max(dot(n,v),0.),2.6);
  vec3 col=mix(${DEEP},${TEAL},smoothstep(.03,.42,lum));
  col=mix(col,${ICE},smoothstep(.46,.92,lum)*.92);
  float glow=mix(.36,1.,smoothstep(.02,.75,lum));
  col+=mix(${TEAL},${ICE},.6)*rim*.85; glow+=rim*.5;
  col*=.88+.24*sin(uTime*(1.+b*2.)+c*TAU_)*b;
  glow*=smoothstep(uFloor,uFloor+.95,p.y); // 아래로 갈수록 사라짐

  // 흩어지기: 왼쪽 위부터 바람에 날리듯, 하트로 모이거나(uPull=1) 구름에서 나타남(uPull=0)
  vec2 px=(q.xy*vec2(.5,-.5)+.5)*uRes;
  float wait=clamp(.36+.13*p.x-.10*p.y+.24*(a-.5),0.,.62);
  float t=clamp((uScatter-wait)/.38,0.,1.), e=t*t*(3.-2.*t);
  float an=a*TAU_, r=sqrt(c);
  float s=b*TAU_; vec2 hp=vec2(16.*pow(sin(s),3.), -(13.*cos(s)-5.*cos(2.*s)-2.*cos(3.*s)-cos(4.*s)))/16.;
  hp=mat2(cos(uHeart.w),sin(uHeart.w),-sin(uHeart.w),cos(uHeart.w))*hp;
  vec2 goal=mix(px+vec2(cos(an),sin(an))*r*uRes.y*.34+vec2(0.,-uRes.y*.10), uHeart.xy+hp*uHeart.z*(.98+.06*(c-.5)), uPull);
  vec2 swirl=vec2(sin(px.y*.018+uTime*.9+a*5.),cos(px.x*.016-uTime*.7+b*5.))*sin(e*3.14159)*uRes.y*(.05+.07*c);
  px=mix(px,goal,e)+swirl;
  float gone=mix(1.-smoothstep(.10,.95,e), (1.-smoothstep(.55,1.,t))*mix(1.,step(.72,c),smoothstep(.1,.6,t)), uPull);
  seen=mix(seen,1.,smoothstep(0.,.12,e));

  vec2 away=px-uTouch.xy; float d=length(away), push=exp(-d*d/(52.*52.))*uTouch.z; // 커서가 지나가면 비켜남
  px+=away/max(d,1.)*push*13.; glow+=push*.35;

  float alpha=glow*seen*gone*uAlive;
  vC=vec4(col*(1.+.6*sin(e*3.14159)),clamp(alpha,0.,1.));
  gl_Position=vec4(px/uRes*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  gl_PointSize=alpha<.004?0.:uDot*mix(.80,1.28,b*b)*(1.+rim*.25);
}`.replaceAll('TAU_', '6.28318');
const dotFS = `#version 300 es
precision highp float; in vec4 vC; out vec4 o;
void main(){ float d=length(gl_PointCoord-.5), a=smoothstep(.5,.22,d)*vC.a; o=vec4(vC.rgb*a,a*.72); }`;
// 배경. 하트 모양으로 뚫어서 뒤의 대표 프로젝트가 보이게 함. uRim은 하트 안쪽 한 점에서 잰 방향별 테두리까지의 거리
const RIM = 96;
const backFS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec2 uRes; uniform vec4 uGlow, uHeart; uniform vec3 uOpen; uniform float uRim[${RIM}];
void main(){
  vec2 p=vec2(uv.x,1.-uv.y); float d=length((p-uGlow.xy)/uGlow.zw);
  vec3 col=mix(vec3(.082,.200,.239),vec3(.063,.133,.165),smoothstep(0.,.42,d)); col=mix(col,vec3(.055,.082,.098),smoothstep(.42,.78,d));
  float a=1.;
  if(uOpen.x>0.){ // x: 속이 밝아짐, y: 뚫림, z: 커짐
    vec2 q=(p*uRes-uHeart.xy)/uHeart.z-vec2(0.,.08); float l=length(q), t=abs(atan(q.x,-q.y))/3.14159*float(${RIM - 1});
    int i=int(min(t,float(${RIM - 2}))); float edge=(mix(uRim[i],uRim[i+1],t-float(i))-l)*uHeart.z; // 안쪽이 +, px
    float in_=smoothstep(-1.2,1.2,edge), lamp=uOpen.x;
    col+=vec3(.20,.62,.72)*lamp*(1.-uOpen.y)*in_*(.24+.50*exp(-l*l*2.2));
    col+=vec3(.25,.75,.88)*lamp*exp(-abs(edge)/mix(16.,46.,uOpen.z))*(1.-in_)*.40;
    a=1.-in_*uOpen.y;
  }
  col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  o=vec4(col*a,a);
}`;
// 입자 밑에 깔리는 어두운 몸 (뒤가 비치지 않게)
const baseVS = `#version 300 es
out vec2 uv; void main(){ uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.); gl_Position=vec4(uv*2.-1.,0.,1.); }`;
const baseFS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uClay; uniform float uShow; uniform vec2 uFade;
void main(){ vec4 c=texture(uClay,uv); float l=dot(c.rgb,vec3(.30,.55,.15)); l=mix(l,smoothstep(.40,.82,l)*.95+.03,smoothstep(.34,.50,l));
  vec3 col=mix(vec3(.006,.020,.027),vec3(.045,.270,.330),smoothstep(.02,.90,l));
  float a=c.a*uShow*smoothstep(uFade.x,uFade.y,uv.y)*.94; o=vec4(col*a,a); }`;
// 하트를 이루는 입자 (자리는 자바스크립트가 정함)
const sparkVS = `#version 300 es
in vec4 aSpark; in vec4 aTint; uniform vec2 uRes; uniform float uDot, uGain; out vec4 vC;
void main(){ vC=aTint; vC.a*=uGain; gl_Position=vec4(aSpark.xy/uRes*vec2(2.,-2.)+vec2(-1.,1.),0.,1.); gl_PointSize=aSpark.z*uDot; }`;
const haloFS = `#version 300 es
precision highp float; in vec4 vC; out vec4 o;
void main(){ float d=length(gl_PointCoord-.5)*2., a=pow(max(1.-d,0.),2.)*vC.a*.055; o=vec4(vC.rgb*a,0.); }`;

async function start() {
  const stage = section.querySelector('.half-stage'), canvas = section.querySelector('.heart-canvas'), pad = section.querySelector('.heart-pad');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) throw new Error('WebGL2 없음');
  const making = [startProgram(gl, ...body), startProgram(gl, pointVS, dotFS), startProgram(gl, baseVS, baseFS), startProgram(gl, sparkVS, dotFS), startProgram(gl, sparkVS, haloFS), startProgram(gl, baseVS, backFS)];
  const shapes = await loadShapes(['avatar-head', 'avatar-body', 'avatar-points']), { points } = shapes;
  const [clay, dots, base, spark, halo, back] = await Promise.all(making.map(id => finishProgram(gl, id)));

  // ── 버퍼 ──
  const solid = [];
  for (const [name, part, mat, color] of [['jacket', 0, 6, LOOK.jacket], ['knit', 0, 7, LOOK.knit], ['collar', 0, 7, LOOK.knit], ['phones', 1, 3, LOOK.silver], ['pads', 1, 2, LOOK.pad],
    ['head', 1, 0, LOOK.skin], ['hair', 1, 1, LOOK.hair], ['brows', 1, 1, LOOK.brow]]) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, shapes[name].verts, gl.STATIC_DRAW);
    for (const [key, n, at] of [['aPos', 3, 0], ['aNormal', 3, 12], ['aBake', 2, 24]]) attribute(clay.id, key, n, gl.FLOAT, false, 32, at);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shapes[name].index, gl.STATIC_DRAW);
    solid.push({ vao, part, mat, color, count: shapes[name].index.length, brow: name === 'brows' });
    await breathe(); // 한 프레임에 하나씩 올림
  }
  function attribute(program, key, n, type, norm, stride, at) {
    const slot = gl.getAttribLocation(program, key);
    if (slot >= 0) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, n, type, norm, stride, at); }
  }
  const skinVao = gl.createVertexArray(); gl.bindVertexArray(skinVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, points.verts, gl.STATIC_DRAW);
  attribute(dots.id, 'aPos', 3, gl.FLOAT, false, 28, 0); attribute(dots.id, 'aNormal', 3, gl.FLOAT, false, 28, 12); attribute(dots.id, 'aPart', 1, gl.FLOAT, false, 28, 24);
  const sparkData = new Float32Array(HALF * 2 * 8), sparkBuffer = gl.createBuffer();
  const sparkVao = gl.createVertexArray(); gl.bindVertexArray(sparkVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuffer); gl.bufferData(gl.ARRAY_BUFFER, sparkData, gl.DYNAMIC_DRAW);
  attribute(spark.id, 'aSpark', 4, gl.FLOAT, false, 32, 0); attribute(spark.id, 'aTint', 4, gl.FLOAT, false, 32, 16);
  gl.bindAttribLocation(halo.id, gl.getAttribLocation(spark.id, 'aSpark'), 'aSpark'); gl.bindAttribLocation(halo.id, gl.getAttribLocation(spark.id, 'aTint'), 'aTint'); gl.linkProgram(halo.id);
  halo.u = { uRes: gl.getUniformLocation(halo.id, 'uRes'), uDot: gl.getUniformLocation(halo.id, 'uDot'), uGain: gl.getUniformLocation(halo.id, 'uGain') };

  const colorMap = gl.createTexture(), depthMap = gl.createTexture(), target = gl.createFramebuffer();

  // ── 배치 ──
  let size = null, quality = 1, camera = null, zoom = 1;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(2.6e6 / (w * h)))) * quality;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    const wide = window.innerWidth >= 768, unit = wide ? Math.min(h * 0.235, w * 0.145) : Math.min(w * 0.285, h * 0.145, 130); // 모델 1만큼이 몇 px인지
    const box = canvas.getBoundingClientRect(), zone = pad.getBoundingClientRect();
    size = {
      w, h, ratio, wide, unit, x: w * (wide ? 0.71 : 0.5), y: wide ? h * 0.48 : h - unit * 1.95,
      heart: { x: zone.left - box.left + zone.width / 2, y: zone.top - box.top + zone.height / 2, r: Math.min(zone.height * 0.37, zone.width * 0.36) },
      count: Math.min(points.count, wide ? 81000 : 46000)
    };
    const tw = size.tw = Math.round(canvas.width * 0.8), th = size.th = Math.round(canvas.height * 0.8);
    gl.bindTexture(gl.TEXTURE_2D, colorMap); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindTexture(gl.TEXTURE_2D, depthMap); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, tw, th, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorMap, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthMap, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    size.total = section.offsetHeight - h; 
    const css = getComputedStyle(section), draw = parseFloat(css.getPropertyValue('--draw')), door = parseFloat(css.getPropertyValue('--door'));
    size.door = size.total * door / (draw + door); size.pull = size.total - size.door;
    if (stroke.shape) stroke.shape = settle();
    plain = { side: stroke.side || -1, path: IDEAL.map(([x, y]) => [x * size.heart.r, y * size.heart.r]) };
    launch();
  }
  const FAR = 12, LOOK_Y = -0.2;
  function aim() {
    const { w, h, x, y } = size, u = size.unit * zoom, n = 0.4, f = 40;
    const fy = 2 * FAR * u / h, fx = 2 * FAR * u / w, sx = x / w * 2 - 1, sy = 1 - y / h * 2, A = -(f + n) / (f - n), B = -2 * f * n / (f - n);
    camera = [fx, 0, 0, 0, 0, fy, 0, 0, -sx, -sy, A, -1, sx * FAR, sy * FAR - fy * LOOK_Y, B - A * FAR, FAR];
  }

  // ── 상태 ──
  // mode: ready → drawing(손님이 그리는 중) → drawn(손님이 다 그림). 나머지는 모두 스크롤 위치에서 나옴
  let mode = 'ready', since = 0, clock = 0, beat = 0, alive = 0;
  let form = 1;            // 1이면 흩어져 있음 → 0이면 아바타
  let mine = 0, fill = 0;  // 손님의 반쪽, 아바타의 반쪽이 그려진 정도
  let leave = 0, grow = 0; // 아바타가 하트로 모인 정도, 하트가 열린 정도
  let entered = false;
  const me = { look: [0, 0], head: [0, 0.04, 0], body: 0, cheer: 0, blink: 0, blinkAt: 2.4, sway: 0, idle: [0, 0], idleUntil: 0 };
  const pointer = { x: 0, y: 0, on: 0, last: -9 };
  const stroke = { raw: [], shape: null, from: null, tip: null };
  const sparks = Array.from({ length: HALF * 2 }, (_, i) => {
    const mine = i >= HALF, wide = Math.random(), off = (Math.random() + Math.random() + Math.random() - 1.5) * (wide < 0.72 ? 2.6 : wide < 0.95 ? 7.5 : 17);
    return { mine, s: Math.random(), off, along: rand(-3, 3), size: wide < 0.72 ? rand(1.1, 2.3) : rand(0.7, 1.5), a: wide < 0.72 ? rand(0.55, 1) : rand(0.2, 0.6), k: Math.random(), w: rand(0.6, 2.6), sx: 0, sy: 0, bend: rand(-1, 1), late: Math.random() };
  });

  const talk = section.querySelector('.heart-talk span'), button = section.querySelector('.heart-talk button'), words = section.querySelector('.half-inner');
  let hint = 0, said = '';
  function say(text) { if (said !== text) { said = text; talk.textContent = text; } }
  function nudge(text) { clearTimeout(hint); say(text); hint = setTimeout(() => { hint = 0; }, 2800); } // 잠깐 알려 주고 원래 안내로 돌아감
  function go(next) { mode = next; since = 0; }

  // ── 하트 ──
  const heartAt = s => { const t = s * Math.PI; return [-16 * Math.sin(t) ** 3 / 16, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16]; }; // 왼쪽 반, 위 오목한 곳(0) → 아래 끝(1)
  const TOP = heartAt(0)[1], TIP = heartAt(1)[1];
  function resample(list, n) {
    const reach = [0];
    for (let i = 1; i < list.length; i++) reach.push(reach[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]));
    const total = reach.at(-1), out = [];
    for (let i = 0, j = 0; i <= n; i++) {
      const want = total * i / n;
      while (j < reach.length - 2 && reach[j + 1] < want) j++;
      const t = clamp((want - reach[j]) / ((reach[j + 1] - reach[j]) || 1));
      out.push([mix(list[j][0], list[j + 1][0], t), mix(list[j][1], list[j + 1][1], t)]);
    }
    return { list: out, total };
  }
  const IDEAL = resample(Array.from({ length: 200 }, (_, i) => heartAt(i / 199)), 80).list;
  const rims = new Float32Array(RIM); // 구멍 모양 (backFS)
  {
    const turn = IDEAL.map(([x, y]) => [Math.atan2(-x, -(y - 0.08)) / Math.PI * (RIM - 1), Math.hypot(x, y - 0.08)]);
    for (let i = 0, j = 0; i < RIM; i++) {
      while (j < turn.length - 2 && turn[j + 1][0] < i) j++;
      rims[i] = mix(turn[j][1], turn[j + 1][1], clamp((i - turn[j][0]) / ((turn[j + 1][0] - turn[j][0]) || 1)));
    }
  }
  // 그린 선을 예쁜 반쪽으로 다듬되 손맛은 조금 남김
  function settle() {
    const { heart } = size, { local } = stroke;
    const left = IDEAL.map(([x, y], i) => {
      const [u, v] = local ? local[i] : [x, y], k = local ? 0.22 : 0;
      return [Math.min(0, mix(x, u, k)) * heart.r, mix(y, v, k) * heart.r];
    });
    return { side: stroke.side || -1, path: left };
  }
  function finishStroke() {
    const raw = stroke.raw;
    if (raw.length < 4) return tooShort('조금 더 길게 그려 주세요.');
    let { list, total } = resample(raw, 80);
    if (list[0][1] > list[80][1]) list = list.reverse();
    const [a, b] = [list[0], list[80]], chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (total < size.heart.r * 0.9) return tooShort('조금 더 크게 그려 주세요.');
    if (chord < total * 0.22) return tooShort('반쪽이면 돼요. 나머지는 제가 그릴게요.');
    // 양 끝을 잇는 선을 축으로 본 모양
    const ax = [(b[0] - a[0]) / chord, (b[1] - a[1]) / chord], span = TIP - TOP;
    let bulge = 0;
    const local = list.map(([x, y]) => {
      const dx = x - a[0], dy = y - a[1], along = (dx * ax[0] + dy * ax[1]) / chord, side = (dx * ax[1] - dy * ax[0]) / chord;
      bulge += side;
      return [side * span, TOP + along * span];
    });
    stroke.side = bulge > 0 ? 1 : -1; // 오른쪽을 그렸으면 아바타가 왼쪽을 채움
    stroke.local = local.map(([x, y]) => [clamp(-Math.abs(x), -1.3, 0), clamp(y, TOP - 0.5, TIP)]);
    stroke.from = list; stroke.shape = settle(); fill = 0;
    go('drawn');
  }
  function tooShort(text) { stroke.raw = []; go('ready'); nudge(text); }
  // 아바타 몸 곳곳에서 입자가 떠남
  function launch() {
    for (const s of sparks) if (s.mine) {
      const an = rand(0, TAU), r = Math.sqrt(Math.random());
      const shoulder = Math.random() < 0.55;
      s.sx = size.x + (shoulder ? -size.unit * rand(0.7, 1.7) : Math.cos(an) * r * size.unit * 0.75);
      s.sy = size.y + (shoulder ? size.unit * rand(1.45, 2.0) : Math.sin(an) * r * size.unit * 0.9 - size.unit * 0.2);
    }
  }
  let plain = null; // 손님이 안 그렸을 때의 반듯한 하트
  const FILL = 2.3, FLY = 1.05; // 나머지 반쪽을 채우는 시간, 입자 하나가 날아가는 시간(초)
  function pathPoint(path, s) {
    const at = clamp(s) * (path.length - 1), i = Math.min(path.length - 2, at | 0), t = at - i, a = path[i], b = path[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [a[0] + dx * t, a[1] + dy * t, -dy / l, dx / l];
  }
  // 지금 하트의 자리: 완성되면 가운데로 와서 커지다가, 화면보다 커짐
  function heartNow() {
    const { heart, w, h } = size, e = smooth(leave), full = Math.min(w, h) * 0.27;
    const pulse = fill < 1 || grow > 0 ? 1 : 1 + 0.035 * Math.max(0, Math.sin(beat * TAU)) ** 6 + 0.02 * Math.max(0, Math.sin(beat * TAU - 1.1)) ** 6;
    const last = Math.hypot(w, h) * 0.56 / 0.39; // 오목한 곳까지 화면 밖으로 나가는 크기
    const r = Math.exp(mix(Math.log(mix(heart.r, full, e)), Math.log(last), grow * grow * (3 - 2 * grow) * 0.5 + grow * 0.5));
    return { x: mix(heart.x, w / 2, e), y: mix(heart.y, h * 0.48, e), k: r * pulse / heart.r, r: heart.r, e };
  }

  function layHeart() {
    const now = heartNow(), { raw, from } = stroke, shape = stroke.shape || plain, melt = mode === 'drawn' ? smooth(since / 0.7) : 1, live = raw.length > 1 ? raw : null;
    const fade = 1 - smooth(range(grow, 0.10, 0.62)), time = fill * (FILL + 0.22);
    let used = 0;
    const put = (x, y, z, c, a) => { sparkData.set([x, y, z, 0, c[0], c[1], c[2], a], used * 8); used++; };
    const white = [0.94, 1, 1], teal = [0.22, 0.80, 0.93];
    if (mode === 'drawing' && live) {
      const { list, total } = resample(live, Math.max(8, Math.min(160, live.length * 2)));
      const shown = Math.min(HALF, Math.round(total * 2.6));
      for (let i = 0; i < shown; i++) {
        const s = sparks[i], [x, y, nx, ny] = pathPoint(list, s.s);
        const fresh = clamp(1 - (1 - s.s) * total / 60); // 붓끝은 더 크게 반짝임
        const off = s.off * (1 + fresh * 0.9);
        put(x + nx * off, y + ny * off, s.size * (1 + fresh * 0.5), white, s.a * (0.75 + 0.25 * Math.sin(clock * s.w * 3 + s.k * 40)));
      }
    } else if (fade > 0 && mine > 0) {
      for (const s of sparks) {
        if (!s.mine && s.s > mine) continue;
        const drift = Math.sin(clock * s.w + s.k * 40) * 1.4, twinkle = 0.78 + 0.22 * Math.sin(clock * s.w * 2.2 + s.k * 70);
        let [px, py, nx, ny] = pathPoint(shape.path, s.s);
        if (now.e > 0 && shape !== plain) { const [qx, qy] = pathPoint(plain.path, s.s); px = mix(px, qx, now.e); py = mix(py, qy, now.e); }
        const side = s.mine ? -shape.side : shape.side;
        const flip = side < 0 ? 1 : -1;
        const tx = now.x + (px * flip * now.k) + nx * flip * (s.off + drift), ty = now.y + py * now.k + ny * (s.off + drift);
        if (!s.mine) {
          let x = tx, y = ty;
          if (melt < 1 && from) { const [fx, fy, mx, my] = pathPoint(from, s.s); x = mix(fx + mx * s.off, tx, melt); y = mix(fy + my * s.off, ty, melt); }
          const fresh = mine < 1 ? clamp(1 - (mine - s.s) * 9) : 0;
          put(x, y, s.size * (1 + fresh * 0.5), white, s.a * twinkle * fade);
        } else {
          const t = fill < 1 ? (time - s.s * (FILL - FLY) - s.late * 0.22) / FLY : 9;
          if (t <= 0) continue;
          const e = t >= 1 ? 1 : 1 - (1 - t) ** 2.4, arc = Math.sin(Math.min(1, t) * Math.PI);
          const dx = tx - s.sx, dy = ty - s.sy, l = Math.hypot(dx, dy) || 1;
          const land = t < 1 ? 0 : Math.max(0, 1 - (t - 1) * 2);
          put(mix(s.sx, tx, e) + dy / l * arc * l * 0.10 * s.bend, mix(s.sy, ty, e) - arc * l * (0.12 + 0.05 * s.late), s.size * (1 + land * 0.5), teal, s.a * twinkle * smooth(t * 5) * fade);
        }
      }
    }
    return used;
  }

  // ── 매 프레임 ──
  function step(dt) {
    if (!met) return; // 화면에 충분히 들어온 다음부터
    clock += dt; since += dt; beat += dt * 0.95;
    const ease = rate => 1 - Math.exp(-dt * rate), to = (list, i, v, rate) => { list[i] += (v - list[i]) * ease(rate); };
    const near = (now, goal, rate) => (Math.abs(goal - now) < 0.0015 ? goal : now + (goal - now) * ease(rate));
    alive = Math.min(1, alive + dt * 1.2);

    // 스크롤 위치: a는 하트를 채우는 구간, d는 하트가 열리는 구간
    const y0 = -section.getBoundingClientRect().top, a = clamp(y0 / size.pull), d = clamp((y0 - size.pull) / size.door);
    const drawn = mode === 'drawn';
    mine = drawn ? 1 : near(mine, range(a, 0.16, 0.48), 9);
    const fillGoal = range(a, 0.46, 0.94);
    fill = drawn ? Math.min(1, Math.max(fill + (since > 0.45 ? dt / FILL : 0), d > 0 ? 1 : 0)) : near(fill, fillGoal, 9);
    if (d > 0) { mine = 1; fill = near(fill, 1, 14); }
    // 빠르게 스크롤해도 차례가 섞이지 않게: 다 모인 다음에 열리고, 다 닫힌 다음에 아바타로 돌아감
    leave = near(leave, grow > 0.04 ? 1 : range(d, 0, 0.36), 12); grow = near(grow, leave > 0.93 ? range(d, 0.40, 0.97) : 0, 14);
    if (d >= 1) { leave = grow = fill = 1; }
    form = leave > 0.02 ? 0 : Math.max(0, form - dt / 2.2);
    if (mode === 'drawing' && a > 0.5) { stroke.raw = []; go('ready'); }

    // 안내와 글
    const canDraw = mode === 'drawing' || (mode === 'ready' && mine < 0.04 && d === 0);
    section.classList.toggle('can-draw', canDraw);
    section.classList.toggle('is-filling', fill > 0.45);
    section.classList.toggle('is-open', grow >= 1);
    if (!hint) say(fill >= 1 ? SAY.done : mine > 0.5 ? SAY.filling : SAY.ready);
    const label = canDraw && mode === 'ready' ? '대신 그려 주기' : drawn && fill >= 1 && d === 0 && since > 6 ? '다시 그리기' : '';
    if (button.textContent !== label) { button.textContent = label; button.hidden = !label; }
    words.style.opacity = 1 - smooth(leave * 1.8);
    // 손님이 직접 그렸으면 하트 속으로 데려감. 채우는 구간은 이미 끝났으니 건너뜀
    if (drawn && fill >= 1 && !entered && since > FILL + 1.25) {
      entered = true;
      const top = section.getBoundingClientRect().top + scrollY;
      if (d === 0) dispatchEvent(new CustomEvent('heart:enter', { detail: { from: Math.round(top + size.pull), to: Math.round(top + size.total) } }));
    }
    zoom += ((fill >= 1 ? 1.05 : 1) - zoom) * ease(2.4);
    pointer.on += ((clock - pointer.last < 1.5 && size.wide ? 1 : 0) - pointer.on) * ease(5);

    // 시선: 손님의 붓끝 → 자기가 채우는 끝 → 정면
    const now = heartNow(), cx = size.x, cy = size.y - size.unit * 0.1, shape = stroke.shape || plain;
    const tip = (s, side) => { const [px, py] = pathPoint(shape.path, s); return [now.x + px * (side < 0 ? 1 : -1), now.y + py]; };
    let gx = null, gy = null, happy = 0;
    if (fill >= 1) { gx = cx; gy = cy; happy = 1; }
    else if (fill > 0) { [gx, gy] = tip(clamp((fill * (FILL + 0.22) - FLY * 0.7) / (FILL - FLY)), -shape.side); happy = 0.5; }
    else if (mine > 0 && mode !== 'drawn') { [gx, gy] = tip(mine, shape.side); happy = 0.3; }
    else if (clock - pointer.last < 4) { gx = pointer.x; gy = pointer.y; happy = mode === 'drawing' ? 0.35 : 0; }
    let x, y;
    if (gx !== null) { x = Math.tanh((gx - cx) / (Math.max(size.w, 700) * 0.34)); y = Math.tanh((cy - gy) / (size.h * 0.42)); }
    else {
      if (clock > me.idleUntil) { me.idle = Math.random() < 0.5 ? [size.wide ? -0.45 : 0, size.wide ? 0.05 : 0.4] : [rand(-0.2, 0.2), rand(-0.1, 0.15)]; me.idleUntil = clock + rand(1.6, 3.2); }
      [x, y] = me.idle;
    }
    to(me.look, 0, x * 0.46, 12); to(me.look, 1, y * 0.28, 12);
    to(me.head, 0, x * 0.52, 4.2); to(me.head, 1, y * 0.24 + 0.05, 4.2); to(me.head, 2, -x * 0.06 + (happy > 0.9 ? 0.05 : 0), 3);
    me.body += (x * 0.13 - me.body) * ease(2.2); me.cheer += (happy - me.cheer) * ease(4);
    me.sway = Math.sin(clock * 0.9) * 0.008;
    if (clock > me.blinkAt + 0.28) me.blinkAt = clock + (Math.random() < 0.15 ? 0.2 : rand(2.4, 5.5));
    const b = clock - me.blinkAt;
    me.blink = b < 0 ? 0 : b < 0.08 ? Math.sin(b / 0.08 * Math.PI / 2) : b < 0.11 ? 1 : 1 - smooth((b - 0.11) / 0.17);
  }

  function render() {
    if (grow >= 1) return; // 다 열려서 보일 것이 없음
    aim();
    const scatter = leave > 0 ? leave : form, pull = leave > 0 ? 1 : 0;
    const pose = u => {
      gl.uniformMatrix4fv(u.uCamera, false, camera); gl.uniform3f(u.uEyePoint, 0, LOOK_Y, FAR);
      gl.uniform3f(u.uHead, ...me.head); gl.uniform4f(u.uBody, me.body, Math.sin(clock * 1.5), me.sway, 0); gl.uniform1f(u.uCheer, me.cheer);
    };
    const there = scatter < 0.999;
    if (there) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, size.tw, size.th);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(clay.id); const u = clay.u; pose(u);
      const [yaw, pitch] = me.look;
      gl.uniform4f(u.uGaze, yaw + 0.05, yaw - 0.05, pitch, 0.42 + 0.09 * me.cheer); gl.uniform1f(u.uDive, 0);
      gl.uniform3f(u.uLids, 0.079 + 0.036 * Math.max(-0.35, pitch) + 0.006 * me.cheer, 0.045 - 0.024 * pitch - 0.012 * me.cheer, me.blink);
      IRIS.forEach((c, i) => gl.uniform3fv(u['uI' + i], c));
      for (const p of solid) {
        gl.uniform1f(u.uPart, p.part); gl.uniform1f(u.uMat, p.mat); gl.uniform3fv(u.uColor, p.color);
        gl.uniform1f(u.uLift, p.brow ? 0.030 * me.cheer + 0.04 * pitch - 0.014 * me.blink : 0);
        gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const { w, h, unit } = size, floor = size.wide ? -2.62 : -2.35, now = heartNow();
    gl.useProgram(back.id); gl.bindVertexArray(sparkVao);
    gl.uniform2f(back.u.uRes, w, h); gl.uniform4f(back.u.uHeart, now.x, now.y, now.r * now.k, 0); gl.uniform1fv(back.u['uRim[0]'], rims);
    gl.uniform4f(back.u.uGlow, mix(size.wide ? 0.71 : 0.5, 0.5, now.e), mix(size.wide ? 0.5 : 0.72, 0.48, now.e), size.wide ? 0.52 : 1.1, size.wide ? 0.72 : 0.46);
    gl.uniform3f(back.u.uOpen, smooth(range(leave, 0.62, 1)), smooth(range(grow, 0, 0.16)), grow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (there) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, colorMap); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depthMap);
      gl.useProgram(base.id); gl.bindVertexArray(sparkVao); gl.uniform1i(base.u.uClay, 0);
      gl.uniform1f(base.u.uShow, alive * (1 - smooth(scatter * 4)));
      const foot = 1 - (size.y - (floor - LOOK_Y) * unit * zoom) / h; gl.uniform2f(base.u.uFade, foot, foot + 0.95 * unit / h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.useProgram(dots.id); const u = dots.u; pose(u); gl.bindVertexArray(skinVao);
      gl.uniform1i(u.uClay, 0); gl.uniform1i(u.uDepth, 1);
      gl.uniform1f(u.uScatter, scatter); gl.uniform1f(u.uPull, pull); gl.uniform1f(u.uTime, clock); gl.uniform1f(u.uAlive, alive); gl.uniform1f(u.uFloor, floor);
      gl.uniform1f(u.uDot, size.ratio * clamp(unit / 82, 1.35, 2.6) * (0.9 + 0.1 * zoom)); gl.uniform2f(u.uRes, w, h);
      gl.uniform4f(u.uHeart, now.x, now.y, now.r * now.k, 0); gl.uniform3f(u.uTouch, pointer.x, pointer.y, pointer.on);
      gl.drawArrays(gl.POINTS, 0, size.count);
    }
    const used = layHeart();
    if (used) {
      gl.bindVertexArray(sparkVao); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkData, 0, used * 8);
      gl.useProgram(halo.id); gl.uniform2f(halo.u.uRes, w, h); gl.uniform1f(halo.u.uDot, size.ratio * 13); gl.uniform1f(halo.u.uGain, 1); gl.drawArrays(gl.POINTS, 0, used);
      gl.useProgram(spark.id); gl.uniform2f(spark.u.uRes, w, h); gl.uniform1f(spark.u.uDot, size.ratio * 1.25); gl.uniform1f(spark.u.uGain, 1); gl.drawArrays(gl.POINTS, 0, used);
    }
    drawGuide();
  }

  // ── 안내 선 (점선 반쪽 + 따라 그리는 빛) ──
  const guide = section.querySelector('.heart-guide'), ghost = guide.querySelector('path'), comet = guide.querySelector('circle');
  let guideKey = '';
  function drawGuide() {
    const show = mode === 'ready' ? smooth((since - 0.6) / 0.8) * (1 - smooth(mine * 12)) : 0, { heart } = size;
    guide.style.opacity = show;
    if (show > 0) {
      const key = `${heart.x},${heart.y},${heart.r}`;
      if (key !== guideKey) { guideKey = key; ghost.setAttribute('d', 'M' + IDEAL.map(([x, y]) => `${(heart.x + x * heart.r).toFixed(1)} ${(heart.y + y * heart.r).toFixed(1)}`).join('L')); }
      const t = (since * 0.42) % 1.35, [x, y] = pathPoint(IDEAL, smooth(t));
      comet.setAttribute('cx', heart.x + x * heart.r); comet.setAttribute('cy', heart.y + y * heart.r); comet.style.opacity = t < 1 ? Math.min(1, t * 6, (1 - t) * 6) : 0;
    }
  }

  // ── 입력 ──
  const spot = event => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  const track = (x, y) => { pointer.x = x; pointer.y = y; pointer.last = clock; };
  let finger = null;
  // 그리기는 하트 자리(.heart-pad)에서만 받음. 나머지는 평소처럼 스크롤됨
  pad.addEventListener('pointerdown', event => {
    if (finger !== null || event.button) return;
    if (!section.classList.contains('can-draw') || mode !== 'ready') return;
    const [x, y] = spot(event);
    track(x, y);
    stroke.raw = [[x, y]]; stroke.shape = null; go('drawing');
    finger = event.pointerId;
    try { pad.setPointerCapture(finger); } catch { /* 없어도 그려짐 */ }
  });
  section.addEventListener('pointermove', event => {
    const [x, y] = spot(event);
    track(x, y);
    if (mode !== 'drawing' || event.pointerId !== finger) return;
    const last = stroke.raw.at(-1);
    if (Math.hypot(x - last[0], y - last[1]) > 2.5) stroke.raw.push([x, y]);
  });
  const lift = event => {
    if (event.pointerId !== finger) return;
    finger = null;
    if (mode === 'drawing') finishStroke();
  };
  pad.addEventListener('pointerup', lift); pad.addEventListener('pointercancel', lift);
  pad.addEventListener('contextmenu', event => event.preventDefault());
  // 그리지 않고도 볼 수 있는 단추 (키보드 포함)
  button.addEventListener('click', () => {
    const { heart } = size;
    if (mode === 'ready') { stroke.raw = IDEAL.map(([x, y]) => [heart.x + x * heart.r, heart.y + y * heart.r]); finishStroke(); }
    else { stroke.raw = []; stroke.shape = stroke.local = stroke.from = null; stroke.side = 0; mine = fill = 0; entered = false; resize(); go('ready'); }
  });

  // ── 돌리기 ──
  const IRIS = LOOK.iris.map(c => c.map(v => v * 1.6)), tooSlow = slowness();
  let raf = 0, last = 0, onScreen = false, met = false;
  function frame(now) {
    raf = 0;
    const raw = last ? (now - last) / 1000 : 0.016; last = now;
    step(Math.min(raw, 0.05)); render();
    if (tooSlow(raw) && quality > 0.6) { quality *= 0.8; resize(); render(); }
    loop();
  }
  function loop() { if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(frame); }
  function pause() { cancelAnimationFrame(raf); raf = last = 0; }
  resize();
  section.classList.add('is-drawn');
  const watch = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting; met ||= entry.intersectionRatio > 0.35;
    if (onScreen) loop(); else pause();
  }, { threshold: [0, 0.36] });
  watch.observe(stage);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else loop(); });
  canvas.addEventListener('webglcontextlost', () => { watch.disconnect(); onScreen = false; pause(); section.classList.remove('has-half', 'is-open'); });
  new ResizeObserver(() => { resize(); if (size) render(); }).observe(canvas);
}

// 3D를 쓸 수 없거나 동작 줄이기를 켰으면 글만 보임. 오프닝이 끝나고 가까워졌을 때 불러옴
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('reducedMotion') === '1';
if (section && !calm && 'WebGL2RenderingContext' in window) {
  section.classList.add('has-half');
  const nearby = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    nearby.disconnect();
    import('./opening.js').then(({ quiet }) => quiet).then(start).catch(error => { console.warn('[heart]', error); section.classList.remove('has-half'); });
  }, { rootMargin: '120% 0px' });
  nearby.observe(section);
}
