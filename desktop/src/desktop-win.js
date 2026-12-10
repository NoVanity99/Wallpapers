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

const SWP_NOACTIVATE = 0x0010, SWP_SHOWWINDOW = 0x0040;
const zero = (h) => !h || h === 0n;

/** Finds (creating it if needed) the window wallpapers have to be a child of. */
function findHost() {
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
      if (!zero(next)) return { host: next, layout: 'classic' };
    }
  }
  // Windows 11 24H2 and later: the WorkerW is a child of Progman, under the icons.
  const child = FindWindowExW(progman, 0, 'WorkerW', null);
  if (!zero(child)) return { host: child, layout: 'progman-child' };
  return { error: 'Desktop wallpaper layer (WorkerW) not found' };
}

/**
 * Moves an Electron window behind the desktop icons, covering `rect` (physical screen pixels).
 * Returns { ok, layout } or { ok: false, error }.
 */
function attach(win, rect) {
  try {
    const found = findHost();
    if (found.error) return { ok: false, error: found.error };
    const buf = win.getNativeWindowHandle();
    const hwnd = buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
    if (zero(SetParent(hwnd, found.host))) return { ok: false, error: 'Could not move the window behind the desktop icons (SetParent failed)' };
    win.showInactive(); // it is already behind the icons, so nothing flashes on top
    // A child window is positioned relative to its parent, which spans all monitors.
    const origin = {};
    GetWindowRect(found.host, origin);
    SetWindowPos(hwnd, 0, rect.x - (origin.left || 0), rect.y - (origin.top || 0), rect.width, rect.height, SWP_NOACTIVATE | SWP_SHOWWINDOW);
    return { ok: true, layout: found.layout };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

module.exports = { attach };
