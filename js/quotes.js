// Quotations & proposals: create from a lead or client, download as PDF, send on WhatsApp,
// track Draft → Sent → Accepted / Rejected, and turn an accepted one into a client and an invoice.
import { h, clear, icon, pill, money, date, today, iso, stat, table, toast, friendlyError, modal, confirmBox } from './ui.js';
import { list, insert, update, remove, rpc, clients, settings, team, forgetClients } from './db.js';
import { session, isAdmin } from './state.js';
import { QUOTE_TYPES, QUOTE_STATUS, PROPOSAL_SECTIONS, SERVICES } from './config.js';
import { quoteDoc, quoteFile, quoteMessage, downloadPdf, sharePdfToWhatsApp } from './pdf.js';

const me = () => session.user.id;
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return iso(x); };
const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
export function quoteState(q) {
  if (q.status === 'Sent' && q.valid_until && q.valid_until < today()) return 'Expired';
  return q.status;
}
function totals(items, discount, taxPct) {
  const subtotal = round2(items.reduce((t, it) => t + Number(it.qty || 0) * Number(it.rate || 0), 0));
  const taxable = Math.max(0, subtotal - Number(discount || 0));
  const tax = round2(taxable * Number(taxPct || 0) / 100);
  return { subtotal, tax, total: round2(taxable + tax) };
}
const fill = (text, lead) => String(text || '')
  .replaceAll('{business}', lead?.business || lead?.name || 'your business')
  .replaceAll('{service}', lead?.interested_in ? `• ${lead.interested_in}` : (lead?.services || []).map((s) => `• ${s}`).join('\n') || '• Social Media Management');

function askText(title, placeholder) {
  return new Promise((resolve) => {
    const ta = h('textarea', { rows: 3, placeholder });
    const close = modal(title, h('div', {}, ta, h('div', { class: 'form-actions' },
      h('button', { class: 'btn ghost', onclick: () => { resolve(null); close(); } }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => { resolve(ta.value.trim()); close(); } }, 'Save'))));
  });
}

// Lead → client (used by the CRM's "Convert to client" and by accepted quotations)
export async function convertLeadToClient(l) {
  const c = await insert('gt_clients', { name: l.business, contact_person: l.contact, phone: l.phone, email: l.email, city: l.city, industry: l.industry, status: 'Onboarding',
    billing_type: 'Monthly retainer', monthly_fee: l.est_value || 0, start_date: today(), services: l.interested_in && SERVICES.includes(l.interested_in) ? [l.interested_in] : [], notes: l.notes });
  await update('gt_leads', l.id, { stage: 'Won', won_at: new Date().toISOString() });
  forgetClients();
  return c;
}

// ═════════ Editor ═════════
// opts: { lead, client, type, leads (choices), onDone }
export async function quoteEditor(row, opts = {}) {
  const isNew = !row?.id;
  const admin = isAdmin();
  const s = await settings();
  const leads = opts.leads || [];
  const cl = admin ? await clients() : [];
  const type = row?.doc_type || opts.type || 'Quotation';
  const src = opts.lead || opts.client || null;
  const v = {
    doc_type: type, quote_no: row?.quote_no || '', lead_id: row?.lead_id || opts.lead?.id || null, client_id: row?.client_id || opts.client?.id || null,
    to_name: row?.to_name || src?.business || src?.name || '', to_contact: row?.to_contact ?? (src?.contact || src?.contact_person || ''),
    to_phone: row?.to_phone ?? (src?.phone || ''), to_email: row?.to_email ?? (src?.email || ''), to_address: row?.to_address ?? (src?.address || src?.city || ''),
    to_gstin: row?.to_gstin ?? (src?.gstin || ''), title: row?.title || '',
    issue_date: row?.issue_date || today(), valid_until: row?.valid_until || addDays(today(), Number(s.quote_valid_days ?? 15)),
    sections: (row?.sections?.length ? row.sections : (type === 'Proposal' ? PROPOSAL_SECTIONS.map(([t, b]) => ({ title: t, body: fill(b, src) })) : [])).map((x) => ({ ...x })),
    items: (row?.items?.length ? row.items : (src && Number(src.est_value || src.monthly_fee) ? [{ description: `${src.interested_in || src.package || 'Digital marketing'} (per month)`, qty: 1, rate: Number(src.est_value || src.monthly_fee) }] : []))
      .map((it) => ({ description: it.description || '', qty: Number(it.qty ?? 1), rate: Number(it.rate || 0) })),
    discount: Number(row?.discount || 0), tax_percent: row ? Number(row.tax_percent || 0) : Number(s.default_tax_percent || 0),
    terms: row?.terms ?? (s.quote_terms || s.invoice_terms || ''), notes: row?.notes || '', status: row?.status || 'Draft',
  };
  if (isNew && !v.quote_no) { try { v.quote_no = await rpc('gt_next_quote_no', { p_type: type }); } catch { v.quote_no = `${type === 'Proposal' ? 'PR' : 'QT'}-${today().slice(0, 4)}-001`; } }

  const err = h('div', { class: 'form-error' });
  const bind = (key, el, num) => { el.value = v[key] ?? ''; el.addEventListener('input', () => { v[key] = num ? Number(el.value || 0) : el.value; if (num) refresh(); }); return el; };
  const inp = (key, attrs = {}) => bind(key, h('input', attrs), attrs.type === 'number');
  const field = (label, el, full) => h('div', { class: `field ${full ? 'full' : ''}` }, h('label', {}, label), el);
  const toFields = {};
  const toBox = h('div', { class: 'form-grid' },
    ...[['to_name', 'Business name'], ['to_contact', 'Contact person'], ['to_phone', 'Phone / WhatsApp'], ['to_email', 'Email'], ['to_address', 'Address / city'], ['to_gstin', 'GSTIN (optional)']]
      .map(([k, l]) => field(l, (toFields[k] = inp(k)))));

  // Who it's for: a lead or (admins) a client
  const forSel = h('select', {},
    h('option', { value: '' }, 'Type the details below…'),
    leads.length ? h('optgroup', { label: 'Leads' }, leads.map((l) => h('option', { value: `lead:${l.id}`, selected: v.lead_id === l.id }, l.business))) : null,
    cl.length ? h('optgroup', { label: 'Clients' }, cl.map((c) => h('option', { value: `client:${c.id}`, selected: !v.lead_id && v.client_id === c.id }, c.name))) : null);
  forSel.addEventListener('change', () => {
    const [kind, id] = forSel.value.split(':');
    const o = kind === 'lead' ? leads.find((l) => l.id === id) : kind === 'client' ? cl.find((c) => c.id === id) : null;
    v.lead_id = kind === 'lead' ? id : null; v.client_id = kind === 'client' ? id : null;
    if (!o) return;
    Object.assign(v, { to_name: o.business || o.name || '', to_contact: o.contact || o.contact_person || '', to_phone: o.phone || '', to_email: o.email || '', to_address: o.address || o.city || '', to_gstin: o.gstin || '' });
    for (const k of Object.keys(toFields)) toFields[k].value = v[k] || '';
    // Fill the price and the proposal text from this lead / client, unless they were already edited
    const fee = Number(o.est_value || o.monthly_fee || 0);
    if (!v.items.some((it) => it.description.trim() || it.rate) && fee) { v.items = [{ description: `${o.interested_in || o.package || 'Digital marketing'} (per month)`, qty: 1, rate: fee }]; drawItems(); refresh(); }
    if (v.doc_type === 'Proposal' && !sectionsEdited) { v.sections = PROPOSAL_SECTIONS.map(([t, b]) => ({ title: t, body: fill(b, o) })); drawSections(); }
  });
  let sectionsEdited = !isNew;

  // Proposal sections
  const secBox = h('div', { class: 'sections-ed' });
  function drawSections() {
    clear(secBox);
    v.sections.forEach((x, i) => {
      const t = h('input', { value: x.title, placeholder: 'Section heading' }); t.addEventListener('input', () => { x.title = t.value; sectionsEdited = true; });
      const b = h('textarea', { rows: 5, placeholder: 'Write this section. Start lines with • for bullet points.' }); b.value = x.body; b.addEventListener('input', () => { x.body = b.value; sectionsEdited = true; });
      const mv = (d) => { const j = i + d; if (j < 0 || j >= v.sections.length) return; [v.sections[i], v.sections[j]] = [v.sections[j], v.sections[i]]; drawSections(); };
      secBox.append(h('div', { class: 'section-ed' },
        h('div', { class: 'section-ed-head' }, h('span', { class: 'pr-num' }, String(i + 1).padStart(2, '0')), t,
          h('button', { class: 'icon-btn', type: 'button', title: 'Move up', 'aria-label': 'Move up', onclick: () => mv(-1) }, '↑'),
          h('button', { class: 'icon-btn', type: 'button', title: 'Move down', 'aria-label': 'Move down', onclick: () => mv(1) }, '↓'),
          h('button', { class: 'icon-btn', type: 'button', title: 'Remove section', 'aria-label': 'Remove section', onclick: () => { v.sections.splice(i, 1); drawSections(); } }, icon('x', 16))), b));
    });
    secBox.append(h('div', { class: 'chips-row' },
      h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { v.sections.push({ title: '', body: '' }); drawSections(); } }, icon('plus', 15), 'Add section'),
      PROPOSAL_SECTIONS.filter(([t]) => !v.sections.some((x) => x.title === t)).map(([t, b]) =>
        h('button', { class: 'chip-btn', type: 'button', onclick: () => { v.sections.push({ title: t, body: fill(b, src) }); drawSections(); } }, `+ ${t}`))));
  }

  // Price lines
  const itemsBox = h('div', { class: 'items' });
  const totalsBox = h('div', { class: 'inv-totals' });
  function drawItems() {
    clear(itemsBox);
    itemsBox.append(h('div', { class: 'item-row head' }, h('span', {}, 'Service / description'), h('span', {}, 'Qty'), h('span', {}, 'Rate (₹)'), h('span', { class: 'r' }, 'Amount'), h('span', {})));
    v.items.forEach((it, i) => {
      const d = h('textarea', { rows: 1, placeholder: 'e.g. Social media management (per month)' }); d.value = it.description; d.addEventListener('input', () => { it.description = d.value; });
      const q = h('input', { type: 'number', min: 0, step: '0.5', value: it.qty }); q.addEventListener('input', () => { it.qty = Number(q.value || 0); refresh(); });
      const r = h('input', { type: 'number', min: 0, step: '1', value: it.rate }); r.addEventListener('input', () => { it.rate = Number(r.value || 0); refresh(); });
      it._amt = h('span', { class: 'r item-amt' }, money(it.qty * it.rate));
      itemsBox.append(h('div', { class: 'item-row' }, d, q, r, it._amt,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove line', onclick: () => { v.items.splice(i, 1); drawItems(); refresh(); } }, icon('x', 16))));
    });
    itemsBox.append(h('div', { class: 'chips-row' },
      h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { v.items.push({ description: '', qty: 1, rate: 0 }); drawItems(); refresh(); } }, icon('plus', 15), 'Add line'),
      SERVICES.map((sv) => h('button', { class: 'chip-btn', type: 'button', onclick: () => { v.items.push({ description: `${sv} (per month)`, qty: 1, rate: 0 }); drawItems(); refresh(); } }, `+ ${sv}`))));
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

  const typeSeg = isNew ? h('div', { class: 'seg' }, QUOTE_TYPES.map((t) => h('button', { type: 'button', class: v.doc_type === t ? 'on' : '', onclick: async () => {
    close(); quoteEditor(null, { ...opts, type: t });
  } }, t))) : null;
  const terms = bind('terms', h('textarea', { rows: 4, placeholder: 'One term per line' }));
  const notes = bind('notes', h('textarea', { rows: 2, placeholder: 'Optional note printed on the document' }));
  const saveBtn = h('button', { class: 'btn primary', type: 'button' }, isNew ? `Create ${v.doc_type.toLowerCase()}` : 'Save changes');
  saveBtn.addEventListener('click', async () => {
    err.textContent = '';
    if (!v.to_name.trim()) { err.textContent = 'Add the business name this is for.'; return; }
    if (!v.quote_no.trim()) { err.textContent = 'Number is required.'; return; }
    const items = v.items.filter((it) => it.description.trim() || it.rate).map(({ description, qty, rate }) => ({ description: description.trim(), qty, rate }));
    if (!items.length && v.doc_type === 'Quotation') { err.textContent = 'Add at least one price line.'; return; }
    const t = totals(items, v.discount, v.tax_percent);
    const out = { doc_type: v.doc_type, quote_no: v.quote_no.trim(), lead_id: v.lead_id || null, client_id: v.client_id || null,
      to_name: v.to_name.trim(), to_contact: v.to_contact.trim() || null, to_phone: v.to_phone.trim() || null, to_email: v.to_email.trim() || null,
      to_address: v.to_address.trim() || null, to_gstin: v.to_gstin.trim() || null, title: v.title.trim() || null,
      issue_date: v.issue_date || today(), valid_until: v.valid_until || null,
      sections: v.doc_type === 'Proposal' ? v.sections.filter((x) => x.title.trim() || x.body.trim()).map(({ title, body }) => ({ title: title.trim(), body: body.trim() })) : [],
      items, subtotal: t.subtotal, discount: v.discount || 0, tax_percent: v.tax_percent || 0, tax_amount: t.tax, amount: t.total,
      terms: v.terms.trim() || null, notes: v.notes.trim() || null };
    if (isNew) { out.status = 'Draft'; out.created_by = me(); }
    saveBtn.disabled = true;
    try {
      const saved = isNew ? await insert('gt_quotes', out) : await update('gt_quotes', row.id, out);
      toast(isNew ? `${v.doc_type} ${out.quote_no} created` : 'Saved'); close(); opts.onDone?.();
      if (saved) quotePreview(saved, opts);
    } catch (e) { err.textContent = friendlyError(e); }
    saveBtn.disabled = false;
  });

  if (v.doc_type === 'Proposal') drawSections();
  drawItems(); refresh();
  const close = modal(isNew ? `New ${v.doc_type.toLowerCase()}` : `Edit ${v.doc_type.toLowerCase()} ${row.quote_no}`, h('div', { class: 'quote-ed' },
    typeSeg ? h('div', { class: 'row-between' }, typeSeg, h('span', { class: 'muted small' }, v.doc_type === 'Proposal' ? 'A proposal explains your plan, then the price.' : 'A quotation is just the price list.')) : null,
    h('div', { class: 'form-grid' },
      leads.length || cl.length ? field('For', forSel, true) : null,
      field('Number', inp('quote_no')), field('Subject / title', inp('title', { placeholder: v.doc_type === 'Proposal' ? 'e.g. Growth plan: social media & Meta ads' : 'e.g. Social media & ads – monthly' })),
      field('Date', inp('issue_date', { type: 'date' })), field('Valid until', inp('valid_until', { type: 'date' }))),
    h('h4', { class: 'mt' }, v.doc_type === 'Proposal' ? 'Prepared for' : 'Quotation for'), toBox,
    v.doc_type === 'Proposal' ? h('div', {}, h('h4', { class: 'mt' }, 'Proposal sections'), secBox) : null,
    h('h4', { class: 'mt' }, v.doc_type === 'Proposal' ? 'Investment (price lines)' : 'Price lines'), itemsBox,
    h('div', { class: 'form-grid mt' }, field('Discount (₹)', inp('discount', { type: 'number', min: 0 })), field('GST %', inp('tax_percent', { type: 'number', min: 0, max: 28, step: '0.5' }))),
    totalsBox,
    h('div', { class: 'form-grid' }, field('Terms & conditions', terms, true), field('Notes', notes, true)),
    err, h('div', { class: 'form-actions' }, h('span', { class: 'spacer' }), saveBtn)), { wide: true });
}

// ═════════ Preview & actions ═════════
export async function quotePreview(q, opts = {}) {
  const admin = isAdmin();
  const s = await settings();
  const people = await team().catch(() => []);
  const creator = people.find((p) => p.id === q.created_by);
  const withName = { ...q, prepared_by: creator ? (creator.full_name || creator.email) : (session.profile.full_name || '') };
  const doc = () => quoteDoc(withName, s);
  const state = quoteState(q);
  const done = () => { close(); opts.onDone?.(); };
  const close = modal(`${q.doc_type} ${q.quote_no}`, h('div', {},
    h('div', { class: 'meta-row' }, pill(state), h('span', {}, q.to_name), h('strong', {}, money(q.amount)),
      q.valid_until ? h('span', { class: state === 'Expired' ? 'late' : 'muted' }, `Valid until ${date(q.valid_until)}`) : null,
      q.sent_at ? h('span', { class: 'muted' }, `Sent ${date(q.sent_at)}`) : null),
    h('div', { class: 'quick-actions' },
      h('button', { class: 'btn primary', onclick: () => downloadPdf(doc(), quoteFile(q)) }, icon('download', 16), 'Download PDF'),
      h('button', { class: 'btn wa', onclick: async () => {
        await sharePdfToWhatsApp(doc(), quoteFile(q), quoteMessage(withName, s), q.to_phone);
        if (q.status === 'Draft') { await markSent(q, true); opts.onDone?.(); }
      } }, icon('whatsapp', 16), 'Send on WhatsApp'),
      q.status === 'Draft' ? h('button', { class: 'btn', onclick: async () => { await markSent(q); done(); } }, '✓ Mark as sent') : null,
      ['Draft', 'Sent'].includes(q.status) ? h('button', { class: 'btn', onclick: async () => { close(); await accept(q, opts); } }, '★ Accepted') : null,
      ['Draft', 'Sent'].includes(q.status) ? h('button', { class: 'btn ghost', onclick: async () => { if (await reject(q)) done(); } }, 'Rejected') : null,
      admin && q.status === 'Accepted' && !q.invoice_id ? h('button', { class: 'btn', onclick: () => { close(); toInvoice(q, opts); } }, icon('rupee', 16), 'Create invoice') : null,
      h('button', { class: 'btn ghost', onclick: () => { close(); quoteEditor(q, opts); } }, icon('edit', 16), 'Edit'),
      h('button', { class: 'btn ghost', onclick: () => { close(); duplicate(q, opts); } }, '⧉ Duplicate'),
      (admin || q.status === 'Draft') ? h('button', { class: 'btn ghost danger', onclick: async () => {
        if (!(await confirmBox(`Delete ${q.doc_type.toLowerCase()} ${q.quote_no}?`))) return;
        try { await remove('gt_quotes', q.id); toast('Deleted'); done(); } catch (e) { toast(friendlyError(e), 'error'); }
      } }, icon('trash', 16)) : null),
    q.invoice_id ? h('p', { class: 'callout small' }, '✓ Invoice created from this ', q.doc_type.toLowerCase(), '. ', h('a', { href: '#/invoices', onclick: () => close() }, 'Open invoices →')) : null,
    h('div', { class: 'doc-preview' }, doc())), { wide: true });
}

async function logOnLead(q, title, patch = {}) {
  if (!q.lead_id) return;
  try {
    const [l] = await list('gt_leads', { eq: { id: q.lead_id } });
    if (!l) return;
    await insert('gt_lead_activities', { lead_id: l.id, kind: 'Proposal', title, done: true, done_at: new Date().toISOString(), created_by: me(), assigned_to: l.assigned_to || me() });
    const p = { last_contacted_at: new Date().toISOString(), ...(typeof patch === 'function' ? patch(l) : patch) };
    await update('gt_leads', l.id, p);
  } catch (e) { console.warn('Could not update the lead', e); }
}

async function markSent(q, quiet) {
  try {
    await update('gt_quotes', q.id, { status: 'Sent', sent_at: new Date().toISOString() });
    q.status = 'Sent';
    await logOnLead(q, `${q.doc_type} ${q.quote_no} sent · ${money(q.amount)}`,
      (l) => (['New', 'Contacted', 'Meeting done'].includes(l.stage) ? { stage: 'Proposal sent' } : {}));
    if (!quiet) toast(`${q.quote_no} marked as sent${q.lead_id ? '. Lead moved to “Proposal sent”.' : ''}`);
  } catch (e) { toast(friendlyError(e), 'error'); }
}

async function reject(q) {
  const reason = await askText(`Why was ${q.quote_no} rejected?`, 'e.g. budget, timing, chose another agency (optional)');
  if (reason === null) return false;
  try {
    await update('gt_quotes', q.id, { status: 'Rejected', decided_at: new Date().toISOString(), notes: [q.notes, reason && `Rejected: ${reason}`].filter(Boolean).join('\n') || null });
    await logOnLead(q, `${q.doc_type} ${q.quote_no} rejected${reason ? ` (${reason})` : ''}`);
    if (q.lead_id && await confirmBox('Mark the lead as Lost too?', 'Mark as lost')) {
      await update('gt_leads', q.lead_id, { stage: 'Lost', lost_reason: reason || `${q.doc_type} rejected` });
    }
    toast('Marked as rejected'); return true;
  } catch (e) { toast(friendlyError(e), 'error'); return false; }
}

async function accept(q, opts) {
  try {
    await update('gt_quotes', q.id, { status: 'Accepted', decided_at: new Date().toISOString() });
    q.status = 'Accepted';
    await logOnLead(q, `${q.doc_type} ${q.quote_no} accepted 🎉 · ${money(q.amount)}`);
    toast(`${q.quote_no} accepted 🎉`);
  } catch (e) { toast(friendlyError(e), 'error'); return; }
  if (!isAdmin()) {
    if (q.lead_id) { try { await update('gt_leads', q.lead_id, { stage: 'Won', won_at: new Date().toISOString() }); } catch { /* lead may already be closed */ } }
    toast('Lead marked as Won. Your admin can now create the client and invoice.');
    opts.onDone?.(); return;
  }
  if (await confirmBox(q.client_id ? `Create an invoice for ${q.to_name} from ${q.quote_no} now?` : `Create “${q.to_name}” as a client and make an invoice from ${q.quote_no}?`, 'Yes, create')) {
    toInvoice(q, opts);
  } else {
    if (q.lead_id) { try { await update('gt_leads', q.lead_id, { stage: 'Won', won_at: new Date().toISOString() }); } catch { /* ignore */ } }
    opts.onDone?.();
  }
}

async function toInvoice(q, opts) {
  try {
    let clientId = q.client_id;
    if (!clientId && q.lead_id) {
      const [l] = await list('gt_leads', { eq: { id: q.lead_id } });
      if (l) { const c = await convertLeadToClient({ ...l, business: l.business || q.to_name }); clientId = c.id; toast(`${c.name} added as a client`); }
    }
    if (!clientId) {
      const c = await insert('gt_clients', { name: q.to_name, contact_person: q.to_contact, phone: q.to_phone, email: q.to_email, city: q.to_address, gstin: q.to_gstin, status: 'Onboarding', billing_type: 'Monthly retainer', start_date: today() });
      forgetClients(); clientId = c.id; toast(`${c.name} added as a client`);
    }
    await update('gt_quotes', q.id, { client_id: clientId });
    const { invoiceEditor } = await import('./invoices.js');
    invoiceEditor({ client_id: clientId, items: q.items, discount: q.discount, tax_percent: q.tax_percent, invoice_type: 'Retainer', notes: `As per ${q.doc_type.toLowerCase()} ${q.quote_no}` },
      async (inv) => { if (inv?.id) { try { await update('gt_quotes', q.id, { invoice_id: inv.id }); } catch { /* ignore */ } } opts.onDone?.(); });
  } catch (e) { toast(friendlyError(e), 'error'); }
}

async function duplicate(q, opts) {
  const copy = { ...q };
  for (const k of ['id', 'quote_no', 'status', 'sent_at', 'decided_at', 'invoice_id', 'created_at', 'updated_at', 'created_by']) delete copy[k];
  copy.issue_date = today();
  copy.valid_until = addDays(today(), Number((await settings()).quote_valid_days ?? 15));
  try { copy.quote_no = await rpc('gt_next_quote_no', { p_type: q.doc_type }); } catch { copy.quote_no = ''; }
  quoteEditor({ ...copy, id: undefined }, opts);
}

// ═════════ CRM tab: all quotations & proposals ═════════
export function quotesView(body, { leads = [], quotes = [], reload, admin, pname }) {
  const st = quotesView.st || (quotesView.st = { type: '', status: '' });
  const month = today().slice(0, 7);
  const sum = (arr) => arr.reduce((t, q) => t + Number(q.amount || 0), 0);
  const sentM = quotes.filter((q) => q.status !== 'Draft' && (q.sent_at || q.issue_date || '').slice(0, 7) === month);
  const acceptedM = quotes.filter((q) => q.status === 'Accepted' && (q.decided_at || '').slice(0, 7) === month);
  const decided = quotes.filter((q) => ['Accepted', 'Rejected'].includes(q.status));
  const winRate = decided.length ? Math.round(decided.filter((q) => q.status === 'Accepted').length / decided.length * 100) : null;
  const waiting = quotes.filter((q) => quoteState(q) === 'Sent');
  const opts = { leads, onDone: reload };
  const rows = quotes.filter((q) => (!st.type || q.doc_type === st.type) && (!st.status || quoteState(q) === st.status));
  const sel = (key, label, options) => h('select', { onchange: (e) => { st[key] = e.target.value; quotesView(body, { leads, quotes, reload, admin, pname }); } },
    h('option', { value: '' }, label), options.map((o) => h('option', { value: o, selected: st[key] === o }, o)));
  clear(body).append(
    h('div', { class: 'stats-grid small' },
      stat('Sent this month', money(sum(sentM)), `${sentM.length} document(s)`),
      stat('Accepted this month', money(sum(acceptedM)), `${acceptedM.length} won`),
      stat('Waiting for reply', money(sum(waiting)), `${waiting.length} sent, not decided`),
      stat('Acceptance rate', winRate === null ? '—' : `${winRate}%`, `${decided.length} decided`)),
    h('div', { class: 'toolbar' },
      h('div', { class: 'filters' }, sel('type', 'Quotations & proposals', QUOTE_TYPES), sel('status', 'Any status', [...QUOTE_STATUS, 'Expired'])),
      h('div', { class: 'filters' },
        h('button', { class: 'btn', onclick: () => quoteEditor(null, { ...opts, type: 'Quotation' }) }, icon('plus', 15), 'New quotation'),
        h('button', { class: 'btn primary', onclick: () => quoteEditor(null, { ...opts, type: 'Proposal' }) }, icon('plus', 15), 'New proposal'))),
    table([
      { key: 'quote_no', label: 'Number', render: (q) => h('div', {}, h('strong', {}, q.quote_no), h('div', { class: 'muted small' }, q.doc_type)) },
      { key: 'to_name', label: 'For', render: (q) => h('div', {}, h('strong', {}, q.to_name), h('div', { class: 'muted small clamp' }, q.title || '')) },
      { key: 'issue_date', label: 'Date', render: (q) => date(q.issue_date) },
      { key: 'amount', label: 'Amount', align: 'right', render: (q) => money(q.amount) },
      admin ? { key: 'created_by', label: 'By', text: (q) => pname(q.created_by), render: (q) => pname(q.created_by) } : null,
      { key: 'status', label: 'Status', text: quoteState, render: (q) => pill(quoteState(q)) },
    ].filter(Boolean), rows, { onRow: (q) => quotePreview(q, opts), emptyText: 'No quotations or proposals yet. Create one here or from a lead.' }));
}
