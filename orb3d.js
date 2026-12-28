/* Jarvis 3D orb — original design, plain WebGL, no libraries.
 *
 * Two shells of spiral strands wind around a glowing core. Light packets run
 * along the strands. Sound sends ripples out from the side facing you.
 * The shell bulges with the live sound spectrum, and its particles can leave
 * the orb to spell short answers, then fly back.
 * The orbit carries real data: one bead per open task, one arc per timer.
 *
 * Usage:
 *   const orb = JarvisOrb3D.create(hostElement, { reduced });   // null if no WebGL
 *   orb.set({ state, level, tasks, timers, bands, color, paused }); // call any time
 *   orb.say('2:45', 4)                                         // spell text for 4 seconds
 *   orb.tilt(on)                                                // phone tilt, needs a tap on iPhone
 * States: idle | listening | thinking | speaking | error
 */
(() => {
'use strict';
const TAU = Math.PI * 2, STRANDS = 16, PER = 220, INNER = 9, WAVES = 5;
/* spin, twist, flow (packet speed), radius, glow, wobble */
const LOOK = {
  idle:      { spin: 0.14, twist: 0.34, flow: 0.55, r: 0.78, glow: 0.75, wob: 0.015 },
  listening: { spin: 0.08, twist: 1.05, flow: 0.9,  r: 0.66, glow: 0.95, wob: 0.01 },
  thinking:  { spin: 1.15, twist: 0.62, flow: 3.4,  r: 0.74, glow: 0.95, wob: 0.04 },
  speaking:  { spin: 0.24, twist: 0.46, flow: 1.5,  r: 0.80, glow: 1.1,  wob: 0.02 },
  error:     { spin: 0.03, twist: 0.10, flow: 0.15, r: 0.72, glow: 0.7,  wob: 0.0 },
};
const STRAND_VS = `
attribute vec3 a; /* position along strand 0..1, strand angle, random */
attribute vec3 g; /* where this particle sits when spelling text */
uniform mat3 uFace; uniform float uMorph, uForm; uniform float uBand[8];
uniform mat3 uRot; uniform float uT, uFlow, uTwist, uR, uLevel, uWob, uScale, uPt, uDim; uniform float uW[${WAVES}];
varying float vB; varying float vHot;
void main() {
  float th = a.x * 3.14159265, s = sin(th);
  float ph = a.y + uTwist * (a.x - 0.5) * 6.2831853;
  vec3 p = uRot * vec3(s * cos(ph), -cos(th), s * sin(ph));
  float away = acos(clamp(p.z, -1.0, 1.0)) / 3.14159265, w = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    float age = uW[i];
    if (age >= 0.0) { float d = (away - age * 0.95) * 8.0; w += exp(-d * d) * exp(-age * 1.5); }
  }
  float r = uR * (1.0 + w * 0.17 + uWob * sin(a.x * 9.0 + a.y * 2.0 + uT * 1.7) + uLevel * 0.05 * sin(a.x * 44.0 - uT * 11.0 + a.y * 3.0));
  float f = abs(a.x - 0.5) * 13.9; int i0 = int(f); /* bass at the equator, treble at the poles */
  float band = mix(uBand[i0], uBand[i0 + 1 > 7 ? 7 : i0 + 1], fract(f));
  r *= 1.0 + band * 0.24 * (0.55 + 0.45 * sin(a.y * 4.0 + uT * 2.0));
  vec3 q = p * r;
  float born = smoothstep(a.z * 0.55, a.z * 0.55 + 0.45, uForm);
  q = mix(p * (1.25 + 0.4 * a.z) + vec3(sin(a.y * 7.0), cos(a.x * 31.0), 0.0) * 0.18, q, born);
  float m = smoothstep(a.z * 0.45, a.z * 0.45 + 0.55, uMorph), go = sin(m * 3.14159);
  q = mix(q, uFace * g, m) + go * 0.30 * vec3(sin(a.y * 9.0 + a.x * 20.0), cos(a.y * 5.0 - a.x * 17.0), sin(a.x * 40.0));
  float k = 3.4 / (3.4 - q.z);
  gl_Position = vec4(q.xy * k * uScale, 0.0, 1.0);
  float packet = pow(0.5 + 0.5 * sin(a.x * 12.566 - uFlow * 2.2 + a.y * 5.0), 14.0);
  float front = smoothstep(-1.0, 1.0, p.z);
  vB = uDim * (0.10 + 0.90 * front * front) * (0.20 + packet + w * 1.3 + uLevel * 0.25) * smoothstep(0.0, 0.10, s) * (0.15 + 0.85 * born) * (1.0 + band * 0.7);
  vB = mix(vB, 0.55 + 0.35 * sin(a.z * 40.0 + uT * 3.0), m);
  vHot = clamp(packet * 0.75 + w * 0.8, 0.0, 1.0);
  gl_PointSize = uPt * k * mix((0.55 + packet * 1.5 + w * 1.4) * (0.55 + 0.9 * a.z), 0.62, m);
}`;
const STRAND_FS = `
precision mediump float; uniform vec3 uC, uHot; uniform float uLine; varying float vB; varying float vHot;
void main() {
  float m = uLine;
  if (uLine <= 0.0) { float d = length(gl_PointCoord - 0.5) * 2.0; m = smoothstep(1.0, 0.0, d); m *= m; }
  vec3 c = mix(uC, uHot, vHot) * vB * m;
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
}`;
const CORE_VS = 'attribute vec2 a; varying vec2 p; void main() { p = a; gl_Position = vec4(a, 0.0, 1.0); }';
const CORE_FS = `
precision mediump float; varying vec2 p; uniform vec3 uC, uHot; uniform float uT, uLevel, uGlow, uScale;
void main() {
  float d = length(p) / uScale, a = atan(p.y, p.x);
  float edge = 0.17 + uLevel * 0.06 + 0.012 * sin(a * 5.0 + uT * 1.6) + 0.010 * sin(a * 8.0 - uT * 2.3) * (1.0 + uLevel * 3.0);
  float body = smoothstep(edge, edge * 0.30, d);
  float halo = exp(-d * 4.6) * 0.75 + exp(-d * 1.9) * 0.20;
  float fade = smoothstep(1.0, 0.45, length(p));
  vec3 c = (uC * halo * (0.8 + uLevel * 0.8) + mix(uC, uHot, body) * body) * uGlow * fade;
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
}`;
const FLAT_VS = `
attribute vec4 a; attribute float b; uniform float uScale, uPt; varying float vB;
void main() { float k = 3.4 / (3.4 - a.z); gl_Position = vec4(a.xy * k * uScale, 0.0, 1.0); gl_PointSize = uPt * k * b; vB = a.w; }`;
const FLAT_FS = `
precision mediump float; uniform vec3 uC; uniform float uLine; varying float vB;
void main() { float m = 1.0; if (uLine <= 0.0) { float d = length(gl_PointCoord - 0.5) * 2.0; m = smoothstep(1.0, 0.55, d) + 0.5 * smoothstep(1.0, 0.0, d); }
  vec3 c = uC * vB * m; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }`;

const mul = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]); return o; };
const rotX = (t) => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const cols = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]; // GL wants columns
const apply = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

function create(host, opts = {}) {
  const cv = document.createElement('canvas');
  cv.className = 'orb3d'; cv.setAttribute('aria-hidden', 'true');
  const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const BLEED = 1.7; // canvas is larger than the button so the glow never hits an edge
  const D = { state: 'idle', level: 0, tasks: 0, timers: [], color: [110, 200, 255], bands: null, paused: false };
  const bands = new Float32Array(8); let morph = 0, form = opts.reduced ? 1 : 0, spell = 0, wasState = 'idle';
  const now = { ...LOOK.idle, c: [0.43, 0.78, 1], hot: [0.92, 0.98, 1] };
  let P = null, t = 0, flow = 0, yaw = 0.5, pitch = 0.32, vy = 0, vx = 0, level = 0, last = 0, lastWave = 0, prevRaw = 0, dirty = 20, dead = false;
  let tiltX = 0, tiltY = 0, tiltOn = false;
  const waves = new Float32Array(WAVES).fill(-1);

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link');
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
    return { p, u, a: gl.getAttribLocation(p, 'a'), g: gl.getAttribLocation(p, 'g'), b: gl.getAttribLocation(p, 'b') };
  };
  const buffer = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const strands = (n) => {
    const d = new Float32Array(n * PER * 3); let i = 0;
    for (let s = 0; s < n; s++) for (let k = 0; k < PER; k++) { d[i++] = k / (PER - 1); d[i++] = s / n * TAU; d[i++] = Math.random(); }
    return buffer(d);
  };
  const build = () => {
    P = { strand: program(STRAND_VS, STRAND_FS), core: program(CORE_VS, CORE_FS), flat: program(FLAT_VS, FLAT_FS),
      outer: strands(STRANDS), inner: strands(INNER), quad: buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), dyn: gl.createBuffer(), text: buffer(new Float32Array(STRANDS * PER * 3)) };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
  };
  try { build(); } catch { return null; }
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; });
  cv.addEventListener('webglcontextrestored', () => { try { build(); dead = false; dirty = 20; } catch { /* stays dark; app still works */ } });

  const fit = () => {
    const px = Math.max(2, Math.min(960, Math.round(host.clientWidth * BLEED * Math.min(window.devicePixelRatio || 1, 2))));
    if (cv.width !== px) { cv.width = cv.height = px; dirty = 20; }
  };
  host.append(cv); fit();
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(host);
  addEventListener('resize', fit);

  /* drag to turn; a drag never counts as a tap */
  let drag = null, dragged = false;
  host.style.touchAction = 'none';
  host.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }; dragged = false; vx = vy = 0; });
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 8) dragged = true;
    if (dragged) { vy = (e.clientX - drag.x) * 0.011; vx = (e.clientY - drag.y) * 0.011; yaw += vy; pitch = Math.max(-1.3, Math.min(1.3, pitch + vx)); dirty = 20; }
    drag.x = e.clientX; drag.y = e.clientY;
  });
  const drop = () => { drag = null; }; addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  host.addEventListener('click', (e) => { if (dragged && e.detail) { dragged = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  const onTilt = (e) => { if (e.gamma == null) return; tiltY = Math.max(-35, Math.min(35, e.gamma)) / 35 * 0.55; tiltX = Math.max(-35, Math.min(35, e.beta - 45)) / 35 * 0.4; };
  const tilt = async (on) => {
    if (!on) { removeEventListener('deviceorientation', onTilt); tiltOn = false; tiltX = tiltY = 0; return true; }
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    try { if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } catch { return false; }
    if (!tiltOn) addEventListener('deviceorientation', onTilt); tiltOn = true; return true;
  };

  /* turn text into particle targets by sampling a hidden 2D canvas */
  const say = (text, seconds = 4) => {
    if (opts.reduced || dead) return;
    const W = 512, H = 200, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff';
    let size = 190; const font = () => { x.font = `600 ${size}px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`; };
    font(); while (size > 40 && x.measureText(text).width > W - 24) { size -= 6; font(); }
    x.fillText(text, W / 2, H / 2 + size * 0.04);
    const px = x.getImageData(0, 0, W, H).data, on = [];
    for (let j = 0; j < H; j += 2) for (let i = 0; i < W; i += 2) if (px[(j * W + i) * 4 + 3] > 128) on.push(i, j);
    const n = STRANDS * PER, d = new Float32Array(n * 3), found = on.length / 2; if (!found) return;
    for (let i = 0; i < n; i++) { const s = Math.floor((i * 0.618034 % 1) * found) * 2; d[i * 3] = (on[s] - W / 2 + Math.random() * 2) / (W / 2) * 1.05; d[i * 3 + 1] = -(on[s + 1] - H / 2 + Math.random() * 2) / (W / 2) * 1.05; d[i * 3 + 2] = (Math.random() - 0.5) * 0.07; }
    gl.bindBuffer(gl.ARRAY_BUFFER, P.text); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); spell = seconds;
  };

  let gx = 0, gy = 0;
  const draw = (dt) => {
    const L = LOOK[D.state] || LOOK.idle, e = 1 - Math.exp(-dt * 3.2);
    for (const k of Object.keys(L)) now[k] += (L[k] - now[k]) * e;
    const goal = D.state === 'thinking' ? [255, 176, 70] : D.state === 'error' ? [255, 84, 74] : D.color;
    for (let i = 0; i < 3; i++) { now.c[i] += (goal[i] / 255 - now.c[i]) * e; now.hot[i] = 1 - (1 - now.c[i]) * 0.22; }
    gx += (tiltX - gx) * e; gy += (tiltY - gy) * e;

    form = Math.min(1, form + dt / 2.4); spell = Math.max(0, spell - dt);
    morph += Math.max(-dt * 1.5, Math.min(dt * 1.7, (spell > 0 ? 1 : 0) - morph));
    for (let i = 0; i < 8; i++) { const b = D.bands ? D.bands[i] : level * (0.5 + 0.5 * Math.sin(t * (5 + i * 2.3) + i * 1.9)) * (1 - i * 0.07); bands[i] += (b - bands[i]) * (1 - Math.exp(-dt * 16)); }
    if (D.state !== wasState) { wasState = D.state; const i = waves.indexOf(-1); if (i >= 0 && !opts.reduced) waves[i] = 0; } // every state change sends one ripple

    /* a rise in sound starts a ripple; steady speech still gets syllables */
    let raw = D.level;
    if (D.state === 'speaking' && raw > 0) raw *= 0.72 + 0.28 * Math.sin(t * 15) * Math.sin(t * 6.3);
    level += (raw - level) * (1 - Math.exp(-dt * 14));
    const loud = D.state === 'speaking' || D.state === 'listening';
    for (let i = 0; i < WAVES; i++) if (waves[i] >= 0 && (waves[i] += dt) > 2) waves[i] = -1;
    if (!opts.reduced && loud && t - lastWave > 0.2 && (raw - prevRaw > 0.07 || (raw > 0.16 && t - lastWave > 0.5))) {
      const i = waves.indexOf(-1); if (i >= 0) { waves[i] = 0; lastWave = t; }
    }
    prevRaw += (raw - prevRaw) * 0.35;

    if (!opts.reduced) { t += dt; flow += dt * now.flow; if (!drag) { yaw += dt * now.spin + vy; pitch += vx + (0.32 - pitch) * Math.min(1, dt * 0.35); vy *= Math.exp(-dt * 3); vx *= Math.exp(-dt * 5); } }

    const scale = 1 / BLEED, rot = mul(rotX(pitch + gx), rotY(yaw + gy)), dpr = cv.width / (host.clientWidth * BLEED || 1), pt = dpr * host.clientWidth / 260;
    gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT);

    const C = P.core; gl.useProgram(C.p); gl.bindBuffer(gl.ARRAY_BUFFER, P.quad); gl.enableVertexAttribArray(C.a); gl.vertexAttribPointer(C.a, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(C.u.uC, now.c); gl.uniform3fv(C.u.uHot, now.hot); gl.uniform1f(C.u.uT, t); gl.uniform1f(C.u.uLevel, level); gl.uniform1f(C.u.uGlow, now.glow * (1 - morph * 0.86) * (0.2 + 0.8 * form)); gl.uniform1f(C.u.uScale, scale);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const Q = P.strand; gl.useProgram(Q.p);
    const face = mul(rotX(gx * 0.7 + Math.sin(t * 0.9) * 0.06), rotY(gy * 0.7 + Math.sin(t * 0.7) * 0.16));
    gl.uniformMatrix3fv(Q.u.uFace, false, cols(face)); gl.uniform1f(Q.u.uForm, form); gl.uniform1fv(Q.u.uBand, bands);
    const shell = (buf, n, m, r, twist, dim, size, morphs) => {
      const fade = 1 - Math.min(1, morph * 1.6);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.vertexAttribPointer(Q.a, 3, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix3fv(Q.u.uRot, false, cols(m)); gl.uniform1f(Q.u.uR, r); gl.uniform1f(Q.u.uTwist, twist); gl.uniform1f(Q.u.uPt, size * pt);
      gl.uniform1f(Q.u.uMorph, 0); gl.uniform1f(Q.u.uDim, dim * 0.42 * fade * form * form); gl.uniform1f(Q.u.uLine, 1); for (let s = 0; s < n; s++) gl.drawArrays(gl.LINE_STRIP, s * PER, PER);
      gl.uniform1f(Q.u.uDim, morphs ? dim : dim * (0.12 + 0.88 * fade)); gl.uniform1f(Q.u.uLine, 0);
      if (morphs) { gl.uniform1f(Q.u.uMorph, morph); gl.bindBuffer(gl.ARRAY_BUFFER, P.text); gl.enableVertexAttribArray(Q.g); gl.vertexAttribPointer(Q.g, 3, gl.FLOAT, false, 0, 0); } gl.drawArrays(gl.POINTS, 0, n * PER);
      gl.disableVertexAttribArray(Q.g); gl.vertexAttrib3f(Q.g, 0, 0, 0);
    };
    gl.enableVertexAttribArray(Q.a);
    gl.uniform3fv(Q.u.uC, now.c); gl.uniform3fv(Q.u.uHot, now.hot); gl.uniform1f(Q.u.uT, t); gl.uniform1f(Q.u.uFlow, flow); gl.uniform1f(Q.u.uLevel, level); gl.uniform1f(Q.u.uWob, now.wob); gl.uniform1f(Q.u.uScale, scale); gl.uniform1fv(Q.u.uW, waves);
    shell(P.inner, INNER, mul(rotX(pitch + gx), rotY(-yaw * 1.4 + gy)), now.r * (0.56 + level * 0.06), -now.twist * 1.3, 0.75 * now.glow, 3.0, false);
    shell(P.outer, STRANDS, rot, now.r, now.twist, 0.95 * now.glow, 3.6, true);

    /* orbit: thin ring, a bead per open task, an arc per running timer */
    const ring = mul(mul(rotX(gx + pitch * 0.35 - 1.2), rotY(gy * 0.6)), rotZ(0.25)), line = [], beads = [];
    const at = (ang, r, b, out, size) => { const q = apply(ring, Math.cos(ang) * r, Math.sin(ang) * r, 0); out.push(q[0], q[1], q[2], b * (0.35 + 0.65 * (q[2] / r * 0.5 + 0.5)), size); };
    for (let i = 0; i < 120; i++) { at(i / 120 * TAU, 1, 0.26, line, 1); at((i + 1) / 120 * TAU, 1, 0.26, line, 1); }
    D.timers.slice(0, 3).forEach((f, j) => { const n = Math.ceil(96 * f); for (let i = 0; i < n; i++) for (const w of [0, 0.006, 0.012]) { const r = 1.05 + j * 0.05 + w; at(-i / 96 * TAU, r, 0.95, line, 1); at(-(i + 1) / 96 * TAU, r, 0.95, line, 1); } });
    const count = Math.min(D.tasks, 12); for (let i = 0; i < count; i++) at(t * 0.1 + i / count * TAU, 1, 1, beads, 9);
    const F = P.flat; gl.useProgram(F.p); gl.uniform1f(F.u.uScale, scale); gl.uniform1f(F.u.uPt, pt); gl.uniform3fv(F.u.uC, now.hot);
    gl.bindBuffer(gl.ARRAY_BUFFER, P.dyn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...line, ...beads]), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(F.a); gl.vertexAttribPointer(F.a, 4, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(F.b); gl.vertexAttribPointer(F.b, 1, gl.FLOAT, false, 20, 16);
    gl.uniform1f(F.u.uLine, 1); gl.drawArrays(gl.LINES, 0, line.length / 5);
    gl.uniform1f(F.u.uLine, 0); if (beads.length) gl.drawArrays(gl.POINTS, line.length / 5, beads.length / 5);
    gl.disableVertexAttribArray(F.b);
  };
  const loop = (ms) => {
    const dt = Math.min(0.05, Math.max(0.001, (ms - last) / 1000)); last = ms;
    if (opts.tick) opts.tick();
    if (!dead && !D.paused && (!opts.reduced || dirty-- > 0)) draw(opts.reduced ? 0.4 : dt); // reduced motion: redraw only on change
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return { canvas: cv, tilt, say, set(next) { for (const k of Object.keys(next)) if (JSON.stringify(D[k]) !== JSON.stringify(next[k])) { if (k !== 'level') dirty = 20; D[k] = next[k]; } } };
}
window.JarvisOrb3D = { create };
})();
