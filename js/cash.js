// Cash & bank: accounts (bank, cash, UPI, loans), balances, a ledger built from
// manual entries + paid invoices + expenses + salaries, transfers and loan EMIs.
import { h, clear, icon, pill, money, date, today, iso, stat, table, toast, friendlyError, modal, form, confirmBox, loading, empty, csvDownload } from './ui.js';
import { list, insert, update, remove, clients } from './db.js';
import { pageHead, card } from './shared.js';
import { session } from './state.js';
import { ACCOUNT_KINDS, PAY_MODES } from './config.js';

// crypto.randomUUID needs a secure (https) page; fall back so it never breaks
const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
const IN_CATS = ['Client payment', 'Other income', 'Loan received', 'Owner investment', 'Interest earned', 'Refund', 'Transfer in', 'Opening adjustment', 'Other'];
const OUT_CATS = ['Supplier payment', 'Owner withdrawal', 'Tax payment', 'Loan EMI', 'Loan interest', 'Bank charges', 'Transfer out', 'Other'];

// Every money movement for every account, from all sources
export async function ledger() {
  const [accounts, txns, inv, exp, pay, cl] = await Promise.all([
    list('gt_accounts', { order: 'created_at', asc: true }), list('gt_transactions', { order: 'txn_date', asc: true }),
    list('gt_invoices', { eq: { status: 'Paid' }, order: null }), list('gt_expenses', { order: null }), list('gt_payroll', { eq: { status: 'Paid' }, order: null }), clients()]);
  const cname = (id) => cl.find((c) => c.id === id)?.name || '';
  const rows = [
    ...txns.map((t) => ({ id: t.id, src: 'manual', account_id: t.account_id, date: t.txn_date, dir: t.direction, amount: Number(t.amount), category: t.category, text: t.description || t.category, group: t.transfer_group, raw: t })),
    ...inv.filter((i) => i.account_id).map((i) => ({ id: 'inv-' + i.id, src: 'invoice', account_id: i.account_id, date: i.paid_on || i.issue_date, dir: 'in', amount: Number(i.amount), category: 'Client payment', text: `Invoice ${i.invoice_no} · ${cname(i.client_id)}` })),
    ...exp.filter((e) => e.account_id).map((e) => ({ id: 'exp-' + e.id, src: 'expense', account_id: e.account_id, date: e.expense_date, dir: 'out', amount: Number(e.amount), category: e.category, text: e.description })),
    ...pay.filter((p) => p.account_id).map((p) => ({ id: 'pay-' + p.id, src: 'salary', account_id: p.account_id, date: p.paid_on || p.month, dir: 'out', amount: Number(p.net_pay), category: 'Salary', text: `Salary ${p.month.slice(0, 7)}` })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const balance = (a, upto = '9999-12-31') => rows.filter((r) => r.account_id === a.id && r.date <= upto && r.date >= a.opening_date)
    .reduce((t, r) => t + (r.dir === 'in' ? r.amount : -r.amount), Number(a.opening_balance || 0));
  return { accounts, rows, balance };
}

export async function cashPage(root) {
  let sel = '';
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  root.append(pageHead('Cash & bank', 'Bank accounts, cash in hand and loans. Paid invoices, expenses and salaries show up here automatically when you choose the account.',
    h('button', { class: 'btn ghost', onclick: () => editAccount({}) }, icon('plus', 16), 'Add account')));
  const body = h('div'); root.append(body);
  let L;

  function editAccount(a) {
    const isNew = !a.id;
    let close;
    const f = form([
      { name: 'name', label: 'Account name', required: true, placeholder: 'e.g. HDFC Current, Cash in office, Business loan' },
      { name: 'kind', label: 'Type', type: 'select', options: ACCOUNT_KINDS, required: true, default: 'Bank' },
      { name: 'bank_name', label: 'Bank / lender' },
      { name: 'account_last4', label: 'Last 4 digits of account' },
      { name: 'opening_balance', label: 'Balance on the start date (₹). For a loan: amount still owed', type: 'number', required: true, default: 0, full: true },
      { name: 'opening_date', label: 'Start date', type: 'date', required: true, default: today() },
      { name: 'interest_rate', label: 'Loan interest % per year', type: 'number', step: '0.01', min: 0 },
      { name: 'emi_amount', label: 'Loan EMI (₹ per month)', type: 'number', min: 0 },
      { name: 'emi_day', label: 'EMI date (day of month)', type: 'number', min: 1, max: 31 },
      { name: 'loan_end_date', label: 'Loan ends on', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
    ], a, {
      submitLabel: isNew ? 'Add account' : 'Save',
      onSubmit: async (v) => {
        v.opening_balance = v.opening_balance || 0;
        if (isNew) await insert('gt_accounts', v); else await update('gt_accounts', a.id, v);
        toast('Saved'); close(); load();
      },
      onDelete: isNew ? null : async () => {
        if (!(await confirmBox(`Delete “${a.name}” and its manual entries? Invoices, expenses and salaries linked to it are kept, just unlinked.`))) return;
        try { await remove('gt_accounts', a.id); close(); sel = ''; load(); } catch (e) { toast(friendlyError(e), 'error'); }
      },
    });
    close = modal(isNew ? 'Add account' : `Edit ${a.name}`, h('div', {}, h('p', { class: 'muted small' }, 'Loan fields are only needed for loans.'), f), { wide: true });
  }

  function entry(dir, account) {
    let close;
    close = modal(dir === 'in' ? 'Money in' : 'Money out', h('div', {},
      h('p', { class: 'muted small' }, dir === 'in' ? 'For client payments, use “Mark as paid” on the invoice instead, so it isn’t counted twice.' : 'For running costs (rent, tools…), add an Expense instead so it shows in the business report.'),
      form([
        { name: 'account_id', label: 'Account', type: 'select', options: L.accounts.filter((a) => !a.archived).map((a) => [a.id, a.name]), required: true, default: account?.id },
        { name: 'txn_date', label: 'Date', type: 'date', required: true, default: today() },
        { name: 'amount', label: 'Amount (₹)', type: 'number', min: 1, required: true },
        { name: 'category', label: 'Category', type: 'select', options: dir === 'in' ? IN_CATS : OUT_CATS, required: true },
        { name: 'description', label: 'Description', full: true },
      ], {}, { submitLabel: 'Save', onSubmit: async (v) => {
        await insert('gt_transactions', { ...v, direction: dir, created_by: session.user.id }); toast('Saved'); close(); load();
      } })));
  }

  function transfer() {
    let close;
    const accs = L.accounts.filter((a) => !a.archived && a.kind !== 'Loan').map((a) => [a.id, a.name]);
    close = modal('Transfer between accounts', h('div', {},
      h('p', { class: 'muted small' }, 'E.g. cash withdrawn from the bank, or cash deposited into the bank.'),
      form([
        { name: 'from', label: 'From', type: 'select', options: accs, required: true },
        { name: 'to', label: 'To', type: 'select', options: accs, required: true },
        { name: 'txn_date', label: 'Date', type: 'date', required: true, default: today() },
        { name: 'amount', label: 'Amount (₹)', type: 'number', min: 1, required: true },
        { name: 'description', label: 'Note', full: true },
      ], {}, { submitLabel: 'Transfer', onSubmit: async (v) => {
        if (v.from === v.to) throw new Error('Choose two different accounts.');
        const g = uuid();
        await insert('gt_transactions', { account_id: v.from, direction: 'out', amount: v.amount, txn_date: v.txn_date, category: 'Transfer out', description: v.description || `To ${L.accounts.find((a) => a.id === v.to)?.name}`, transfer_group: g, created_by: session.user.id });
        await insert('gt_transactions', { account_id: v.to, direction: 'in', amount: v.amount, txn_date: v.txn_date, category: 'Transfer in', description: v.description || `From ${L.accounts.find((a) => a.id === v.from)?.name}`, transfer_group: g, created_by: session.user.id });
        toast('Transferred'); close(); load();
      } })));
  }

  function payEmi(loan) {
    let close;
    const owed = L.balance(loan);
    const monthlyInterest = loan.interest_rate ? Math.round((owed * Number(loan.interest_rate)) / 1200) : 0;
    const emi = Number(loan.emi_amount || 0);
    close = modal(`Pay EMI · ${loan.name}`, h('div', {},
      h('p', { class: 'muted small' }, `Still owed: ${money(owed)}. The principal part reduces the loan; the interest part is a cost in your business report.`),
      form([
        { name: 'from', label: 'Paid from', type: 'select', options: L.accounts.filter((a) => a.kind !== 'Loan' && !a.archived).map((a) => [a.id, a.name]), required: true },
        { name: 'txn_date', label: 'Date', type: 'date', required: true, default: today() },
        { name: 'principal', label: 'Principal part (₹)', type: 'number', min: 0, required: true, default: emi ? Math.max(0, emi - monthlyInterest) : '' },
        { name: 'interest', label: 'Interest part (₹)', type: 'number', min: 0, default: monthlyInterest || 0, help: 'Check your loan statement for the exact split.' },
      ], {}, { submitLabel: 'Record EMI', onSubmit: async (v) => {
        const g = uuid(), by = session.user.id;
        if (v.principal > 0) {
          await insert('gt_transactions', { account_id: v.from, direction: 'out', amount: v.principal, txn_date: v.txn_date, category: 'Loan EMI', description: `EMI principal · ${loan.name}`, transfer_group: g, created_by: by });
          await insert('gt_transactions', { account_id: loan.id, direction: 'out', amount: v.principal, txn_date: v.txn_date, category: 'Loan EMI', description: 'Principal repaid', transfer_group: g, created_by: by });
        }
        if (v.interest > 0) await insert('gt_transactions', { account_id: v.from, direction: 'out', amount: v.interest, txn_date: v.txn_date, category: 'Loan interest', description: `EMI interest · ${loan.name}`, transfer_group: g, created_by: by });
        toast('EMI recorded'); close(); load();
      } })));
  }

  async function load() {
    clear(body).append(loading());
    try { L = await ledger(); } catch (e) { clear(body).append(h('p', { class: 'form-error' }, friendlyError(e))); return; }
    draw();
  }

  function draw() {
    const accs = L.accounts.filter((a) => !a.archived);
    const sum = (kinds) => accs.filter((a) => kinds.includes(a.kind)).reduce((t, a) => t + L.balance(a), 0);
    const bank = sum(['Bank', 'UPI / Wallet']), cash = sum(['Cash']), loans = sum(['Loan']);
    clear(body);
    if (!accs.length) {
      body.append(empty('Add your first account', 'Add each bank account, your cash in hand and any loans. Then choose the account when you mark invoices paid, add expenses or pay salaries.',
        h('button', { class: 'btn primary', onclick: () => editAccount({ kind: 'Bank' }) }, icon('plus', 16), 'Add account')));
      return;
    }
    body.append(
      h('div', { class: 'stats-grid' },
        stat('Bank balance', money(bank), `${accs.filter((a) => ['Bank', 'UPI / Wallet'].includes(a.kind)).length} account(s)`),
        stat('Cash in hand', money(cash)),
        stat('Loans outstanding', money(loans), loans ? `EMIs ${money(accs.filter((a) => a.kind === 'Loan').reduce((t, a) => t + Number(a.emi_amount || 0), 0))}/month` : 'no loans', loans ? 'down' : null),
        stat('Net position', money(bank + cash - loans), 'bank + cash − loans')),
      h('div', { class: 'toolbar' }, h('div', { class: 'filters' },
        h('button', { class: 'btn', onclick: () => entry('in') }, '＋ Money in'),
        h('button', { class: 'btn', onclick: () => entry('out') }, '− Money out'),
        h('button', { class: 'btn', onclick: transfer }, '⇄ Transfer'))),
      h('div', { class: 'acct-grid' }, accs.map((a) => {
        const bal = L.balance(a);
        return h('div', { class: `acct ${sel === a.id ? 'on' : ''} kind-${a.kind.split(' ')[0].toLowerCase()}`, onclick: () => { sel = sel === a.id ? '' : a.id; draw(); } },
          h('div', { class: 'row-between' }, pill(a.kind), h('button', { class: 'icon-btn', 'aria-label': 'Edit account', onclick: (e) => { e.stopPropagation(); editAccount(a); } }, icon('edit', 15))),
          h('div', { class: 'acct-name' }, a.name), h('div', { class: 'muted small' }, [a.bank_name, a.account_last4 ? '•••• ' + a.account_last4 : null].filter(Boolean).join(' · ') || ' '),
          h('div', { class: `acct-bal ${bal < 0 && a.kind !== 'Loan' ? 'late' : ''}` }, money(bal), a.kind === 'Loan' ? h('span', { class: 'muted small' }, ' owed') : null),
          a.kind === 'Loan' ? h('div', { class: 'small' }, a.emi_amount ? `EMI ${money(a.emi_amount)}${a.emi_day ? ' on the ' + a.emi_day + th(a.emi_day) : ''}` : '',
            h('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); payEmi(a); } }, 'Pay EMI')) : null);
      })));
    // ledger
    const from = iso(month), to = iso(new Date(month.getFullYear(), month.getMonth() + 1, 0));
    const acctName = (id) => L.accounts.find((a) => a.id === id)?.name || '';
    const rows = L.rows.filter((r) => (!sel || r.account_id === sel) && r.date >= from && r.date <= to).reverse();
    const inSum = rows.filter((r) => r.dir === 'in').reduce((t, r) => t + r.amount, 0), outSum = rows.filter((r) => r.dir === 'out').reduce((t, r) => t + r.amount, 0);
    body.append(card(h('div', { class: 'row-between' },
      h('div', { class: 'month-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => { month = new Date(month.getFullYear(), month.getMonth() - 1, 1); draw(); } }, icon('left')),
        h('strong', { class: 'month-label' }, `${sel ? acctName(sel) + ' · ' : ''}${month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}`),
        h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => { month = new Date(month.getFullYear(), month.getMonth() + 1, 1); draw(); } }, icon('right'))),
      h('div', { class: 'filters' }, h('span', { class: 'small' }, `In ${money(inSum)} · Out ${money(outSum)}`),
        h('button', { class: 'btn ghost sm', onclick: () => csvDownload(`cash-bank-${from.slice(0, 7)}.csv`, rows.map((r) => ({ Date: r.date, Account: acctName(r.account_id), In: r.dir === 'in' ? r.amount : '', Out: r.dir === 'out' ? r.amount : '', Category: r.category, Details: r.text, Source: r.src }))) }, icon('download', 15), 'Export'))),
      table([
        { key: 'date', label: 'Date', render: (r) => date(r.date, { day: 'numeric', month: 'short' }) },
        sel ? null : { key: 'account_id', label: 'Account', text: (r) => acctName(r.account_id), render: (r) => acctName(r.account_id) },
        { key: 'text', label: 'Details', render: (r) => h('div', {}, h('span', {}, r.text), h('div', { class: 'muted small' }, r.category, r.src !== 'manual' ? ` · from ${r.src}` : '')) },
        { key: 'in', label: 'In', align: 'right', sortValue: (r) => (r.dir === 'in' ? r.amount : 0), render: (r) => r.dir === 'in' ? h('span', { class: 'pos' }, money(r.amount)) : '' },
        { key: 'out', label: 'Out', align: 'right', sortValue: (r) => (r.dir === 'out' ? r.amount : 0), render: (r) => r.dir === 'out' ? h('span', { class: 'late' }, money(r.amount)) : '' },
      ].filter(Boolean), rows, { emptyText: 'No money in or out this month.', onRow: async (r) => {
        if (r.src !== 'manual') { toast(`This comes from a ${r.src}. Change it there.`); return; }
        const sibling = r.group ? L.rows.filter((x) => x.group === r.group && x.src === 'manual') : [r];
        if (await confirmBox(`Delete this entry${sibling.length > 1 ? ` (and its ${sibling.length - 1} linked entr${sibling.length > 2 ? 'ies' : 'y'})` : ''}?`)) {
          try { for (const s of sibling) await remove('gt_transactions', s.id); load(); } catch (e) { toast(friendlyError(e), 'error'); }
        }
      } })));
  }
  const th = (n) => (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  void PAY_MODES;
  load();
}

// Account picker used by invoices, expenses and payroll
export async function accountOptions(kinds = ['Bank', 'Cash', 'UPI / Wallet']) {
  try { return (await list('gt_accounts', { eq: { archived: false }, order: 'created_at', asc: true })).filter((a) => kinds.includes(a.kind)).map((a) => [a.id, a.name]); }
  catch { return []; }
}
