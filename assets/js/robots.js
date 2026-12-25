// Procedural robots. Every scene is { group, update(t), dir, target, size:[w,h], notes };
// a note is { on: node it points at, at: [x, y] of its label around the robot (-1..1), text, show?: 0..1 };
// arms and legs are posed with closed-form inverse kinematics, no animation clips.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../three/RoundedBoxGeometry.js';
import { mergeGeometries } from '../three/BufferGeometryUtils.js';

const { PI, sin, cos, atan2, asin, acos, hypot, min, max, floor } = Math;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };

/* ── Materials and parts ───────────────────────────── */
const mat = (color, roughness = 0.42, metalness = 0, clearcoat = 0) =>
  new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat, clearcoatRoughness: 0.25 });
const M = {
  black: mat('#1b1c1f', 0.5), dark: mat('#33363b', 0.45, 0.2), rubber: mat('#161719', 0.85),
  steel: mat('#c9cdd2', 0.25, 0.9), alu: mat('#dfe2e5', 0.35, 0.35), white: mat('#f4f4f2', 0.32, 0, 0.6),
};
const add = (parent, geo, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  parent.add(m); return m;
};
const box = (p, m, w, h, d, x, y, z, r = 0.04) => add(p, new RoundedBoxGeometry(w, h, d, 4, min(r, w / 2.01, h / 2.01, d / 2.01)), m, x, y, z);
const cyl = (p, m, r, h, x, y, z, axis = 'y', r2 = r) => {
  const c = add(p, new THREE.CylinderGeometry(r2, r, h, r < 0.05 ? 12 : r < 0.12 ? 24 : 48), m, x, y, z);
  if (axis === 'z') c.rotation.x = PI / 2;
  if (axis === 'x') c.rotation.z = PI / 2;
  return c;
};
const node = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };

// A cast link: the convex hull of two circles, bevelled, running from the origin up to (0, len)
const hull = (p, m, r1, r2, len, depth, z = 0) => {
  const b = asin((r1 - r2) / len), s = new THREE.Shape();
  s.moveTo(r1 * cos(b), r1 * sin(b));
  s.lineTo(r2 * cos(b), len + r2 * sin(b));
  s.absarc(0, len, r2, b, PI - b, false);
  s.lineTo(-r1 * cos(b), r1 * sin(b));
  s.absarc(0, 0, r1, PI - b, PI * 2 + b, false);
  const bevel = min(0.05, depth * 0.3);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 32 });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return add(p, g, m, 0, 0, z);
};
// Joint housing: a cylinder on the joint axis with a coloured cap on each side
const joint = (p, m, cap, r, w, z = 0) => {
  cyl(p, m, r, w, 0, 0, z, 'z');
  for (const s of [-1, 1]) {
    cyl(p, cap, r * 0.72, 0.03, 0, 0, z + s * (w / 2 + 0.008), 'z');
    for (let i = 0; i < 8; i++) cyl(p, M.steel, r * 0.045, 0.02, r * 0.86 * cos(i * PI / 4), r * 0.86 * sin(i * PI / 4), z + s * (w / 2 + 0.004), 'z');
  }
};

/* ── Six-axis arm ──────────────────────────────────── */
function arm(parent, o) {
  const { h, l1, l2, r, tool, style = 'cast', body, link = body, cap, joints = M.dark } = o;
  const off = r * 0.55, root = node(parent, ...(o.at || [0, 0, 0]));
  // base
  cyl(root, joints, r * 1.75, 0.08, 0, 0.04, 0);
  cyl(root, body, r * 1.35, h * 0.55, 0, h * 0.3, 0, 'y', r * 1.12);
  const yaw = node(root);
  cyl(yaw, joints, r * 1.14, 0.05, 0, h * 0.6, 0);
  cyl(yaw, body, r * 1.12, h * 0.42, 0, h * 0.8, 0, 'y', r);
  const q1 = node(yaw, 0, h, 0);
  joint(q1, joints, cap, r * 1.05, r * 2.6);
  const q2 = node(q1, 0, l1, 0), q3 = node(q2, 0, l2, 0);
  if (style === 'tube') {
    cyl(q1, link, r * 0.68, l1, 0, l1 / 2, -off); cyl(q2, link, r * 0.55, l2, 0, l2 / 2, off);
    joint(q1, body, cap, r, r * 1.5, -off); joint(q2, body, cap, r * 0.86, r * 2.4);
  } else {
    hull(q1, link, r * 1.12, r * 0.86, l1, r * 1.05, -off); hull(q2, link, r * 0.84, r * 0.56, l2, r * 0.95, off);
    joint(q2, joints, cap, r * 0.8, r * 2.5);
    if (o.motor) { cyl(q2, joints, r * 0.4, r * 1.5, -r * 0.9, r * 0.1, off, 'x'); cyl(q1, joints, r * 0.16, l1 * 0.72, r * 0.2, l1 * 0.5, off * 0.75); }
  }
  joint(q3, joints, cap, r * 0.55, r * 1.9, off * 0.6);
  // wrist, flange, gripper
  const t0 = tool * 0.36;
  cyl(q3, body, r * 0.46, t0, 0, t0 / 2, 0);
  cyl(q3, joints, r * 0.5, 0.045, 0, t0, 0);
  box(q3, joints, r * 0.8, tool * 0.22, r * 1.5, 0, t0 + tool * 0.12, 0, 0.03);
  const fingers = [-1, 1].map((s) => {
    const f = node(q3, 0, t0 + tool * 0.2, 0);
    box(f, M.black, r * 0.42, tool * 0.42, r * 0.2, 0, tool * 0.2, 0, 0.015);
    f.userData.s = s; return f;
  });
  const reach = l1 + l2 - 0.02;
  return {
    root, joints: [node(root, 0, h * 0.2, 0), q1, q2, node(q2, 0, l2 * 0.72, off), q3, node(q3, 0, t0, 0)],
    turn: (p) => atan2(-p.z, p.x),
    // target in the arm's base frame; tool points straight down
    solve(p, open = 0.1, tilt = 0) {
      yaw.rotation.y = atan2(-p.z, p.x);
      const x = hypot(p.x, p.z) - tool * sin(tilt), y = p.y + tool * cos(tilt) - h;
      const d = clamp(hypot(x, y), 0.2, reach);
      const a = atan2(y, x), s = a + acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
      const e = atan2(d * sin(a) - l1 * sin(s), d * cos(a) - l1 * cos(s));
      q1.rotation.z = s - PI / 2; q2.rotation.z = e - s; q3.rotation.z = -PI / 2 - e + tilt;
      fingers.forEach((f) => { f.position.z = f.userData.s * (open + r * 0.1); });
      return yaw.rotation.y;
    },
  };
}

// Point between two points, swept around the base so the arm never cuts through itself
const sweep = (a, b, k, y) => {
  const r = lerp(hypot(a.x, a.z), hypot(b.x, b.z), k), th = lerp(atan2(a.z, a.x), atan2(b.z, b.x), k);
  return V(r * cos(th), y ?? lerp(a.y, b.y, k), r * sin(th));
};
// One pick and place, u in 0..1. Lift, travel and descent overlap, so the tool rounds its corners.
function pick(u, A, B, next, lift = 0.7) {
  const s = (a, b) => ease((u - a) / (b - a)), top = max(A.y, B.y) + lift;
  let y;
  if (u < 0.22) y = lerp(top, A.y, s(0, 0.15));
  else if (u < 0.5) y = lerp(A.y, top, s(0.22, 0.38));
  else if (u < 0.76) y = lerp(top, B.y, s(0.55, 0.69));
  else y = lerp(B.y, top, s(0.76, 0.89));
  const p = u < 0.8 ? sweep(A, B, s(0.3, 0.6), y) : sweep(B, next, s(0.82, 1), y);
  return { p, grip: u < 0.5 ? s(0.15, 0.21) : 1 - s(0.69, 0.75), state: u < 0.205 ? 'before' : u < 0.71 ? 'held' : 'after' };
}

/* ── Conveyors ─────────────────────────────────────── */
const live = (m) => { m.userData.live = true; return m; }; // moves on its own: keep out of the merge below
// Runs from its origin along +z. Parts enter or leave through a tunnel, so nothing pops in or out of view.
function conveyor(parent, { at, turn = 0, y, len, w = 0.8, color = M.alu, tunnel, cover = 0.6 }) {
  const g = node(parent, ...at); g.rotation.y = turn;
  box(g, color, w + 0.14, 0.16, len, 0, y - 0.1, len / 2, 0.04);
  for (const e of [0, len]) cyl(g, M.steel, 0.075, w, 0, y - 0.075, e, 'x');
  for (const e of [0.35, len - 0.35]) for (const s of [-1, 1]) box(g, M.dark, 0.07, y - 0.12, 0.07, s * w * 0.44, (y - 0.12) / 2, e, 0.015);
  const map = texture(64, (c) => { c.fillStyle = '#17181b'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#2c2e33'; c.fillRect(0, 0, 64, 5); });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(1, len / 0.2);
  const belt = add(g, new THREE.PlaneGeometry(w, len), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }), 0, y + 0.002, len / 2);
  belt.rotation.x = -PI / 2; belt.castShadow = false;
  const z = tunnel === 'start' ? cover / 2 - 0.1 : len - cover / 2 + 0.1, h = 0.52;
  for (const s of [-1, 1]) box(g, M.dark, 0.05, h, cover, s * (w / 2 + 0.07), y + h / 2 - 0.1, z, 0.015);
  box(g, M.dark, w + 0.19, 0.05, cover, 0, y + h - 0.1, z, 0.015);
  box(g, M.dark, w + 0.14, h, 0.05, 0, y + h / 2 - 0.1, z + (tunnel === 'start' ? -1 : 1) * (cover / 2 - 0.03), 0.015);
  return (s) => { map.offset.y = (s / 0.2) % 1; };
}
// Parts ride in, get picked at A and placed at places(k), then ride out (or settle into a crate)
function cell(a, parts, { period, A, places, lift, gap = 0.8, open = 0.2, closed = 0.12, dress = () => {}, infeed, outfeed }) {
  const n = parts.length, turn0 = atan2(-A.z, A.x); parts.forEach(live);
  return (t) => {
    const k = floor(t / period), u = t / period - k, B = places(k);
    const c = pick(u, A, B, A, lift), yaw = a.solve(c.p, lerp(open, closed, c.grip));
    const go = ease((u - 0.32) / 0.42), out = ease((u - 0.05) / 0.4);
    infeed((k + go) * gap); if (outfeed) outfeed((k + out) * gap);
    parts.forEach((m, i) => {
      const j = (((i - k) % n) + n) % n, ago = n - j; // j = 1..3 on the way in, ago = 1..2 already placed
      dress(m, j <= 3 ? k + j : k - ago);
      if (j === 0) { m.position.copy(c.state === 'before' ? A : c.state === 'held' ? c.p : B); m.rotation.y = c.state === 'before' ? 0 : c.state === 'held' ? yaw - turn0 : a.turn(B) - turn0; }
      else if (j <= 3) { m.position.set(A.x, A.y, A.z - (j - go) * gap); m.rotation.y = 0; }
      else {
        const P = places(k - ago); m.position.copy(P); m.rotation.y = a.turn(P) - turn0;
        if (outfeed) m.position.x -= (ago - 1 + out) * gap; else m.position.y -= 0.3 * ease(u / 0.3);
      }
    });
  };
}

/* ── Quadruped ─────────────────────────────────────── */
function quadruped(g, { body, trim, L = 1.5, W = 0.5, leg = 0.62, stand = 0.98, wheel = 0, H = 0.34 }) {
  const b = node(g, 0, stand, 0);
  box(b, body, L, H, W, 0, 0, 0, 0.13);
  box(b, trim, L * 0.6, 0.08, W * 0.78, -0.05, H / 2 + 0.01, 0, 0.035);
  box(b, trim, 0.26, H * 0.8, W * 0.72, L / 2 + 0.06, 0.02, 0, 0.1);
  for (const s of [-1, 1]) cyl(b, M.steel, 0.045, 0.02, L / 2 + 0.19, 0.05, s * 0.09, 'x');
  const legs = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([fx, sz]) => {
    const hip = V(fx * (L / 2 - 0.16), -0.03, sz * (W / 2 + 0.05));
    const roll = node(b, hip.x, hip.y, hip.z);
    cyl(roll, trim, 0.15, 0.18, 0, 0, sz * 0.08, 'z');
    const th = node(roll, 0, 0, sz * 0.16), ca = node(th, 0, leg, 0);
    hull(th, body, 0.13, 0.085, leg, 0.12);
    cyl(th, M.dark, 0.1, 0.15, 0, 0, 0, 'z');
    cyl(ca, M.dark, 0.08, 0.14, 0, 0, 0, 'z');
    hull(ca, trim, 0.07, 0.04, leg, 0.08);
    let foot;
    if (wheel) {
      foot = node(ca, 0, leg, sz * 0.08);
      cyl(foot, M.rubber, wheel, 0.12, 0, 0, 0, 'z'); cyl(foot, body, wheel * 0.62, 0.13, 0, 0, 0, 'z');
      for (let i = 0; i < 5; i++) cyl(foot, trim, wheel * 0.11, 0.14, wheel * 0.4 * cos(i * PI * 0.4), wheel * 0.4 * sin(i * PI * 0.4), 0, 'z');
    } else add(ca, new THREE.SphereGeometry(0.075, 24, 16), M.rubber, 0, leg, 0);
    return { hip, roll, th, ca, foot, sz, base: V(hip.x - 0.02, wheel || 0.075, hip.z + sz * 0.16) };
  });
  const inv = new THREE.Matrix4(), v = V(0, 0, 0);
  return {
    body: b, legs,
    // feet stay where they are told; the body moves above them
    pose({ x = 0, y = 0, z = 0, roll = 0, pitch = 0, yaw = 0 }, foot = () => null) {
      b.position.set(x, stand + y, z); b.rotation.set(roll, yaw, pitch); b.updateMatrix();
      inv.copy(b.matrix).invert();
      legs.forEach((l, i) => {
        v.copy(foot(i) || l.base);
        v.applyMatrix4(inv).sub(l.hip);
        const side = l.sz * 0.16, down = Math.sqrt(max(0.01, v.y * v.y + v.z * v.z - side * side));
        l.roll.rotation.x = atan2(v.z, -v.y) - atan2(side, down);
        const r = clamp(hypot(v.x, down), 0.2, leg * 2 - 0.01), a = atan2(-down, v.x);
        const k = acos(clamp(r / (2 * leg), -1, 1));
        l.th.rotation.z = a - k - PI / 2; l.ca.rotation.z = 2 * k;
      });
    },
  };
}

/* ── Textures drawn in code ────────────────────────── */
const texture = (size, draw) => {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};
const bits = (seed) => { let s = seed; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 > 0.48; };
const tag = (seed) => texture(320, (c) => {
  const b = bits(seed); c.fillStyle = '#fff'; c.fillRect(0, 0, 320, 320); c.fillStyle = '#111'; c.fillRect(32, 32, 256, 256);
  c.fillStyle = '#fff'; for (let i = 0; i < 36; i++) if (b()) c.fillRect(64 + (i % 6) * 32, 64 + floor(i / 6) * 32, 33, 33);
});
const code = () => texture(336, (c) => {
  const b = bits(77); c.fillStyle = '#fff'; c.fillRect(0, 0, 336, 336); c.fillStyle = '#111';
  for (let i = 0; i < 19 * 19; i++) if (b()) c.fillRect(16 + (i % 19) * 16, 16 + floor(i / 19) * 16, 16, 16);
  for (const [x, y] of [[16, 16], [224, 16], [16, 224]]) { c.fillStyle = '#fff'; c.fillRect(x - 8, y - 8, 112, 112); c.fillStyle = '#111'; c.fillRect(x, y, 96, 96); c.fillStyle = '#fff'; c.fillRect(x + 16, y + 16, 64, 64); c.fillStyle = '#111'; c.fillRect(x + 32, y + 32, 32, 32); }
});
// A trot whose stance feet never slide: each foothold is where the hip will be at mid-stance.
// Where the body is not travelling, footholds coincide and the feet simply stay down.
const trot = (dog, x, T = 0.62) => (t) => (i) => {
  const l = dog.legs[i], ph = t / T + (i === 1 || i === 2 ? 0.5 : 0), n = floor(ph), u = ph - n;
  const hold = (k) => x((k + 0.25 - (i === 1 || i === 2 ? 0.5 : 0)) * T);
  const a = hold(n), b = hold(n + 1), s = ease((u - 0.5) / 0.5);
  return V(l.base.x + lerp(a, b, s), l.base.y + sin(PI * s) * 0.13 * clamp(Math.abs(b - a) / 0.12), l.base.z);
};
const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

/* ── Scenes ────────────────────────────────────────── */
// Six-axis manipulator moving parts between two conveyors
export function manipulator() {
  const g = new THREE.Group(), orange = mat('#f2560f', 0.36, 0, 0.7);
  const a = arm(g, { at: [-0.75, 0, 0], h: 0.95, l1: 1.55, l2: 1.45, r: 0.3, tool: 0.72, body: orange, cap: M.black, joints: M.black, motor: true });
  box(g, M.dark, 1.3, 0.06, 1.3, -0.75, 0.03, 0, 0.03);
  const infeed = conveyor(g, { at: [1.05, 0, -2.65], y: 0.72, len: 3.15, tunnel: 'start' });
  const outfeed = conveyor(g, { at: [0.2, 0, 1.5], turn: -PI / 2, y: 0.42, len: 2.25, w: 0.6, tunnel: 'end' });
  const mats = ['#e9e9e6', '#2b2d31', '#b9bdc2'].map((c) => mat(c, 0.6));
  const parts = [0, 1, 2, 3, 4, 5].map(() => box(a.root, mats[0], 0.34, 0.3, 0.3, 0, 0, 0, 0.03));
  return { group: g, dir: V(0.5, 0.36, 1), target: V(-0.3, 1.25, -0.2), size: [4.9, 4.1],
    update: cell(a, parts, { period: 6.4, A: V(1.8, 0.87, 0), places: () => V(0.55, 0.57, 1.5), lift: 0.7, open: 0.24, closed: 0.13, infeed, outfeed, dress: (m, id) => { m.material = mats[((id % 3) + 3) % 3]; } }) };
}

// Orchestra: two low-cost arms sharing one desk
export function orchestra() {
  const g = new THREE.Group(), desk = mat('#d9d6cf', 0.6);
  box(g, desk, 4.5, 0.1, 2.7, 0, 0.62, 0, 0.04);
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(g, M.dark, 0.09, 0.58, 0.09, x * 2.1, 0.29, z * 1.2, 0.02);
  const colors = ['#2456c9', '#d8412b', '#1c8a4c'].map((c) => mat(c, 0.45, 0, 0.4)), cubes = [];
  const arms = [-1, 1].map((s) => {
    const a = arm(g, { at: [s * 1.62, 0.67, -0.35], h: 0.52, l1: 0.98, l2: 0.92, r: 0.17, tool: 0.5, body: M.white, cap: M.black, joints: M.black });
    if (s > 0) a.root.rotation.y = PI;
    const from = [0, 1, 2].map((i) => V(0.62 + i * 0.34, 0.1, s * (0.95 - i * 0.14)));
    const to = [0, 1, 2].map((i) => V(1.0 + i * 0.27, 0.13, -s * 0.5));
    cubes.push([0, 1, 2].map((i) => live(box(a.root, colors[(i + (s > 0 ? 1 : 0)) % 3], 0.2, 0.2, 0.2, 0, 0, 0, 0.025))));
    return { a, from, to };
  });
  box(g, M.dark, 1.75, 0.03, 0.62, 0, 0.685, -0.86, 0.015);
  const update = (t) => arms.forEach(({ a, from, to }, w) => {
    const T = 4.8, tt = t / T + (w ? 0.45 : 0), c = floor(tt), u = tt - c, i = ((c % 3) + 3) % 3, back = ((floor(c / 3) % 2) + 2) % 2;
    const [F, D] = back ? [to, from] : [from, to], next = i === 2 ? D[0] : F[i + 1];
    const r = pick(u, F[i], D[i], next, 0.5), yaw = a.solve(r.p, lerp(0.17, 0.085, r.grip));
    cubes[w].forEach((m, j) => {
      const done = j < i || (j === i && r.state === 'after'), held = j === i && r.state === 'held';
      m.position.copy(held ? r.p : done ? D[j] : F[j]);
      // a cube keeps the angle it was put down at
      const down = (P, Q) => a.turn(Q) - a.turn(P), sum = back ? down(from[j], to[j]) : 0;
      m.rotation.y = held ? sum + yaw - a.turn(F[j]) : done ? sum + down(F[j], D[j]) : sum;
    });
  });
  const notes = [
    { on: node(g, 0, 0.72, -0.86), at: [-0.35, -0.98], text: 'Shared zone with locks' },
    { on: arms[1].a.joints[2], at: [0.62, -0.98], text: 'New arm in < 1 s' },
    { on: cubes[0][1], at: [-0.15, 0.98], text: 'Work split by reach and time' },
  ];
  return { group: g, update, notes, dir: V(0.12, 0.5, 1), target: V(0, 1.15, 0), size: [4.9, 3.5] };
}

// ULTRON: a B2-class quadruped walks up to a ladder, scans it and backs away
export function patrol() {
  const g = new THREE.Group();
  const dog = quadruped(g, { body: mat('#9aa0a8', 0.32, 0.4, 0.4), trim: mat('#33363c', 0.45, 0.2), L: 1.7, W: 0.52, leg: 0.68, stand: 1.08 });
  const lad = node(g, 1.45, 0, -0.1); lad.rotation.y = -0.95;
  const rail = mat('#e0b016', 0.4, 0, 0.4);
  for (const s of [-1, 1]) {
    const side = node(lad, 0, 2.75, 0); side.rotation.x = s * 0.2;
    for (const x of [-1, 1]) { box(side, s > 0 ? rail : M.alu, 0.07, 2.8, 0.1, x * 0.36, -1.4, 0, 0.02); box(side, M.rubber, 0.1, 0.1, 0.14, x * 0.36, -2.78, 0, 0.02); }
    if (s > 0) for (let i = 0; i < 8; i++) box(side, M.alu, 0.7, 0.045, 0.13, 0, -0.3 - i * 0.33, 0, 0.015);
  }
  box(lad, M.dark, 0.84, 0.08, 0.26, 0, 2.77, 0, 0.03);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const beam = live(new THREE.Mesh(geo, flat('#ff6a29', 0.3))); g.add(beam); beam.frustumCulled = false;
  const line = live(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.03, 0.03), flat('#ff6a29', 1))); lad.add(line);
  const p = V(0, 0, 0), arr = geo.attributes.position, P = 14;
  const x = (t) => { const c = ((t % P) + P) % P; return -2 + 1.15 * (c < 7 ? ease(c / 3.4) : 1 - ease((c - 9.4) / 3.4)); };
  const step = trot(dog, x);
  const update = (t) => {
    const c = ((t % P) + P) % P, on = ease((c - 3.3) / 0.9) * (1 - ease((c - 8.5) / 0.9)), k = 0.5 - 0.5 * cos(clamp((c - 3.9) / 4.8) * PI * 2);
    const y = lerp(0.3, 2.45, k), pace = clamp(Math.abs(x(t + 0.05) - x(t - 0.05)) / 0.05);
    dog.pose({ x: x(t), pitch: on * lerp(-0.12, 0.2, k), y: 0.012 * sin(t * 1.7) - 0.02 * on - 0.03 * pace, roll: 0.02 * pace * sin(t / 0.62 * PI * 2) }, step(t));
    beam.visible = line.visible = on > 0.01; beam.material.opacity = 0.3 * on; line.material.opacity = on;
    if (!line.visible) return;
    line.position.set(0, y, (2.75 - y) * 0.2 + 0.09); g.updateMatrixWorld();
    const local = (o, a, b, d) => g.worldToLocal(o.localToWorld(p.set(a, b, d)));
    local(dog.body, 1.04, 0.05, 0); arr.setXYZ(0, p.x, p.y, p.z);
    local(line, -0.4, 0, 0); arr.setXYZ(1, p.x, p.y, p.z);
    local(line, 0.4, 0, 0); arr.setXYZ(2, p.x, p.y, p.z); arr.needsUpdate = true;
  };
  const notes = [
    { on: node(dog.body, 1.04, 0.05, 0), at: [-0.5, -0.72], text: 'B2 camera' },
    { on: line, at: [0.05, -1], text: 'Detector + VLM', show: () => line.material.opacity },
    { on: node(lad, 0.36, 1.1, 0.35), at: [0.55, 1], text: '23-item ladder form' },
  ];
  return { group: g, update, notes, dir: V(0.3, 0.3, 1), target: V(-0.3, 1.2, 0), size: [5.2, 3.5] };
}

// Sepazu: a wheeled quadruped rolls up, greets, and rolls back (half-sine gestures that net to zero)
export function guest() {
  const g = new THREE.Group(), sand = mat('#d8cbb2', 0.42, 0, 0.5), R = 0.24;
  const dog = quadruped(g, { body: sand, trim: M.dark, L: 1.6, W: 0.54, leg: 0.6, stand: 1.12, wheel: R, H: 0.4 });
  const sign = node(dog.body, -0.42, 0.28, 0); sign.rotation.z = -0.5;
  box(sign, M.white, 0.05, 0.62, 0.52, 0, 0.26, 0, 0.02);
  const qr = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshStandardMaterial({ map: code(), roughness: 0.6 }));
  qr.position.set(0.028, 0.28, 0); qr.rotation.y = PI / 2; sign.add(qr);
  let gesture = 'bow', making = 0;
  const P = 13, v = V(0, 0, 0), hump = (c, a, b) => sin(clamp((c - a) / (b - a)) * PI);
  const update = (t) => {
    const c = ((t % P) + P) % P, x = -0.55 + 1.1 * (ease(c / 2.6) - ease((c - 9.6) / 2.6));
    const wave = (a, b, n) => sin(clamp((c - a) / (b - a)) * PI * n) * hump(c, a, b);
    const accel = (ease((c + 0.1) / 2.6) - 2 * ease(c / 2.6) + ease((c - 0.1) / 2.6)) - (ease((c - 9.5) / 2.6) - 2 * ease((c - 9.6) / 2.6) + ease((c - 9.7) / 2.6));
    dog.pose({
      x, y: 0.01 * sin(t * 1.6) - 0.12 * hump(c, 2.8, 4.8) ** 2,
      pitch: -0.3 * hump(c, 2.8, 4.8) ** 2 - 0.13 * wave(5, 6.5, 4) + accel * 6, // bow, nod, lean into the drive
      yaw: 0.2 * wave(6.7, 8.1, 4), roll: 0.22 * hump(c, 8.2, 9.6) ** 2,           // shake, tilt
    }, (i) => v.copy(dog.legs[i].base).setX(dog.legs[i].base.x + x));
    const g4 = [[2.8, 4.8, 'bow'], [5, 6.5, 'nod'], [6.7, 8.1, 'shake'], [8.2, 9.6, 'tilt']].find(([a, b]) => c > a && c < b);
    if (g4) gesture = g4[2]; making = g4 ? min(ease((c - g4[0]) / 0.25), ease((g4[1] - c) / 0.25)) : 0;
    dog.legs.forEach((l) => { l.foot.rotation.z = -x / R - l.th.rotation.z - l.ca.rotation.z - dog.body.rotation.z; });
  };
  const notes = [
    { on: node(sign, 0.03, 0.56, 0), at: [-0.45, -1.05], text: 'Guests scan this to talk to it' },
    { on: node(dog.body, 0.98, 0.1, 0), at: [0.72, -0.8], text: () => `Gesture: ${gesture}`, show: () => making },
    { on: node(dog.body, -0.1, -0.12, 0.28), at: [-0.1, 1.08], text: 'Always returns to its start pose' },
  ];
  return { group: g, update, notes, dir: V(0.75, 0.42, 1), target: V(0, 0.92, 0), size: [4, 2.9] };
}

// Instrument handover: two FR3-style arms, a draped table, a steel tray
export function handover() {
  const g = new THREE.Group(), drape = mat('#23626b', 0.85);
  box(g, drape, 2.7, 0.72, 1.7, 0, 0.36, 0.25, 0.05);
  const y0 = 0.72;
  box(g, M.steel, 0.86, 0.04, 0.66, 0, y0 + 0.02, 0.3, 0.02);
  for (const [w, d, x, z] of [[0.9, 0.04, 0, -0.04], [0.9, 0.04, 0, 0.64], [0.04, 0.7, -0.44, 0.3], [0.04, 0.7, 0.44, 0.3]]) box(g, M.steel, w, 0.09, d, x, y0 + 0.045, z, 0.015);
  const sides = [-1, 1].map((s) => {
    const a = arm(g, { at: [s * 1.95, 0, -0.1], h: 1.0, l1: 1.12, l2: 1.08, r: 0.2, tool: 0.6, body: M.white, cap: M.alu, joints: M.black });
    if (s > 0) a.root.rotation.y = PI;
    const at = (x, z) => V((x - s * 1.95) * -s, y0 + 0.09, (z + 0.1) * -s);
    const tools = [0, 1].map((i) => {
      const n = node(a.root); cyl(n, M.steel, 0.02, 0.44, 0, 0, 0, 'x');
      if (i) { cyl(n, M.black, 0.05, 0.16, -0.2, 0, 0, 'x'); cyl(n, M.steel, 0.034, 0.05, -0.09, 0, 0, 'x'); }
      else for (const z of [-1, 1]) { const r = add(n, new THREE.TorusGeometry(0.055, 0.014, 12, 32), M.steel, -0.24, 0, z * 0.056); r.rotation.x = PI / 2; }
      return n;
    });
    return { a, tools, from: [at(s * 0.82, -0.12), at(s * 0.95, 0.62)], to: [at(s * 0.2, 0.16), at(s * 0.2, 0.44)] };
  });
  const T = 5.6;
  const update = (t) => {
    const n = floor(t / T), u0 = t / T - n; // the arms take turns
    sides.forEach(({ a, tools, from, to }, w) => {
      const mine = ((n % 2) + 2) % 2 === w, c = floor((n - w) / 2), u = mine ? u0 : 0.99999, i = ((c % 2) + 2) % 2, back = ((floor(c / 2) % 2) + 2) % 2;
      const [F, D] = back ? [to, from] : [from, to];
      const r = pick(u, F[i], D[i], i ? D[0] : F[1], 0.5), yaw = a.solve(r.p, lerp(0.12, 0.05, r.grip));
      tools.forEach((m, j) => {
        const done = j < i || (j === i && r.state === 'after'), held = j === i && r.state === 'held';
        const down = (P, Q) => a.turn(Q) - a.turn(P), sum = back ? down(from[j], to[j]) : 0;
        m.position.copy(held ? r.p : done ? D[j] : F[j]);
        m.rotation.y = held ? sum + yaw - a.turn(F[j]) : done ? sum + down(F[j], D[j]) : sum;
      });
    });
  };
  const busy = node(g), at = V(0, 0, 0); let on = 0;
  const point = (t) => { // the note follows whichever arm has its turn
    const n = floor(t / T), u = t / T - n, w = ((n % 2) + 2) % 2;
    on = min(ease(u / 0.07), ease((1 - u) / 0.07)); g.updateMatrixWorld(true); busy.position.copy(g.worldToLocal(sides[w].a.joints[2].getWorldPosition(at)));
  };
  const notes = [
    { on: busy, at: [0, -1.02], text: 'Correct arm: 48 / 48', show: () => on },
    { on: node(g, 0, y0 + 0.06, 0.55), at: [0.5, 1.02], text: 'Placed on tray: 2 / 48' },
    { on: sides[0].tools[1], at: [-0.55, 1.02], text: '~25 px to the model' },
  ];
  return { group: g, update: (t) => { update(t); point(t); }, notes, dir: V(0.1, 0.42, 1), target: V(0, 1.15, 0), size: [5, 3.7] };
}

// UR5e-style arm sorting AprilTag cubes from one conveyor to another
export function sorting() {
  const g = new THREE.Group(), silver = mat('#c4c8cd', 0.3, 0.55, 0.3), blue = mat('#5b9fd0', 0.4, 0, 0.4);
  const a = arm(g, { at: [-0.95, 0.5, 0], h: 0.55, l1: 1.3, l2: 1.18, r: 0.18, tool: 0.62, body: silver, cap: blue, joints: M.dark, style: 'tube' });
  box(g, M.dark, 0.85, 0.5, 0.85, -0.95, 0.25, 0, 0.05);
  const infeed = conveyor(g, { at: [0.75, 0, -2.5], y: 0.72, len: 3, w: 0.7, tunnel: 'start' });
  const outfeed = conveyor(g, { at: [0.05, 0, 1.4], turn: -PI / 2, y: 0.42, len: 2.15, w: 0.6, tunnel: 'end' });
  const maps = [3, 11, 29].map((s) => new THREE.MeshStandardMaterial({ map: tag(s), roughness: 0.55 }));
  const parts = [0, 1, 2, 3, 4, 5].map(() => add(a.root, new THREE.BoxGeometry(0.27, 0.27, 0.27), maps[0]));
  // camera on a mast, looking at the pick point
  cyl(g, M.dark, 0.03, 2.5, 1.35, 1.25, -0.7); box(g, M.black, 0.3, 0.12, 0.14, 1.26, 2.44, -0.6, 0.04);
  const notes = [
    { on: node(g, 1.26, 2.44, -0.6), at: [0.05, -1.06], text: 'Camera reads the tag pose' },
    { on: a.joints[5], at: [0.95, -0.66], text: 'Robotiq 2F-85 gripper' },
    { on: node(g, 0.89, 0.8, 0.05), at: [0.95, 0.46], text: '~0.3 mm pose error' },
  ];
  return { group: g, notes, dir: V(-0.5, 0.42, 1), target: V(-0.4, 1.05, -0.2), size: [4.6, 3.7],
    update: cell(a, parts, { period: 5.8, A: V(1.7, 0.355, 0), places: () => V(0.65, 0.055, 1.4), lift: 0.62, gap: 0.75, open: 0.2, closed: 0.12, infeed, outfeed, dress: (m, id) => { m.material = maps[((id % 3) + 3) % 3]; } }) };
}

// Husky: four-wheel AGV driving a loop while its lidar maps the room
export function husky() {
  const g = new THREE.Group(), bot = node(g), yellow = mat('#eeb400', 0.38, 0, 0.6);
  box(bot, yellow, 1.7, 0.4, 0.86, 0, 0.6, 0, 0.08);
  box(bot, M.black, 1.4, 0.08, 0.92, 0, 0.83, 0, 0.03);
  box(bot, M.black, 1.76, 0.13, 0.66, 0, 0.49, 0, 0.05);
  for (const s of [-1, 1]) box(bot, M.black, 0.1, 0.14, 0.94, s * 0.94, 0.51, 0, 0.04);
  const R = 0.36, wheels = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const w = node(bot, x * 0.52, R, z * 0.6);
    cyl(w, M.rubber, R - 0.02, 0.26, 0, 0, 0, 'z'); cyl(w, yellow, 0.19, 0.28, 0, 0, 0, 'z'); cyl(w, M.black, 0.09, 0.3, 0, 0, 0, 'z');
    for (let i = 0; i < 6; i++) cyl(w, M.dark, 0.022, 0.3, 0.14 * cos(i * PI / 3), 0.14 * sin(i * PI / 3), 0, 'z');
    for (let i = 0; i < 18; i++) { const k = i / 18 * PI * 2, b = box(w, M.rubber, 0.05, 0.06, 0.26, -(R - 0.015) * sin(k), (R - 0.015) * cos(k), 0, 0.012); b.rotation.z = k; }
    wheels.push({ w, z });
  }
  for (const z of [-1, 1]) box(bot, M.alu, 0.07, 0.6, 0.07, 0.1, 1.16, z * 0.34, 0.015);
  box(bot, M.alu, 0.36, 0.06, 0.76, 0.1, 1.48, 0, 0.02);
  cyl(bot, M.dark, 0.16, 0.09, 0.1, 1.56, 0); cyl(bot, M.black, 0.145, 0.12, 0.1, 1.66, 0); cyl(bot, M.dark, 0.16, 0.05, 0.1, 1.75, 0);
  box(bot, M.black, 0.12, 0.13, 0.34, 0.33, 1.36, 0, 0.03); cyl(bot, M.steel, 0.045, 0.02, 0.4, 1.36, 0.08, 'x');
  box(bot, M.white, 0.08, 0.2, 0.26, 0.78, 0.98, 0, 0.03);
  // point cloud: the walls and pillars of the room
  const pts = [], ang = [], N = 340, wall = 2.65;
  for (let ring = 0; ring < 6; ring++) for (let i = 0; i < N; i++) {
    const th = (i / N) * PI * 2; let r = min(wall / Math.abs(cos(th) || 1e-6), wall / Math.abs(sin(th) || 1e-6));
    for (const [px, pz, pr] of [[-2.1, -2.1, 0.32], [2.15, -1.9, 0.36], [2.1, 2.15, 0.28]]) {
      const b = cos(th) * px + sin(th) * pz, c = px * px + pz * pz - pr * pr, disc = b * b - c; if (b > 0 && disc > 0) r = min(r, b - Math.sqrt(disc));
    }
    pts.push(r * cos(th), 0.04 + ring * 0.15, r * sin(th)); ang.push(th);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); geo.setAttribute('a', new THREE.Float32BufferAttribute(ang, 1));
  const cloud = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: new THREE.Color() }, s: { value: 3 }, o: { value: 1 } },
    vertexShader: 'attribute float a;uniform float t,s;varying float k;void main(){k=pow(1.-fract((t-a)/6.28318),2.6);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=s*(.7+k*.7);}',
    fragmentShader: 'uniform vec3 c;uniform float o;varying float k;void main(){if(length(gl_PointCoord-.5)>.5)discard;gl_FragColor=vec4(c,(.2+k*.8)*o);}',
  });
  g.add(new THREE.Points(geo, cloud));
  const loop = 0.85, w0 = 0.42;
  const notes = [
    { on: node(bot, 0.1, 1.72, 0), at: [-0.45, -0.95], text: 'Lidar for the SLAM map' },
    { on: node(bot, 0.36, 1.38, 0.1), at: [0.55, -0.78], text: 'RGB camera' },
    { on: node(bot, 0.83, 0.98, 0), at: [0.3, 0.95], text: 'Radar' },
  ];
  return { group: g, cloud, notes, dir: V(0.7, 0.62, 1), target: V(0, 0.55, 0), size: [6, 4.2],
    update(t) {
      const th = t * w0; bot.position.set(loop * cos(th), 0, loop * sin(th)); bot.rotation.y = atan2(-cos(th), -sin(th));
      wheels.forEach(({ w, z }) => { w.rotation.z = -th * (loop - z * 0.6) / R; }); // inner wheels turn slower
      cloud.uniforms.t.value = 20000 - t * 1.8;
    } };
}

// 3-DOF fruit sorter: good fruit to one crate, defects to the other
export function fruit() {
  const g = new THREE.Group(), body = mat('#d4d6d8', 0.35, 0.2, 0.5), wood = mat('#a87a48', 0.8);
  const a = arm(g, { at: [-0.85, 0, 0], h: 0.95, l1: 1.12, l2: 1.05, r: 0.2, tool: 0.52, body, cap: mat('#c8321f', 0.4), joints: M.dark });
  const infeed = conveyor(g, { at: [0.75, 0, -2.6], y: 0.66, len: 3.1, w: 0.7, tunnel: 'start' });
  const skin = [mat('#c41f1a', 0.32, 0, 0.6), mat('#6d9422', 0.36, 0, 0.5), mat('#6f4a22', 0.8)];
  const stem = mat('#4a3218', 0.8), leaf = mat('#3f7f2d', 0.6); leaf.side = THREE.DoubleSide;
  const apple = new THREE.LatheGeometry(Array.from({ length: 29 }, (_, i) => { const q = i / 28 * PI, r = 0.17 * (1 - 0.32 * Math.abs(cos(q)) ** 6); return new THREE.Vector2(max(0.0001, r * sin(q)), -r * cos(q) * 0.95); }), 32);
  const parts = [0, 1, 2, 3, 4].map(() => {
    const m = add(a.root, apple, skin[0]), s = cyl(m, stem, 0.01, 0.1, 0.01, 0.16, 0); s.rotation.z = -0.25;
    const l = add(m, new THREE.SphereGeometry(0.05, 12, 8), leaf, 0.06, 0.19, 0); l.scale.set(1, 0.16, 0.5); l.rotation.z = 0.4; return m;
  });
  const bad = (k) => ((k % 3) + 3) % 3 === 2;
  const crate = (x, z, kinds) => {
    for (const [w, d, dx, dz] of [[0.78, 0.05, 0, -0.36], [0.78, 0.05, 0, 0.36], [0.05, 0.72, -0.37, 0], [0.05, 0.72, 0.37, 0]]) for (const y of [0.09, 0.24, 0.39]) box(g, wood, w, 0.12, d, x + dx, y, z + dz, 0.015);
    box(g, wood, 0.74, 0.04, 0.72, x, 0.02, z, 0.01);
    for (let i = 0; i < 9; i++) if (i !== 4) add(g, apple, skin[kinds[i % kinds.length]], x + (i % 3 - 1) * 0.215, 0.27 + (i % 2) * 0.03, z + (floor(i / 3) - 1) * 0.215);
  };
  crate(-0.1, 1.3, [0, 0, 1]); crate(-1.2, 1.45, [2]);
  cyl(g, M.dark, 0.03, 2.2, 1.35, 1.1, -0.75); box(g, M.black, 0.42, 0.1, 0.12, 1.2, 2.16, -0.65, 0.04);
  const notes = [
    { on: node(g, 1.2, 2.16, -0.65), at: [0.1, -1.02], text: 'Depth camera' },
    { on: node(a.joints[5], 0, 0.3, 0), at: [0.95, -0.5], text: () => bad(turn) ? 'CNN: defect' : 'CNN: good fruit', show: () => held },
    { on: node(g, -1.2, 0.36, 1.8), at: [-0.35, 1.02], text: 'Defects go here' },
  ];
  let turn = 0, held = 0; const P = 5.4;
  const run = cell(a, parts, { period: 5.4, A: V(1.6, 0.82, 0), places: (k) => bad(k) ? V(-0.35, 0.36, 1.45) : V(0.75, 0.36, 1.3), lift: 0.6, open: 0.26, closed: 0.17, infeed,
      dress: (m, id) => { m.material = bad(id) ? skin[2] : skin[((id % 3) + 3) % 3]; } });
  return { group: g, notes, dir: V(-0.45, 0.42, 1), target: V(-0.2, 0.85, -0.2), size: [4.3, 4],
    update(t) { run(t); turn = floor(t / P); const u = t / P - turn; held = min(ease((u - 0.14) / 0.06), ease((0.74 - u) / 0.05)); } };
}

/* ── Merge everything that moves together: a fraction of the draw calls ── */
export function bake(group) {
  const groups = []; group.traverse((o) => { if (o.isGroup) groups.push(o); });
  for (const g of groups) {
    const sets = new Map();
    for (const m of g.children) if (m.isMesh && !m.userData.live && !m.children.length) sets.set(m.material, [...(sets.get(m.material) || []), m]);
    for (const [material, list] of sets) {
      if (list.length < 2) continue;
      const geo = mergeGeometries(list.map((m) => {
        m.updateMatrix(); const c = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
        for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k);
        c.clearGroups(); return c;
      }));
      g.remove(...list); add(g, geo, material);
    }
  }
  return group;
}

export const scenes = { manipulator, orchestra, patrol, guest, handover, sorting, husky, fruit };
