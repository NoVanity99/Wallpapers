// Windows only: puts a window behind the desktop icons.
//
// The desktop is drawn by Explorer. Sending the (undocumented but long-stable) message 0x052C to
// "Progman" makes Explorer create a "WorkerW" window that sits between the wallpaper picture and
// the icons. A window made a child of that WorkerW is shown on the desktop, under the icons.
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
// Window handles are passed around as plain integers.
const FindWindowW = user32.func('uintptr_t __stdcall FindWindowW(str16 cls, str16 title)');
const FindWindowExW = user32.func('uintptr_t __stdcall FindWindowExW(uintptr_t parent, uintptr_t after, str16 cls, str16 title)');
const SendMessageTimeoutW = user32.func('intptr_t __stdcall SendMessageTimeoutW(uintptr_t hwnd, uint32_t msg, uintptr_t wp, intptr_t lp, uint32_t flags, uint32_t timeout, _Out_ uintptr_t *result)');
const SetParent = user32.func('uintptr_t __stdcall SetParent(uintptr_t child, uintptr_t parent)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(uintptr_t hwnd, uintptr_t after, int x, int y, int cx, int cy, uint32_t flags)');
const GetWindowRect = user32.func('bool __stdcall GetWindowRect(uintptr_t hwnd, _Out_ RECT *rect)');

const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(uintptr_t hwnd, int index)');
const SetWindowLongPtrW = user32.func('intptr_t __stdcall SetWindowLongPtrW(uintptr_t hwnd, int index, intptr_t value)');
const SetLayeredWindowAttributes = user32.func('bool __stdcall SetLayeredWindowAttributes(uintptr_t hwnd, uint32_t key, uint8_t alpha, uint32_t flags)');

const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(uintptr_t hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(uintptr_t hwnd, int cmd)');
const GetAncestor = user32.func('uintptr_t __stdcall GetAncestor(uintptr_t hwnd, uint32_t flags)');

const SWP_NOSIZE = 0x0001, SWP_NOMOVE = 0x0002, SWP_NOACTIVATE = 0x0010, SWP_SHOWWINDOW = 0x0040;
const GWL_STYLE = -16, GWL_EXSTYLE = -20;
const WS_CHILD = 0x40000000n, WS_POPUP = 0x80000000n, WS_EX_LAYERED = 0x00080000n, LWA_ALPHA = 2;
const zero = (h) => !h || h === 0n;

/** Finds (creating it if needed) the windows that make up the desktop. */
function findDesktop() {
  const progman = FindWindowW('Progman', null);
  if (zero(progman)) return { error: 'Explorer desktop window (Progman) not found' };
  SendMessageTimeoutW(progman, 0x052C, 0xD, 0x1, 0, 1000, [0]);

  // Windows 10 and early Windows 11: the icons live in one top-level WorkerW, ours is the next one.
  let w = 0;
  for (let i = 0; i < 64; i++) {
    w = FindWindowExW(0, w, 'WorkerW', null);
    if (zero(w)) break;
    if (!zero(FindWindowExW(w, 0, 'SHELLDLL_DefView', null))) {
      const next = FindWindowExW(0, w, 'WorkerW', null);
      if (!zero(next)) return { progman, workerw: next, layout: 'classic' };
    }
  }
  // Windows 11 24H2 and later: the icons (SHELLDLL_DefView) and a WorkerW are both children of Progman.
  const icons = FindWindowExW(progman, 0, 'SHELLDLL_DefView', null);
  const child = FindWindowExW(progman, 0, 'WorkerW', null);
  if (!zero(child) || !zero(icons)) return { progman, workerw: child, icons, layout: 'progman-child' };
  return { error: 'Desktop wallpaper layer (WorkerW) not found' };
}

/**
 * Moves an Electron window behind the desktop icons, covering `rect` (physical screen pixels).
 * Returns { ok, layout, strategy } or { ok: false, error }.
 *
 * Strategies: "workerw" makes the window a child of the WorkerW. That is what is used; in the self-tests
 * it shows up on both the Windows 10 style desktop and the Windows 11 24H2 one. "progman-layered" (a
 * layered child of Progman itself, just under the icons) is the fallback when there is no WorkerW.
 */
function attach(win, rect, strategy) {
  try {
    const d = findDesktop();
    if (d.error) return { ok: false, error: d.error };
    strategy = strategy || process.env.WALLPAPER_ATTACH || (zero(d.workerw) ? 'progman-layered' : 'workerw');
    const buf = win.getNativeWindowHandle();
    const hwnd = buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
    if (strategy === 'none') { // self-test only: an ordinary window, to check the screen capture itself
      win.showInactive();
      return { ok: true, layout: d.layout, strategy };
    }
    const inProgman = strategy.startsWith('progman') || zero(d.workerw);
    const host = inProgman ? d.progman : d.workerw;
    const rectOf = (h) => { const r = {}; GetWindowRect(h, r); return [r.left, r.top, r.right, r.bottom].join(','); };
    const info = { hostVisibleBefore: IsWindowVisible(host), hostRect: rectOf(host), progmanRect: rectOf(d.progman) };
    // With some "visual effects" turned off, Explorer leaves its wallpaper layer hidden.
    if (!info.hostVisibleBefore) ShowWindow(host, 4 /* SW_SHOWNOACTIVATE */);

    if (strategy.includes('layered')) {
      SetWindowLongPtrW(hwnd, GWL_EXSTYLE, BigInt(GetWindowLongPtrW(hwnd, GWL_EXSTYLE)) | WS_EX_LAYERED);
      SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA);
    }
    // A real child window: Windows then stops limiting it to the work area, so it also reaches under the taskbar.
    SetWindowLongPtrW(hwnd, GWL_STYLE, (BigInt(GetWindowLongPtrW(hwnd, GWL_STYLE)) & ~WS_POPUP & 0xFFFFFFFFn) | WS_CHILD);
    if (zero(SetParent(hwnd, host))) return { ok: false, error: 'Could not move the window behind the desktop icons (SetParent failed)' };
    win.showInactive(); // it is already behind the icons, so nothing flashes on top
    // A child window is positioned relative to its parent, which spans all monitors.
    const origin = {};
    GetWindowRect(host, origin);
    // Inside Progman: directly under the icons, and the system's own wallpaper layer under us.
    const after = inProgman && !zero(d.icons) ? d.icons : 0;
    SetWindowPos(hwnd, after, rect.x - (origin.left || 0), rect.y - (origin.top || 0), rect.width, rect.height, SWP_NOACTIVATE | SWP_SHOWWINDOW);
    if (inProgman && !zero(d.workerw)) SetWindowPos(d.workerw, hwnd, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    Object.assign(info, {
      rectOk: rectOf(hwnd) === [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height].join(','),
      hostVisible: IsWindowVisible(host), windowVisible: IsWindowVisible(hwnd), windowRect: rectOf(hwnd),
      parentIsHost: BigInt(GetAncestor(hwnd, 1 /* GA_PARENT */)) === BigInt(host),
      style: (BigInt(GetWindowLongPtrW(hwnd, GWL_STYLE)) & 0xFFFFFFFFn).toString(16),
      exStyle: (BigInt(GetWindowLongPtrW(hwnd, GWL_EXSTYLE)) & 0xFFFFFFFFn).toString(16),
    });
    return { ok: true, layout: d.layout, strategy, info };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

module.exports = { attach };
