// The clay itself: what a piece looks like as a height map, and how light falls on it.
import { Relief, rgb } from './relief.js';

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(.1031, .1030) + .07); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 41.7)); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
const mat2 R = mat2(.8, .6, -.6, .8);
float fbm(vec2 p) { return noise(p) * .52 + noise(R * p * 2.1 + 7.) * .29 + noise(R * R * p * 4.3 + 3.) * .19; }
// The ridges of one fingertip: arches that bend around a core.
float ridges(vec2 p, float seed) {
  vec2 w = p + vec2(noise(p * .055 + seed) - .5, noise(p * .055 + seed + 9.) - .5) * 13.;
  float d = length(vec2(w.x, w.y * (w.y > 0. ? .62 : 1.)) + vec2(0, 3));
  float s = sin(d * 1.62);
  return s * (.7 + .3 * noise(p * .4 + seed));
}`;

const shape = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 q, page;
flat in vec4 A, B, C, D, E, F;
uniform sampler2DArray atlas;
uniform float dpr, boil;
uniform vec4 blobs[6];
uniform vec4 paints[6];
layout(location=0) out vec4 height;
layout(location=1) out vec4 colour;
${NOISE}
float segment(vec2 p, vec2 a, vec2 c, vec2 b, out float along) {
  // Close enough to a quadratic curve for a rolled string of clay.
  float best = 1e9; along = 0.; vec2 last = a;
  for (int i = 1; i <= 18; i++) {
    float t = float(i) / 18.;
    vec2 now = mix(mix(a, c, t), mix(c, b, t), t);
    vec2 pa = p - last, ba = now - last;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
    float d = length(pa - ba * h);
    if (d < best) { best = d; along = t; }
    last = now;
  }
  return best;
}
void main() {
  float seed = D.y + boil;
  vec2 css = q / dpr;
  float H = B.z, base = B.w, finish = C.w, radius = max(B.y, .5);
  int kind = int(D.x);
  float drawn = min(A.z, A.w) / dpr;
  bool plain = finish > 4.5;
  // Nothing rolled by hand has a straight edge.
  float loose = finish == 6. ? 0. : min(1.9, drawn * .035);
  vec2 p = q + (vec2(noise(css * .035 + seed * 7.), noise(css * .035 + seed * 7. + 31.)) - .5) * 2. * loose * dpr;
  float d, h;
  vec3 paint = C.rgb;
  if (kind >= 0) {
    vec2 uv = p / (A.zw * 2.) + .5;
    vec2 s = texture(atlas, vec3(uv, float(kind))).rg;
    d = s.g * A.z * 2.;
    h = H * sqrt(max(s.r, 0.));
    if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) discard;
  } else if (kind == -2) {
    float along;
    d = segment(p, F.xy, E.xy, F.zw, along) - E.z;
    h = H * sqrt(max(0., 1. - pow(clamp(d / E.z + 1., 0., 1.), 2.)));
  } else if (kind == -3) {
    // Lumps that stick to each other.
    float k = 34. * dpr, sum = 0.; d = 1e9; vec3 mixed = vec3(0); float total = 0.;
    for (int i = 0; i < 6; i++) {
      if (blobs[i].z <= 0.) continue;
      float di = length(p - blobs[i].xy) - blobs[i].z;
      sum += exp(-di / k * 2.6);
      float w = exp(-di / (13. * dpr) + (noise(css * .03 + float(i) * 9.) - .5) * 3.4);
      mixed += paints[i].rgb * w; total += w;
    }
    d = -log(sum) * k / 2.6;
    paint = mixed / total;
    h = H * sqrt(max(0., 1. - pow(1. - clamp(-d / (62. * dpr), 0., 1.), 2.2)));
  } else if (kind == -4) {
    // The rolled sheet a section lies on, with a soft lip along its top.
    float y = p.y + A.w + (noise(vec2(css.x * .006, seed)) - .5) * 26. * dpr + (noise(vec2(css.x * .03, seed + 5.)) - .5) * 5. * dpr;
    d = -y;
    float t = clamp(y / (15. * dpr), 0., 1.);
    h = H * sqrt(1. - (1. - t) * (1. - t)) * mix(1., .0, smoothstep(10. * dpr, 210. * dpr, y));
  } else {
    // A cushion whose corner radius is also how far its edge rolls over.
    float r = min(radius, min(A.z, A.w));
    vec2 k = max(abs(p) - (A.zw - r), 0.) / r;
    float n = D.z > 0. ? D.z : 2.35;
    float L = pow(pow(k.x, n) + pow(k.y, n), 1. / n);
    d = (L - 1.) * r;
    h = H * pow(max(0., 1. - pow(min(L, 1.), 2.2)), .5);
    // Hands leave the middle a little higher than the rim.
    if (H > 0.) h *= 1. - mix(.05, .27, clamp(H / min(A.z, A.w), 0., 1.)) * dot(p / A.zw, p / A.zw);
  }
  float cover = clamp(.5 - d, 0., 1.);
  if (cover <= 0.) discard;

  float gloss = 0., unlit = 0.;
  if (!plain || finish > 6.5) {
    float body = clamp(-d / (6. * dpr), 0., 1.) * dpr;
    float scale = finish == 7. ? 0. : finish == 1. ? .16 : 1.;
    if (kind == -4) h += (fbm(css * .008 + seed) - .5) * 8. * dpr + (fbm(css * .06 + seed) - .5) * .8 * dpr;
    else h += (fbm(css * .045 + seed * 3.) - .5) * 3.6 * body * scale * min(1., drawn / 26.);
    // Old fingerprints, scattered and half rubbed out.
    float cell = kind == -4 ? 190. : 62.;
    vec2 g = floor(css / cell);
    if (scale > .5) for (int i = 0; i < 4; i++) {
      vec2 o = g + vec2(i & 1, i >> 1) - step(fract(css / cell), vec2(.5));
      vec2 r = hash2(o + seed * 13.);
      vec2 at = css - (o + .2 + r * .6) * cell;
      float turn = r.x * 6.28;
      at = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * at;
      float zone = 1. - smoothstep(9., 25., length(at * vec2(1.15, .82)));
      zone *= smoothstep(.3, .62, noise(at * .09 + r * 50.)) * step(.28, r.y);
      if (zone > 0.) h += ridges(at, r.x * 40.) * .3 * zone * body * (kind == -4 ? .8 : 1.);
    }
    h += (hash(floor(css * 1.6 + seed * 91.)) - .5) * .16 * body * scale;
    paint *= 1. + (fbm(css * .02 + seed * 5.) - .5) * .13 * scale;

    if (finish == 1.) gloss = 1.;
    else if (finish == 2.) { // fired earth
      h += (noise(css * 1.1) - .5) * 1.05 * body + (noise(css * .35 + 9.) - .5) * .9 * body;
      float throwing = sin(length(css * vec2(.5, 1.)) * .9 + noise(css * .05) * 3.);
      h += throwing * .28 * body;
      paint *= .86 + .3 * noise(css * .5 + seed);
      paint = mix(paint, paint * vec3(.62, .5, .45), smoothstep(.66, .78, noise(css * 1.4 + 40.)) * .6);
      gloss = -1.;
    } else if (finish == 3.) { // two colours folded together
      vec2 w = css * .021 + seed;
      w += vec2(fbm(w * 1.4), fbm(w * 1.4 + 8.)) * 2.7;
      float band = sin((w.x + w.y * .7) * 6.5 + fbm(w * 2.) * 5.);
      paint = mix(paint, E.rgb, smoothstep(-.12, .12, band));
      h += band * .22 * body;
    } else if (finish == 4.) { // sprinkled
      vec2 cellf = css / 8.5, gi = floor(cellf);
      for (int i = 0; i < 9; i++) {
        vec2 o = gi + vec2(i % 3 - 1, i / 3 - 1);
        vec2 r = hash2(o + seed * 3.);
        vec2 at = (cellf - o - .15 - r * .7) * 8.5;
        float t = r.y * 6.28; at = mat2(cos(t), -sin(t), sin(t), cos(t)) * at;
        float bit = length(vec2(max(abs(at.x) - 1.9 * r.x, 0.), at.y)) - (.7 + .9 * fract(r.x * 7.));
        if (r.y < .3) continue;
        float on = 1. - smoothstep(-.25, .25, bit);
        float pick = fract(r.x * 17.);
        vec3 dot_ = pick < .25 ? vec3(.02, .02, .03) : pick < .5 ? vec3(1., .63, .14) : pick < .75 ? vec3(1., .2, .1) : vec3(.95);
        paint = mix(paint, dot_, on);
        h += on * .45 * body;
      }
    }
  }
  if (finish == 5.) unlit = 1.;
  if (finish == 6.) { // the height map, drawn like a hiking map
    float level = h / max(H, 1.);
    float lines = abs(fract(level * 8.) - .5);
    float fine = fwidth(level * 8.);
    paint = mix(vec3(.05, .03, .16), vec3(.92, .9, 1.), level * level);
    paint = mix(paint, vec3(1., .19, .1), (1. - smoothstep(fine * .6, fine * 1.8, .5 - lines)) * step(.03, level));
    unlit = 1.;
  }
  height = vec4(base + h, gloss * cover, unlit, cover);
  colour = vec4(paint, cover);
}`;

const compose = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D heights, dents; out vec4 o;
void main() { vec4 h = texture(heights, uv); o = vec4(h.r - texture(dents, uv).r * (1. - h.b), h.g, h.b, 1); }`;

const stamp = `#version 300 es
precision highp float;
in vec2 q; flat in vec4 A, B, D; uniform float dpr; out vec4 o;
${NOISE}
void main() {
  vec2 css = q / dpr;
  float size = A.z / dpr;
  vec2 p = css / size * vec2(1., .8);
  float r = length(p + (vec2(noise(css * .07 + D.y), noise(css * .07 + D.y + 5.)) - .5) * .16) * 1.55;
  // The clay that is pushed away comes up around the thumb.
  float dip = exp(-pow(r, 3.) * 1.5);
  float rim = exp(-pow((r - 1.28) * 4.2, 2.)) * .2;
  float skin = D.z < .5 ? ridges(css, D.y) * .062 * exp(-pow(r * .92, 4.)) : 0.;
  o = vec4((dip - rim - skin) * B.z, 0, 0, 0);
}`;

const shade = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D surface, colours; uniform vec2 size; uniform float dpr, top; out vec4 o;
${NOISE}
float H(vec2 p) { return textureLod(surface, p / size, 0.).r; }
vec4 soft(sampler2D t, vec2 p, float lod) {
  float r = exp2(lod) * .5;
  return (textureLod(t, (p + vec2(-r, -r * .4)) / size, lod) + textureLod(t, (p + vec2(r * .4, -r)) / size, lod) + textureLod(t, (p + vec2(r, r * .4)) / size, lod) + textureLod(t, (p + vec2(-r * .4, r)) / size, lod)) * .25;
}
void main() {
  vec2 p = vec2(uv.x, 1. - uv.y) * size;
  vec4 s = textureLod(surface, p / size, 0.);
  vec3 a = textureLod(colours, p / size, 0.).rgb;
  float h = s.r, gloss = s.g;
  float e = 1.;
  vec2 slope = vec2(H(p + vec2(e, 0)) - H(p - vec2(e, 0)), H(p + vec2(0, e)) - H(p - vec2(0, e))) / (2. * e);
  slope *= min(1., 3.2 / max(length(slope), 1e-4));
  vec3 n = normalize(vec3(-slope, 1.));
  vec3 L = normalize(vec3(-.5, -.72, .74));
  vec3 V = vec3(0, 0, 1);

  // Walk towards the lamp and see what stands in the way.
  vec2 way = normalize(L.xy);
  float climb = L.z / length(L.xy);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float block = 0.;
  for (int i = 0; i < 24; i++) {
    float f = (float(i) + grain) / 24.;
    float t = (1.5 + 92. * f * f) * dpr;
    float over = H(p + way * t) - (h + t * climb);
    block = max(block, over / (t * .3 + 2.5 * dpr));
  }
  float shadow = 1. - smoothstep(0., 1., block * 1.25);

  float near = soft(surface, p, 3. + log2(dpr)).r, wide = soft(surface, p, 5. + log2(dpr)).r;
  float ao = exp(-max(near - h, 0.) / dpr * .105) * exp(-max(wide - h, 0.) / dpr * .034);
  float raised = clamp((h - near) / dpr * .05, 0., .3);
  vec3 bounce = soft(colours, p + slope * 16. * dpr, 5. + log2(dpr)).rgb;

  float nl = dot(n, L);
  float lit = clamp((nl + .22) / 1.22, 0., 1.);
  lit *= mix(shadow, 1., .06);
  // Light goes a little way in, so the shaded side keeps its colour.
  vec3 deep = pow(a, vec3(1.45));
  vec3 sky = mix(vec3(.62, .66, .86), vec3(1., .98, 1.), n.y * -.5 + .5);
  vec3 col = a * lit * vec3(1.3, 1.22, 1.1) * .84;
  col += mix(deep, a, .45) * sky * ao * (.37 + raised);
  col += deep * bounce * (1. - ao * .55) * .34;
  col += deep * smoothstep(.55, 0., abs(nl - .05)) * shadow * .16;

  vec3 hv = normalize(L + V);
  float nh = max(dot(n, hv), 0.);
  float rough = gloss < -.5 ? 0. : 1.;
  col += pow(nh, 22.) * .075 * shadow * rough * (1. - max(gloss, 0.));
  if (gloss > .02) {
    vec3 r = reflect(-V, n);
    // A window with four panes, because glaze always shows you the room.
    vec2 w = (r.xy / max(r.z + .55, .12) - vec2(-.62, -.84)) * mat2(.96, .2, -.2, .96);
    vec2 pane = smoothstep(.34, .29, abs(w)) * smoothstep(.012, .035, abs(w));
    float fres = .045 + .75 * pow(1. - max(n.z, 0.), 4.);
    col = mix(col, col * 1.06 + pane.x * pane.y * .85 + fres * vec3(.75, .82, 1.) * smoothstep(-.2, .9, -r.y + .2) * .6 + pow(nh, 260.) * 1.2, gloss);
  }
  col = mix(col, a, s.b);
  col = col / (1. + max(col - .82, 0.) * .75);
  o = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)) + (hash(gl_FragCoord.xy) - .5) / 200., 1);
}`;

export const PALETTE = Object.fromEntries(Object.entries({
  flour: '#f1eeea', liquorice: '#2b2a33', bubblegum: '#ff8fb3', custard: '#ffd166', mint: '#7be0c4', lilac: '#b79bff', coral: '#ff7a5c', sky: '#81baf4', grape: '#4a2470', terracotta: '#c9734a',
}).map(([k, v]) => [k, rgb(v)]));
export const FINISH = { plasticine: 0, glazed: 1, terracotta: 2, marbled: 3, sprinkled: 4, flat: 5, map: 6, smooth: 7 };

const FONT = '800 100px "Baloo 2"';
// Where a letter sits inside its square drawing. The page uses the same numbers.
export const EM = 1.42;
export function glyph(relief, text, typed) {
  return relief.layer((typed ? 'typed:' : 'glyph:') + text, (g) => {
    g.scale(1 / 100 / EM, 1 / 100 / EM);
    g.font = FONT;
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = 5;
    g.fillText(text, 50 * EM, 71 * EM);
    g.strokeText(text, 50 * EM, 71 * EM);
  });
}
const poly = (points) => (g) => { g.lineJoin = 'round'; g.lineWidth = 0.09; g.beginPath(); points.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill(); g.stroke(); };
export const DRAWINGS = {
  star: poly(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.215 : 0.41; const t = (i / 10) * Math.PI * 2 - Math.PI / 2; return [0.5 + Math.cos(t) * r, 0.53 + Math.sin(t) * r]; })),
  heart: (g) => { g.beginPath(); g.moveTo(0.5, 0.9); g.bezierCurveTo(-0.06, 0.52, 0.08, 0.1, 0.32, 0.12); g.bezierCurveTo(0.42, 0.12, 0.48, 0.19, 0.5, 0.26); g.bezierCurveTo(0.52, 0.19, 0.58, 0.12, 0.68, 0.12); g.bezierCurveTo(0.92, 0.1, 1.06, 0.52, 0.5, 0.9); g.fill(); },
  moon: (g) => { g.beginPath(); g.arc(0.5, 0.5, 0.41, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0.72, 0.36, 0.33, 0, 7); g.fill(); },
  flower: (g) => { for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2 + 0.3; g.beginPath(); g.arc(0.5 + Math.cos(t) * 0.245, 0.5 + Math.sin(t) * 0.245, 0.175, 0, 7); g.fill(); } g.fillRect(0.35, 0.35, 0.3, 0.3); },
  cloud: (g) => { for (const [x, y, r] of [[0.27, 0.58, 0.18], [0.45, 0.42, 0.22], [0.66, 0.46, 0.18], [0.77, 0.61, 0.15]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.fillRect(0.27, 0.55, 0.5, 0.21); },
  drop: (g) => { g.beginPath(); g.moveTo(0.5, 0.05); g.bezierCurveTo(0.58, 0.3, 0.85, 0.44, 0.85, 0.63); g.bezierCurveTo(0.85, 0.84, 0.69, 0.95, 0.5, 0.95); g.bezierCurveTo(0.31, 0.95, 0.15, 0.84, 0.15, 0.63); g.bezierCurveTo(0.15, 0.44, 0.42, 0.3, 0.5, 0.05); g.fill(); },
  ball: (g) => { g.beginPath(); g.arc(0.5, 0.5, 0.4, 0, 7); g.fill(); },
  tick: (g) => { g.lineCap = g.lineJoin = 'round'; g.lineWidth = 0.23; g.beginPath(); g.moveTo(0.2, 0.55); g.lineTo(0.42, 0.75); g.lineTo(0.8, 0.27); g.stroke(); },
};
export const drawing = (relief, name) => relief.layer(name, DRAWINGS[name]);

export class Clay extends Relief {
  constructor(canvas) {
    super({ canvas, shape, compose, shade, stamp, most: 3.8e6, uniforms: () => ({ boil: this.boil || 0, blobs: this.blobs || new Float32Array(24), paints: this.paints || new Float32Array(24) }) });
  }

  piece(el, { x, y, w, h }) {
    const { dataset } = el;
    if (dataset.ground) {
      this.push({ x, y: y + (dataset.seed === '1' ? -40 : 20), w: w + 60, h: h + (dataset.seed === '1' ? 160 : 40), kind: -4, c: PALETTE[dataset.ground], z: 11, seed: +dataset.seed || 1 });
      return;
    }
    const p = el.clay ||= { seed: Math.random() * 9 };
    const flat = Math.min(el.offsetWidth, el.offsetHeight);
    this.push({
      x, y, w, h,
      c: PALETTE[dataset.c],
      c2: PALETTE[dataset.c2],
      finish: FINISH[dataset.finish] || 0,
      kind: dataset.draw ? drawing(this, dataset.draw) : -1,
      r: 'round' in dataset ? 999 : +dataset.r || flat * 0.42,
      m: 'round' in dataset ? 2 : 0,
      z: (+dataset.z || flat * 0.27) * (1 - (p.down || 0) * 0.55),
      base: +dataset.base || 0,
      seed: p.seed,
      turn: p.turn,
    });
  }
}
