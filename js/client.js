import { h, clear, icon, pill, money, number, date, daysFromToday, today, stat, table, progress, toast, friendlyError, safeUrl, modal, form, empty, loading, timeAgo, monthLabel } from './ui.js';
import { list, insert } from './db.js';
import { pageHead, card, comments } from './shared.js';
import { session } from './state.js';
import { AGENCY, isOneTime } from './config.js';
import { invoiceState, invoicePreview } from './invoices.js';

const cid = () => session.profile.client_id;

export async function clientHome(root) {
  const c = session.client;
  root.append(pageHead(`Welcome${session.profile.full_name ? ', ' + session.profile.full_name.split(' ')[0] : ''} 👋`,
    `Your ${AGENCY.name} portal for ${c?.name || 'your business'}.`,
    h('a', { class: 'btn wa', href: `https://wa.me/${AGENCY.whatsapp}?text=${encodeURIComponent(`Hello Grow Together, this is ${c?.name || ''}. `)}`, target: '_blank', rel: 'noopener' }, icon('whatsapp', 16), 'WhatsApp us')));
  const body = h('div', {}, loading()); root.append(body);
  const end = new Date(); end.setDate(end.getDate() + 30);
  const [posts, projects, invoices, reports, tasks] = await Promise.all([
    list('gt_posts', { gte: ['publish_date', today()], order: 'publish_date', asc: true, limit: 200 }),
    list('gt_projects', { order: 'due_date', asc: true }),
    list('gt_invoices', { order: 'issue_date' }),
    list('gt_reports', { order: 'period_month', limit: 1 }),
    list('gt_tasks', { order: 'due_date', asc: true }),
  ]);
  const awaiting = posts.filter((p) => ['Awaiting approval'].includes(p.status));
  const unpaid = invoices.filter((i) => ['Pending', 'Partially paid'].includes(i.status));
  const upcoming = posts.filter((p) => p.publish_date <= end.toISOString().slice(0, 10));
  const r = reports[0];
  const assets = safeUrl(c?.assets_url);

  clear(body).append(
    awaiting.length ? h('a', { class: 'callout big action', href: '#/calendar' },
      h('strong', {}, `${awaiting.length} post${awaiting.length > 1 ? 's are' : ' is'} waiting for your approval`), h('span', {}, 'Review now →')) : null,
    h('div', { class: 'stats-grid' },
      stat('Posts in the next 30 days', number(upcoming.length)),
      stat('Waiting for your approval', number(awaiting.length), null, awaiting.length ? 'down' : null),
      stat('Active projects', number(projects.filter((p) => p.status !== 'Completed').length)),
      stat('Amount due', money(unpaid.reduce((s, i) => s + Number(i.amount), 0)), unpaid.length ? `${unpaid.length} invoice(s)` : 'All paid ✓')),
    h('div', { class: 'dash-grid' },
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Coming up'), h('a', { href: '#/calendar' }, 'Full calendar →')),
        upcoming.length ? h('ul', { class: 'list' }, upcoming.slice(0, 7).map((p) => h('li', {},
          h('div', {}, h('strong', {}, p.title), h('div', { class: 'muted small' }, `${date(p.publish_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${p.platform} ${p.format}`)), pill(p.status))))
          : h('p', { class: 'muted' }, 'Your next posts will show here once planned.')),
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Project progress'), h('a', { href: '#/work' }, 'Details →')),
        projects.length ? h('ul', { class: 'list' }, projects.slice(0, 6).map((p) => h('li', { class: 'stack' },
          h('div', { class: 'row-between' }, h('strong', {}, p.title), pill(p.status)),
          h('div', { class: 'prog-cell' }, progress(p.progress), h('span', { class: 'small' }, `${p.progress}%`)),
          h('div', { class: 'muted small' }, p.service, p.due_date ? ` · due ${date(p.due_date)}` : ''))))
          : h('p', { class: 'muted' }, 'No projects yet.')),
      card(h('div', { class: 'row-between' }, h('h3', {}, r ? `Latest report · ${monthLabel(r.period_month)}` : 'Latest report'), h('a', { href: '#/reports' }, 'All reports →')),
        r ? h('div', {}, h('div', { class: 'stats-grid small' }, stat('Reach', number(r.reach)), stat('New followers', '+' + number(r.followers_gained)), stat('Leads', number(r.leads))),
          r.highlights ? h('p', { class: 'pre small' }, r.highlights) : null) : h('p', { class: 'muted' }, 'Your first monthly report will appear here.')),
      card('What we are working on',
        tasks.filter((t) => t.status !== 'Done').length ? h('ul', { class: 'list' }, tasks.filter((t) => t.status !== 'Done').slice(0, 6).map((t) => h('li', {},
          h('div', {}, h('strong', {}, t.title), t.due_date ? h('div', { class: 'muted small' }, `Target ${date(t.due_date)}`) : null), pill(t.status))))
          : h('p', { class: 'muted' }, 'Nothing open right now.')),
      card('Your account',
        h('ul', { class: 'list plain' },
          h('li', {}, h('span', { class: 'muted' }, 'Package'), h('strong', {}, c?.package || '—')),
          h('li', {}, h('span', { class: 'muted' }, 'Services'), h('strong', {}, (c?.services || []).join(', ') || '—')),
          isOneTime(c) ? h('li', {}, h('span', { class: 'muted' }, 'Billing'), h('strong', {}, 'One-time project'))
            : h('li', {}, h('span', { class: 'muted' }, 'Renewal'), h('strong', {}, date(c?.renewal_date)))),
        assets ? h('a', { class: 'btn ghost', href: assets, target: '_blank', rel: 'noopener' }, icon('folder', 16), 'Your brand assets folder') : null,
        h('p', { class: 'muted small' }, 'You own all your designs, content and ad accounts.')),
      card('Need something?',
        h('p', {}, 'Ask for a new post, a design change, a festive campaign or anything else.'),
        h('a', { class: 'btn primary', href: '#/requests' }, icon('plus', 16), 'Send a request'),
        h('p', { class: 'muted small' }, `Or call ${AGENCY.phone} · ${AGENCY.email}`))));
}

export async function clientWork(root) {
  root.append(pageHead('Projects & progress', 'Everything we are delivering for you, and where it stands.'));
  const body = h('div', {}, loading()); root.append(body);
  const [projects, tasks] = await Promise.all([list('gt_projects', { order: 'due_date', asc: true }), list('gt_tasks', { order: 'due_date', asc: true })]);
  clear(body);
  if (!projects.length && !tasks.length) { body.append(empty('Nothing here yet', 'Your projects will appear here once we start.')); return; }
  for (const p of projects) {
    const pt = tasks.filter((t) => t.project_id === p.id);
    body.append(card(h('div', { class: 'row-between' }, h('div', {}, h('h3', {}, p.title), h('div', { class: 'muted small' }, p.service)), pill(p.status)),
      h('div', { class: 'prog-cell big' }, progress(p.progress), h('strong', {}, `${p.progress}%`)),
      h('div', { class: 'muted small' }, p.start_date ? `Started ${date(p.start_date)}` : '', p.due_date ? ` · Due ${date(p.due_date)}` : ''),
      p.scope ? h('div', { class: 'scope' }, h('h4', {}, 'Scope'), h('p', { class: 'pre' }, p.scope)) : null,
      pt.length ? h('ul', { class: 'list' }, pt.map((t) => h('li', {}, h('span', {}, t.status === 'Done' ? '✓ ' : '○ ', t.title), pill(t.status)))) : null,
      h('details', { class: 'thread' }, h('summary', {}, icon('message', 15), 'Comments'), comments('project', p.id, p.client_id))));
  }
  const loose = tasks.filter((t) => !t.project_id);
  if (loose.length) body.append(card('Other work', table([
    { key: 'title', label: 'Task' }, { key: 'status', label: 'Status', render: (t) => pill(t.status) },
    { key: 'due_date', label: 'Target date', render: (t) => date(t.due_date) },
  ], loose, { searchable: false })));
}

export async function clientInvoices(root) {
  root.append(pageHead('Invoices', 'Your bills and payments.'));
  const body = h('div', {}, loading()); root.append(body);
  const rows = await list('gt_invoices', { order: 'issue_date' });
  clear(body).append(table([
    { key: 'invoice_no', label: 'Invoice', render: (i) => h('div', {}, h('strong', {}, i.invoice_no), h('div', { class: 'muted small' }, i.description || '')) },
    { key: 'issue_date', label: 'Date', render: (i) => date(i.issue_date) },
    { key: 'amount', label: 'Amount', align: 'right', render: (i) => money(i.amount) },
    { key: 'due_date', label: 'Due', render: (i) => date(i.due_date) },
    { key: 'status', label: 'Status', render: (i) => pill(invoiceState(i)) },
    { key: 'pay', label: '', sort: false, render: (i) => {
      const link = safeUrl(i.payment_link);
      return i.status !== 'Paid' && link ? h('a', { class: 'btn sm primary', href: link, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, 'Pay now') : i.status === 'Paid' ? h('span', { class: 'muted small' }, `Paid ${date(i.paid_on)}`) : '';
    } },
  ], rows, { emptyText: 'No invoices yet.', onRow: (i) => invoicePreview(i) }),
  h('p', { class: 'muted small' }, 'Tap an invoice to view it or download the PDF.'),
  h('p', { class: 'muted small' }, `Questions about a bill? WhatsApp ${AGENCY.phone}.`));
}

export async function clientRequests(root) {
  root.append(pageHead('Requests', 'Ask us for anything: a new post, a design change, a campaign idea.',
    h('button', { class: 'btn primary', onclick: () => newReq() }, icon('plus', 16), 'New request')));
  const body = h('div'); root.append(body);
  async function load() {
    clear(body).append(loading());
    const rows = await list('gt_requests');
    clear(body);
    if (!rows.length) { body.append(empty('No requests yet', 'Send your first request. Our team usually replies within one working day.', h('button', { class: 'btn primary', onclick: () => newReq() }, 'New request'))); return; }
    for (const r of rows) body.append(card(h('div', { class: 'row-between' }, h('div', {}, h('h3', {}, r.title), h('div', { class: 'muted small' }, `Sent ${timeAgo(r.created_at)}`)), pill(r.status)),
      r.details ? h('p', { class: 'pre' }, r.details) : null,
      h('details', { class: 'thread', open: r.status !== 'Done' }, h('summary', {}, icon('message', 15), 'Conversation'), comments('request', r.id, r.client_id))));
  }
  function newReq() {
    let close;
    close = modal('New request', form([
      { name: 'title', label: 'What do you need?', required: true, full: true, placeholder: 'e.g. Diwali offer post on 28 Oct' },
      { name: 'details', label: 'Details', type: 'textarea', rows: 5, placeholder: 'Dates, offer details, photos or links…' },
    ], {}, { submitLabel: 'Send request', onSubmit: async (v) => {
      await insert('gt_requests', { ...v, client_id: cid(), created_by: session.user.id, status: 'Open' });
      toast('Request sent! We will get back to you soon.'); close(); load();
    } }));
  }
  load().catch((e) => clear(body).append(h('p', { class: 'form-error' }, friendlyError(e))));
}
