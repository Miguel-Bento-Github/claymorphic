import { Clay, PALETTE, EM, glyph, drawing } from './clay.js';

const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let clay = null;

/* The two timelines */
const frame = $('#original iframe');
function show(era, jump) {
  root.dataset.era = era;
  for (const a of $$('nav a')) a.toggleAttribute('aria-current', a.hash === '#' + era);
  if (era === '2022') frame.src ||= frame.dataset.src;
  document.title = era === '2022' ? 'Claymorphism as we made it in 2022 | Dev24' : 'Claymorphic, from three CSS shadows to real clay | Dev24';
  if (clay) { clay.off = era === '2022'; clay.touch(); }
  if (jump) scrollTo({ top: 0, behavior: 'instant' });
}
for (const a of $$('a[href="#2022"], a[href="#2026"]')) a.addEventListener('click', (event) => {
  event.preventDefault();
  history.pushState(null, '', a.hash);
  show(a.hash.slice(1), true);
});
addEventListener('popstate', () => show(location.hash === '#2022' || location.hash === '#story' ? '2022' : '2026'));
show(root.dataset.era);
$('a[href="#story"]').addEventListener('click', (event) => { event.preventDefault(); $('#story').scrollIntoView(); });

/* 2022: the lump, line by line */
const LINES = [
  ['A pale grey square', 'background: #f4f4f4;'],
  ['Corners you can hold', 'border-radius: 3rem;'],
  ['A blue glow inside the bottom', 'inset 0 -8px 8px 2px rgba(95, 207, 233, .5)'],
  ['A second one, higher and lighter', 'inset 0 -16px 8px rgba(113, 213, 236, .5)'],
  ['And a hard grey shadow to the right', '8px 8px 4px #999'],
];
const DARK = ['inset 0 -8px 8px 2px rgba(3, 3, 3, .5)', 'inset 0 -16px 8px rgba(13, 13, 13, .5)', '8px 8px 4px rgba(0, 0, 0, .5)'];
const NONE = ['inset 0 0 0 0 #0000', 'inset 0 0 0 #0000', '0 0 0 #0000'];
const lines = LINES.map(([name, code], i) => {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.append(name, Object.assign(document.createElement('code'), { textContent: code }));
  b.onclick = () => build(i);
  li.append(b);
  $('#steps').append(li);
  return b;
});
function build(at) {
  lines.forEach((b, i) => { b.classList.toggle('in', i <= at); b.toggleAttribute('aria-current', i === at); });
  for (const half of $$('.half')) [...half.children].forEach((lump, black) => {
    lump.style.borderRadius = at >= 1 ? '3rem' : '0';
    lump.style.boxShadow = NONE.map((none, i) => (at >= i + 2 ? (black ? DARK[i] : LINES[i + 2][1]) : none)).join(', ');
  });
}
build(4);

const reel = $('.reel i');
const scrub = () => {
  $('.reel').style.setProperty('--t', $('#morph input').value / 1000);
  const v = getComputedStyle(reel).borderRadius;
  $('#morph output').textContent = 'border-radius: ' + v.replace(/(\d+\.\d)\d*/g, '$1');
};
$('#morph input').oninput = scrub;
scrub();

/* 2026 */
const spring = (at, k = 260, c = 15) => ({ at, to: at, v: 0, step(dt) {
  for (let i = 0; i < 4; i++) { this.v += ((this.to - this.at) * k - this.v * c) * (dt / 4); this.at += (this.v * dt) / 4; }
  if (calm.matches || (Math.abs(this.v) < 0.004 && Math.abs(this.to - this.at) < 0.001)) { this.at = this.to; this.v = 0; return false; }
  return true;
} });

async function start() {
  await document.fonts.load('800 100px "Baloo 2"');
  clay = new Clay($('#sheet canvas'));
  root.classList.add('gl');
  clay.off = root.dataset.era === '2022';
  Object.assign(window, { clay });
  const look = (fn) => { const job = (dt) => { let busy = false; for (const s of fn.springs) busy = s.step(dt || 1 / 60) || busy; return busy; }; return () => clay.run(job); };

  /* The title: eleven lumps in two rows */
  const NAME = [['C', 'flour'], ['l', 'bubblegum'], ['a', 'custard'], ['y', 'liquorice'], ['m', 'mint'], ['o', 'lilac'], ['r', 'flour'], ['p', 'coral'], ['h', 'custard'], ['i', 'liquorice'], ['c', 'bubblegum']];
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = '800 100px "Baloo 2"';
  const wide = (ch) => (measure.measureText(ch).width + 5) / 100;
  const lay = (letters, x, y, width, size, tight = 0.93) => {
    const total = letters.reduce((sum, [ch]) => sum + wide(ch) * tight, 0);
    let at = x - (total * size) / 2;
    return letters.map(([ch, c], i) => { const w = wide(ch) * tight * size; at += w; return { ch, c, i, x: at - w / 2, y, size }; });
  };
  const letter = (push, l, more) => push({ x: l.x, y: l.y, w: l.size * EM, h: l.size * EM, c: PALETTE[l.c], kind: glyph(clay, l.ch, more?.typed), z: l.size * 0.17, seed: l.i * 1.7 + 1, turn: Math.sin(l.i * 5.1 + 1) * 0.07, base: (l.i % 2) * 5, ...more });
  let landed = calm.matches ? 9 : 0;
  clay.stages.set('title', ({ x, y, w, h }, push) => {
    const small = w < 700;
    const run = (letters) => letters.reduce((sum, [ch]) => sum + wide(ch) * 0.93, 0);
    const rows = [NAME.slice(0, 4), NAME.slice(4)];
    const second = Math.min((w * (small ? 0.95 : 0.9)) / run(rows[1]), h * 0.58);
    const first = Math.min((w * (small ? 0.86 : 0.62)) / run(rows[0]), h * 0.72, second * 1.75);
    const all = [...lay(rows[0], x, y - h * (small ? 0.2 : 0.24), w, first), ...lay(rows[1], x, y + h * (small ? 0.2 : 0.23), w, second)];
    all.forEach((l, i) => {
      l.i = i;
      const t = Math.min(1, Math.max(0, landed * 1.9 - i * 0.075));
      if (t <= 0) return;
      const drop = t < 0.45 ? 1 - (t / 0.45) ** 2 : 0;
      const flat = t < 0.45 ? 0 : Math.sin(((t - 0.45) / 0.55) * Math.PI * 2.2) * 0.17 * (1 - (t - 0.45) / 0.55);
      const s = l.size * EM;
      letter(push, l, { y: l.y + s * flat * 0.3, w: s * (1 + drop * 0.35 + flat), h: s * (1 + drop * 0.35 - flat * 0.8), base: (i % 2) * 5 + drop * 160 });
    });
  });
  if (!landed) clay.run((dt) => { landed += Math.max(dt, 1 / 90); return landed < 1.1; });

  /* Thumbs */
  let thumb = null;
  const press = (x, y, mode, times) => {
    const size = innerWidth < 700 ? 62 : 74;
    const turn = -0.5 + Math.random() * 0.5;
    const seed = Math.random() * 9;
    let n = calm.matches ? 1 : times;
    const share = 1 / n;
    clay.run(() => { clay.stamp(x, y, size, 17 * share, turn, mode, seed); return --n > 0; });
  };
  const free = (event) => !event.target.closest('button, input, label, a, form, #lumps, [data-stage="creature"], [data-stage="film"]') && event.target.closest('#now');
  addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || event.button || !free(event)) return;
    thumb = { x: event.pageX, y: event.pageY };
    press(event.pageX, event.pageY, 0, 5);
  });
  addEventListener('pointermove', (event) => {
    if (!thumb) return;
    const far = Math.hypot(event.pageX - thumb.x, event.pageY - thumb.y);
    if (far < 13) return;
    getSelection()?.removeAllRanges();
    thumb = { x: event.pageX, y: event.pageY };
    clay.stamp(thumb.x, thumb.y, 58, 4.2, Math.random(), 1, 1);
  }, { passive: true });
  for (const end of ['pointerup', 'pointercancel', 'blur']) addEventListener(end, () => { thumb = null; });
  addEventListener('click', (event) => { if (event.pointerType === 'touch' && free(event)) press(event.pageX, event.pageY, 0, 5); });
  $('#now').addEventListener('selectstart', (event) => { if (thumb) event.preventDefault(); });
  $('#smooth').onclick = () => { let n = 26; clay.run(() => { clay.heal(n === 1 ? 0 : 0.84); return --n > 0; }); };

  /* Everything with data-press squashes under a finger */
  for (const el of $$('[data-press]')) {
    const s = spring(0, 420, 16);
    const set = (to) => { s.to = to; clay.run(job); };
    const job = (dt) => { const on = s.step(dt); (el.clay ||= { seed: Math.random() * 9 }).down = s.at; el.style.transform = `translateY(${s.at * 4}px) scale(${1 + s.at * 0.06}, ${1 - s.at * 0.12})`; return on; };
    el.addEventListener('pointerdown', () => set(1));
    el.addEventListener('keydown', (event) => { if (event.key === ' ' || event.key === 'Enter') set(1); });
    for (const end of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) el.addEventListener(end, () => set(0));
  }
  // CSS moves some parts itself; follow them until they are there.
  document.addEventListener('transitionrun', (event) => { if (!event.target.closest('#now')) return; let left = 0.6; clay.run((dt) => (left -= dt) > 0); });

  /* Typed letters */
  const COLOURS = ['flour', 'custard', 'liquorice', 'mint', 'lilac', 'bubblegum'];
  let typed = [];
  const write = () => {
    const chars = [...$('#words').value].filter((ch) => ch.trim());
    typed = chars.map((ch, i) => (typed[i]?.ch === ch ? typed[i] : { ch, c: COLOURS[i % COLOURS.length], s: Object.assign(spring(0.2, 330, 13), { to: 1 }) }));
    clay.run((dt) => { let busy = false; for (const l of typed) busy = l.s.step(dt) || busy; return busy; });
  };
  $('#words').addEventListener('input', write);
  write();
  clay.stages.set('words', ({ x, y, w, h }, push) => {
    if (!typed.length) return;
    const total = typed.reduce((sum, l) => sum + wide(l.ch) * 0.95, 0);
    const size = Math.min((w * 0.9) / total, h * 0.98);
    lay(typed.map((l) => [l.ch, l.c]), x, y, w, size, 0.95).forEach((l, i) => {
      const s = typed[i].s.at;
      letter(push, l, { typed: true, w: size * EM * (2 - s) ** 0.4 * Math.min(1, s * 1.6), h: size * EM * s, base: (i % 2) * 4 });
    });
  });

  /* The creature */
  const it = { colour: 'coral', eyes: 2, mood: 0.7, sprinkles: false, hat: 'horns' };
  const lean = spring(-6, 120, 8);
  const sag = spring(0, 210, 7.5);
  const mood = spring(0.7, 160, 14);
  const eyes = spring(2, 200, 14);
  const gaze = { x: spring(0.4, 90, 14), y: spring(0.2, 90, 14) };
  let blink = 0;
  const alive = [lean, sag, mood, eyes, gaze.x, gaze.y];
  const stir = look(Object.assign(() => {}, { springs: alive }));
  const creature = $('[data-stage="creature"]');
  clay.stages.set('creature', ({ x, y, w, h }, push) => {
    const u = Math.min(w / 100, h / 104);
    const a = (lean.at * Math.PI) / 180;
    const foot = y + 40 * u;
    const wideness = 1 + sag.at * 0.32;
    const tall = 1 - sag.at * 0.42;
    // Places on the body, measured from between its feet.
    const on = (px, py) => { const X = px * wideness * u; const Y = -py * tall * u; return { x: x + X * Math.cos(a) - Y * Math.sin(a), y: foot + X * Math.sin(a) + Y * Math.cos(a) }; };
    const c = PALETTE[it.colour];
    const finish = it.sprinkles ? 4 : 0;
    const dark = PALETTE.liquorice;
    const rope = (p1, bend, p2, thick, colour, base, z) => {
      const cx = (p1.x + p2.x) / 2; const cy = (p1.y + p2.y) / 2;
      const s = Math.max(Math.abs(p1.x - p2.x), Math.abs(p1.y - p2.y), Math.abs(bend.x - cx) * 2, Math.abs(bend.y - cy) * 2) + thick * 2;
      push({ x: cx, y: cy, w: s, h: s, kind: -2, rope: [p1.x - cx, p1.y - cy, bend.x - cx, bend.y - cy, p2.x - cx, p2.y - cy], thick, c: colour, finish: colour === c ? finish : 0, z, base, seed: 2 });
    };
    for (const side of [-1, 1]) {
      push({ x: x + side * 13 * u * wideness, y: foot + 1.5 * u, w: 19 * u, h: 12 * u, r: 6 * u, z: 5 * u, c: dark, seed: side + 3, turn: side * 0.1 });
      const up = mood.at * 9;
      rope(on(side * 21, 31), on(side * 37, 30 - up), on(side * (39 + sag.at * 5), 23 + up * 1.7), 4.4 * u, c, 3 * u, 6 * u);
    }
    const top = on(0, 71);
    if (it.hat === 'horns') for (const side of [-1, 1]) rope(on(side * 12, 62), on(side * 15, 77), on(side * 25, 80), 3.3 * u, PALETTE.flour, 1 * u, 5 * u);
    if (it.hat === 'flower' || it.hat === 'star') {
      rope(on(0, 62), on(-3, 72), on(1, 78), 2 * u, PALETTE.mint, 2 * u, 3.5 * u);
      const head = on(1, 84);
      push({ x: head.x, y: head.y, w: 25 * u, h: 25 * u * tall, kind: drawing(clay, it.hat), c: PALETTE[it.colour === 'custard' ? 'bubblegum' : 'custard'], z: 6 * u, base: 4 * u, turn: a * 1.6 + 0.2, seed: 5 });
      if (it.hat === 'flower') push({ x: head.x, y: head.y, w: 7 * u, h: 7 * u, r: 3.5 * u, m: 2, c: PALETTE.flour, z: 3 * u, base: 9 * u, seed: 6 });
    }
    const middle = on(0, 34);
    push({ x: middle.x, y: middle.y, w: 54 * u * wideness, h: 67 * u * tall, r: 26 * u, z: 17 * u, base: 2 * u, c, finish, turn: a, seed: 4 });
    const many = Math.max(1, eyes.at);
    const whole = it.eyes;
    const step = Math.min(15.5, 44 / whole);
    for (let i = 0; i < whole; i++) {
      const grown = Math.min(1, Math.max(0, many - i));
      const at = on((i - (whole - 1) / 2) * step, 48 + (whole > 2 ? Math.sin((i / (whole - 1)) * Math.PI) * 6 : 0));
      const size = (whole < 3 ? 15 : 13.5 - whole * 0.6) * u * (whole === 1 ? 1.35 : 1) * grown;
      if (size < 1) continue;
      if (blink) { push({ x: at.x, y: at.y, w: size * 0.8, h: 1.7 * u, r: u, z: 1.6 * u, base: 17 * u, c: dark, turn: a, seed: i }); continue; }
      push({ x: at.x, y: at.y, w: size, h: size, r: size / 2, m: 2, z: size * 0.36, base: 17.5 * u, c: PALETTE.flour, turn: a, seed: i });
      push({ x: at.x + gaze.x.at * size * 0.17, y: at.y + gaze.y.at * size * 0.17, w: size * 0.5, h: size * 0.5, r: size * 0.25, m: 2, z: size * 0.13, base: 17.5 * u + size * 0.32, c: dark, turn: a, seed: i + 7, finish: 1 });
    }
    const m = mood.at;
    rope(on(-9, 27 + m * 3), on(0, 27 - m * 9), on(9, 27 + m * 3), 1.7 * u, dark, 18 * u, 2.6 * u);
    for (const side of [-1, 1]) { const at = on(side * 17, 31 + m * 3); push({ x: at.x, y: at.y, w: 8 * u, h: 6 * u, r: 3 * u, m: 2, z: 1.8 * u, base: 16 * u, c: PALETTE[it.colour === 'bubblegum' ? 'coral' : 'bubblegum'], turn: a, seed: side + 8 }); }
    void top;
  });
  addEventListener('pointermove', (event) => {
    const r = creature.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const dx = event.clientX - (r.left + r.width / 2);
    const dy = event.clientY - (r.top + r.height * 0.4);
    const far = Math.max(140, Math.hypot(dx, dy));
    gaze.x.to = dx / far; gaze.y.to = dy / far;
    stir();
  }, { passive: true });
  setInterval(() => { const r = creature.getBoundingClientRect(); if (calm.matches || document.hidden || r.bottom < 0 || r.top > innerHeight) return; blink = 1; clay.touch(); setTimeout(() => { blink = 0; clay.touch(); }, 130); }, 3900);
  const bounce = (force) => { sag.v += force; stir(); };
  $('#board').addEventListener('input', (event) => {
    const { name, id, value, checked } = event.target;
    if (name === 'colour') { it.colour = value; bounce(1.5); }
    if (name === 'hat') { it.hat = value; $('.tabs').style.setProperty('--at', $$('[name=hat]').indexOf(event.target)); bounce(2.5); }
    if (id === 'mood') { mood.to = value / 100; $('.slide').style.setProperty('--v', (+value + 100) / 200); }
    if (id === 'sprinkles') { it.sprinkles = checked; bounce(1.5); }
    if (id === 'lean') { lean.to = +value; turnDial(); }
    stir(); clay.touch();
  });
  $('.slide').style.setProperty('--v', 0.85);
  const dial = $('.dial');
  const turnDial = () => dial.style.setProperty('--turn', $('#lean').value * 4.5 + 'deg');
  turnDial();
  // A dial follows the angle of the hand; the arrow keys still work on the input.
  $('#lean').addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const input = event.currentTarget;
    input.focus({ focusVisible: false });
    input.setPointerCapture(event.pointerId);
    const r = $('.dial i').getBoundingClientRect();
    const move = (e) => {
      const angle = (Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)) * 180) / Math.PI;
      input.value = Math.max(-30, Math.min(30, angle / 4.5));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    move(event);
    input.addEventListener('pointermove', move);
    input.addEventListener('lostpointercapture', () => input.removeEventListener('pointermove', move), { once: true });
  });
  for (const b of $$('[data-step]')) b.addEventListener('click', () => {
    it.eyes = Math.max(1, Math.min(6, it.eyes + +b.dataset.step));
    if (+b.dataset.step > 0) eyes.at = Math.min(eyes.at, it.eyes - 1);
    eyes.to = it.eyes;
    $('#eyes').textContent = it.eyes;
    bounce(1);
  });
  $('#squash').addEventListener('click', () => bounce(calm.matches ? 0 : 17));

  /* Stop motion */
  const ACTORS = [['ball', 'coral'], ['star', 'lilac'], ['heart', 'bubblegum'], ['flower', 'mint']];
  const film = { t: 0.16, frame: 0, play: !calm.matches, smooth: false };
  const pose = (t) => {
    const hop = Math.floor(t) % 4;
    const s = t % 1;
    const air = Math.max(0, Math.min(1, (s - 0.16) / 0.68));
    const up = 4 * air * (1 - air);
    const speed = air > 0 && air < 1 ? Math.abs(1 - 2 * air) : 0;
    const land = s < 0.16 ? Math.sin((s / 0.16) * Math.PI) : s > 0.84 ? Math.sin(((s - 0.84) / 0.16) * Math.PI) * 0.8 : 0;
    const actor = ACTORS[air < 0.5 ? hop : (hop + 1) % 4];
    return { name: actor[0], c: actor[1], up, tall: 1 + speed * 0.16 - land * 0.42, turn: air < 0.5 ? -air * 0.9 : (1 - air) * 0.9 };
  };
  clay.stages.set('film', ({ x, y, w, h }, push) => {
    const p = pose(film.t);
    const size = Math.min(w * 0.3, h * 0.46);
    const floor = y + h * 0.22;
    const wide_ = 1 / Math.sqrt(p.tall);
    push({ x, y: floor - p.up * h * 0.3 - size * 0.4 * p.tall + size * 0.05, w: size * wide_, h: size * p.tall, kind: drawing(clay, p.name), c: PALETTE[p.c], z: size * 0.24, base: 6, turn: p.turn, seed: 3 + (film.frame % 7) * 1.37 });
    // The last pictures of the hop, laid out on the table.
    const n = w < 700 ? 6 : 12;
    const cell = Math.min(96, (w * 0.98) / n);
    for (let i = 0; i < n; i++) {
      const f = Math.floor((film.t % 1) * n) === i;
      const q = pose(Math.floor(film.t) + (i + 0.5) / n);
      const s = cell * (f ? 0.86 : 0.62);
      push({ x: x + (i - (n - 1) / 2) * cell, y: y + h * 0.44 - q.up * cell * 0.34, w: s / Math.sqrt(q.tall), h: s * q.tall, kind: drawing(clay, q.name), c: PALETTE[f ? q.c : 'flour'], z: s * 0.22, base: 2, turn: q.turn, seed: i });
    }
  });
  const stage = $('[data-stage="film"]');
  let since = 0;
  const roll = (dt) => {
    if (!film.play) return false;
    const r = stage.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return 'idle';
    since += dt;
    if (!film.smooth && since < 1 / 12) return 'idle';
    film.t = (film.t + since * 0.95) % 4;
    since = 0;
    if (!film.smooth) film.frame++;
    return true;
  };
  $('#play').onclick = (event) => { film.play = !film.play; event.currentTarget.textContent = film.play ? 'Hold still' : 'Let it hop'; event.currentTarget.setAttribute('aria-pressed', film.play); if (film.play) clay.run(roll); };
  $('#rate').onclick = (event) => { film.smooth = !film.smooth; event.currentTarget.textContent = film.smooth ? 'Back to twelve' : 'Try it at sixty'; event.currentTarget.setAttribute('aria-pressed', film.smooth); };
  if (film.play) clay.run(roll); else $('#play').textContent = 'Let it hop';

  /* Lumps that stick */
  const box = $('#lumps');
  const handles = $$('button', box);
  const lumps = [['bubblegum', 0.27, 0.55, 0.155], ['custard', 0.52, 0.42, 0.18], ['grape', 0.76, 0.6, 0.13]].map(([c, x, y, r]) => ({ c, r, x: spring(x, 150, 15), y: spring(y, 150, 15) }));
  const settle = look(Object.assign(() => {}, { springs: lumps.flatMap((l) => [l.x, l.y]) }));
  clay.blobs = new Float32Array(24);
  clay.paints = new Float32Array(24);
  clay.stages.set('merge', ({ x, y, w, h }, push) => {
    const s = clay.dpr;
    const unit = Math.min(w * 0.62 + 110, h);
    lumps.forEach((l, i) => {
      const r = l.r * unit;
      clay.blobs.set([(l.x.at - 0.5) * w * s, (l.y.at - 0.5) * h * s, r * s, 0], i * 4);
      clay.paints.set(PALETTE[l.c], i * 4);
      Object.assign(handles[i].style, { width: r * 2 + 'px', height: r * 2 + 'px', transform: `translate(${l.x.at * w - r}px, ${l.y.at * h - r}px)` });
    });
    push({ x, y, w, h, kind: -3, c: PALETTE.flour, z: Math.min(72, unit * 0.13), seed: 2 });
  });
  handles.forEach((handle, i) => {
    const l = lumps[i];
    const put = (x, y) => { l.x.to = Math.max(0.1, Math.min(0.9, x)); l.y.to = Math.max(0.16, Math.min(0.84, y)); settle(); };
    handle.addEventListener('pointerdown', (event) => {
      handle.setPointerCapture(event.pointerId);
      const r = box.getBoundingClientRect();
      const dx = event.clientX - r.left - l.x.at * r.width;
      const dy = event.clientY - r.top - l.y.at * r.height;
      const move = (e) => put((e.clientX - r.left - dx) / r.width, (e.clientY - r.top - dy) / r.height);
      handle.addEventListener('pointermove', move);
      handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), { once: true });
    });
    handle.addEventListener('keydown', (event) => {
      const by = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[event.key];
      if (!by) return;
      event.preventDefault();
      put(l.x.to + by[0], l.y.to + by[1]);
    });
  });
  clay.touch();
}
start().catch((error) => { console.warn(error); root.classList.remove('gl'); clay = null; });
