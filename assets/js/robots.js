// Procedural robots. Every scene is { group, update(t), dir, target, size:[w,h] };
// arms and legs are posed with closed-form inverse kinematics, no animation clips.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../three/RoundedBoxGeometry.js';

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
  const c = add(p, new THREE.CylinderGeometry(r2, r, h, 48), m, x, y, z);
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
  for (const s of [-1, 1]) cyl(p, cap, r * 0.72, 0.03, 0, 0, z + s * (w / 2 + 0.008), 'z');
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
// One pick and place, u in 0..1: tool position, grip closure and whether the part is held
function pick(u, A, B, next, lift = 0.7) {
  const s = (a, b) => ease((u - a) / (b - a)), top = max(A.y, B.y) + lift;
  let p, grip = 0;
  if (u < 0.16) p = V(A.x, lerp(top, A.y, s(0, 0.16)), A.z);
  else if (u < 0.24) { p = A.clone(); grip = s(0.16, 0.24); }
  else if (u < 0.36) { p = V(A.x, lerp(A.y, top, s(0.24, 0.36)), A.z); grip = 1; }
  else if (u < 0.6) { p = sweep(A, B, s(0.36, 0.6), top); grip = 1; }
  else if (u < 0.7) { p = V(B.x, lerp(top, B.y, s(0.6, 0.7)), B.z); grip = 1; }
  else if (u < 0.77) { p = B.clone(); grip = 1 - s(0.7, 0.77); }
  else if (u < 0.86) p = V(B.x, lerp(B.y, top, s(0.77, 0.86)), B.z);
  else p = sweep(B, next, s(0.86, 1), top);
  return { p, grip, state: u < 0.2 ? 'before' : u < 0.735 ? 'held' : 'after' };
}

/* ── Conveyor cell, shared by three scenes ─────────── */
function conveyor(g, x, y, len, color, w = 0.8) {
  box(g, color, w + 0.14, 0.16, len, x, y - 0.1, 0, 0.05);
  box(g, M.rubber, w, 0.05, len - 0.04, x, y - 0.024, 0, 0.02);
  for (const z of [-1, 1]) {
    cyl(g, M.steel, 0.075, w, x, y - 0.075, z * (len / 2), 'x');
    for (const s of [-1, 1]) box(g, M.dark, 0.08, y - 0.12, 0.08, x + s * w * 0.42, (y - 0.12) / 2, z * (len / 2 - 0.4), 0.02);
  }
}
// Parts arrive along z, get picked at z = 0 and placed at places(k)
function cell(g, a, parts, { period, A, places, lift, gap = 0.95, open = 0.2, closed = 0.12, dress = () => {} }) {
  const n = parts.length;
  return (t) => {
    const k = floor(t / period), u = t / period - k, B = places(k);
    const c = pick(u, A, B, A, lift), yaw = a.solve(c.p, lerp(open, closed, c.grip));
    const adv = ease((u - 0.3) / 0.5) * gap;
    parts.forEach((m, i) => {
      const j = (((i - k) % n) + n) % n, id = k + (j === n - 1 ? -1 : j);
      dress(m, id); m.scale.setScalar(1);
      if (j === n - 1) { m.position.copy(places(k - 1)); m.rotation.y = 0; m.scale.setScalar(max(0.001, 1 - ease(u / 0.3))); }
      else if (j === 0) { m.position.copy(c.state === 'before' ? A : c.state === 'held' ? c.p : B); m.rotation.y = c.state === 'before' ? 0 : yaw - atan2(-A.z, A.x); }
      else {
        m.position.set(A.x, A.y, A.z - j * gap + adv); m.rotation.y = 0;
        if (j === n - 2) m.scale.setScalar(max(0.001, ease((u - 0.3) / 0.25)));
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
    pose({ x = 0, y = 0, z = 0, roll = 0, pitch = 0, yaw = 0 }, lift = () => null) {
      b.position.set(x, stand + y, z); b.rotation.set(roll, yaw, pitch); b.updateMatrix();
      inv.copy(b.matrix).invert();
      legs.forEach((l, i) => {
        v.copy(l.base); const d = lift(i); if (d) v.add(d);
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
const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

/* ── Scenes ────────────────────────────────────────── */
const orange = mat('#ff5a14', 0.34, 0, 0.8);

// Six-axis manipulator picking from a conveyor (hero and contact)
export function manipulator({ follow = false } = {}) {
  const g = new THREE.Group();
  const a = arm(g, { at: [-0.75, 0, 0], h: 0.95, l1: 1.55, l2: 1.45, r: 0.3, tool: 0.72, body: orange, cap: M.black, joints: M.black, motor: true });
  box(g, M.dark, 1.3, 0.06, 1.3, -0.75, 0.03, 0, 0.03);
  if (follow) {
    const cur = V(1.6, 1.9, 0.6);
    return { group: g, arm: a, dir: V(0.35, 0.22, 1), target: V(-0.1, 1.55, 0), size: [4, 4],
      update(t, look) {
        const w = look.on ? 0 : 1;
        const want = V(1.55 + look.x * 0.6, 1.75 - look.y * 0.9 + w * sin(t * 1.1) * 0.25, 0.9 + w * sin(t * 1.7) * 0.8 + look.x * 0.5);
        cur.lerp(want, 0.06); a.solve(cur, 0.12 + 0.05 * sin(t * 3), 0.9);
      } };
  }
  conveyor(g, 1.05, 0.72, 3.3, M.alu);
  const mats = ['#f4f4f2', '#ffb494', '#2b2d31'].map((c) => mat(c, 0.6));
  const parts = [0, 1, 2, 3].map(() => box(g, mats[0], 0.36, 0.3, 0.3, 0, 0, 0, 0.03));
  box(g, M.alu, 0.95, 0.12, 0.8, -0.15, 0.06, 1.55, 0.03);
  const run = cell(node(g), a, parts, { period: 6.5, A: V(1.8, 0.87, 0), places: () => V(0.6, 0.27, 1.55), lift: 0.75, open: 0.24, closed: 0.13, dress: (m, id) => { m.material = mats[((id % 3) + 3) % 3]; } });
  parts.forEach((m) => a.root.add(m));
  return { group: g, arm: a, update: (t) => run(t + 1.6), dir: V(0.42, 0.24, 1), target: V(0.15, 1.42, 0), size: [4, 3.9] };
}

// Orchestra: two low-cost arms sharing one desk
export function orchestra() {
  const g = new THREE.Group(), desk = mat('#fbfaf6', 0.55);
  box(g, desk, 4.5, 0.14, 2.7, 0, 0.07, 0, 0.07);
  const colors = ['#2f6bff', '#ff4b33', '#12a150'].map((c) => mat(c, 0.4, 0, 0.5));
  const cubes = [];
  const arms = [-1, 1].map((s) => {
    const a = arm(g, { at: [s * 1.62, 0.14, -0.35], h: 0.52, l1: 0.98, l2: 0.92, r: 0.17, tool: 0.5, body: M.white, cap: M.black, joints: M.black });
    if (s > 0) a.root.rotation.y = PI;
    const from = [0, 1, 2].map((i) => V(0.62 + i * 0.34, 0.1, s * (0.95 - i * 0.14)));
    const to = [0, 1, 2].map((i) => V(1.0 + i * 0.27, 0.1, -s * 0.5));
    cubes.push([0, 1, 2].map((i) => { const m = box(a.root, colors[(i + (s > 0 ? 1 : 0)) % 3], 0.2, 0.2, 0.2, 0, 0, 0, 0.025); return m; }));
    return { a, from, to, s };
  });
  box(g, M.dark, 1.75, 0.05, 0.62, 0, 0.155, -0.86, 0.025);
  const update = (t) => arms.forEach(({ a, from, to, s }, w) => {
    const T = 4.6, tt = t / T + (w ? 0.45 : 0), c = floor(tt), u = tt - c, i = ((c % 3) + 3) % 3, back = ((floor(c / 3) % 2) + 2) % 2;
    const [F, D] = back ? [to, from] : [from, to], last = i === 2;
    const next = last ? D[0] : F[i + 1], r = pick(u, F[i], D[i], next, 0.55), yaw = a.solve(r.p, lerp(0.17, 0.085, r.grip));
    cubes[w].forEach((m, j) => {
      m.position.copy(j < i ? D[j] : j > i ? F[j] : r.state === 'before' ? F[j] : r.state === 'held' ? r.p : D[j]);
      m.rotation.y = j === i && r.state === 'held' ? yaw : 0;
    });
  });
  return { group: g, update, dir: V(0.12, 0.5, 1), target: V(0, 0.72, 0), size: [5, 3.6] };
}

// ULTRON: a B2-class quadruped scanning a ladder
export function patrol() {
  const g = new THREE.Group();
  const dog = quadruped(g, { body: mat('#a3a9b1', 0.32, 0.35, 0.4), trim: mat('#41454c', 0.45, 0.2), L: 1.7, W: 0.52, leg: 0.68, stand: 1.08 });
  dog.body.parent.position.x = 0;
  const d = node(g, -0.95, 0, 0.1); d.add(dog.body);
  // A-frame ladder
  const lad = node(g, 1.35, 0, -0.1); lad.rotation.y = -0.95;
  const rail = mat('#f1c21b', 0.4, 0, 0.4);
  for (const s of [-1, 1]) {
    const side = node(lad, 0, 2.75, 0); side.rotation.x = s * 0.2;
    for (const x of [-1, 1]) { box(side, s > 0 ? rail : M.alu, 0.07, 2.8, 0.1, x * (0.36), -1.4, 0, 0.02); box(side, M.rubber, 0.1, 0.1, 0.14, x * 0.36, -2.78, 0, 0.02); }
    if (s > 0) for (let i = 0; i < 8; i++) box(side, M.alu, 0.7, 0.045, 0.13, 0, -0.3 - i * 0.33, 0, 0.015);
  }
  box(lad, M.dark, 0.84, 0.08, 0.26, 0, 2.77, 0, 0.03);
  // scan plane from the head camera to the ladder
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const beam = new THREE.Mesh(geo, flat('#ff6a29', 0.3)); g.add(beam); beam.frustumCulled = false;
  const line = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.03, 0.03), flat('#ff6a29', 1)); lad.add(line);
  const p = V(0, 0, 0), arr = geo.attributes.position;
  const update = (t) => {
    const k = 0.5 - 0.5 * cos(t * 0.9), y = lerp(0.25, 2.5, k), step = clamp(sin(t * 0.45) * 3);
    dog.pose({ pitch: lerp(-0.13, 0.2, k), yaw: 0.05 * sin(t * 0.9), y: -0.03 + 0.02 * sin(t * 1.8) }, (i) => {
      const ph = t * 6 + (i === 1 || i === 2 ? PI : 0); return V(0.09 * cos(ph) * step, max(0, sin(ph)) * 0.13 * step, 0);
    });
    line.position.set(0, y, (2.75 - y) * 0.2 + 0.09); g.updateMatrixWorld();
    const local = (o, x, yy, z) => g.worldToLocal(o.localToWorld(p.set(x, yy, z)));
    local(dog.body, 1.04, 0.05, 0); arr.setXYZ(0, p.x, p.y, p.z);
    local(line, -0.4, 0, 0); arr.setXYZ(1, p.x, p.y, p.z);
    local(line, 0.4, 0, 0); arr.setXYZ(2, p.x, p.y, p.z); arr.needsUpdate = true;
  };
  return { group: g, update, dir: V(0.3, 0.26, 1), target: V(0.05, 1.3, 0), size: [4.7, 3.5] };
}

// Sepazu: a wheeled quadruped running its gesture library (half-sine rates that net to zero)
export function guest() {
  const g = new THREE.Group(), beige = mat('#e9dcc3', 0.42, 0, 0.5);
  const dog = quadruped(g, { body: beige, trim: M.dark, L: 1.6, W: 0.54, leg: 0.6, stand: 1.12, wheel: 0.24, H: 0.4 });
  const sign = node(dog.body, -0.42, 0.28, 0); sign.rotation.z = -0.5;
  box(sign, M.white, 0.05, 0.62, 0.52, 0, 0.26, 0, 0.02);
  const qr = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshStandardMaterial({ map: code(), roughness: 0.6 }));
  qr.position.set(0.028, 0.28, 0); qr.rotation.y = PI / 2; sign.add(qr);
  const rings = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 128), flat('#2fb5ac', 0.6)); m.rotation.x = -PI / 2; m.position.y = 0.012; g.add(m); return m; });
  const moves = [
    (u) => ({ pitch: -0.2 * sin(u * PI * 4) * sin(u * PI) }),                       // nod
    (u) => ({ yaw: 0.26 * sin(u * PI * 4) * sin(u * PI) }),                          // shake
    (u) => ({ roll: 0.24 * sin(u * PI) ** 2, y: -0.03 * sin(u * PI) }),              // tilt
    (u) => ({ pitch: -0.3 * sin(u * PI) ** 2, y: -0.12 * sin(u * PI) ** 2 }),        // bow
    (u) => ({ roll: 0.12 * sin(u * PI * 8) * sin(u * PI), yaw: 0.12 * sin(u * PI * 8 + 1) * sin(u * PI) }), // wiggle
  ];
  const update = (t) => {
    const k = t / 2.6 + 0.5, i = floor(k), u = clamp((k - i) * 1.25);
    const m = moves[((i % 5) + 5) % 5](u); m.y = (m.y || 0) + 0.012 * sin(t * 1.6);
    dog.pose(m);
    rings.forEach((r, j) => { const q = (t * 0.16 + j / 4) % 1; r.scale.setScalar(0.8 + q * 1.5); r.material.opacity = 0.75 * sin(q * PI); });
  };
  return { group: g, update, dir: V(0.75, 0.42, 1), target: V(0, 0.92, 0), size: [3.9, 2.9] };
}

// Instrument handover: two FR3-style arms, a draped table, a steel tray
export function handover() {
  const g = new THREE.Group(), drape = mat('#2f6fd6', 0.8);
  box(g, drape, 2.7, 0.72, 1.7, 0, 0.36, 0.25, 0.06);
  const y0 = 0.72;
  box(g, M.steel, 0.86, 0.04, 0.66, 0, y0 + 0.02, 0.3, 0.02);
  for (const [w, d, x, z] of [[0.9, 0.04, 0, -0.04], [0.9, 0.04, 0, 0.64], [0.04, 0.7, -0.44, 0.3], [0.04, 0.7, 0.44, 0.3]]) box(g, M.steel, w, 0.09, d, x, y0 + 0.045, z, 0.015);
  const sides = [-1, 1].map((s) => {
    const a = arm(g, { at: [s * 1.95, 0, -0.1], h: 1.0, l1: 1.12, l2: 1.08, r: 0.2, tool: 0.6, body: M.white, cap: M.alu, joints: M.black });
    if (s > 0) a.root.rotation.y = PI;
    const at = (x, z) => V((x - s * 1.95) * -s, y0 + 0.1, (z + 0.1) * -s);
    const tools = [0, 1].map((i) => {
      const n = node(a.root); cyl(n, M.steel, 0.02, 0.44, 0, 0, 0, 'x');
      if (i) { cyl(n, M.black, 0.05, 0.16, -0.2, 0, 0, 'x'); cyl(n, M.steel, 0.034, 0.05, -0.09, 0, 0, 'x'); }
      else for (const z of [-1, 1]) { const r = add(n, new THREE.TorusGeometry(0.055, 0.014, 12, 32), M.steel, -0.24, 0, z * 0.056); r.rotation.x = PI / 2; }
      return n;
    });
    return { a, tools, from: [at(s * 0.82, -0.12), at(s * 0.95, 0.62)], to: [at(s * 0.2, 0.16), at(s * 0.2, 0.44)] };
  });
  const T = 5.4, still = 0.99999;
  const update = (t) => {
    const n = floor(t / T), u0 = t / T - n; // the arms take turns
    sides.forEach(({ a, tools, from, to }, w) => {
      const mine = ((n % 2) + 2) % 2 === w, c = floor((n - w) / 2), u = mine ? u0 : still, i = ((c % 2) + 2) % 2, back = ((floor(c / 2) % 2) + 2) % 2;
      const [F, D] = back ? [to, from] : [from, to];
      const r = pick(u, F[i], D[i], i ? D[0] : F[1], 0.5), yaw = a.solve(r.p, lerp(0.12, 0.05, r.grip));
      tools.forEach((m, j) => {
        m.position.copy(j < i ? D[j] : j > i ? F[j] : r.state === 'before' ? F[j] : r.state === 'held' ? r.p : D[j]);
        m.rotation.y = j === i && r.state === 'held' ? yaw : 0;
      });
    });
  };
  return { group: g, update, dir: V(0.1, 0.42, 1), target: V(0, 1.15, 0), size: [5, 3.9] };
}

// UR5e-style arm sorting AprilTag cubes from a conveyor
export function sorting() {
  const g = new THREE.Group(), silver = mat('#d5d8dc', 0.3, 0.55, 0.3), blue = mat('#69b3e7', 0.4, 0, 0.4);
  const a = arm(g, { at: [-0.95, 0.5, 0], h: 0.55, l1: 1.3, l2: 1.18, r: 0.18, tool: 0.62, body: silver, cap: blue, joints: M.dark, style: 'tube' });
  box(g, M.white, 0.85, 0.5, 0.85, -0.95, 0.25, 0, 0.05);
  conveyor(g, 0.75, 0.72, 3.5, M.dark, 0.72);
  const maps = [3, 11, 29, 41].map((s) => { const m = tag(s); return new THREE.MeshStandardMaterial({ map: m, roughness: 0.55 }); });
  const parts = maps.map(() => add(a.root, new THREE.BoxGeometry(0.27, 0.27, 0.27), maps[0]));
  const place = (k) => V(0.5 + (((k % 2) + 2) % 2) * 0.42, -0.24, 1.25);
  box(g, blue, 1.15, 0.1, 0.62, -0.24, 0.05, 1.25, 0.03);
  const run = cell(g, a, parts, { period: 5.6, A: V(1.7, 0.36, 0), places: place, lift: 0.62, gap: 0.8, open: 0.2, closed: 0.12, dress: (m, id) => { m.material = maps[((id % 4) + 4) % 4]; } });
  // camera on a mast, looking at the pick point
  cyl(g, M.dark, 0.03, 2.5, 1.45, 1.25, -0.7); box(g, M.black, 0.3, 0.12, 0.14, 1.36, 2.44, -0.6, 0.04);
  return { group: g, update: (t) => run(t + 2), dir: V(-0.45, 0.4, 1), target: V(0, 1.12, 0), size: [4.1, 3.6] };
}

// Husky: four-wheel AGV with lidar mapping the room around it
export function husky() {
  const g = new THREE.Group(), yellow = mat('#ffc400', 0.38, 0, 0.6);
  box(g, yellow, 1.9, 0.42, 0.92, 0, 0.62, 0, 0.09);
  box(g, M.black, 1.55, 0.08, 0.98, 0, 0.86, 0, 0.03);
  box(g, M.black, 1.96, 0.13, 0.7, 0, 0.5, 0, 0.05);
  for (const s of [-1, 1]) box(g, M.black, 0.1, 0.14, 1.0, s * 1.04, 0.52, 0, 0.04);
  const wheels = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const w = node(g, x * 0.58, 0.38, z * 0.66);
    cyl(w, M.rubber, 0.36, 0.28, 0, 0, 0, 'z'); cyl(w, yellow, 0.2, 0.3, 0, 0, 0, 'z'); cyl(w, M.black, 0.09, 0.32, 0, 0, 0, 'z');
    for (let i = 0; i < 18; i++) { const k = i / 18 * PI * 2, b = box(w, M.rubber, 0.05, 0.075, 0.28, -0.365 * sin(k), 0.365 * cos(k), 0, 0.012); b.rotation.z = k; }
    wheels.push(w);
  }
  // sensor arch: lidar on top, RGB camera and radar facing forward
  for (const z of [-1, 1]) box(g, M.alu, 0.07, 0.62, 0.07, 0.1, 1.2, z * 0.36, 0.015);
  box(g, M.alu, 0.36, 0.06, 0.8, 0.1, 1.53, 0, 0.02);
  cyl(g, M.dark, 0.16, 0.09, 0.1, 1.61, 0); const eye = cyl(g, M.black, 0.145, 0.12, 0.1, 1.71, 0); cyl(g, M.dark, 0.16, 0.05, 0.1, 1.8, 0);
  box(g, M.black, 0.12, 0.13, 0.34, 0.33, 1.4, 0, 0.03); cyl(g, M.steel, 0.045, 0.02, 0.4, 1.4, 0.08, 'x');
  box(g, M.white, 0.08, 0.2, 0.26, 0.86, 1.02, 0, 0.03);
  // point cloud: walls and pillars seen from the lidar
  const pts = [], ang = [], N = 330;
  for (let ring = 0; ring < 7; ring++) for (let i = 0; i < N; i++) {
    const th = (i / N) * PI * 2; let r = min(2.25 / Math.abs(cos(th) || 1e-6), 1.75 / Math.abs(sin(th) || 1e-6));
    for (const [px, pz, pr] of [[-1.7, -1.2, 0.28], [1.75, -1.15, 0.34], [1.8, 1.3, 0.24]]) {
      const b = cos(th) * px + sin(th) * pz, c = px * px + pz * pz - pr * pr, disc = b * b - c; if (b > 0 && disc > 0) r = min(r, b - Math.sqrt(disc));
    }
    pts.push(r * cos(th), 0.04 + ring * 0.16, r * sin(th)); ang.push(th);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); geo.setAttribute('a', new THREE.Float32BufferAttribute(ang, 1));
  const cloud = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: new THREE.Color() }, s: { value: 3 } },
    vertexShader: 'attribute float a;uniform float t,s;varying float k;void main(){k=pow(1.-fract((t-a)/6.28318),2.2);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=s*(.7+k*.8);}',
    fragmentShader: 'uniform vec3 c;varying float k;void main(){if(length(gl_PointCoord-.5)>.5)discard;gl_FragColor=vec4(c,.22+k*.78);}',
  });
  g.add(new THREE.Points(geo, cloud));
  return { group: g, cloud, dir: V(0.8, 0.52, 1), target: V(0, 0.7, 0), size: [4.9, 3.4],
    update(t) { wheels.forEach((w) => { w.rotation.z = -t * 1.3; }); eye.rotation.y = t * 6; cloud.uniforms.t.value = 20000 - t * 1.6; } };
}

// 3-DOF fruit sorter: good fruit to one crate, defects to the other
export function fruit() {
  const g = new THREE.Group(), blue = mat('#2947c9', 0.36, 0, 0.6), wood = mat('#c99255', 0.75);
  const a = arm(g, { at: [-0.85, 0, 0], h: 0.95, l1: 1.12, l2: 1.05, r: 0.2, tool: 0.52, body: blue, cap: M.white, joints: M.dark });
  conveyor(g, 0.75, 0.66, 3.5, M.alu, 0.72);
  const skin = [mat('#e0221c', 0.3, 0, 0.7), mat('#6f9c1f', 0.35, 0, 0.6), mat('#8b5a24', 0.75)];
  const stem = mat('#4a3218', 0.8), leaf = mat('#3f8f2d', 0.6); leaf.side = THREE.DoubleSide;
  const apple = new THREE.LatheGeometry(Array.from({ length: 41 }, (_, i) => { const q = i / 40 * PI, r = 0.17 * (1 - 0.32 * Math.abs(cos(q)) ** 6); return new THREE.Vector2(max(0.0001, r * sin(q)), -r * cos(q) * 0.95); }), 48);
  const parts = [0, 1, 2, 3].map(() => {
    const m = add(a.root, apple, skin[0]); const s = cyl(m, stem, 0.01, 0.1, 0.01, 0.16, 0); s.rotation.z = -0.25;
    const l = add(m, new THREE.SphereGeometry(0.05, 16, 8), leaf, 0.06, 0.19, 0); l.scale.set(1, 0.16, 0.5); l.rotation.z = 0.4; return m;
  });
  const bad = (k) => ((k % 3) + 3) % 3 === 2;
  const crate = (x, z) => { for (const [w, d, dx, dz] of [[0.72, 0.05, 0, -0.33], [0.72, 0.05, 0, 0.33], [0.05, 0.66, -0.34, 0], [0.05, 0.66, 0.34, 0]]) for (const y of [0.09, 0.25]) box(g, wood, w, 0.12, d, x + dx, y, z + dz, 0.015); box(g, wood, 0.68, 0.04, 0.66, x, 0.02, z, 0.01); };
  crate(-0.1, 1.25); crate(-1.15, 1.45);
  for (const [i, x, z] of [[0, -0.24, 1.12], [1, 0.08, 1.12], [0, 0.06, 1.42], [2, -1.28, 1.55], [2, -0.98, 1.58]]) add(g, apple, skin[i], x, 0.2, z);
  const run = cell(g, a, parts, { period: 5.2, A: V(1.6, 0.82, 0), places: (k) => bad(k) ? V(-0.3, 0.36, 1.32) : V(0.63, 0.36, 1.32), lift: 0.6, gap: 0.8, open: 0.26, closed: 0.17,
    dress: (m, id) => { m.material = bad(id) ? skin[2] : skin[((id % 2) + 2) % 2]; } });
  cyl(g, M.dark, 0.03, 2.2, 1.45, 1.1, -0.75); box(g, M.black, 0.42, 0.1, 0.12, 1.3, 2.16, -0.65, 0.04);
  return { group: g, update: (t) => run(t + 1.5), dir: V(-0.4, 0.38, 1), target: V(-0.05, 1.05, 0), size: [4.3, 3.6] };
}

export const scenes = { manipulator, orchestra, patrol, guest, handover, sorting, husky, fruit, contact: () => manipulator({ follow: true }) };
