// =================================================================
// The Signal. The logo of Manaf as a real thing in a real room: cream metal, aubergine
// panels, violet lines set into the metal, and dioxazine glass that is almost black
// until light passes through it. One signal runs through all of it, from the top of the
// page to the bottom. Custom WebGL2 renderer: a sun through a window, analytic softboxes,
// ray-traced glass, a shadow map, a soft floor, bloom and depth of field.
// Plain script, so the page opens straight from disk.
// =================================================================
(() => {
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const smoother = (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

const LOGO = window.LOGO, WAY = LOGO.WAY;
const STEP = 52 * Math.PI / 180;   // how far the ring turns from one plaque to the next
const PW = 540, PH = 360, PT = 15; // a plaque, in millimetres
const FACE = 208;                  // the portrait on the first one
const NIPX = 62, NIPY = 43;        // two of its corners are cut, at the angle of the M
const REST = 30 * Math.PI / 180;   // where a plaque stops, to the right of the column
const FIRST = 2;                   // the chapter the first plaque belongs to

/* ---------- small vector and matrix helpers ---------- */
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
};
const M = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
    return o;
  },
  look(eye, at, up) {
    const z = V.norm(V.sub(eye, at)), x = V.norm(V.cross(up, z)), y = V.cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1]);
  },
  persp(fovy, aspect, n, f, sx = 0, sy = 0) {
    const t = 1 / Math.tan(fovy / 2);
    return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, -sx, -sy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
  },
  // position, then yaw about y, pitch about x, roll about z
  trs(p, yaw, pitch, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
    return new Float32Array([cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz, 0, -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz, 0, sy * cx, -sx, cy * cx, 0, p[0], p[1], p[2], 1]);
  },
  apply: (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]],
  ortho(l, r, b, t, n, f) {
    return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
  },
  invert(m) {
    const a = m, o = new Float32Array(16);
    const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
    const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    det = 1 / det;
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * det; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * det; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * det; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * det;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * det; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * det; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * det; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * det;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * det; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * det; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * det; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * det;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * det; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * det; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * det; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * det;
    return o;
  },
};
const Q = {
  axis(ax, an) { const s = Math.sin(an / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(an / 2)]; },
  mul(a, b) {
    return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  },
  nlerp(a, b, t) {
    const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], k = d < 0 ? -1 : 1;
    const o = [lerp(a[0], b[0] * k, t), lerp(a[1], b[1] * k, t), lerp(a[2], b[2] * k, t), lerp(a[3], b[3] * k, t)];
    const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1;
    return [o[0] / l, o[1] / l, o[2] / l, o[3] / l];
  },
  rot(q, v) {
    const t = V.mul(V.cross([q[0], q[1], q[2]], v), 2);
    return V.add(V.add(v, V.mul(t, q[3])), V.cross([q[0], q[1], q[2]], t));
  },
};

/* ---------- shaders ---------- */
const COMMON_VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec4 aInf;       // piece, material, how far along the signal's way, spare
uniform highp sampler2D uXf;
uniform mat4 uVP;
uniform vec3 uEye;
out vec3 vWorld; centroid out vec3 vN; out vec3 vRest; centroid out vec3 vRestN; out vec2 vWay;
flat out int vMat; flat out vec4 vQ; flat out vec4 vSt; flat out vec3 vEyeL; flat out vec3 vC;
vec3 qrot(vec4 q, vec3 v){ vec3 t = 2.0*cross(q.xyz, v); return v + q.w*t + cross(q.xyz, t); }
void main(){
  int id = int(aInf.x + 0.5);
  vec4 t = texelFetch(uXf, ivec2(0, id), 0), q = texelFetch(uXf, ivec2(1, id), 0), cs = texelFetch(uXf, ivec2(2, id), 0), st = texelFetch(uXf, ivec2(3, id), 0);
  vec3 w = t.xyz + qrot(q, (aPos - cs.xyz)*cs.w);
  vWorld = w; vN = qrot(q, aNor); vRest = aPos; vRestN = aNor; vWay = aInf.zw;
  vMat = int(aInf.y + 0.5); vQ = q; vSt = st; vC = cs.xyz;
  vEyeL = cs.xyz + qrot(vec4(-q.xyz, q.w), uEye - t.xyz)/cs.w;
  gl_Position = st.w > 0.5 ? uVP*vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

// what the signal draws as it goes: the line, the rods and the orbits appear behind it
const DRAWN_GLSL = `
uniform float uDraw, uOrbit, uThread;
bool undrawn(int mat, vec2 way, vec3 rest){
  if (mat == 4) {
    if (way.x > 0.0) return way.x > uDraw;
    return uOrbit < 1.0 && fract((uMoon - way.y)*2.0)*1.02 > uOrbit;
  }
  if (mat == 7) return abs(rest.y - uThreadY) > uThread;
  return false;
}`;

const DEPTH_FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vRest; in vec2 vWay; flat in int vMat; out vec4 o;
uniform float uMoon, uThreadY;
${DRAWN_GLSL}
void main(){ if (vMat == 7 || (vMat == 4 && vWay.x <= 0.0) || undrawn(vMat, vWay, vRest)) discard; o = vec4(1.0); }`;      // the orbits throw no shadow: they are light

const GOBO_GLSL = `
// the shadow of a window frame, projected along the sun; uv is the light's view of the set
uniform vec4 uWin;     // where the window lands: centre, and half its size, in millimetres in the light's view
uniform float uSoft;   // how soft the edges of the light are, in millimetres
uniform vec3 uLw;      // how wide the light's view is, and where it looks
vec2 goboAt(vec2 uv){
  vec2 p = (uv - 0.5)*uLw.x + uLw.yz;
  return vec2(p.x*0.974 + p.y*0.225, -p.x*0.225 + p.y*0.974) + vec2(26.0, 96.0) - uWin.xy;
}
float gobo(vec2 p){
  vec2 pane = vec2(392.0, 560.0);
  vec2 g = abs(mod(p + pane*0.5, pane) - pane*0.5);
  float bars = smoothstep(pane.x*0.5 - 9.0 - uSoft, pane.x*0.5 - 9.0, g.x);
  bars = max(bars, smoothstep(pane.y*0.5 - 9.0 - uSoft, pane.y*0.5 - 9.0, g.y));
  float frame = (1.0 - smoothstep(uWin.z, uWin.z + uSoft, abs(p.x)))*(1.0 - smoothstep(uWin.w, uWin.w + uSoft, abs(p.y)));
  return frame*(1.0 - bars);
}`;

const ENV_GLSL = `
#define NB 6
uniform vec4 uBC[NB], uBU[NB], uBV[NB];
uniform vec3 uBL[NB];
uniform vec3 uSky, uWall, uGround;
float fall(float lo, float hi, float x){ return 1.0 - smoothstep(lo, hi, x); }
vec3 envBase(vec3 d, float rough){
  float k = 0.10 + rough*0.8;
  vec3 c = mix(uGround, uWall, smoothstep(-k, k, d.y));
  return mix(c, uSky, smoothstep(0.15, 1.0, d.y));
}
float boxMask(vec3 d, int i, float rough){
  float dn = dot(d, uBC[i].xyz);
  if (dn <= 0.02) return 0.0;
  vec3 p = d/dn;
  float s = 0.025 + rough*rough*1.6 + rough*0.25;
  float hu = uBU[i].w, hv = uBV[i].w;
  float u = abs(dot(p, uBU[i].xyz)), v = abs(dot(p, uBV[i].xyz));
  float a = fall(hu - s, hu + s, u)*fall(hv - s, hv + s, v);
  return a*min(1.0, hu/(hu + s*0.8))*min(1.0, hv/(hv + s*0.8))*smoothstep(0.02, 0.25, dn);
}
vec3 envAll(vec3 d, float rough, float sh){
  vec3 c = envBase(d, rough);
  for (int i = 0; i < NB; i++) c += uBL[i]*boxMask(d, i, rough)*(i == 0 ? sh : 1.0);
  return c;
}
vec3 irradiance(vec3 n, float sh){
  vec3 c = mix(uGround, uWall, smoothstep(-1.0, 0.0, n.y));
  c = mix(c, uSky, smoothstep(0.0, 1.0, n.y));
  for (int i = 0; i < NB; i++) c += uBL[i]*uBC[i].w*max(0.0, dot(n, uBC[i].xyz)*0.82 + 0.18)*(i == 0 ? sh : 1.0);
  return c;
}`;

// the signal: up to four pulses on their way, and the light they throw on whatever they pass
const SIGNAL_GLSL = `
uniform float uS[4];           // how far each pulse has travelled, in millimetres
uniform float uPower;          // 1 when the network is up
uniform vec4 uSigP[3];         // lights that move with the pulses: where, and how strong
uniform vec3 uSig;             // the colour of light through dioxazine
float pulse(float d, float tail){
  float g = 0.0;
  for (int i = 0; i < 4; i++) { float x = uS[i] - d; g += x > 0.0 ? exp(-x/tail) : exp(-x*x/16.0); }
  return g*uPower;
}
vec3 sigLight(vec3 p, vec3 N){
  vec3 c = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    if (uSigP[i].w < 0.002) continue;
    vec3 d = uSigP[i].xyz - p; float r2 = dot(d, d);
    c += uSigP[i].w*(max(dot(N, d)/sqrt(r2 + 1.0), 0.0)*0.8 + 0.2)*900.0/(r2 + 260.0);
  }
  return c*uSig;
}`;

const SHADOW_GLSL = `
uniform mat4 uLightVP;
uniform highp sampler2DShadow uShadow;
uniform float uShadowR;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float shadowAt(vec3 p){
  vec4 q = uLightVP*vec4(p, 1.0);
  vec3 s = q.xyz*0.5 + 0.5;
  if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  float a = ign(gl_FragCoord.xy)*6.2832, c = cos(a), n = sin(a);
  mat2 R = mat2(c, n, -n, c);
  float sum = 0.0;
  for (int i = 0; i < 18; i++) { float f = float(i), t = f*2.39996; sum += texture(uShadow, vec3(s.xy + R*vec2(cos(t), sin(t))*sqrt((f + 0.5)/18.0)*uShadowR, s.z - 0.0009)); }
  return sum/18.0;
}`;

// the lines in the metal: worked out from the drawing at every point, so they stay sharp however close you look
const TRACES_GLSL = (() => {
  const L = window.LOGO, T = L.D.traces, f = (v) => { const s = v.toFixed(3); return s; };
  const seg = [], dots = [];
  for (const [name, way0] of [['bar', L.WAY.bar], ['frame', L.WAY.frame], ['leg', L.WAY.leg]]) {
    let way = way0; const p = T[name].line.map(([x, y]) => [L.X(x), L.Y(y)]);
    for (let i = 0; i < p.length - 1; i++) { const len = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); seg.push(`  tseg(p, vec2(${f(p[i][0])}, ${f(p[i][1])}), vec2(${f(p[i + 1][0])}, ${f(p[i + 1][1])}), ${f(way)}, r);`); way += len; }
    const e = p[p.length - 1]; dots.push(`  tdot(p, vec2(${f(e[0])}, ${f(e[1])}), ${f(T[name].dot * L.K)}, ${f(way)}, r);`);
  }
  return `
// r: distance to the edge of the nearest line, its way along the signal, and the direction to it
void tseg(vec2 p, vec2 a, vec2 b, float way, inout vec4 r){
  vec2 e = b - a, w = p - a; float l = length(e), t = clamp(dot(w, e)/(l*l), 0.0, 1.0); vec2 d = w - e*t; float q = length(d) - ${f(T.width / 2 * L.K)};
  if (q < r.x) r = vec4(q, way + t*l, d/max(length(d), 1e-4));
}
void tdot(vec2 p, vec2 c, float rad, float way, inout vec4 r){ vec2 d = p - c; float q = length(d) - rad; if (q < r.x) r = vec4(q, way + 2.0, d/max(length(d), 1e-4)); }
vec4 traces(vec2 q){
  vec2 p = vec2(abs(q.x), q.y); vec4 r = vec4(1e3, 0.0, 0.0, 0.0);
${seg.join('\n')}
${dots.join('\n')}
  if (q.x < 0.0) r.z = -r.z;
  return r;
}`;
})();

const OBJ_FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vWorld; centroid in vec3 vN; in vec3 vRest; centroid in vec3 vRestN; in vec2 vWay;
flat in int vMat; flat in vec4 vQ; flat in vec4 vSt; flat in vec3 vEyeL; flat in vec3 vC;
uniform vec3 uEye, uLdir;
uniform sampler2D uNoise, uName, uHeight, uAO;
uniform float uTime, uIdle, uGlow, uMoon, uThreadY, uCoreH;
uniform vec3 uCream, uBreak, uDark, uViolet, uVioletF, uInlay, uSigma;
out vec4 o;
${DRAWN_GLSL}
${ENV_GLSL}
${GOBO_GLSL}
${SHADOW_GLSL}
${SIGNAL_GLSL}
${TRACES_GLSL}
vec3 qrot(vec4 q, vec3 v){ vec3 t = 2.0*cross(q.xyz, v); return v + q.w*t + cross(q.xyz, t); }
const vec2 HLO = vec2(-190.0, -4.0), HSZ = vec2(380.0, 412.0);
// how much sky a point sees while the logo is whole: its neighbours stand close, and their gaps go dark
float homeAO(vec3 p, vec3 n){
  vec2 uv = (p.xy - HLO)/HSZ;
  float h = texture(uHeight, uv).r;
  if (n.z > 0.35 && h - p.z < 1.2) return texture(uAO, uv).r;
  vec2 q = uv + normalize(n.xy + vec2(1e-4))*1.8/HSZ;
  float hs = texture(uHeight, q).r;
  float a = hs > p.z + 0.8 ? 0.16 : mix(0.30, 1.0, smoothstep(0.0, 13.0, p.z - max(hs, -14.0)));
  return n.z < -0.5 ? 1.0 : a;
}
void put(vec3 c){
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.3);
  c = min(c, vec3(40.0));
  o = vec4(c/(1.0 + max(c.r, max(c.g, c.b))), 1.0);     // averaged across samples in this space, so bright edges stay clean
}
// what glass sees: a quiet room, and the window as a window, four panes and the bars between them
vec3 envGlass(vec3 d, float sh){
  vec3 c = envBase(d, 0.35)*0.62;
  float dn = dot(d, uBC[0].xyz);
  if (dn > 0.15) {
    vec3 p = d/dn; vec2 u = abs(vec2(dot(p, uBU[0].xyz), dot(p, uBV[0].xyz)));
    float e = 0.012 + 0.5*length(fwidth(u));
    c += uBL[0]*(1.75 - 1.5*dot(p, uBV[0].xyz))*sh*(1.0 - smoothstep(0.74 - e, 0.74 + e, u.x))*(1.0 - smoothstep(0.62 - e, 0.62 + e, u.y))*smoothstep(0.020, 0.020 + 2.0*e, u.x)*smoothstep(0.020, 0.020 + 2.0*e, u.y);
  }
  return c;
}
float day(){ return mix(0.40, 1.0, uGlow); }                   // by daylight the signal is a deep violet; at night it can burn
vec3 stain(vec3 c, float k){ k = clamp(k, 0.0, 1.0)*mix(0.80, 0.45, uGlow); return mix(c, c*vec3(0.42, 0.13, 0.95) + uSig*0.42, k); }
const vec3 DYE = vec3(0.29, 0.004, 1.0);                      // the colour dioxazine keeps, however little light is left
// light in a dioxazine glass ball: followed in, across and out again. The longer the way through, the closer to black.
vec3 ball(vec3 P0, float sh, float lit){
  vec3 V = normalize(P0 - vEyeL), oc = vEyeL - vC;
  float R = length(P0 - vC), b = dot(oc, V), h = sqrt(max(b*b - dot(oc, oc) + R*R, 0.0));
  vec3 P = vEyeL + V*(-b - h), N = normalize(P - vC);
  float ct = max(-dot(V, N), 0.0), F = 0.043 + 0.957*pow(1.0 - ct, 5.0);
  vec3 T = refract(V, N, 1.0/1.52);
  float d = 2.0*dot(T, -N);                                   // the way through, in radii: 2 straight across
  vec3 Q = N + T*d, T2 = refract(T, -Q, 1.52);
  if (dot(T2, T2) < 0.1) T2 = T;
  vec3 col = envBase(qrot(vQ, T2), 0.25)*1.5*DYE*exp(-uSigma*d*0.5)*(1.0 - F);
  // the sun, gathered by the ball onto the side away from it
  vec3 L = qrot(vec4(-vQ.xyz, vQ.w), uLdir), dn = qrot(vec4(-vQ.xyz, vQ.w), vec3(0.0, -1.0, 0.0));
  vec3 Lt = normalize(L + V*(-dot(L, V))), away = normalize(dn*0.95 - Lt*0.75);
  float k = dot(N, away), c1 = smoothstep(-0.05, 0.84, k), c2 = smoothstep(0.48, 0.90, k);
  col += DYE*uBL[0]*(0.075*c1*c1 + 0.170*c2*c2)*mix(0.30, 1.0, sh)*(1.0 - F)*smoothstep(0.0, 0.42, ct);
  // once around the inside: the window again, small and upside down
  vec3 T3 = reflect(T, -Q), Q2 = Q + T3*d, T4 = refract(T3, -Q2, 1.52);
  col += envGlass(qrot(vQ, T4), sh)*DYE*exp(-uSigma*d*0.30)*0.16*(1.0 - F);
  // the signal, inside
  float near = length(cross(T, N));                           // how close this ray passes to the middle
  col += uSig*(0.24 + 2.1*exp(-near*near*5.0) + 0.45*pow(1.0 - ct, 2.0))*lit*day();
  col += vec3(1.0, 0.72, 1.25)*pow(max(1.0 - near*1.15, 0.0), 3.0)*lit*lit*0.85*day()*day();
  return col + envGlass(qrot(vQ, reflect(V, N)), sh)*F;
}
// the heart of the M: a cut stone, dark until light passes through it. The name is inside.
vec3 gem(vec3 P, vec3 N, float sh, float lit, float ao){
  vec3 V = normalize(P - vEyeL);
  float ct = max(-dot(V, N), 0.0), F = 0.045 + 0.955*pow(1.0 - ct, 5.0);
  vec3 T = refract(V, N, 1.0/1.55);
  vec3 q = P - vC;
  float sink = clamp(0.5 - (q.y + T.y*7.0)/(uCoreH*1.05), 0.0, 1.0);    // light sinks to the bottom of it
  float cut = 1.0 - smoothstep(0.80, 0.97, N.z);
  vec2 nd = N.xy/max(length(N.xy), 1e-3);
  float low = smoothstep(-0.30, 0.90, -nd.y);
  // the flat face looks down into the dark of the stone; the facets around it send the light back
  vec3 face = mix(vec3(0.013, 0.0006, 0.037), DYE*0.46, pow(sink, 2.4));
  vec3 rim = mix(vec3(0.035, 0.0008, 0.115), DYE*0.80, low)*(0.75 + 0.5*sink);
  // the back facets, seen through the front: a second, smaller cut that slides as you move
  vec2 bq = (q + T*(-7.0 - q.z)/min(T.z, -0.2)).xy;
  float bk = max(abs(bq.x) - 11.0, abs(bq.x)*0.66 - bq.y - 9.0);
  face *= 1.0 + 0.85*smoothstep(-0.4, 0.4, bk)*(0.4 + 0.6*sink);
  float edge = max(smoothstep(0.84, 0.90, N.z)*(1.0 - smoothstep(0.95, 0.99, N.z)), smoothstep(0.30, 0.52, N.z)*(1.0 - smoothstep(0.66, 0.79, N.z)));
  vec3 col = mix(face, rim, cut)*(0.30 + 0.70*irradiance(vec3(0.0, 0.0, 1.0), sh))*mix(0.45, 1.0, ao);
  col += (DYE*0.55 + 0.10)*edge*(0.35 + 0.65*low);
  col += uSig*lit*(0.16 + 0.85*pow(sink, 1.6) + 0.35*cut)*mix(0.62, 1.0, uGlow);
  // the name hangs inside it, a little behind the face
  if (T.z < -0.05) {
    vec2 h = (q + T*clamp((-1.2 - q.z)/T.z, 0.0, 40.0)).xy;
    vec2 u = vec2(h.x, -(h.y + 1.6))/${(44).toFixed(1)} + 0.5;
    if (all(greaterThan(u, vec2(0.0))) && all(lessThan(u, vec2(1.0)))) {
      float a = texture(uName, u).r, halo = textureLod(uName, u, 4.5).r;
      col = mix(col, col*0.35 + uSig*0.05, a*0.35*(1.0 - lit));                // unlit, only just there
      col += (vec3(1.9, 1.25, 2.6)*a + uSig*halo*0.9)*lit*(1.0 - F);
    }
  }
  return col*(1.0 - F*0.5) + envGlass(qrot(vQ, reflect(V, N)), sh*0.20)*F*mix(0.35, 1.0, ao);
}
void main(){
  int mat = vMat;
  if (undrawn(mat, vWay, vRest)) discard;
  vec3 N = normalize(vN), Vw = normalize(uEye - vWorld);
  if (!gl_FrontFacing) N = -N;
  vec3 rn = vRest, Nr = normalize(vRestN);
  vec4 lq = uLightVP*vec4(vWorld, 1.0);
  float sh = shadowAt(vWorld + N*1.4)*gobo(goboAt(lq.xy*0.5 + 0.5));
  float home = vSt.y;                                        // 1 while the piece is in its place
  float ao = home > 0.01 ? mix(1.0, homeAO(rn, Nr), home) : 1.0;

  if (mat == 5) { float soft = 0.0; { vec4 c4 = uLightVP*vec4(vWorld - N*length(rn - vC), 1.0); soft = gobo(goboAt(c4.xy*0.5 + 0.5)); } put(ball(rn, soft, vSt.x + pulse(vWay.x, 150.0)*0.95) + sigLight(vWorld, N)*0.05); return; }
  if (mat == 6) { put(gem(rn, Nr, 0.25 + 0.75*gobo(goboAt(lq.xy*0.5 + 0.5)), vSt.x + pulse(vWay.x, 170.0)*0.9, ao)); return; }
  if (mat == 7) { float d = 26.0 + (uThreadY + 460.0 - vWorld.y)*0.42; put(uViolet*0.8 + uSig*(0.10 + 1.9*pulse(d, 40.0))); return; }

  vec3 aw = abs(Nr) + 0.001; aw /= aw.x + aw.y + aw.z;
  vec4 n2 = texture(uNoise, rn.zy*0.041)*aw.x + texture(uNoise, rn.xz*0.041)*aw.y + texture(uNoise, rn.xy*0.041)*aw.z;      // about 25 mm
  vec4 n3 = texture(uNoise, rn.zy*0.29)*aw.x + texture(uNoise, rn.xz*0.29)*aw.y + texture(uNoise, rn.xy*0.29)*aw.z;         // about 3 mm
  vec3 alb = uCream, F0 = vec3(0.085), glow = vec3(0.0), Nb = N; float rough = 0.30, sheen = 0.0, dye = 0.0;

  if (mat == 0) {
    alb *= 0.985 + 0.03*n2.g;
    rough = 0.25 + 0.05*n2.r;
    Nb = normalize(N + (n2.gba - 0.5)*0.006 + (n3.gbr - 0.5)*0.008);
    float cutE = smoothstep(0.34, 0.58, Nr.z)*(1.0 - smoothstep(0.88, 0.985, Nr.z));
    alb *= 1.0 - 0.42*cutE; F0 = mix(F0, vec3(0.47, 0.40, 0.32), cutE); rough = mix(rough, 0.13, cutE);
    if (vWay.x > -9000.0) sheen = pulse(vWay.x, 34.0);      // on the ring, the signal runs as light on the metal
    if (Nr.z > 0.9) {
      vec4 t = traces(rn.xy);
      float aa = max(fwidth(t.x), 0.02)*0.75;
      float in0 = 1.0 - smoothstep(-aa, aa, t.x);
      // the lip of the groove catches the light all along the line
      float lip = (1.0 - smoothstep(0.34 - aa, 0.34 + aa, abs(t.x - 0.32)))*(1.0 - in0);
      vec3 dw = qrot(vQ, vec3(t.zw, 0.0));
      Nb = normalize(mix(Nb, normalize(N*0.75 - dw*0.65), lip));
      rough = mix(rough, 0.16, lip); F0 = mix(F0, vec3(0.42, 0.36, 0.29), lip); alb *= 1.0 - 0.3*lip;
      if (in0 > 0.001) {
        float drawn = smoothstep(uDraw + 1.0, uDraw - 6.0, t.y);
        float dome = clamp(t.x/${(7.4 / 2 * 0.335).toFixed(3)} + 1.0, 0.0, 1.0);
        vec3 Nt = normalize(N + dw*dome*dome*0.35 + (n3.gbr - 0.5)*0.01);
        Nb = normalize(mix(Nb, Nt, in0));
        alb = mix(alb, mix(uCream*0.52, uInlay, drawn), in0); rough = mix(rough, mix(0.5, 0.10, drawn), in0); F0 = mix(F0, vec3(0.012), in0);
        float pl = pulse(t.y, 46.0);
        glow += (uSig*in0*drawn*(uGlow*0.16 + pl*2.3) + vec3(1.0, 0.75, 1.3)*in0*drawn*pl*pl*0.55)*day();
      } else if (t.x < 14.0) dye = exp(-t.x/3.2)*pulse(t.y, 40.0)*0.62*smoothstep(uDraw + 1.0, uDraw - 6.0, t.y);   // and lights the metal beside it
    }
  } else if (mat == 1) {
    // a broken face: rough, paler than the outside, with the line running through the middle of it
    alb = uBreak*(0.86 + 0.26*n3.a); rough = 0.86; F0 = vec3(0.03);
    Nb = normalize(N + (n3.rgb - 0.5)*0.9 + (n2.gbr - 0.5)*0.35);
    vec2 rc = vec2(length(rn.xy - vec2(0.0, ${window.LOGO.Y(window.LOGO.D.ring.y).toFixed(2)})) - ${window.LOGO.WAY.ringR.toFixed(2)}, rn.z);
    float vein = 1.0 - smoothstep(1.35, 1.75, length(rc) + (n3.g - 0.5)*0.35);
    alb = mix(alb, uInlay, vein); rough = mix(rough, 0.2, vein);
    glow += uSig*vein*(0.10 + 0.5*uGlow + 1.8*pulse(vWay.x, 60.0));
  } else if (mat == 2) {
    alb = uDark*(0.94 + 0.12*n2.g); rough = 0.31 + 0.06*n3.r; F0 = vec3(0.045);
    Nb = normalize(N + (n3.gbr - 0.5)*0.022);
    float cutE = smoothstep(0.34, 0.58, Nr.z)*(1.0 - smoothstep(0.88, 0.985, Nr.z));
    F0 = mix(F0, vec3(0.135, 0.105, 0.155), cutE); rough = mix(rough, 0.15, cutE); Nb = normalize(mix(Nb, N, cutE));
  } else if (mat == 3) {
    alb = uDark*mix(0.62, 0.16, home); rough = mix(0.42, 0.7, home); F0 = vec3(mix(0.05, 0.02, home));
  } else {
    // violet metal: the line, the rods, the orbits
    alb = uViolet; rough = 0.17; F0 = uVioletF;
    float pl = pulse(vWay.x, 52.0);
    if (vWay.x <= 0.0) {                                     // the orbits never stop: light trails behind the two moons, and runs round the other one
      float a = fract((uMoon - vWay.y)*2.0 + 0.004), b = fract(vWay.y - uTime*0.13);
      pl = (vWay.x > -0.5 ? exp(-a*7.0)*(a < 0.012 ? 0.30 : 0.62) : 0.5*(exp(-b*13.0) + exp(-(1.0 - b)*70.0)))*uIdle*uPower*mix(0.72, 1.0, uGlow) + pulse(0.0, 200.0)*mix(0.22, 0.5, uGlow);
      if (uOrbit < 0.999) pl += 0.95*step(0.012, a)*(1.0 - smoothstep(0.0, 0.22, a));
    }
    glow += (uSig*(uGlow*0.10 + pl*1.9) + vec3(1.0, 0.75, 1.3)*pl*pl*0.5)*day();
  }

  { vec3 fn = fwidth(N); rough = clamp(sqrt(rough*rough + min(dot(fn, fn)*0.35, 0.16)), rough, 1.0); }
  Nb = normalize(Nb + Vw*max(0.0, (mat == 4 ? 0.26 : 0.08) - dot(Nb, Vw)));      // an outline never turns past the eye, so it never sparkles
  float NdV = max(dot(Nb, Vw), 1e-3);
  vec3 R = reflect(-Vw, Nb);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0)*pow(1.0 - NdV, 5.0)*(mat == 4 ? 0.45 : min(1.0, F0.g*18.0));
  float so = clamp(pow(NdV + ao, exp2(-16.0*rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
  float aoD = mix(0.05, 1.0, pow(ao, 1.25));
  vec3 col = alb*irradiance(Nb, sh)*aoD*(1.0 - F*0.8) + envAll(R, rough, sh)*F*so;
  // light goes a little way into the cream, and warms its edges
  if (mat == 0) col += alb*vec3(1.0, 0.80, 0.60)*0.05*pow(1.0 - NdV, 2.0);
  vec3 sl = sigLight(vWorld, Nb)*mix(0.35, 1.0, ao);
  if (mat == 0) dye += sl.b*0.55 + sheen*1.05; else col += alb*sl;
  if (dye > 0.002) col = stain(col, dye) + uSig*sheen*(0.25 + uGlow*0.6);
  put(col + glow);
}`;

// once, when the page opens: the logo seen from the front as a height, and how open each point of it is
const HEIGHT_FS = `#version 300 es
precision highp float; precision highp int; in vec3 vWorld; flat in int vMat; out vec4 o; void main(){ if (vMat == 7) discard; o = vec4(vWorld.z, 0.0, 0.0, 1.0); }`;
const AO_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uSize;
void main(){
  float h = texture(uT, vUv).r, sum = 0.0;
  for (int i = 0; i < 20; i++) {
    float a = (float(i) + 0.5)/20.0*6.28318; vec2 d = vec2(cos(a), sin(a))/uSize; float m = 0.0;
    for (int j = 1; j <= 11; j++) { float r = 0.55*float(j) + 0.09*float(j*j); float q = texture(uT, vUv + d*r).r; m = max(m, (q - h)/r*(1.0 - r/24.0)); }
    sum += m*m/(1.0 + m*m);
  }
  o = vec4(1.0 - sum/20.0);
}`;

const PLAQUE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec3 aUvr;
uniform mat4 uVP, uModel;
out vec3 vWorld; out vec3 vN; out vec3 vUvr; out float vFront;
void main(){
  vec4 w = uModel*vec4(aPos, 1.0);
  vWorld = w.xyz; vN = mat3(uModel)*aNor; vUvr = aUvr; vFront = step(0.9, aNor.z);
  gl_Position = uVP*w;
}`;

const PLAQUE_SHADE = `
uniform vec3 uEye;
uniform sampler2D uNoise, uCard;
uniform float uGlow, uFill, uInkOn, uLit, uRun;
uniform vec3 uGlaze, uMark, uInlay;
out vec4 o;
${ENV_GLSL}
${GOBO_GLSL}
${SHADOW_GLSL}
${SIGNAL_GLSL}
vec3 shadePlaque(vec3 world, vec3 N0, vec2 uv, float front, float hot){
  vec3 Vw = normalize(uEye - world);
  vec3 N = N0;
  vec2 q = uv*vec2(1.5, 1.0);
  vec4 n2 = texture(uNoise, q*1.7), n3 = texture(uNoise, q*11.0);
  vec4 card = texture(uCard, uv);
  float ink = card.r*front*((uv.x > 0.54 && uv.y > 0.36) ? uInkOn : 1.0), line = card.g*front;
  vec3 alb = uGlaze*(1.0 - 0.02*n2.g);
  alb = mix(alb, uMark*(0.8 + 0.4*n3.b), ink*(0.92 + 0.08*n2.a));
  // the line set into the slab, the same line as in the metal of the M
  float at = card.g > 0.02 ? card.b/max(card.g, 0.02) : 0.0;
  alb = mix(alb, uInlay, line);
  float rough = mix(0.17 + 0.05*n2.r, 0.10, line);
  vec3 Nb = normalize(N + (n2.rgb - 0.5)*0.010 + (n3.gba - 0.5)*0.003);
  vec4 lq = uLightVP*vec4(world, 1.0);
  float sh = shadowAt(world + N*2.0)*gobo(goboAt(lq.xy*0.5 + 0.5));
  float NdV = max(dot(Nb, Vw), 1e-3);
  vec3 F = vec3(0.046) + (max(vec3(1.0 - rough), vec3(0.046)) - vec3(0.046))*pow(max(1.0 - NdV, 0.0), 5.0);
  vec3 col = alb*(irradiance(Nb, sh) + uFill)*(1.0 - F*0.8) + envAll(reflect(-Vw, Nb), rough, sh)*F*(1.0 - ink*0.8);
  col += alb*sigLight(world, Nb);
  // light runs along it from the side of the column, and stays on
  float on = smoothstep(uLit + 0.02, uLit - 0.02, at), tip = exp(-pow((at - uLit)/0.05, 2.0))*step(uLit, 1.05)*step(0.002, uLit);
  float again = exp(-pow((at - uRun)/0.045, 2.0));
  col += line*(uSig*(on*(0.05 + uGlow*0.20) + tip*2.4 + again*1.5) + vec3(1.0, 0.75, 1.3)*(tip*0.7 + again*0.3));
  col += uSig*hot*1.5 + vec3(1.0, 0.75, 1.3)*hot*hot*0.35;
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.7);
  return min(col, vec3(30.0));
}`;

const PLAQUE_FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vWorld; in vec3 vN; in vec3 vUvr; in float vFront;
${PLAQUE_SHADE}
void main(){
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 col = shadePlaque(vWorld, N, vUvr.xy, vFront, 0.0);
  o = vec4(col/(1.0 + max(col.r, max(col.g, col.b))), 1.0);
}`;

// the same plaque, in pieces: each piece is one cell of a broken pattern, drawn as its own patch
const CELL_GLSL = `
const vec2 GRID = vec2(9.0, 6.0);
vec2 hash22(vec2 p){ vec3 a = fract(p.xyx*vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz)*a.zy); }`;

const CELL_VS = `#version 300 es
precision highp float; precision highp int;
uniform mat4 uVP, uModel;
uniform float uDis, uTime;
flat out vec2 vCell; out vec2 vUv; out vec3 vWorld; out vec3 vN;
${CELL_GLSL}
vec3 rotAxis(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v*c + cross(k, v)*s + k*dot(k, v)*(1.0 - c); }
void main(){
  vec2 cell = vec2(float(gl_InstanceID % 11) - 1.0, float(gl_InstanceID/11) - 1.0);
  vec2 rnd = hash22(cell + 7.0), rn2 = hash22(cell*1.7 + 31.0);
  vec2 seed = (cell + hash22(cell)*0.6 + 0.2)/GRID;
  vec2 cr = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vec2 uv = (cell - 0.6 + cr*2.2)/GRID;
  vec2 size = vec2(${PW.toFixed(1)}, ${PH.toFixed(1)});
  vec2 lc = vec2(uv.x - 0.5, 0.5 - uv.y)*size;
  vec2 cc = vec2(clamp(seed.x, 0.0, 1.0) - 0.5, 0.5 - clamp(seed.y, 0.0, 1.0))*size;
  // the side nearest the column goes first
  float a = clamp((uDis - (0.16 + 0.44*clamp(seed.x, 0.0, 1.0) + 0.10*rnd.x))/0.30, 0.0, 1.0);
  if (a >= 0.999) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCell = cell; vUv = uv; vWorld = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); return; }
  float e = a*a*(3.0 - 2.0*a);
  vec3 ax = normalize(vec3(rnd.y - 0.5, rn2.x - 0.5, (rn2.y - 0.5)*0.6));
  float ang = e*(1.6 + 2.2*rnd.x);
  vec3 lp = rotAxis(vec3(lc - cc, 0.0), ax, ang)*(1.0 - 0.72*e);
  vec3 ln = rotAxis(vec3(0.0, 0.0, 1.0), ax, ang);
  vec3 start = (uModel*vec4(cc, 7.0, 1.0)).xyz;
  float th = rnd.x*40.0 + e*2.6 + uTime*0.1;
  float rr = 30.0 + rn2.x*110.0;
  vec3 end = vec3(cos(th)*rr, start.y + (rn2.y - 0.5)*360.0, sin(th)*rr);
  vec3 c = mix(start, end, e) + vec3(sin(rnd.x*50.0), cos(rn2.y*50.0), sin(rn2.x*50.0))*46.0*sin(e*3.14159);
  vec3 w = c + mat3(uModel)*lp;
  vCell = cell; vUv = uv; vWorld = w; vN = mat3(uModel)*ln;
  gl_Position = uVP*vec4(w, 1.0);
}`;

const CELL_FS = `#version 300 es
precision highp float; precision highp int;
flat in vec2 vCell; in vec2 vUv; in vec3 vWorld; in vec3 vN;
uniform float uCrack, uEdge;
${CELL_GLSL}
${PLAQUE_SHADE}
void main(){
  vec2 x = vUv*GRID, n = floor(x), f = x - n, mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), r = g + hash22(n + g)*0.6 + 0.2 - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  if (any(greaterThan(abs(n + mg - vCell), vec2(0.5)))) discard;
  vec2 lc = (vUv - 0.5)*vec2(${PW.toFixed(1)}, ${PH.toFixed(1)}), hs = vec2(${(PW / 2).toFixed(1)}, ${(PH / 2).toFixed(1)});
  vec2 nip = normalize(vec2(${NIPY.toFixed(1)}, ${NIPX.toFixed(1)}));
  float sd = max(abs(lc.x) - hs.x, abs(lc.y) - hs.y);
  sd = max(sd, dot(vec2(lc.x, -lc.y) - vec2(hs.x - ${NIPX.toFixed(1)}, hs.y), nip));
  sd = max(sd, dot(vec2(-lc.x, lc.y) - vec2(hs.x - ${NIPX.toFixed(1)}, hs.y), nip));
  if (sd > 0.0) discard;
  float b = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j)), r = g + hash22(n + g)*0.6 + 0.2 - f;
    if (dot(mr - r, mr - r) > 1e-5) b = min(b, dot(0.5*(mr + r), normalize(r - mr)));
  }
  // light runs out along the breaks from the side of the column
  float run = 1.0 - smoothstep(uCrack - 0.1, uCrack, distance(vUv*vec2(1.5, 1.0), vec2(0.18, 0.72))/1.5);
  float edge = (1.0 - smoothstep(0.010, 0.024, b))*run*uEdge;
  vec3 N = normalize(vN);
  float front = step(0.0, dot(N, uEye - vWorld));   // the printed side, whichever way the piece has turned
  if (front < 0.5) N = -N;
  vec3 col = shadePlaque(vWorld, N, vUv, front, edge);
  o = vec4(col/(1.0 + max(col.r, max(col.g, col.b))), 1.0);
}`;

const CDUST_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aS;
uniform mat4 uVP, uModel;
uniform float uDis, uPx, uTime;
uniform sampler2D uCard;
uniform vec3 uGlaze, uMark;
out vec3 vC;
void main(){
  float a = clamp((uDis - aS.z*0.55)/0.45, 0.0, 1.0);    // every grain leaves at its own moment
  if (a <= 0.001 || a >= 0.999) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vC = vec3(0.0); return; }
  vec4 card = textureLod(uCard, aS.xy, 2.0);
  vec3 start = (uModel*vec4((aS.x - 0.5)*${PW.toFixed(1)}, (0.5 - aS.y)*${PH.toFixed(1)}, 8.0, 1.0)).xyz;
  float th = aS.z*40.0 + a*3.4 + uTime*0.3;
  float rr = 26.0 + aS.z*150.0;
  vec3 end = vec3(cos(th)*rr, start.y + (aS.y - 0.5)*520.0*a, sin(th)*rr);
  float e = a*a*(3.0 - 2.0*a);
  vec3 p = mix(start, end, e) + vec3(sin(aS.z*91.0), cos(aS.z*47.0), sin(aS.z*23.0))*70.0*sin(a*3.14159);
  vC = mix(uGlaze, uMark*2.0, clamp(card.r*1.6, 0.0, 1.0));
  gl_Position = uVP*vec4(p, 1.0);
  gl_PointSize = clamp(1.9*uPx/gl_Position.w, 1.0, 4.0)*(1.0 - a*0.6);
}`;

const DUST_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aA;
layout(location=1) in vec3 aB;
uniform mat4 uVP;
uniform float uTime, uSwirl, uPx, uAmt;
uniform vec3 uDustA, uDustB;
out vec3 vC;
void main(){
  if (aB.y > uAmt) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vC = vec3(0.0); return; }
  float th = aA.x + uSwirl*(0.4 + 120.0/(aA.y + 80.0)) + uTime*(0.008 + 0.022*aB.z);
  float y = mod(aA.z + uTime*(1.2 + 5.0*aB.x), 1300.0) - 60.0;
  float wob = sin(uTime*0.2 + aB.z*40.0)*14.0;
  vec3 p = vec3(cos(th)*(aA.y + wob), y, sin(th)*(aA.y + wob));
  vC = aB.x > 0.74 ? uDustB : uDustA;
  gl_Position = uVP*vec4(p, 1.0);
  gl_PointSize = clamp(aA.w*0.8*uPx/gl_Position.w, 1.0, 5.0);
}`;

const QUAD_VS = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2(float((gl_VertexID & 1) << 2), float((gl_VertexID & 2) << 1)); vUv = p*0.5; gl_Position = vec4(p - 1.0, 1.0, 1.0); }`;

const BG_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform vec3 uEye;
uniform mat4 uInvVP;
uniform float uFloor, uExtent, uLime, uBarLine, uBeamGlow, uTitleA, uTitleWipe, uTitleX;
uniform vec4 uBead[4];      // the glass balls: where, and how big
uniform vec4 uBeadLit;
uniform vec3 uLdir, uSig, uSigma;
uniform vec4 uSigP[3];
uniform sampler2D uTitle;
uniform vec4 uTitleRect;
uniform vec3 uTitleInk;
uniform vec2 uRes;
uniform sampler2D uFS, uNoise, uKey;
uniform vec3 uRoom, uShTint, uFloorBeam, uSheen, uFringe, uBounce;
uniform mat4 uLightVP;
${GOBO_GLSL}
// pigment in lime, not paint from a can: it never lies quite even
float lime(vec2 p){ return 1.0 + uLime*((texture(uNoise, p*0.00042).r - 0.5) + (texture(uNoise, p*0.0031).g - 0.5)*0.5); }
void main(){
  vec4 f = uInvVP*vec4(vUv*2.0 - 1.0, 1.0, 1.0);
  vec3 ray = normalize(f.xyz/f.w - uEye);
  vec3 wall = uRoom*lime(ray.xy/(abs(ray.z) + 0.4)*2400.0);
  vec3 col = wall;
  if (ray.y < -0.0005) {
    float t = (uFloor - uEye.y)/ray.y;
    vec3 hit = uEye + ray*t;
    float dist = length(hit.xz);
    float li = lime(hit.xz);
    vec3 fc = uRoom*li;
    vec4 lq = uLightVP*vec4(hit, 1.0);
    vec2 gp = goboAt(lq.xy*0.5 + 0.5);
    vec2 uv = vec2(hit.x, -hit.z)/(2.0*uExtent) + 0.5;
    float win = gobo(gp), key = texture(uKey, uv).r, beam = win*key;
    // sunlight shows the surface: slow clouds in the lime, drifting between yellow and orange
    float cloud = texture(uNoise, hit.xz*0.0011).b*0.6 + texture(uNoise, hit.xz*0.0063).r*0.4;
    vec3 sun = uFloorBeam*(1.0 + uBeamGlow*exp(-dot(hit.xz, hit.xz)/640000.0))*(1.0 + (li - 1.0)*2.2)*(0.9 + 0.2*cloud)*(1.0 - 0.12*dot(gp/uWin.zw, gp/uWin.zw));
    // shadows inside a sunlit room are never empty: the floor throws colour back into them
    vec3 shade = fc + uBounce*exp(-length(max(abs(gp) - uWin.zw, 0.0))/240.0);
    float fr = (1.0 - smoothstep(uWin.z, uWin.z + uSoft, abs(gp.x)))*(1.0 - smoothstep(uWin.w, uWin.w + uSoft, abs(gp.y)));
    fc = mix(shade, sun, beam) + uFringe*mix(fr*(1.0 - fr), win*(1.0 - win), uBarLine)*4.0*key;
    vec4 s = texture(uFS, uv);
    float edge = 1.0 - smoothstep(0.42, 0.5, max(abs(uv.x - 0.5), abs(uv.y - 0.5)));
    float sh = (s.r*0.62 + s.g*0.34)*edge;
    fc = mix(fc, fc*uShTint, sh);
    // glass does not only throw a shadow: the sun comes through it, gathered and turned violet
    for (int i = 0; i < 4; i++) {
      vec3 w = hit - uBead[i].xyz; float R = uBead[i].w, far = dot(w, -uLdir);
      if (R < 0.01) continue;
      float d = length(w + uLdir*far)/R, past = far/R, sz = 0.34 + 0.055*past;
      fc = mix(fc, fc*vec3(0.50, 0.10, 1.12) + uFloorBeam*vec3(0.06, 0.0, 0.22), win*exp(-d*d/(sz*sz))*min(0.92, 9.0/(1.0 + past*0.75))*step(0.0, far));
      float gl = clamp(uBeadLit[i]*R*R*2.0/(dot(w, w) + R*R*1.6), 0.0, 1.0);
      fc = mix(fc, fc*vec3(0.55, 0.26, 1.0) + uSig*uRoom*0.7, gl);
    }
    for (int i = 0; i < 3; i++) { vec3 w = uSigP[i].xyz - hit; float r2 = dot(w, w); float gl = clamp(uSigP[i].w*900.0/(r2 + 900.0)*(0.25 + 0.75*w.y/sqrt(r2 + 1.0)), 0.0, 1.0); fc = mix(fc, fc*vec3(0.55, 0.26, 1.0) + uSig*uRoom*0.9, gl); }
    fc += uSheen*pow(max(dot(reflect(ray, vec3(0.0, 1.0, 0.0)), normalize(vec3(0.32, 0.24, -0.92))), 0.0), 16.0)*(1.0 - sh*0.7);
    col = mix(fc, wall, smoothstep(1500.0, 5200.0, dist));
  }
  if (uTitleA > 0.001) {
    vec2 tq = (gl_FragCoord.xy/uRes - uTitleRect.xy)/uTitleRect.zw;
    if (all(greaterThan(tq, vec2(0.0))) && all(lessThan(tq, vec2(1.0)))) {
      // the name is written outward from the signal, both ways at once
      float dx = abs(tq.x - uTitleX);
      float a = texture(uTitle, vec2(tq.x, 1.0 - tq.y)).a*uTitleA*(1.0 - smoothstep(uTitleWipe - 0.06, uTitleWipe, dx));
      vec3 ink = mix(uTitleInk, uSig*0.95 + 0.03, exp(-pow((dx - uTitleWipe + 0.035)/0.05, 2.0))*step(uTitleWipe, 0.98));
      col = mix(col, ink, a);
    }
  }
  o = vec4(col/(1.0 + max(col.r, max(col.g, col.b))), 1.0);
}`;

const KEY_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform mat4 uLightVP;
uniform highp sampler2DShadow uShadow;
uniform float uFloor, uExtent;
uniform vec3 uLw;
const vec2 PD[12] = vec2[](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
void main(){
  vec3 hit = vec3((vUv.x - 0.5)*2.0*uExtent, uFloor, (0.5 - vUv.y)*2.0*uExtent);
  vec3 s = (uLightVP*vec4(hit, 1.0)).xyz*0.5 + 0.5;
  float sum = 12.0;
  if (s.x > 0.0 && s.y > 0.0 && s.x < 1.0 && s.y < 1.0) {
    sum = 0.0;
    for (int i = 0; i < 12; i++) sum += texture(uShadow, vec3(s.xy + PD[i]*15.3/uLw.x, s.z - 0.0012));
  }
  o = vec4(sum/12.0);
}`;

const FS_OBJ_FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vWorld; in vec3 vRest; in vec2 vWay; flat in int vMat; out vec4 o;
uniform float uFloor, uMoon, uThreadY;
${DRAWN_GLSL}
void main(){
  if (vMat == 7 || undrawn(vMat, vWay, vRest)) discard;
  float h = vWorld.y - uFloor;
  o = vec4(1.0 - smoothstep(0.0, 46.0, h), exp(-h/520.0), 0.0, 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uT;
uniform vec2 uDir;
uniform float uWideK;
void main(){
  // two widths in one pass: the contact shadow stays close, the room shadow spreads
  float r = 0.0, g = 0.0, wr = 0.0, wg = 0.0;
  for (int i = -8; i <= 8; i++) {
    float t = float(i)/8.0;
    float w = exp(-t*t*2.6);
    r += texture(uT, vUv + uDir*t*2.2).r*w; wr += w;
    g += texture(uT, vUv + uDir*t*uWideK).g*w; wg += w;
  }
  o = vec4(r/wr, g/wg, 0.0, 1.0);
}`;

const DOF_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uHdr;
uniform highp sampler2D uDepth;
uniform vec2 uTexel, uClip;
uniform float uFocus, uAp, uMaxR;
float zOf(vec2 uv){ float d = texture(uDepth, uv).r*2.0 - 1.0; return 2.0*uClip.x*uClip.y/(uClip.y + uClip.x - d*(uClip.y - uClip.x)); }
float coc(float z){ return min(uMaxR, abs(z - uFocus)/max(z, 1.0)*uAp); }
vec3 expand(vec3 c){ return c/max(1.0 - max(c.r, max(c.g, c.b)), 0.03); }
void main(){
  vec3 c = expand(texture(uHdr, vUv).rgb);
  float zc = zOf(vUv);
  float cc = coc(zc);
  vec3 sum = min(c, vec3(4.0)); float wsum = 1.0, near = 0.0;
  const float GA = 2.39996323;
  for (int i = 1; i < 52; i++) {
    float fr = sqrt(float(i)/51.0);
    float r = fr*uMaxR;
    float a = float(i)*GA;
    vec2 q = vUv + vec2(cos(a), sin(a))*r*uTexel;
    float zs = zOf(q);
    float cs = coc(zs);
    bool front = zs < zc - 2.0;
    float reach = front ? cs : min(cs, cc*1.6 + 0.5);
    float w = smoothstep(r - 1.2, r + 1.2, reach + 0.5);
    sum += min(expand(texture(uHdr, q).rgb), vec3(4.0))*w; wsum += w;
    if (front) near += w;
  }
  o = vec4(sum/wsum, max(smoothstep(0.7, 2.6, cc), clamp(near/12.0, 0.0, 1.0)));
}`;

const FILL_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uT;
uniform highp sampler2D uDepth;
uniform vec2 uTexel, uClip;
uniform float uFocus, uAp, uMaxR;
float zOf(vec2 uv){ float d = texture(uDepth, uv).r*2.0 - 1.0; return 2.0*uClip.x*uClip.y/(uClip.y + uClip.x - d*(uClip.y - uClip.x)); }
float coc(float z){ return min(uMaxR, abs(z - uFocus)/max(z, 1.0)*uAp); }
const vec2 D[8] = vec2[](vec2(1.0,0.0),vec2(0.51,0.51),vec2(0.0,1.0),vec2(-0.51,0.51),vec2(-1.0,0.0),vec2(-0.51,-0.51),vec2(0.0,-1.0),vec2(0.51,-0.51));
void main(){
  vec4 c = texture(uT, vUv);
  float cc = coc(zOf(vUv));
  float r = max(cc*0.36, max(c.a - smoothstep(0.7, 2.6, cc), 0.0)*uMaxR*0.26);
  vec3 sum = c.rgb;
  for (int i = 0; i < 8; i++) sum += texture(uT, vUv + D[i]*r*uTexel).rgb;
  o = vec4(sum/9.0, c.a);
}`;

const BRIGHT_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform float uThresh; uniform vec2 uDir;
vec3 one(vec2 uv){ vec3 c = texture(uT, uv).rgb; c /= max(1.0 - max(c.r, max(c.g, c.b)), 0.03); float l = max(c.r, max(c.g, c.b)); float k = max(l - uThresh, 0.0); k = k*k/(k + 0.5); return min(c*(k/max(l, 1e-4)), vec3(9.0)); }
void main(){ o = vec4((one(vUv + uDir) + one(vUv - uDir) + one(vUv + vec2(uDir.x, -uDir.y)) + one(vUv + vec2(-uDir.x, uDir.y)))*0.25, 1.0); }`;
const DOWN_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uDir;
void main(){ vec3 s = texture(uT, vUv).rgb*0.5; s += (texture(uT, vUv + uDir).rgb + texture(uT, vUv - uDir).rgb + texture(uT, vUv + vec2(uDir.x, -uDir.y)).rgb + texture(uT, vUv + vec2(-uDir.x, uDir.y)).rgb)*0.125; o = vec4(s, 1.0); }`;
const UP_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uDir; uniform float uK;
void main(){ vec2 a = uDir, b = vec2(uDir.x, 0.0), c = vec2(0.0, uDir.y), d = vec2(uDir.x, -uDir.y);
  vec3 s = texture(uT, vUv).rgb*4.0 + (texture(uT, vUv + b).rgb + texture(uT, vUv - b).rgb + texture(uT, vUv + c).rgb + texture(uT, vUv - c).rgb)*2.0 + texture(uT, vUv + a).rgb + texture(uT, vUv - a).rgb + texture(uT, vUv + d).rgb + texture(uT, vUv - d).rgb;
  o = vec4(s/16.0*uK, 1.0); }`;

// sprites that glow: the signal on its way in, and the bead at the head of every pulse
const SPARK_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aP;        // where, and how big, in millimetres
layout(location=1) in vec4 aC;        // colour, and how solid
uniform mat4 uVP; uniform float uPx;
out vec4 vC; out float vR;
void main(){ gl_Position = uVP*vec4(aP.xyz, 1.0); float s = aP.w*uPx/gl_Position.w; gl_PointSize = clamp(s, 1.5, 900.0); vC = aC; vR = s; }`;
const SPARK_FS = `#version 300 es
precision highp float;
in vec4 vC; in float vR; out vec4 o;
void main(){
  float r = length(gl_PointCoord - 0.5)*2.0; if (r > 1.0) discard;
  float a = vC.a < 0.0 ? smoothstep(1.0, 0.82, r) : pow(1.0 - r, 2.2);         // a solid bead, or a soft glow
  vec3 c = vC.rgb; o = vec4(c/(1.0 + max(c.r, max(c.g, c.b))), 1.0)*a*min(abs(vC.a), 1.0);
}`;

const FINAL_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uHdr, uDof, uBloom;
uniform float uDofOn, uGrain, uTime, uVig, uExposure, uBloomAmt, uCA;
uniform vec2 uHalfTexel;
vec3 neutral(vec3 c){
  const float start = 0.76, desat = 0.15;
  float x = min(c.r, min(c.g, c.b));
  float off = x < 0.08 ? x - 6.25*x*x : 0.04;
  c -= off;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < start) return c;
  float d = 1.0 - start;
  float np = 1.0 - d*d/(peak + d - start);
  c *= np/peak;
  float g = 1.0 - 1.0/(desat*(peak - np) + 1.0);
  return mix(c, vec3(np), g);
}
float grain(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
vec3 fetch(vec2 uv){
  vec3 c = texture(uHdr, uv).rgb;
  c /= max(1.0 - max(c.r, max(c.g, c.b)), 0.03);
  if (uDofOn > 0.5) {
    vec2 h = uHalfTexel;
    vec4 d = texture(uDof, uv)*0.36 + (texture(uDof, uv + vec2(h.x, h.y)) + texture(uDof, uv + vec2(-h.x, h.y)) + texture(uDof, uv + vec2(h.x, -h.y)) + texture(uDof, uv + vec2(-h.x, -h.y)))*0.16;
    c = mix(c, d.rgb, d.a);
  }
  return c;
}
void main(){
  vec2 q = vUv - 0.5;
  // a real lens: the colours part a little toward the corners, and what shines bleeds softly
  vec2 off = q*dot(q, q)*uCA*4.0;
  vec3 c = vec3(fetch(vUv + off).r, fetch(vUv).g, fetch(vUv - off).b);
  c += texture(uBloom, vUv).rgb*uBloomAmt;
  c *= 1.0 - uVig*dot(q, q);
  c = neutral(max(c, 0.0)*uExposure);
  c = mix(12.92*c, 1.055*pow(max(c, vec3(0.0031)), vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
  float n = grain(gl_FragCoord.xy + fract(uTime)*97.0) - 0.5;
  o = vec4(c + n*uGrain, 1.0);
}`;

const FLECK_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aP;
layout(location=1) in vec3 aR;
layout(location=2) in vec3 aT;
uniform mat4 uVP, uCard; uniform float uTime, uPx, uAmt, uSwirl, uForm, uSink;
uniform vec3 uEye, uFwd, uFleckA, uFleckB, uFleckC, uFaceInk;
uniform vec4 uSigP[3];
out vec3 vC; out float vD;
void main(){
  float rr = length(aP.xz), sw = uSwirl*(0.35 + 90.0/(rr + 60.0)) + uTime*0.012;
  float cs = cos(sw), sn = sin(sw);
  float rise = rr < 190.0 ? 15.0 + 22.0*aR.x : 1.2*aR.x;
  vec3 b = vec3(cs*aP.x - sn*aP.z, mod(aP.y + 40.0 + uTime*rise, 1240.0) - 40.0, sn*aP.x + cs*aP.z);
  vec3 p = b + vec3(sin(uTime*0.11 + aR.x*6.28)*9.0, sin(uTime*0.09 + aR.y*6.28)*7.0, cos(uTime*0.10 + aR.z*6.28)*9.0);
  // each fleck has a place in the portrait: they gather into it, hold, and settle into the glaze
  float f = uForm > 0.001 ? smoothstep(0.0, 1.0, clamp((uForm - fract(aR.x*7.0)*0.35)/0.65, 0.0, 1.0)) : 0.0;
  if (f > 0.0) {
    vec3 tp = (uCard*vec4(aT.x, aT.y, aT.z*(1.0 - uSink), 1.0)).xyz;
    vec3 arc = vec3(sin(aR.y*6.28), 0.6 + aR.z, cos(aR.x*6.28))*120.0*sin(f*3.14159);
    p = mix(p, tp, f) + arc*(1.0 - uSink);
  }
  float tw = uTime*(0.4 + aR.y*1.2) + aR.x*40.0;
  vec3 n = normalize(vec3(sin(tw), cos(tw*0.77 + 1.0), sin(tw*0.61 + 2.0)));
  vec3 v = normalize(uEye - p);
  float sp = pow(max(0.0, dot(n, normalize(v + vec3(-0.2, 0.9, 0.35)))), 30.0);
  vC = mix(uFleckA, uFleckB, aR.z) + uFleckC*sp;
  for (int i = 0; i < 3; i++) { vec3 d = uSigP[i].xyz - p; vC += uFleckC*uSigP[i].w*0.55*exp(-dot(d, d)/5200.0); }     // they catch the signal as it goes by
  vC = mix(vC, uFaceInk + uFleckC*0.35*sp, f);
  vD = dot(p - uEye, uFwd);
  gl_Position = uVP*vec4(p, 1.0);
  float show = max(step(0.002, uAmt)*smoothstep(fract(aR.y*13.0) - 0.05, fract(aR.y*13.0) + 0.05, uAmt), f);
  gl_PointSize = mix(clamp(aP.w*0.92*uPx/gl_Position.w, 1.0, uPx/420.0), clamp(2.3*uPx/gl_Position.w, 1.0, 5.0), f)*show*smoothstep(180.0, 340.0, vD)*(1.0 - uSink*f);
}`;
const FLECK_FS = `#version 300 es
precision highp float;
in vec3 vC; out vec4 o;
void main(){ vec2 q = gl_PointCoord - 0.5; float r2 = dot(q, q)*4.0; if (r2 > 1.0) discard; vec2 l = q - vec2(-0.13, -0.15);
  vec3 c = vC*(0.62 + 0.9*r2*smoothstep(-0.3, 0.5, q.y)) + (vC*0.5 + 0.16)*exp(-dot(l, l)*46.0); o = vec4(c/(1.0 + max(c.r, max(c.g, c.b))), 1.0); }`;

/* ---------- GL helpers ---------- */
function program(gl, vs, fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').slice(0, 4).join('\n')); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const name = info.name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}
const b64 = (s) => { const bin = atob(s), n = bin.length, a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = bin.charCodeAt(i); return a; };

function makeNoise(gl) {
  // four channels of periodic value noise, summed over octaves; it tiles, so it can repeat over any surface
  const S = 256, data = new Uint8Array(S * S * 4);
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let ch = 0; ch < 4; ch++) {
    const acc = new Float32Array(S * S);
    let amp = 1, total = 0;
    for (let oct = 0; oct < 5; oct++) {
      const cells = 4 << oct, lat = new Float32Array(cells * cells);
      for (let i = 0; i < lat.length; i++) lat[i] = rnd();
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const fx = x / S * cells, fy = y / S * cells, ix = fx | 0, iy = fy | 0;
        const tx = smooth(fx - ix), ty = smooth(fy - iy);
        const a = lat[iy * cells + ix], b = lat[iy * cells + ((ix + 1) % cells)], c = lat[((iy + 1) % cells) * cells + ix], d = lat[((iy + 1) % cells) * cells + ((ix + 1) % cells)];
        acc[y * S + x] += lerp(lerp(a, b, tx), lerp(c, d, tx), ty) * amp;
      }
      total += amp; amp *= 0.55;
    }
    for (let i = 0; i < S * S; i++) data[i * 4 + ch] = clamp((acc[i] / total - 0.5) * 2.0 + 0.5) * 255;
  }
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return t;
}

/* ---------- the name, drawn once in the page's own Arabic face, and set inside the core ---------- */
function paintName() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'), t = '\u0645\u0646\u0627\u0641';
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = '700 400px "Aref Ruqaa"';
  const m = g.measureText(t), w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, k = Math.min(660 / w, 430 / h);
  g.font = '700 ' + (400 * k).toFixed(1) + 'px "Aref Ruqaa"';
  g.fillText(t, 512 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2 * k, 512 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 * k);
  return c;
}

/* ---------- the plaques: Royal Indigo ink on white, gold along the mends ---------- */
const PLAQUES = [
  { title: 'Manaf', sub: 'COMPUTER ENGINEER  ·  NETWORK SECURITY  ·  EMBEDDED SYSTEMS', art: 'portrait', seed: 7 },
  { title: 'KraftxLab', sub: 'NETWORK ENGINEER  ·  DEC 2025 – PRESENT', art: 'topology', seed: 11 },
  { title: 'Meeza', sub: 'NOC ENGINEER  ·  NOV 2024 – DEC 2025', art: 'ticks', seed: 23 },
  { title: 'Projects', sub: 'FROM HARDWARE PROTOTYPES TO FULL-STACK APPS', art: 'index', seed: 53 },
  { title: 'Skills', sub: 'A LIVE SPECTRUM OF WHAT I WORK WITH', art: 'signal', seed: 61 },
  { title: 'Security', sub: 'DEFENSE IN DEPTH  ·  HANDS-ON SECURITY ENGINEERING', art: 'fort', seed: 37 },
  { title: 'CCNA', sub: 'CISCO CERTIFIED NETWORK ASSOCIATE  ·  2021', art: 'study', seed: 41 },
  { title: 'Terminal', sub: 'SSH SESSION  ·  ENCRYPTED, AND CAPTURED', art: 'nmap', seed: 71 },
  { title: 'Packet Inspector', sub: 'CAREER.PCAPNG  ·  FILTER IT LIKE WIRESHARK', art: 'frames', seed: 83 },
];
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';
function paintPlaque(def, k, portrait) {
  const c = document.createElement('canvas'); c.width = PW * k; c.height = PH * k;
  const g = c.getContext('2d');
  let seed = def.seed * 7919 + 13;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const INK = '#f00';
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'lighter';
  g.scale(k, k);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = INK; g.fillStyle = INK;
  // the name, the big thing on the card
  g.textBaseline = 'alphabetic';
  g.font = '340 78px "Fraunces Mast"';
  try { g.letterSpacing = '-1.6px'; } catch (e) { /* older browsers just set it tighter */ }
  const fitSize = Math.min(78, 78 * (PW - 76) / g.measureText(def.title).width);
  g.font = '340 ' + fitSize.toFixed(1) + 'px "Fraunces Mast"';
  g.fillText(def.title, 34, 93);
  try { g.letterSpacing = '0.9px'; } catch (e) { /* as above */ }
  g.font = '600 9.4px "Instrument Sans"';
  g.fillText(def.sub, 37, 125);
  try { g.letterSpacing = '0px'; } catch (e) { /* as above */ }
  // the engraving
  const A = { x: 196, y: 138, w: 318, h: 196 };
  g.lineWidth = 0.42;
  if (def.art === 'topology') {
    // a hierarchical network, in the manner of an engraved plan: core, distribution, access
    const tier = [[2, A.y + 18], [4, A.y + 86], [10, A.y + 160]];
    const pos = tier.map(([n, y]) => Array.from({ length: n }, (_, i) => [A.x + (i + 0.5) / n * A.w, y]));
    for (let t = 0; t < 2; t++) pos[t].forEach((a, i) => pos[t + 1].forEach((b, j) => {
      const near = Math.abs((i + 0.5) / pos[t].length - (j + 0.5) / pos[t + 1].length);
      if (near < (t === 0 ? 0.62 : 0.3)) { g.beginPath(); g.moveTo(a[0], a[1]); g.bezierCurveTo(a[0], a[1] + 30, b[0], b[1] - 30, b[0], b[1]); g.stroke(); }
    }));
    pos[0].forEach((a) => { g.beginPath(); g.arc(a[0], a[1], 10, 0, 6.2832); g.save(); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fill(); g.restore(); g.lineWidth = 0.9; g.stroke(); g.lineWidth = 0.42; g.beginPath(); g.moveTo(a[0] - 6, a[1]); g.lineTo(a[0] + 6, a[1]); g.moveTo(a[0], a[1] - 6); g.lineTo(a[0], a[1] + 6); g.stroke(); });
    pos[1].forEach((a) => { g.save(); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(a[0] - 16, a[1] - 7, 32, 14); g.restore(); g.lineWidth = 0.8; g.strokeRect(a[0] - 16, a[1] - 7, 32, 14); g.lineWidth = 0.42; for (let x = -12; x <= 12; x += 4.8) { g.beginPath(); g.rect(a[0] + x - 1.3, a[1] - 2, 2.6, 4); g.stroke(); } });
    pos[2].forEach((a) => { g.save(); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(a[0] - 8, a[1] - 5, 16, 10); g.restore(); g.lineWidth = 0.6; g.strokeRect(a[0] - 8, a[1] - 5, 16, 10); g.lineWidth = 0.42; g.beginPath(); g.moveTo(a[0], a[1] + 5); g.lineTo(a[0], a[1] + 14); g.moveTo(a[0] - 4, a[1] + 14); g.lineTo(a[0] + 4, a[1] + 14); g.stroke(); });
  } else if (def.art === 'portrait') {
    // the portrait, cut as a line engraving, in the same ink as everything else
    const P = FACE, px = PW - 20 - P, py = PH - 16 - P;
    if (portrait) {
      const tc = document.createElement('canvas'); tc.width = tc.height = Math.round(P * k);
      const tg = tc.getContext('2d');
      tg.drawImage(portrait, 0, 0, tc.width, tc.height);
      tg.globalCompositeOperation = 'multiply'; tg.fillStyle = '#f00'; tg.fillRect(0, 0, tc.width, tc.height);
      g.drawImage(tc, px, py, P, P);
    }
  } else if (def.art === 'index') {
    // the catalogue of builds, with its dotted leaders
    const list = typeof Inspector !== 'undefined' ? Inspector.CAREER.filter((q) => q.type === 'project' && !q.hidden) : [];
    list.forEach((q, i) => {
      const y = 145 + i * 15.3, name = q.title.replace(' (this portfolio)', '');
      g.font = '340 12.6px "Fraunces Mast"'; g.fillText(name, A.x, y);
      const w = g.measureText(name).width;
      g.font = '600 7px ' + MONO; g.textAlign = 'right'; g.fillText(q.proto, A.x + A.w, y); g.textAlign = 'left';
      g.lineWidth = 0.34; g.setLineDash([0.7, 2.4]); g.beginPath(); g.moveTo(A.x + w + 5, y - 1); g.lineTo(A.x + A.w - 20, y - 1); g.stroke(); g.setLineDash([]);
    });
  } else if (def.art === 'signal') {
    // the skills as a spectrum, with The Signal, the M-shaped waveform, running above
    const data = typeof SKILLS !== 'undefined' ? SKILLS : [];
    const top = 140, sh = 46;
    g.lineWidth = 0.26;
    for (let x = 0; x <= 12; x++) { g.beginPath(); g.moveTo(A.x + x / 12 * A.w, top); g.lineTo(A.x + x / 12 * A.w, top + sh); g.stroke(); }
    for (let y = 0; y <= 4; y++) { g.beginPath(); g.moveTo(A.x, top + y / 4 * sh); g.lineTo(A.x + A.w, top + y / 4 * sh); g.stroke(); }
    const M2 = (u) => (Math.abs(u) > 1.2 ? 0 : Math.exp(-((u + 0.42) ** 2) * 26) + Math.exp(-((u - 0.42) ** 2) * 26) - 0.75 * Math.exp(-(u ** 2) * 34));
    g.lineWidth = 1.1; g.beginPath();
    for (let x = 0; x <= A.w; x += 1.5) { const y = top + sh / 2 - sh * 0.34 * (0.14 * Math.sin(x * 0.09) + 1.1 * M2((x - A.w * 0.5) / 44)); if (x) g.lineTo(A.x + x, y); else g.moveTo(A.x + x, y); }
    g.stroke();
    g.font = '600 6.4px ' + MONO; g.fillText('CH1  THE SIGNAL', A.x + 3, top + sh - 3);
    const base = 318, area = 104, gap = 7, bw = (A.w - gap * (data.length - 1)) / (data.length || 1), SEG = 16;
    data.forEach((d, i) => {
      const x = A.x + i * (bw + gap), lit = Math.round(d.p / 100 * SEG);
      for (let q = 0; q < SEG; q++) {
        const y = base - (q + 1) * area / SEG;
        if (q < lit) g.fillRect(x, y, bw, area / SEG - 1.5);
        else { g.lineWidth = 0.22; g.strokeRect(x, y, bw, area / SEG - 1.5); }
      }
      g.font = '600 7px ' + MONO; g.textAlign = 'center';
      g.fillText(d.k, x + bw / 2, base + 10);
      g.textAlign = 'left';
    });
  } else if (def.art === 'nmap') {
    // what the terminal answers
    const ports = typeof NMAP_PORTS !== 'undefined' ? NMAP_PORTS : [];
    const x = 190, lh = 14.8;
    let y = 150;
    const line = (t, w) => { g.font = (w || '400') + ' 8px ' + MONO; g.fillText(t, x, y); y += lh; };
    line('manaf@os:~$ nmap manaf', '700');
    line('Starting Nmap 7.95 · scanning manaf (10.24.0.1)');
    line('Host is up (0.0004s latency).');
    line('PORT      STATE    SERVICE     VERSION', '700');
    ports.forEach(([a, b, c0, d]) => line(a.padEnd(10) + b.padEnd(9) + c0.padEnd(12) + d));
    line('manaf@os:~$ _', '700');
  } else if (def.art === 'frames') {
    // career.pcapng, as printed
    const list = typeof Inspector !== 'undefined' ? Inspector.CAREER.filter((q) => !q.hidden).slice(0, 13) : [];
    const x0 = 176, W2 = 338, top = 136, rh = 11.8, cols = [0, 20, 52, 122];
    g.font = '700 6.8px ' + MONO;
    ['No.', 'Proto', 'Destination', 'Info'].forEach((h, i) => g.fillText(h, x0 + cols[i] + 2, top));
    g.lineWidth = 0.5; g.beginPath(); g.moveTo(x0, top + 3.4); g.lineTo(x0 + W2, top + 3.4); g.stroke();
    list.forEach((q, i) => {
      const y = top + 13 + i * rh, sel = q.id === 'kraftxlab';
      if (sel) { g.fillStyle = INK; g.fillRect(x0, y - 8.6, W2, rh); g.save(); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; }
      g.font = '400 6.6px ' + MONO;
      const info = q.title + ' · ' + q.org;
      [String(i + 1), q.proto, q.host, info.length > 44 ? info.slice(0, 43) + '…' : info].forEach((t, c0) => g.fillText(t, x0 + cols[c0] + 2, y));
      if (sel) g.restore();
    });
    g.fillStyle = INK;
    g.font = '400 6px ' + MONO;
    ['0000  02 6b 72 61 66 74 2a 02  4d 41 4e 41 46 08 00 45   .kraft*.MANAF..E', '0010  00 d4 1c 7a 40 00 40 06  00 00 0a 18 00 01 0a 22   ...z@.@........"', '0020  3f 91 c4 11 01 bb 2d 0e  91 a7 00 00 00 01 50 18   ?.....-.......P.'].forEach((t, i) => g.fillText(t, x0 + 2, 310 + i * 9.5));
  } else if (def.art === 'ticks') {
    // exactly 5,000 marks, one for each ticket
    const cols = 100, rows = 50, W = 318, cw = W / cols, ch = 190 / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = A.x + (i + 0.5) * cw + (rnd() - 0.5) * 0.5, y = A.y + (j + 0.5) * ch, a = (rnd() - 0.5) * 0.5, h = ch * (0.32 + rnd() * 0.12);
      g.lineWidth = 0.34 + rnd() * 0.3;
      g.beginPath(); g.moveTo(x - Math.sin(a) * h, y - Math.cos(a) * h); g.lineTo(x + Math.sin(a) * h, y + Math.cos(a) * h); g.stroke();
    }
  } else if (def.art === 'fort') {
    // a redoubt, as the old fortification plans drew them
    const cx = A.x + A.w * 0.54 + 15, cy = A.y + A.h * 0.5 + 3;
    const star = (R, r, n, rot) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i / (n * 2) * 6.2832, q = i % 2 ? r : R; const px = cx + Math.cos(a) * q, py = cy + Math.sin(a) * q; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); };
    for (let q = 0; q < 34; q++) { const a = q / 34 * 6.2832; g.lineWidth = 0.3; g.beginPath(); g.moveTo(cx + Math.cos(a) * 80, cy + Math.sin(a) * 80); g.lineTo(cx + Math.cos(a) * 98, cy + Math.sin(a) * 98); g.stroke(); }
    g.lineWidth = 1.0; star(84, 58, 5, -1.5708); g.stroke();
    g.lineWidth = 0.42; star(76, 52, 5, -1.5708); g.stroke(); star(68, 46, 5, -1.5708); g.stroke();
    g.lineWidth = 0.7; star(34, 22, 5, -1.5708 + 0.628); g.stroke();
    g.lineWidth = 0.42; g.beginPath(); g.arc(cx, cy, 11, 0, 6.2832); g.stroke();
    for (let i = 0; i < 5; i++) { const a = -1.5708 + i / 5 * 6.2832; g.setLineDash([2.2, 2.4]); g.beginPath(); g.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12); g.lineTo(cx + Math.cos(a) * 130, cy + Math.sin(a) * 130); g.stroke(); g.setLineDash([]); }
    g.font = 'italic 400 9px Fraunces'; g.textAlign = 'center';
    [['monitor', -1.5708], ['alert', -0.31], ['correlate', 0.94], ['enforce', 2.2], ['detect', 3.46]].forEach(([t, a]) => g.fillText(t, cx + Math.cos(a) * 112, cy + Math.sin(a) * 112 + 3));
    g.font = 'italic 400 13px Fraunces'; g.textAlign = 'left'; g.fillText('Redoubt', A.x - 2, A.y + A.h - 2);
    g.textAlign = 'left';
  } else if (def.art === 'study') {
    // certified, and still studying
    const x = A.x + 68, top = A.y + 22;
    g.font = 'italic 400 15px Fraunces'; g.fillText('In progress', x, top);
    g.lineWidth = 0.42; g.beginPath(); g.moveTo(x, top + 7); g.lineTo(x + 232, top + 7); g.stroke();
    g.font = '340 25px Fraunces';
    [['ISC2 SSCP', 'Systems Security Certified Practitioner'], ['CCNP SCOR', '350-701, Security Core'], ['HTB CDSA', 'Certified Defensive Security Analyst']].forEach(([a, b], i) => {
      const y = top + 34 + i * 49;
      g.font = '340 25px Fraunces'; g.fillText(a, x, y);
      g.font = '500 8.6px "Instrument Sans"'; g.fillText(b, x, y + 13.5);
      g.lineWidth = 0.3; g.beginPath(); g.moveTo(x, y + 21); g.lineTo(x + 232, y + 21); g.stroke();
    });
  } else {
    // circuit traces, routed the way a board is, with the parts from the bench along them
    const labels = ['ESP32-C6', 'MPU6050', 'MAX30102', 'L298N', 'Raspberry Pi', 'TF Lite', 'TDS, pH', 'GSR'];
    const row = (i) => A.y + 8 + i * 15;
    for (let i = 0; i < 13; i++) {
      let x = A.x + 4, y = row(i);
      g.lineWidth = 0.42 + (i % 4 === 0 ? 0.4 : 0);
      g.beginPath(); g.moveTo(x, y);
      for (let t = 0; t < 7; t++) {
        const run = 16 + rnd() * 40, d = (rnd() - 0.5) > 0 ? 1 : -1, j = 6 + rnd() * 10;
        x += run; if (x > A.x + A.w - 16) break; g.lineTo(x, y);
        if (rnd() > 0.45 && y + d * j > A.y && y + d * j < A.y + A.h - 6) { x += j; y += d * j; g.lineTo(x, y); }
      }
      g.stroke();
      g.beginPath(); g.arc(x, y, 1.9, 0, 6.2832); g.stroke();
    }
    g.font = '600 7.4px "Instrument Sans"';
    labels.forEach((t, i) => { const x = A.x + 12 + (i % 4) * 78, y = A.y + 34 + Math.floor(i / 4) * 92; const w = g.measureText(t).width + 8; g.save(); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(x - 4, y - 8.5, w, 12); g.restore(); g.lineWidth = 0.5; g.strokeRect(x - 4, y - 8.5, w, 12); g.fillText(t, x, y); });
  }
  // the line in the metal, the same width as in the M. The signal comes in from the side of the column, runs both ways
  // round the edge, and ends in two dots: an open ring, like the one around the logo. Green is the line, blue is how far along it.
  const l = document.createElement('canvas'); l.width = c.width; l.height = c.height;
  const q = l.getContext('2d'); q.scale(k, k); q.lineCap = 'butt';
  const e = 14, nx = NIPX - 3.5, ny = NIPY - 2.5, mid = PH * 0.5;
  const ways = [[[-2, mid], [e, mid], [e, e], [PW - e - nx, e], [PW - e, e + ny], [PW - e, mid - 28]], [[-2, mid], [e, mid], [e, PH - e - ny], [e + nx, PH - e], [PW - e, PH - e], [PW - e, mid + 28]]];
  // and one line runs on into the drawing, turning at 45 degrees the way a board is routed
  const into = (x, y, turn = 60) => { const d = Math.abs(y - mid); ways.push(d < 1 ? [[-2, mid], [e, mid], [x, mid]] : [[-2, mid], [e, mid], [turn, mid], [turn + d, y], [x, y]]); };
  if (def.art === 'portrait') ways.push([[-2, mid], [e, mid], [104, mid], [141, mid + 37], [141, 268]]);      // down into the core
  else if (def.art === 'topology') into(A.x + A.w / 4 - 10, A.y + 18);                                       // to the first router
  else if (def.art === 'ticks') into(A.x - 7, A.y + 95, 104);
  else if (def.art === 'index') into(A.x - 8, 145 + 15.3 - 4);                                              // to the flagship
  else if (def.art === 'signal') into(A.x + 2, 163, 84);                                                    // it becomes the waveform
  else if (def.art === 'fort') into(A.x + A.w * 0.54 + 4, A.y + A.h / 2 + 3, 104);                             // through the walls, to the middle
  else if (def.art === 'nmap') into(182, 147.4);
  else if (def.art === 'frames') into(168, 136 + 13 + Math.max(0, (typeof Inspector !== 'undefined' ? Inspector.CAREER.filter((v) => !v.hidden) : []).findIndex((v) => v.id === 'kraftxlab')) * 11.8 - 2.7, 84);
  else if (def.art === 'study') [0, 1, 2].forEach((n) => into(A.x + 58, A.y + 48 + n * 49, 84));           // to all three
  const blue = (u) => 'rgb(0,255,' + Math.round(8 + 247 * u) + ')', width = LOGO.D.traces.width * LOGO.K;
  for (const way of ways) {
    const len = way.map((p, i) => (i ? Math.hypot(p[0] - way[i - 1][0], p[1] - way[i - 1][1]) : 0)), all = len.reduce((a, b) => a + b, 0);
    let run = 0; q.lineWidth = width;
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1], way[i]], n = Math.ceil(len[i] / 4), dx = (b[0] - a[0]) / len[i], dy = (b[1] - a[1]) / len[i];
      for (let j = 0; j < n; j++) { const u0 = len[i] * j / n, u1 = Math.min(len[i], len[i] * (j + 1) / n + 0.35); q.strokeStyle = blue((run + u0) / all); q.beginPath(); q.moveTo(a[0] + dx * u0, a[1] + dy * u0); q.lineTo(a[0] + dx * u1, a[1] + dy * u1); q.stroke(); }
      run += len[i];
      q.fillStyle = blue(run / all); q.beginPath(); q.arc(b[0], b[1], i === way.length - 1 ? 4 : width / 2, 0, 6.2832); q.fill();
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(l, 0, 0);
  return c;
}

/* ---------- page furniture ---------- */
const THEME_KEY = 'manaf-room';
const lightsBtn = $('#lights');
function paintTheme() {
  const night = root.dataset.theme === 'night';
  lightsBtn.textContent = night ? 'Lights on' : 'Lights off';
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = night ? '#0D0C0B' : '#D3CCBE';
}
paintTheme();

const canvas = $('#scene');
const chapters = $$('.chapter');
const panels = chapters.map((c) => c.querySelector('.panel'));

let vw = document.documentElement.clientWidth, vh = innerHeight, dpr = 1, wide = true;
let ys = [], lastY = 0;

/* ---------- renderer ---------- */
const NEAR = 40, FAR = 9000;
const XF = 16;                     // numbers per piece: place, turn, pivot and size, state
const SPARKS = 900;
const THREAD_Y = 420;              // where the middle of the view is, once the parts hang apart
class Scene {
  constructor(data) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('no float render targets');
    gl.getExtension('OES_texture_float_linear');
    this.gl = gl;
    this.d = data;
    this.N = data.pieces.length;
    this.obj = program(gl, COMMON_VS, OBJ_FS);
    this.depth = program(gl, COMMON_VS, DEPTH_FS);
    this.heightP = program(gl, COMMON_VS, HEIGHT_FS);
    this.aoP = program(gl, QUAD_VS, AO_FS);
    this.fsObj = program(gl, COMMON_VS, FS_OBJ_FS);
    this.bg = program(gl, QUAD_VS, BG_FS);
    this.blur = program(gl, QUAD_VS, BLUR_FS);
    this.dof = program(gl, QUAD_VS, DOF_FS);
    this.fill = program(gl, QUAD_VS, FILL_FS);
    this.final = program(gl, QUAD_VS, FINAL_FS);
    this.bright = program(gl, QUAD_VS, BRIGHT_FS);
    this.down = program(gl, QUAD_VS, DOWN_FS);
    this.up = program(gl, QUAD_VS, UP_FS);
    this.spark = program(gl, SPARK_VS, SPARK_FS);
    this.key = program(gl, QUAD_VS, KEY_FS);
    this.fleck = program(gl, FLECK_VS, FLECK_FS);
    this.plaque = program(gl, PLAQUE_VS, PLAQUE_FS);
    this.plaqueDepth = program(gl, PLAQUE_VS, `#version 300 es
      precision highp float; in vec3 vWorld; out vec4 o; void main(){ o = vec4(1.0); }`);
    this.cells = program(gl, CELL_VS, CELL_FS);
    this.cdust = program(gl, CDUST_VS, FLECK_FS);
    this.dust = program(gl, DUST_VS, FLECK_FS);
    this.quadVao = gl.createVertexArray();

    // mesh
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data.v, gl.STATIC_DRAW);
    const SB = data.stride * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, SB, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, SB, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, SB, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.i, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.ni = data.ni;

    // shard transforms
    this.xfData = new Float32Array(this.N * XF);
    this.xf = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.xf);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, XF / 4, this.N, 0, gl.RGBA, gl.FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    this.noise = makeNoise(gl);

    // shadow map
    this.SM = innerWidth < 900 ? 1024 : 2048;
    this.smTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.smTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.SM, this.SM);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.smFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.smFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.smTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);

    // floor shadow
    this.FS = 512; this.extent = 1500;
    this.fs = [this.colorTarget(this.FS, this.FS, gl.RGBA8, true), this.colorTarget(this.FS, this.FS, gl.RGBA8, true), this.colorTarget(this.FS, this.FS, gl.RGBA8, true)];
    this.fsDepth = gl.createRenderbuffer();
    this.KS = innerWidth < 900 ? 512 : 1024;
    this.fk = [this.colorTarget(this.KS, this.KS, gl.RGBA8, true), this.colorTarget(this.KS, this.KS, gl.RGBA8, true)];

    // motes of light: exactly 5,000, one for each ticket. A good part of them rise up the column.
    const F = new Float32Array(5000 * 7);
    let seed = 90210; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 5000; i++) {
      const a = rnd() * 6.2832, r = rnd() < 0.42 ? 18 + rnd() * rnd() * 170 : 190 + Math.pow(rnd(), 0.7) * 820, y = rnd() * 1200;
      F.set([Math.cos(a) * r, y, Math.sin(a) * r, 1.3 + rnd() * rnd() * 3.0, rnd(), rnd(), rnd()], i * 7);
    }
    this.fleckVao = gl.createVertexArray();
    gl.bindVertexArray(this.fleckVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, F, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    this.faceBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.faceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(5000 * 3), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);

    // the plaque: a slab of the same metal as the M, with two of its corners cut the same way
    const mesh = (() => {
      const w = PW / 2, h = PH / 2, k = LOGO.slab([[-w + NIPX, -h], [w, -h], [w, h - NIPY], [w - NIPX, h], [-w, h], [-w, -h + NIPY]], -PT / 2, PT / 2, { b: 3.6, f: 1.0, bb: 2.4, r: 2.2, seg: 5 });
      const n = k.v.length / k.stride, v = new Float32Array(n * 9);
      for (let i = 0; i < n; i++) { const q = i * k.stride; v.set([k.v[q], k.v[q + 1], k.v[q + 2], k.v[q + 3], k.v[q + 4], k.v[q + 5], k.v[q] / PW + 0.5, 0.5 - k.v[q + 1] / PH, 0], i * 9); }
      return { v, ix: new Uint16Array(k.i) };
    })();
    this.pVao = gl.createVertexArray();
    gl.bindVertexArray(this.pVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.ix, gl.STATIC_DRAW);
    this.pCount = mesh.ix.length;

    // the grains a plaque turns into
    const small = innerWidth < 900;
    this.nGrain = small ? 5000 : 14000;
    const G = new Float32Array(this.nGrain * 3);
    for (let i = 0; i < this.nGrain; i++) G.set([rnd(), rnd(), rnd()], i * 3);
    this.gVao = gl.createVertexArray();
    gl.bindVertexArray(this.gVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, G, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);

    // porcelain dust and specks of ink, hanging around the column
    this.nDust = small ? 9000 : 24000;
    const D = new Float32Array(this.nDust * 7);
    for (let i = 0; i < this.nDust; i++) {
      const r = 40 + Math.pow(rnd(), 1.5) * 1250;
      D.set([rnd() * 6.2832, r, rnd() * 1300, 0.7 + rnd() * rnd() * 2.0, rnd(), rnd(), rnd()], i * 7);
    }
    this.dVao = gl.createVertexArray();
    gl.bindVertexArray(this.dVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    gl.bindVertexArray(null);

    // the signal's own light, as sprites
    this.sVao = gl.createVertexArray(); this.sBuf = gl.createBuffer();
    gl.bindVertexArray(this.sVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.sBuf);
    gl.bufferData(gl.ARRAY_BUFFER, SPARKS * 32, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);

    this.cards = [];
    this.titleTex = null;
    this.W = 0; this.H = 0;
    this.dirty = true;
  }

  setCards(list) {
    const gl = this.gl;
    this.cards = list.map((c) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic');
      if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return t;
    });
    this.dirty = true;
  }

  // where each of the 5,000 flecks goes to make the portrait, in the card's own coordinates
  setFace(img) {
    const gl = this.gl, S = 165, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, S, S);
    const px = g.getImageData(0, 0, S, S).data, cand = [], wts = [];
    let total = 0;
    for (let i = 0; i < S * S; i++) { const v = px[i * 4]; if (v > 60) { cand.push(i); total += v; wts.push(total); } }
    if (cand.length < 50) return;
    let seed = 1234; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const T = new Float32Array(5000 * 3), P = FACE, px0 = PW - 20 - P, py0 = PH - 16 - P;
    for (let k = 0; k < 5000; k++) {
      const r = rnd() * total; let lo = 0, hi = wts.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (wts[m] < r) lo = m + 1; else hi = m; }
      const i = cand[lo], u = ((i % S) + rnd()) / S, v = (Math.floor(i / S) + rnd()) / S;
      T[k * 3] = px0 + u * P - PW / 2; T[k * 3 + 1] = PH / 2 - (py0 + v * P); T[k * 3 + 2] = PT / 2 + 1.5 + rnd() * 2.5;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.faceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, T, gl.STATIC_DRAW);
    this.hasFace = true;
  }

  setTitle(c) {
    const gl = this.gl;
    if (!this.titleTex) this.titleTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.titleTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.dirty = true;
  }

  colorTarget(w, h, internal, linear) {
    const gl = this.gl, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }

  setName(name) {
    const gl = this.gl;
    const up = (c) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic');
      if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return t;
    };
    this.nameTex = up(name);
    this.dirty = true;
  }

  resize(w, h, ratio) {
    const gl = this.gl, W = Math.max(2, Math.round(w * ratio)), H = Math.max(2, Math.round(h * ratio));
    if (W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    canvas.width = W; canvas.height = H;
    const del = (t) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } };
    del(this.hdr); del(this.half); del(this.half2);
    if (this.depthTex) { gl.deleteTexture(this.depthTex); gl.deleteFramebuffer(this.depthFb); }
    if (this.msFb) { gl.deleteFramebuffer(this.msFb); gl.deleteRenderbuffer(this.msColor); gl.deleteRenderbuffer(this.msDepth); }
    // not every GPU can multisample a float target; the list says what this one offers
    let samples = 0;
    const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    if (offered) for (const v of offered) if (v <= 4 && v > samples) samples = v;
    this.msColor = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.msColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, W, H);
    this.msDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.msDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
    this.msFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.msDepth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('render target incomplete');
    this.hdr = this.colorTarget(W, H, gl.RGBA16F, true);
    this.half = this.colorTarget(Math.ceil(W / 2), Math.ceil(H / 2), gl.RGBA16F, true);
    this.half2 = this.colorTarget(Math.ceil(W / 2), Math.ceil(H / 2), gl.RGBA16F, true);
    (this.bl || []).forEach(del);
    this.bl = [4, 8, 16, 32, 64].map((k) => this.colorTarget(Math.max(2, Math.ceil(W / k)), Math.max(2, Math.ceil(H / k)), gl.RGBA16F, true));
    this.depthTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, W, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.depthFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.depthFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    this.dirty = true;
  }

  bindXf(prog, s) {
    const gl = this.gl, u = prog.u;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.xf);
    gl.uniform1i(u.uXf, 0);
    gl.uniform1f(u.uDraw, s.sig.draw); gl.uniform1f(u.uOrbit, s.sig.orbit); gl.uniform1f(u.uThread, s.sig.thread);
    gl.uniform1f(u.uMoon, 1 - LOGO.D.orbit.at / 360); gl.uniform1f(u.uThreadY, THREAD_Y);
  }

  bindSignal(prog, s) {
    const gl = this.gl, u = prog.u;
    gl.uniform1fv(u.uS, s.sig.s); gl.uniform1f(u.uPower, s.sig.power);
    gl.uniform4fv(u.uSigP, s.sig.lights); gl.uniform3fv(u.uSig, s.env.sig);
  }

  // the logo in its place, seen from the front: first how far forward each point stands, then how open it is to the room
  bake() {
    const gl = this.gl, S = innerWidth < 900 ? 640 : 1280, x = this.xfData;
    this.d.pieces.forEach((p, i) => { x.set([p.c[0], p.c[1], p.c[2], 0, 0, 0, 0, 1, p.c[0], p.c[1], p.c[2], 1, 0, 1, 0, p.kind === 'orbit' || p.kind === 'thread' ? 0 : 1], i * XF); });
    gl.bindTexture(gl.TEXTURE_2D, this.xf);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, XF / 4, this.N, gl.RGBA, gl.FLOAT, x);
    this.height = this.colorTarget(S, S, gl.RGBA16F, true); this.aoT = this.colorTarget(S, S, gl.RGBA8, true);
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, S, S);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.height.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.viewport(0, 0, S, S);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.clearBufferfv(gl.COLOR, 0, [-60, 0, 0, 1]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    gl.useProgram(this.heightP.p);
    this.bindXf(this.heightP, { sig: { draw: 1e5, orbit: 1, thread: 0 } });
    gl.uniformMatrix4fv(this.heightP.u.uVP, false, M.mul(M.ortho(-190, 190, -206, 206, 1, 1000), M.look([0, 202, 500], [0, 202, 0], [0, 1, 0])));
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_INT, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.aoT.fb); gl.bindVertexArray(this.quadVao);
    gl.useProgram(this.aoP.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.height.tex);
    gl.uniform1i(this.aoP.u.uT, 0); gl.uniform2f(this.aoP.u.uSize, 380, 412);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  draw(s) {
    const gl = this.gl, W = this.W, H = this.H;
    gl.bindTexture(gl.TEXTURE_2D, this.xf);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, XF / 4, this.N, gl.RGBA, gl.FLOAT, this.xfData);

    // 1. shadow map, from the key light. Its view closes in on the logo when the logo is whole, so its shadows stay fine.
    const L = s.env.BC[0];
    const lightDir = [L[0], L[1], L[2]];
    const lw = s.lw, lc = s.lc;
    const lEye = V.add(lc, V.mul(lightDir, 1500));
    const lView = M.look(lEye, lc, Math.abs(lightDir[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0]);
    const lProj = M.ortho(-lw, lw, -lw, lw, 300, 2800);
    const lightVP = M.mul(lProj, lView);
    const o = V.sub(lc, [0, 120, 0]);
    const uLw = [lw * 2, o[0] * lView[0] + o[1] * lView[4] + o[2] * lView[8], o[0] * lView[1] + o[1] * lView[5] + o[2] * lView[9]];
    const fs = this.fs;
    const still = s.still && this.shadowsDone;
    this.shadowsDone = !!s.still;
    if (!still) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.smFb);
    gl.viewport(0, 0, this.SM, this.SM);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3.0);
    gl.useProgram(this.depth.p);
    this.bindXf(this.depth, s);
    gl.uniformMatrix4fv(this.depth.u.uVP, false, lightVP);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_INT, 0);
    if (s.plaques.length) {
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.plaqueDepth.p);
      gl.uniformMatrix4fv(this.plaqueDepth.u.uVP, false, lightVP);
      gl.bindVertexArray(this.pVao);
      for (const q of s.plaques) if (q.d < 0.5) { gl.uniformMatrix4fv(this.plaqueDepth.u.uModel, false, q.model); gl.drawElements(gl.TRIANGLES, this.pCount, gl.UNSIGNED_SHORT, 0); }
      gl.enable(gl.CULL_FACE);
      gl.bindVertexArray(this.vao);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // 2. floor shadow: seen from straight above, kept soft
    gl.bindFramebuffer(gl.FRAMEBUFFER, fs[0].fb);
    gl.viewport(0, 0, this.FS, this.FS);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.fsObj.p);
    this.bindXf(this.fsObj, s);
    const E = this.extent;
    const top = M.mul(M.ortho(-E, E, -E, E, 0, 4000), M.look([0, 2000, 0], [0, 0, 0], [0, 0, -1]));
    gl.uniformMatrix4fv(this.fsObj.u.uVP, false, top);
    gl.uniform1f(this.fsObj.u.uFloor, this.d.floor);
    gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_INT, 0);
    gl.disable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
    gl.bindVertexArray(this.quadVao);
    gl.useProgram(this.blur.p);
    gl.uniform1i(this.blur.u.uT, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fs[0].tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fs[1].fb);
    gl.uniform2f(this.blur.u.uDir, 2.4 / this.FS, 0);
    gl.uniform1f(this.blur.u.uWideK, 11.0 * 2.4 / 2.2);
    // r spreads by uDir*2.2, g by uDir*uWideK
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, fs[1].tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fs[2].fb);
    gl.uniform2f(this.blur.u.uDir, 0, 2.4 / this.FS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // the sun's shadow on the floor: worked out once over the whole floor, then blurred, so it stays smooth
    const fk = this.fk;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fk[0].fb);
    gl.viewport(0, 0, this.KS, this.KS);
    gl.useProgram(this.key.p);
    gl.uniformMatrix4fv(this.key.u.uLightVP, false, lightVP);
    gl.uniform1f(this.key.u.uFloor, this.d.floor);
    gl.uniform1f(this.key.u.uExtent, this.extent);
    gl.uniform3fv(this.key.u.uLw, uLw);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.smTex); gl.uniform1i(this.key.u.uShadow, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(this.blur.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(this.blur.u.uWideK, 1.0);
    gl.bindTexture(gl.TEXTURE_2D, fk[0].tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fk[1].fb);
    gl.uniform2f(this.blur.u.uDir, 1.3 / this.KS, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, fk[1].tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fk[0].fb);
    gl.uniform2f(this.blur.u.uDir, 0, 1.3 / this.KS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 3. the scene, into a multisampled linear target
    const view = M.look(s.eye, s.tgt, s.up || [0, 1, 0]);
    const aspect = W / H;
    const proj = M.persp(s.fov, aspect, NEAR, FAR, s.shift[0], s.shift[1]);
    const vp = M.mul(proj, view);
    const fwd = V.norm(V.sub(s.tgt, s.eye));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFb);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    const O = this.obj;
    gl.useProgram(O.p);
    this.bindXf(O, s);
    this.bindSignal(O, s);
    gl.uniformMatrix4fv(O.u.uVP, false, vp);
    gl.uniform3fv(O.u.uEye, s.eye);
    gl.uniform3fv(O.u.uLdir, lightDir);
    gl.uniformMatrix4fv(O.u.uLightVP, false, lightVP);
    gl.uniform1f(O.u.uTime, s.time);
    gl.uniform1f(O.u.uIdle, s.sig.moons);
    gl.uniform1f(O.u.uCoreH, LOGO.K * 70.5);
    gl.uniform1f(O.u.uShadowR, 3.0 / uLw[0]);
    gl.uniform1f(O.u.uGlow, s.env.glow);
    for (const k of ['cream', 'break', 'dark', 'violet', 'violetF', 'inlay', 'sigma']) gl.uniform3fv(O.u['u' + k[0].toUpperCase() + k.slice(1)], s.env[k]);
    gl.uniform1f(O.u.uSoft, s.env.soft);
    gl.uniform4fv(O.u.uWin, s.win); gl.uniform3fv(O.u.uLw, uLw);
    this.bindEnv(O, s.env);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.smTex); gl.uniform1i(O.u.uShadow, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.uniform1i(O.u.uNoise, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.nameTex); gl.uniform1i(O.u.uName, 3);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.height.tex); gl.uniform1i(O.u.uHeight, 4);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.aoT.tex); gl.uniform1i(O.u.uAO, 6);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_INT, 0);
    gl.disable(gl.CULL_FACE);

    const px = H / (2 * Math.tan(s.fov / 2));
    // the plaques
    if (s.plaques.length) {
      const setup = (Pq) => {
        gl.useProgram(Pq.p);
        gl.uniformMatrix4fv(Pq.u.uVP, false, vp);
        gl.uniform3fv(Pq.u.uEye, s.eye);
        gl.uniformMatrix4fv(Pq.u.uLightVP, false, lightVP);
        gl.uniform1f(Pq.u.uShadowR, 3.8 / uLw[0]);
        gl.uniform1f(Pq.u.uGlow, s.env.glow);
        gl.uniform1f(Pq.u.uFill, s.env.plaqueFill);
        gl.uniform1f(Pq.u.uInkOn, 1);
        gl.uniform3fv(Pq.u.uGlaze, s.env.glaze);
        gl.uniform3fv(Pq.u.uMark, s.env.mark);
        gl.uniform3fv(Pq.u.uInlay, s.env.inlay);
        gl.uniform1f(Pq.u.uSoft, s.env.soft);
        gl.uniform4fv(Pq.u.uWin, s.win); gl.uniform3fv(Pq.u.uLw, uLw);
        this.bindEnv(Pq, s.env);
        this.bindSignal(Pq, s);
        gl.uniform1i(Pq.u.uShadow, 1);
        gl.uniform1i(Pq.u.uNoise, 2);
        gl.uniform1i(Pq.u.uCard, 5);
      };
      const light = (Pq, q) => { gl.uniform1f(Pq.u.uLit, q.lit === undefined ? 2 : q.lit); gl.uniform1f(Pq.u.uRun, q.run === undefined ? -9 : q.run); gl.uniform1f(Pq.u.uInkOn, q.ink === undefined ? 1 : q.ink); };
      // whole
      if (s.plaques.some((q) => q.d <= 0.001)) {
        setup(this.plaque);
        gl.bindVertexArray(this.pVao);
        for (const q of s.plaques) {
          if (q.d > 0.001) continue;
          gl.uniformMatrix4fv(this.plaque.u.uModel, false, q.model);
          light(this.plaque, q);
          gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.cards[q.i]);
          gl.drawElements(gl.TRIANGLES, this.pCount, gl.UNSIGNED_SHORT, 0);
        }
      }
      // in pieces
      if (s.plaques.some((q) => q.d > 0.001 && q.d < 0.999)) {
        const Ce = this.cells;
        setup(Ce);
        gl.uniform1f(Ce.u.uTime, s.time);
        gl.bindVertexArray(this.quadVao);
        for (const q of s.plaques) {
          if (q.d <= 0.001 || q.d >= 0.999) continue;
          gl.uniformMatrix4fv(Ce.u.uModel, false, q.model);
          light(Ce, q);
          gl.uniform1f(Ce.u.uDis, q.d);
          gl.uniform1f(Ce.u.uCrack, clamp(q.d / 0.16) * 1.15);
          gl.uniform1f(Ce.u.uEdge, s.env.edge);
          gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.cards[q.i]);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 88);
        }
      }
      // ...and what they turn into
      const Gr = this.cdust;
      gl.useProgram(Gr.p);
      gl.uniformMatrix4fv(Gr.u.uVP, false, vp);
      gl.uniform1f(Gr.u.uPx, px);
      gl.uniform1f(Gr.u.uTime, s.time);
      gl.uniform3fv(Gr.u.uGlaze, s.env.glaze);
      gl.uniform3fv(Gr.u.uMark, s.env.mark);
      gl.uniform1i(Gr.u.uCard, 5);
      gl.bindVertexArray(this.gVao);
      for (const q of s.plaques) {
        if (q.d <= 0.001 || q.d >= 0.999) continue;
        gl.uniformMatrix4fv(Gr.u.uModel, false, q.model);
        gl.uniform1f(Gr.u.uDis, q.d);
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.cards[q.i]);
        gl.drawArrays(gl.POINTS, 0, this.nGrain);
      }
    }

    // dust
    if (s.dust > 0.002) {
      const Du = this.dust;
      gl.useProgram(Du.p);
      gl.uniformMatrix4fv(Du.u.uVP, false, vp);
      gl.uniform1f(Du.u.uTime, s.time);
      gl.uniform1f(Du.u.uSwirl, s.swirl);
      gl.uniform1f(Du.u.uPx, px);
      gl.uniform1f(Du.u.uAmt, s.dust);
      gl.uniform3fv(Du.u.uDustA, s.env.dustA);
      gl.uniform3fv(Du.u.uDustB, s.env.dustB);
      gl.bindVertexArray(this.dVao);
      gl.drawArrays(gl.POINTS, 0, this.nDust);
    }

    // motes
    if (s.flecks > 0.002 || (s.face && s.face.form > 0.001)) {
      const F0 = this.fleck;
      gl.useProgram(F0.p);
      gl.uniformMatrix4fv(F0.u.uVP, false, vp);
      gl.uniform1f(F0.u.uTime, s.time);
      gl.uniform1f(F0.u.uSwirl, s.swirl);
      gl.uniform1f(F0.u.uAmt, s.flecks);
      gl.uniform1f(F0.u.uPx, px);
      gl.uniform3fv(F0.u.uEye, s.eye);
      gl.uniform3fv(F0.u.uFwd, fwd);
      gl.uniform3fv(F0.u.uFleckA, s.env.fleckA); gl.uniform3fv(F0.u.uFleckB, s.env.fleckB); gl.uniform3fv(F0.u.uFleckC, s.env.fleckC); gl.uniform3fv(F0.u.uFaceInk, s.env.faceInk);
      gl.uniform4fv(F0.u.uSigP, s.sig.lights);
      const fc = s.face || { form: 0, sink: 0 };
      gl.uniform1f(F0.u.uForm, this.hasFace ? fc.form : 0);
      gl.uniform1f(F0.u.uSink, fc.sink);
      if (fc.model) gl.uniformMatrix4fv(F0.u.uCard, false, fc.model);
      gl.bindVertexArray(this.fleckVao);
      gl.drawArrays(gl.POINTS, 0, 5000);
    }

    // background last, behind everything
    const Bg = this.bg;
    gl.useProgram(Bg.p);
    gl.depthMask(false);
    gl.bindVertexArray(this.quadVao);
    gl.uniform3fv(Bg.u.uEye, s.eye);
    gl.uniformMatrix4fv(Bg.u.uInvVP, false, M.invert(vp));
    gl.uniform1f(Bg.u.uFloor, this.d.floor);
    gl.uniform1f(Bg.u.uExtent, this.extent);
    gl.uniform3fv(Bg.u.uRoom, s.env.room);
    gl.uniform3fv(Bg.u.uShTint, s.env.shTint);
    gl.uniform1f(Bg.u.uLime, s.env.lime);
    gl.uniform3fv(Bg.u.uSheen, s.env.sheen);
    gl.uniform3fv(Bg.u.uFloorBeam, s.env.floorBeam);
    gl.uniform3fv(Bg.u.uFringe, s.env.fringe);
    gl.uniform1f(Bg.u.uBarLine, s.env.barLine);
    gl.uniform1f(Bg.u.uBeamGlow, s.env.beamGlow);
    gl.uniform1f(Bg.u.uSoft, s.env.soft);
    gl.uniform3fv(Bg.u.uBounce, s.env.bounce);
    gl.uniform2f(Bg.u.uRes, W, H);
    gl.uniform1f(Bg.u.uTitleA, this.titleTex ? s.titleA : 0);
    gl.uniform1f(Bg.u.uTitleWipe, s.titleWipe === undefined ? 2 : s.titleWipe);
    gl.uniform1f(Bg.u.uTitleX, s.titleX);
    gl.uniform4fv(Bg.u.uTitleRect, s.titleRect);
    gl.uniform3fv(Bg.u.uTitleInk, s.env.titleInk);
    gl.uniform4fv(Bg.u.uBead, s.sig.beads); gl.uniform4fv(Bg.u.uBeadLit, s.sig.beadLit);
    gl.uniform3fv(Bg.u.uLdir, lightDir); gl.uniform3fv(Bg.u.uSig, s.env.sig); gl.uniform4fv(Bg.u.uSigP, s.sig.lights);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.titleTex); gl.uniform1i(Bg.u.uTitle, 3);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.uniform1i(Bg.u.uNoise, 2);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fs[2].tex); gl.uniform1i(Bg.u.uFS, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.fk[0].tex); gl.uniform1i(Bg.u.uKey, 1);
    gl.uniformMatrix4fv(Bg.u.uLightVP, false, lightVP);
    gl.uniform4fv(Bg.u.uWin, s.win); gl.uniform3fv(Bg.u.uLw, uLw);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // the signal itself: glowing beads, laid over everything they are in front of
    if (s.sparks && s.sparks.n) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.spark.p);
      gl.uniformMatrix4fv(this.spark.u.uVP, false, vp); gl.uniform1f(this.spark.u.uPx, px);
      gl.bindVertexArray(this.sVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.sBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.sparks.data.subarray(0, s.sparks.n * 8));
      gl.drawArrays(gl.POINTS, 0, s.sparks.n);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(this.quadVao);
    }
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);

    // 4. resolve
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msFb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.hdr.fb);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    // 5. lens
    const dofOn = s.ap > 0.001 && this.useDof !== false;
    if (dofOn) {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.depthFb);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.half.fb);
      gl.viewport(0, 0, this.half.w, this.half.h);
      gl.useProgram(this.dof.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hdr.tex); gl.uniform1i(this.dof.u.uHdr, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.depthTex); gl.uniform1i(this.dof.u.uDepth, 1);
      gl.uniform2f(this.dof.u.uClip, NEAR, FAR);
      gl.uniform2f(this.dof.u.uTexel, 1 / this.half.w, 1 / this.half.h);
      gl.uniform1f(this.dof.u.uFocus, s.focus);
      // aperture is given as a fraction of image height, so it looks the same at any resolution
      gl.uniform1f(this.dof.u.uAp, s.ap * this.half.h);
      const maxR = Math.min(this.half.h * 0.028, 26);
      gl.uniform1f(this.dof.u.uMaxR, maxR);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.half2.fb);
      const L2 = this.fill;
      gl.useProgram(L2.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.half.tex); gl.uniform1i(L2.u.uT, 0);
      gl.uniform1i(L2.u.uDepth, 1);
      gl.uniform2f(L2.u.uClip, NEAR, FAR);
      gl.uniform2f(L2.u.uTexel, 1 / this.half.w, 1 / this.half.h);
      gl.uniform1f(L2.u.uFocus, s.focus);
      gl.uniform1f(L2.u.uAp, s.ap * this.half.h);
      gl.uniform1f(L2.u.uMaxR, maxR);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 5b. bloom: what shines, spread softly at five sizes
    {
      const B = this.bl, pass = (prog, src, dst, dx, dy) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, dst.w, dst.h); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(prog.u.uDir, dx, dy); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      gl.bindVertexArray(this.quadVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.useProgram(this.bright.p); gl.uniform1i(this.bright.u.uT, 0); gl.uniform1f(this.bright.u.uThresh, s.env.thresh);
      pass(this.bright, this.hdr.tex, B[0], 1 / W, 1 / H);
      gl.useProgram(this.down.p); gl.uniform1i(this.down.u.uT, 0);
      for (let i = 1; i < B.length; i++) pass(this.down, B[i - 1].tex, B[i], 1 / B[i - 1].w, 1 / B[i - 1].h);
      gl.useProgram(this.up.p); gl.uniform1i(this.up.u.uT, 0); gl.uniform1f(this.up.u.uK, 0.86);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = B.length - 2; i >= 0; i--) pass(this.up, B[i + 1].tex, B[i], 1 / B[i + 1].w, 1 / B[i + 1].h);
      gl.disable(gl.BLEND);
    }

    // 6. to the screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    const F = this.final;
    gl.useProgram(F.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hdr.tex); gl.uniform1i(F.u.uHdr, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.half2.tex); gl.uniform1i(F.u.uDof, 1);
    gl.uniform1f(F.u.uDofOn, dofOn ? 1 : 0);
    gl.uniform2f(F.u.uHalfTexel, 1 / this.half.w, 1 / this.half.h);
    gl.uniform1f(F.u.uGrain, s.env.grain);
    gl.uniform1f(F.u.uTime, s.time);
    gl.uniform1f(F.u.uVig, s.env.vig);
    gl.uniform1f(F.u.uExposure, s.env.exposure);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.bl[0].tex); gl.uniform1i(F.u.uBloom, 2);
    gl.uniform1f(F.u.uBloomAmt, s.env.bloom);
    gl.uniform1f(F.u.uCA, s.env.ca);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    this.lastVP = vp;
    this.lightVP = lightVP;
    this.dirty = false;
  }

  bindEnv(O, e) {
    const gl = this.gl;
    gl.uniform4fv(O.u.uBC, e.BCflat);
    gl.uniform4fv(O.u.uBU, e.BUflat);
    gl.uniform4fv(O.u.uBV, e.BVflat);
    gl.uniform3fv(O.u.uBL, e.BLflat);
    gl.uniform3fv(O.u.uSky, e.sky);
    gl.uniform3fv(O.u.uWall, e.wall);
    gl.uniform3fv(O.u.uGround, e.ground);
  }
}

/* ---------- colour and light: one table for each room ---------- */
function softbox(dir, uHalf, vHalf, color, omega, roll = 0) {
  const c = V.norm(dir);
  let u = V.norm(V.cross(Math.abs(c[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], c));
  let v = V.cross(c, u);
  if (roll) { const cs = Math.cos(roll), sn = Math.sin(roll); const nu = V.add(V.mul(u, cs), V.mul(v, sn)); v = V.add(V.mul(u, -sn), V.mul(v, cs)); u = nu; }
  return { C: [c[0], c[1], c[2], omega], U: [u[0], u[1], u[2], uHalf], V: [v[0], v[1], v[2], vHalf], L: color };
}
// What the renderer must hold for the screen to show exactly this colour: the tone curve and sRGB, run backwards.
function neutralJS(c) {
  const x = Math.min(c[0], c[1], c[2]), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  let o = c.map((v) => v - off);
  const peak = Math.max(o[0], o[1], o[2]);
  if (peak < 0.76) return o;
  const d = 0.24, np = 1 - d * d / (peak + d - 0.76), g = 1 - 1 / (0.15 * (peak - np) + 1);
  o = o.map((v) => v * np / peak);
  return o.map((v) => v + (np - v) * g);
}
function hold(hex) {
  const t = [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  let c = t.slice();
  for (let i = 0; i < 90; i++) { const o = neutralJS(c); c = c.map((v, j) => Math.max(0, v + (t[j] - o[j]) * 0.9)); }
  return c;
}
const DAY = {
  boxes: [
    softbox([-0.62, 0.72, 0.42], 0.20, 0.26, [6.6, 6.0, 5.1], 0.135),    // low sun, through the window
    softbox([-1.0, 0.34, 0.32], 0.11, 1.05, [7.5, 7.3, 7.0], 0.02),
    softbox([1.0, 0.62, 0.22], 0.46, 0.95, [2.6, 2.5, 2.4], 0.05),
    softbox([0.24, 0.34, 1.0], 1.0, 0.30, [1.6, 1.54, 1.44], 0.07),
    softbox([0.309, 0.22, -0.951], 0.085, 0.42, [3.8, 3.75, 3.65], 0.012),
    softbox([0.43, 0.2, -0.90], 0.022, 0.42, [3.2, 3.15, 3.05], 0.004),
  ],
  sky: [0.40, 0.385, 0.36], wall: [0.42, 0.40, 0.365], ground: [0.27, 0.23, 0.19],
  soft: 22, barLine: 1, beamGlow: 0,
  room: [0.585, 0.545, 0.485], shTint: [0.34, 0.30, 0.28],
  floorBeam: [0.80, 0.70, 0.55], lime: 0.03, sheen: [0, 0, 0], fringe: [0, 0, 0], bounce: [0, 0, 0],
  exposure: 1, grain: 0.012, vig: 0.16, glow: 0, bloom: 0.20, thresh: 1.25, ca: 0.0018, edge: 0.55,
  glaze: [0.925, 0.895, 0.840], mark: [0.0176, 0.0027, 0.0844],      // the plaques, and Royal Indigo to print on them
  cream: [0.90, 0.735, 0.575], break: [0.90, 0.78, 0.65], dark: [0.050, 0.031, 0.060],
  violet: [0.085, 0.006, 0.20], violetF: [0.30, 0.085, 0.47], inlay: [0.105, 0.0022, 0.31],
  sigma: [2.5, 7.0, 2.7], sig: [0.62, 0.11, 1.45],                  // what dioxazine lets through, and its light
  fleckA: [0.13, 0.03, 0.34], fleckB: [0.40, 0.22, 0.66], fleckC: [2.6, 1.7, 4.2], faceInk: [0.060, 0.010, 0.17],
  plaqueFill: 0, titleInk: hold('#240952'), dustA: [0.68, 0.63, 0.55], dustB: [0.50, 0.40, 0.58],
};
const NIGHT = {
  ...DAY,
  boxes: [
    softbox([-0.62, 0.72, 0.42], 0.20, 0.26, [4.9, 4.25, 3.6], 0.17),    // the same window, and a street lamp outside it
    softbox([-1.0, 0.25, 0.22], 0.07, 0.95, [1.6, 1.6, 1.8], 0.012),
    softbox([1.0, 0.36, 0.05], 0.12, 0.8, [1.0, 0.75, 1.5], 0.014),
    softbox([0.24, 0.34, 1.0], 1.0, 0.20, [0.13, 0.12, 0.12], 0.05),
    softbox([0.309, 0.22, -0.951], 0.06, 0.42, [2.0, 1.9, 1.9], 0.004),
    softbox([0.43, 0.2, -0.90], 0.018, 0.42, [1.8, 1.7, 1.7], 0.002),
  ],
  sky: [0.030, 0.031, 0.038], wall: [0.024, 0.023, 0.028], ground: [0.018, 0.016, 0.018],
  room: [0.0135, 0.0122, 0.0132], shTint: [0.22, 0.20, 0.22], floorBeam: [0.085, 0.082, 0.095], lime: 0.05,
  vig: 0.5, glow: 1, bloom: 0.34, thresh: 0.95, ca: 0.0010, edge: 1,
  violet: [0.12, 0.012, 0.28], fleckA: [0.20, 0.05, 0.52], fleckB: [0.42, 0.24, 0.72], fleckC: [3.0, 2.0, 4.8],
  plaqueFill: 0.5, titleInk: hold('#EFECE5'), dustA: [0.42, 0.41, 0.45], dustB: [0.30, 0.24, 0.44],
};
function buildEnv(k) {
  // k: 0 the room by day, 1 by night
  const boxes = DAY.boxes.map((b, i) => softboxMix(b, NIGHT.boxes[i], k));
  const e = {
    BC: boxes.map((b) => b.C), BCflat: new Float32Array(boxes.flatMap((b) => b.C)),
    BUflat: new Float32Array(boxes.flatMap((b) => b.U)), BVflat: new Float32Array(boxes.flatMap((b) => b.V)),
    BLflat: new Float32Array(boxes.flatMap((b) => b.L)),
  };
  for (const key of Object.keys(DAY)) {
    if (key === 'boxes') continue;
    const a = DAY[key], b = NIGHT[key];
    e[key] = Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], k)) : lerp(a, b, k);
  }
  return e;
}
function softboxMix(a, b, k) {
  const mixN = (p, q) => { const v = V.norm(V.mix(p, q, k)); return [v[0], v[1], v[2], lerp(p[3], q[3], k)]; };
  return { C: mixN(a.C, b.C), U: mixN(a.U, b.U), V: mixN(a.V, b.V), L: V.mix(a.L, b.L, k) };
}

/* ---------- the opening: the story of the logo, told from top to bottom, in seconds ---------- */
const CUE = {
  arrive: 1.05,                    // 1. the signal arrives from outside, and is the ball
  orbits: [1.10, 2.00],            //    the orbits start, and never stop
  line: [1.60, 2.20],              // 2. the line brings it down
  bar: 2.50, gate: 2.76, panel: 3.02, leg: 3.16,   // 3. the M shuts like a gate
  core: 3.52,                      // 4. the core
  run: 3.60,                       // 5. the signal goes on through the lines in the metal, 6. to the network below, 7. and round the ring
  name: 4.36, words: 4.95, cam: 5.65, end: 6.5,
};
const SPEED = 300, ROUND = 520;    // millimetres a second, through the M and round the ring
const nodeAt = CUE.run + (WAY.node - WAY.notch) / SPEED;
// how far the first signal has come
function firstSignal(t) {
  const [a, b] = CUE.line;
  if (t < a) return 0;
  if (t < b) return lerp(20, WAY.notch, smooth((t - a) / (b - a)));
  if (t < CUE.run) return WAY.notch;
  return t < nodeAt ? WAY.notch + (t - CUE.run) * SPEED : WAY.node + (t - nodeAt) * ROUND;
}
const whenAt = (d) => (d <= WAY.node ? CUE.run + (d - WAY.notch) / SPEED : nodeAt + (d - WAY.node) / ROUND);
const pop = (t) => (t <= 0 ? 0 : t > 1.4 ? 1 : 1 - Math.exp(-5.5 * t) * Math.cos(8.5 * t));

/* ---------- where every part goes ---------- */
const BALL = [0, LOGO.Y(LOGO.D.ball.y), 4], RING = [0, LOGO.Y(LOGO.D.ring.y), 0];
const TOP = 800;                   // the ball stays the highest thing in the room
function plan(data) {
  let seed = 4242;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const I = [RING[0] + 132, RING[1] + 118, 0];              // where the ring is hit, high on its right side
  let nth = 0;
  return data.pieces.map((d) => {
    const c = d.c, k = d.kind, s = d.s || 0, size = Math.hypot(d.ext[0], d.ext[1], d.ext[2]);
    const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), r5 = rnd();
    const o = {
      kind: k, c, size, s, at: d.at, w: d.w, low: d.low, r: d.r,
      axis: V.norm([r2 - 0.5, r3 - 0.5, r4 - 0.5]), spin: 0, T: [c[0], c[1], c[2]], delay: 0.2, col: [c[0], 30 + (c[1] - 14) * 2, 0], own: 0,
      tl: 0, dur: 0.8, io: [0, 0, 0], ia: [0, 1, 0], iang: 0, ease: 'soft',
      wob: [r1 * 6.28, r2 * 6.28, r3 * 6.28], wf: 0.12 + r4 * 0.16, amp: lerp(9, 3, clamp(size / 200)), push: [0, 0, 0], vel: [0, 0, 0], p: 0,
    };
    const net = (dx, dy, dz) => { o.T = [c[0] + dx, c[1] + dy, c[2] + dz]; o.wob = [1, 2, 3]; o.wf = 0.17; o.amp = 4; o.calm = true; };
    switch (k) {
      case 'ball': case 'orbit':
        o.T = [-24, 492, 30]; o.delay = 0.30; o.col = [0, TOP, 0]; o.ease = 'pop'; o.tl = CUE.arrive; o.wob = [4, 5, 6]; o.wf = 0.15; o.amp = 5; o.calm = true;
        if (k === 'orbit') { o.N = d.N; o.rate = s > 0 ? 0.62 : -0.44; o.ease = 'none'; }
        break;
      case 'stem':
        o.spin = d.low ? -0.9 : 0.8; o.T = d.low ? [-70, 128, 90] : [56, 408, -70]; o.col = [0, d.low ? 268 : 676, 0]; o.upright = true; o.ease = 'none'; o.delay = 0.26;
        break;
      case 'bar': o.T = [s * 212, 424, s > 0 ? -70 : 90]; o.spin = s * 0.42; o.axis = V.norm([0.4, 0.5, 0.8 * s]); o.delay = 0.20; o.col = [s * 34, 588, 40]; o.tl = CUE.bar; o.dur = 0.72; o.io = [s * 640, 60, 20]; o.ease = 'heavy'; break;
      case 'frame': o.T = [s * 262, 222, s > 0 ? 70 : -80]; o.spin = s * 0.34; o.axis = V.norm([0.3, 0.9, 0.35 * s]); o.delay = 0.26; o.col = [s * 58, 372, -14]; o.tl = CUE.gate; o.dur = 0.80; o.io = [s * 700, 0, 0]; o.ease = 'heavy'; break;
      case 'panel': {
        const n = d.w === 'outer' ? 0 : d.w === 'inner' ? 1 : 2;
        o.T = [[s * 104, 326, 210], [s * 58, 168, 262], [s * 168, 78, 190]][n]; o.spin = s * [0.5, -0.7, 0.9][n]; o.delay = 0.16 + n * 0.03;
        o.col = [[s * 64, 396, 50], [s * 52, 304, 70], [s * 58, 190, 54]][n]; o.tl = CUE.panel + n * 0.09 + (s > 0 ? 0.04 : 0); o.dur = 0.50; o.io = [s * (300 + n * 50), 10 - n * 50, 240]; o.ia = [0.3, s, 0]; o.iang = 1.3; o.ease = 'heavy';
        break;
      }
      case 'leg': o.T = [s * 338, 116, s > 0 ? 130 : 30]; o.spin = s * -0.5; o.delay = 0.22; o.col = [s * 44, 236, 20]; o.tl = CUE.leg; o.dur = 0.7; o.io = [s * 40, -420, 60]; o.ease = 'heavy'; break;
      case 'core': o.T = [6, 262, 268]; o.spin = 0.30; o.axis = [0, 1, 0]; o.delay = 0.34; o.col = [0, 452, 0]; o.tl = CUE.core; o.dur = 0.80; o.io = [0, -46, 330]; o.ia = [0, 1, 0]; o.iang = -3.4; o.amp = 3; break;
      // the network below is safe: whatever happens above it, it stays in one piece
      case 'hub': net(34, 34, 150); o.delay = 0.30; o.col = [0, 168, 0]; o.ease = 'pop'; o.tl = whenAt(WAY.hub); break;
      case 'rod': net(34, 34, 150); o.delay = 0.30; o.col = [c[0], c[1] + 168 - LOGO.Y(LOGO.D.hub.y), c[2]]; o.ease = 'none'; break;
      case 'node': net(34, 34, 150); o.delay = 0.30; o.col = [c[0], c[1] + 168 - LOGO.Y(LOGO.D.hub.y), c[2]]; o.ease = 'pop'; o.tl = whenAt(WAY.node); break;
      case 'shard': {
        const f = V.sub(c, RING), dir = V.norm([f[0], f[1], 0]), far = V.len(V.sub(c, I)), q = nth++ / 32;
        const pushOut = (150 + 230 * Math.pow(1 - clamp(far / 360), 1.4)) * (0.7 + 0.6 * r2);
        o.T = [c[0] * 1.45 + dir[0] * pushOut, clamp(RING[1] + 24 + f[1] * 1.15 + dir[1] * pushOut * 0.6, 44, 500), (r4 - 0.45) * 520];
        o.spin = lerp(0.9, 2.3, r1) * (r5 > 0.5 ? 1 : -1); o.delay = clamp(far / 360) * 0.14; o.jolt = true;
        // around the parts, they go on circling: the ring is still a ring
        const a = q * Math.PI * 2 * 2 + r1 * 0.3; o.colA = a; o.colR = 104 + 40 * r2; o.col = [0, 40 + 700 * ((q + 0.5 / 32) % 1), 0]; o.own = 0.05;
        const way = WAY.node + (Math.abs(Math.atan2(c[0], RING[1] - c[1])) - WAY.ringFrom) * WAY.ringR;
        o.tl = whenAt(Math.max(way, WAY.node - 24)) - 0.03; o.dur = 0.72; o.io = [dir[0] * (330 + 200 * r1), dir[1] * (330 + 200 * r1), (r3 - 0.3) * 460]; o.ia = V.norm([r5 - 0.5, r1 - 0.5, r2 - 0.5]); o.iang = (1.8 + 2.2 * r4) * (r3 > 0.5 ? 1 : -1); o.ease = 'snap';
        break;
      }
    }
    if (k === 'core') o.anchor = { c: 2, off: [-196, -96, 118], scale: 2.5, q: Q.mul(Q.axis([1, 0, 0], 0.06), Q.axis([0, 1, 0], 0.10)) };
    return o;
  });
}

// where a plaque is, for a given place along the walk
function plaqueFrame(c, sc) {
  const rest = wide ? REST : 0, R = wide ? 560 : 400;
  const phi = rest + (c - sc) * STEP;
  const yaw = phi * 0.55 + state.smx * 0.05;
  const pitch = -0.13 + state.smy * 0.03;
  const roll = [0.018, -0.014, 0.012, -0.016, 0.014, -0.012, 0.016, -0.014, 0.012][c - FIRST];
  const bob = reduced ? 0 : Math.sin(state.time * 0.3 + c) * 4;
  return M.trs([R * Math.sin(phi), THREAD_Y + bob, R * Math.cos(phi)], yaw, pitch, roll);
}
// 0 whole, 1 gone. It assembles as it swings into view, and comes apart crossing the column.
function plaqueGone(c, sc) {
  const start = Math.max(c - 1.55, 1.22);
  const inn = 1 - smooth((sc - start) / 0.5);
  const out = smooth((sc - (c + 0.12)) / 0.44);
  return Math.max(inn, out);
}

/* ---------- camera shots, one for each stop along the page ---------- */
const HERO_FOV = 21, HERO_DIR = V.norm([-600, 262, 2292]);
// the hero stands so that its ball is exactly in the space between the two names
function heroShot(room) {
  const tgt = [0, 205, 0], tan = Math.tan(HERO_FOV * Math.PI / 360) * Math.max(1, 1.5 / (vw / vh));
  if (!wide || !title.on) {
    const r = room || [0, 0], d = 470 / (2 * tan * Math.min(vw / vh, 0.62));
    return { eye: V.add(tgt, V.mul(HERO_DIR, d)), tgt, fov: HERO_FOV, shift: r, ap: 0, focus: d, e: 0, flecks: 0, dust: 0 };
  }
  const d = vh / title.logoH * 383 / (2 * tan), eye = V.add(tgt, V.mul(HERO_DIR, d));
  const p = M.apply(M.look(eye, tgt, [0, 1, 0]), BALL), nx = p[0] / -p[2] / (tan * vw / vh), ny = p[1] / -p[2] / tan;
  return { eye, tgt, fov: HERO_FOV, shift: [title.x * 2 / vw - 1 - nx, 1 - title.y * 2 / vh - ny], ap: 0, focus: d, e: 0, flecks: 0, dust: 0 };
}
function endShot(r) {
  const tan = Math.tan(21 * Math.PI / 360) * Math.max(1, 1.5 / (vw / vh)), free = clamp(1 + r[1], 0.3, 0.9), d = Math.max(440 / (2 * tan * free * 0.94), 400 / (2 * tan * vw / vh * 0.86));
  return { eye: V.add([0, 205, 0], V.mul(V.norm([560, 125, 1800]), d)), tgt: [0, 205, 0], fov: 21, shift: r, ap: 0, focus: d, e: 0, flecks: 0, dust: 0 };
}
function shots() {
  // on a phone the object centres itself in whatever room the words leave on each chapter
  const room = (i) => {
    if (wide) return null;
    const p = panels[i];
    if (i === 0) { const h = $('#h1'), n = $('.intro'); return [0, 1 - (h.offsetTop + h.offsetHeight + n.offsetTop) / vh]; }
    const c = p.querySelector('.col') || p.querySelector('h2');
    if (p.classList.contains('top')) return [0, -(c.offsetTop + c.offsetHeight) / vh];
    return [0, 1 - c.offsetTop / vh];
  };
  const sh = (i, x, y = 0) => room(i) || [x, y];
  // the ring of plaques: the camera mostly holds still, and the ring turns
  // (the amount of dust is the same on every stop, so it never pops)
  const ring = (i, dx, dy, flecks, dust) => (wide
    ? { eye: [dx, 500 + dy, 2100], tgt: [dx * 0.25, THREAD_Y, 0], fov: 24, shift: [-0.04, 0], ap: 0.010, focus: 1625, e: 1, flecks, dust, win: [500, 150, 596, 842] }
    : { eye: [dx * 0.4, 520 + dy * 0.5, 1560], tgt: [0, THREAD_Y, 0], fov: 24, shift: sh(i, 0, 0), ap: 0.008, focus: 1160, e: 1, flecks, dust, win: [80, 240, 596, 842] });
  return [
    heroShot(room(0)),
    // it comes apart
    { eye: [-520, 600, 1860], tgt: [0, 214, 0], fov: 25, shift: sh(1, 0, 0.10), ap: 0.014, focus: 1880, e: 1, flecks: 0.3, dust: 0.12 },
    ring(2, -36, 10, 0.34, 0.12),
    ring(3, -40, 0, 0.34, 0.12),
    ring(4, 30, 26, 1, 0.12),
    ring(5, -24, -14, 0.34, 0.12),
    ring(6, 20, 14, 0.34, 0.12),
    ring(7, -24, -18, 0.34, 0.12),
    ring(8, 36, 16, 0.34, 0.12),
    ring(9, -30, -10, 0.34, 0.12),
    ring(10, 24, 12, 0.34, 0.12),
    // whole again, from low and close
    wide ? { eye: [560, 330, 1800], tgt: [0, 205, 0], fov: 21, shift: [0, -0.34], ap: 0, focus: 1880, e: 0, flecks: 0, dust: 0 } : endShot(room(11)),
  ];
}

// a smooth curve through values at given times, starting and ending at rest
function curve(ts, ys) {
  const n = ts.length, h = [], m = Array(n).fill(0), a = Array(n).fill(0), b = Array(n).fill(1), c = Array(n).fill(0), r = Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) h.push(ts[i + 1] - ts[i]);
  for (let i = 1; i < n - 1; i++) { a[i] = h[i]; b[i] = 2 * (h[i - 1] + h[i]); c[i] = h[i - 1]; r[i] = 3 * (h[i] * (ys[i] - ys[i - 1]) / h[i - 1] + h[i - 1] * (ys[i + 1] - ys[i]) / h[i]); }
  for (let i = 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; r[i] -= w * r[i - 1]; }
  m[n - 1] = r[n - 1] / b[n - 1]; for (let i = n - 2; i >= 0; i--) m[i] = (r[i] - c[i] * m[i + 1]) / b[i];
  return (t) => {
    if (t <= ts[0]) return ys[0]; if (t >= ts[n - 1]) return ys[n - 1];
    let i = 0; while (t > ts[i + 1]) i++;
    const u = (t - ts[i]) / h[i], u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * ys[i] + (u3 - 2 * u2 + u) * h[i] * m[i] + (3 * u2 - 2 * u3) * ys[i + 1] + (u3 - u2) * h[i] * m[i + 1];
  };
}
// the camera's one long take: close on the glass, down the line, low in front of the gate, then back to see it whole
function filmOpening(hero) {
  const near = wide ? 1 : 1.5;
  const K = [
    [0.0, [-150, 348, 330 * near], [0, 366, 0], 0, 0, 0.030],
    [1.35, [-96, 356, 300 * near], [0, 362, 0], 0, 0, 0.030],
    [2.45, [40, 196, 640 * near], [0, 262, 0], 0, 0, 0.018],
    [3.45, [-190, 150, 900 * near], [0, 208, 0], 0, 0, 0.012],
    [4.55, V.mix([-420, 240, 1340 * near], hero.eye, 0.45), V.mix([0, 196, 0], hero.tgt, 0.5), hero.shift[0] * 0.45, hero.shift[1] * 0.45, 0.0],
    [CUE.cam, hero.eye, hero.tgt, hero.shift[0], hero.shift[1], 0],
  ];
  const ts = K.map((k) => k[0]), f = (g) => curve(ts, K.map(g));
  const e = [0, 1, 2].map((q) => f((k) => k[1][q])), t = [0, 1, 2].map((q) => f((k) => k[2][q])), sx = f((k) => k[3]), sy = f((k) => k[4]), ap = f((k) => k[5]);
  return (x) => ({ eye: e.map((g) => g(x)), tgt: t.map((g) => g(x)), shift: [sx(x), sy(x)], ap: Math.max(0, ap(x)) });
}

/* ---------- start ---------- */
const state = { y: scrollY, build: reduced ? 99 : -0.5, hurry: 1, mx: 0, my: 0, smx: 0, smy: 0, time: 0, room: root.dataset.theme === 'night' ? 1 : 0, pulses: [], next: 3, power: 1, heroT: 0, shake: 0 };
let scene = null, P = null, SHOTS = null, FILM = null, envCache = null, envK = -1;
let fps = { acc: 0, n: 0, tier: 0, avg: 1 };

function metrics() {
  vw = document.documentElement.clientWidth; vh = innerHeight;
  wide = vw >= 900 || (vw > 640 && vw / vh > 1.6);      // a phone held sideways gets the wide layout, in small type
  const pixels = vw * vh;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (!wide) dpr = Math.min(dpr, 1.6);
  const cap = fps.tier === 0 ? 4.6e6 : fps.tier === 1 ? 3.0e6 : 1.8e6;
  if (pixels * dpr * dpr > cap) dpr = Math.sqrt(cap / pixels);
  canvas.style.width = vw + 'px'; canvas.style.height = vh + 'px';
  if (scene) scene.resize(vw, vh, dpr);
  ys = chapters.map((c) => c.offsetTop + Math.max(0, c.offsetHeight - vh) / 2);
  ys[0] = 0;
  lastY = ys[ys.length - 1];
  if (scene && P) { paintTitle(); SHOTS = shots(); FILM = filmOpening(SHOTS[0]); }
}

const WIN0 = [39, 150, 596, 842];      // the logo stands in the light of one pane
// the name is drawn in the room, behind the logo, with a space left in it for the signal
const title = { on: false, rect: [0, 0, 1, 1], x: 0, y: 0, logoH: 1 };
function paintTitle() {
  const h = $('#h1');
  title.on = false;
  root.classList.toggle('masthead', !!(scene && wide));
  ['--h1', '--h1-gap'].forEach((k) => root.style.removeProperty(k));
  if (!scene || !wide) return;
  const pad = Math.max(20, Math.min(0.036 * vw, 64)), words = h.textContent.trim().split(/\s+/);
  const m = document.createElement('canvas').getContext('2d');
  m.font = '360 100px "Fraunces Mast"';
  try { m.letterSpacing = '-2.8px'; } catch (e) { /* older browsers just set it a little wider */ }
  const w = words.map((t) => m.measureText(t).width / 100), space = m.measureText(' ').width / 100;
  const logoH = Math.min(vh * 0.625, vw * 0.44), gap = logoH * 0.275;
  const size = Math.min((vw - pad * 2 - gap) / (w[0] + w[1]), vh * 0.31);
  root.style.setProperty('--h1', size.toFixed(1) + 'px');
  root.style.setProperty('--h1-gap', (gap - space * size).toFixed(1) + 'px');
  // the line of the name sits where the ball, at the height of the small letters, leaves the logo room to stand
  const base = Math.min(vh * 0.36, vh - logoH * 0.915 - vh * 0.085 + size * 0.235), up = size * 0.95, down = size * 0.32, ratio = scene.W / vw;
  const c = document.createElement('canvas');
  c.width = Math.ceil(vw * ratio); c.height = Math.ceil((up + down) * ratio);
  const g = c.getContext('2d');
  g.scale(ratio, ratio);
  g.font = '360 ' + size + 'px "Fraunces Mast"';
  try { g.letterSpacing = (-0.028 * size).toFixed(2) + 'px'; } catch (e) { /* as above */ }
  g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  g.fillText(words[0], pad, up);
  g.fillText(words[1], pad + w[0] * size + gap, up);
  scene.setTitle(c);
  title.rect = [0, 1 - (base + down) / vh, 1, (up + down) / vh];
  title.x = pad + w[0] * size + gap / 2; title.y = base - size * 0.235; title.logoH = logoH;
  title.on = true;
  root.style.setProperty('--h1-top', (base - up).toFixed(1) + 'px');
  root.style.setProperty('--logo-r', (title.x + logoH * 0.47).toFixed(0) + 'px');
  root.style.setProperty('--logo-l', (title.x - logoH * 0.47).toFixed(0) + 'px');
}
function solveWalk(y) {
  let i = 0;
  while (i < ys.length - 1 && y >= ys[i + 1]) i++;
  if (i >= ys.length - 1) return { i: ys.length - 1, j: ys.length - 1, e: 0 };
  const s = (y - ys[i]) / Math.max(1, ys[i + 1] - ys[i]);
  const hold = 0.16;
  return { i, j: i + 1, e: smoother((s - hold) / (1 - 2 * hold)), s };
}

// Catmull-Rom through the shots, so the camera never turns a corner
const crom = (a, b, c, d, t) => {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
};
const crom3 = (a, b, c, d, t) => [crom(a[0], b[0], c[0], d[0], t), crom(a[1], b[1], c[1], d[1], t), crom(a[2], b[2], c[2], d[2], t)];

/* ---------- the logo explains itself: a slow light moves down through it, and a line of text names what it has reached ---------- */
const STORY = [                    // seconds, how far the light has come by the end of them, and the words
  [4.0, 0, 'The ball is the signal, arriving from the outside world. The orbits around it never stop.'],
  [3.0, WAY.notch + 4, 'The line brings it straight down to me.'],
  [4.4, WAY.core - 16, 'The M is me: heavy, solid and built like a gate, between the outside world and the network.'],
  [4.0, WAY.core + 10, 'The core is where I check, decide and protect.'],
  [4.2, WAY.hub - 6, 'The lines in the metal are my engineering, built in and not added on top.'],
  [4.4, WAY.node + 8, 'The three spheres are the network below, safe because the signal passed through me first.'],
  [4.8, WAY.end + 60, 'The ring is protection that surrounds everything, all day and all night.'],
  [5.6, WAY.end + 60, 'And the purple looks almost black, until light passes through it.'],
];
const storyEl = $('.story'), storyText = storyEl && storyEl.querySelector('span');
const story = { t: -1.6, i: -1, d: -1e4, all: 0 };
function tellStory(dt, on) {
  if (!storyText || reduced) return;
  if (!on) { story.d = -1e4; story.all = 0; if (story.i >= 0) { story.t = -1.2; story.i = -1; } return; }
  story.t += dt;
  let t = story.t, i = 0;
  while (i < STORY.length && t >= STORY[i][0]) t -= STORY[i++][0];
  if (i >= STORY.length) { story.t = 0; i = 0; t = 0; }
  if (story.t < 0) return;
  const [len, to, words] = STORY[i], from = i ? STORY[i - 1][1] : -60;
  story.d = i === STORY.length - 1 ? -1e4 : lerp(from, to, i === 6 ? t / len : smooth(t / (len * 0.72)));
  story.all = i === STORY.length - 1 ? smooth((t - 1.1) / 1.2) * (1 - smooth((t - 3.9) / 1.4)) : 0;       // dark, and then lit
  if (i !== story.i) {
    story.i = i;
    storyEl.classList.add('turn');
    setTimeout(() => { storyText.textContent = words; storyEl.classList.remove('turn'); }, 300);
  }
}

/* ---------- the signal ---------- */
function sendSignal(d = 0) { if (state.pulses.length < 4) state.pulses.push({ d }); else state.pulses[0] = { d }; }
const glowAt = (d, tail) => state.pulses.reduce((g, q) => { const x = q.d - d; return g + (x > 0 ? Math.exp(-x / tail) : Math.exp(-x * x / 16)); }, 0) * state.power;
// where the light is, on every branch it has reached, while the logo is whole
const BRANCH = (() => {
  const T = LOGO.D.traces, run = (line, way) => { const p = line.map(([x, y]) => [LOGO.X(x), LOGO.Y(y)]), out = []; for (let i = 0; i < p.length - 1; i++) { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); out.push([way, way + l, p[i], p[i + 1]]); way += l; } return out; };
  return [[run(T.bar.line, WAY.bar), 17], [run(T.frame.line, WAY.frame), 11.5], [run(T.leg.line, WAY.leg), 10.5]];
})();
const sig = { s: new Float32Array(4), lights: new Float32Array(12), beads: new Float32Array(16), beadLit: new Float32Array(4), draw: 1e5, orbit: 1, thread: 0, power: 1, moons: 1 };
const sparks = { data: new Float32Array(SPARKS * 8), n: 0 };
const spark = (p, size, c, a) => { if (sparks.n < SPARKS) sparks.data.set([p[0], p[1], p[2], size, c[0], c[1], c[2], a], sparks.n++ * 8); };
const COMET = [[840, 960, -3300], [430, 660, -1500], [150, 448, -420], [84, 356, 30], BALL];
function cometAt(u) {                       // the way in: from far outside, once round the front, to the highest point
  const n = COMET.length - 1, x = clamp(u) * n, i = Math.min(n - 1, Math.floor(x));
  return crom3(COMET[Math.max(0, i - 1)], COMET[i], COMET[i + 1], COMET[Math.min(n, i + 2)], x - i);
}

function frame(now) {
  if (!scene) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - (frame.t || now)) / 1000); frame.t = now;
  if (!state.frozen) state.time += dt;
  const k = reduced ? 1 : 1 - Math.exp(-dt * 6.5);
  state.y += (scrollY - state.y) * k;
  if (Math.abs(scrollY - state.y) < 0.2) state.y = scrollY;
  state.smx += (state.mx - state.smx) * (1 - Math.exp(-dt * 3.2));
  state.smy += (state.my - state.smy) * (1 - Math.exp(-dt * 3.2));
  const wantRoom = root.dataset.theme === 'night' ? 1 : 0;
  state.room += (wantRoom - state.room) * (1 - Math.exp(-dt * 4.5));
  if (Math.abs(wantRoom - state.room) < 0.002) state.room = wantRoom;
  if (!state.frozen && state.build < 99 && root.classList.contains('ready')) state.build += dt * state.hurry;
  if (scrollY > 24) state.hurry = 4;                       // nobody has to wait for the opening
  const T = state.build, building = T < CUE.end && !reduced;
  if (T >= CUE.words && !state.words) { state.words = true; root.classList.add('told'); }

  const w = solveWalk(state.y);
  const S = SHOTS, a = S[Math.max(0, w.i - 1)], b = S[w.i], c = S[w.j], d = S[Math.min(S.length - 1, w.j + 1)];
  const t = reduced ? (w.e < 0.5 ? 0 : 1) : w.e;
  if (reduced) canvas.style.opacity = (1 - Math.sin(w.e * Math.PI)).toFixed(3);
  let eye = crom3(a.eye, b.eye, c.eye, d.eye, t);
  let tgt = crom3(a.tgt, b.tgt, c.tgt, d.tgt, t);
  const fit = Math.max(1, 1.5 / (vw / vh));              // a narrow window sees the same width, with more above and below
  const fov = 2 * Math.atan(Math.tan(lerp(b.fov, c.fov, t) * Math.PI / 360) * fit);
  let shift = [lerp(b.shift[0], c.shift[0], smooth(t)), lerp(b.shift[1], c.shift[1], smooth(t))];
  const E = lerp(b.e, c.e, t);
  let ap = lerp(b.ap, c.ap, smooth(t));
  const flecks = lerp(b.flecks, c.flecks, smooth(t));
  const dust = lerp(b.dust, c.dust, smooth(t));
  const sc = w.i + t;                                // where we are along the walk, in chapters
  const swirl = sc * STEP * 0.5;
  const toColumn = smooth(sc - 1);                   // the parts gather around the line
  const turn = -sc * STEP * 0.42 + (reduced ? 0 : state.time * 0.035);
  const wa = b.win || WIN0, wb = c.win || WIN0, win = wa.map((v, i) => lerp(v, wb[i], smooth(t)));

  // the long take of the opening, and the weight of the gate as it shuts
  let filmFocus = 0;
  if (building && FILM) {
    const f = FILM(T), g = smooth(t / 0.3);
    filmFocus = V.len(V.sub(f.eye, T < 2.2 ? BALL : [0, 200, 10]));
    eye = V.mix(f.eye, eye, g); tgt = V.mix(f.tgt, tgt, g); shift = [lerp(f.shift[0], shift[0], g), lerp(f.shift[1], shift[1], g)]; ap = Math.max(ap, f.ap * (1 - g));
    const thump = (at, k2) => { const q = T - at; return q > 0 && q < 0.6 ? Math.sin(q * 46) * Math.exp(-q * 9) * k2 : 0; };
    const sk = thump(CUE.gate, 2.2) + thump(CUE.bar, 0.9) + thump(CUE.leg, 0.8);
    eye[1] += sk; tgt[1] += sk * 0.7;
  }

  /* the signal: on its way through the logo, or down the line between the parts */
  if (!state.frozen) {
    state.pulses.forEach((q) => { q.d += dt * (q.d < WAY.node ? SPEED : ROUND); });
    state.pulses = state.pulses.filter((q) => q.d < WAY.end + 260);
    tellStory(dt, !building && w.i === 0 && t < 0.02 && T >= CUE.cam);
    if (!building && !reduced && w.j === S.length - 1 && t > 0.9) { state.next -= dt; if (state.next < 0) { state.next = 5.4; sendSignal(); } }
    const step = Math.floor(sc + 0.62);
    if (step !== state.step) { if (state.step !== undefined && step > state.step && step >= 2 && !reduced) sendSignal(40); state.step = step; }
  }
  // the network goes down when the ring is hit, and is up again before the parts have settled
  const down = smooth((sc - 0.10) / 0.16) * (1 - smooth((sc - 0.98) / 0.34));
  const flick = down > 0.001 && down < 0.999 ? (Math.sin(Math.floor(state.time * 22) * 12.9898) * 43758.5453 % 1 + 1) % 1 : 1;
  state.power = reduced ? 1 - down : (1 - down) * (down > 0.02 && down < 0.98 ? (flick > 0.45 ? 1 : 0.2) : 1);
  sig.power = state.power; sig.moons = building ? smooth((T - CUE.orbits[0]) / 0.6) : 1;
  const first = building ? firstSignal(T) : 1e5;
  sig.draw = building ? first : 1e5;
  sig.orbit = building ? (T < CUE.orbits[0] ? -1 : smooth((T - CUE.orbits[0]) / (CUE.orbits[1] - CUE.orbits[0])) * 1.03) : 1;
  if (building && T > CUE.line[0]) { if (!state.lead) { state.lead = { d: 0, lead: true }; state.pulses.unshift(state.lead); } state.lead.d = first; }
  if (!building && state.lead) state.lead = null;
  sig.s.fill(-1e5); state.pulses.slice(0, 4).forEach((q, i) => { sig.s[i] = q.d; });
  if (story.d > -100) for (let i = state.pulses.length, n = 0; i < 4; i++, n++) sig.s[i] = story.d - n * 42;      // the slow light has a long tail
  sig.thread = toColumn * 760 * smooth(E);
  sparks.n = 0;

  const plaques = [];
  const frames = {};
  for (let i = 0; i < PLAQUES.length; i++) {
    const ch = i + FIRST, gone = plaqueGone(ch, sc);
    const model = plaqueFrame(ch, sc);
    frames[ch] = model;
    // the light runs into the plaque as it settles, and passes through it again every few seconds
    if (gone < 0.999) plaques.push({ i, model, d: gone, lit: reduced ? 2 : clamp((sc - (ch - 0.40)) / 0.38) * 1.12, run: reduced || Math.abs(sc - ch) > 0.3 ? -9 : ((state.time + i) % 5.4) / 1.5 - 0.1 });
  }

  // the portrait: the motes gather into the face as the first card arrives, then sink into it
  const face = reduced || !scene.hasFace ? { form: 0, sink: 1 } : { form: smooth((sc - 1.0) / 0.55) * (1 - smooth((sc - 2.1) / 0.3)), sink: smooth((sc - 1.62) / 0.18) * (1 - smooth((sc - 2.1) / 0.25)) };
  face.model = plaqueFrame(2, sc);
  for (const q of plaques) if (q.i === 0) q.ink = face.sink;

  // a small sway of the camera with the hand
  if (!reduced) {
    const fwd0 = V.norm(V.sub(tgt, eye)), right = V.norm(V.cross(fwd0, [0, 1, 0])), up0 = V.cross(right, fwd0);
    const dist = V.len(V.sub(tgt, eye));
    eye = V.add(eye, V.add(V.mul(right, state.smx * dist * 0.022), V.mul(up0, -state.smy * dist * 0.014)));
    const dr = lerp(0.006, 0.012, E) * dist;
    eye = V.add(eye, V.mul(right, Math.sin(state.time * 0.13) * dr * E));
  }

  // pieces
  const xf = scene.xfData;
  const idle = reduced ? 0 : (1 - smooth(E / 0.12)) * smooth((T - CUE.cam) / 1.4);
  const fy = Math.sin(state.time * 0.55) * 4 * idle, fq = Q.axis([0, 1, 0], (Math.sin(state.time * 0.33) * 0.07 + Math.sin(state.time * 0.17 + 1.3) * 0.03) * idle);
  const seat = (p) => { const r = Q.rot(fq, [p[0], p[1] - 186, p[2]]); return [r[0], 186 + r[1] + fy, r[2]]; };
  const colQ = Q.axis([0, 1, 0], -turn), cs = Math.cos(turn), sn = Math.sin(turn);
  let maxP = 0, reach = 0, bead = 0;
  const hover = state.hoverRay;
  for (let i = 0; i < P.length; i++) {
    const s = P[i];
    if (s.kind === 'thread') { xf.set([s.c[0], s.c[1], s.c[2], 0, 0, 0, 0, 1, s.c[0], s.c[1], s.c[2], 1, 0, 0, 0, sig.thread > 1 ? 1 : 0], i * XF); continue; }
    const pr = clamp((E - s.delay * 0.62) / (1 - 0.62 * 0.36));
    const p = 1 - Math.pow(1 - pr, 2.6);              // away fast, then drifting
    const ps = pr * pr * (3 - 2 * pr);
    s.p = p;
    if (p > maxP) maxP = p;
    let tx = s.T[0], ty = s.T[1], tz = s.T[2], scale = 1, heroOn = 0, lit = 0, shown = 1;
    if (toColumn > 0) {
      let cx, cz;
      if (s.colA !== undefined) { const an = s.colA + turn + (reduced ? 0 : state.time * s.own); cx = Math.cos(an) * s.colR; cz = Math.sin(an) * s.colR; }
      else { cx = s.col[0] * cs - s.col[2] * sn; cz = s.col[0] * sn + s.col[2] * cs; }
      tx = lerp(tx, cx, toColumn); ty = lerp(ty, s.col[1], toColumn); tz = lerp(tz, cz, toColumn);
    }
    if (s.anchor) {
      const ac = s.anchor.c;
      heroOn = smooth((sc - (ac - 0.82)) / 0.6) * (1 - smooth((sc - (ac + 0.2)) / 0.5));
      if (heroOn > 0) {
        const wp = M.apply(frames[ac], wide ? s.anchor.off : [-122, -112, 96]);
        tx = lerp(tx, wp[0], heroOn); ty = lerp(ty, wp[1], heroOn); tz = lerp(tz, wp[2], heroOn);
        scale = lerp(1, s.anchor.scale * (wide ? 1 : 0.7), heroOn);
      }
    }
    let x = lerp(s.c[0], tx, p), y = lerp(s.c[1], ty, p), z = lerp(s.c[2], tz, p);
    if (p > 0.001 && !reduced) {
      const f = s.wf * state.time, am = s.amp * p * (s.calm ? 1 - 0.6 * toColumn : 1);
      x += Math.sin(f + s.wob[0]) * am; y += Math.sin(f * 0.83 + s.wob[1]) * am; z += Math.cos(f * 0.71 + s.wob[2]) * am;
      // the hand moves through them, and they drift out of its way
      if (hover && dt > 0 && !s.calm) {
        const r = V.sub([x, y, z], hover.o), along = V.dot(r, hover.d);
        const perp = V.sub(r, V.mul(hover.d, along)), dp = V.len(perp) || 1;
        const rch = 150 + s.size * 0.5;
        if (dp < rch) {
          const force = (1 - dp / rch) * (1 - dp / rch) * 900 * Math.min(1, hover.speed * 0.012 + 0.06);
          s.vel[0] += perp[0] / dp * force * dt; s.vel[1] += perp[1] / dp * force * dt; s.vel[2] += perp[2] / dp * force * dt;
        }
      }
      for (let q = 0; q < 3; q++) {
        s.vel[q] += -s.push[q] * 2.2 * dt;
        s.vel[q] *= Math.exp(-dt * 1.5);
        s.push[q] += s.vel[q] * dt;
      }
      x += s.push[0] * p; y += s.push[1] * p; z += s.push[2] * p;
    }
    let q;
    if (s.kind === 'orbit') q = Q.axis(s.N, reduced ? 0 : state.time * s.rate + (building ? 0 : 0));
    else {
      const ang = s.spin * ps + (reduced || s.calm ? 0 : Math.sin(s.wf * 0.8 * state.time + s.wob[1]) * 0.05 * p);
      q = Q.axis(s.axis, ang);
      if (toColumn > 0 && s.colA === undefined) q = Q.nlerp(q, s.kind === 'rod' ? colQ : s.upright || s.calm ? [0, 0, 0, 1] : Q.mul(colQ, Q.axis([0, 0, 1], Math.sin(s.wob[0]) * 0.05)), toColumn * p);
    }
    if (heroOn > 0) {
      const ac = s.anchor.c;
      const sway = reduced ? 0 : Math.sin(state.time * 0.45 + ac) * 0.16;
      q = Q.nlerp(q, Q.mul(Q.axis([0, 1, 0], (REST + (ac - sc) * STEP) * (wide ? 0.4 : 0.2) + sway + state.smx * 0.16), s.anchor.q), heroOn);
      // dark, until light passes through it
      state.heroT = heroOn > 0.9 ? state.heroT + dt : 0;
      const cy = state.heroT % 8.4;
      lit = reduced ? 0.8 * heroOn : heroOn * smooth((cy - 0.35) / 0.7) * (1 - smooth((cy - 5.6) / 1.5)) * 0.95;
    }
    if (building) {
      if (s.ease === 'pop') { scale *= pop(T - s.tl); shown = T > s.tl ? 1 : 0; lit += s.kind === 'ball' ? Math.exp(-Math.max(0, T - s.tl) * 1.9) * 1.6 : 0; }
      else if (s.ease !== 'none') {
        const u = clamp((T - (s.tl - s.dur)) / s.dur), after = T - s.tl;
        shown = u > 0 ? 1 : 0;
        let am = s.ease === 'heavy' ? 1 - Math.pow(u, 2.3) : s.ease === 'snap' ? 1 - Math.pow(u, 1.5) * (1 + (1 - u) * 0.6) : Math.pow(1 - u, 3);
        if (s.ease === 'heavy' && after > 0) am = 0.0055 * Math.abs(Math.sin(after * 15)) * Math.exp(-after * 7);     // it is heavy: it lands, gives a little, and stays
        if (am > 0.00001) { x += s.io[0] * am; y += s.io[1] * am; z += s.io[2] * am; if (s.iang) q = Q.mul(Q.axis(s.ia, s.iang * am), q); }
      }
    }
    if (s.kind === 'ball' || s.kind === 'hub' || s.kind === 'node') lit += state.room * (s.kind === 'ball' ? 0.42 : 0.30);       // at night the glass keeps some of the light
    if (story.all > 0 && (s.kind === 'ball' || s.kind === 'hub' || s.kind === 'node' || s.kind === 'core')) lit += story.all * (s.kind === 'core' ? 0.9 : 0.75);
    if (idle > 0.0001) { const r = seat([x, y, z]); x = r[0]; y = r[1]; z = r[2]; q = Q.mul(fq, q); }
    // how much of its place a part still holds; the shade between neighbours goes when they part
    const off = Math.hypot(x - s.c[0], y - s.c[1] - fy, z - s.c[2]), home = idle > 0.0001 && p < 0.001 ? 1 : Math.exp(-off * off / 160) * (p < 0.4 ? 1 : 0);
    if (shown) reach = Math.max(reach, Math.hypot(x, y - 200, z) + s.size * 0.5 * scale);
    if (s.kind === 'ball' || s.kind === 'hub' || s.kind === 'node') {
      sig.beads.set([x, y, z, shown ? s.r * scale : 0], bead * 4);
      sig.beadLit[bead++] = lit + glowAt(s.kind === 'ball' ? 0 : s.kind === 'hub' ? WAY.hub : WAY.node, 150) * 0.95;
    }
    xf[i * XF] = x; xf[i * XF + 1] = y; xf[i * XF + 2] = z; xf[i * XF + 3] = 0;
    xf[i * XF + 4] = q[0]; xf[i * XF + 5] = q[1]; xf[i * XF + 6] = q[2]; xf[i * XF + 7] = q[3];
    xf[i * XF + 8] = s.c[0]; xf[i * XF + 9] = s.c[1]; xf[i * XF + 10] = s.c[2]; xf[i * XF + 11] = scale;
    xf[i * XF + 12] = lit; xf[i * XF + 13] = home; xf[i * XF + 14] = heroOn; xf[i * XF + 15] = shown;
  }
  if (state.hoverRay) state.hoverRay.speed *= Math.exp(-dt * 5);

  // the light the signal throws, and the glow at its head
  const SIG = V.mix([0.34, 0.03, 1.05], [0.95, 0.30, 1.9], state.room), HOT = V.mix([0.95, 0.50, 2.1], [2.6, 1.9, 3.6], state.room), ns = 0.70 + 0.30 * state.room, apart = toColumn * smooth(E);
  sig.lights.fill(0);
  state.pulses.slice(0, 3).forEach((q, i) => {
    const D = q.d, on = state.power * (1 - smooth((D - 330) / 60)) * smooth(D / 14);
    if (on < 0.01 || (E > 0.02 && apart < 0.02)) return;
    const col = [0, THREAD_Y + 460 - (D - 26) / 0.42, 0], at = V.mix(seat([0, BALL[1] - D, 30]), col, apart);
    sig.lights.set([at[0], at[1], at[2], on * lerp(0.55, 1.5, apart) * (1 + state.room * 0.5)], i * 4);
    if (apart > 0.4) { spark(col, 16, HOT, -1); spark(col, 120, SIG, 0.75 * ns * apart); for (let n = 1; n < 26; n++) spark([Math.sin(n * 2.4 + state.time * 3) * n * 0.16, col[1] + n * 5.2, Math.cos(n * 2.4) * n * 0.16], 11 * (1 - n / 27), SIG, -1 * (1 - n / 26)); return; }
    if (E > 0.02) return;
    if (D < WAY.notch || (D > WAY.core + 24 && D < WAY.hub)) spark(seat([0, BALL[1] - D, 8]), 34, SIG, 0.62 * ns * on);
    for (const [run, z] of BRANCH) for (const [d0, d1, p0, p1] of run) if (D >= d0 && D < d1) { const u = (D - d0) / (d1 - d0); for (const m of [-1, 1]) spark(seat([m * lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u), z]), 26, SIG, 0.5 * ns * state.power); }
    if (D > WAY.hub && D < WAY.node) { const u = (D - WAY.hub) / (WAY.node - WAY.hub); for (const m of [-1, 1]) spark(seat([m * LOGO.X(LOGO.D.node.x) * u, lerp(LOGO.Y(LOGO.D.hub.y), LOGO.Y(LOGO.D.node.y), u), 9]), 30, SIG, 0.6 * ns * state.power); }
  });
  if (building && T > 0) {
    // the signal comes in from the light outside
    const u = Math.pow(clamp(T / CUE.arrive), 0.86), after = T - CUE.arrive;
    if (after < 0.42) {
      const fade = 1 - clamp(after / 0.42), head = cometAt(u);
      for (let n = 0; n < 640; n++) { const q = u - n * 0.00085; if (q <= 0) break; const f = 1 - n / 640; spark(cometAt(q), lerp(0.6, 6.5, f * f), V.mix(HOT, SIG, clamp(n / 130)), -fade * f * f * 0.62); }
      if (after < 0) { spark(head, 15, HOT, -1); spark(head, 120, SIG, 0.85); sig.lights.set([head[0], head[1], head[2], 1.4], 8); }
    }
    if (after > 0 && after < 0.9) { spark(BALL, 90 + after * 420, SIG, 0.95 * Math.pow(1 - after / 0.9, 2)); sig.lights.set([BALL[0], BALL[1], BALL[2] + 40, 2.2 * Math.pow(1 - after / 0.9, 2)], 8); }
    for (const [at, y0, y1] of [[CUE.bar, 232, 266], [CUE.gate, 197, 227]]) { const q = T - at; if (q > 0 && q < 0.4) for (let n = 0; n < 6; n++) spark([0, lerp(y0, y1, n / 5), 16], 52, SIG, 0.42 * Math.pow(1 - q / 0.4, 2)); }
    if (T > CUE.line[1] && T < CUE.run + 0.1) spark([0, BALL[1] - WAY.notch, 10], 40 + Math.sin(T * 14) * 5, SIG, 0.75 * ns);      // it waits at the gate
  }

  // focus: follow the subject, or a given distance
  const focus = building && filmFocus && ap > 0.001 && t < 0.3 ? filmFocus : lerp(b.focus, c.focus, smooth(t));

  const past = Math.max(0, state.y - lastY - vh * 0.42);
  if (envK !== state.room) { envCache = buildEnv(state.room); envK = state.room; scene.dirty = true; }

  const moving = !reduced;
  // the name fades and lifts away with its chapter
  const heroO = w.i === 0 ? 1 - clamp(w.e / 0.18) : 0;
  const titleA = title.on ? heroO * (reduced ? 1 : smooth((T - CUE.name) / 0.15)) : 0;
  const titleWipe = reduced || !building ? 2 : 0.05 + smooth((T - CUE.name) / 1.35) * 0.85;
  const titleRect = title.on ? [title.rect[0], title.rect[1] + (1 - heroO) * 0.03, title.rect[2], title.rect[3]] : title.rect;
  // the sun's shadows are worked out over just enough of the room
  const cards = smooth((sc - 0.86) / 0.3) * (1 - smooth((sc - 10.6) / 0.32));
  const lw = Math.min(900, Math.max(232, reach * 1.06 + 12, 900 * cards)), lc = [0, lerp(200, 330, cards), 0];
  const sigKey = [eye, tgt, fov, shift, E, ap, focus, flecks, dust, sc, titleA, state.room, win, moving ? state.time : 0].join();
  const offscreen = state.y > lastY + vh * 1.05;
  const t0 = performance.now();
  state.tick = (state.tick || 0) + 1;
  const covered = sheetEl && sheetEl.open && innerWidth < 900;
  const resting = (fps.tier > 1 || fps.avg < 0.0105) && maxP <= 0.001 && !building;        // at rest, a slow machine or a very fast screen draws every other frame
  if ((sigKey !== state.lastSig || scene.dirty) && !offscreen && (!covered || scene.dirty) && (!resting || scene.dirty || state.tick % 2 === 0)) {
    scene.draw({ eye, tgt, fov, shift, ap, focus, flecks, dust, swirl, plaques, titleA, titleWipe, titleX: title.x / vw, titleRect, face, time: state.time, env: envCache, win, lw, lc, sig, sparks, still: reduced && maxP <= 0.001 && !plaques.length });
    state.lastSig = sigKey;
    pace(dt);
  }
  canvas.style.visibility = offscreen ? 'hidden' : 'visible';
  paintPanels(w, past);
  document.body.classList.toggle('left-room', past > 0);
  paintSeek(sc, past);
  state.lastEye = eye; state.lastFov = fov;
  state.renderMs = performance.now() - t0;
}

// if the machine can't hold the frame rate: fewer pixels first, then no lens
function pace(dt) {
  fps.acc += dt; fps.n++;
  if (fps.n >= 40) {
    const avg = fps.avg = fps.acc / fps.n;
    fps.acc = 0; fps.n = 0;
    if (avg > 0.036 && fps.tier < 3) {
      fps.tier++;
      if (fps.tier === 3) scene.useDof = false;
      metrics();
    }
  }
}

const seek = $('.seek'), seekLinks = seek ? $$('a[data-ch]', seek) : [];
let seekOn = null, seekAt = -1;
function paintSeek(sc, past) {
  if (!seek) return;
  const on = sc > 1.72 && sc < 10.55 && past <= 0;
  if (on !== seekOn) { seekOn = on; seek.classList.toggle('on', on); }
  const at = Math.round(sc);
  if (at !== seekAt) { seekAt = at; seekLinks.forEach((a) => { if (a.dataset.ch.split(' ').includes(String(at))) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); }
}

const lastO = [];
function paintPanels(w, past) {
  panels.forEach((p, i) => {
    let o = 0;
    if (i === w.i) o = 1 - clamp(w.e / 0.18);
    if (i === w.j && w.j !== w.i) o = Math.max(o, clamp((w.e - 0.82) / 0.18));
    const lift = i === panels.length - 1 ? past : 0;
    const key = o.toFixed(3) + '|' + lift.toFixed(1);
    if (key === lastO[i]) return;
    lastO[i] = key;
    p.style.opacity = o.toFixed(3);
    const drift = (1 - o) * (i === w.j && w.j !== w.i ? 28 : -28);
    p.style.transform = `translateY(${(drift - lift).toFixed(1)}px)`;
    p.classList.toggle('off', o < 0.02);
    p.classList.toggle('on', o > 0.5);
  });
  const bar = $('#seam');
  if (bar) {
    const maxY = Math.max(1, document.documentElement.scrollHeight - vh);
    const v = (scrollY / maxY).toFixed(4);
    if (v !== frame.bar) { frame.bar = v; bar.style.transform = `scaleY(${v})`; }
  }
}

/* ---------- a ping moves through the room ---------- */
const sheetEl = document.getElementById('sheet');
window.NetScene = {
  get ready() { return !!scene; },
  ping(x, y) {
    if (!scene || !scene.lastVP || !state.lastEye || reduced) return;
    if (state.build < CUE.end) { state.hurry = 4; return; }
    sendSignal(); state.next = 5.4;
    const inv = M.invert(scene.lastVP), nx = x / vw * 2 - 1, ny = 1 - y / vh * 2;
    const w = inv[3] * nx + inv[7] * ny + inv[11] + inv[15];
    const far = [(inv[0] * nx + inv[4] * ny + inv[8] + inv[12]) / w, (inv[1] * nx + inv[5] * ny + inv[9] + inv[13]) / w, (inv[2] * nx + inv[6] * ny + inv[10] + inv[14]) / w];
    state.hoverRay = { o: state.lastEye, d: V.norm(V.sub(far, state.lastEye)), speed: 90 };
  },
  flash() {},
};

/* ---------- hand ---------- */
window.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  state.mx = (e.clientX / vw - 0.5) * 2;
  state.my = (e.clientY / vh - 0.5) * 2;
  if (scene && scene.lastVP && state.lastEye && !reduced) {
    const inv = M.invert(scene.lastVP);
    const nx = state.mx, ny = -state.my;
    const w = inv[3] * nx + inv[7] * ny + inv[11] + inv[15];
    const far = [(inv[0] * nx + inv[4] * ny + inv[8] + inv[12]) / w, (inv[1] * nx + inv[5] * ny + inv[9] + inv[13]) / w, (inv[2] * nx + inv[6] * ny + inv[10] + inv[14]) / w];
    const d = V.norm(V.sub(far, state.lastEye));
    const speed = Math.hypot(e.movementX || 0, e.movementY || 0);
    state.hoverRay = { o: state.lastEye, d, speed: Math.max(speed, state.hoverRay ? state.hoverRay.speed : 0) };
  }
}, { passive: true });

document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || !scene) return;
  const i = chapters.findIndex((c) => '#' + c.id === a.getAttribute('href'));
  if (i < 0) return;
  e.preventDefault();
  scrollTo({ top: ys[i], behavior: reduced ? 'auto' : 'smooth' });
});
panels.forEach((p, i) => p.addEventListener('focusin', () => {
  if (scene) scrollTo({ top: ys[i], behavior: reduced ? 'auto' : 'smooth' });
}));
let seenW = innerWidth, seenH = innerHeight;
window.addEventListener('resize', () => {
  if (innerWidth < 900 && innerWidth === seenW && Math.abs(innerHeight - seenH) < 140) return;      // only the browser's own bar moved
  seenW = innerWidth; seenH = innerHeight;
  metrics();
});
lightsBtn.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'night' ? 'day' : 'night';
  store.set(THEME_KEY, root.dataset.theme);
  paintTheme();
});
const reveal = new IntersectionObserver((list) => {
  list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); } });
}, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });
$$('.reveal').forEach((el) => reveal.observe(el));

function printed() {
  if (window.__loaderDone) window.__loaderDone();
  scene = null;
  root.classList.remove('live');
  root.classList.add('no-gl');
  metrics();
}

async function start() {
  try {
    const small = innerWidth < 900 || (navigator.deviceMemory && navigator.deviceMemory < 4);
    tell(0.25);
    const data = LOGO.build({ lite: small });
    scene = new Scene(data);
    scene.bake();
    tell(0.55);
    await Promise.all([
      document.fonts.load('500 italic 40px Fraunces'), document.fonts.load('italic 400 20px Fraunces'),
      document.fonts.load('360 40px "Fraunces Mast"'),
      document.fonts.load('600 20px "Instrument Sans"'),
      document.fonts.load('700 40px "Aref Ruqaa"', '\u0645\u0646\u0627\u0641'),
    ]).catch(() => {});
    tell(0.75);
    scene.setName(paintName());
    const k = innerWidth < 900 ? 2 : 3;
    const portrait = await new Promise((res) => { if (!window.__PORTRAIT) { res(null); return; } const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = window.__PORTRAIT; });
    delete window.__PORTRAIT;
    scene.setCards(PLAQUES.map((d) => paintPlaque(d, k, portrait)));
    if (portrait) scene.setFace(portrait);
    P = plan(data);
    const tris = $('[data-tris]'), pieces = $('[data-pieces]');
    if (tris) tris.textContent = (Math.round(data.ni / 3 / 1000) * 1000).toLocaleString('en-US');
    if (pieces) pieces.textContent = data.pieces.filter((p) => p.kind !== 'thread').length;
    tell(0.95);
  } catch (err) {
    console.warn('Showing the printed views instead:', err.message);
    printed();
    return;
  }
  canvas.addEventListener('webglcontextlost', printed);
  root.classList.add('live');
  // the views are drawn on a canvas, so their descriptions reach screen readers another way
  $$('.still').forEach((img) => { const p = document.createElement('p'); p.className = 'sr'; p.textContent = img.alt; img.after(p); });
  metrics();
  state.y = scrollY;
  if (scrollY > 40) state.build = 99;
  if (state.build >= 99) root.classList.add('told');
  if (window.__loaderDone) window.__loaderDone();
  requestAnimationFrame(frame);
}

const hasGL = (() => { try { const c = document.createElement('canvas').getContext('webgl2'); return !!(c && c.getExtension('EXT_color_buffer_float')); } catch (e) { return false; } })();
const tell = (p) => { if (window.__loaderProgress) window.__loaderProgress(p); };
metrics();
// a breath first, so the loader is on the screen before the heavy work begins
if (hasGL) requestAnimationFrame(() => setTimeout(start, 30));
else printed();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(metrics);

})();
