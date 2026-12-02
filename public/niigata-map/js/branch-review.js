// Optional branch controls; a collapsible inspector can also opt into ?dev.
export function mountBranchReview({ id, title, controls = [], collapsible = false, allowDev = false, toggleLabel = '检查' } = {}) {
  const query = new URLSearchParams(location.search);
  if (!id || (query.get('review') !== id && !(allowDev && query.has('dev')))) return () => {};
  if (!Array.isArray(controls) || controls.length > 12) throw new TypeError('Invalid review controls');
  const panel = document.createElement('section');
  panel.dataset.branchReview = id;
  panel.setAttribute('aria-label', title || id);
  Object.assign(panel.style, {
    position: 'fixed', zIndex: '95', right: '12px', bottom: '12px', maxWidth: '270px',
    padding: '10px 12px', borderRadius: '8px', background: '#f9f7f1ef',
    color: '#24425a', boxShadow: '0 3px 18px #0002', font: '13px/1.4 system-ui'
  });
  const header = document.createElement('div'), heading = document.createElement('strong');
  header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:16px';
  heading.textContent = title || id;
  header.append(heading); panel.append(header);
  const refresh = [];
  const button = (label, run) => {
    const input = document.createElement('button');
    input.type = 'button'; input.textContent = label;
    input.onclick = () => Promise.resolve().then(run).catch(console.error);
    return input;
  };
  for (const control of controls) {
    if (!control || typeof control.label !== 'string') throw new TypeError('Invalid review control');
    const row = document.createElement(['button', 'buttons'].includes(control.type) ? 'div' : 'label');
    row.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:8px';
    const caption = document.createElement('span');
    caption.textContent = control.label;
    row.append(caption);
    let input;
    if (control.type === 'buttons') {
      if (!Array.isArray(control.buttons) || !control.buttons.length || control.buttons.length > 4)
        throw new TypeError('Invalid review button group');
      row.style.cssText = 'display:flex;flex-direction:column;align-items:stretch;gap:6px;margin-top:8px';
      caption.style.cssText = 'font-size:11px;color:var(--muted,#6a8599)';
      input = document.createElement('div');
      input.style.cssText = `display:grid;grid-template-columns:repeat(${control.buttons.length},1fr);gap:5px`;
      input.setAttribute('role', 'group'); input.setAttribute('aria-label', control.label);
      for (const action of control.buttons) {
        if (typeof action?.label !== 'string' || typeof action.run !== 'function') throw new TypeError('Invalid review button');
        input.append(button(action.label, action.run));
      }
    } else if (control.type === 'button') {
      if (typeof control.run !== 'function') throw new TypeError('A button needs run');
      input = button(control.actionLabel || '播放', control.run);
    } else {
      if (typeof control.get !== 'function' || typeof control.set !== 'function')
        throw new TypeError('A review control needs get and set');
      input = document.createElement('input');
      if (control.type === 'boolean') {
        input.type = 'checkbox'; input.checked = Boolean(control.get());
        input.onchange = () => control.set(input.checked);
        refresh.push(() => { input.checked = Boolean(control.get()); });
      } else if (control.type === 'number') {
        input.type = 'range'; input.min = control.min ?? 0; input.max = control.max ?? 1;
        input.step = control.step ?? .1; input.value = control.get();
        input.oninput = () => control.set(Number(input.value));
        refresh.push(() => { input.value = control.get(); });
      } else throw new TypeError('Unknown review control type');
    }
    input.setAttribute('aria-label', control.type === 'button' && control.actionLabel ? `${control.label}：${control.actionLabel}` : control.label);
    row.append(input); panel.append(row);
  }
  if (!collapsible) {
    document.body.append(panel);
    return () => panel.remove();
  }

  const host = document.createElement('div'), toggle = document.createElement('button'), style = document.createElement('style');
  host.className = 'branch-inspector';
  style.textContent = `
    .branch-inspector{position:fixed;z-index:95;right:max(16px,env(safe-area-inset-right,0px));bottom:max(16px,env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;align-items:flex-end;gap:8px;color:var(--ink,#24425a);font:12px/1.4 var(--body,system-ui)}
    .branch-inspector>section{box-sizing:border-box;width:224px;max-width:calc(100vw - 32px);padding:12px;border:1px solid var(--edge,#24425a1a);border-radius:14px;background:var(--glass,#fffaf0);box-shadow:var(--shadow,0 3px 18px #0002)}
    .branch-inspector strong{font-size:12px;font-weight:600}
    .branch-inspector button{min-height:30px;border:1px solid var(--edge,#24425a1a);border-radius:8px;padding:5px 8px;background:transparent;color:inherit;font:inherit;cursor:pointer}
    .branch-inspector button:hover{background:var(--soft,#eef4f8)}
    .branch-inspector input{accent-color:var(--ink,#24425a)}
    .branch-inspector>.branch-inspector-toggle{border-radius:999px;padding:5px 12px;background:var(--glass,#fffaf0);box-shadow:var(--shadow-sm,0 2px 8px #0002)}
    .branch-inspector>.branch-inspector-toggle[aria-expanded="true"]{background:var(--ink,#24425a);color:var(--paper,#fff)}
    .branch-inspector .branch-inspector-close{border:0;min-height:24px;width:24px;padding:0;font-size:18px;line-height:1;color:var(--muted,#6a8599)}
    @media(max-width:820px){.branch-inspector{bottom:160px}}
  `;
  panel.removeAttribute('style');
  panel.id = `branch-review-${id}`; panel.hidden = true;
  toggle.type = 'button'; toggle.className = 'branch-inspector-toggle'; toggle.textContent = toggleLabel;
  toggle.setAttribute('aria-label', `开发工具：${title || id}`);
  toggle.setAttribute('aria-controls', panel.id); toggle.setAttribute('aria-expanded', 'false');
  const setOpen = (open, focusToggle = false) => {
    panel.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
    if (open) refresh.forEach(sync => sync());
    else if (focusToggle) toggle.focus({ preventScroll: true });
  };
  toggle.onclick = () => setOpen(panel.hidden);
  const close = button('×', () => setOpen(false, true));
  close.className = 'branch-inspector-close'; close.setAttribute('aria-label', `收起${title || id}`);
  header.append(close);
  const keydown = e => {
    if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); e.stopPropagation(); setOpen(false, true); }
  };
  const outside = e => { if (!panel.hidden && !host.contains(e.target)) setOpen(false); };
  document.addEventListener('keydown', keydown, true);
  document.addEventListener('pointerdown', outside);
  host.append(style, panel, toggle); document.body.append(host);
  return () => {
    document.removeEventListener('keydown', keydown, true);
    document.removeEventListener('pointerdown', outside);
    host.remove();
  };
}
