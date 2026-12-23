// Draws page elements as a real surface. Every element with data-c, data-ground
// or data-stage becomes a piece in a height map, and one light shades the lot.
// The canvas is taller than the window and scrolls with the page, so words stay
// exactly on top of their shapes and nothing is redrawn while nothing changes.

const QUAD = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 a; // centre, half size
layout(location=2) in vec4 b; // turn, radius, height, base
layout(location=3) in vec4 c; // colour, finish
layout(location=4) in vec4 d; // kind or atlas layer, seed, extra, extra
layout(location=5) in vec4 e; // second colour, or rope control point and radius
layout(location=6) in vec4 f; // rope ends
uniform vec2 size;
out vec2 q; out vec2 page;
flat out vec4 A, B, C, D, E, F;
void main() {
  vec2 half_ = a.zw + 10.;
  q = corner * half_;
  float s = sin(b.x), k = cos(b.x);
  vec2 p = a.xy + vec2(k * q.x - s * q.y, s * q.x + k * q.y);
  page = p;
  A = a; B = b; C = c; D = d; E = e; F = f;
  gl_Position = vec4(p / size * 2. - 1., 0, 1);
}`;
const FULL = `#version 300 es
layout(location=0) in vec2 corner; out vec2 uv;
void main() { uv = corner * .5 + .5; gl_Position = vec4(corner, 0, 1); }`;

const FLOATS = 24;
const MAX = 700;
const ATLAS = 256;
const LAYERS = 72;

export class Relief {
  constructor({ canvas, shape, compose, shade, stamp, additive = false, margin = 0.15, uniforms, most = 5e6 }) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('no webgl2');
    Object.assign(this, { gl, canvas, additive, margin, uniforms, most, layers: new Map(), stages: new Map(), jobs: new Set(), top: 0, dirty: true, slow: 0, quality: 1 });
    this.programs = { shape: this.program(QUAD, shape), compose: this.program(FULL, compose), shade: this.program(FULL, shade), stamp: this.program(QUAD, stamp), copy: this.program(FULL, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D t; uniform vec2 shift; out vec4 o; void main() { vec2 p = uv + shift; o = (p.y < 0. || p.y > 1.) ? vec4(0) : texture(t, p); }`) };
    this.data = new Float32Array(MAX * FLOATS);
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.instances = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 6; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i + 1, 1);
    }
    this.atlas = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG16F, ATLAS, ATLAS, LAYERS);
    for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl['TEXTURE_' + k], gl[v]);
    addEventListener('resize', () => this.resize());
    addEventListener('scroll', () => this.wake(), { passive: true });
    new ResizeObserver(() => this.touch()).observe(document.body);
    canvas.addEventListener('webglcontextlost', () => document.documentElement.classList.remove('gl'));
    this.scan();
    this.resize();
  }

  program(vs, fs) {
    const { gl } = this;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const u = gl.getActiveUniform(p, i);
      at[u.name.replace('[0]', '')] = { at: gl.getUniformLocation(p, u.name), type: u.type, many: u.size > 1 };
    }
    return { p, at };
  }

  use({ p, at }, values) {
    const { gl } = this;
    gl.useProgram(p);
    let unit = 0;
    for (const [name, v] of Object.entries(values)) {
      const u = at[name];
      if (!u) continue;
      if (v instanceof WebGLTexture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(u.type === gl.SAMPLER_2D_ARRAY ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, v);
        gl.uniform1i(u.at, unit++);
      } else if (typeof v === 'number') gl.uniform1f(u.at, v);
      else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, v);
      else gl[`uniform${v.length}fv`](u.at, v);
    }
  }

  target(w, h, formats, mips) {
    const { gl } = this;
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const tex = formats.map((format, i) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, format, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      return t;
    });
    gl.drawBuffers(formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { fb, tex, free: () => { tex.forEach((t) => gl.deleteTexture(t)); gl.deleteFramebuffer(fb); } };
  }

  resize() {
    const { gl, canvas } = this;
    const w = document.documentElement.clientWidth;
    // Phones change the window height while their address bar hides.
    if (this.w === w && Math.abs(innerHeight - this.view) < 120 && !this.requality) return this.touch();
    this.requality = false;
    this.view = innerHeight;
    this.w = w;
    this.h = Math.round(innerHeight * (1 + this.margin * 2));
    const most = innerWidth < 800 ? 2.6e6 : this.most;
    this.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(most / (this.w * this.h))) * this.quality;
    canvas.width = Math.round(this.w * this.dpr);
    canvas.height = Math.round(this.h * this.dpr);
    canvas.style.width = this.w + 'px';
    canvas.style.height = this.h + 'px';
    for (const t of [this.shapes, this.surface, this.dents, this.spare]) t?.free();
    const W = canvas.width;
    const H = canvas.height;
    this.shapes = this.target(W, H, [gl.RGBA16F, gl.RGBA16F], true);
    this.surface = this.target(W, H, [gl.RGBA16F], true);
    this.dents = this.target(W, H, [gl.R16F]);
    this.spare = this.target(W, H, [gl.R16F]);
    this.touch();
  }

  scan() {
    this.items = [...document.querySelectorAll('[data-c], [data-ground], [data-stage]')];
    this.touch();
  }

  // A drawing or a glyph as an inflated shape, made the first time it is used.
  layer(key, draw) {
    const known = this.layers.get(key);
    if (known !== undefined) return known;
    let index = this.layers.size;
    if (index >= LAYERS) {
      const [oldest] = [...this.layers.keys()].filter((k) => k.startsWith('typed:'));
      index = this.layers.get(oldest) ?? LAYERS - 1;
      this.layers.delete(oldest);
    }
    this.layers.set(key, index);
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, index, ATLAS, ATLAS, 1, gl.RG, gl.FLOAT, inflate(draw));
    return index;
  }

  push(p) {
    if (this.count >= MAX) return;
    const s = this.dpr;
    const x = p.x * s;
    const y = (p.y - this.top) * s;
    const w = (p.w / 2) * s;
    const h = (p.h / 2) * s;
    const reach = Math.max(w, h) * 1.5 + 80 * s;
    if (y + reach < 0 || y - reach > this.canvas.height) return;
    const c2 = p.rope ? [p.rope[2] * s, p.rope[3] * s, p.thick * s, 0] : [...(p.c2 || p.c), 0];
    const rope = p.rope ? [p.rope[0] * s, p.rope[1] * s, p.rope[4] * s, p.rope[5] * s] : [0, 0, 0, 0];
    this.data.set([x, y, w, h, p.turn || 0, (p.r ?? 20) * s, (p.z ?? 14) * s, (p.base || 0) * s, ...p.c, p.finish || 0, p.kind ?? -1, p.seed || 0, p.m || 0, p.n || 0, ...c2, ...rope], this.count++ * FLOATS);
  }

  touch() { this.dirty = true; this.wake(); }

  wake() { this.frame ||= requestAnimationFrame((t) => this.tick(t)); }

  // A job runs every frame until it returns false.
  run(job) { this.jobs.add(job); this.wake(); return () => this.jobs.delete(job); }

  tick(now) {
    this.frame = 0;
    if (this.off) { this.last = 0; return; }
    const gap = now - (this.last || now);
    const dt = Math.min(0.05, gap / 1000);
    this.last = now;
    for (const job of [...this.jobs]) {
      const go = job(dt, now);
      if (go === false) this.jobs.delete(job);
      if (go !== 'idle') this.dirty = true;
    }
    const want = Math.max(0, Math.round(scrollY - innerHeight * this.margin));
    const far = Math.abs(want - this.top) > innerHeight * this.margin * 0.6;
    if (far || this.dirty || this.follow) {
      this.render(want, now);
      this.dirty = false;
      if (gap > 40 && gap < 200 && now > 4000) this.slow++; else this.slow = Math.max(0, this.slow - 0.5);
      if (this.slow > 24 && this.quality > 0.5) { this.slow = 0; this.quality *= 0.8; this.requality = true; this.resize(); }
    }
    if (this.jobs.size) this.wake(); else this.last = 0;
  }

  full(target) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  render(top, now) {
    const { gl, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    gl.viewport(0, 0, W, H);
    gl.bindVertexArray(this.vao);
    if (top !== this.top) {
      gl.disable(gl.BLEND);
      this.use(this.programs.copy, { t: this.dents.tex[0], shift: [0, Math.round((top - this.top) * this.dpr) / H] });
      this.full(this.spare.fb);
      [this.dents, this.spare] = [this.spare, this.dents];
      this.top = top;
      canvas.style.transform = `translateY(${top}px)`;
    }

    this.count = 0;
    const y0 = scrollY;
    for (const el of this.items) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom + y0 < top - 90 || r.top + y0 > top + this.h + 90) continue;
      const box = { x: r.left + r.width / 2, y: r.top + y0 + r.height / 2, w: r.width, h: r.height };
      if (el.dataset.stage) this.stages.get(el.dataset.stage)?.(box, (p) => this.push(p), now);
      else this.piece(el, box);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS);

    const extra = this.uniforms(now);
    const base = { size: [W, H], dpr: this.dpr, atlas: this.atlas, top: top * this.dpr, ...extra };
    gl.enable(gl.BLEND);
    if (this.additive) gl.blendFunc(gl.ONE, gl.ONE); else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shapes.fb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.use(this.programs.shape, base);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.shapes.tex[1]);
    gl.generateMipmap(gl.TEXTURE_2D);

    this.use(this.programs.compose, { ...base, heights: this.shapes.tex[0], dents: this.dents.tex[0] });
    this.full(this.surface.fb);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.surface.tex[0]);
    gl.generateMipmap(gl.TEXTURE_2D);

    this.use(this.programs.shade, { ...base, surface: this.surface.tex[0], colours: this.shapes.tex[1] });
    this.full(null);
  }

  // Presses something into the dents. x and y are places on the page.
  stamp(x, y, size, depth, turn = 0, mode = 0, seed = 1) {
    const { gl } = this;
    this.count = 0;
    this.push({ x, y, w: size, h: size * 1.25, turn, z: depth, m: mode, seed, c: [0, 0, 0] });
    if (!this.count) return;
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, FLOATS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.use(this.programs.stamp, { size: [this.canvas.width, this.canvas.height], dpr: this.dpr });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.dents.fb);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    gl.disable(gl.BLEND);
    this.touch();
  }

  // Multiplies every dent by keep.
  heal(keep) {
    const { gl } = this;
    gl.disable(gl.BLEND);
    this.use(this.programs.copy, { t: this.dents.tex[0], shift: [0, 0] });
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, keep);
    gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.full(this.dents.fb);
    gl.disable(gl.BLEND);
    this.touch();
  }
}

// Turns a drawing into a cushion by solving the shape a rubber sheet takes when
// its outline is held down and air is blown under it. Red is the height squared
// (0 to 1), green the distance to the outline in drawing widths.
function inflate(draw) {
  const N = ATLAS * 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.scale(N, N);
  draw(g);
  const pixels = g.getImageData(0, 0, N, N).data;
  const mask = new Uint8Array(N * N);
  for (let i = 0; i < mask.length; i++) mask[i] = pixels[i * 4 + 3] > 127 ? 1 : 0;

  let u = null;
  let n = 16;
  while (n <= ATLAS) {
    const step = N / n;
    const m = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) m[y * n + x] = mask[Math.floor((y + 0.5) * step) * N + Math.floor((x + 0.5) * step)];
    const next = new Float32Array(n * n);
    if (u) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) next[y * n + x] = u[(y >> 1) * (n / 2) + (x >> 1)];
    u = next;
    const push = (4 / n) * (1 / n);
    for (let k = 0; k < 36; k++) for (let y = 1; y < n - 1; y++) for (let x = 1 + ((y + k) & 1); x < n - 1; x += 2) {
      const i = y * n + x;
      u[i] = m[i] ? u[i] + 1.5 * ((u[i - 1] + u[i + 1] + u[i - n] + u[i + n] + push) / 4 - u[i]) : 0;
    }
    n *= 2;
  }
  let most = 1e-9;
  for (const v of u) if (v > most) most = v;

  const inside = distances(mask, N, 0);
  const outside = distances(mask, N, 1);
  const out = new Float32Array(ATLAS * ATLAS * 2);
  for (let y = 0; y < ATLAS; y++) for (let x = 0; x < ATLAS; x++) {
    const i = y * ATLAS + x;
    let d = 0;
    for (const j of [0, 1, N, N + 1]) {
      const k = y * 2 * N + x * 2 + j;
      d += mask[k] ? 0.5 - Math.sqrt(inside[k]) : Math.sqrt(outside[k]) - 0.5;
    }
    out[i * 2] = Math.max(0, u[i]) / most;
    out[i * 2 + 1] = d / 4 / N;
  }
  return out;
}

// Squared distance from every cell to the nearest cell whose mask equals to.
function distances(mask, n, to) {
  const f = new Float64Array(n * n);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] === to ? 0 : 1e9;
  const line = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const pass = (start, stride) => {
    for (let i = 0; i < n; i++) line[i] = f[start + i * stride];
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let i = 1; i < n; i++) {
      let s;
      while ((s = (line[i] + i * i - line[v[k]] - v[k] * v[k]) / (2 * i - 2 * v[k])) <= z[k]) k--;
      v[++k] = i; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let i = 0; i < n; i++) {
      while (z[k + 1] < i) k++;
      f[start + i * stride] = (i - v[k]) ** 2 + line[v[k]];
    }
  };
  for (let x = 0; x < n; x++) pass(x, n);
  for (let y = 0; y < n; y++) pass(y * n, 1);
  return f;
}

export const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
