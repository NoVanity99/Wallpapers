// The gallery window: pick a wallpaper, customise it, change the app settings.
(async function () {
  const $ = (id) => document.getElementById(id);
  const catalog = await window.api.catalog();
  const byId = new Map(catalog.wallpapers.map((w) => [w.id, w]));
  let state = await window.api.state();
  let category = 'All';
  let query = '';
  let selected = byId.has(state.current) ? state.current : catalog.wallpapers[0].id;

  const engine = new WallpaperEngine($('preview'), catalog.header, catalog.footer);
  const DEFAULT = { touch: true, speed: 1, quality: 1, brightness: 1, contrast: 1, saturation: 1, vignette: 0, hue: 0, colors: [], params: {} };
  const customOf = (id) => ({ ...DEFAULT, ...(state.customs[id] || {}) });
  const isDefault = (c) => JSON.stringify({ ...c, colors: (c.colors || []).filter(Boolean) }) === JSON.stringify(DEFAULT);
  const usesTouch = (def) => def.interactive !== false && /u_touch|u_taps|ripples\s*\(/.test(def.shaderText);

  function saveCustom(change) {
    const c = { ...customOf(selected), ...change };
    state.customs = { ...state.customs, [selected]: c };
    if (isDefault(c)) delete state.customs[selected];
    window.api.setCustom(selected, isDefault(c) ? null : c);
    applyPreview();
    $('d-reset').disabled = isDefault(c);
  }

  function applyPreview() {
    const def = byId.get(selected);
    engine.setWallpaper(def, state.customs[selected] || null);
    engine.fps = state.fps;
    engine.speed = state.speed;
    engine.touchEnabled = state.mouse;
    engine.dim = state.effectiveDim;
    engine.paused = document.hidden || !$('settings').hidden;
  }

  // ---- list -------------------------------------------------------------------------------

  function renderChips() {
    const box = $('chips');
    box.textContent = '';
    const chip = (text, active, onclick) => {
      const b = document.createElement('button');
      b.className = 'chip' + (active ? ' active' : '');
      b.textContent = text;
      b.onclick = onclick;
      box.appendChild(b);
    };
    chip('\u{1F3B2} Surprise me', false, () => {
      const list = visible();
      if (!list.length) return;
      selected = list[Math.floor(Math.random() * list.length)].id;
      renderGrid(); renderDetail();
      const card = document.querySelector('.card.selected');
      if (card) card.scrollIntoView({ block: 'nearest' });
    });
    chip('\u2665 Favourites', category === 'Favourites', () => { category = category === 'Favourites' ? 'All' : 'Favourites'; renderChips(); renderGrid(); });
    for (const name of ['All', ...catalog.categories]) chip(name, name === category, () => { category = name; renderChips(); renderGrid(); });
  }

  function visible() {
    const q = query.trim().toLowerCase();
    return catalog.wallpapers.filter((w) =>
      (category === 'All' || (category === 'Favourites' ? state.favorites.includes(w.id) : w.category === category)) &&
      (!q || (w.name + ' ' + w.category + ' ' + (w.description || '')).toLowerCase().includes(q)));
  }

  function renderGrid() {
    const grid = $('grid');
    grid.textContent = '';
    const list = visible();
    $('empty').textContent = category === 'Favourites' && !state.favorites.length
      ? 'No favourites yet. Pick a wallpaper and click the heart.' : 'No wallpapers match.';
    for (const w of list) {
      const card = document.createElement('button');
      card.className = 'card' + (w.id === selected ? ' selected' : '');
      const img = document.createElement('img');
      img.src = w.thumb; img.alt = ''; img.loading = 'lazy';
      const label = document.createElement('span');
      label.textContent = w.name;
      const cat = document.createElement('small');
      cat.textContent = w.category;
      label.appendChild(cat);
      card.append(img, label);
      if (w.id === state.current && state.enabled) {
        const badge = document.createElement('i');
        badge.className = 'badge'; badge.textContent = 'In use';
        card.appendChild(badge);
      }
      if (state.favorites.includes(w.id)) {
        const fav = document.createElement('i');
        fav.className = 'fav'; fav.textContent = '\u2665';
        card.appendChild(fav);
      }
      card.onclick = () => { selected = w.id; renderGrid(); renderDetail(); };
      card.ondblclick = () => window.api.set({ current: w.id, enabled: true });
      grid.appendChild(card);
    }
    $('empty').hidden = list.length > 0;
  }

  // ---- detail -----------------------------------------------------------------------------

  function slider(parent, label, value, min, max, onInput, format) {
    const row = document.createElement('label');
    row.className = 'slider';
    const name = document.createElement('span'); name.textContent = label;
    const out = document.createElement('output');
    const input = document.createElement('input');
    input.type = 'range'; input.min = min; input.max = max; input.step = (max - min) / 200; input.value = value;
    const show = (v) => { out.textContent = format ? format(v) : (Math.round(v * 100) / 100).toString(); };
    show(Number(value));
    input.oninput = () => { show(Number(input.value)); onInput(Number(input.value)); };
    row.append(name, out, input);
    parent.appendChild(row);
  }

  function group(parent, text) {
    const p = document.createElement('p'); p.className = 'group'; p.textContent = text; parent.appendChild(p);
  }

  function renderDetail() {
    const def = byId.get(selected);
    const c = customOf(selected);
    $('d-name').textContent = def.name;
    $('d-meta').textContent = def.category + (usesTouch(def) ? ' · Reacts to the mouse' : '');
    $('d-desc').textContent = def.description || '';
    const fav = state.favorites.includes(selected);
    $('d-fav').textContent = fav ? '\u2665' : '\u2661';
    $('d-fav').setAttribute('aria-pressed', fav);
    $('d-fav').title = fav ? 'Remove from favourites' : 'Add to favourites';
    const inUse = state.current === selected && state.enabled;
    $('d-set').textContent = inUse ? 'This is your wallpaper' : 'Set as wallpaper';
    $('d-set').disabled = inUse;
    $('d-touch-row').hidden = !usesTouch(def);
    $('d-touch').checked = c.touch && state.mouse;
    $('d-touch').disabled = !state.mouse;
    $('d-touch-hint').textContent = !state.mouse ? 'Turned off for all wallpapers in Settings.'
      : c.touch ? 'On: moving the mouse stirs this wallpaper.' : 'Off: this wallpaper ignores the mouse.';
    $('d-reset').disabled = isDefault(c);

    const colors = $('d-colors');
    colors.textContent = '';
    const base = def.colors && def.colors.length ? def.colors : ['#000000', '#ffffff'];
    for (let i = 0; i < 4; i++) {
      const input = document.createElement('input');
      input.type = 'color';
      input.title = 'Colour ' + (i + 1);
      input.value = (c.colors[i] || base[i % base.length]).toLowerCase();
      input.oninput = () => {
        const list = [0, 1, 2, 3].map((j) => customOf(selected).colors[j] || null);
        list[i] = input.value;
        saveCustom({ colors: list });
      };
      colors.appendChild(input);
    }

    const box = $('d-sliders');
    box.textContent = '';
    const times = (v) => v.toFixed(2) + '×';
    slider(box, 'Shift all colours', c.hue, -180, 180, (v) => saveCustom({ hue: v }), (v) => Math.round(v) + '\u00b0');
    slider(box, 'Speed', c.speed, 0, 3, (v) => saveCustom({ speed: v }), times);
    const params = def.parameters || {};
    for (const key of Object.keys(def.controls || {})) {
      if (!(key in params)) continue;
      const ctl = def.controls[key];
      slider(box, ctl.label || key, key in c.params ? c.params[key] : params[key], ctl.min, ctl.max,
        (v) => saveCustom({ params: { ...customOf(selected).params, [key]: v } }));
    }
    group(box, 'Look');
    slider(box, 'Brightness', c.brightness, 0.3, 1.5, (v) => saveCustom({ brightness: v }), times);
    slider(box, 'Contrast', c.contrast, 0.5, 1.5, (v) => saveCustom({ contrast: v }), times);
    slider(box, 'Saturation', c.saturation, 0, 2, (v) => saveCustom({ saturation: v }), times);
    slider(box, 'Dark corners', c.vignette, 0, 1.5, (v) => saveCustom({ vignette: v }));
    group(box, 'Performance');
    slider(box, 'Sharpness', c.quality, 0.3, 1, (v) => saveCustom({ quality: v }), (v) => Math.round(v * 100) + '%');
    applyPreview();
  }

  // HSV helpers for "Shuffle colours": each colour keeps its own saturation and brightness
  // (dark backgrounds stay dark) and gets a hue from a random colour-wheel scheme.
  function toHsv(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    let h = 0;
    if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, max ? d / max : 0, max];
  }
  function toHex(h, s, v) {
    const f = (n) => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); };
    return '#' + f(5) + f(3) + f(1);
  }
  $('d-shuffle').onclick = () => {
    const def = byId.get(selected);
    const base = def.colors && def.colors.length ? def.colors : ['#000000', '#ffffff'];
    const schemes = [[0, 30, 60, -30], [0, 180, 30, 210], [0, 120, 240, 60], [0, 0, 150, 210]];
    const scheme = schemes[Math.floor(Math.random() * schemes.length)], start = Math.random() * 360;
    saveCustom({ hue: 0, colors: [0, 1, 2, 3].map((i) => {
      let [, s, v] = toHsv(base[i % base.length]);
      if (s < 0.15 && v > 0.25 && v < 0.9) s = 0.35; // greys have no hue to change
      return toHex((start + scheme[i] + 360) % 360, s, v);
    }) });
    renderDetail();
  };
  $('d-fav').onclick = () => window.api.toggleFavorite(selected);
  $('d-set').onclick = () => window.api.set({ current: selected, enabled: true });
  $('d-touch').onchange = () => { saveCustom({ touch: $('d-touch').checked }); renderDetail(); };
  $('d-reset').onclick = () => {
    delete state.customs[selected];
    window.api.setCustom(selected, null);
    renderDetail();
  };

  const preview = $('preview');
  const point = (e, down) => {
    const r = preview.getBoundingClientRect();
    engine.pointer((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height, down);
  };
  preview.addEventListener('pointermove', (e) => point(e, false));
  preview.addEventListener('pointerdown', (e) => point(e, true));

  // ---- settings ---------------------------------------------------------------------------

  function renderSettings() {
    $('s-enabled').checked = state.enabled;
    $('s-mouse').checked = state.mouse;
    $('s-speed').value = state.speed;
    $('s-speed-out').textContent = state.speed.toFixed(2) + '×';
    $('s-battery').checked = state.pauseOnBattery;
    $('s-autofav').checked = state.autoFavorites;
    $('s-autofav-hint').textContent = state.favorites.length
      ? 'Automatic changes and the shortcut pick from your ' + state.favorites.length + ' favourites only.'
      : 'You have no favourites yet, so all wallpapers are used.';
    $('s-hotkey').checked = state.hotkey;
    $('s-hotkey-hint').textContent = state.hotkeyLabel.split('+').join(' + ') + ' switches to a random wallpaper from anywhere.';
    if (document.activeElement !== $('s-dim')) $('s-dim').value = state.dim;
    $('s-dim-out').textContent = Math.round(state.dim * 100) + '% darker';
    $('s-night').checked = state.nightDim;
    for (const b of document.querySelectorAll('[data-auto]')) b.classList.toggle('active', Number(b.dataset.auto) === state.autoChange);
    $('s-login').checked = state.launchAtLogin;
    for (const b of document.querySelectorAll('[data-fps]')) b.classList.toggle('active', Number(b.dataset.fps) === state.fps);
    if (!$('s-update-text').textContent) $('s-update-text').textContent = 'You have version ' + state.version + '.';
    $('tray-word').textContent = state.platform === 'darwin' ? 'menu bar' : 'system tray (next to the clock)';
    const banner = $('banner');
    banner.hidden = !state.attachError;
    banner.textContent = state.attachError ? "The wallpaper couldn't be placed behind the desktop icons: " + state.attachError : '';
  }

  $('s-enabled').onchange = (e) => window.api.set({ enabled: e.target.checked });
  $('s-mouse').onchange = (e) => window.api.set({ mouse: e.target.checked });
  $('s-autofav').onchange = (e) => window.api.set({ autoFavorites: e.target.checked });
  $('s-hotkey').onchange = (e) => window.api.set({ hotkey: e.target.checked });
  $('s-night').onchange = (e) => window.api.set({ nightDim: e.target.checked });
  $('s-dim').oninput = (e) => window.api.set({ dim: Number(e.target.value) });
  for (const b of document.querySelectorAll('[data-auto]')) b.onclick = () => window.api.set({ autoChange: Number(b.dataset.auto) });
  $('s-battery').onchange = (e) => window.api.set({ pauseOnBattery: e.target.checked });
  $('s-login').onchange = (e) => window.api.set({ launchAtLogin: e.target.checked });
  $('s-speed').oninput = (e) => { $('s-speed-out').textContent = Number(e.target.value).toFixed(2) + '×'; window.api.set({ speed: Number(e.target.value) }); };
  for (const b of document.querySelectorAll('[data-fps]')) b.onclick = () => window.api.set({ fps: Number(b.dataset.fps) });
  $('s-update-check').onclick = async () => {
    $('s-update-text').textContent = 'Checking…';
    const r = await window.api.checkUpdate();
    $('s-update-open').hidden = !r.newer;
    $('s-update-text').textContent = r.error ? r.error
      : r.newer ? 'Version ' + r.latest + ' is available. You have ' + r.current + '.'
      : 'You have the newest version (' + r.current + ').';
  };
  $('s-update-open').onclick = () => window.api.openExternal('releases');

  // ---- tabs, search, state ----------------------------------------------------------------

  function showTab(name) {
    $('browse').hidden = name !== 'browse';
    $('settings').hidden = name !== 'settings';
    $('tab-browse').classList.toggle('active', name === 'browse');
    $('tab-settings').classList.toggle('active', name === 'settings');
    $('search').style.visibility = name === 'browse' ? 'visible' : 'hidden';
    applyPreview();
  }
  $('tab-browse').onclick = () => showTab('browse');
  $('tab-settings').onclick = () => showTab('settings');
  $('search').oninput = (e) => { query = e.target.value; renderGrid(); };
  document.addEventListener('visibilitychange', applyPreview);

  window.api.onState((s) => {
    const dragging = document.activeElement && document.activeElement.type === 'range';
    state = s;
    renderGrid();
    renderSettings();
    // Don't rebuild the sliders under the user's fingers; our own edits are already shown.
    if (!dragging && document.activeElement.type !== 'color') renderDetail(); else applyPreview();
  });

  renderChips();
  renderGrid();
  renderDetail();
  renderSettings();
})();
