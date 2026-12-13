// Wallpaper Selector for Windows and macOS.
// One borderless window per monitor sits behind the desktop icons and draws the chosen wallpaper;
// a normal window (the gallery) picks and customises it; a tray icon keeps the app reachable.
const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, net, powerMonitor, screen, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';
const smoke = process.argv.includes('--smoke-test');
const startHidden = process.argv.includes('--hidden');
// Wallpapers are WebGL shaders, so try the graphics card even when Chromium is unsure about its driver.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
// A window behind the desktop icons looks "covered" to Chromium, which would then stop drawing it.
if (isWin) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
if (smoke) {
  // Linux test machines have no graphics card: draw with the built-in software renderer there.
  // (Windows and macOS test machines have a basic one that works as it is.) WALLPAPER_SMOKE_FLAGS="name=value,name" overrides the switches used for that.
  const flags = process.env.WALLPAPER_SMOKE_FLAGS != null ? process.env.WALLPAPER_SMOKE_FLAGS
    : process.platform === 'linux' ? 'use-angle=swiftshader,enable-unsafe-swiftshader' : '';
  for (const f of flags.split(',').filter(Boolean)) app.commandLine.appendSwitch(...f.split('='));
}
const RELEASES_API = 'https://api.github.com/repos/NoVanity99/Wallpapers/releases/latest';
const RELEASES_PAGE = 'https://github.com/NoVanity99/Wallpapers/releases/latest';
const CATEGORIES = ['Abstract', 'Space', 'Nature', 'Neon/Cyber', 'Minimal', 'Retro'];

// ---------------------------------------------------------------------------------------------
// Wallpaper files: the same catalog/ folder the Android app uses, copied into the app at build time.

const resourceDir = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..');
const catalogDir = path.join(resourceDir, 'catalog');
const shaderDir = app.isPackaged ? path.join(resourceDir, 'shaders') : path.join(resourceDir, 'app', 'src', 'main', 'assets');

let catalogCache = null;
function loadCatalog() {
  if (catalogCache) return catalogCache;
  const wallpapers = [];
  const dir = path.join(catalogDir, 'wallpapers');
  for (const id of fs.readdirSync(dir).sort()) {
    try {
      const folder = path.join(dir, id);
      const def = JSON.parse(fs.readFileSync(path.join(folder, 'wallpaper.json'), 'utf8'));
      def.shaderText = fs.readFileSync(path.join(folder, def.shader || 'shader.frag'), 'utf8');
      const thumb = path.join(folder, def.thumbnail || 'thumbnail.webp');
      def.thumb = fs.existsSync(thumb) ? 'data:image/webp;base64,' + fs.readFileSync(thumb).toString('base64') : '';
      wallpapers.push(def);
    } catch (e) {
      console.error('Skipping wallpaper', id, e.message);
    }
  }
  wallpapers.sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name));
  catalogCache = {
    header: fs.readFileSync(path.join(shaderDir, 'shader_header.glsl'), 'utf8'),
    footer: fs.readFileSync(path.join(shaderDir, 'shader_footer.glsl'), 'utf8'),
    categories: CATEGORIES,
    wallpapers,
  };
  return catalogCache;
}

// ---------------------------------------------------------------------------------------------
// Settings, saved as one small JSON file.

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const defaults = {
  enabled: true,        // show the wallpaper at all
  current: 'aurora',
  fps: 60,
  speed: 1,
  mouse: true,          // app-wide "react to the mouse" switch
  pauseOnBattery: true,
  launchAtLogin: false,
  favorites: [],        // wallpaper ids
  autoChange: 0,        // minutes between automatic changes, 0 = off
  autoFavorites: false, // automatic changes pick from the favourites only
  lastChange: 0,
  dim: 0,               // 0 (none) to 0.8, darkens every wallpaper
  nightDim: false,      // darker still between 10 pm and 6 am
  hotkey: true,         // Ctrl+Alt+N (Cmd+Option+N) switches to a random wallpaper
  customs: {},          // per-wallpaper changes, keyed by wallpaper id
};
let settings = { ...defaults };

function loadSettings() {
  try { settings = { ...defaults, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { /* first start */ }
  if (typeof settings.customs !== 'object' || !settings.customs) settings.customs = {};
  if (!Array.isArray(settings.favorites)) settings.favorites = [];
}

let saveTimer = null;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
      fs.writeFileSync(settingsFile() + '.tmp', JSON.stringify(settings, null, 2));
      fs.renameSync(settingsFile() + '.tmp', settingsFile());
    } catch (e) { console.error('Could not save settings', e.message); }
  }, 150);
}

// ---------------------------------------------------------------------------------------------
// State shared with the windows.

let gallery = null;
let tray = null;
let quitting = false;
let locked = false;
let attachError = null;
const wallpaperWindows = new Map(); // display id -> { win, display }

function publicState() {
  const onBattery = powerMonitor.isOnBatteryPower();
  const hour = new Date().getHours();
  const night = settings.nightDim && (hour >= 22 || hour < 6);
  return {
    effectiveDim: Math.min(0.9, Math.max(0, 1 - (1 - settings.dim) * (night ? 0.55 : 1))),
    hotkeyLabel: HOTKEY.replace('CommandOrControl', isMac ? 'Cmd' : 'Ctrl').replace('Alt', isMac ? 'Option' : 'Alt'),
    ...settings,
    platform: process.platform,
    version: app.getVersion(),
    onBattery,
    // Frozen: the picture stays, the animation stops. Paused: nothing is drawn (screen locked or asleep).
    frozen: settings.pauseOnBattery && onBattery,
    paused: locked,
    attachError,
  };
}

function broadcast() {
  const s = publicState();
  lastDim = s.effectiveDim;
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('state', s);
  refreshTray();
}

const HOTKEY = 'CommandOrControl+Alt+N';
function syncHotkey() {
  globalShortcut.unregister(HOTKEY);
  if (settings.hotkey) globalShortcut.register(HOTKEY, randomWallpaper);
}

/** Switches to a random wallpaper (from the favourites when asked for and there are any). */
function randomWallpaper(favoritesOnly = settings.autoFavorites) {
  const ids = loadCatalog().wallpapers.map((w) => w.id);
  const favorites = ids.filter((id) => settings.favorites.includes(id));
  const pool = (favoritesOnly && favorites.length ? favorites : ids).filter((id) => id !== settings.current);
  if (pool.length) applySettings({ current: pool[Math.floor(Math.random() * pool.length)], enabled: true });
}

// Runs twice a minute: automatic wallpaper changes, and the night dimming that depends on the clock.
let lastDim = -1;
function tick() {
  if (settings.enabled && !locked && settings.autoChange > 0 && Date.now() - settings.lastChange >= settings.autoChange * 60000) {
    randomWallpaper();
  } else if (publicState().effectiveDim !== lastDim) {
    broadcast();
  }
}

function applySettings(patch) {
  const before = settings;
  settings = { ...settings, ...patch };
  // Picking a wallpaper (by hand or automatically) restarts the auto-change clock.
  if (before.current !== settings.current || before.autoChange !== settings.autoChange) settings.lastChange = Date.now();
  if (before.hotkey !== settings.hotkey && app.isReady()) syncHotkey();
  saveSettings();
  if (before.enabled !== settings.enabled) syncWallpaperWindows();
  if (before.launchAtLogin !== settings.launchAtLogin && app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin, args: ['--hidden'] });
  }
  broadcast();
}

// ---------------------------------------------------------------------------------------------
// Wallpaper windows.

function createWallpaperWindow(display) {
  const win = new BrowserWindow({
    ...display.bounds,
    show: false,
    frame: false,
    // macOS (and Linux): a real desktop-level window, below the icons. Windows is handled after loading.
    type: isWin ? undefined : 'desktop',
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    roundedCorners: false,
    enableLargerThanScreen: true,
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      // On Windows the window is a child of the desktop, which Chromium can mistake for "hidden".
      backgroundThrottling: !isWin,
    },
  });
  win.setIgnoreMouseEvents(true);
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.loadFile(path.join(__dirname, 'renderer', 'wallpaper.html'));
  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    if (isWin) {
      const result = require('./desktop-win').attach(win, screen.dipToScreenRect(null, display.bounds));
      attachError = result.ok ? null : result.error;
      lastAttach = result;
      if (!result.ok) {
        // Never leave a full-screen window on top of everything.
        win.destroy();
        broadcast();
        return;
      }
    } else {
      win.setBounds(display.bounds);
      win.showInactive();
    }
    broadcast();
  });
  win.on('closed', () => {
    for (const [id, entry] of wallpaperWindows) if (entry.win === win) wallpaperWindows.delete(id);
  });
  return win;
}
let lastAttach = null;

function syncWallpaperWindows() {
  const displays = settings.enabled ? screen.getAllDisplays() : [];
  const wanted = new Map(displays.map((d) => [d.id, d]));
  for (const [id, entry] of wallpaperWindows) {
    const d = wanted.get(id);
    const same = d && JSON.stringify(d.bounds) === JSON.stringify(entry.display.bounds) && d.scaleFactor === entry.display.scaleFactor;
    if (!same) {
      wallpaperWindows.delete(id);
      if (!entry.win.isDestroyed()) entry.win.destroy();
    }
  }
  for (const d of displays) if (!wallpaperWindows.has(d.id)) wallpaperWindows.set(d.id, { win: createWallpaperWindow(d), display: d });
}

// The wallpaper windows are behind the icons and never get mouse events, so the cursor position
// is read here and passed on. Only while something can use it.
let lastCursor = '';
function pollCursor() {
  if (!settings.enabled || !settings.mouse || locked || wallpaperWindows.size === 0) return;
  const p = screen.getCursorScreenPoint();
  const key = p.x + ',' + p.y;
  if (key === lastCursor) return;
  lastCursor = key;
  for (const { win, display } of wallpaperWindows.values()) {
    if (win.isDestroyed()) continue;
    const b = display.bounds;
    const x = (p.x - b.x) / b.width, y = 1 - (p.y - b.y) / b.height;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) win.webContents.send('cursor', x, y);
  }
}

// ---------------------------------------------------------------------------------------------
// Gallery window and tray.

function showGallery() {
  if (gallery && !gallery.isDestroyed()) {
    if (gallery.isMinimized()) gallery.restore();
    gallery.show();
    gallery.focus();
    return;
  }
  gallery = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: 'Wallpaper Selector',
    backgroundColor: '#101114',
    autoHideMenuBar: true,
    icon: isMac ? undefined : path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  gallery.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  gallery.once('ready-to-show', () => { if (!smoke) gallery.show(); });
  // Closing the window keeps the wallpaper running; "Quit" in the tray menu stops it.
  gallery.on('close', (e) => {
    if (!quitting && settings.enabled) { e.preventDefault(); gallery.hide(); }
  });
  gallery.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function refreshTray() {
  if (!tray) return;
  const catalog = loadCatalog();
  const index = catalog.wallpapers.findIndex((w) => w.id === settings.current);
  const step = (n) => {
    const list = catalog.wallpapers;
    applySettings({ current: list[(Math.max(0, index) + n + list.length) % list.length].id, enabled: true });
  };
  tray.setToolTip('Wallpaper Selector' + (index >= 0 ? ' – ' + catalog.wallpapers[index].name : ''));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Wallpaper Selector', click: showGallery },
    { type: 'separator' },
    { label: 'Show animated wallpaper', type: 'checkbox', checked: settings.enabled, click: (i) => applySettings({ enabled: i.checked }) },
    { label: 'React to the mouse', type: 'checkbox', checked: settings.mouse, click: (i) => applySettings({ mouse: i.checked }) },
    { label: 'Random wallpaper', accelerator: settings.hotkey ? HOTKEY : undefined, registerAccelerator: false, click: () => randomWallpaper(false) },
    { label: 'Next wallpaper', click: () => step(1) },
    { label: 'Previous wallpaper', click: () => step(-1) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

function createTray() {
  const file = path.join(__dirname, 'assets', isMac ? 'trayTemplate.png' : 'tray.png');
  const image = nativeImage.createFromPath(file);
  if (isMac) image.setTemplateImage(true);
  tray = new Tray(image);
  tray.on('click', showGallery);
  refreshTray();
}

// ---------------------------------------------------------------------------------------------
// Updates: looks at the newest GitHub release and offers to open its page.

async function checkUpdate() {
  try {
    const res = await net.fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'WallpaperSelector' } });
    if (res.status === 404) return { error: 'No public release found. If the GitHub repository is private, make it public.' };
    if (!res.ok) return { error: 'GitHub answered with error ' + res.status + '.' };
    const tag = String((await res.json()).tag_name || '');
    const number = (v) => parseInt(String(v).split('.').pop(), 10) || 0;
    return { latest: tag.replace(/^v/, ''), current: app.getVersion(), newer: number(tag) > number(app.getVersion()) };
  } catch (e) {
    return { error: "Can't reach GitHub. Check your connection." };
  }
}

// ---------------------------------------------------------------------------------------------

ipcMain.handle('catalog', () => loadCatalog());
ipcMain.handle('state', () => publicState());
ipcMain.handle('set', (_e, patch) => {
  const clean = {};
  for (const k of ['enabled', 'current', 'fps', 'speed', 'mouse', 'pauseOnBattery', 'launchAtLogin', 'autoChange', 'autoFavorites', 'dim', 'nightDim', 'hotkey']) {
    if (patch && k in patch && typeof patch[k] === typeof defaults[k]) clean[k] = patch[k];
  }
  applySettings(clean);
});
ipcMain.handle('setCustom', (_e, id, custom) => {
  const customs = { ...settings.customs };
  if (custom) customs[String(id)] = custom; else delete customs[String(id)];
  applySettings({ customs });
});
ipcMain.handle('toggleFavorite', (_e, id) => {
  const has = settings.favorites.includes(id);
  applySettings({ favorites: has ? settings.favorites.filter((f) => f !== id) : [...settings.favorites, String(id)] });
});
ipcMain.handle('random', () => randomWallpaper(false));
ipcMain.handle('checkUpdate', () => checkUpdate());
ipcMain.handle('openExternal', (_e, what) => { if (what === 'releases') shell.openExternal(RELEASES_PAGE); });

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showGallery);
  app.on('window-all-closed', () => { if (!settings.enabled || quitting) app.quit(); });
  app.on('before-quit', () => { quitting = true; });
  app.on('activate', showGallery);

  app.whenReady().then(() => {
    loadSettings();
    if (smoke) settings = { ...defaults };
    if (isMac) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]));
    else Menu.setApplicationMenu(null);
    try { createTray(); } catch (e) { console.error('No tray icon:', e.message); }
    syncWallpaperWindows();
    if (!startHidden) showGallery();

    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => setTimeout(syncWallpaperWindows, 500));
    powerMonitor.on('on-battery', broadcast);
    powerMonitor.on('on-ac', broadcast);
    const setLocked = (v) => () => { locked = v; broadcast(); };
    powerMonitor.on('lock-screen', setLocked(true));
    powerMonitor.on('unlock-screen', setLocked(false));
    powerMonitor.on('suspend', setLocked(true));
    powerMonitor.on('resume', setLocked(false));
    setInterval(pollCursor, 33);
    setInterval(tick, 30000);
    if (!smoke) syncHotkey();

    if (smoke) require('./smoke').run({ app, screen, wallpaperWindows, getGallery: () => gallery, getAttach: () => lastAttach, loadCatalog });
  });
}
