// Page behaviour: theme, background colour flow, navigation and the live robot stage.
const root = document.documentElement;
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const compact = matchMedia('(max-width: 899px), (max-width: 1100px) and (orientation: portrait), (max-height: 480px)');
root.classList.add('js');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

/* ── Theme ─────────────────────────────────────────── */
const theme = () => root.dataset.theme || 'dark';
const toggle = document.querySelector('.theme-toggle');
const themed = [];
const syncTheme = () => {
  toggle.setAttribute('aria-label', theme() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  readColors(); themed.forEach((f) => f(theme() === 'dark')); request();
};
toggle.addEventListener('click', () => {
  const next = theme() === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  try { localStorage.setItem('site-theme', next); } catch (e) {}
  syncTheme();
});

/* ── Background: each section has a colour, the page flows between them ── */
const fields = $$('[data-field]');
let colors = [];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.trim().slice(i, i + 2), 16));
function readColors() {
  const key = theme() === 'dark' ? '--d' : '--l';
  colors = fields.map((f) => hex(getComputedStyle(f).getPropertyValue(key)));
}
const backdrop = document.querySelector('.backdrop');
function paint(H) {
  let c = colors[0];
  for (let i = 1; i < fields.length && !compact.matches; i++) {
    const k = smooth((H * 0.85 - fields[i].getBoundingClientRect().top) / (H * 0.6));
    if (k <= 0) break;
    c = c.map((v, j) => v + (colors[i][j] - v) * k);
  }
  backdrop.style.backgroundColor = `rgb(${c.map(Math.round)})`;
}

/* ── Navigation: header marks and the project dock ─── */
const links = $$('.site-header nav a');
const areas = links.map((a) => document.querySelector(a.hash));
const dock = document.querySelector('.dock'), dockLinks = $$('a', dock);
const deck = document.querySelector('.deck');
const chapters = dockLinks.map((a) => document.querySelector(a.hash));
let active = -1;
function mark(H) {
  const inside = (el) => { const r = el.getBoundingClientRect(); return r.top < H * 0.5 && r.bottom > H * 0.5; };
  links.forEach((a, i) => inside(areas[i]) ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  const mid = deck.getBoundingClientRect().left + deck.clientWidth / 2;
  const now = compact.matches ? chapters.findIndex((el) => { const r = el.getBoundingClientRect(); return r.left < mid && r.right + 10 > mid; }) : chapters.findIndex(inside);
  dock.classList.toggle('on', now >= 0);
  if (now >= 0) dock.dataset.side = chapters[now].dataset.side;
  if (now >= 0 && now !== active) {
    active = now;
    dockLinks.forEach((a, i) => i === now ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    fit();
    // arriving on a new card from deep inside an open one: bring its top back into view
    if (compact.matches && deck.getBoundingClientRect().top < -80) deck.scrollIntoView({ block: 'start' });
  }
}

/* ── Project deck on phones: swipe, tap a number, read more ── */
function fit() { deck.style.height = compact.matches && active >= 0 ? `${chapters[active].offsetHeight}px` : ''; }
const resized = new ResizeObserver(fit);
chapters.forEach((el) => resized.observe(el));
compact.addEventListener('change', () => { fit(); request(); });
deck.addEventListener('scroll', () => request(), { passive: true });
dockLinks.forEach((a, i) => a.addEventListener('click', (e) => {
  if (!compact.matches) return;
  e.preventDefault();
  deck.scrollTo({ left: chapters[i].offsetLeft - chapters[0].offsetLeft, behavior: reduced.matches ? 'auto' : 'smooth' });
}));
$$('.more').forEach((b) => b.addEventListener('click', () => {
  const card = b.closest('.chapter'), open = card.classList.toggle('open');
  b.setAttribute('aria-expanded', open); b.textContent = open ? 'Show less' : 'Read more';
  if (!open && card.getBoundingClientRect().top < 0) deck.scrollIntoView({ block: 'start' });
  request();
}));

/* ── Scroll-linked details: image strips pan, the career path draws itself ── */
const strips = $$('.shot img');
const track = document.querySelector('.timeline');
function drift(H) {
  if (reduced.matches) return;
  for (const s of strips) {
    const r = s.getBoundingClientRect();
    if (r.bottom > 0 && r.top < H) s.style.objectPosition = `${(smooth((H * 0.95 - r.top) / (H * 0.85)) * 100).toFixed(1)}% 50%`;
  }
  const r = track.getBoundingClientRect();
  track.style.setProperty('--p', clamp((H * 0.62 - r.top) / r.height).toFixed(4));
}

/* ── Frame loop: runs only while something on screen moves ── */
let stage = null, queued = false;
const start = performance.now();
function frame(now) {
  queued = false;
  const H = innerHeight;
  paint(H); mark(H); drift(H);
  const busy = stage && stage((now - start) / 1000);
  if (busy && !reduced.matches && !document.hidden) request();
}
function request() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
addEventListener('scroll', request, { passive: true });
addEventListener('resize', request);
document.addEventListener('visibilitychange', request);
syncTheme();

/* ── Robots: one renderer, drawn into the canvas of whichever sections are on screen ── */
async function robots() {
  const THREE = await import('three');
  const [{ RoomEnvironment }, { scenes }] = await Promise.all([import('../three/RoomEnvironment.js'), import('./robots.js')]);
  const gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = THREE.NeutralToneMapping;
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;

  const world = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.5, 80);
  world.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.03).texture;
  const key = new THREE.DirectionalLight('#ffffff', 2.4), detail = compact.matches ? 1024 : 2048;
  key.position.set(-3.5, 7, 4.5); key.castShadow = true;
  key.shadow.mapSize.set(detail, detail); key.shadow.radius = 7; key.shadow.normalBias = 0.03; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 18 });
  const rim = new THREE.DirectionalLight('#ffffff', 0.8); rim.position.set(4, 3, -5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  world.add(key, rim, floor);

  const acts = $$('[data-scene]').map((el) => {
    const view = el.querySelector('.view');
    return { el, view, ctx: view.getContext('2d'), name: el.dataset.scene, side: el.dataset.side, s: null, w: 0, h: 0 };
  });
  const cloud = (s, dark) => s.cloud && s.cloud.uniforms.c.value.set(dark ? '#ffd75e' : '#23262b');
  const build = (a) => { a.s = scenes[a.name](); a.s.group.visible = false; world.add(a.s.group); cloud(a.s, theme() === 'dark'); };
  const light = (dark) => {
    world.environmentIntensity = dark ? 0.55 : 0.8; key.intensity = dark ? 2.1 : 2.4; rim.intensity = dark ? 2.6 : 0.8;
    floor.material.opacity = dark ? 0.5 : 0.2;
    acts.forEach((a) => a.s && cloud(a.s, dark));
  };
  themed.push(light); light(theme() === 'dark');

  // sizes: the shared renderer only ever grows, to the largest view
  let ratio = Math.min(devicePixelRatio, 2), GW = 0, GH = 0;
  const size = (a) => {
    a.w = a.view.clientWidth; a.h = a.view.clientHeight;
    const w = Math.round(a.w * ratio), h = Math.round(a.h * ratio);
    if (a.view.width !== w || a.view.height !== h) { a.view.width = w; a.view.height = h; }
    a.ctx.globalCompositeOperation = 'copy';
    if (w > GW || h > GH) { GW = Math.max(GW, w); GH = Math.max(GH, h); gl.setSize(GW, GH, false); }
  };
  const sizes = new ResizeObserver((list) => { list.forEach((e) => size(acts.find((a) => a.view === e.target))); request(); });
  acts.forEach((a) => { size(a); sizes.observe(a.view); });

  // on a slow device, trade sharpness for smooth motion
  let last = 0, slow = 0, count = 0;
  const pace = (t) => {
    const dt = t - last; last = t;
    if (dt > 0.25 || ratio <= 1) return;
    slow += dt;
    if (++count === 45) { if (slow / count > 0.036) { ratio = Math.max(1, ratio - 0.5); acts.forEach(size); } slow = count = 0; }
  };

  // pointer: the camera leans, the contact arm follows
  const want = { x: 0, y: 0 }, look = { x: 0, y: 0, on: false };
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { want.x = e.clientX / innerWidth * 2 - 1; want.y = e.clientY / innerHeight * 2 - 1; look.on = true; }, { passive: true });

  // where the robot stands inside its view, in px
  const title = document.querySelector('h1'), creds = document.querySelector('.creds');
  const place = (a) => {
    const { w, h } = a, W = innerWidth;
    if (compact.matches) return { x: w / 2, y: h * 0.51, w: w * 0.92, h: h * 0.82 };
    if (a.name === 'manipulator') { // between the name and the credentials, elbow in the gap between the two words
      const top = title.offsetTop + title.offsetHeight * 0.8, tall = creds.offsetTop + creds.offsetParent.offsetTop - top;
      return { x: w * 0.436, y: top + tall / 2, w: W * 0.56, h: tall * 1.04 };
    }
    return { x: w * (a.side === 'left' ? 0.44 : 0.56), y: h * 0.5, w: W * 0.47, h: h * 0.74 };
  };

  const tags = $$('.axis'), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  root.classList.add('gl');
  return (t) => {
    pace(t);
    look.x += (want.x - look.x) * 0.07; look.y += (want.y - look.y) * 0.07;
    const W = innerWidth, H = innerHeight, still = reduced.matches;
    let drawn = false, built = false;
    for (const a of acts) {
      const r = a.view.getBoundingClientRect(), seen = r.bottom > 0 && r.top < H && r.right > 0 && r.left < W && a.w > 0;
      if (!a.s) { // prepare the next robot just before it is needed, one per frame
        const near = r.bottom > -H * 0.5 && r.top < H * 1.6 && r.right > -W && r.left < W * 1.7;
        if (!seen && (!near || built)) continue;
        build(a); built = true;
      }
      if (!seen) continue;
      drawn = true;
      // the camera drifts around the robot as its section passes, or as its card is swiped
      const e = a.el.getBoundingClientRect(), s = a.s, b = place(a);
      const turn = compact.matches ? (e.left + e.width / 2 - W / 2) / W * 0.9 : -(clamp((H / 2 - e.top) / e.height) - 0.5) * 0.7;
      const fov = Math.tan(cam.fov * Math.PI / 360), ppu = Math.min(b.w / s.size[0], b.h / s.size[1]);
      const dir = p.copy(s.dir).normalize().applyAxisAngle(up, still ? 0 : turn - look.x * 0.16);
      if (!still) dir.y = Math.max(0.06, dir.y + look.y * 0.08);
      cam.position.copy(dir.normalize()).multiplyScalar(a.h / (2 * fov * ppu)).add(s.target);
      cam.lookAt(s.target);
      cam.aspect = a.w / a.h;
      cam.setViewOffset(a.w, a.h, a.w / 2 - b.x, a.h / 2 - b.y, a.w, a.h);
      s.update(still ? 1.2 : t, look);
      s.group.visible = true;
      if (s.cloud) s.cloud.uniforms.s.value = Math.max(2, ppu * 0.026) * ratio;
      const w = a.view.width, h = a.view.height;
      gl.setViewport(0, 0, w, h);
      gl.render(world, cam);
      a.ctx.drawImage(gl.domElement, 0, GH - h, w, h, 0, 0, w, h);
      s.group.visible = false;
      if (a.name === 'manipulator' && !compact.matches) s.arm.joints.forEach((j, i) => {
        j.getWorldPosition(p).project(cam);
        tags[i].style.transform = `translate(${((p.x + 1) / 2 * a.w).toFixed(1)}px, ${((1 - p.y) / 2 * a.h).toFixed(1)}px)`;
      });
    }
    return drawn || built;
  };
}
robots().then((s) => { stage = s; request(); }).catch((e) => { root.classList.add('no-gl'); console.warn('3D robots unavailable:', e.message); });
