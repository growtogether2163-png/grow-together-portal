// Import leads from a CSV / Excel file or text pasted from Google Sheets / Excel.
// Columns are matched automatically (and can be changed), duplicates are skipped, follow-ups are created.
import { h, clear, icon, toast, friendlyError, modal, csvDownload, today, iso, number } from './ui.js';
import { sb } from './db.js';
import { session, isAdmin } from './state.js';
import { LEAD_STAGES, LEAD_SOURCES, LEAD_PRIORITY } from './config.js';

const XLSX_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';

// Portal field → words that usually appear in that column's header
const FIELDS = [
  ['business', 'Business name', ['business', 'company', 'brand', 'shop', 'firm', 'organisation', 'organization', 'store', 'clinic', 'business name', 'company name']],
  ['contact', 'Contact person', ['contact', 'name', 'full name', 'person', 'owner', 'contact name', 'customer name', 'client name']],
  ['phone', 'Phone / WhatsApp', ['phone', 'mobile', 'whatsapp', 'number', 'contact no', 'phone number', 'mobile number', 'mob', 'cell']],
  ['email', 'Email', ['email', 'e-mail', 'mail', 'email address']],
  ['city', 'City', ['city', 'location', 'area', 'town', 'place']],
  ['industry', 'Industry', ['industry', 'category', 'business type', 'niche', 'sector']],
  ['source', 'Source', ['source', 'lead source', 'platform', 'channel', 'from']],
  ['stage', 'Stage', ['stage', 'status', 'lead status', 'pipeline']],
  ['priority', 'Priority', ['priority', 'temperature', 'hot/warm/cold', 'rating']],
  ['interested_in', 'Interested in', ['interested', 'interested in', 'service', 'services', 'requirement', 'requirements', 'need']],
  ['est_value', 'Est. monthly value', ['value', 'budget', 'est value', 'est. value', 'amount', 'deal value', 'monthly budget']],
  ['next_follow_up', 'Next follow-up date', ['follow up', 'follow-up', 'followup', 'next follow up', 'next follow-up', 'follow up date', 'next call', 'callback']],
  ['social', 'Instagram / website', ['instagram', 'website', 'social', 'insta', 'url', 'link', 'handle']],
  ['notes', 'Notes', ['notes', 'note', 'remarks', 'remark', 'comments', 'comment', 'description', 'message']],
];

let xlsxPromise = null;
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!xlsxPromise) xlsxPromise = new Promise((resolve, reject) => {
    const s = h('script', { src: XLSX_LIB, async: true });
    s.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error('Excel reader did not load')));
    s.onerror = () => { xlsxPromise = null; reject(new Error('Could not load the Excel reader. Save the sheet as CSV and try again.')); };
    document.head.append(s);
  });
  return xlsxPromise;
}

// RFC-4180-ish CSV / TSV parser (quoted fields, commas and new lines inside quotes)
export function parseDelimited(text) {
  text = String(text || '').replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim = (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? '\t'
    : (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim();
export function guessMapping(headers) {
  const used = new Set(); const map = {};
  // exact matches first, then "header contains keyword"
  for (const pass of ['exact', 'contains']) {
    for (const [key, , words] of FIELDS) {
      if (map[key] !== undefined) continue;
      const idx = headers.findIndex((hd, i) => !used.has(i) && (pass === 'exact' ? words.includes(norm(hd)) : words.some((w) => w.length > 3 && norm(hd).includes(w))));
      if (idx >= 0) { map[key] = idx; used.add(idx); }
    }
  }
  return map;
}

const digits = (p) => String(p ?? '').replace(/\D/g, '');
const phoneKey = (p) => { const d = digits(p); return d.length >= 10 ? d.slice(-10) : ''; };
function cleanPhone(p) {
  let s = String(p ?? '').trim();
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(s)) s = Number(s).toFixed(0); // Excel 9.19E+11
  s = s.replace(/[^\d+]/g, '');
  return s || null;
}
function pick(value, options, fallback) {
  const v = norm(value);
  if (!v) return fallback;
  return options.find((o) => norm(o) === v) || options.find((o) => v.includes(norm(o)) || norm(o).includes(v)) || fallback;
}
export function toIsoDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return iso(v);
  const s = String(v).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Math.round((Number(s) - 25569) * 86400000)); return isNaN(d) ? null : d.toISOString().slice(0, 10); } // Excel serial
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/); // Indian order: day/month/year
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; if (Number(m[2]) <= 12) return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  const d = new Date(s);
  return isNaN(d) ? null : iso(d);
}

// Turn raw rows into lead rows. Returns { ready, dupes, skipped }
export function buildLeads(rows, map, defaults, existing) {
  const seenPhone = new Set(existing.map((l) => phoneKey(l.phone)).filter(Boolean));
  const seenEmail = new Set(existing.map((l) => String(l.email || '').toLowerCase().trim()).filter(Boolean));
  const ready = [], dupes = [], skipped = [];
  const get = (r, key) => (map[key] === undefined || map[key] === '' ? '' : r[map[key]]);
  rows.forEach((r, i) => {
    const txt = (key) => { const v = get(r, key); return v instanceof Date ? iso(v) : String(v ?? '').trim(); };
    const business = txt('business') || txt('contact');
    if (!business) { skipped.push(i); return; }
    const phone = cleanPhone(get(r, 'phone'));
    const email = txt('email').toLowerCase() || null;
    const pk = phoneKey(phone), ek = email || '';
    if (defaults.skipDupes && ((pk && seenPhone.has(pk)) || (ek && seenEmail.has(ek)))) { dupes.push({ row: i, business }); return; }
    if (pk) seenPhone.add(pk);
    if (ek) seenEmail.add(ek);
    const rawSource = txt('source');
    const source = rawSource ? pick(rawSource, LEAD_SOURCES, 'Other') : defaults.source;
    const notes = [txt('notes'), rawSource && source === 'Other' && norm(rawSource) !== 'other' ? `Source: ${rawSource}` : ''].filter(Boolean).join('\n');
    ready.push({
      business, contact: txt('contact') || null,
      phone, email, city: txt('city') || defaults.city || null, industry: txt('industry') || null, source,
      stage: pick(txt('stage'), LEAD_STAGES, defaults.stage), priority: pick(txt('priority'), LEAD_PRIORITY, defaults.priority),
      interested_in: txt('interested_in') || null, est_value: Number(String(get(r, 'est_value') ?? '').replace(/[^\d.]/g, '')) || 0,
      next_follow_up: toIsoDate(get(r, 'next_follow_up')) || defaults.followUp || null,
      social: txt('social') || null, notes: notes || null,
    });
  });
  return { ready, dupes, skipped };
}

export function importLeads({ people = [], existing = [], onDone }) {
  const admin = isAdmin();
  const me = session.user.id;
  const crmTeam = people.filter((p) => p.role === 'admin' || (p.permissions || []).includes('crm'));
  let headers = [], rows = [], map = {};
  const defaults = { source: 'Other', stage: 'New', priority: 'Warm', city: '', followUp: '', skipDupes: true, assign: admin ? '' : me };
  const body = h('div', { class: 'import' });
  let close;

  function step1() {
    const file = h('input', { type: 'file', accept: '.csv,.xlsx,.xls,.txt,.tsv' });
    const paste = h('textarea', { rows: 6, placeholder: 'Or copy the rows (with the header row) from Google Sheets or Excel and paste them here' });
    const err = h('div', { class: 'form-error' });
    const go = async (getRows) => {
      err.textContent = '';
      try {
        const all = await getRows();
        if (!all || all.length < 2) { err.textContent = 'We need a header row and at least one lead.'; return; }
        headers = all[0].map((x, i) => String(x ?? '').trim() || `Column ${i + 1}`);
        rows = all.slice(1);
        map = guessMapping(headers);
        step2();
      } catch (e) { err.textContent = e.message || String(e); }
    };
    file.addEventListener('change', () => {
      const f = file.files[0]; if (!f) return;
      go(async () => {
        if (/\.(xlsx|xls)$/i.test(f.name)) {
          const XLSX = await loadXlsx();
          const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
          const ws = wb.Sheets[wb.SheetNames[0]];
          return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }).filter((r) => r.some((c) => String(c).trim() !== ''));
        }
        return parseDelimited(await f.text());
      });
    });
    clear(body).append(
      h('ol', { class: 'steps-mini' }, h('li', { class: 'on' }, 'Choose file'), h('li', {}, 'Match columns'), h('li', {}, 'Import')),
      h('div', { class: 'dropzone' }, icon('upload', 28), h('strong', {}, 'Upload a CSV or Excel file'), h('span', { class: 'muted small' }, 'First row should be the column names. Facebook lead-form exports, IndiaMART, JustDial and Google Sheets exports all work.'), file),
      paste,
      h('div', { class: 'form-actions' },
        h('button', { class: 'btn ghost', type: 'button', onclick: template }, icon('download', 15), 'Download template'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary', type: 'button', onclick: () => { if (!paste.value.trim()) { err.textContent = 'Choose a file or paste some rows.'; return; } go(async () => parseDelimited(paste.value)); } }, 'Next →')),
      err);
  }

  function step2() {
    const preview = h('div');
    const summary = h('div', { class: 'import-summary' });
    const colSel = (key) => {
      const s = h('select', {}, h('option', { value: '' }, '— not in file —'), headers.map((hd, i) => h('option', { value: i, selected: map[key] === i }, hd)));
      s.addEventListener('change', () => { if (s.value === '') delete map[key]; else map[key] = Number(s.value); refresh(); });
      return s;
    };
    const defSel = (key, options) => { const s = h('select', {}, options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: defaults[key] === v }, l); })); s.addEventListener('change', () => { defaults[key] = s.value; refresh(); }); return s; };
    const defInp = (key, attrs) => { const i = h('input', { ...attrs, value: defaults[key] }); i.addEventListener('input', () => { defaults[key] = i.value; refresh(); }); return i; };
    const dup = h('input', { type: 'checkbox', checked: defaults.skipDupes }); dup.addEventListener('change', () => { defaults.skipDupes = dup.checked; refresh(); });
    const btn = h('button', { class: 'btn primary', type: 'button' }, 'Import');
    btn.addEventListener('click', () => run(btn));

    function refresh() {
      const { ready, dupes, skipped } = buildLeads(rows, map, defaults, existing);
      btn.textContent = `Import ${number(ready.length)} lead${ready.length === 1 ? '' : 's'}`;
      btn.disabled = !ready.length;
      clear(summary).append(
        h('span', { class: 'pill tone-green' }, `${ready.length} ready`),
        dupes.length ? h('span', { class: 'pill tone-orange', title: dupes.slice(0, 20).map((d) => d.business).join(', ') }, `${dupes.length} already in CRM (skipped)`) : null,
        skipped.length ? h('span', { class: 'pill tone-gray' }, `${skipped.length} without a name (skipped)`) : null,
        map.business === undefined && map.contact === undefined ? h('span', { class: 'form-error' }, 'Match “Business name” or “Contact person” to a column.') : null);
      const cols = [['business', 'Business'], ['contact', 'Contact'], ['phone', 'Phone'], ['city', 'City'], ['source', 'Source'], ['stage', 'Stage'], ['next_follow_up', 'Follow-up']];
      clear(preview).append(ready.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, cols.map(([, l]) => h('th', {}, l)))),
        h('tbody', {}, ready.slice(0, 5).map((l) => h('tr', {}, cols.map(([k]) => h('td', {}, l[k] || '—'))))))) : null,
        ready.length > 5 ? h('p', { class: 'muted small' }, `…and ${ready.length - 5} more`) : null);
    }
    clear(body).append(
      h('ol', { class: 'steps-mini' }, h('li', { class: 'done' }, 'Choose file'), h('li', { class: 'on' }, 'Match columns'), h('li', {}, 'Import')),
      h('p', { class: 'muted small' }, `${rows.length} row(s) found. We matched the columns we recognised. Change any that are wrong.`),
      h('div', { class: 'map-grid' }, FIELDS.map(([key, label]) => h('div', { class: 'field' }, h('label', {}, label), colSel(key)))),
      h('h4', { class: 'mt' }, 'For every imported lead'),
      h('div', { class: 'form-grid' },
        h('div', { class: 'field' }, h('label', {}, 'Source (when the file has none)'), defSel('source', LEAD_SOURCES)),
        h('div', { class: 'field' }, h('label', {}, 'Stage (when the file has none)'), defSel('stage', LEAD_STAGES)),
        h('div', { class: 'field' }, h('label', {}, 'Priority (when the file has none)'), defSel('priority', LEAD_PRIORITY)),
        h('div', { class: 'field' }, h('label', {}, 'City (when the file has none)'), defInp('city', { placeholder: 'e.g. Ahmedabad' })),
        h('div', { class: 'field' }, h('label', {}, 'First follow-up (when the file has none)'), defInp('followUp', { type: 'date' })),
        admin ? h('div', { class: 'field' }, h('label', {}, 'Assign to'), defSel('assign', [['', 'Unassigned'], ['__rr', `Share equally across CRM team (${crmTeam.length})`], ...people.map((p) => [p.id, p.full_name || p.email])])) : null),
      h('label', { class: 'check' }, dup, h('span', {}, 'Skip leads whose phone or email is already in the CRM')),
      summary, preview,
      h('div', { class: 'form-actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: step1 }, '← Back'), h('span', { class: 'spacer' }), btn));
    refresh();
  }

  async function run(btn) {
    const { ready, dupes } = buildLeads(rows, map, defaults, existing);
    if (!ready.length) return;
    btn.disabled = true;
    const rr = defaults.assign === '__rr' ? (crmTeam.length ? crmTeam : people) : null;
    const out = ready.map((l, i) => ({ ...l, created_by: me,
      assigned_to: !admin ? me : rr ? rr[i % rr.length]?.id || null : (defaults.assign || null) }));
    let done = 0, followUps = 0;
    try {
      for (let i = 0; i < out.length; i += 200) {
        const chunk = out.slice(i, i + 200);
        btn.textContent = `Importing ${done}/${out.length}…`;
        const { data, error } = await sb.from('gt_leads').insert(chunk).select('id, next_follow_up, assigned_to');
        if (error) throw error;
        done += chunk.length;
        const acts = (data || []).filter((l) => l.next_follow_up).map((l) => ({ lead_id: l.id, kind: 'Follow-up', title: 'First follow-up (imported)',
          scheduled_at: new Date(l.next_follow_up + 'T11:00:00').toISOString(), assigned_to: l.assigned_to || me, created_by: me }));
        if (acts.length) { const r = await sb.from('gt_lead_activities').insert(acts); if (r.error) throw r.error; followUps += acts.length; }
      }
      toast(`${done} lead(s) imported${followUps ? `, ${followUps} follow-up(s) scheduled` : ''}${dupes.length ? `, ${dupes.length} duplicate(s) skipped` : ''} ✓`);
      close(); onDone?.();
    } catch (e) {
      toast(`${done ? `${done} imported, then: ` : ''}${friendlyError(e)}`, 'error');
      btn.disabled = false; btn.textContent = 'Try again';
      if (done) onDone?.();
    }
  }

  function template() {
    csvDownload('leads-import-template.csv', [
      { 'Business name': 'Patel Dental Clinic', 'Contact person': 'Dr. Patel', Phone: '9876543210', Email: 'patel@example.com', City: 'Ahmedabad', Industry: 'Healthcare', Source: 'Instagram', Stage: 'New', Priority: 'Hot', 'Interested in': 'Social Media Management', 'Est. monthly value': 15000, 'Next follow-up': today(), Instagram: '@pateldental', Notes: 'Wants reels + ads' },
      { 'Business name': 'Green Leaf Cafe', 'Contact person': 'Priya', Phone: '9123456780', Email: '', City: 'Ahmedabad', Industry: 'Food', Source: 'Referral', Stage: 'Contacted', Priority: 'Warm', 'Interested in': 'Paid Advertising', 'Est. monthly value': 10000, 'Next follow-up': '', Instagram: '', Notes: '' },
    ]);
  }

  step1();
  close = modal('Import leads', body, { wide: true });
}
