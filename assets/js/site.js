// Page behaviour: theme, navigation, the project picker and the live robots.
// Nothing here follows the page scroll: the browser moves the page, the robots only move themselves.
const root = document.documentElement;
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const stacked = matchMedia('(max-width: 899px), (max-width: 1100px) and (orientation: portrait), (max-height: 480px)');
root.classList.add('js');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/* ── Theme ─────────────────────────────────────────── */
const dark = () => root.dataset.theme !== 'light';
const toggle = $('.theme-toggle');
let relight = () => {};
const syncTheme = () => { toggle.setAttribute('aria-label', dark() ? 'Switch to light mode' : 'Switch to dark mode'); relight(); request(); };
toggle.addEventListener('click', () => {
  root.dataset.theme = dark() ? 'light' : 'dark';
  try { localStorage.setItem('site-theme', root.dataset.theme); } catch (e) {}
  syncTheme();
});

/* ── Header marks the section in the middle of the screen ── */
const links = $$('.site-header nav a');
const spy = new IntersectionObserver((list) => list.forEach((e) => {
  const a = links.find((l) => l.hash === `#${e.target.id}`);
  if (e.isIntersecting) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
}), { rootMargin: '-50% 0px -49.9% 0px' });
links.forEach((a) => spy.observe($(a.hash)));

/* ── Projects: tap a name or number, or swipe ──────── */
const work = $('.work'), deck = $('.deck'), cards = $$('.card'), tabs = $$('.index a');
let active = -1, jumped = -1e9;
const position = () => clamp(deck.scrollLeft / (deck.clientWidth || 1), 0, cards.length - 1);
const fit = () => { deck.style.height = stacked.matches ? `${cards[active].offsetHeight}px` : ''; };
function settle() {
  const now = Math.round(position());
  if (now !== active) {
    active = now;
    tabs.forEach((a, i) => i === now ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    for (const k of ['--l', '--d']) work.style.setProperty(k, cards[now].style.getPropertyValue(k));
    fit();
    // arriving from deep inside a long card: bring the top of the new one into view
    if (stacked.matches && deck.getBoundingClientRect().top < -40) deck.scrollIntoView({ block: 'start' });
  }
  request();
}
function show(i) {
  const near = Math.abs(i - position()) < 1.5 && !reduced.matches;
  deck.scrollTo({ left: i * deck.clientWidth, behavior: near ? 'smooth' : 'instant' });
  if (near || i === active) return;
  jumped = performance.now(); // far away: do not race through the ones in between, turn the new one into view
  settle();
  if (!reduced.matches) for (const el of [cards[i], $('.view', work)]) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-out' });
}
tabs.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); show(i); history.replaceState(null, '', a.hash); }));
deck.addEventListener('scroll', settle, { passive: true });
new ResizeObserver(() => fit()).observe(work);
cards.forEach((c) => new ResizeObserver(() => fit()).observe(c));
let width = deck.clientWidth;
new ResizeObserver(() => { if (deck.clientWidth !== width) { width = deck.clientWidth; deck.scrollTo({ left: active * width, behavior: 'instant' }); } }).observe(deck);
$$('.more').forEach((b) => b.addEventListener('click', () => {
  const card = b.closest('.card'), open = card.classList.toggle('open');
  b.setAttribute('aria-expanded', open); b.textContent = open ? 'Show less' : 'Read more';
  if (!open && deck.getBoundingClientRect().top < 0) deck.scrollIntoView({ block: 'start' });
}));

/* ── Frame loop: runs only while a robot is on screen ── */
let draw = null, queued = false, last = 0, clock = 0;
function request() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
function frame(now) {
  queued = false;
  const dt = Math.min((now - last) / 1000, 0.05); last = now; // a hiccup slows the robots, it never makes them jump
  clock += dt;
  if (draw && draw(clock, dt, now) && !reduced.matches && !document.hidden) request();
}
document.addEventListener('visibilitychange', request);
settle(); syncTheme();
// a link straight to one project
const linked = () => { const i = cards.findIndex((c) => `#${c.id}` === location.hash); if (i >= 0) { deck.scrollTo({ left: i * deck.clientWidth, behavior: 'instant' }); settle(); work.scrollIntoView({ behavior: 'instant' }); } };
linked(); addEventListener('hashchange', linked);

/* ── Robots ────────────────────────────────────────── */
async function robots() {
  const THREE = await import('three');
  const [{ RoomEnvironment }, { scenes, bake }] = await Promise.all([import('../three/RoomEnvironment.js'), import('./robots.js?v=4')]);
  const gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.autoClear = false; gl.toneMapping = THREE.NeutralToneMapping;
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;

  const world = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.5, 80);
  world.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.03).texture;
  const key = new THREE.DirectionalLight('#fff3e6', 2.4), fine = stacked.matches ? 1024 : 2048;
  key.position.set(-3.5, 7, 4.5); key.castShadow = true;
  key.shadow.mapSize.set(fine, fine); key.shadow.radius = 6; key.shadow.normalBias = 0.03; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 18 });
  const rim = new THREE.DirectionalLight('#dfe9ff', 0.8); rim.position.set(4, 3, -5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  world.add(key, rim, floor);

  // every robot is built once, ahead of time, so switching never waits
  const built = {}, get = (name) => {
    if (!built[name]) { const s = built[name] = scenes[name](); bake(s.group); s.group.visible = false; world.add(s.group); relight(); }
    return built[name];
  };
  relight = () => {
    const d = dark();
    world.environmentIntensity = d ? 0.5 : 0.8; key.intensity = d ? 2.3 : 2.4; rim.intensity = d ? 2.8 : 0.8; floor.material.opacity = d ? 0.55 : 0.2;
    for (const s of Object.values(built)) if (s.cloud) s.cloud.uniforms.c.value.set(d ? '#ffd75e' : '#23262b');
  };

  let ratio = Math.min(devicePixelRatio, 2), GW = 0, GH = 0;
  const views = $$('[data-scene]').map((el) => { const c = $('.view', el); return { el, c, ctx: c.getContext('2d'), hero: el.dataset.scene === 'manipulator', w: 0, h: 0, on: false }; });
  const size = (v) => {
    v.w = v.c.clientWidth; v.h = v.c.clientHeight;
    const w = Math.round(v.w * ratio), h = Math.round(v.h * ratio);
    if (v.c.width !== w || v.c.height !== h) { v.c.width = w; v.c.height = h; }
    v.ctx.globalCompositeOperation = 'copy';
    if (w > GW || h > GH) { GW = Math.max(GW, w); GH = Math.max(GH, h); gl.setSize(GW, GH, false); }
  };
  const sizes = new ResizeObserver(() => { views.forEach(size); request(); });
  const seen = new IntersectionObserver((l) => { l.forEach((e) => { views.find((v) => v.c === e.target).on = e.isIntersecting; }); request(); });
  views.forEach((v) => { size(v); sizes.observe(v.c); seen.observe(v.c); });

  // on a slow device, trade sharpness for smooth motion
  let slow = 0, count = 0, before = 0;
  const pace = (now) => {
    const gap = now - before; before = now;
    if (gap > 250) return;
    slow += gap;
    if (++count < 40) return;
    if (slow / count > 30) { if (ratio > 1) { ratio = Math.max(1, ratio - 0.5); views.forEach(size); } else if (key.castShadow && slow / count > 45) key.castShadow = false; }
    slow = count = 0;
  };

  const want = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { want.x = e.clientX / innerWidth * 2 - 1; want.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });

  // where the robot stands in its view: centre and available room, as fractions
  const spot = (v) => v.hero ? (stacked.matches ? [0.5, 0.52, 0.94, 0.9] : [0.53, 0.5, 0.88, 0.84]) : stacked.matches ? [0.5, 0.5, 0.86, 0.76] : [0.5, 0.48, 1, 0.78];
  const dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), slope = Math.tan(cam.fov * Math.PI / 360);
  const roomFor = (v) => v.hero || stacked.matches ? v.w * spot(v)[2] : v.w - 124;
  const scaleFor = (v, s, room) => Math.min(room / s.size[0], v.h * spot(v)[3] / s.size[1]);
  const paint = (v, s, shift, turn, t) => {
    const [x, y] = spot(v), ppu = scaleFor(v, s, roomFor(v));
    dir.copy(s.dir).normalize().applyAxisAngle(up, turn - look.x * 0.14);
    dir.y = Math.max(0.08, dir.y + look.y * 0.07);
    cam.position.copy(dir.normalize()).multiplyScalar(v.h / (2 * slope * ppu)).add(s.target);
    cam.lookAt(s.target); cam.aspect = v.w / v.h;
    cam.setViewOffset(v.w, v.h, v.w * (0.5 - x) - shift, v.h * (0.5 - y), v.w, v.h);
    s.update(t, look); if (s.cloud) s.cloud.uniforms.s.value = Math.max(2, ppu * 0.026) * ratio;
    s.group.visible = true; gl.clearDepth(); gl.render(world, cam); s.group.visible = false;
  };

  // notes: the label stays put so it can be read, a line follows the part it names
  const board = $('.notes'), NS = 'http://www.w3.org/2000/svg', lines = board.appendChild(document.createElementNS(NS, 'svg')), pt = new THREE.Vector3();
  const tips = [0, 1, 2].map(() => {
    const line = lines.appendChild(document.createElementNS(NS, 'line')), dot = lines.appendChild(document.createElementNS(NS, 'circle')), label = board.appendChild(document.createElement('span'));
    dot.setAttribute('r', 4.5); return { line, dot, label, text: '', w: 0, h: 0, alpha: -1 };
  });
  const annotate = (v, s, alpha) => {
    const [x, y] = spot(v), room = roomFor(v), ppu = scaleFor(v, s, room), edge = stacked.matches ? 8 : 64;
    tips.forEach((tip, i) => {
      const n = s.notes && s.notes[i], a = n ? alpha * (n.show ? n.show() : 1) : 0;
      if (a !== tip.alpha) { tip.alpha = a; for (const el of [tip.line, tip.dot, tip.label]) el.style.opacity = a; }
      if (!a) return;
      const text = typeof n.text === 'function' ? n.text() : n.text;
      if (text !== tip.text || !tip.w) { tip.label.textContent = tip.text = text; tip.w = tip.label.offsetWidth; tip.h = tip.label.offsetHeight; }
      n.on.getWorldPosition(pt).project(cam);
      const ax = (pt.x + 1) / 2 * v.w, ay = (1 - pt.y) / 2 * v.h;
      const l = clamp(v.w * x + n.at[0] * s.size[0] / 2 * ppu - tip.w / 2, edge, Math.max(edge, v.w - edge - tip.w)), top = clamp(v.h * y + n.at[1] * s.size[1] / 2 * ppu - tip.h / 2, 4, v.h - tip.h - 4);
      tip.label.style.transform = `translate(${l.toFixed(1)}px, ${top.toFixed(1)}px)`;
      tip.dot.setAttribute('cx', ax); tip.dot.setAttribute('cy', ay);
      tip.line.setAttribute('x1', ax); tip.line.setAttribute('y1', ay);
      tip.line.setAttribute('x2', clamp(ax, l + 8, l + tip.w - 8)); tip.line.setAttribute('y2', clamp(ay, top + 1, top + tip.h - 1));
    });
  };

  get('manipulator');
  const queue = cards.map((c) => c.dataset.robot);
  const prepare = () => { const name = queue.shift(); if (name) { get(name); request(); setTimeout(prepare, 90); } };
  setTimeout(prepare, 400);
  relight(); root.classList.add('gl');

  return (t, dt, now) => {
    if (!reduced.matches) { pace(now); const k = 1 - Math.exp(-dt * 5); look.x += (want.x - look.x) * k; look.y += (want.y - look.y) * k; }
    let any = false;
    for (const v of views) {
      if (!v.on || !v.w) continue;
      any = true;
      const w = v.c.width, h = v.c.height, time = reduced.matches ? 1.2 : t;
      gl.setViewport(0, 0, w / gl.getPixelRatio(), h); gl.clear();
      if (v.hero) paint(v, get('manipulator'), 0, reduced.matches ? 0 : Math.sin(t * 0.22) * 0.12, time);
      else {
        const p = position(), q = clamp((now - jumped) / 900), arrive = reduced.matches ? 0 : (1 - q) ** 3 * 0.7;
        const near = Math.round(p), all = near === Math.floor(p) ? [Math.ceil(p), near] : [Math.floor(p), near];
        for (const i of new Set(all)) paint(v, get(cards[i].dataset.robot), (i - p) * v.w, (i - p) * 0.8 + arrive, time);
        annotate(v, get(cards[near].dataset.robot), clamp(1 - Math.abs(near - p) * 6) * clamp((q - 0.45) / 0.4)); // the nearest robot was drawn last, so the camera is still on it
      }
      v.ctx.drawImage(gl.domElement, 0, GH - h, w, h, 0, 0, w, h);
    }
    return any;
  };
}
robots().then((d) => { draw = d; request(); }).catch((e) => { root.classList.add('no-gl'); fit(); console.warn('3D robots unavailable:', e.message); });
