// One camera entry for repeatable review views, saved frames and showcase flights.
// The controller owns camera/time/storage state; this panel only renders controls.
import { S, L, on } from './state.js';
import { MAX_CAMERA_FILE_BYTES } from './camera-state.js';

const T = {
  title: { zh: '镜头', ja: 'カメラ', en: 'Camera' },
  close: { zh: '收起镜头面板', ja: 'カメラパネルを閉じる', en: 'Close camera panel' },
  mode: { zh: '镜头模式', ja: 'カメラモード', en: 'Camera mode' },
  free: { zh: '自由预览', ja: '自由操作', en: 'Free view' },
  map: { zh: '地图浏览', ja: '地図操作', en: 'Map view' },
  presets: { zh: '常用视角', ja: '定番の視点', en: 'Review views' },
  presetHint: { zh: '固定构图、秋季、14 时与光照，便于对比版本', ja: '構図・秋・14時・光を固定してバージョンを比較', en: 'Fixed framing, autumn, 14:00 and lighting for version comparison' },
  favorites: { zh: '收藏镜头', ja: '保存した視点', en: 'Saved views' },
  name: { zh: '镜头名称', ja: '視点の名前', en: 'View name' },
  placeholder: { zh: '给当前镜头起个名字', ja: '今の視点に名前をつける', en: 'Name the current view' },
  save: { zh: '保存', ja: '保存', en: 'Save' },
  empty: { zh: '把喜欢的构图存下来，随时回到这里。', ja: '気に入った構図を保存して、またここへ。', en: 'Save a frame to return to it later.' },
  defaultName: { zh: '镜头', ja: '視点', en: 'View' },
  remove: { zh: '删除镜头', ja: '視点を削除', en: 'Delete view' },
  copy: { zh: '复制当前视角', ja: '今の視点をコピー', en: 'Copy current view' },
  copySaved: { zh: '复制镜头链接', ja: '視点のリンクをコピー', en: 'Copy view link' },
  export: { zh: '导出', ja: '書き出す', en: 'Export' },
  import: { zh: '导入', ja: '読み込む', en: 'Import' },
  exportTitle: { zh: '导出镜头，用于其他版本', ja: '別のバージョン用に視点を書き出す', en: 'Export views for another version' },
  importTitle: { zh: '从文件导入镜头', ja: 'ファイルから視点を読み込む', en: 'Import views from a file' },
  showcase: { zh: '展示镜头', ja: 'カメラツアー', en: 'Showcase' },
  opening: { zh: '日间开场', ja: '昼のオープニング', en: 'Daytime opening' },
  night: { zh: '夜景开场', ja: '夜のオープニング', en: 'Night opening' },
  lighting: { zh: '光照演示', ja: '光の演出', en: 'Lighting reveal' },
  lightingHint: { zh: '同一时刻对比补光，结束后恢复', ja: '同じ時刻で補助光を比較し、終了後に元へ戻す', en: 'Compare fill at the same time; restore when finished' },
  lightingRange: { zh: '补光强度', ja: '補助光の強さ', en: 'Fill strength' },
  natural: { zh: '弱补光', ja: '補助光弱', en: 'Low fill' },
  designed: { zh: '原有光照', ja: '元の光', en: 'Original lighting' },
  pause: { zh: '暂停', ja: '一時停止', en: 'Pause' },
  resume: { zh: '继续', ja: '再開', en: 'Resume' },
  stop: { zh: '结束播放', ja: '再生を終了', en: 'End playback' },
  skip: { zh: '跳过开场', ja: 'スキップ', en: 'Skip' },
  progress: { zh: '镜头播放进度', ja: 'カメラツアーの進行', en: 'Camera playback progress' },
  copied: { zh: '视角链接已复制', ja: '視点のリンクをコピーしました', en: 'View link copied' },
  copyFailed: { zh: '暂时无法复制链接，请重试。', ja: 'リンクをコピーできませんでした。もう一度お試しください。', en: 'Could not copy the link. Please try again.' },
  copyManually: { zh: '选中下方链接，手动复制。', ja: '下のリンクを選択してコピーしてください。', en: 'Select the link below to copy it.' },
  link: { zh: '视角链接', ja: '視点のリンク', en: 'View link' },
  saved: { zh: '镜头已保存', ja: '視点を保存しました', en: 'View saved' },
  sessionSaved: { zh: '镜头暂存在本次页面，可导出带走。', ja: 'このページに視点を保存しました。書き出して持ち出せます。', en: 'Views saved for this page. Export to keep them.' },
  removed: { zh: '镜头已删除', ja: '視点を削除しました', en: 'View deleted' },
  exported: { zh: '镜头已导出', ja: '視点を書き出しました', en: 'Views exported' },
  imported: { zh: '已导入镜头', ja: '視点を読み込みました', en: 'Views imported' },
  invalidFile: { zh: '无法读取这个镜头文件。', ja: 'この視点ファイルを読み込めませんでした。', en: 'Could not read this views file.' },
  failed: { zh: '未完成，请重试。', ja: '完了できませんでした。もう一度お試しください。', en: 'Could not complete that. Please try again.' }
};

const paths = {
  camera: '<path class="f" d="M3 7.5h4l1.6-2.7h6.8L17 7.5h4v12H3z"/><circle cx="12" cy="13.3" r="3.4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  link: '<path d="m9 15 6-6M8 16.5l-1.5 1.6a3.8 3.8 0 0 1-5.4-5.4l4.1-4.1a3.8 3.8 0 0 1 5.4 0M16 7.5l1.5-1.6a3.8 3.8 0 0 0-5.4-5.4L8 4.6a3.8 3.8 0 0 0 0 5.4" transform="translate(2 2) scale(.88)"/>',
  trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7M14 10v7"/>',
  play: '<path class="f" d="m8 5 11 7-11 7z"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  stop: '<rect class="f" x="6" y="6" width="12" height="12" rx="2"/>',
  down: '<path d="m7 9 5 5 5-5"/>',
  sun: '<circle class="f" cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
  moon: '<path class="f" d="M19.7 15.2A8.3 8.3 0 0 1 8.8 4.3 8.3 8.3 0 1 0 19.7 15.2z"/>',
  light: '<path class="f" d="M12 3c.8 5.2 3 7.4 8.2 8.2-5.2.8-7.4 3-8.2 8.2-.8-5.2-3-7.4-8.2-8.2C9 10.4 11.2 8.2 12 3z"/>'
};
const icon = name => `<svg class="gl" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ''}</svg>`;
const el = (tag, cls, text) => {
  const node = document.createElement(tag); if (cls) node.className = cls;
  if (text != null) node.textContent = text; return node;
};

export function mountCameraPanel(api) {
  const query = new URLSearchParams(location.search);
  const review = query.has('camera') || query.get('review') === 'camera' || query.has('dev');
  const host = el('div', 'camera-tools'); host.id = 'camera-tools';
  const toggle = el('button', 'camera-toggle'); toggle.type = 'button';
  toggle.innerHTML = icon('camera'); const toggleLabel = el('span'); toggle.append(toggleLabel);
  toggle.setAttribute('aria-controls', 'camera-panel'); toggle.setAttribute('aria-expanded', 'false'); toggle.hidden = !review;
  const panel = el('section', 'camera-panel'); panel.id = 'camera-panel'; panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'camera-panel-title');
  const header = el('header', 'camera-head'), heading = el('h2'); heading.id = 'camera-panel-title';
  const translations = [], titles = [], labels = [];
  const translate = (node, key) => { translations.push([node, key]); return node; };
  const title = (node, key) => { titles.push([node, key]); return node; };
  const label = (node, key) => { labels.push([node, key]); return node; };
  const feedback = el('p', 'camera-feedback'); feedback.hidden = true; feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  let feedbackTimer, disposed = false, current = api.snapshot(), listLanguage = '', presetLanguage = '';
  let listItems = [], presetItems = [], presetButtons = [];
  const report = (key, suffix = '') => {
    clearTimeout(feedbackTimer); feedback.textContent = L(T[key]) + suffix; feedback.hidden = false;
    feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 4500);
  };
  const run = (action, failure = 'failed') => Promise.resolve().then(action).catch(() => report(failure));
  const button = (key, action, symbol, cls = '') => {
    const b = el('button', cls); b.type = 'button';
    if (symbol) b.innerHTML = icon(symbol);
    if (key) b.append(translate(el('span'), key));
    if (action) b.addEventListener('click', () => run(action));
    return b;
  };
  const setOpen = (open, focus = false) => {
    panel.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
    host.classList.toggle('is-open', open); syncPlayer(current);
    if (open && focus) close.focus({ preventScroll: true });
    else if (!open && focus) (toggle.hidden ? document.getElementById('bLegend') : toggle)?.focus({ preventScroll: true });
  };
  const close = label(button(null, () => setOpen(false, true), 'close', 'camera-icon-button'), 'close');
  translate(heading, 'title'); header.append(heading, close); panel.append(header);

  const modes = label(el('div', 'camera-modes'), 'mode'); modes.setAttribute('role', 'group');
  const modeButtons = ['free', 'map'].map(mode => {
    const b = button(mode, () => api.setMode(mode)); b.dataset.cameraMode = mode;
    b.setAttribute('aria-pressed', 'false'); modes.append(b); return b;
  });
  panel.append(modes, translate(el('h3', 'camera-section-title'), 'presets'));
  const presets = el('div', 'camera-presets'); panel.append(presets);
  const manualLink = label(el('input', 'camera-link'), 'link'); manualLink.type = 'text'; manualLink.readOnly = true; manualLink.hidden = true;
  manualLink.addEventListener('focus', () => manualLink.select());
  manualLink.addEventListener('click', () => manualLink.select());
  const copyView = async id => {
    manualLink.hidden = true;
    if (await api.copyLink(id)) { report('copied'); return; }
    const url = api.linkURL?.(id);
    if (!url) { report('copyFailed'); return; }
    manualLink.value = url; manualLink.hidden = false; manualLink.focus(); manualLink.select(); report('copyManually');
  };
  const copyCurrent = button('copy', () => copyView(), 'link', 'camera-copy-current');
  panel.append(copyCurrent);

  const accordion = (key, open = false) => {
    const details = el('details', 'camera-group'); details.open = open;
    const summary = el('summary'); summary.append(translate(el('span'), key));
    const chevron = el('span', 'camera-chevron'); chevron.innerHTML = icon('down'); summary.append(chevron);
    details.append(summary); panel.append(details); return { details, summary };
  };
  const favorites = accordion('favorites');
  const count = el('span', 'camera-count'); favorites.summary.insertBefore(count, favorites.summary.lastElementChild);
  const form = el('form', 'camera-save'), name = el('input'); name.type = 'text'; name.maxLength = 60;
  name.autocomplete = 'off'; name.id = 'camera-view-name'; name.setAttribute('enterkeyhint', 'done'); label(name, 'name');
  const save = button('save'); save.type = 'submit';
  form.append(name, save); favorites.details.append(form);
  const saved = el('div', 'camera-saved'), empty = translate(el('p', 'camera-empty'), 'empty');
  favorites.details.append(saved, empty);
  form.addEventListener('submit', e => {
    e.preventDefault();
    run(async () => {
      const entered = name.value.trim() || `${L(T.defaultName)} ${(api.snapshot().saved?.length || 0) + 1}`;
      await api.save(entered); name.value = ''; report(api.snapshot().memoryOnly ? 'sessionSaved' : 'saved');
    });
  });
  const transfer = el('div', 'camera-transfer');
  const file = el('input'); file.type = 'file'; file.accept = 'application/json,.json'; file.hidden = true;
  const exportButton = title(button('export', () => {
    const blob = new Blob([JSON.stringify(api.exportData(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = el('a');
    link.href = url; link.download = 'niigata-camera-views.json'; link.hidden = true;
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); report('exported');
  }), 'exportTitle');
  const importButton = title(button('import', () => file.click()), 'importTitle');
  file.addEventListener('change', () => run(async () => {
    const selected = file.files?.[0]; file.value = '';
    if (!selected) return;
    if (selected.size > MAX_CAMERA_FILE_BYTES) throw new RangeError('View file too large');
    const n = await api.importData(JSON.parse(await selected.text()));
    report(api.snapshot().memoryOnly ? 'sessionSaved' : 'imported', Number.isFinite(n) ? ` · ${n}` : '');
  }, 'invalidFile'));
  transfer.append(exportButton, importButton, file); favorites.details.append(transfer);

  const showcase = accordion('showcase', true), shows = el('div', 'camera-shows');
  const showButtons = ['opening', 'night', 'lighting'].map((id, i) => {
    const b = button(id, () => api.play(id), ['sun', 'moon', 'light'][i]);
    if (id === 'lighting') title(b, 'lightingHint');
    b.dataset.cameraSequence = id; b.setAttribute('aria-pressed', 'false'); shows.append(b); return b;
  });
  showcase.details.append(shows);
  let mix;
  if (typeof api.setLightingMix === 'function') {
    const lighting = el('label', 'camera-lighting'), ends = el('span', 'camera-lighting-ends');
    ends.append(translate(el('span'), 'natural'), translate(el('span'), 'designed'));
    mix = el('input'); mix.type = 'range'; mix.min = '0'; mix.max = '1'; mix.step = '.01'; label(mix, 'lightingRange');
    mix.addEventListener('input', () => run(() => api.setLightingMix(Number(mix.value))));
    lighting.append(ends, mix); showcase.details.append(lighting);
  }

  // One transport moves with the panel, so a fresh opening always has an exit.
  const transport = el('div', 'camera-transport'), playingName = el('span', 'camera-playing-name');
  const progress = label(el('progress', 'camera-progress'), 'progress'); progress.max = 1; progress.value = 0;
  const pause = button(null, () => api.pause(), 'pause', 'camera-icon-button camera-pause');
  const pauseText = el('span'); pause.append(pauseText);
  const stop = label(button(null, () => api.stop(), 'stop', 'camera-icon-button camera-stop'), 'stop'); stop.append(translate(el('span', 'camera-skip'), 'skip'));
  const controls = el('div', 'camera-player-controls'); controls.append(playingName, pause, stop);
  transport.append(controls, progress); transport.hidden = true;
  panel.append(feedback, manualLink); host.append(toggle, panel, transport); (document.querySelector('.side') || document.body).append(host);

  function syncPlayer(s) {
    const active = Boolean(s.playing || s.paused);
    transport.hidden = !active;
    host.classList.toggle('is-playing', active);
    // Reparent only when the panel actually opens/closes, retaining keyboard focus.
    const destination = panel.hidden ? host : panel;
    if (transport.parentNode !== destination) {
      if (panel.hidden) host.append(transport);
      else panel.insertBefore(transport, feedback);
    }
    const sequence = ['opening', 'night', 'lighting'].includes(s.sequenceId) ? s.sequenceId : 'showcase';
    playingName.textContent = typeof s.status === 'string' && s.status ? s.status : L(T[sequence]); playingName.title = playingName.textContent;
    const pauseKey = s.paused ? 'resume' : 'pause';
    pause.setAttribute('aria-label', L(T[pauseKey])); pause.title = L(T[pauseKey]); pauseText.textContent = L(T[pauseKey]);
    const nextIcon = s.paused ? 'play' : 'pause';
    if (pause.dataset.icon !== nextIcon) { pause.querySelector('svg')?.remove(); pause.insertAdjacentHTML('afterbegin', icon(nextIcon)); pause.dataset.icon = nextIcon; }
    progress.value = Math.max(0, Math.min(1, Number(s.progress) || 0));
    progress.setAttribute('aria-valuetext', `${Math.round(progress.value * 100)}%`);
    showButtons.forEach(b => b.setAttribute('aria-pressed', String(active && b.dataset.cameraSequence === s.sequenceId)));
  }

  function render(s = api.snapshot()) {
    if (disposed) return; current = s;
    modeButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cameraMode === s.mode)));
    const views = s.presets || [], entries = s.saved || [];
    if (presetLanguage !== S.lang || views.length !== presetItems.length ||
        views.some((v, i) => v.id !== presetItems[i].id || (L(v.label) || v.id) !== presetItems[i].label)) {
      presetLanguage = S.lang; presetItems = views.map(v => ({ id: v.id, label: L(v.label) || v.id }));
      presetButtons = []; presets.replaceChildren();
      for (const view of views) {
        const b = button(null, () => api.go(view.id)); b.textContent = L(view.label) || view.id;
        b.dataset.cameraView = view.id; b.title = `${b.textContent} · ${L(T.presetHint)}`; b.setAttribute('aria-pressed', 'false'); presets.append(b); presetButtons.push(b);
      }
    }
    presetButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cameraView === s.activeId)));
    if (listLanguage !== S.lang || entries.length !== listItems.length ||
        entries.some((v, i) => v.id !== listItems[i].id || v.name !== listItems[i].name)) {
      listLanguage = S.lang; listItems = entries.map(({ id, name }) => ({ id, name })); saved.replaceChildren();
      for (const view of entries) {
        const row = el('div', 'camera-saved-row'), go = button(null, () => api.go(view.id), null, 'camera-saved-name');
        go.textContent = view.name; go.title = view.name; go.dataset.savedCamera = view.id;
        const copy = button(null, () => copyView(view.id), 'link', 'camera-icon-button');
        copy.title = L(T.copySaved); copy.setAttribute('aria-label', `${L(T.copySaved)} · ${view.name}`);
        const remove = button(null, async () => { await api.remove(view.id); report('removed'); }, 'trash', 'camera-icon-button');
        remove.title = L(T.remove); remove.setAttribute('aria-label', `${L(T.remove)} · ${view.name}`);
        row.append(go, copy, remove); saved.append(row);
      }
    }
    count.textContent = entries.length ? String(entries.length) : ''; empty.hidden = entries.length > 0;
    if (mix && document.activeElement !== mix) mix.value = String(Number.isFinite(s.lightingMix) ? s.lightingMix : 1);
    syncPlayer(s);
  }

  function language() {
    if (disposed) return;
    translations.forEach(([node, key]) => { node.textContent = L(T[key]); });
    titles.forEach(([node, key]) => { node.title = L(T[key]); });
    labels.forEach(([node, key]) => { node.setAttribute('aria-label', L(T[key])); });
    toggleLabel.textContent = L(T.title); toggle.title = L(T.title); toggle.setAttribute('aria-label', L(T.title));
    name.placeholder = L(T.placeholder); feedback.hidden = true; render();
  }
  toggle.addEventListener('click', () => setOpen(panel.hidden));
  on('camera-panel', () => setOpen(true, true));
  const keydown = e => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (!panel.hidden) { e.preventDefault(); e.stopPropagation(); setOpen(false, true); }
    else if (current.playing || current.paused) { e.preventDefault(); e.stopPropagation(); run(() => api.stop()); }
  };
  document.addEventListener('keydown', keydown, true);
  on('lang', language);
  const unsubscribe = api.subscribe(render);
  language();
  if (review) setOpen(true);
  return () => {
    disposed = true; clearTimeout(feedbackTimer); unsubscribe?.();
    document.removeEventListener('keydown', keydown, true); host.remove();
  };
}
