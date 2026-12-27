// =================================================================
// The logo of Manaf, as numbers.
// Every part below is written in the coordinates of the drawing: x is measured from the
// middle line, y runs down the page, in pixels. The page turns them into solid parts
// when it opens, so there is no model file to download and every edge is exact.
// Read it from top to bottom: the signal, the line, the gate, the core, the traces,
// the three spheres, the ring.
// =================================================================
(() => {
'use strict';

const K = 0.335;                 // millimetres to one pixel of the drawing
const LIFT = 16;                 // how high the ring floats above the floor
const X = (x) => x * K, Y = (y) => (1194 - y) * K + LIFT;

/* ---------- the drawing (the right half; the left half is its mirror) ---------- */
const D = {
  ball: { x: 0, y: 156.3, r: 76.6 },
  orbit: { a: 161, b: 57.5, tilt: 37.7, r: 6.2, moon: 17, at: 45 },
  stem: { from: 226, to: 452, r: 7.6 },
  bar: [[0, 446], [320.6, 223], [395, 274.5], [0, 549]],
  frame: [[0, 564], [395, 289.5], [395, 1092], [314, 1151], [314, 1062], [331, 1050], [331, 423], [0, 653]],
  tray: [[337, 418], [0, 651], [0, 754], [71, 705], [86, 711], [186, 642], [186, 984], [303, 1068], [337, 1046]],
  seat: [[0, 536], [386, 270.5], [386, 294], [0, 562.5]],              // the dark behind the gap under the bar
  slot: [[299, 1056], [313, 1060], [313, 1146], [299, 1144]],          // between the foot of the gate and the leg
  brow: [[112, 709], [112, 696], [181, 648], [181, 662]],              // and over the top of the leg
  outer: [[318, 449], [84, 611.5], [84, 705], [259, 585], [259, 922], [318, 963]],
  inner: [[249, 605], [191, 645], [191, 961], [249, 920]],
  foot: [[254, 931], [318, 975], [318, 1045], [304, 1054], [191, 973]],
  leg: [[180, 657], [113, 704], [113, 1014], [298, 1148], [298, 1064], [180, 978]],
  core: [[0, 667], [72, 618], [72, 709], [0, 759]],
  stem2: { from: 752, to: 1010.5, r: 7.6 },
  hub: { x: 0, y: 1010.5, r: 27.6 },
  node: { x: 142, y: 1155, r: 29.6 },
  ring: { y: 670, ro: 524, ri: 489 },
  traces: {                      // the lines in the metal
    bar: { line: [[0, 494], [315, 274.5]], dot: 12.7 },
    frame: { line: [[0, 605], [364, 351.5], [364, 517.5]], dot: 12.2 },
    leg: { line: [[147.5, 681], [147.5, 996], [260, 1077.5]], dot: 11.4 },
    width: 7.4,
  },
};

/* ---------- how far the signal has travelled when it reaches a point, in millimetres ---------- */
const down = (y) => (y - D.ball.y) * K;                      // along the middle line
const WAY = {
  notch: down(446), bar: down(494), frame: down(605), core: down(690), leg: down(690) + 26,
  hub: down(D.hub.y), node: down(D.hub.y) + Math.hypot(D.node.x, D.node.y - D.hub.y) * K,
};
WAY.ringFrom = Math.asin(D.node.x / ((D.ring.ro + D.ring.ri) / 2));       // the ring lights from the two lower spheres upward
WAY.ringR = (D.ring.ro + D.ring.ri) / 2 * K;
WAY.end = WAY.node + (Math.PI - WAY.ringFrom) * WAY.ringR;

/* ---------- a small modelling kit ---------- */
const MAT = { cream: 0, broken: 1, dark: 2, tray: 3, violet: 4, glass: 5, gem: 6, thread: 7 };
const STRIDE = 10;               // position 3, normal 3, piece, material, way, spare

class Mesh {
  constructor() { this.v = []; this.i = []; this.pieces = []; }
  piece(kind, more = {}) { this.pieces.push({ kind, ...more }); this.id = this.pieces.length - 1; return this.id; }
  add(x, y, z, nx, ny, nz, mat, way = 0, spare = 0) { this.v.push(x, y, z, nx, ny, nz, this.id, mat, way, spare); return this.v.length / STRIDE - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
}

const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

// ear clipping; the outlines here are small
function earcut(P) {
  const n = P.length, idx = [...Array(n).keys()], out = [];
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 4000) {
    let done = false;
    for (let q = 0; q < idx.length; q++) {
      const i0 = idx[(q + idx.length - 1) % idx.length], i1 = idx[q], i2 = idx[(q + 1) % idx.length];
      const a = P[i0], b = P[i1], c = P[i2], k = cr(a, b, c);
      if (Math.abs(k) < 1e-9) { idx.splice(q, 1); done = true; break; }          // a point on a straight line adds nothing
      if (k < 0) continue;
      let inside = false;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        const p = P[j];
        if (cr(a, b, p) >= -1e-9 && cr(b, c, p) >= -1e-9 && cr(c, a, p) >= -1e-9) { inside = true; break; }
      }
      if (inside) continue;
      out.push(i0, i1, i2); idx.splice(q, 1); done = true; break;
    }
    if (!done) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

// The section through an edge, from the side wall to the face: a chamfer of width b and depth h, its two corners rounded by f.
// Each step is [how far in from the outline, how far below the face, the angle of the surface].
function edge(b, h, f) {
  const slope = Math.atan2(b, h);                             // angle of the chamfer's normal above the horizontal
  const out = [], seg = 3;
  const arc = (px, pz, a0, a1) => {                           // a fillet that touches both faces next to the corner (px, pz)
    const half = (a1 - a0) / 2, t = f * Math.tan(half), n0 = [Math.cos(a0), Math.sin(a0)];
    const d0 = [-Math.sin(a0), Math.cos(a0)];                 // walking direction along the first face: outward x, up z
    const p0 = [px - d0[0] * t, pz - d0[1] * t], c = [p0[0] - n0[0] * f, p0[1] - n0[1] * f];
    for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg; out.push([-(c[0] + Math.cos(a) * f), -(c[1] + Math.sin(a) * f), a]); }
  };
  arc(0, -h, 0, slope);
  arc(-b, 0, slope, Math.PI / 2);
  return out;                                                 // inset, depth below the face, angle
}

// An outline pushed out into a solid. Points: [x, y, flags]; 'c' marks an edge that is a break or a joint and gets no chamfer,
// 's' a point on a curve, where the surface runs on smoothly.
function prism(m, pts, z0, z1, o) {
  const cc = area(pts) > 0 ? pts : [...pts].reverse().map((p, i, a) => { const q = a[(i + 1) % a.length]; return [p[0], p[1], ((p[2] || '').includes('s') ? 's' : '') + ((q[2] || '').includes('c') ? 'c' : '')]; });
  const n = cc.length, E = [], front = edge(o.b, o.h || o.b, o.f || 0.35), back = edge(o.bb || 0.8, o.bb || 0.8, 0.25);
  for (let i = 0; i < n; i++) {
    const a = cc[i], b = cc[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    E.push({ n: [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], cut: (a[2] || '').includes('c') });
  }
  // every point of the outline becomes one vertex (smooth) or a few (a corner)
  const R = o.r === undefined ? 0.55 : o.r, V2 = [];
  for (let i = 0; i < n; i++) {
    const p = cc[i], e0 = E[(i + n - 1) % n], e1 = E[i];
    const w0 = e0.cut ? 0 : 1, w1 = e1.cut ? 0 : 1, det = e0.n[0] * e1.n[1] - e0.n[1] * e1.n[0];
    let mv;
    if (Math.abs(det) < 1e-4) mv = [-e1.n[0] * Math.max(w0, w1), -e1.n[1] * Math.max(w0, w1)];
    else mv = [(-w0 * e1.n[1] + w1 * e0.n[1]) / det, (-w1 * e0.n[0] + w0 * e1.n[0]) / det];
    const smooth = (p[2] || '').includes('s');
    if (smooth) {
      const s = [e0.n[0] + e1.n[0], e0.n[1] + e1.n[1]], l = Math.hypot(s[0], s[1]) || 1;
      V2.push({ p, mv, nn: [s[0] / l, s[1] / l], c0: e0.cut, c1: e1.cut, end: true });
    } else if (det > 0.05 && w0 && w1 && R > 0) {
      const seg = o.seg || 3, a0 = Math.atan2(e0.n[1], e0.n[0]); let a1 = Math.atan2(e1.n[1], e1.n[0]);
      if (a1 < a0) a1 += Math.PI * 2;
      for (let q = 0; q <= seg; q++) { const a = a0 + (a1 - a0) * q / seg; V2.push({ p, mv, nn: [Math.cos(a), Math.sin(a)], rc: R, end: q === seg }); }
    } else {
      V2.push({ p, mv, nn: e0.n, cut: e0.cut, end: false, hard: true });
      V2.push({ p, mv, nn: e1.n, cut: e1.cut, end: true });
    }
    V2[V2.length - 1].edge = i;
  }
  const at = (v, d) => {
    if (v.rc) {
      if (d < v.rc) return [v.p[0] + v.mv[0] * v.rc + v.nn[0] * (v.rc - d), v.p[1] + v.mv[1] * v.rc + v.nn[1] * (v.rc - d)];
    }
    return [v.p[0] + v.mv[0] * d, v.p[1] + v.mv[1] * d];
  };
  const L = [];
  for (const [d, h, a] of [...back].reverse()) L.push([d, z0 + h, -a]);
  const zA = L[L.length - 1][1], zB = z1 - front[0][1], mid = o.mid || 1;
  for (let q = 1; q < mid; q++) L.push([0, zA + (zB - zA) * q / mid, 0]);
  for (const [d, h, a] of front) L.push([d, z1 - h, a]);
  const warp = o.warp || ((p) => p), wayOf = o.way || (() => -9999), spare = o.spare || 0;
  const M = V2.length;
  // each strip between two neighbours on the outline gets its own vertices, so a break can be a different material from the surface beside it
  for (let j = 0; j < M; j++) {
    const a = V2[j], b = V2[(j + 1) % M];
    if (a.p === b.p && !a.rc) continue;                        // the two halves of a hard corner: nothing between them
    const cut = a.edge !== undefined && E[a.edge].cut;
    const mat = cut ? MAT.broken : o.mat, row = [];
    const na = cut ? E[a.edge].n : a.nn, nb = cut ? E[a.edge].n : b.nn;
    for (const [d, z, ang] of L) {
      const pa = warp(at(a, d), z), pb = warp(at(b, d), z), c = cut ? 1 : Math.cos(ang), s = cut ? 0 : Math.sin(ang);
      row.push([m.add(pa[0], pa[1], z, na[0] * c, na[1] * c, s, mat, wayOf(pa), spare), m.add(pb[0], pb[1], z, nb[0] * c, nb[1] * c, s, mat, wayOf(pb), spare)]);
    }
    for (let q = 0; q < row.length - 1; q++) { const [p0, p1] = row[q], [p2, p3] = row[q + 1]; m.tri(p0, p1, p2); m.tri(p1, p3, p2); }
  }
  // the two faces
  for (const side of [1, -1]) {
    const [d, z] = side > 0 ? L[L.length - 1] : L[0], P = [], ids = [];
    for (const v of V2) { const p = warp(at(v, d), z), q = P[P.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4) P.push(p); }
    while (P.length > 3 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-4) P.pop();
    for (const p of P) ids.push(m.add(p[0], p[1], z, 0, 0, side, o.mat, wayOf(p), spare));
    const t = earcut(P);
    for (let q = 0; q < t.length; q += 3) side > 0 ? m.tri(ids[t[q]], ids[t[q + 1]], ids[t[q + 2]]) : m.tri(ids[t[q]], ids[t[q + 2]], ids[t[q + 1]]);
  }
}

function tube(m, a, b, r, seg, mat, wa, wb) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), t = d.map((v) => v / l);
  const up = Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let u = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const ul = Math.hypot(...u); u = u.map((v) => v / ul);
  const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
  const steps = Math.max(2, Math.round(l / 6)), rows = [];
  const prof = [[0, r * 0.7, -0.8], [0.0, r * 0.94, -0.35], [r * 0.3, r, 0]];
  const L = [];
  for (const [s, q, k] of prof) L.push([s, q, k]);
  for (let i = 1; i < steps; i++) L.push([l * i / steps, r, 0]);
  for (const [s, q, k] of [...prof].reverse()) L.push([l - s, q, -k]);
  for (const [s, q, k] of L) {
    const row = [];
    for (let i = 0; i <= seg; i++) {
      const c = Math.cos(i / seg * Math.PI * 2), n = Math.sin(i / seg * Math.PI * 2), nr = Math.sqrt(1 - k * k);
      const dir = [u[0] * c + w[0] * n, u[1] * c + w[1] * n, u[2] * c + w[2] * n];
      row.push(m.add(a[0] + t[0] * s + dir[0] * q, a[1] + t[1] * s + dir[1] * q, a[2] + t[2] * s + dir[2] * q, dir[0] * nr + t[0] * k, dir[1] * nr + t[1] * k, dir[2] * nr + t[2] * k, mat, wa + (wb - wa) * s / l, s / l));
    }
    rows.push(row);
  }
  for (let q = 0; q < rows.length - 1; q++) for (let i = 0; i < seg; i++) { const A = rows[q][i], B = rows[q][i + 1], C = rows[q + 1][i], E2 = rows[q + 1][i + 1]; m.tri(A, B, C); m.tri(B, E2, C); }
  for (const [row, s] of [[rows[0], -1], [rows[rows.length - 1], 1]]) {
    const p = s < 0 ? a : b, c = m.add(p[0], p[1], p[2], t[0] * s, t[1] * s, t[2] * s, mat, s < 0 ? wa : wb, s < 0 ? 0 : 1);
    for (let i = 0; i < seg; i++) s < 0 ? m.tri(c, row[i + 1], row[i]) : m.tri(c, row[i], row[i + 1]);
  }
}

function sphere(m, c, r, seg, mat, way, spare = 0) {
  const rows = [], n = Math.round(seg * 0.6);
  for (let j = 0; j <= n; j++) {
    const v = j / n * Math.PI, row = [];
    for (let i = 0; i <= seg; i++) { const u = i / seg * Math.PI * 2, nx = Math.sin(v) * Math.cos(u), ny = Math.cos(v), nz = Math.sin(v) * Math.sin(u); row.push(m.add(c[0] + nx * r, c[1] + ny * r, c[2] + nz * r, nx, ny, nz, mat, way, spare)); }
    rows.push(row);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < seg; i++) { const A = rows[j][i], B = rows[j][i + 1], C = rows[j + 1][i], E2 = rows[j + 1][i + 1]; if (j) m.tri(A, B, C); if (j < n - 1) m.tri(B, E2, C); }
}

function torus(m, c, U, W, a, r, segA, segB, mat, way = 0) {
  const N = [U[1] * W[2] - U[2] * W[1], U[2] * W[0] - U[0] * W[2], U[0] * W[1] - U[1] * W[0]], rows = [];
  for (let i = 0; i <= segA; i++) {
    const u = i / segA * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u), rad = [0, 1, 2].map((q) => U[q] * cu + W[q] * su), row = [];
    for (let j = 0; j <= segB; j++) {
      const v = j / segB * Math.PI * 2, n = [0, 1, 2].map((q) => rad[q] * Math.cos(v) + N[q] * Math.sin(v));
      row.push(m.add(c[0] + rad[0] * a + n[0] * r, c[1] + rad[1] * a + n[1] * r, c[2] + rad[2] * a + n[2] * r, n[0], n[1], n[2], mat, way, i / segA));
    }
    rows.push(row);
  }
  for (let i = 0; i < segA; i++) for (let j = 0; j < segB; j++) { const A = rows[i][j], B = rows[i][j + 1], C = rows[i + 1][j], E2 = rows[i + 1][j + 1]; m.tri(A, C, B); m.tri(B, C, E2); }
  return N;
}

/* ---------- the parts ---------- */
function build({ lite = false } = {}) {
  const m = new Mesh(), S = lite ? 0.62 : 1, seg = (n) => Math.max(8, Math.round(n * S));
  let seed = 20261228;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const half = (list, s, joint) => {
    // the part on one side of the middle line; where it meets its other half the edge is a joint
    const p = list.map(([x, y]) => [X(x) * s, Y(y), '']);
    if (joint) for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; if (Math.abs(p[i][0]) < 1e-6 && Math.abs(q[0]) < 1e-6) p[i][2] = 'c'; }
    return p;
  };
  const side = (s) => (s < 0 ? 'L' : 'R');

  // 1. the signal, and the orbits that never stop
  const C = [0, Y(D.ball.y), 4], O = D.orbit;
  m.piece('ball', { at: C, r: X(D.ball.r) }); sphere(m, C, X(D.ball.r), seg(72), MAT.glass, 0);
  for (const s of [-1, 1]) {
    const t = O.tilt * Math.PI / 180, k = O.b / O.a, z = Math.sqrt(1 - k * k);
    const U = [Math.cos(t), Math.sin(t) * s, 0], W = [Math.sin(t) * s * k, -Math.cos(t) * k, z];
    m.piece('orbit', { at: C, r: X(O.a), s, U, W });
    const N = torus(m, C, U, W, X(O.a), X(O.r), seg(150), seg(14), MAT.violet, s > 0 ? 0 : -1);
    m.pieces[m.id].N = N;
    if (s > 0) for (const a of [-O.at, 180 - O.at]) { const q = a * Math.PI / 180, cs = Math.cos(q), sn = Math.sin(q); sphere(m, [0, 1, 2].map((i) => C[i] + (U[i] * cs + W[i] * sn) * X(O.a)), X(O.moon), seg(30), MAT.violet, 0, (q / (Math.PI * 2) + 1) % 1); }
  }
  // 2. the line
  m.piece('stem', { r: X(D.stem.r) }); tube(m, [0, Y(D.stem.from), 4], [0, Y(D.stem.to), 4], X(D.stem.r), seg(22), MAT.violet, down(D.stem.from), down(D.stem.to));
  // 3. the M: a gate in two halves
  for (const s of [-1, 1]) {
    m.piece('bar', { s }); prism(m, half(D.bar, s, true), -7, 15.5, { b: 2.3, h: 1.7, f: 0.45, mat: MAT.cream });
    prism(m, half(D.seat, s, true), -12.6, -7.2, { b: 0.3, f: 0.1, bb: 0.3, mat: MAT.tray });
    m.piece('frame', { s }); prism(m, half(D.frame, s, true), -13, 10, { b: 2.3, h: 1.7, f: 0.45, mat: MAT.cream });
    prism(m, half(D.tray, s, true), -13.6, -9, { b: 0.3, f: 0.1, bb: 0.3, mat: MAT.tray });     // the dark plate behind the panels is part of the gate
    m.piece('panel', { s, w: 'outer' }); prism(m, half(D.outer, s), -8.8, 2.4, { b: 1.15, h: 0.9, f: 0.28, mat: MAT.dark });
    m.piece('panel', { s, w: 'inner' }); prism(m, half(D.inner, s), -8.8, 3.4, { b: 1.15, h: 0.9, f: 0.28, mat: MAT.dark });
    m.piece('panel', { s, w: 'foot' }); prism(m, half(D.foot, s), -8.8, 3.0, { b: 1.15, h: 0.9, f: 0.28, mat: MAT.dark });
    m.piece('leg', { s }); prism(m, half(D.leg, s), -13, 9, { b: 2.3, h: 1.7, f: 0.45, mat: MAT.cream });
    for (const q of [D.slot, D.brow]) prism(m, half(q, s), -13, -7, { b: 0.3, f: 0.1, bb: 0.3, mat: MAT.tray });
  }
  // 4. the core: a stone with a wide facet, cut to sit under the point of the V
  {
    const p = [...D.core.map(([x, y]) => [X(x), Y(y), '']), [X(-72), Y(709), ''], [X(-72), Y(618), '']];
    m.piece('core', { at: [0, Y(690), 1], hw: X(72) });
    prism(m, p, -7, 7.6, { b: X(20), h: 4.6, f: 0.7, bb: 3.2, r: 0.3, mat: MAT.gem, way: () => WAY.core });
  }
  // 6. the line again, and the network below
  m.piece('stem', { r: X(D.stem2.r), low: true }); tube(m, [0, Y(D.stem2.from), 2], [0, Y(D.stem2.to), 2], X(D.stem2.r), seg(22), MAT.violet, down(D.stem2.from), down(D.stem2.to));
  const H = [0, Y(D.hub.y), 2];
  m.piece('hub', { at: H, r: X(D.hub.r) }); sphere(m, H, X(D.hub.r), seg(44), MAT.glass, WAY.hub);
  for (const s of [-1, 1]) {
    const Nd = [X(D.node.x) * s, Y(D.node.y), 7];
    m.piece('rod', { s, r: X(D.stem2.r) }); tube(m, H, Nd, X(7), seg(20), MAT.violet, WAY.hub, WAY.node);
    m.piece('node', { s, at: Nd, r: X(D.node.r) }); sphere(m, Nd, X(D.node.r), seg(44), MAT.glass, WAY.node);
  }
  // 7. the ring: five arcs, each of them already cut into the pieces it will break into
  ring(m, rnd, lite);
  // the line drawn out long, for when the parts hang apart; it starts folded away
  m.piece('thread'); tube(m, [0, -60, 0], [0, 1320, 0], 0.9, 8, MAT.thread, 1320, -60);

  /* ---------- the middle and size of every piece ---------- */
  const nv = m.v.length / STRIDE, lo = m.pieces.map(() => [1e9, 1e9, 1e9]), hi = m.pieces.map(() => [-1e9, -1e9, -1e9]);
  for (let i = 0; i < nv; i++) { const p = m.v[i * STRIDE + 6]; for (let q = 0; q < 3; q++) { const x = m.v[i * STRIDE + q]; if (x < lo[p][q]) lo[p][q] = x; if (x > hi[p][q]) hi[p][q] = x; } }
  m.pieces.forEach((p, i) => { p.ext = [0, 1, 2].map((q) => hi[i][q] - lo[i][q]); p.c = p.at || [0, 1, 2].map((q) => (hi[i][q] + lo[i][q]) / 2); });
  return { pieces: m.pieces, v: new Float32Array(m.v), i: new Uint32Array(m.i), nv, ni: m.i.length, stride: STRIDE, floor: 0 };
}

function ring(m, rnd, lite) {
  const R = D.ring, ro = X(R.ro), ri = X(R.ri), cy = Y(R.y), rm = (ro + ri) / 2;
  // where an arc ends, as an angle from straight down, for a given radius
  const solve = (f) => (r) => { let a = 0, b = Math.PI; for (let i = 0; i < 40; i++) { const c = (a + b) / 2; if (f(Math.sin(c) * r / K, R.y + Math.cos(c) * r / K) > 0) a = c; else b = c; } return (a + b) / 2; };
  const ends = {
    foot: solve((x, y) => y - (1136 + (x - 238.5) * 0.66)),                        // parallel to the foot of the leg
    low: (r) => Math.asin(412 * K / r), high: (r) => Math.PI - Math.asin(412 * K / r),    // beside the gate
    shoulder: solve((x, y) => y - (215 + (264.5 - x) * 0.68)),                     // parallel to the bar of the V
    top: (r) => Math.PI - Math.asin(128 * K / r),                                 // beside the signal
  };
  const arcs = [
    { s: 0, a: (r) => -ends.foot(r), b: ends.foot, n: 8 },
    { s: -1, a: ends.low, b: ends.high, n: 9 }, { s: 1, a: ends.low, b: ends.high, n: 9 },
    { s: -1, a: ends.shoulder, b: ends.top, n: 3 }, { s: 1, a: ends.shoulder, b: ends.top, n: 3 },
  ];
  const steps = 6;
  for (const A of arcs) {
    const flip = A.s < 0 ? -1 : 1, a0 = A.a(rm), a1 = A.b(rm);
    // cuts at uneven distances, each with its own crooked line and its own lean
    const w = Array.from({ length: A.n }, () => 0.62 + rnd() * 0.76), tot = w.reduce((p, q) => p + q, 0), cuts = [];
    let run = 0;
    for (let i = 0; i < A.n - 1; i++) {
      run += w[i];
      const j = [0], lean = (rnd() - 0.5) * 0.7;
      for (let q = 1; q <= steps; q++) j.push(j[q - 1] * 0.55 + (rnd() - 0.5) * 3.4);
      cuts.push({ at: a0 + (a1 - a0) * run / tot, j, lean, k: rnd() * 6 });
    }
    for (let i = 0; i < A.n; i++) {
      const c0 = i ? cuts[i - 1] : null, c1 = i < A.n - 1 ? cuts[i] : null;
      const angAt = (c, clean, q) => { const r = ro + (ri - ro) * q / steps; return c ? c.at + (c.j[q] + c.lean * (r - rm) * 0.5) / rm : clean(r); };
      const pt = (ang, r, f) => [Math.sin(ang) * r * flip, cy - Math.cos(ang) * r, f];
      const P = [];
      // the outer curve, one end, the inner curve, the other end
      const o0 = angAt(c0, A.a, 0), o1 = angAt(c1, A.b, 0), nOut = Math.max(3, Math.round((o1 - o0) * ro / (lite ? 5 : 3)));
      for (let q = 0; q <= nOut; q++) P.push(pt(o0 + (o1 - o0) * q / nOut, ro, q > 0 && q < nOut ? 's' : (q === nOut && c1 ? 'c' : '')));
      if (c1) for (let q = 1; q < steps; q++) P.push(pt(angAt(c1, A.b, q), ro + (ri - ro) * q / steps, 'c'));
      const i1 = angAt(c1, A.b, steps), i0 = angAt(c0, A.a, steps);
      for (let q = 0; q <= nOut; q++) P.push(pt(i1 + (i0 - i1) * q / nOut, ri, q > 0 && q < nOut ? 's' : (q === nOut && c0 ? 'c' : '')));
      if (c0) for (let q = steps - 1; q > 0; q--) P.push(pt(angAt(c0, A.a, q), ro + (ri - ro) * q / steps, 'c'));
      m.piece('shard', { arc: A.s, mid: ((c0 ? c0.at : a0) + (c1 ? c1.at : a1)) / 2 * flip });
      // the break leans through the thickness of the ring; both neighbours share the same surface, so they fit
      const lean = (p, z) => {
        const dx = p[0], dy = cy - p[1], ang = Math.atan2(dx * flip, dy);
        const pull = (c) => (c ? Math.exp(-Math.pow((ang - c.at) * rm / 4.5, 2)) * (z * c.lean * 0.5 + Math.sin(z * 0.9 + c.k) * 0.55) : 0);
        const mv = (pull(c0) + pull(c1)) / rm, cs = Math.cos(mv * flip), sn = Math.sin(mv * flip);
        return [dx * cs + dy * sn, cy - (dy * cs - dx * sn)];
      };
      const way = (p) => WAY.node + (Math.abs(Math.atan2(p[0], cy - p[1])) - WAY.ringFrom) * rm;
      prism(m, P, -5, 5, { b: 1.35, f: 0.4, bb: 0.9, r: 0.35, seg: 2, mid: 6, mat: MAT.cream, warp: lean, way });
    }
  }
}

// a single slab with the same edges as the M; the plaques are made this way
function slab(pts, z0, z1, o) { const m = new Mesh(); m.piece('slab'); prism(m, pts.map(([x, y]) => [x, y, '']), z0, z1, { mat: 0, ...o }); return { v: m.v, i: m.i, stride: STRIDE }; }

window.LOGO = { build, slab, D, K, X, Y, WAY, MAT, STRIDE };
})();
