/*
 * 아바타의 색과 셰이더. 첫 화면(src/avatar.js)과 반쪽 하트(src/heart.js)이 함께 씁니다.
 */

import { EYE, LAPTOP, LIGHT } from './avatar-shape.js';

// ── 자주 바꿀 값 (색은 선형 RGB) ─────────────────────────────
export const LOOK = {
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

export const SWAY_Y = -5.2;

// ── 셰이더 ───────────────────────────────────────────────────
export function shaders() {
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

  return { common, body: [bodyVS, bodyFS] };
}
