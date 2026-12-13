// Draws one wallpaper shader into a canvas with WebGL. The same wallpaper files and the same
// uniforms as the Android app (see the "Shader reference" in the README), so every wallpaper
// in catalog/ works on both.
(function () {
  const TIME_WRAP = 14400;
  const VERTEX = 'attribute vec2 a_pos; void main(){ gl_Position = vec4(a_pos, 0., 1.); }';
  const FALLBACK = 'void main(){ gl_FragColor = vec4(.04, .04, .06, 1.); }';
  const NO_TAPS = new Float32Array([0, 0, 99, 0, 0, 0, 99, 0, 0, 0, 99, 0, 0, 0, 99, 0]);

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255);

  /** A wallpaper definition with the user's changes applied. */
  function customized(def, custom) {
    const c = Object.assign({ touch: true, speed: 1, quality: 1, brightness: 1, contrast: 1, saturation: 1, vignette: 0, hue: 0, colors: [], params: {} }, custom || {});
    const base = def.colors && def.colors.length ? def.colors : ['#000000', '#ffffff'];
    const colors = [0, 1, 2, 3].map((i) => c.colors[i] || base[i % base.length]);
    const params = Object.assign({}, def.parameters || {});
    for (const k of Object.keys(c.params || {})) if (k in params) params[k] = c.params[k];
    return {
      id: def.id, shader: def.shaderText, colors, params, touch: c.touch !== false,
      speed: (def.speed ?? 1) * c.speed,
      scale: Math.min(1, Math.max(0.2, (def.renderScale ?? 1) * c.quality)),
      adjust: [c.brightness, c.contrast, c.saturation, c.vignette],
      hue: (c.hue || 0) * Math.PI / 180,
    };
  }

  class Engine {
    constructor(canvas, header, footer) {
      this.canvas = canvas;
      this.header = header;
      this.footer = footer;
      this.fps = 60;
      this.speed = 1;
      this.paused = false;      // stop drawing completely
      this.frozen = false;      // keep the picture, stop the animation
      this.touchEnabled = true; // the app-wide switch
      this.scaleMultiplier = 1;
      this.dim = 0;             // app-wide dimming, 0 none .. 1 black
      this.frames = 0;
      this.error = null;
      this.time = 0;
      this.touch = { x: 0.5, y: 0.5, presence: 0, down: false, lastMove: 0, tapX: -9, tapY: -9 };
      this.taps = new Float32Array(NO_TAPS);
      this.tapIndex = 0;
      this.def = null;
      this.program = null;
      this.uniforms = {};
      this.lastDraw = 0;
      this.raf = 0;
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.program = null; });
      canvas.addEventListener('webglcontextrestored', () => { this.initGl(); this.build(); });
      this.initGl();
      this.tick = this.tick.bind(this);
      this.raf = requestAnimationFrame(this.tick);
    }

    initGl() {
      const gl = this.gl = this.canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
      if (!gl) { this.error = 'WebGL is not available'; return; }
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    }

    /** Compiles a fragment shader body; returns the program or throws with the compiler's message. */
    link(body) {
      const gl = this.gl;
      const mk = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(log); }
        return s;
      };
      const vs = mk(gl.VERTEX_SHADER, VERTEX);
      const fs = mk(gl.FRAGMENT_SHADER, this.header + '\n#line 1\n' + body + '\n' + this.footer);
      const p = gl.createProgram();
      gl.attachShader(p, vs); gl.attachShader(p, fs);
      gl.bindAttribLocation(p, 0, 'a_pos');
      gl.linkProgram(p);
      gl.deleteShader(vs); gl.deleteShader(fs);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = gl.getProgramInfoLog(p); gl.deleteProgram(p); throw new Error(log); }
      return p;
    }

    /** Returns null when the shader compiles, otherwise the error text. Used by the self-test. */
    check(body) {
      try { this.gl.deleteProgram(this.link(body)); return null; } catch (e) { return String(e.message || e); }
    }

    build() {
      const gl = this.gl;
      if (!gl) return;
      if (this.program) gl.deleteProgram(this.program);
      this.error = null;
      try { this.program = this.link(this.def ? this.def.shader : FALLBACK); } catch (e) {
        this.error = String(e.message || e);
        this.program = this.link(FALLBACK);
      }
      this.builtShader = this.def ? this.def.shader : null;
      this.uniforms = {};
    }

    u(name) {
      if (!(name in this.uniforms)) this.uniforms[name] = this.gl.getUniformLocation(this.program, name);
      return this.uniforms[name];
    }

    /** def is the wallpaper (with shaderText), custom the user's changes for it (or null). */
    setWallpaper(def, custom) {
      this.def = def ? customized(def, custom) : null;
      if (!this.program || this.builtShader !== (this.def && this.def.shader)) this.build();
    }

    /** Pointer position in 0..1 with the origin at the bottom left, like a finger on the phone. */
    pointer(x, y, down) {
      const t = this.touch;
      const now = performance.now();
      const dx = (x - t.tapX) * this.canvas.width / Math.max(1, this.canvas.height), dy = y - t.tapY;
      if (down || dx * dx + dy * dy > 0.12 * 0.12) {
        this.taps.set([x, y, 0, 1], this.tapIndex * 4);
        this.tapIndex = (this.tapIndex + 1) % 4;
        t.tapX = x; t.tapY = y;
      }
      t.x = x; t.y = y; t.lastMove = now;
    }

    resize() {
      const c = this.canvas;
      const scale = (this.def ? this.def.scale : 1) * this.scaleMultiplier;
      const w = Math.max(1, Math.round(c.clientWidth * devicePixelRatio * scale));
      const h = Math.max(1, Math.round(c.clientHeight * devicePixelRatio * scale));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    }

    tick(now) {
      this.raf = requestAnimationFrame(this.tick);
      if (this.paused || !this.gl || !this.program || this.gl.isContextLost()) { this.lastDraw = 0; return; }
      const interval = 1000 / this.fps;
      // A little slack, so a 60 Hz screen capped at 30 fps draws exactly every second frame.
      if (this.lastDraw && now - this.lastDraw < interval - 4) return;
      const dt = this.lastDraw ? Math.min(0.1, (now - this.lastDraw) / 1000) : 0;
      this.lastDraw = now;
      const d = this.def;
      if (!this.frozen) {
        this.time += dt * this.speed * (d ? d.speed : 1);
        if (this.time > TIME_WRAP) this.time -= TIME_WRAP;
      }
      const t = this.touch;
      const active = performance.now() - t.lastMove < 250;
      t.presence = active ? Math.min(1, t.presence + dt * 6) : Math.max(0, t.presence - dt * 1.5);
      for (let i = 0; i < 4; i++) if (this.taps[i * 4 + 3] > 0) {
        this.taps[i * 4 + 2] += dt;
        if (this.taps[i * 4 + 2] > 6) this.taps[i * 4 + 3] = 0;
      }
      this.resize();
      const gl = this.gl, c = this.canvas;
      const touchOn = this.touchEnabled && (!d || d.touch);
      gl.viewport(0, 0, c.width, c.height);
      gl.useProgram(this.program);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(this.u('u_resolution'), c.width, c.height);
      gl.uniform1f(this.u('u_time'), this.time);
      gl.uniform1f(this.u('u_offset'), 0.5);
      gl.uniform3f(this.u('u_touch'), t.x, t.y, touchOn ? t.presence : 0);
      gl.uniform4fv(this.u('u_taps[0]'), touchOn ? this.taps : NO_TAPS);
      gl.uniform4fv(this.u('u_adjust'), d ? d.adjust : [1, 1, 1, 0]);
      gl.uniform2f(this.u('u_fx'), d ? d.hue : 0, this.dim);
      if (d) {
        for (let i = 0; i < 4; i++) gl.uniform3fv(this.u('u_color' + (i + 1)), rgb(d.colors[i]));
        for (const k of Object.keys(d.params)) gl.uniform1f(this.u('u_' + k), d.params[k]);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.frames++;
    }

    destroy() {
      cancelAnimationFrame(this.raf);
      const ext = this.gl && this.gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
  }

  window.WallpaperEngine = Engine;
})();
