/*
 * 히어로의 3D 캐릭터 — 3D 라이브러리 없이 WebGL2로만 그립니다.
 *
 * 얼굴·머리·노트북은 avatar-shape.js가 웹 워커에서 만들고, 손·옷은 avatar-body.bin에서 읽습니다. 여기서는 그 메시를 매 프레임 돌려 그립니다.
 * 장면: 아바타가 노트북을 들고 있고, 스크롤하면 카메라가 노트북 화면 속으로 들어갑니다.
 *       화면 속 내용은 실제 HTML(#introduction)이라 다 들어가면 그대로 자기소개 섹션이 됩니다.
 * 동작: 고개와 눈이 커서/손가락을 따라가고, 깜빡이고, 음악을 듣듯 몸을 흔들고, 링크 위에서는 눈썹을 올리며 웃습니다.
 * WebGL2를 쓸 수 없으면 정지 이미지(avatar-still.webp)를 대신 보여 줍니다.
 */

import { EYE, LAPTOP, LIGHT } from './avatar-shape.js';
import { BPM, beats } from './music.js';
import { opening } from './opening.js';

// ── 자주 바꿀 값 (색은 선형 RGB) ─────────────────────────────
const LOOK = {
  skin: [0.74, 0.445, 0.325],
  hair: [0.013, 0.011, 0.012],
  brow: [0.040, 0.030, 0.027],
  jacket: [0.011, 0.036, 0.050],
  knit: [0.52, 0.475, 0.40],
  silver: [0.40, 0.41, 0.43],
  pad: [0.018, 0.018, 0.020],
  metal: [0.50, 0.51, 0.53],
  iris: [[0.006, 0.004, 0.004], [0.011, 0.007, 0.005], [0.024, 0.013, 0.008]]
};
const MOTION = {
  eyeYaw: 0.46, eyePitch: 0.28,   // 눈동자 최대 각도(라디안)
  headYaw: 0.46, headPitch: 0.22, // 고개 최대 각도
  eyeSpeed: 14, headSpeed: 4.6,   // 클수록 빨리 따라감 (눈이 먼저, 고개가 나중)
  groove: 1,                      // 음악에 맞춘 몸 흔들기 (0이면 멈춤). 음악을 켜면 더 크게 흔듦
  blinkEvery: [2.6, 6],
  idleAfter: 5,                   // 입력이 없을 때 혼자 둘러보기까지의 시간(초)
  maxPixelRatio: 2
};

const SWAY_Y = -5.2;

// ── 셰이더 ───────────────────────────────────────────────────
function shaders() {
  const common = `#version 300 es
precision highp float;
uniform mat4 uCamera;
uniform vec3 uEyePoint;
uniform vec3 uHead;   // yaw, pitch, roll
uniform vec4 uBody;   // yaw, 숨쉬기, 좌우로 흔들리는 기울기, 어깨 들썩임
uniform float uCheer; // 0 평소, 1 반가움
float sat(float x){ return clamp(x,0.,1.); }
mat3 turn(vec3 a){
  float cy=cos(a.x), sy=sin(a.x), cx=cos(a.y), sx=sin(a.y), cz=cos(a.z), sz=sin(a.z);
  return mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy) * mat3(1.,0.,0., 0.,cx,-sx, 0.,sx,cx) * mat3(cz,sz,0., -sz,cz,0., 0.,0.,1.);
}
const vec3 PIVOT = vec3(0.,-.80,-.14);
const float SWAY_Y = ${SWAY_Y.toFixed(2)}; // 이 높이를 축으로 온몸이 좌우로 흔들림
void pose(inout vec3 p, inout vec3 n, float part){
  float up = smoothstep(-3.2,-1.7,p.y);
  if(part>.5&&part<1.5){
    float w = smoothstep(-1.60,-.85,p.y);
    mat3 m = turn(mix(vec3(uBody.x,0.,0.),uHead,w));
    p = PIVOT + m*(p-PIVOT)*mix(1.,.84,w) - vec3(0.,.155,0.)*w; n = m*n; // 몸에 비해 머리를 살짝 작게
    p.y += uBody.y*.022 + uBody.w;
  } else {
    mat3 m = turn(vec3(uBody.x,0.,0.));
    vec3 q = m*p; n = m*n;
    if(part<.5) q += (vec3(p.x*.010, .022, .012)*uBody.y + vec3(0.,uBody.w,0.))*up; // 노트북과 손은 제외
    p = q;
  }
  float c=cos(uBody.z), k=sin(uBody.z); mat2 r=mat2(c,k,-k,c);
  p.xy = r*(p.xy-vec2(0.,SWAY_Y))+vec2(0.,SWAY_Y); n.xy = r*n.xy;
}
vec4 project(vec3 p){ return uCamera*vec4(p,1.); }
`;
  const light = `
const vec3 KEY = vec3(${LIGHT.map(n => n.toFixed(4)).join()});
vec3 tone(vec3 c){ c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
// 부드러운 점토 느낌: 넓은 주광 + 사방에서 오는 스튜디오 채움광
vec3 clay(vec3 alb, vec3 n, vec3 v, float ao, float sh, vec3 wrap, float gloss, float shine){
  float nl=dot(n,KEY);
  vec3 dif=clamp((vec3(nl)+wrap)/(1.+wrap),0.,1.);
  vec3 s=pow(vec3(max(sh,.0001)),vec3(.70,1.,1.12));
  vec3 a=pow(vec3(max(ao,.0001)),vec3(.70,1.,1.10));
  vec3 c=alb*(vec3(1.34,1.26,1.18)*dif*mix(vec3(1.),s,.72) + mix(vec3(.30,.27,.25),vec3(.50,.52,.55),n.y*.5+.5)*a + vec3(.20,.21,.23)*sat(-n.x*.8+n.z*.35)*a)*mix(a,vec3(1.),.45);
  float fr=pow(1.-sat(dot(n,v)),3.2)*mix(.22,1.,step(.12,shine)); // 머리와 옷은 테두리광을 줄임
  c+=vec3(.62,.66,.68)*fr*sat(dot(n,normalize(vec3(-.85,.25,-.35)))+.25)*.30*ao;
  c+=vec3(.70,.66,.60)*fr*sat(dot(n,normalize(vec3(.95,.15,-.30))))*.22*ao;
  vec3 h=normalize(KEY+v); float nh=sat(dot(n,h));
  c+=vec3(1.,.97,.93)*pow(nh,gloss)*shine*sh*ao;
  return c;
}
`;

  const bodyVS = common + `
in vec3 aPos, aNormal; in vec2 aBake;
uniform float uPart, uLift;
out vec3 vP, vN, vM; out vec2 vB;
void main(){
  vec3 p=aPos, n=aNormal;
  p.y += uLift; p.z += uLift*.12;
  vM=aPos; pose(p,n,uPart); vP=p; vN=n; vB=aBake;
  gl_Position=project(p);
}`;

  const bodyFS = common + light + `
in vec3 vP, vN, vM; in vec2 vB; out vec4 o;
uniform float uMat; uniform vec3 uColor;
// 눈: 피부 표면에서 안구까지 광선을 쏴서 홍채를 그리고, 눈꺼풀 곡선으로 잘라 냄
uniform vec4 uGaze;  // 왼쪽 yaw, 오른쪽 yaw, pitch, 동공 크기
uniform float uDive; // 오프닝에서 눈 속으로 들어간 정도
uniform vec3 uLids;  // 위 높이, 아래 높이, 깜빡임
uniform vec3 uI0, uI1, uI2;
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
const vec3 EYE=vec3(${[EYE.x, EYE.y, EYE.z].map(n => n.toFixed(4)).join()});
const float ER=${EYE.r.toFixed(4)}, EW=${EYE.half.toFixed(4)}, ES=${EYE.slant.toFixed(4)};
vec3 eyeColor(vec3 m, vec3 v, float side, float dU, float dL, float u){
  mat3 H=turn(uHead); vec3 vl=v*H, c0=vec3(EYE.x*side,EYE.yz);
  vec3 oc=m-c0; float b=dot(oc,vl), h=max(b*b-dot(oc,oc)+ER*ER,0.);
  vec3 l=normalize(oc+vl*(-b+sqrt(h))), wn=H*l;
  float gy=side<0.?uGaze.x:uGaze.y;
  vec3 g=vec3(sin(gy)*cos(uGaze.z),sin(uGaze.z),cos(gy)*cos(uGaze.z));
  vec3 rt=normalize(cross(vec3(0.,1.,0.),g)), up=cross(g,rt);
  const float IR=.47; // 안구 반지름 대비 홍채 크기
  vec2 q=vec2(dot(l,rt),dot(l,up)); float r=length(q), ir=r/IR, an=atan(q.y,q.x);
  float irisM=1.-smoothstep(IR-.02,IR+.02,r);
  float fib=.55+.45*vnoise(vec2(an*14.,ir*2.))+.35*vnoise(vec2(an*34.,ir*4.));
  vec3 ic=mix(uI2,uI1,smoothstep(.40,.62,ir)); ic=mix(ic,uI0,smoothstep(.68,1.0,ir))*fib*1.9;
  vec2 ld=normalize(vec2(dot(KEY*H,rt),dot(KEY*H,up)));
  ic*=.55+2.2*pow(sat(.5-dot(q/IR,ld)*.62),2.);
  ic=mix(vec3(.003),ic,smoothstep(uGaze.w-.04,uGaze.w+.04,ir));
  vec3 sc=mix(vec3(.70,.675,.655),vec3(.76,.58,.53),smoothstep(.72,1.,abs(u))*.7);
  float nl=sat(dot(wn,KEY)*.55+.45);
  vec3 c=mix(sc,ic,irisM)*(vec3(.92,.89,.86)*nl+vec3(.30));
  c*=(1.-.66*exp(-max(dU,0.)/.026))*(1.-.25*exp(-max(dL,0.)/.012))*(1.-.35*smoothstep(.6,1.,abs(u)));
  vec3 rf=reflect(-v,normalize(mix(wn,normalize(wn-H*g*.45),irisM*.5))); vec2 e=rf.xy/(1.+max(rf.z,-.5));
  c+=vec3(1.9)*(1.-smoothstep(-.02,.02,box(e-vec2(.10,.075),vec2(.060,.055),.045)))*irisM*(1.-smoothstep(.45,.85,uDive));
  if(uDive>0.){ // 가까이 가면 홍채에 빛나는 점과 선이 떠오름
    float in_=smoothstep(uGaze.w-.02,uGaze.w+.10,ir)*(1.-smoothstep(.86,1.,ir)), glow=smoothstep(.25,.75,uDive);
    float ray=pow(vnoise(vec2(an*20.+3.,ir*1.5)),5.)*2.2+pow(vnoise(vec2(an*47.,ir*3.)),7.)*2.;
    vec2 gp=q*46., cell=floor(gp), f=fract(gp)-.5; float k=hash(cell); f+=(vec2(hash(cell+3.1),hash(cell+7.7))-.5)*.5;
    float dot_=step(.72,k)*(1.-smoothstep(.05,.24,length(f)));
    c+=(vec3(.10,.55,.70)*ray+mix(vec3(.45,1.,1.15),vec3(1.2,.55,.35),step(.93,k))*dot_*1.6)*in_*glow*irisM;
    c+=vec3(.20,.85,1.)*exp(-pow((ir-uGaze.w-.03)/.035,2.))*.55*glow*irisM; // 동공 테두리
  }
  return c;
}
void main(){
  vec3 n=normalize(vN), v=normalize(uEyePoint-vP), m=vM;
  float ao=vB.x, sh=smoothstep(.12,.92,vB.y);
  vec3 alb=uColor, c;
  if(uMat<.5){ // 피부: 볼·코·귀의 홍조와 입은 그려 넣음
    float ax=abs(m.x);
    float blush=exp(-dot(vec2(ax-.50,m.y+.33)/vec2(.22,.15),vec2(ax-.50,m.y+.33)/vec2(.22,.15)))*step(0.,m.z);
    alb=mix(alb,vec3(.80,.30,.25),blush*(.34+.16*uCheer));
    alb=mix(alb,vec3(.80,.36,.27),.10*exp(-dot(m-vec3(0.,-.31,.96),m-vec3(0.,-.31,.96))/.024));
    alb=mix(alb,vec3(.78,.28,.20),.40*smoothstep(.80,.92,ax)*step(-.4,m.y));
    if(m.z>.3){
      // 콧구멍은 코 밑면에만 옅은 그늘로
      vec2 no=vec2(ax-.036,m.y+.302)/vec2(.019,.011);
      alb=mix(alb,vec3(.25,.085,.06),.38*exp(-dot(no,no))*smoothstep(.05,.55,-n.y));
      // 입: 무심하게 다문 표정. 색은 가운데가 진하고 가장자리로 번지며 사라짐
      float w=.268+.016*uCheer, t=m.x/w, a=abs(t), tt=t*t, dy=m.y-(-.571+(.019+.034*uCheer)*tt-.005*exp(-tt*26.));
      float upH=.066*pow(max(1.-a/.98,0.),.70)*(1.-.14*exp(-tt*60.)), loH=.094*sqrt(max(1.-tt/.74,0.));
      float up=step(0.,dy)*(1.-smoothstep(upH*.45,upH*1.12+.004,dy))*(1.-smoothstep(.55,.98,a));
      float lo=step(dy,0.)*(1.-smoothstep(loH*.45,loH*1.10+.004,-dy))*(1.-smoothstep(.48,.90,a));
      alb=mix(alb,vec3(.36,.100,.092),up*.80);
      alb=mix(alb,vec3(.52,.150,.140),lo*.86);
      float th=.0085*(1.-.50*tt), line=(1.-smoothstep(th*.2,th*2.1,abs(dy)))*(1.-smoothstep(.80,1.06,a));
      alb=mix(alb,vec3(.13,.036,.030),line*.80);
      ao*=1.-.20*exp(-(pow((ax-w-.002)/.026,2.)+pow(dy/.024,2.))); // 입꼬리의 옅은 그늘
    }
    // 눈꺼풀 곡선: 바깥쪽이 +u
    float sd=m.x<0.?-1.:1., lash=0., open=0.; vec2 e=vec2(ax-EYE.x,m.y-EYE.y);
    e=vec2(e.x*cos(ES)+e.y*sin(ES),e.y*cos(ES)-e.x*sin(ES));
    e.y+=.020*smoothstep(.35,1.05,-e.x/EW); float u=e.x/EW, k=max(1.-u*u,0.), dU=0., dL=0.;
    if(m.z>.4&&abs(u)<1.35&&abs(e.y)<.2){
      float shut=-.026*k;
      float top=mix(uLids.x*pow(k,.62)*(1.-.10*u),shut,uLids.z), bot=mix(-uLids.y*pow(k,.70)*(1.+.12*u),shut-.001,uLids.z);
      dU=top-e.y; dL=e.y-bot;
      float px=max(fwidth(e.y),1e-4), inside=1.-smoothstep(1.-px/EW,1.,abs(u));
      open=smoothstep(-px*.6,px*.6,min(dU,dL))*inside*(1.-smoothstep(.93,1.,uLids.z));
      // 속눈썹 라인은 눈꼬리로 갈수록 두껍게, 속쌍꺼풀은 아주 옅게
      float fade=1.-smoothstep(1.0,1.12,abs(u)), th=.016+.008*u;
      lash=fade*smoothstep(-px,px,-dU+.002)*(1.-smoothstep(th*.55,th*1.25,-dU));
      float fold=exp(-pow((-dU-.034-.006*u)/.0065,2.))*(1.-smoothstep(.8,1.15,abs(u)))*(1.-uLids.z);
      ao*=1.-.05*fold; n=normalize(n+vec3(0.,-.08*fold,0.));
      alb=mix(alb,vec3(.66,.31,.25),.20*exp(-max(min(-dU,.3),0.)/.045)*step(0.,-dU)*fade+.30*exp(-max(-dL,0.)/.010)*step(0.,-dL)*fade);
      n=normalize(n+vec3(0.,.30,0.)*exp(-pow((-dL-.012)/.012,2.))*fade*(1.-uLids.z)); // 아래 눈꺼풀 턱
    }
    c=clay(alb,n,v,ao,sh,vec3(.52,.28,.20),26.,.16);
    c+=vec3(1.,.95,.9)*pow(sat(dot(n,normalize(KEY+v))),90.)*.14*sh;
    if(open>0.) c=mix(c,eyeColor(m,v,sd,dU,dL,u),open);
    c=mix(c,vec3(.014,.010,.010),lash*.94);
  } else if(uMat<1.5){ // 머리카락: 가운데 가르마에서 퍼지는 결 + 띠 모양 윤기
    vec3 q=vec3(abs(m.x)+.05,m.y-.98,m.z-.10);
    float a=atan(q.x,q.z), el=length(q);
    float aw=a+.05*sin(el*4.+a*9.);
    float st=vnoise(vec2(aw*34.,.5))*.45+vnoise(vec2(aw*88.,.5))*.35+vnoise(vec2(aw*170.,el*1.5))*.20;
    vec3 side=normalize(vec3(cos(a)*sign(m.x),0.,-sin(a)));
    n=normalize(n+side*(st-.5)*.30);
    alb*=.80+.45*st;
    c=clay(alb,n,v,ao,mix(1.,sh,.75),vec3(.25),30.,.10);
    vec3 tan1=normalize(cross(n,side)); float th=dot(tan1,normalize(KEY+v)+vec3(0.,.04*(st-.5),0.));
    c+=vec3(.62,.60,.62)*pow(sqrt(max(1.-th*th,0.)),30.)*(.25+.95*st)*.10*ao*mix(.4,1.,sh)*sat(n.y+.35);
  } else if(uMat<2.5){ // 헤드폰 쿠션
    float w=vnoise(m.xy*vec2(90.,60.))*.5+vnoise(m.xy*vec2(38.,120.)+m.z*40.)*.5;
    float folds=sin(m.x*7.+sin(m.y*5.)*1.6)*sin(m.y*6.+m.x*2.);
    n=normalize(n+vec3(folds*.045+(w-.5)*.10,(w-.5)*.10,0.));
    c=clay(alb*(.85+.3*w),n,v,ao,sh,vec3(.30),8.,.015);
    c+=alb*pow(1.-sat(dot(n,v)),2.)*1.4*ao;
  } else if(uMat>6.5){ // 골지 니트: 목·소매·몸판마다 결 방향이 다름
    float cuff=step(.8,m.z), a=cuff>.5?atan(m.y+3.037,abs(m.x)-1.717)*5.:(m.y>-1.75?atan(m.x,m.z+.17)*9.:m.x*17.);
    float rib=cos(a*3.), px=fwidth(a)*3.; float keep=1.-smoothstep(1.2,2.6,px);
    vec3 side=normalize(cross(n,cuff>.5?vec3(0.,0.,1.):vec3(0.,1.,0.)));
    n=normalize(n+side*sin(a*3.)*.42*keep);
    float yarn=vnoise(vec2(a*6.,(cuff>.5?m.z:m.y)*60.));
    c=clay(alb*(.80+.20*yarn)*(1.-.30*keep*(.5-.5*rib)),n,v,ao,sh,vec3(.38,.32,.28),8.,.012);
  } else if(uMat>5.5){ // 가죽 블루종: 잔주름과 넓은 윤기
    float f1=vnoise(m.xy*vec2(5.,9.)+m.z*5.), f2=vnoise(m.yz*vec2(16.,9.)+m.x*6.), f3=vnoise(m.xy*vec2(7.,22.)+m.z*11.);
    n=normalize(n+vec3((f1-.5)*.20+(f2-.5)*.10,(f3-.5)*.16+(f1-.5)*.08,0.));
    c=clay(alb,n,v,ao,sh,vec3(.22),18.,.07);
    float hl=pow(sat(dot(n,normalize(KEY+v))),7.);
    c+=vec3(.55,.66,.70)*hl*.030*mix(.35,1.,sh)*ao+vec3(.09,.14,.16)*pow(1.-sat(dot(n,v)),3.)*ao;
    // 앞여밈을 따라 내려오는 은색 지퍼
    float z0=abs(m.x)-(.20+max(0.,-1.45-m.y)*.10), front=step(.12,m.z)*step(m.y,-1.5);
    float tape=front*(1.-smoothstep(.050,.058,z0)), teeth=smoothstep(.18,.30,abs(fract(m.y*13.)-.5));
    c=mix(c,vec3(.010,.014,.017)*(.6+.8*ao),tape);
    c=mix(c,vec3(.42,.44,.46)*(.35+.75*sat(dot(n,KEY)+.35))*ao,tape*teeth*(1.-smoothstep(.026,.032,z0))*smoothstep(-.01,.002,z0));
  } else if(uMat>3.5){ // 노트북
    vec3 h=m-vec3(${LAPTOP.hinge.map(n => n.toFixed(4)).join()});
    float lid=step(4.5,uMat), T=${LAPTOP.tilt.toFixed(4)};
    vec2 q; float face; // 뚜껑 앞면 / 받침 윗면의 평면 좌표
    if(lid>.5){ q=vec2(h.x,h.y*cos(T)-h.z*sin(T)); face=smoothstep(.012,.022,h.y*sin(T)+h.z*cos(T)); }
    else { q=vec2(h.x,h.z); face=smoothstep(-.010,-.003,h.y); }
    c=clay(alb,n,v,ao,sh,vec3(.35),40.,.35);
    vec2 px=fwidth(q)*.75;
    if(lid>.5){
      vec2 e=vec2(${(LAPTOP.w / 2 - 0.02).toFixed(4)},${(LAPTOP.h / 2 - 0.02).toFixed(4)})-abs(q-vec2(0.,${(LAPTOP.h / 2).toFixed(4)}));
      c=mix(c,vec3(.006),face*smoothstep(0.,px.x,min(e.x,e.y)));
    } else {
      vec2 k=(q-vec2(0.,.42))/vec2(.90,.32);           // 자판
      vec2 kq=vec2((k.x*.5+.5)*14.+floor((k.y*.5+.5)*5.)*.35,(k.y*.5+.5)*5.), f=abs(fract(kq)-.5);
      float inK=step(max(abs(k.x),abs(k.y)),1.), key=(1.-smoothstep(.38,.38+px.x*8.,f.x))*(1.-smoothstep(.36,.36+px.y*8.,f.y));
      c=mix(c,vec3(.012),face*inK*mix(.35,1.,key));
      vec2 tp=abs(q-vec2(0.,1.05))-vec2(.40,.22);       // 터치패드
      c*=1.-face*.16*(1.-smoothstep(0.,px.x,max(tp.x,tp.y)));
    }
  } else { // 은색 금속: 위는 밝고 아래는 어두운 스튜디오가 비침
    vec3 r=reflect(-v,n); float sky=smoothstep(-.25,.75,r.y)*.75+smoothstep(.55,.95,r.x)*.45+.12;
    c=clay(alb*.45,n,v,ao,sh,vec3(.3),40.,.5)+alb*sky*.80*ao;
  }
  o=vec4(tone(c),1.);
}`;

  return { body: [bodyVS, bodyFS] };
}

// ── 실행 ─────────────────────────────────────────────────────
// 형태 계산은 워커에서. 워커를 못 쓰는 환경이면 이 스레드에서 계산
function buildShapes() {
  return new Promise((resolve, reject) => {
    const here = () => import('./avatar-shape.js').then(shape => resolve(shape.build())).catch(reject);
    try {
      const worker = new Worker(new URL('./avatar-shape.js', import.meta.url), { type: 'module' });
      worker.onmessage = event => { resolve(event.data); worker.terminate(); };
      worker.onerror = event => { event.preventDefault(); worker.terminate(); here(); };
      worker.postMessage('build');
    } catch { here(); }
  });
}

// 재킷·소매·손은 미리 만들어 둔 파일에서 읽음 (MakeHuman CC0 인체 모델에 천 시뮬레이션으로 옷을 입힌 것)
// gzip 안에 [머리말 길이][머리말 JSON][성분별 차이값]. 차이를 더해 원래 값으로 되돌림
async function loadBody() {
  const file = await fetch(new URL('../assets/media/avatar-body.bin', import.meta.url));
  if (!file.ok) throw new Error(`avatar-body.bin ${file.status}`);
  const data = new Uint8Array(await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const length = new DataView(data.buffer).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + length)));
  let at = 4 + length;
  const bytes = (n, k, Type) => {
    const out = new Type(n * k);
    for (let c = 0; c < k; c++) for (let i = 0, sum = 0; i < n; i++) out[i * k + c] = sum = (sum + data[at++]) & 255;
    return out;
  };
  const words = (n, k, Type) => {
    const out = new Type(n * k), high = at + n * k;
    for (let c = 0; c < k; c++) for (let i = 0, sum = 0; i < n; i++) {
      const z = data[at + c * n + i] | data[high + c * n + i] << 8;
      sum += (z >>> 1) ^ -(z & 1);
      out[i * k + c] = sum;
    }
    at = high + n * k;
    return out;
  };
  const shapes = {};
  for (const [name, part] of Object.entries(info.parts)) {
    const position = words(part.n, 3, Int16Array), normal = bytes(part.n, 3, Int8Array), bake = bytes(part.n, 2, Uint8Array);
    const verts = new Float32Array(part.n * 8);
    for (let i = 0; i < part.n; i++) for (let c = 0; c < 8; c++) {
      verts[i * 8 + c] = c < 3 ? position[i * 3 + c] / 32767 * info.scale : c < 6 ? normal[i * 3 + c - 3] / 127 : bake[i * 2 + c - 6] / 255;
    }
    shapes[name] = { verts, index: new Uint32Array(words(part.i, 1, Uint16Array)) };
  }
  return shapes;
}
async function loadShapes() {
  const [head, body] = await Promise.all([buildShapes(), loadBody()]);
  return { ...head, ...body };
}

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
    for (const [name, [vs, fs]] of Object.entries(shaders())) programs[name] = link(gl, vs, fs);
    shapes = await loadShapes();
  } catch (error) {
    console.warn('[avatar] 3D 캐릭터를 준비하지 못해 생략합니다.', error);
    hero.classList.remove('has-avatar', 'is-zoom');
    hero.classList.add('has-still');
    return;
  }

  const layout = [['aPos', 3, 0], ['aNormal', 3, 12], ['aBake', 2, 24]];
  const solid = name => bind(gl, programs.body, shapes[name], 32, layout);
  const parts = [
    { ...solid('jacket'), part: 0, mat: 6, color: LOOK.jacket },
    { ...solid('knit'), part: 0, mat: 7, color: LOOK.knit },
    { ...solid('collar'), part: 0, mat: 7, color: LOOK.knit },
    { ...solid('cuffs'), part: 0, mat: 7, color: LOOK.knit },
    { ...solid('phones'), part: 1, mat: 3, color: LOOK.silver },
    { ...solid('pads'), part: 1, mat: 2, color: LOOK.pad },
    { ...solid('hands'), part: 2, mat: 0, color: LOOK.skin },
    { ...solid('base'), part: 2, mat: 4, color: LOOK.metal },
    { ...solid('lid'), part: 2, mat: 5, color: LOOK.metal },
    { ...solid('head'), part: 1, mat: 0, color: LOOK.skin },
    { ...solid('hair'), part: 1, mat: 1, color: LOOK.hair },
    { ...solid('brows'), part: 1, mat: 1, color: LOOK.brow, brow: true }
  ];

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

  let quality = 1, slow = 0, frames = 0, lastTime = 0, clock = 0, raf = 0, onScreen = true, lost = false;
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
    const ratio = Math.min(window.devicePixelRatio || 1, MOTION.maxPixelRatio) * quality;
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
    if (zoom >= 1 && !guest && !opening.dive) return; // 패널이 화면을 다 덮음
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

  function frame(now) {
    raf = 0;
    const raw = lastTime ? (now - lastTime) / 1000 : 0.016;
    lastTime = now;
    step(Math.min(raw, 0.05));
    render();
    // 느린 기기에서는 해상도를 낮춤
    if (++frames > 20 && raw < 0.25) {
      slow = slow * 0.94 + raw * 0.06;
      if (slow > 0.036 && quality > 0.65) { quality *= 0.8; slow = 0.016; frames = 0; resize(); render(); }
    }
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
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; if (onScreen) loop(); else pause(); }).observe(el);
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : loop()));
  el.addEventListener('webglcontextlost', () => { lost = true; pause(); opening.stop(); el.classList.remove('is-ready'); document.body.classList.remove('has-guest'); });
  if (stage) {
    document.body.classList.add('has-guest');
    new IntersectionObserver(([entry]) => visit(entry.isIntersecting), { rootMargin: '15% 0px 15% 0px' }).observe(contact);
  }
  loop();
  opening.begin();
}

// ── WebGL 도우미 ─────────────────────────────────────────────
function link(gl, vs, fs) {
  const id = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(id, shader);
  }
  gl.linkProgram(id);
  if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(id, i);
    u[name] = gl.getUniformLocation(id, name);
  }
  return { id, u };
}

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
