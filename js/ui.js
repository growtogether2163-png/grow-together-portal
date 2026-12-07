import { TONE } from './config.js';

// ───────── DOM helper: never uses innerHTML for data, so client text can't inject code ─────────
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v; // only ever used with our own static SVG icons
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
// Native append() prints null/false as text; skip empty slots everywhere in the app.
{
  const nativeAppend = Element.prototype.append;
  Element.prototype.append = function (...nodes) {
    return nativeAppend.apply(this, nodes.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false));
  };
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

// ───────── Icons (static, trusted) ─────────
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.5 3.3-5.5 6.5-5.5s5.9 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.6c2.6.2 4.6 2 5.2 5.4"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  folder: '<path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H10l2 2.5h6.5A2.5 2.5 0 0 1 21 9v9.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5z"/>',
  check: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7.5 12.5 3 3 6-6.5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  rupee: '<path d="M6 4h12M6 9h12M14.5 4c3.5 0 3.5 10-3 10H7l8 7"/>',
  funnel: '<path d="M3 4h18l-7 8.5V20l-4-2v-5.5z"/>',
  inbox: '<path d="M3 13.5 5.5 5h13l2.5 8.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 13.5h5l1.5 2.5h5l1.5-2.5h5"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.5 11.5 9-9M17 6l3 3M14.5 8.5l2 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  whatsapp: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.8z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1-.4-1.6-1-2-2l1-1-1-2z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  message: '<path d="M4 5h16v11H9l-5 4z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M3 10h18M16 15h2M6 6l9-3 2 3"/>',
  payroll: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
  pie: '<path d="M12 3v9h9A9 9 0 1 1 12 3z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  bank: '<path d="M3 10h18L12 4zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  send: '<path d="M21 3 3 10.5l7 2.5 2.5 7z"/><path d="m21 3-11 10"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  upload: '<path d="M12 16V5M7 10l5-5 5 5M4 20h16"/>',
  megaphone: '<path d="M3 10v4h3l8 5V5L6 10z"/><path d="M17 9a3.5 3.5 0 0 1 0 6M6 14l1.5 6h3L9 15"/>',
  quote: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 12h6M9 16h4"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
};
export function icon(name, size = 18) {
  return h('span', { class: 'icon', 'aria-hidden': 'true',
    html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>` });
}

// ───────── Formatting ─────────
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN');
export const money = (v) => inr.format(Number(v || 0));
export const number = (v) => num.format(Number(v || 0));
export function date(v, opts = { day: '2-digit', month: 'short', year: 'numeric' }) {
  if (!v) return '—';
  const d = typeof v === 'string' && v.length === 10 ? new Date(v + 'T00:00:00') : new Date(v);
  return d.toLocaleDateString('en-IN', opts);
}
export const monthLabel = (v) => date(v, { month: 'long', year: 'numeric' });
export function iso(d) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
export const today = () => iso(new Date());
export function daysFromToday(v) {
  if (!v) return null;
  return Math.round((new Date(v + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
}
export function timeAgo(v) {
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return date(v);
}
export function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'GT';
}
export function safeUrl(u) {
  try { const x = new URL(u); return ['http:', 'https:'].includes(x.protocol) ? x.href : null; } catch { return null; }
}

export function pill(label) {
  if (!label) return h('span', { class: 'muted' }, '—');
  return h('span', { class: `pill tone-${TONE[String(label).toLowerCase()] || 'gray'}` }, label);
}

// ───────── Toasts ─────────
export function toast(msg, kind = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts' }); document.body.append(box); }
  const t = h('div', { class: `toast ${kind}` }, msg);
  box.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, kind === 'error' ? 6000 : 3000);
}

// ───────── Modal ─────────
export function modal(title, body, { wide = false } = {}) {
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } },
    h('div', { class: `modal ${wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'modal-head' }, h('h3', {}, title),
        h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, icon('x'))),
      h('div', { class: 'modal-body' }, body)));
  document.body.append(back);
  document.addEventListener('keydown', onKey);
  setTimeout(() => back.querySelector('input,select,textarea')?.focus(), 30);
  return close;
}

export function confirmBox(message, okLabel = 'Delete') {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); close(); } };
    const close = modal('Are you sure?', h('div', {},
      h('p', {}, message),
      h('div', { class: 'form-actions' },
        h('button', { class: 'btn ghost', onclick: () => finish(false) }, 'Cancel'),
        h('button', { class: 'btn danger', onclick: () => finish(true) }, okLabel))));
  });
}

// ───────── Form builder ─────────
// field: { name, label, type: text|email|tel|url|number|date|time|textarea|select|multiselect|checkbox|month, options, required, full, help, step, min, max }
export function form(fields, values = {}, { submitLabel = 'Save', onSubmit, onDelete } = {}) {
  const f = h('form', { class: 'form-grid', novalidate: true });
  const inputs = {};
  for (const fd of fields) {
    const v = values[fd.name];
    let input;
    const id = `f_${fd.name}_${Math.random().toString(36).slice(2, 7)}`;
    if (fd.type === 'textarea') {
      input = h('textarea', { id, name: fd.name, rows: fd.rows || 3, placeholder: fd.placeholder || '' });
      input.value = v ?? '';
    } else if (fd.type === 'select') {
      input = h('select', { id, name: fd.name },
        fd.allowEmpty !== false && !fd.required ? h('option', { value: '' }, fd.emptyLabel || '—') : null,
        (fd.options || []).map((o) => {
          const [val, lab] = Array.isArray(o) ? o : [o, o];
          return h('option', { value: val, selected: String(v ?? fd.default ?? '') === String(val) }, lab);
        }));
    } else if (fd.type === 'multiselect') {
      const set = new Set(v || []);
      input = h('div', { class: 'checks', id },
        fd.options.map((o) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', value: o, checked: set.has(o) }), h('span', {}, o))));
    } else if (fd.type === 'checkbox') {
      input = h('input', { id, type: 'checkbox', name: fd.name, checked: v ?? fd.default ?? false });
    } else {
      let val = v ?? fd.default ?? '';
      if (fd.type === 'month' && val) val = String(val).slice(0, 7);
      if (fd.type === 'time' && val) val = String(val).slice(0, 5);
      input = h('input', { id, name: fd.name, type: fd.type || 'text', step: fd.step, min: fd.min, max: fd.max,
        placeholder: fd.placeholder || '', autocomplete: fd.autocomplete || 'off' });
      input.value = val;
    }
    if (fd.required && input.tagName !== 'DIV') input.required = true;
    inputs[fd.name] = { fd, input };
    f.append(h('div', { class: `field ${fd.full || fd.type === 'textarea' || fd.type === 'multiselect' ? 'full' : ''} ${fd.type === 'checkbox' ? 'inline' : ''}` },
      h('label', { for: id }, fd.label, fd.required ? h('span', { class: 'req' }, ' *') : null),
      input, fd.help ? h('small', { class: 'muted' }, fd.help) : null));
  }
  const err = h('div', { class: 'form-error', role: 'alert' });
  const saveBtn = h('button', { class: 'btn primary', type: 'submit' }, submitLabel);
  f.append(err, h('div', { class: 'form-actions full' },
    onDelete ? h('button', { class: 'btn danger ghost', type: 'button', onclick: onDelete }, icon('trash', 16), 'Delete') : null,
    h('span', { class: 'spacer' }), saveBtn));

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const out = {};
    for (const [name, { fd, input }] of Object.entries(inputs)) {
      let val;
      if (fd.type === 'multiselect') val = [...input.querySelectorAll('input:checked')].map((i) => i.value);
      else if (fd.type === 'checkbox') val = input.checked;
      else if (fd.type === 'number') val = input.value === '' ? null : Number(input.value);
      else if (fd.type === 'month') val = input.value ? input.value + '-01' : null;
      else val = input.value.trim() === '' ? null : input.value.trim();
      if (fd.required && (val === null || val === '' || (Array.isArray(val) && !val.length))) {
        err.textContent = `Please fill in “${fd.label}”.`; input.focus?.(); return;
      }
      if (fd.type === 'url' && val && !safeUrl(val)) { err.textContent = `“${fd.label}” must be a full link starting with https://`; return; }
      out[name] = val;
    }
    saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
    try { await onSubmit(out); }
    catch (ex) { err.textContent = friendlyError(ex); }
    finally { saveBtn.disabled = false; saveBtn.textContent = submitLabel; }
  });
  return f;
}

export function friendlyError(e) {
  const m = e?.message || String(e);
  if (/duplicate key/.test(m)) return 'That already exists (for example the invoice number or month is already used).';
  if (/row-level security|permission denied/.test(m)) return 'You do not have permission to do that.';
  if (/Failed to fetch|NetworkError/.test(m)) return 'No internet connection. Please try again.';
  return m;
}

export function empty(title, text, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-art' }, icon('folder', 28)),
    h('h4', {}, title), text ? h('p', { class: 'muted' }, text) : null, action || null);
}

export function loading() { return h('div', { class: 'loading' }, h('div', { class: 'spinner' }), 'Loading…'); }

// Simple sortable / searchable table
export function table(columns, rows, { onRow, searchable = true, emptyText = 'Nothing here yet.' } = {}) {
  const wrap = h('div', { class: 'table-wrap' });
  let q = '';
  let sortKey = null, dir = 1;
  const search = searchable ? h('div', { class: 'search' }, icon('search', 16),
    h('input', { type: 'search', placeholder: 'Search…', oninput: (e) => { q = e.target.value.toLowerCase(); draw(); } })) : null;
  const tbl = h('table', { class: 'tbl' });
  function draw() {
    clear(tbl);
    tbl.append(h('thead', {}, h('tr', {}, columns.map((c) => h('th', {
      class: c.align === 'right' ? 'r' : '', onclick: c.sort === false ? null : () => { dir = sortKey === c.key ? -dir : 1; sortKey = c.key; draw(); },
    }, c.label, sortKey === c.key ? (dir > 0 ? ' ↑' : ' ↓') : '')))));
    let list = rows.filter((r) => !q || columns.some((c) => String(c.text ? c.text(r) : r[c.key] ?? '').toLowerCase().includes(q)));
    if (sortKey) {
      const c = columns.find((x) => x.key === sortKey);
      list = [...list].sort((a, b) => {
        const va = c.sortValue ? c.sortValue(a) : a[sortKey], vb = c.sortValue ? c.sortValue(b) : b[sortKey];
        return (va > vb ? 1 : va < vb ? -1 : 0) * dir;
      });
    }
    const body = h('tbody');
    if (!list.length) body.append(h('tr', {}, h('td', { colspan: columns.length, class: 'muted center' }, emptyText)));
    for (const r of list) {
      body.append(h('tr', { class: onRow ? 'clickable' : '', onclick: onRow ? () => onRow(r) : null },
        columns.map((c) => h('td', { class: c.align === 'right' ? 'r' : '', 'data-label': c.label },
          c.render ? c.render(r) : (r[c.key] ?? '—')))));
    }
    tbl.append(body);
  }
  draw();
  wrap.append(search || '', h('div', { class: 'table-scroll' }, tbl));
  return wrap;
}

// Bar chart in SVG (no libraries)
export function barChart(series, { valueFormat = number, height = 180, color = 'var(--blue)' } = {}) {
  const max = Math.max(1, ...series.map((s) => s.value || 0));
  const w = Math.max(320, series.length * 64);
  const bw = Math.min(40, (w / series.length) * 0.55);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${height + 40}`);
  svg.setAttribute('class', 'chart');
  svg.setAttribute('role', 'img');
  series.forEach((s, i) => {
    const x = (w / series.length) * i + (w / series.length - bw) / 2;
    const bh = ((s.value || 0) / max) * height;
    const rect = document.createElementNS(svgNS, 'rect');
    Object.entries({ x, y: height - bh + 14, width: bw, height: Math.max(bh, 1), rx: 5, fill: color }).forEach(([k, v]) => rect.setAttribute(k, v));
    const title = document.createElementNS(svgNS, 'title'); title.textContent = `${s.label}: ${valueFormat(s.value)}`; rect.append(title);
    const val = document.createElementNS(svgNS, 'text');
    Object.entries({ x: x + bw / 2, y: height - bh + 8, 'text-anchor': 'middle', class: 'chart-val' }).forEach(([k, v]) => val.setAttribute(k, v));
    val.textContent = valueFormat(s.value);
    const lab = document.createElementNS(svgNS, 'text');
    Object.entries({ x: x + bw / 2, y: height + 32, 'text-anchor': 'middle', class: 'chart-lab' }).forEach(([k, v]) => lab.setAttribute(k, v));
    lab.textContent = s.label;
    svg.append(rect, val, lab);
  });
  return svg;
}

export function stat(label, value, sub, tone) {
  return h('div', { class: `stat ${tone ? 'tone-' + tone : ''}` },
    h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, value), sub ? h('div', { class: 'stat-sub' }, sub) : null);
}

export function progress(pct) {
  return h('div', { class: 'progress', title: `${pct}%` }, h('div', { style: { width: `${Math.max(0, Math.min(100, pct || 0))}%` } }));
}

export function csvDownload(filename, rows) {
  const esc = (v) => {
    let s = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('; ') : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  if (!rows.length) { toast('Nothing to export', 'error'); return; }
  const keys = Object.keys(rows[0]);
  const csv = [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n');
  const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })), download: filename });
  document.body.append(a); a.click(); a.remove();
}
