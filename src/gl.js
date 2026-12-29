// 셰이더를 브라우저가 뒤에서 준비하는 동안 화면이 멈추지 않게 하는 WebGL2 도우미
export function startProgram(gl, vertex, fragment) {
  const id = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code); gl.compileShader(shader); gl.attachShader(id, shader);
  }
  gl.linkProgram(id);
  return id;
}

/** 준비가 끝나면 { id, u: 유니폼 위치 }. 결과를 바로 물으면 끝날 때까지 화면이 멈추므로 다 됐는지 먼저 확인함 */
export async function finishProgram(gl, id) {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  while (parallel && !gl.isContextLost() && !gl.getProgramParameter(id, parallel.COMPLETION_STATUS_KHR)) await new Promise(go => setTimeout(go, 16));
  if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
    const logs = (gl.getAttachedShaders(id) || []).map(shader => gl.getShaderInfoLog(shader));
    throw new Error([gl.getProgramInfoLog(id), ...logs].filter(Boolean).join('\n') || '셰이더를 준비하지 못함');
  }
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(id, i);
    u[name] = gl.getUniformLocation(id, name);
  }
  return { id, u };
}

/** 화면을 한 번 그릴 틈을 줌. 무거운 준비를 나눠서 할 때 사이사이에 부름 */
export const breathe = () => new Promise(go => requestAnimationFrame(() => setTimeout(go)));

/**
 * 화질을 낮춰야 할 만큼 느린지 알려 줌. 매 프레임 걸린 시간(초)을 넣으면 낮출 때만 true.
 * 절전 모드의 브라우저는 1초에 30장으로 제한하는데, 이건 느린 게 아니라서 그보다 뚜렷이 느린 상태가 이어질 때만 낮춤
 */
export function slowness(limit = 0.042, patience = 40) {
  let average = 0.016, over = 0;
  return seconds => {
    if (seconds > 0.25) return false; // 탭 전환처럼 잠깐 멈춘 것은 뺌
    average = average * 0.94 + seconds * 0.06;
    over = average > limit ? over + 1 : 0;
    if (over < patience) return false;
    average = 0.016; over = 0;
    return true;
  };
}
