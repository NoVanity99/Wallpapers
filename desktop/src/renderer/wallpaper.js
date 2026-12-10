// The page inside each desktop wallpaper window.
(async function () {
  const catalog = await window.api.catalog();
  const byId = new Map(catalog.wallpapers.map((w) => [w.id, w]));
  const engine = new WallpaperEngine(document.getElementById('c'), catalog.header, catalog.footer);
  let shown = '';

  function apply(state) {
    const def = byId.get(state.current) || byId.get('aurora') || catalog.wallpapers[0];
    const custom = state.customs[def.id] || null;
    const key = def.id + JSON.stringify(custom);
    if (key !== shown) { shown = key; engine.setWallpaper(def, custom); }
    engine.fps = state.fps;
    engine.speed = state.speed;
    engine.touchEnabled = state.mouse;
    engine.frozen = state.frozen;
    engine.paused = state.paused;
  }

  apply(await window.api.state());
  window.api.onState(apply);
  window.api.onCursor((x, y) => engine.pointer(x, y, false));

  // Self-test hooks (see smoke.js).
  window.api.onSmoke(async (step) => {
    if (step === 'ping') {
      window.api.smokeResult({});
    } else if (step === 'compile') {
      if (!engine.gl) { window.api.smokeResult({ failures: [{ id: '*', error: 'WebGL is not available' }], renderer: 'none' }); return; }
      const failures = [];
      const info = engine.gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = info ? engine.gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
      const start = performance.now();
      window.__smoke = { renderer, done: 0 };
      for (const w of catalog.wallpapers) {
        window.__smoke.now = w.id;
        const err = engine.check(w.shaderText);
        if (err) failures.push({ id: w.id, error: err.slice(0, 300) });
        window.__smoke.done++;
        await new Promise((r) => setTimeout(r, 0));
      }
      window.api.smokeResult({ failures, renderer, seconds: Math.round((performance.now() - start) / 100) / 10 });
    } else if (step === 'frames') {
      const before = engine.frames;
      setTimeout(() => window.api.smokeResult({ frames: engine.frames - before, error: engine.error }), 2000);
    } else if (step === 'magenta') {
      const d = document.createElement('div');
      d.id = 'test';
      d.style.cssText = 'position:fixed;inset:0;background:#ff00ff;z-index:9';
      document.body.appendChild(d);
      requestAnimationFrame(() => window.api.smokeResult({}));
    } else if (step === 'normal') {
      const d = document.getElementById('test');
      if (d) d.remove();
      window.api.smokeResult({});
    }
  });
})();
