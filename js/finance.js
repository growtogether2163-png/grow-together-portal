import { h, clear, icon, pill, money, number, date, today, iso, stat, table, toast, friendlyError, modal, form, confirmBox, loading, empty, csvDownload, initials } from './ui.js';
import { sb, list, insert, update, remove, clients, team, settings } from './db.js';
import { pageHead, card } from './shared.js';
import { session } from './state.js';
import { EXPENSE_CATEGORIES, PAY_MODES, isOneTime, WEEKLY_OFF, PAYROLL_UNMARKED_IS_LOP } from './config.js';
import { payslipDoc, payslipFile, downloadPdf, sharePdfToWhatsApp, toPdfBlob, downloadBlob, pageShell } from './pdf.js';

// ───────── date helpers ─────────
const firstOf = (d) => iso(new Date(d.getFullYear(), d.getMonth(), 1));
const lastOf = (d) => iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
const monthLabel = (d) => d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const shortMonth = (ym) => new Date(ym + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
function monthNav(get, set, reload) {
  return h('div', { class: 'month-nav' },
    h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => { const m = get(); set(new Date(m.getFullYear(), m.getMonth() - 1, 1)); reload(); } }, icon('left')),
    h('strong', { class: 'month-label' }, monthLabel(get())),
    h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => { const m = get(); set(new Date(m.getFullYear(), m.getMonth() + 1, 1)); reload(); } }, icon('right')));
}
function workingDays(fromIso, toIso) {
  let n = 0; const d = new Date(fromIso + 'T00:00:00'), end = new Date(toIso + 'T00:00:00');
  while (d <= end) { if (!WEEKLY_OFF.includes(d.getDay())) n++; d.setDate(d.getDate() + 1); }
  return n;
}
function overlapWorkingDays(l, from, to) {
  const a = l.from_date > from ? l.from_date : from, b = l.to_date < to ? l.to_date : to;
  if (a > b) return 0;
  return l.leave_type === 'Half day' ? 0.5 : workingDays(a, b);
}
const round = (n) => Math.round(Number(n || 0));

// ═════════════════ Expenses ═════════════════
export async function expensesPage(root) {
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let cat = '';
  const cl = await clients();
  const cname = (id) => cl.find((c) => c.id === id)?.name;
  root.append(pageHead('Expenses', 'Everything the agency spends: rent, tools, freelancers, ad spend. Used in the business report.',
    h('button', { class: 'btn primary', onclick: () => edit({}) }, icon('plus', 16), 'Add expense')));
  const body = h('div'); root.append(body);
  const fields = [
    { name: 'expense_date', label: 'Date', type: 'date', required: true, default: today() },
    { name: 'amount', label: 'Amount paid (₹)', type: 'number', min: 1, required: true },
    { name: 'category', label: 'Category', type: 'select', options: EXPENSE_CATEGORIES, required: true, default: 'Software & tools' },
    { name: 'paid_via', label: 'Paid via', type: 'select', options: PAY_MODES, default: 'UPI' },
    { name: 'description', label: 'What for', required: true, full: true, placeholder: 'e.g. Canva Pro yearly, office rent December' },
    { name: 'vendor', label: 'Paid to (vendor)' },
    { name: 'gst_amount', label: 'GST included (₹, if any)', type: 'number', min: 0 },
    { name: 'client_id', label: 'For a client? (optional)', type: 'select', options: cl.map((c) => [c.id, c.name]), emptyLabel: 'No, agency expense' },
    { name: 'receipt_url', label: 'Bill / receipt link (Drive)', type: 'url' },
    { name: 'recurring', label: 'Repeats every month (rent, subscriptions)', type: 'checkbox' },
  ];
  function edit(row) {
    const isNew = !row.id;
    let close;
    close = modal(isNew ? 'Add expense' : 'Edit expense', form(fields, row, {
      submitLabel: isNew ? 'Add expense' : 'Save',
      onSubmit: async (v) => {
        v.gst_amount = v.gst_amount || 0;
        if (isNew) await insert('gt_expenses', { ...v, created_by: session.user.id }); else await update('gt_expenses', row.id, v);
        toast('Saved'); close(); load();
      },
      onDelete: isNew ? null : async () => {
        if (!(await confirmBox('Delete this expense?'))) return;
        try { await remove('gt_expenses', row.id); close(); load(); } catch (e) { toast(friendlyError(e), 'error'); }
      },
    }), { wide: true });
  }
  async function copyRecurring() {
    const prev = new Date(month.getFullYear(), month.getMonth() - 1, 1);
    const [last, now] = await Promise.all([
      list('gt_expenses', { eq: { recurring: true }, gte: ['expense_date', firstOf(prev)], lte: ['expense_date', lastOf(prev)] }),
      list('gt_expenses', { eq: { recurring: true }, gte: ['expense_date', firstOf(month)], lte: ['expense_date', lastOf(month)] })]);
    const have = new Set(now.map((e) => `${e.description}|${e.amount}`));
    const todo = last.filter((e) => !have.has(`${e.description}|${e.amount}`));
    if (!todo.length) { toast(`No repeating expenses from ${monthLabel(prev)} left to copy`); return; }
    if (!(await confirmBox(`Copy ${todo.length} repeating expense(s) into ${monthLabel(month)}? ${todo.map((e) => `${e.description} (${money(e.amount)})`).join(', ')}`, 'Copy'))) return;
    try {
      for (const e of todo) {
        const day = Math.min(Number(e.expense_date.slice(8, 10)), Number(lastOf(month).slice(8, 10)));
        const { id, created_at, ...rest } = e;
        await insert('gt_expenses', { ...rest, expense_date: firstOf(month).slice(0, 8) + String(day).padStart(2, '0'), created_by: session.user.id });
      }
      toast('Copied'); load();
    } catch (e) { toast(friendlyError(e), 'error'); }
  }
  async function load() {
    clear(body).append(loading());
    const rows = await list('gt_expenses', { eq: { category: cat }, gte: ['expense_date', firstOf(month)], lte: ['expense_date', lastOf(month)], order: 'expense_date', asc: false });
    const total = rows.reduce((t, e) => t + Number(e.amount), 0);
    const byCat = {};
    rows.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount); });
    clear(body).append(
      h('div', { class: 'toolbar' }, monthNav(() => month, (m) => { month = m; }, load),
        h('div', { class: 'filters' },
          h('select', { onchange: (e) => { cat = e.target.value; load(); } }, h('option', { value: '' }, 'All categories'), EXPENSE_CATEGORIES.map((c) => h('option', { value: c, selected: c === cat }, c))),
          h('button', { class: 'btn ghost sm', onclick: copyRecurring }, '↻ Copy repeating from last month'),
          h('button', { class: 'btn ghost sm', onclick: () => csvDownload(`expenses-${firstOf(month).slice(0, 7)}.csv`, rows.map((e) => ({ Date: e.expense_date, Category: e.category, Description: e.description, Vendor: e.vendor || '', Amount: Number(e.amount), GST: Number(e.gst_amount), 'Paid via': e.paid_via || '', Client: cname(e.client_id) || '' }))) }, icon('download', 15), 'Export'))),
      h('div', { class: 'stats-grid' }, stat(`Spent in ${monthLabel(month)}`, money(total), `${rows.length} expense(s)`),
        stat('Repeating every month', money(rows.filter((e) => e.recurring).reduce((t, e) => t + Number(e.amount), 0))),
        stat('Spent for clients', money(rows.filter((e) => e.client_id).reduce((t, e) => t + Number(e.amount), 0)))),
      Object.keys(byCat).length ? card('By category', shareBars(Object.entries(byCat).sort((a, b) => b[1] - a[1]), total)) : null,
      table([
        { key: 'expense_date', label: 'Date', render: (e) => date(e.expense_date, { day: 'numeric', month: 'short' }) },
        { key: 'description', label: 'What for', render: (e) => h('div', {}, h('strong', {}, e.description), h('div', { class: 'muted small' }, [e.vendor, cname(e.client_id) ? 'for ' + cname(e.client_id) : null, e.recurring ? 'monthly' : null].filter(Boolean).join(' · '))) },
        { key: 'category', label: 'Category' },
        { key: 'paid_via', label: 'Paid via' },
        { key: 'amount', label: 'Amount', align: 'right', render: (e) => money(e.amount) },
      ], rows, { onRow: edit, emptyText: 'No expenses this month.' }));
  }
  load();
}

function shareBars(entries, total) {
  return h('div', { class: 'sharebars' }, entries.map(([k, v]) => h('div', { class: 'sharebar' },
    h('div', { class: 'sb-top' }, h('span', {}, k), h('b', {}, `${money(v)} · ${total ? Math.round((v / total) * 100) : 0}%`)),
    h('div', { class: 'progress' }, h('div', { style: { width: `${total ? (v / total) * 100 : 0}%` } })))));
}

// ═════════════════ Payroll ═════════════════
export async function payrollPage(root) {
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let tab = 'payroll';
  root.append(pageHead('Salaries & payroll', 'Set each person’s salary once. Each month, generate payroll from attendance and leave, check it, mark it paid and send payslips.'));
  const tabs = h('div', { class: 'seg tabs' });
  const body = h('div');
  root.append(tabs, body);
  const s = await settings();

  function drawTabs() {
    clear(tabs).append(...[['payroll', 'Monthly payroll'], ['setup', 'Salary setup']].map(([k, l]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; drawTabs(); load(); } }, l)));
  }

  async function compute(person, sal, existing) {
    const from = firstOf(month), to = lastOf(month);
    const joined = person.joined_on && person.joined_on > from ? person.joined_on : from;
    const upto = today() < to ? today() : to;
    const [att, leaves] = await Promise.all([
      list('gt_attendance', { eq: { user_id: person.id }, gte: ['work_date', from], lte: ['work_date', to] }),
      list('gt_leaves', { eq: { user_id: person.id, status: 'Approved' }, lte: ['from_date', to] })]);
    const lv = leaves.filter((l) => l.to_date >= from);
    const wd = workingDays(from, to);
    const present = att.length;
    const paidLeave = lv.filter((l) => l.leave_type !== 'Unpaid').reduce((t, l) => t + overlapWorkingDays(l, from, to), 0);
    const unpaid = lv.filter((l) => l.leave_type === 'Unpaid').reduce((t, l) => t + overlapWorkingDays(l, from, to), 0);
    const notJoined = joined > from ? workingDays(from, iso(new Date(new Date(joined + 'T00:00:00').getTime() - 86400000))) : 0;
    const elapsed = joined <= upto ? workingDays(joined, upto) : 0;
    const absent = Math.max(0, elapsed - present - paidLeave - unpaid);
    const lop = existing?.lop_days ?? Math.min(wd, unpaid + notJoined + (PAYROLL_UNMARKED_IS_LOP ? absent : 0));
    const base = Number(existing?.base_salary ?? sal.monthly_salary ?? 0);
    const lopAmount = round((base / wd) * lop);
    const bonus = Number(existing?.bonus || 0), ded = Number(existing?.deductions || 0);
    return { user_id: person.id, month: from, base_salary: base, working_days: wd, present_days: present, paid_leave_days: paidLeave,
      lop_days: lop, lop_amount: lopAmount, bonus, deductions: ded, net_pay: Math.max(0, base - lopAmount + bonus - ded),
      notes: absent && !PAYROLL_UNMARKED_IS_LOP ? `${absent} working day(s) without check-in so far (not deducted).` : null };
  }

  async function generate(people, sals, rows) {
    const withSalary = people.filter((p) => Number(sals[p.id]?.monthly_salary) > 0);
    if (!withSalary.length) { toast('Set salaries first in “Salary setup”', 'error'); tab = 'setup'; drawTabs(); load(); return; }
    const drafts = withSalary.filter((p) => !rows.find((r) => r.user_id === p.id && r.status === 'Paid'));
    if (!(await confirmBox(`Work out ${monthLabel(month)} payroll for ${drafts.length} person(s) from attendance and approved leave? Approved unpaid leave is deducted. Days without a check-in are NOT deducted, but are noted on each row so you can decide. You can edit every figure before paying.`, 'Generate'))) return;
    try {
      for (const p of drafts) {
        const ex = rows.find((r) => r.user_id === p.id);
        const v = await compute(p, sals[p.id], null);
        if (ex) { v.bonus = Number(ex.bonus || 0); v.deductions = Number(ex.deductions || 0); if (ex.notes && !String(ex.notes).includes('without check-in')) v.notes = ex.notes; v.net_pay = Math.max(0, v.base_salary - v.lop_amount + v.bonus - v.deductions); await update('gt_payroll', ex.id, v); }
        else await insert('gt_payroll', { ...v, status: 'Draft' });
      }
      toast('Payroll worked out. Check each row, then mark as paid.'); load();
    } catch (e) { toast(friendlyError(e), 'error'); }
  }

  function editRow(r, person, sal) {
    let close;
    close = modal(`${person.full_name || person.email} · ${monthLabel(month)}`, h('div', {},
      h('div', { class: 'quick-actions' },
        h('button', { class: 'btn', onclick: () => downloadPdf(payslipDoc(r, person, s, sal), payslipFile(r, person)) }, icon('download', 16), 'Payslip PDF'),
        h('button', { class: 'btn wa', onclick: () => sharePdfToWhatsApp(payslipDoc(r, person, s, sal), payslipFile(r, person),
          `Hi ${person.full_name?.split(' ')[0] || ''}, your payslip for ${monthLabel(month)} is attached. Net pay: ${money(r.net_pay)}. Thank you for your hard work! 🌱`, person.phone) }, icon('whatsapp', 16), 'Send payslip')),
      h('p', { class: 'muted small' }, `Working days ${r.working_days} · present ${r.present_days} · paid leave ${r.paid_leave_days}. Loss-of-pay per day = salary ÷ working days = ${money(Number(r.base_salary) / Number(r.working_days || 26))}.`),
      r.notes && r.notes.includes('without check-in') ? h('p', { class: 'callout small' }, '⚠ ', r.notes, ' If they were really absent, add those days to Loss-of-pay days.') : null,
      form([
        { name: 'base_salary', label: 'Monthly salary (₹)', type: 'number', min: 0, required: true },
        { name: 'lop_days', label: 'Loss-of-pay days', type: 'number', min: 0, step: '0.5' },
        { name: 'bonus', label: 'Bonus / incentive (₹)', type: 'number', min: 0 },
        { name: 'deductions', label: 'Deductions (₹)', type: 'number', min: 0, help: 'Advance recovery, TDS, PF…' },
        { name: 'deduction_note', label: 'Deduction note', full: true },
        { name: 'status', label: 'Status', type: 'select', options: ['Draft', 'Paid'], required: true },
        { name: 'paid_on', label: 'Paid on', type: 'date' },
        { name: 'pay_mode', label: 'Paid by', type: 'select', options: PAY_MODES },
        { name: 'notes', label: 'Note on payslip', type: 'textarea', rows: 2, help: 'The automatic “without check-in” reminder is for you only and never prints on the payslip.' },
      ], r, {
        onSubmit: async (v) => {
          const base = Number(v.base_salary || 0), lop = Number(v.lop_days || 0);
          const lopAmount = round((base / Number(r.working_days || 26)) * lop);
          const out = { ...v, base_salary: base, lop_days: lop, lop_amount: lopAmount, bonus: Number(v.bonus || 0), deductions: Number(v.deductions || 0) };
          out.net_pay = Math.max(0, base - lopAmount + out.bonus - out.deductions);
          if (out.status === 'Paid' && !out.paid_on) out.paid_on = today();
          await update('gt_payroll', r.id, out); toast(`Saved · net pay ${money(out.net_pay)}`); close(); load();
        },
        onDelete: r.status === 'Paid' ? null : async () => {
          if (!(await confirmBox('Remove this payroll row? You can generate it again.'))) return;
          try { await remove('gt_payroll', r.id); close(); load(); } catch (e) { toast(friendlyError(e), 'error'); }
        },
      })), { wide: true });
  }

  function editSalary(person, sal) {
    let close;
    close = modal(`Salary · ${person.full_name || person.email}`, form([
      { name: 'monthly_salary', label: 'Monthly salary (₹, fixed in-hand before deductions)', type: 'number', min: 0, required: true, full: true },
      { name: 'effective_from', label: 'Effective from', type: 'date', default: today() },
      { name: 'pan', label: 'PAN (optional, printed on payslip)' },
      { name: 'bank_details', label: 'Bank details for salary transfer', type: 'textarea', rows: 2, placeholder: 'Bank, A/c no., IFSC or UPI ID' },
      { name: 'notes', label: 'Private notes', type: 'textarea', rows: 2 },
    ], sal || {}, { onSubmit: async (v) => {
      const { error } = await sb.from('gt_salary_profiles').upsert({ user_id: person.id, ...v, monthly_salary: Number(v.monthly_salary || 0), updated_at: new Date().toISOString() });
      if (error) throw error;
      toast('Salary saved'); close(); load();
    } }));
  }

  async function load() {
    clear(body).append(loading());
    const [people, salRows, rows] = await Promise.all([team(true), list('gt_salary_profiles', { order: null }), list('gt_payroll', { eq: { month: firstOf(month) }, order: null })]);
    const sals = Object.fromEntries(salRows.map((x) => [x.user_id, x]));
    const byId = Object.fromEntries(people.map((p) => [p.id, p]));
    clear(body);
    if (tab === 'setup') {
      body.append(h('p', { class: 'muted small' }, 'Only admins can see this. Employees only ever see their own payslips, after you mark them paid.'),
        table([
          { key: 'name', label: 'Person', text: (p) => p.full_name || p.email, render: (p) => h('div', { class: 'who' }, h('span', { class: 'avatar' }, initials(p.full_name || p.email)), h('div', {}, h('strong', {}, p.full_name || p.email), h('div', { class: 'muted small' }, p.designation || (p.role === 'admin' ? 'Admin' : 'Employee')))) },
          { key: 'salary', label: 'Monthly salary', align: 'right', sortValue: (p) => Number(sals[p.id]?.monthly_salary || 0), render: (p) => sals[p.id] ? money(sals[p.id].monthly_salary) : h('span', { class: 'muted' }, 'Not set') },
          { key: 'from', label: 'Since', render: (p) => date(sals[p.id]?.effective_from) },
          { key: 'bank', label: 'Bank details', render: (p) => sals[p.id]?.bank_details ? h('span', { class: 'small' }, sals[p.id].bank_details) : '—' },
        ], people, { onRow: (p) => editSalary(p, sals[p.id]), emptyText: 'Add employees on the Team page first.' }),
        h('p', { class: 'muted small' }, `Total monthly salary bill: ${money(salRows.reduce((t, x) => t + Number(x.monthly_salary || 0), 0))}. Tap a person to set or change their salary.`));
      return;
    }
    const totalNet = rows.reduce((t, r) => t + Number(r.net_pay), 0);
    const paid = rows.filter((r) => r.status === 'Paid');
    body.append(
      h('div', { class: 'toolbar' }, monthNav(() => month, (m) => { month = m; }, load),
        h('div', { class: 'filters' },
          h('button', { class: 'btn primary', onclick: () => generate(people, sals, rows) }, '⚙ ' + (rows.length ? 'Recalculate drafts' : 'Generate payroll')),
          rows.some((r) => r.status === 'Draft') ? h('button', { class: 'btn', onclick: async () => {
            const drafts = rows.filter((r) => r.status === 'Draft');
            if (!(await confirmBox(`Mark ${drafts.length} payslip(s) as paid today, total ${money(drafts.reduce((t, r) => t + Number(r.net_pay), 0))}? Employees will then see them.`, 'Mark all paid'))) return;
            try { for (const r of drafts) await update('gt_payroll', r.id, { status: 'Paid', paid_on: today(), pay_mode: r.pay_mode || 'Bank transfer' }); toast('All marked paid'); load(); } catch (e) { toast(friendlyError(e), 'error'); }
          } }, '✓ Mark all paid') : null,
          rows.length ? h('button', { class: 'btn ghost sm', onclick: () => csvDownload(`payroll-${firstOf(month).slice(0, 7)}.csv`, rows.map((r) => ({
            Name: byId[r.user_id]?.full_name || byId[r.user_id]?.email || '', Salary: Number(r.base_salary), 'Working days': Number(r.working_days), Present: Number(r.present_days),
            'Paid leave': Number(r.paid_leave_days), 'LOP days': Number(r.lop_days), 'LOP amount': Number(r.lop_amount), Bonus: Number(r.bonus), Deductions: Number(r.deductions),
            'Net pay': Number(r.net_pay), Status: r.status, 'Paid on': r.paid_on || '', 'Bank details': sals[r.user_id]?.bank_details || '' }))) }, icon('download', 15), 'Export for bank') : null)),
      h('div', { class: 'stats-grid' }, stat('Net payroll', money(totalNet), `${rows.length} person(s)`), stat('Paid', money(paid.reduce((t, r) => t + Number(r.net_pay), 0)), `${paid.length} paid`),
        stat('Still to pay', money(totalNet - paid.reduce((t, r) => t + Number(r.net_pay), 0)), null, rows.length > paid.length ? 'down' : null),
        stat('Loss of pay saved', money(rows.reduce((t, r) => t + Number(r.lop_amount), 0)))),
      rows.length ? table([
        { key: 'user_id', label: 'Person', text: (r) => byId[r.user_id]?.full_name || '', render: (r) => h('strong', {}, byId[r.user_id]?.full_name || byId[r.user_id]?.email || 'Removed') },
        { key: 'base_salary', label: 'Salary', align: 'right', render: (r) => money(r.base_salary) },
        { key: 'present_days', label: 'Present', align: 'right', render: (r) => h('span', { title: r.notes || '' }, `${Number(r.present_days)}/${Number(r.working_days)}`, r.notes && r.notes.includes('without check-in') ? h('span', { class: 'soon' }, ' ⚠') : null) },
        { key: 'lop_days', label: 'LOP', align: 'right', render: (r) => Number(r.lop_days) ? h('span', { class: 'late' }, `${Number(r.lop_days)}d · −${money(r.lop_amount)}`) : '—' },
        { key: 'bonus', label: '+ / −', align: 'right', render: (r) => [Number(r.bonus) ? '+' + money(r.bonus) : null, Number(r.deductions) ? '−' + money(r.deductions) : null].filter(Boolean).join(' ') || '—' },
        { key: 'net_pay', label: 'Net pay', align: 'right', render: (r) => h('strong', {}, money(r.net_pay)) },
        { key: 'status', label: 'Status', render: (r) => pill(r.status) },
      ], rows, { onRow: (r) => editRow(r, byId[r.user_id] || {}, sals[r.user_id]), searchable: false })
        : empty('No payroll yet for ' + monthLabel(month), 'Click “Generate payroll” to work it out from attendance and leave.'));
  }
  drawTabs(); load();
}

// ═════════════════ My payslips (employees) ═════════════════
export async function myPayslipsPage(root) {
  root.append(pageHead('My payslips', 'Download your payslip for any month once it has been paid.'));
  const [rows, s, salRows] = await Promise.all([list('gt_payroll', { eq: { user_id: session.user.id }, order: 'month', asc: false }), settings(), list('gt_salary_profiles', { eq: { user_id: session.user.id }, order: null })]);
  const sal = salRows[0] || {};
  root.append(rows.length ? table([
    { key: 'month', label: 'Month', render: (r) => monthLabel(new Date(r.month + 'T00:00:00')) },
    { key: 'net_pay', label: 'Net pay', align: 'right', render: (r) => h('strong', {}, money(r.net_pay)) },
    { key: 'paid_on', label: 'Paid on', render: (r) => date(r.paid_on) },
    { key: 'pdf', label: '', sort: false, render: (r) => h('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); downloadPdf(payslipDoc(r, session.profile, s, sal), payslipFile(r, session.profile)); } }, icon('download', 15), 'PDF') },
  ], rows, { searchable: false }) : empty('No payslips yet', 'Your payslips appear here after each salary is paid.'));
}

// ═════════════════ Business report ═════════════════
function fyStart(d = new Date()) { return new Date(d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1, 3, 1); }
const PERIODS = {
  'This month': () => { const n = new Date(); return [firstOf(n), lastOf(n)]; },
  'Last month': () => { const n = new Date(); const p = new Date(n.getFullYear(), n.getMonth() - 1, 1); return [firstOf(p), lastOf(p)]; },
  'Last 3 months': () => { const n = new Date(); return [firstOf(new Date(n.getFullYear(), n.getMonth() - 2, 1)), lastOf(n)]; },
  'Last 6 months': () => { const n = new Date(); return [firstOf(new Date(n.getFullYear(), n.getMonth() - 5, 1)), lastOf(n)]; },
  'This financial year': () => { const s = fyStart(); return [iso(s), iso(new Date(s.getFullYear() + 1, 2, 31))]; },
  'Last financial year': () => { const s = fyStart(); return [iso(new Date(s.getFullYear() - 1, 3, 1)), iso(new Date(s.getFullYear(), 2, 31))]; },
};
function monthsBetween(from, to) {
  const out = []; const d = new Date(from.slice(0, 7) + '-01T00:00:00'), end = new Date(to.slice(0, 7) + '-01T00:00:00');
  while (d <= end && out.length < 24) { out.push(iso(d).slice(0, 7)); d.setMonth(d.getMonth() + 1); }
  return out;
}

function groupedChart(months, series) {
  const NS = 'http://www.w3.org/2000/svg';
  const W = Math.max(520, months.length * 74), H = 230, top = 16, bottom = 40, left = 6;
  const vals = series.flatMap((s) => s.values);
  const max = Math.max(1, ...vals), min = Math.min(0, ...vals);
  const y = (v) => top + ((max - v) / (max - min)) * (H - top - bottom);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img');
  const mk = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (text !== undefined) e.textContent = text; svg.append(e); return e; };
  mk('line', { x1: 0, x2: W, y1: y(0), y2: y(0), stroke: '#c9d2e6', 'stroke-width': 1 });
  const gw = (W - left) / months.length, bw = Math.min(22, (gw * 0.7) / series.length);
  months.forEach((m, i) => {
    const gx = left + gw * i + (gw - bw * series.length) / 2;
    series.forEach((s, j) => {
      const v = s.values[i] || 0, x = gx + j * bw;
      const r = mk('rect', { x, y: Math.min(y(v), y(0)), width: bw - 2, height: Math.max(1, Math.abs(y(v) - y(0))), rx: 3, fill: v < 0 ? '#d93a3a' : s.color });
      const t = document.createElementNS(NS, 'title'); t.textContent = `${shortMonth(m)} · ${s.name}: ${money(v)}`; r.append(t);
    });
    mk('text', { x: left + gw * i + gw / 2, y: H - 18, 'text-anchor': 'middle', class: 'chart-lab' }, shortMonth(m));
  });
  const legend = h('div', { class: 'legend' }, series.map((s) => h('span', { class: 'legend-item' }, h('span', { class: 'dot', style: { background: s.color } }), s.name)));
  return h('div', {}, legend, svg);
}

export async function businessReportPage(root) {
  let period = 'This month', from, to;
  [from, to] = PERIODS[period]();
  root.append(pageHead('Business report', 'How the agency is doing: money in, money out, profit, and which clients drive it.'));
  const bar = h('div', { class: 'toolbar no-print' });
  const body = h('div', { class: 'report-body' });
  root.append(bar, body);

  function drawBar() {
    const f = h('input', { type: 'date', value: from }), t = h('input', { type: 'date', value: to });
    clear(bar).append(h('div', { class: 'filters' },
      h('select', { onchange: (e) => { period = e.target.value; if (PERIODS[period]) [from, to] = PERIODS[period](); drawBar(); load(); } },
        [...Object.keys(PERIODS), 'Custom dates'].map((p) => h('option', { value: p, selected: p === period }, p))),
      period === 'Custom dates' ? h('span', { class: 'inline-form' }, f, '→', t, h('button', { class: 'btn sm', onclick: () => { from = f.value || from; to = t.value || to; load(); } }, 'Show')) : null),
      h('div', { class: 'filters' },
        h('button', { class: 'btn ghost sm', onclick: () => exportCsv() }, icon('download', 15), 'CSV'),
        h('button', { class: 'btn primary sm', onclick: async () => {
          const inner = body.cloneNode(true); inner.classList.add('pdf-report');
          inner.prepend(h('div', { class: 'pdf-card-label' }, `PERIOD: ${date(from)} – ${date(to)}`));
          const node = pageShell(await settings(), 'BUSINESS REPORT', inner, { signatures: false });
          try { downloadBlob(await toPdfBlob(node, `Business-report-${from}-to-${to}.pdf`), `Business-report-${from}-to-${to}.pdf`); toast('PDF downloaded'); } catch (e) { toast(e.message || String(e), 'error'); }
        } }, icon('download', 15), 'PDF')));
  }

  let last = null;
  function exportCsv() {
    if (!last) return;
    const r = [{ Item: 'Period', Value: `${from} to ${to}` }, ...last.summary.map(([k, v]) => ({ Item: k, Value: v })), { Item: '', Value: '' },
      ...last.byClient.map((c) => ({ Item: `Client: ${c.name}`, Value: c.collected, Hours: c.hours, Billing: c.billing }))];
    csvDownload(`business-report-${from}-to-${to}.csv`, r.map((x) => ({ Item: x.Item, Value: x.Value, Hours: x.Hours ?? '', Billing: x.Billing ?? '' })));
  }

  async function load() {
    clear(body).append(loading());
    const months = monthsBetween(from, to);
    const nowM = today().slice(0, 7);
    const chartMonths = (months.length >= 3 ? months : monthsBetween(iso(new Date(new Date(to).getFullYear(), new Date(to).getMonth() - 5, 1)), to)).filter((m) => m <= nowM);
    if (!chartMonths.length) chartMonths.push(nowM);
    const cFrom = chartMonths[0] + '-01';
    const [inv, exp, pay, cl, logs, leads] = await Promise.all([
      list('gt_invoices', { order: null }), list('gt_expenses', { gte: ['expense_date', cFrom < from ? cFrom : from], lte: ['expense_date', to], order: null }),
      list('gt_payroll', { gte: ['month', cFrom < from ? cFrom : from.slice(0, 8) + '01'], lte: ['month', to], order: null }), clients(true),
      list('gt_time_logs', { gte: ['work_date', from], lte: ['work_date', to], order: null }), list('gt_leads', { order: null })]);
    const inR = (d) => d && d >= from && d <= to;
    const inM = (d, m) => d && d.startsWith(m);
    const paidInv = inv.filter((i) => i.status === 'Paid' && inR(i.paid_on));
    const collected = paidInv.reduce((t, i) => t + Number(i.amount), 0);
    const gst = paidInv.reduce((t, i) => t + Number(i.tax_amount || 0), 0);
    const netRevenue = collected - gst;
    const billed = inv.filter((i) => i.status !== 'Cancelled' && inR(i.issue_date)).reduce((t, i) => t + Number(i.amount), 0);
    const unpaid = inv.filter((i) => ['Pending', 'Partially paid'].includes(i.status));
    const outstanding = unpaid.reduce((t, i) => t + Number(i.amount), 0);
    const overdue = unpaid.filter((i) => i.due_date && i.due_date < today()).reduce((t, i) => t + Number(i.amount), 0);
    const expR = exp.filter((e) => inR(e.expense_date));
    const expenses = expR.reduce((t, e) => t + Number(e.amount), 0);
    const payR = pay.filter((p) => p.month >= from.slice(0, 8) + '01' && p.month <= to);
    const salaryCost = (p) => Number(p.base_salary) - Number(p.lop_amount) + Number(p.bonus);
    const salaries = payR.reduce((t, p) => t + salaryCost(p), 0);
    const salariesUnpaid = payR.filter((p) => p.status !== 'Paid').reduce((t, p) => t + salaryCost(p), 0);
    const profit = netRevenue - expenses - salaries;
    const margin = netRevenue ? Math.round((profit / netRevenue) * 100) : 0;
    const active = cl.filter((c) => c.status === 'Active');
    const retainers = active.filter((c) => !isOneTime(c));
    const mrr = retainers.reduce((t, c) => t + Number(c.monthly_fee || 0), 0);
    const oneTime = active.filter(isOneTime);
    const newClients = cl.filter((c) => inR(c.start_date));
    const leadsIn = leads.filter((l) => inR((l.created_at || '').slice(0, 10)));
    const hours = logs.reduce((t, l) => t + Number(l.hours), 0);

    // monthly trend
    const trend = chartMonths.map((m) => {
      const rev = inv.filter((i) => i.status === 'Paid' && inM(i.paid_on, m)).reduce((t, i) => t + Number(i.amount) - Number(i.tax_amount || 0), 0);
      const cost = exp.filter((e) => inM(e.expense_date, m)).reduce((t, e) => t + Number(e.amount), 0) + pay.filter((p) => inM(p.month, m)).reduce((t, p) => t + salaryCost(p), 0);
      return { m, rev, cost, profit: rev - cost };
    });
    // by client
    const byClient = cl.map((c) => {
      const col = paidInv.filter((i) => i.client_id === c.id).reduce((t, i) => t + Number(i.amount) - Number(i.tax_amount || 0), 0);
      const hrs = logs.filter((l) => l.client_id === c.id).reduce((t, l) => t + Number(l.hours), 0);
      const spent = expR.filter((e) => e.client_id === c.id).reduce((t, e) => t + Number(e.amount), 0);
      return { name: c.name, billing: isOneTime(c) ? 'One-time' : 'Retainer', collected: col, hours: hrs, spent, perHour: hrs ? col / hrs : null, outstanding: unpaid.filter((i) => i.client_id === c.id).reduce((t, i) => t + Number(i.amount), 0) };
    }).filter((c) => c.collected || c.hours || c.outstanding || c.spent).sort((a, b) => b.collected - a.collected);
    const byCat = {};
    expR.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount); });
    if (salaries) byCat['Salaries'] = salaries;

    last = { summary: [['Collected (incl. GST)', collected], ['GST collected', gst], ['Revenue (excl. GST)', netRevenue], ['Expenses', expenses], ['Salaries', salaries], ['Profit', profit], ['Profit margin %', margin], ['Billed', billed], ['Outstanding now', outstanding], ['Monthly retainers (MRR)', mrr]], byClient: byClient.map((c) => ({ ...c, collected: Math.round(c.collected) })) };

    clear(body).append(
      h('div', { class: 'callout big report-lead' },
        h('div', { class: 'muted small' }, `${date(from)} – ${date(to)}`),
        h('h2', {}, profit >= 0 ? `Profit ${money(profit)}` : `Loss ${money(-profit)}`),
        h('div', {}, `${money(netRevenue)} revenue − ${money(expenses)} expenses − ${money(salaries)} salaries`, netRevenue && profit > 0 ? ` · ${margin}% margin` : '')),
      h('div', { class: 'stats-grid' },
        stat('Money collected', money(collected), gst ? `incl. ${money(gst)} GST` : `${paidInv.length} invoice(s) paid`),
        stat('Billed (invoiced)', money(billed)),
        stat('Expenses', money(expenses), `${expR.length} entries`),
        stat('Salaries', money(salaries), salariesUnpaid ? `${money(salariesUnpaid)} not yet paid` : `${payR.length} payslip(s)`),
        stat('Outstanding now', money(outstanding), overdue ? `${money(overdue)} overdue` : 'nothing overdue', overdue ? 'down' : null),
        stat('Monthly retainers', money(mrr), `${retainers.length} retainer client(s)`),
        stat('One-time projects', number(oneTime.length), oneTime.length ? `${money(oneTime.reduce((t, c) => t + Number(c.project_value || 0), 0))} total value` : 'active now'),
        stat('New clients', number(newClients.length), `${leadsIn.length} new lead(s) · ${leadsIn.filter((l) => l.stage === 'Won').length} won`)),
      card('Revenue vs costs by month', groupedChart(trend.map((t) => t.m), [
        { name: 'Revenue (excl. GST)', color: '#1754f8', values: trend.map((t) => t.rev) },
        { name: 'Expenses + salaries', color: '#00b5d8', values: trend.map((t) => t.cost) },
        { name: 'Profit', color: '#12a150', values: trend.map((t) => t.profit) }])),
      h('div', { class: 'two-col' },
        card('Revenue by client', byClient.length ? table([
          { key: 'name', label: 'Client', render: (c) => h('div', {}, h('strong', {}, c.name), h('div', { class: 'muted small' }, c.billing)) },
          { key: 'collected', label: 'Collected', align: 'right', render: (c) => money(c.collected) },
          { key: 'hours', label: 'Hours', align: 'right', render: (c) => c.hours ? number(Math.round(c.hours * 10) / 10) : '—' },
          { key: 'perHour', label: '₹ / hour', align: 'right', sortValue: (c) => c.perHour || 0, render: (c) => c.perHour ? money(c.perHour) : '—' },
          { key: 'outstanding', label: 'Unpaid', align: 'right', render: (c) => c.outstanding ? h('span', { class: 'late' }, money(c.outstanding)) : '—' },
        ], byClient, { searchable: false }) : h('p', { class: 'muted' }, 'No payments received in this period.')),
        card('Where the money went', Object.keys(byCat).length ? shareBars(Object.entries(byCat).sort((a, b) => b[1] - a[1]), expenses + salaries) : h('p', { class: 'muted' }, 'No expenses or salaries in this period.'))),
      card('Team time', h('p', {}, `${number(Math.round(hours))} hours logged in timesheets`, hours && netRevenue ? ` · average ${money(netRevenue / hours)} of revenue per hour worked` : '', '.')));
  }
  drawBar(); load();
}

// ═════════════════ Settings ═════════════════
const STANDARD_TERMS = [
  'Prices are in INR and exclude GST; applicable GST is added to invoices.',
  'One-time projects: 50% advance and 50% before final handover. Monthly retainers are payable in advance.',
  'Monthly marketing retainers have a 3-month minimum commitment.',
  'Two revision rounds per deliverable are included; scope changes are quoted separately.',
  'Ad spend, domains, hosting, software and other third-party costs are charged separately.',
  'No specific sales, leads, rankings or ROAS results are guaranteed.',
  'Final approved files are handed over after full payment.',
].join('\n');

export async function settingsPage(root) {
  const s = await settings(true);
  root.append(pageHead('Settings', 'Your agency details. They print on every invoice and payslip.',
    h('button', { class: 'btn ghost', onclick: () => {
      const ta = root.querySelector('textarea[name=invoice_terms]');
      if (ta) { ta.value = STANDARD_TERMS; ta.focus(); toast('Standard terms filled in. Click “Save settings” to keep them.'); }
    } }, 'Use our standard terms')));
  root.append(card(null, form([
    { name: 'business_name', label: 'Business name', required: true },
    { name: 'tagline', label: 'Tagline' },
    { name: 'address', label: 'Address', type: 'textarea', rows: 2 },
    { name: 'phone', label: 'Phone' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'website', label: 'Website' },
    { name: 'gstin', label: 'GSTIN (leave empty if not registered)' },
    { name: 'pan', label: 'PAN' },
    { name: 'upi_id', label: 'UPI ID (for payments)', placeholder: 'e.g. growtogether@okaxis' },
    { name: 'account_name', label: 'Bank account name' },
    { name: 'bank_name', label: 'Bank name & branch' },
    { name: 'account_number', label: 'Account number' },
    { name: 'ifsc', label: 'IFSC' },
    { name: 'invoice_prefix', label: 'Invoice number prefix', required: true, help: 'Invoices are numbered like GT-2026-001.' },
    { name: 'default_tax_percent', label: 'Default GST % on new invoices', type: 'number', min: 0, max: 28, step: '0.5', help: '0 if you are not GST registered, usually 18 if you are.' },
    { name: 'payment_due_days', label: 'Payment due after (days)', type: 'number', min: 0, max: 90 },
    { name: 'invoice_terms', label: 'Terms & conditions printed on invoices (one per line)', type: 'textarea', rows: 7 },
  ], s, { submitLabel: 'Save settings', onSubmit: async (v) => {
    v.default_tax_percent = v.default_tax_percent || 0; v.payment_due_days = v.payment_due_days ?? 7;
    await update('gt_settings', 1, { ...v, updated_at: new Date().toISOString() }); await settings(true); toast('Settings saved');
  } })));
}
