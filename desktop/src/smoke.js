// Self-test, run with `electron . --smoke-test [--smoke-out=<folder>]` (CI does this on Windows and macOS).
// Starts the app for real, compiles every wallpaper, checks that frames are being drawn and that the
// wallpaper window really ends up on the desktop, saves screenshots, prints one JSON line and exits.
const { desktopCapturer } = require('electron');
const fs = require('fs');
const path = require('path');
const { ipcMain } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms, what) => Promise.race([p, sleep(ms).then(() => { throw new Error(what + ' timed out'); })]);

async function run({ app, screen, wallpaperWindows, getGallery, getAttach, loadCatalog }) {
  const outArg = process.argv.find((a) => a.startsWith('--smoke-out='));
  const out = outArg ? path.resolve(outArg.split('=')[1]) : null;
  if (out) fs.mkdirSync(out, { recursive: true });
  const result = { platform: process.platform, wallpapers: loadCatalog().wallpapers.length, ok: false };
  try {
    const primary = screen.getPrimaryDisplay();
    result.display = { ...primary.bounds, scale: primary.scaleFactor };
    let entry = null;
    for (let i = 0; i < 100 && !entry; i++) {
      await sleep(200);
      const e = wallpaperWindows.get(primary.id);
      if (e && !e.win.isDestroyed() && !e.win.webContents.isLoading() && e.win.isVisible()) entry = e;
      if (process.platform === 'win32' && getAttach() && !getAttach().ok) break;
    }
    result.attach = getAttach();
    if (!entry) throw new Error('The wallpaper window did not appear' + (result.attach && result.attach.error ? ': ' + result.attach.error : ''));

    let seq = 0;
    const ask = (step, ms = 20000) => withTimeout(new Promise((resolve) => {
      const id = ++seq;
      const listener = (_e, r) => { if (r && r.id === id) { ipcMain.removeListener('smokeResult', listener); resolve(r); } };
      ipcMain.on('smokeResult', listener);
      entry.win.webContents.send('smoke', step, id);
    }), ms, step);

    // The page sets itself up asynchronously: wait until it answers.
    let ready = false;
    for (let i = 0; i < 30 && !ready; i++) ready = await ask('ping', 1000).then(() => true, () => false);
    if (!ready) throw new Error('The wallpaper page did not start');

    const compiled = await ask('compile', 150000).catch(async (e) => {
      const progress = await entry.win.webContents.executeJavaScript('JSON.stringify(window.__smoke || null)').catch(() => null);
      throw new Error(e.message + ', progress: ' + progress);
    });
    result.compileFailures = compiled.failures;
    result.webgl = compiled.renderer;
    result.compileSeconds = compiled.seconds;
    const frames = await ask('frames');
    result.framesIn2s = frames.frames;
    result.shaderError = frames.error;

    // Paint the wallpaper window one flat colour and look for that colour on the real screen.
    await ask('magenta');
    await sleep(1500);
    try {
      const size = { width: Math.round(primary.bounds.width / 2), height: Math.round(primary.bounds.height / 2) };
      const sources = await withTimeout(desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size }), 20000, 'screen capture');
      const image = sources[0] && sources[0].thumbnail;
      if (image && !image.isEmpty()) {
        const bmp = image.toBitmap(); // BGRA
        let hit = 0;
        const total = bmp.length / 4;
        for (let i = 0; i < bmp.length; i += 4) if (bmp[i] > 200 && bmp[i + 1] < 70 && bmp[i + 2] > 200) hit++;
        result.screenCoveredByWallpaper = Math.round(hit / total * 1000) / 1000;
        result.screenPixels = total;
        if (out) fs.writeFileSync(path.join(out, 'desktop-test-colour.png'), image.toPNG());
      } else result.screenCapture = 'empty';
    } catch (e) { result.screenCapture = String(e.message || e); }

    await ask('normal');
    await sleep(1500);
    if (out) {
      try {
        fs.writeFileSync(path.join(out, 'wallpaper-window.png'), (await entry.win.webContents.capturePage()).toPNG());
        const sources = await withTimeout(desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: primary.bounds.width, height: primary.bounds.height } }), 20000, 'screen capture');
        if (sources[0] && !sources[0].thumbnail.isEmpty()) fs.writeFileSync(path.join(out, 'desktop.png'), sources[0].thumbnail.toPNG());
        const g = getGallery();
        if (g && !g.isDestroyed()) {
          g.show();
          await sleep(2500);
          fs.writeFileSync(path.join(out, 'gallery.png'), (await g.webContents.capturePage()).toPNG());
        }
      } catch (e) { result.screenshots = String(e.message || e); }
    }

    result.ok = result.compileFailures.length === 0 && result.framesIn2s > 10 && !result.shaderError;
    // On Windows and macOS the wallpaper also has to be seen on the real screen, in the right place.
    if (process.platform !== 'linux' && typeof result.screenCoveredByWallpaper === 'number' && result.screenCoveredByWallpaper < 0.02) {
      result.ok = false;
      result.error = 'The wallpaper window is not visible on the screen';
    }
    if (result.attach && result.attach.info && !result.attach.info.rectOk) {
      result.ok = false;
      result.error = 'The wallpaper window does not cover the monitor: ' + result.attach.info.windowRect;
    }
  } catch (e) {
    result.error = String(e && e.message || e);
  }
  console.log('SMOKE_RESULT ' + JSON.stringify(result));
  if (out) fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2));
  app.exit(result.ok ? 0 : 1);
}

module.exports = { run };
