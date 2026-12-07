import { h, clear, icon, pill, money, date, today, iso, daysFromToday, stat, toast, friendlyError, modal, confirmBox, safeUrl } from './ui.js';
import { list, insert, update, remove, clients, settings } from './db.js';
import { crudPage } from './crud.js';
import { INVOICE_STATUS, INVOICE_TYPES, isOneTime, PAY_MODES } from './config.js';
import { invoiceDoc, invoiceFile, invoiceMessage, downloadPdf, sharePdfToWhatsApp } from './pdf.js';
import { isAdmin, isStaff, session } from './state.js';
import { accountOptions } from './cash.js';

export function invoiceState(i) {
  if (i.status === 'Paid' || i.status === 'Cancelled') return i.status;
  if (i.due_date && daysFromToday(i.due_date) < 0) return 'Overdue';
  return i.status;
}
const monthName = (d) => new Date(d).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return iso(x); };

async function nextInvoiceNo() {
  const s = await settings();
  const prefix = (s.invoice_prefix || 'GT').trim();
  const year = new Date().getFullYear();
  const rows = await list('gt_invoices', { select: 'invoice_no', order: 'created_at', limit: 500 });
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-${year}-(\\d+)$`);
  const max = rows.reduce((m, r) => { const k = String(r.invoice_no).match(re); return k ? Math.max(m, Number(k[1])) : m; }, 0);
  return `${prefix}-${year}-${String(max + 1).padStart(3, '0')}`;
}

function totals(items, discount, taxPct) {
  const subtotal = items.reduce((t, it) => t + Number(it.qty || 0) * Number(it.rate || 0), 0);
  const taxable = Math.max(0, subtotal - Number(discount || 0));
  const tax = Math.round(taxable * Number(taxPct || 0)) / 100;
  return { subtotal: Math.round(subtotal * 100) / 100, tax, total: Math.round((taxable + tax) * 100) / 100 };
}

function suggestItem(c, issueDate) {
  if (!c) return { description: '', qty: 1, rate: 0 };
  if (isOneTime(c)) return { description: `${(c.services || []).join(', ') || 'Project'}: ${c.name}`, qty: 1, rate: Number(c.project_value || 0) };
  return { description: `Monthly retainer (${c.package || 'Digital marketing'}) for ${monthName(issueDate)}${(c.services || []).length ? '\n' + c.services.join(', ') : ''}`, qty: 1, rate: Number(c.monthly_fee || 0) };
}

// ───────── Editor with line items ─────────
export async function invoiceEditor(row, onDone, fixedClient) {
  const isNew = !row?.id;
  const [cl, s] = await Promise.all([clients(), settings()]);
  const v = {
    client_id: row?.client_id || fixedClient || '', invoice_no: row?.invoice_no || await nextInvoiceNo(), invoice_type: row?.invoice_type || 'Retainer',
    issue_date: row?.issue_date || today(), due_date: row?.due_date || addDays(today(), s.payment_due_days ?? 7), status: row?.status || 'Pending',
    paid_on: row?.paid_on || '', payment_link: row?.payment_link || '', discount: Number(row?.discount || 0),
    tax_percent: row ? Number(row.tax_percent || 0) : Number(s.default_tax_percent || 0), notes: row?.notes || '',
    items: (row?.items?.length ? row.items : row ? [{ description: row.description || '', qty: 1, rate: Number(row.subtotal ?? row.amount ?? 0) }] : [])
      .map((it) => ({ description: it.description || '', qty: Number(it.qty || 1), rate: Number(it.rate || 0) })),
  };
  const err = h('div', { class: 'form-error' });
  const inp = (key, attrs = {}) => { const el = h('input', { ...attrs, value: v[key] ?? '' }); el.addEventListener('input', () => { v[key] = attrs.type === 'number' ? Number(el.value || 0) : el.value; refresh(); }); return el; };
  const sel = (key, options, attrs = {}) => { const el = h('select', attrs, options.map((o) => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return h('option', { value: val, selected: String(v[key]) === String(val) }, lab); }));
    el.addEventListener('change', () => { v[key] = el.value; onChange(key); }); return el; };
  const clientSel = sel('client_id', [['', 'Choose client…'], ...cl.map((c) => [c.id, `${c.name}${isOneTime(c) ? ' (one-time)' : ''}`])]);
  const itemsBox = h('div', { class: 'items' });
  const totalsBox = h('div', { class: 'inv-totals' });
  const paidOn = inp('paid_on', { type: 'date' });

  function onChange(key) {
    if (key === 'client_id') {
      const c = cl.find((x) => x.id === v.client_id);
      if (c) {
        v.invoice_type = isOneTime(c) ? 'Project' : 'Retainer'; typeSel.value = v.invoice_type;
        if (!v.items.length || (v.items.length === 1 && !v.items[0].description)) { v.items = [suggestItem(c, v.issue_date)]; drawItems(); }
      }
    }
    if (key === 'status' && v.status === 'Paid' && !v.paid_on) { v.paid_on = today(); paidOn.value = v.paid_on; }
    refresh();
  }
  const typeSel = sel('invoice_type', INVOICE_TYPES);

  function drawItems() {
    clear(itemsBox);
    itemsBox.append(h('div', { class: 'item-row head' }, h('span', {}, 'Description'), h('span', {}, 'Qty'), h('span', {}, 'Rate (₹)'), h('span', { class: 'r' }, 'Amount'), h('span', {})));
    v.items.forEach((it, i) => {
      const d = h('textarea', { rows: 1, placeholder: 'e.g. Social media management for December' }); d.value = it.description;
      d.addEventListener('input', () => { it.description = d.value; });
      const q = h('input', { type: 'number', min: 0, step: '0.5', value: it.qty }); q.addEventListener('input', () => { it.qty = Number(q.value || 0); refresh(); });
      const r = h('input', { type: 'number', min: 0, step: '1', value: it.rate }); r.addEventListener('input', () => { it.rate = Number(r.value || 0); refresh(); });
      const amt = h('span', { class: 'r item-amt' }, money(it.qty * it.rate));
      it._amt = amt;
      itemsBox.append(h('div', { class: 'item-row' }, d, q, r, amt,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove line', onclick: () => { v.items.splice(i, 1); drawItems(); refresh(); } }, icon('x', 16))));
    });
    itemsBox.append(h('button', { class: 'btn sm ghost', type: 'button', onclick: () => {
      const c = cl.find((x) => x.id === v.client_id);
      v.items.push(v.items.length ? { description: '', qty: 1, rate: 0 } : suggestItem(c, v.issue_date)); drawItems(); refresh();
    } }, icon('plus', 15), 'Add line'));
  }
  function refresh() {
    v.items.forEach((it) => it._amt && (it._amt.textContent = money(it.qty * it.rate)));
    const t = totals(v.items, v.discount, v.tax_percent);
    clear(totalsBox).append(
      h('div', {}, h('span', {}, 'Subtotal'), h('b', {}, money(t.subtotal))),
      v.discount ? h('div', {}, h('span', {}, 'Discount'), h('b', {}, '− ' + money(v.discount))) : null,
      v.tax_percent ? h('div', {}, h('span', {}, `GST @ ${v.tax_percent}%`), h('b', {}, money(t.tax))) : null,
      h('div', { class: 'grand' }, h('span', {}, 'Total'), h('b', {}, money(t.total))));
  }
  const field = (label, el, full) => h('div', { class: `field ${full ? 'full' : ''}` }, h('label', {}, label), el);
  const saveBtn = h('button', { class: 'btn primary', type: 'button' }, isNew ? 'Create invoice' : 'Save invoice');
  saveBtn.addEventListener('click', async () => {
    err.textContent = '';
    if (!v.client_id) { err.textContent = 'Choose a client.'; return; }
    if (!v.invoice_no.trim()) { err.textContent = 'Invoice number is required.'; return; }
    const items = v.items.filter((it) => it.description.trim() || it.rate).map(({ description, qty, rate }) => ({ description: description.trim(), qty, rate }));
    if (!items.length) { err.textContent = 'Add at least one line.'; return; }
    const t = totals(items, v.discount, v.tax_percent);
    const out = { client_id: v.client_id, invoice_no: v.invoice_no.trim(), invoice_type: v.invoice_type, issue_date: v.issue_date || today(),
      due_date: v.due_date || null, status: v.status, paid_on: v.status === 'Paid' ? (v.paid_on || today()) : (v.paid_on || null),
      payment_link: v.payment_link.trim() || null, discount: v.discount || 0, tax_percent: v.tax_percent || 0, tax_amount: t.tax,
      subtotal: t.subtotal, amount: t.total, items, description: items[0].description.split('\n')[0].slice(0, 200), notes: v.notes.trim() || null };
    if (out.payment_link && !safeUrl(out.payment_link)) { err.textContent = 'Payment link must start with https://'; return; }
    saveBtn.disabled = true;
    try {
      const saved = isNew ? await insert('gt_invoices', out) : await update('gt_invoices', row.id, out);
      toast(isNew ? 'Invoice created' : 'Invoice saved'); close(); onDone?.(saved);
      if (isNew && saved) invoicePreview(saved, onDone);
    } catch (e) { err.textContent = friendlyError(e); }
    saveBtn.disabled = false;
  });
  const notes = h('textarea', { rows: 2, placeholder: 'Optional note printed on the invoice' }); notes.value = v.notes; notes.addEventListener('input', () => { v.notes = notes.value; });
  drawItems(); refresh();
  const close = modal(isNew ? 'New invoice' : `Edit invoice ${row.invoice_no}`, h('div', {},
    h('div', { class: 'form-grid' },
      field('Client', clientSel), field('Invoice number', inp('invoice_no')),
      field('Type', typeSel), field('Status', sel('status', INVOICE_STATUS)),
      field('Invoice date', inp('issue_date', { type: 'date' })), field('Due date', inp('due_date', { type: 'date' })),
      field('Paid on', paidOn), field('Payment link (Razorpay etc., optional)', inp('payment_link', { type: 'url', placeholder: 'https://' }))),
    h('h4', { class: 'mt' }, 'Lines'), itemsBox,
    h('div', { class: 'form-grid mt' }, field('Discount (₹)', inp('discount', { type: 'number', min: 0 })), field('GST %', inp('tax_percent', { type: 'number', min: 0, max: 28, step: '0.5' }))),
    totalsBox, field('Notes', notes, true), err,
    h('div', { class: 'form-actions' },
      !isNew && isAdmin() ? h('button', { class: 'btn danger ghost', type: 'button', onclick: async () => {
        if (!(await confirmBox(`Delete invoice ${row.invoice_no}?`))) return;
        try { await remove('gt_invoices', row.id); toast('Deleted'); close(); onDone?.(); } catch (e) { toast(friendlyError(e), 'error'); }
      } }, icon('trash', 16), 'Delete') : null, h('span', { class: 'spacer' }), saveBtn)), { wide: true });
}

// ───────── Preview + PDF / WhatsApp ─────────
export async function invoicePreview(inv, onChange) {
  const s = await settings();
  const c = (isStaff() ? (await clients()).find((x) => x.id === inv.client_id) : session.client) || {};
  const doc = () => invoiceDoc(inv, c, s);
  const admin = isAdmin();
  const close = modal(`Invoice ${inv.invoice_no}`, h('div', {},
    h('div', { class: 'quick-actions' },
      h('button', { class: 'btn primary', onclick: () => downloadPdf(doc(), invoiceFile(inv)) }, icon('download', 16), 'Download PDF'),
      h('button', { class: 'btn wa', onclick: () => sharePdfToWhatsApp(doc(), invoiceFile(inv), invoiceMessage(inv, c, s), c.phone) }, icon('whatsapp', 16), 'Send on WhatsApp'),
      admin && inv.status !== 'Paid' ? h('button', { class: 'btn', onclick: () => markPaid(inv, () => { close(); onChange?.(); }) }, '✓ Mark as paid') : null,
      admin ? h('button', { class: 'btn ghost', onclick: () => { close(); invoiceEditor(inv, onChange); } }, icon('edit', 16), 'Edit') : null),
    !s.upi_id && !s.account_number && admin ? h('p', { class: 'callout small' }, 'Tip: add your UPI ID and bank details in ', h('a', { href: '#/settings', onclick: () => close() }, 'Settings'), ' so they print on every invoice.') : null,
    h('div', { class: 'doc-preview' }, doc())), { wide: true });
}

async function markPaid(inv, done) {
  const accts = await accountOptions();
  const mode = h('select', {}, PAY_MODES.map((m) => h('option', { value: m }, m)));
  const day = h('input', { type: 'date', value: today() });
  const acct = h('select', {}, h('option', { value: '' }, accts.length ? '—' : 'Add accounts in Cash & bank'), accts.map(([v, l], i) => h('option', { value: v, selected: i === 0 }, l)));
  const close = modal(`Mark ${inv.invoice_no} as paid`, h('div', { class: 'form-grid' },
    h('div', { class: 'field' }, h('label', {}, 'Paid on'), day), h('div', { class: 'field' }, h('label', {}, 'Received by'), mode),
    h('div', { class: 'field full' }, h('label', {}, 'Received into account'), acct),
    h('div', { class: 'form-actions full' }, h('button', { class: 'btn primary', onclick: async () => {
      try {
        await update('gt_invoices', inv.id, { status: 'Paid', paid_on: day.value || today(), account_id: acct.value || null, notes: [inv.notes, `Paid by ${mode.value}`].filter(Boolean).join('\n') });
        toast(`${money(inv.amount)} marked as received`); close(); done?.();
      } catch (e) { toast(friendlyError(e), 'error'); }
    } }, 'Mark as paid'))));
}

// ───────── Monthly retainer invoices in one click ─────────
async function generateRetainers(reload) {
  const s = await settings();
  const month = today().slice(0, 7);
  const [cl, inv] = await Promise.all([clients(true), list('gt_invoices', { gte: ['issue_date', month + '-01'] })]);
  const already = new Set(inv.filter((i) => i.invoice_type === 'Retainer' && i.issue_date.startsWith(month) && i.status !== 'Cancelled').map((i) => i.client_id));
  const due = cl.filter((c) => c.status === 'Active' && !isOneTime(c) && Number(c.monthly_fee) > 0 && !already.has(c.id));
  if (!due.length) { toast(`Every active retainer client already has a ${monthName(today())} invoice`); return; }
  const ok = await confirmBox(`Create ${due.length} retainer invoice(s) for ${monthName(today())}? ${due.map((c) => `${c.name} (${money(c.monthly_fee)})`).join(', ')}. GST ${Number(s.default_tax_percent || 0)}%, due in ${s.payment_due_days ?? 7} days.`, 'Create invoices');
  if (!ok) return;
  try {
    for (const c of due) {
      const items = [suggestItem(c, today())];
      const t = totals(items, 0, s.default_tax_percent);
      await insert('gt_invoices', { client_id: c.id, invoice_no: await nextInvoiceNo(), invoice_type: 'Retainer', issue_date: today(),
        due_date: addDays(today(), s.payment_due_days ?? 7), status: 'Pending', items, subtotal: t.subtotal, tax_percent: Number(s.default_tax_percent || 0),
        tax_amount: t.tax, amount: t.total, discount: 0, description: items[0].description.split('\n')[0] });
    }
    toast(`${due.length} invoice(s) created`); reload();
  } catch (e) { toast(friendlyError(e), 'error'); reload(); }
}

// ───────── Admin list page ─────────
export function invoicesPage(root, extra = {}) {
  let page;
  return crudPage(root, {
    title: 'Invoices & payments', sub: 'Create GST invoices, download them as PDF or send them on WhatsApp, and track payments.', table: 'gt_invoices', newLabel: 'New invoice',
    clientScoped: true, order: 'issue_date', asc: false, ...extra,
    filters: [{ key: 'status', label: 'Any status', options: INVOICE_STATUS }, { key: 'invoice_type', label: 'Any type', options: INVOICE_TYPES }],
    editor: (row, reload) => row?.id ? invoicePreview(row, reload) : invoiceEditor(row, reload, extra.fixedClient),
    fields: async () => [],
    columns: (ctx) => [
      { key: 'invoice_no', label: 'Invoice', render: (i) => h('div', {}, h('strong', {}, i.invoice_no), h('div', { class: 'muted small clamp' }, i.description || '')) },
      extra.fixedClient ? null : { key: 'client_id', label: 'Client', text: (r) => ctx.names[r.client_id] || '', render: (r) => ctx.names[r.client_id] || '—' },
      { key: 'issue_date', label: 'Date', render: (i) => date(i.issue_date) },
      { key: 'amount', label: 'Amount', align: 'right', render: (i) => money(i.amount) },
      { key: 'due_date', label: 'Due', render: (i) => i.due_date ? date(i.due_date) : '—' },
      { key: 'status', label: 'Status', text: invoiceState, render: (i) => pill(invoiceState(i)) },
    ].filter(Boolean),
    topView: extra.embedded ? null : (rows, ctx) => {
      const sum = (f) => rows.filter(f).reduce((t, i) => t + Number(i.amount), 0);
      const m = today().slice(0, 7);
      return h('div', {},
        h('div', { class: 'stats-grid small' },
          stat('Billed this month', money(sum((i) => i.status !== 'Cancelled' && (i.issue_date || '').startsWith(m)))),
          stat('Received this month', money(sum((i) => i.status === 'Paid' && (i.paid_on || '').startsWith(m)))),
          stat('Unpaid', money(sum((i) => ['Pending', 'Partially paid'].includes(i.status)))),
          stat('Overdue', money(sum((i) => invoiceState(i) === 'Overdue')), null, 'down')),
        h('div', { class: 'toolbar' }, h('div', { class: 'filters' },
          h('button', { class: 'btn', onclick: () => generateRetainers(ctx.reload) }, icon('plus', 15), `Create ${monthName(today())} retainer invoices`))));
    },
  }).then((p) => (page = p));
}
