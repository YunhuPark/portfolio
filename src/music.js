/*
 * 아바타가 듣는 음악. 음원 파일 없이 Web Audio로 그 자리에서 연주하는 로파이 비트입니다.
 * 기본은 꺼짐이고, 버튼을 눌러야만 소리가 납니다. avatar.js가 beats()로 박자를 맞춥니다.
 */
export const BPM = 84;
const BEAT = 60 / BPM, SWING = 0.16, BARS = 4;
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
// Dm9 – G13 – Cmaj9 – Am9
const CHORDS = [[53, 57, 60, 64], [53, 57, 59, 64], [52, 55, 59, 62], [55, 60, 64, 71]];
const ROOTS = [38, 43, 36, 45];
const MELODY = [[1.5, 76], [2.5, 74], [5, 71], [6.5, 74], [9.5, 72], [10.5, 67], [13, 72], [14.5, 69]];

// 재생용과 테스트용(OfflineAudioContext)이 같은 연주를 쓰도록 분리
export function band(ctx, output) {
  const master = ctx.createGain(), warm = ctx.createBiquadFilter(), glue = ctx.createDynamicsCompressor();
  warm.type = 'lowpass'; warm.frequency.value = 5200;
  glue.threshold.value = -18; glue.ratio.value = 3;
  master.connect(warm).connect(glue).connect(output);

  const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const envelope = (at, peak, attack, decay) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(master);
    return g;
  };
  const tone = (type, freq, at, peak, attack, decay) => {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    o.connect(envelope(at, peak, attack, decay));
    o.start(at); o.stop(at + attack + decay + 0.05);
    return o;
  };
  const noise = (type, freq, at, peak, decay) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = hiss; f.type = type; f.frequency.value = freq;
    s.connect(f).connect(envelope(at, peak, 0.002, decay));
    s.start(at, Math.random()); s.stop(at + decay + 0.05);
  };
  const kick = at => { const o = tone('sine', 110, at, 0.55, 0.003, 0.26); o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(44, at + 0.09); };
  const snare = at => { noise('bandpass', 1700, at, 0.24, 0.16); tone('triangle', 185, at, 0.12, 0.002, 0.09); };
  const keys = (midi, at, length, level) => {
    const o = tone('sine', hz(midi), at, level, 0.012, length);
    o.detune.setValueAtTime(-5, at); o.detune.linearRampToValueAtTime(6, at + length); // 살짝 늘어진 테이프 느낌
    tone('sine', hz(midi) * 2, at, level * 0.22, 0.004, length * 0.35);
  };

  // step: 8분음표 하나. 한 바퀴는 4마디(32스텝)
  return (step, at) => {
    const s = step % (BARS * 8), bar = Math.floor(s / 8), e = s % 8;
    const t = at + (e % 2 ? SWING * BEAT * 0.5 : 0);
    if (e === 0 || e === 5 || (e === 3 && bar % 2)) kick(t);
    if (e === 2 || e === 6) snare(t);
    noise('highpass', 7600, t, e % 2 ? 0.035 : 0.055, 0.045);
    if (e === 0) CHORDS[bar].forEach((n, i) => keys(n, t + i * 0.014, BEAT * 3.4, 0.085));
    if (e === 5) CHORDS[bar].slice(1).forEach(n => keys(n, t, BEAT * 1.1, 0.045));
    if (e === 0 || e === 3 || e === 6) tone('triangle', hz(ROOTS[bar] + (e === 6 ? 7 : 0)), t, 0.20, 0.01, BEAT * 0.9);
    for (const [beat, n] of MELODY) if (Math.round(beat * 2) === s) keys(n, t, BEAT * 1.6, 0.055);
    if (Math.random() < 0.4) noise('highpass', 4200, t + Math.random() * 0.2, 0.012, 0.012); // 먼지 튀는 소리
  };
}

let ctx = null, fader = null, play = null, timer = 0, startAt = 0, next = 0, playing = false;

function schedule() {
  while (startAt + next * BEAT / 2 < ctx.currentTime + 0.25) { play(next, startAt + next * BEAT / 2); next++; }
}
async function setPlaying(on) {
  if (on && !ctx) {
    ctx = new AudioContext(); fader = ctx.createGain(); fader.gain.value = 0;
    fader.connect(ctx.destination); play = band(ctx, fader);
  }
  if (!ctx) return;
  clearInterval(timer);
  if (on) {
    await ctx.resume();
    startAt = ctx.currentTime + 0.08; next = 0;
    schedule(); timer = setInterval(schedule, 80);
  }
  playing = on;
  fader.gain.cancelScheduledValues(ctx.currentTime);
  fader.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, on ? 0.25 : 0.08);
  button.setAttribute('aria-pressed', String(on));
  label.textContent = on ? '음악 끄기' : '음악 켜기';
  if (!on) setTimeout(() => { if (!playing) ctx.suspend(); }, 500);
}
// 재생 중이면 지금 몇 번째 박자인지, 아니면 null
export const beats = () => (playing ? (ctx.currentTime - startAt - (ctx.outputLatency || 0)) / BEAT : null);

const button = document.createElement('button'), label = document.createElement('span');
if (window.AudioContext) {
  button.type = 'button';
  button.className = 'music-toggle';
  button.setAttribute('aria-pressed', 'false');
  button.innerHTML = '<i aria-hidden="true"><b></b><b></b><b></b></i>';
  label.textContent = '음악 켜기';
  button.append(label);
  button.style.setProperty('--beat', BEAT + 's');
  button.addEventListener('click', () => setPlaying(!playing).catch(() => {}));
  document.body.append(button);
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPlaying(false); });
}
