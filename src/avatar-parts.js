// 형태는 미리 만들어 둔 파일에서 읽음 (접속할 때 계산하면 PC에서도 4초쯤 걸림)
// avatar-head.bin: 얼굴·머리·헤드폰·노트북. avatar-shape.js를 고친 뒤 scripts/build-avatar.mjs로 다시 만듦
// avatar-body.bin: 재킷·소매·손 (MakeHuman CC0 인체 모델에 천 시뮬레이션으로 옷을 입힌 것)
// gzip 안에 [머리말 길이][머리말 JSON][성분별 차이값]. 차이를 더해 원래 값으로 되돌림
export async function loadParts(name) {
  const file = await fetch(new URL(`../assets/media/${name}.bin`, import.meta.url));
  if (!file.ok) throw new Error(`${name}.bin ${file.status}`);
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
  const [unit, normalUnit] = info.units || [32767, 127], shapes = {};
  for (const [name, part] of Object.entries(info.parts)) {
    const position = words(part.n, 3, Int16Array), normal = info.units ? words(part.n, 3, Int16Array) : bytes(part.n, 3, Int8Array), bake = bytes(part.n, 2, Uint8Array);
    const verts = new Float32Array(part.n * 8);
    for (let i = 0; i < part.n; i++) for (let c = 0; c < 8; c++) {
      verts[i * 8 + c] = c < 3 ? position[i * 3 + c] / unit * info.scale : c < 6 ? normal[i * 3 + c - 3] / normalUnit : bake[i * 2 + c - 6] / 255;
    }
    shapes[name] = { verts, index: new Uint32Array(words(part.i, 1, Uint16Array)) };
  }
  return shapes;
}

// 푸는 동안 화면이 멈추지 않게 avatar.js가 이 파일을 웹 워커로 실행함
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data: names }) => {
    try {
      const shapes = Object.assign({}, ...await Promise.all(names.map(loadParts)));
      self.postMessage({ shapes }, Object.values(shapes).flatMap(part => [part.verts.buffer, part.index.buffer]));
    } catch (error) { self.postMessage({ error: String(error) }); }
  };
}
