import { h, clear, icon, pill, money, number, date, daysFromToday, today, stat, table, barChart, progress, toast, friendlyError, safeUrl, modal, form, confirmBox, loading, empty, timeAgo } from './ui.js';
import { sb, list, insert, update, remove, one, clients, forgetClients, team, teamOptions } from './db.js';
import { crudPage } from './crud.js';
import { invoicesPage, invoiceState } from './invoices.js';
export { invoicesPage, invoiceState };
import { pageHead, card, comments } from './shared.js';
import { BILLING_TYPES, isOneTime, SERVICES, PACKAGES, CLIENT_STATUS, PROJECT_STATUS, TASK_STATUS, PRIORITY, INVOICE_STATUS, LEAD_STAGES, LEAD_SOURCES, REQUEST_STATUS, AGENCY } from './config.js';
import { session, isAdmin, isEmployee } from './state.js';

function clientColumn(ctx) {
  return { key: 'client_id', label: 'Client', text: (r) => ctx.names[r.client_id] || '', sortValue: (r) => ctx.names[r.client_id] || '',
    render: (r) => r.client_id ? h('a', { href: `#/clients/${r.client_id}`, onclick: (e) => e.stopPropagation() }, ctx.names[r.client_id] || '—') : '—' };
}

function dueCell(d, done) {
  if (!d) return h('span', { class: 'muted' }, '—');
  const n = daysFromToday(d);
  const late = !done && n < 0;
  return h('span', { class: late ? 'late' : n !== null && n <= 3 && !done ? 'soon' : '' }, date(d), late ? ` · ${-n}d late` : '');
}
function waLink(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const full = digits.length === 10 ? '91' + digits : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

// ═════════════════ Dashboard ═════════════════
export async function dashboardPage(root) {
  root.append(pageHead(`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}${session.profile.full_name ? ', ' + session.profile.full_name.split(' ')[0] : ''}`,
    'Here is everything that needs your attention today.'));
  const body = h('div').appendChild(loading()).parentNode;
  root.append(body);
  const in7 = new Date(); in7.setDate(in7.getDate() + 7);
  const [cl, inv, tasks, posts, leads, reqs, comms] = await Promise.all([
    clients(true), list('gt_invoices'), list('gt_tasks'),
    list('gt_posts', { gte: ['publish_date', today()], order: 'publish_date', asc: true, limit: 300 }),
    list('gt_leads'), list('gt_requests', { eq: { status: 'Open' } }),
    list('gt_comments', { order: 'created_at', limit: 8 }),
  ]);
  const names = Object.fromEntries(cl.map((c) => [c.id, c.name]));
  const active = cl.filter((c) => c.status === 'Active');
  const retainers = active.filter((c) => !isOneTime(c));
  const projects = active.filter(isOneTime);
  const mrr = retainers.reduce((s, c) => s + Number(c.monthly_fee || 0), 0);
  const unpaid = inv.filter((i) => ['Pending', 'Partially paid'].includes(i.status));
  const overdue = unpaid.filter((i) => invoiceState(i) === 'Overdue');
  const renewals = retainers.filter((c) => { const n = daysFromToday(c.renewal_date); return n !== null && n >= 0 && n <= 30; });
  const openTasks = tasks.filter((t) => t.status !== 'Done');
  const lateTasks = openTasks.filter((t) => t.due_date && daysFromToday(t.due_date) < 0);
  const awaiting = posts.filter((p) => p.status === 'Awaiting approval');
  const changes = (await list('gt_posts', { eq: { status: 'Changes requested' } }));
  const openLeads = leads.filter((l) => !['Won', 'Lost'].includes(l.stage));
  const followUps = openLeads.filter((l) => l.next_follow_up && daysFromToday(l.next_follow_up) <= 0);
  const [att, pendingLeaves, notices, people] = await Promise.all([
    list('gt_attendance', { eq: { work_date: today() } }), list('gt_leaves', { eq: { status: 'Pending' } }),
    list('gt_announcements', { limit: 3 }), team(true)]);
  const staffCount = people.filter((p) => p.role === 'employee').length;
  const thisMonth = new Date().toISOString().slice(0, 7);
  const collected = inv.filter((i) => i.status === 'Paid' && (i.paid_on || '').startsWith(thisMonth)).reduce((s, i) => s + Number(i.amount), 0);

  clear(body).append(
    h('div', { class: 'stats-grid' },
      stat('Active clients', number(active.length), `${cl.length} total`),
      stat('Monthly retainers', money(mrr), `${retainers.length} retainer client(s)${projects.length ? ` · ${projects.length} one-time` : ''}`),
      stat('Collected this month', money(collected)),
      stat('Unpaid invoices', money(unpaid.reduce((s, i) => s + Number(i.amount), 0)), `${unpaid.length} invoice(s)`),
      stat('Overdue', money(overdue.reduce((s, i) => s + Number(i.amount), 0)), `${overdue.length} to chase`, overdue.length ? 'down' : null),
      stat('Open tasks', number(openTasks.length), `${lateTasks.length} late`, lateTasks.length ? 'down' : null),
      stat('Waiting for client approval', number(awaiting.length), `${changes.length} need changes`, changes.length ? 'down' : null),
      stat('Lead pipeline', money(openLeads.reduce((s, l) => s + Number(l.est_value || 0), 0)), `${openLeads.length} open · ${followUps.length} to call`),
      stat('Team in today', `${att.length} / ${staffCount}`, pendingLeaves.length ? `${pendingLeaves.length} leave request(s) to approve` : 'No leave requests', pendingLeaves.length ? 'down' : null)),
    pendingLeaves.length ? h('a', { class: 'callout action', href: '#/leaves' }, h('strong', {}, `${pendingLeaves.length} leave request${pendingLeaves.length > 1 ? 's' : ''} waiting for your decision`), h('span', {}, 'Review →')) : null,
    h('div', { class: 'dash-grid' },
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Changes requested by clients'), h('a', { href: '#/calendar' }, 'Calendar →')),
        changes.length ? h('ul', { class: 'list' }, changes.slice(0, 6).map((p) => h('li', {},
          h('div', {}, h('strong', {}, p.title), h('div', { class: 'muted small' }, `${names[p.client_id] || ''} · ${date(p.publish_date)}`), p.client_feedback ? h('div', { class: 'quote' }, p.client_feedback) : null))))
          : h('p', { class: 'muted' }, 'No change requests. 🎉')),
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Overdue invoices'), h('a', { href: '#/invoices' }, 'All invoices →')),
        overdue.length ? h('ul', { class: 'list' }, overdue.slice(0, 6).map((i) => {
          const c = cl.find((x) => x.id === i.client_id);
          const wa = waLink(c?.phone, `Hello ${c?.contact_person || ''}, a gentle reminder from ${AGENCY.name}: invoice ${i.invoice_no} for ${money(i.amount)} was due on ${date(i.due_date)}. Thank you!`);
          return h('li', {}, h('div', {}, h('strong', {}, `${i.invoice_no} · ${money(i.amount)}`), h('div', { class: 'muted small' }, `${names[i.client_id] || ''} · due ${date(i.due_date)}`)),
            wa ? h('a', { class: 'btn sm wa', href: wa, target: '_blank', rel: 'noopener' }, icon('whatsapp', 15), 'Remind') : null);
        })) : h('p', { class: 'muted' }, 'Nothing overdue.')),
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Posts this week'), h('a', { href: '#/calendar' }, 'Calendar →')),
        (() => { const wk = posts.filter((p) => p.publish_date <= in7.toISOString().slice(0, 10));
          return wk.length ? h('ul', { class: 'list' }, wk.slice(0, 8).map((p) => h('li', {},
            h('div', {}, h('strong', {}, p.title), h('div', { class: 'muted small' }, `${names[p.client_id] || ''} · ${date(p.publish_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${p.format}`)), pill(p.status))))
            : h('p', { class: 'muted' }, 'No posts planned for the next 7 days.'); })()),
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Tasks due soon'), h('a', { href: '#/tasks' }, 'All tasks →')),
        (() => { const soon = openTasks.filter((t) => t.due_date && daysFromToday(t.due_date) <= 7).sort((a, b) => a.due_date.localeCompare(b.due_date));
          return soon.length ? h('ul', { class: 'list' }, soon.slice(0, 8).map((t) => h('li', {},
            h('div', {}, h('strong', {}, t.title), h('div', { class: 'muted small' }, names[t.client_id] || 'Internal', ' · ', dueCell(t.due_date))), pill(t.priority))))
            : h('p', { class: 'muted' }, 'Nothing due this week.'); })()),
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Client requests'), h('a', { href: '#/requests' }, 'All requests →')),
        reqs.length ? h('ul', { class: 'list' }, reqs.slice(0, 6).map((r) => h('li', {}, h('div', {}, h('strong', {}, r.title), h('div', { class: 'muted small' }, `${names[r.client_id] || ''} · ${timeAgo(r.created_at)}`)), pill(r.status))))
          : h('p', { class: 'muted' }, 'No open requests.')),
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Renewals & follow-ups'), h('a', { href: '#/leads' }, 'Leads →')),
        renewals.length || followUps.length ? h('ul', { class: 'list' },
          renewals.map((c) => h('li', {}, h('div', {}, h('strong', {}, c.name), h('div', { class: 'muted small' }, `Renewal ${date(c.renewal_date)} · ${feeText(c)}`)), pill('Renewal'))),
          followUps.map((l) => h('li', {}, h('div', {}, h('strong', {}, l.business), h('div', { class: 'muted small' }, `Follow up ${date(l.next_follow_up)} · ${l.stage}`)),
            waLink(l.phone, `Hello ${l.contact || ''}, this is ${AGENCY.name}.`) ? h('a', { class: 'btn sm wa', href: waLink(l.phone, `Hello ${l.contact || ''}, this is ${AGENCY.name}.`), target: '_blank', rel: 'noopener' }, icon('whatsapp', 15), 'Message') : pill('Lead'))))
          : h('p', { class: 'muted' }, 'No renewals in 30 days and no follow-ups due.')),
      card('Recent comments',
        comms.length ? h('ul', { class: 'list' }, comms.map((c) => h('li', {}, h('div', {}, h('strong', {}, c.author_name || ''), h('span', { class: 'muted small' }, ` on a ${c.entity_type} · ${names[c.client_id] || ''} · ${timeAgo(c.created_at)}`), h('div', { class: 'quote' }, c.body)))))
          : h('p', { class: 'muted' }, 'No comments yet.')),
      card(h('div', { class: 'row-between' }, h('h3', {}, 'Noticeboard'), h('a', { href: '#/team' }, 'Manage →')),
        notices.length ? h('ul', { class: 'list' }, notices.map((n) => h('li', { class: 'stack' }, h('strong', {}, (n.pinned ? '📌 ' : '') + n.title), n.body ? h('div', { class: 'small pre' }, n.body) : null)))
          : h('p', { class: 'muted' }, 'Post updates for your team from the Team page.')),
      card('Monthly retainers by package',
        retainers.length ? barChart(PACKAGES.filter((p) => p !== 'One-time project').map((p) => ({ label: p.split(' ')[0], value: retainers.filter((c) => c.package === p).reduce((s, c) => s + Number(c.monthly_fee || 0), 0) })), { valueFormat: (v) => v ? '₹' + Math.round(v / 1000) + 'k' : '' })
          : h('p', { class: 'muted' }, 'Add active retainer clients to see this.'))),
    !cl.length ? h('div', { class: 'callout big' }, h('h3', {}, 'Welcome! Start in 3 steps'),
      h('ol', {}, h('li', {}, h('a', { href: '#/clients' }, 'Add your first client')),
        h('li', {}, 'Open the client and add their email under “Portal access”'),
        h('li', {}, 'Send them the link ', h('code', {}, location.origin), ' and ask them to sign up with that email'))) : null);
}

// ═════════════════ Clients ═════════════════
export function normaliseClient(v) {
  if (v.package === 'One-time project') v.billing_type = 'One-time project';
  if (v.billing_type === 'One-time project') { v.monthly_fee = 0; v.renewal_date = null; if (v.package !== 'One-time project' && !v.package) v.package = 'One-time project'; }
  else { v.project_value = v.project_value || 0; }
  v.monthly_fee = v.monthly_fee || 0; v.project_value = v.project_value || 0;
  return v;
}
const feeText = (c) => isOneTime(c) ? `${money(c.project_value)} one-time` : `${money(c.monthly_fee)}/month`;

export const clientFields = async () => [
  { name: 'name', label: 'Business name', required: true },
  { name: 'status', label: 'Status', type: 'select', options: CLIENT_STATUS, required: true, default: 'Active' },
  { name: 'contact_person', label: 'Contact person' },
  { name: 'phone', label: 'Phone / WhatsApp', type: 'tel', placeholder: '+91 …' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'city', label: 'City', default: 'Ahmedabad' },
  { name: 'industry', label: 'Industry' },
  { name: 'billing_type', label: 'Billing', type: 'select', options: BILLING_TYPES, required: true, default: 'Monthly retainer',
    help: 'One-time projects have no monthly fee or renewal, and don’t count in monthly retainers.' },
  { name: 'package', label: 'Package', type: 'select', options: PACKAGES },
  { name: 'monthly_fee', label: 'Monthly fee (₹), retainers only', type: 'number', min: 0 },
  { name: 'project_value', label: 'Project value (₹), one-time only', type: 'number', min: 0 },
  { name: 'start_date', label: 'Start date', type: 'date' },
  { name: 'renewal_date', label: 'Renewal date (retainers only)', type: 'date' },
  { name: 'gstin', label: 'Client GSTIN (for invoices)' },
  { name: 'address', label: 'Billing address', type: 'textarea', rows: 2 },
  { name: 'assets_url', label: 'Brand assets folder (Drive link)', type: 'url' },
  { name: 'services', label: 'Services', type: 'multiselect', options: SERVICES },
  { name: 'notes', label: 'Notes', type: 'textarea' },
];

export async function clientsPage(root) {
  if (!isAdmin()) {
    const cl = await clients(true);
    root.append(pageHead('My clients', 'The businesses you are assigned to. Ask an admin if one is missing.'),
      table([
        { key: 'name', label: 'Business', render: (c) => h('div', { class: 'who' }, h('span', { class: 'avatar' }, c.name.slice(0, 2).toUpperCase()), h('div', {}, h('strong', {}, c.name), h('div', { class: 'muted small' }, [c.contact_person, c.city].filter(Boolean).join(' · ')))) },
        { key: 'status', label: 'Status', render: (c) => pill(c.status) },
        { key: 'package', label: 'Package' },
        { key: 'services', label: 'Services', text: (c) => (c.services || []).join(', '), render: (c) => h('span', { class: 'small' }, (c.services || []).join(', ') || '—') },
      ], cl, { onRow: (c) => { location.hash = `#/clients/${c.id}`; }, emptyText: 'You are not assigned to any clients yet.' }));
    return;
  }
  return crudPage(root, {
    title: 'Clients', sub: 'Every business you work with. Click a client to see everything about them.', table: 'gt_clients',
    newLabel: 'Add client', order: 'name', asc: true, filters: [{ key: 'status', label: 'Any status', options: CLIENT_STATUS }, { key: 'package', label: 'Any package', options: PACKAGES }],
    fields: clientFields,
    columns: () => [
      { key: 'name', label: 'Business', render: (c) => h('div', { class: 'who' }, h('span', { class: 'avatar' }, c.name.slice(0, 2).toUpperCase()), h('div', {}, h('strong', {}, c.name), h('div', { class: 'muted small' }, [c.contact_person, c.city].filter(Boolean).join(' · ')))) },
      { key: 'status', label: 'Status', render: (c) => pill(c.status) },
      { key: 'package', label: 'Package' },
      { key: 'billing_type', label: 'Billing', render: (c) => pill(isOneTime(c) ? 'One-time' : 'Retainer') },
      { key: 'monthly_fee', label: 'Fee', align: 'right', text: feeText, sortValue: (c) => Number(isOneTime(c) ? c.project_value : c.monthly_fee), render: feeText },
      { key: 'renewal_date', label: 'Renewal', render: (c) => isOneTime(c) ? h('span', { class: 'muted small' }, 'No renewal') : dueCell(c.renewal_date, c.status !== 'Active') },
      { key: 'services', label: 'Services', text: (c) => (c.services || []).join(', '), render: (c) => (c.services || []).length ? h('span', { class: 'small' }, c.services.join(', ')) : '—' },
    ],
    onRow: (c) => { location.hash = `#/clients/${c.id}`; },
    editTitle: (c) => c.name,
    deleteText: 'Delete this client AND all their posts, projects, reports and invoices?',
    extraActions: (c) => [h('a', { class: 'btn', href: `#/clients/${c.id}` }, 'Open client page →')],
  });
}

export async function clientDetailPage(root, id) {
  const admin = isAdmin();
  const c = admin ? await one('gt_clients', id) : (await clients(true)).find((x) => x.id === id);
  if (!c) { root.append(empty('Client not found', 'It may have been deleted.', h('a', { class: 'btn', href: '#/clients' }, 'Back to clients'))); return; }
  const assets = safeUrl(c.assets_url);
  const wa = waLink(c.phone, `Hello ${c.contact_person || ''}, `);
  root.append(h('div', { class: 'crumbs' }, h('a', { href: '#/clients' }, 'Clients'), ' / ', c.name));
  root.append(pageHead(c.name, [c.industry, c.city, c.package].filter(Boolean).join(' · '),
    wa ? h('a', { class: 'btn wa', href: wa, target: '_blank', rel: 'noopener' }, icon('whatsapp', 16), 'WhatsApp') : null,
    assets ? h('a', { class: 'btn ghost', href: assets, target: '_blank', rel: 'noopener' }, icon('folder', 16), 'Brand assets') : null,
    h('a', { class: 'btn ghost', href: `#/calendar?client=${id}` }, icon('calendar', 16), 'Calendar'),
    h('a', { class: 'btn ghost', href: `#/reports?client=${id}` }, icon('chart', 16), 'Reports'),
    admin ? h('button', { class: 'btn', onclick: async () => {
      let close;
      close = modal('Edit client', form(await clientFields(), c, { onSubmit: async (v) => { await update('gt_clients', id, normaliseClient(v)); forgetClients(); toast('Saved'); close(); location.reload(); } }), { wide: true });
    } }, icon('edit', 16), 'Edit') : null));

  root.append(h('div', { class: 'stats-grid' },
    stat('Status', pill(c.status)),
    admin ? stat(isOneTime(c) ? 'Project value' : 'Monthly fee', money(isOneTime(c) ? c.project_value : c.monthly_fee), isOneTime(c) ? 'One-time project' : 'Monthly retainer') : stat('Billing', isOneTime(c) ? 'One-time project' : 'Monthly retainer'),
    stat('Client since', date(c.start_date)), isOneTime(c) ? stat('Package', c.package || '—') : stat('Renewal', date(c.renewal_date)),
    stat('Contact', c.contact_person || '—', [c.phone, c.email].filter(Boolean).join(' · '))));
  if (c.notes) root.append(h('div', { class: 'callout' }, h('strong', {}, 'Notes: '), c.notes));

  if (admin) root.append(h('div', { class: 'two-col' }, await accountTeamCard(c), await portalAccessCard(c)));
  const sections = [
    ['Projects & services', (el) => projectsPage(el, { fixedClient: id, embedded: true })],
    ['Tasks', (el) => tasksPage(el, { fixedClient: id, embedded: true })],
    admin ? ['Invoices', (el) => invoicesPage(el, { fixedClient: id, embedded: true })] : null,
    ['Requests', (el) => requestsPage(el, { fixedClient: id, embedded: true })],
  ].filter(Boolean);
  for (const [, fn] of sections) { const el = h('section', { class: 'card' }); root.append(el); fn(el); }
}

// Which employees work on this client (they then see its calendar, projects, tasks, reports and requests)
async function accountTeamCard(c) {
  const el = h('section', { class: 'card' });
  async function draw() {
    clear(el);
    const [rows, people] = await Promise.all([list('gt_client_team', { eq: { client_id: c.id }, order: 'created_at', asc: true }), team(true)]);
    const onIt = new Set(rows.map((r) => r.user_id));
    const emps = people.filter((p) => p.role === 'employee');
    const sel = h('select', {}, h('option', { value: '' }, 'Choose employee…'), emps.filter((p) => !onIt.has(p.id)).map((p) => h('option', { value: p.id }, `${p.full_name || p.email}${p.designation ? ' · ' + p.designation : ''}`)));
    el.append(h('div', { class: 'embed-head' }, h('h3', {}, 'Team on this account')),
      h('p', { class: 'muted small' }, 'Employees you add here can see and work on this client. They never see fees, invoices or leads. Admins always see everything.'),
      rows.length ? h('ul', { class: 'list' }, rows.map((r) => {
        const p = people.find((x) => x.id === r.user_id);
        return h('li', {}, h('div', { class: 'who' }, h('span', { class: 'avatar' }, (p?.full_name || p?.email || '?').slice(0, 2).toUpperCase()),
          h('div', {}, h('strong', {}, p?.full_name || p?.email || 'Removed user'), h('div', { class: 'muted small' }, p?.designation || ''))),
          h('button', { class: 'btn sm danger ghost', onclick: async () => {
            try { await sb_removeTeam(c.id, r.user_id); toast('Removed from account'); draw(); } catch (e) { toast(friendlyError(e), 'error'); }
          } }, 'Remove'));
      })) : h('p', { class: 'muted' }, 'No employees assigned yet.'),
      emps.length ? h('div', { class: 'inline-form' }, sel, h('button', { class: 'btn primary sm', onclick: async () => {
        if (!sel.value) { toast('Choose an employee', 'error'); return; }
        try { await insert('gt_client_team', { client_id: c.id, user_id: sel.value }); toast('Added to account'); draw(); } catch (e) { toast(friendlyError(e), 'error'); }
      } }, icon('plus', 15), 'Assign')) : h('p', { class: 'muted small' }, 'Add employees first under Team.'));
  }
  await draw();
  return el;
}
async function sb_removeTeam(clientId, userId) {
  const { error } = await sb.from('gt_client_team').delete().eq('client_id', clientId).eq('user_id', userId);
  if (error) throw error;
}

async function portalAccessCard(c) {
  const el = h('section', { class: 'card' });
  async function draw() {
    clear(el);
    const [inv, profs] = await Promise.all([list('gt_invites', { eq: { client_id: c.id } }), list('gt_profiles', { eq: { client_id: c.id } })]);
    const joined = new Set(profs.map((p) => p.email));
    const input = h('input', { type: 'email', placeholder: 'client@business.com' });
    el.append(h('div', { class: 'embed-head' }, h('h3', {}, 'Portal access'), null),
      h('p', { class: 'muted small' }, `Add the email address(es) this client will log in with. They sign up at ${location.origin} using that same email and will only see ${c.name}.`),
      inv.length ? h('ul', { class: 'list' }, inv.map((i) => h('li', {},
        h('div', {}, h('strong', {}, i.email), h('div', { class: 'muted small' }, joined.has(i.email) ? 'Has signed up ✓' : 'Invited, not signed up yet')),
        h('button', { class: 'btn sm danger ghost', onclick: async () => {
          if (!(await confirmBox(`Remove portal access for ${i.email}?`, 'Remove'))) return;
          try { await remove('gt_invites', i.email, 'email'); toast('Access removed'); draw(); } catch (e) { toast(friendlyError(e), 'error'); }
        } }, 'Remove')))) : h('p', { class: 'muted' }, 'No one has access yet.'),
      h('div', { class: 'inline-form' }, input, h('button', { class: 'btn primary sm', onclick: async () => {
        const email = input.value.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Enter a valid email', 'error'); return; }
        try {
          await insert('gt_invites', { email, role: 'client', client_id: c.id });
          toast('Access given. Send them the portal link.'); draw();
        } catch (e) { toast(friendlyError(e), 'error'); }
      } }, icon('plus', 15), 'Give access')),
      h('p', { class: 'muted small' }, 'Message to send: ',
        h('code', {}, `Hi! Your Grow Together client portal is ready. Open ${location.origin} , tap “Create account” and use ${c.email || 'your email'} to see your content calendar, reports and invoices.`)));
  }
  await draw();
  return el;
}

// ═════════════════ Projects ═════════════════
export function projectsPage(root, extra = {}) {
  return crudPage(root, {
    title: 'Projects & services', sub: 'Each service you deliver, with progress your client can see.', table: 'gt_projects', newLabel: 'Add project',
    clientScoped: true, order: 'due_date', asc: true, ...extra,
    filters: [{ key: 'status', label: 'Any status', options: PROJECT_STATUS }, { key: 'service', label: 'Any service', options: SERVICES }],
    fields: async (ctx) => [
      { name: 'client_id', label: 'Client', type: 'select', options: ctx.opts, required: true },
      { name: 'service', label: 'Service', type: 'select', options: SERVICES, required: true },
      { name: 'title', label: 'Project name', required: true, full: true, placeholder: 'e.g. December social media' },
      { name: 'status', label: 'Status', type: 'select', options: PROJECT_STATUS, required: true, default: 'Not started' },
      { name: 'progress', label: 'Progress %', type: 'number', min: 0, max: 100, default: 0 },
      { name: 'start_date', label: 'Start date', type: 'date' },
      { name: 'due_date', label: 'Due date', type: 'date' },
      { name: 'scope', label: 'Scope / deliverables (client can see this)', type: 'textarea', rows: 4 },
    ],
    beforeSave: (v) => { if (v.status === 'Completed') v.progress = 100; v.progress = v.progress ?? 0; return v; },
    columns: (ctx) => [
      { key: 'title', label: 'Project', render: (p) => h('div', {}, h('strong', {}, p.title), h('div', { class: 'muted small' }, p.service)) },
      extra.fixedClient ? null : clientColumn(ctx),
      { key: 'status', label: 'Status', render: (p) => pill(p.status) },
      { key: 'progress', label: 'Progress', render: (p) => h('div', { class: 'prog-cell' }, progress(p.progress), h('span', { class: 'small' }, `${p.progress}%`)) },
      { key: 'due_date', label: 'Due', render: (p) => dueCell(p.due_date, p.status === 'Completed') },
    ].filter(Boolean),
    editTitle: (p) => p.title,
    below: (p) => comments('project', p.id, p.client_id),
  });
}

// ═════════════════ Tasks ═════════════════
export async function tasksPage(root, extra = {}) {
  let view = localStorage.getItem('gt-task-view') || 'board';
  const people = Object.fromEntries((await team()).map((p) => [p.id, p.full_name || p.email]));
  const peopleOpts = await teamOptions();
  const who = (t) => people[t.assignee_id] || t.assignee || '—';
  return crudPage(root, {
    mineToggle: { key: 'assignee_id', value: session.user.id, label: 'Only my tasks' },
    title: 'Tasks', sub: 'Your team’s to-do list across all clients.', table: 'gt_tasks', newLabel: 'Add task',
    clientScoped: true, order: 'due_date', asc: true, ...extra,
    filters: [{ key: 'priority', label: 'Any priority', options: PRIORITY }],
    fields: async (ctx, row) => {
      const projects = await list('gt_projects', { eq: { client_id: row?.client_id || extra.fixedClient }, order: 'title', asc: true });
      return [
        { name: 'title', label: 'Task', required: true, full: true },
        { name: 'client_id', label: 'Client', type: 'select', options: ctx.opts, emptyLabel: 'Internal (no client)' },
        { name: 'project_id', label: 'Project', type: 'select', options: projects.map((p) => [p.id, p.title]), emptyLabel: 'None' },
        { name: 'status', label: 'Status', type: 'select', options: TASK_STATUS, required: true, default: 'To do' },
        { name: 'priority', label: 'Priority', type: 'select', options: PRIORITY, required: true, default: 'Medium' },
        { name: 'due_date', label: 'Due date', type: 'date' },
        { name: 'assignee_id', label: 'Assigned to', type: 'select', options: peopleOpts, default: session.user.id, emptyLabel: 'Nobody yet' },
        { name: 'visible_to_client', label: 'Client can see this task', type: 'checkbox', default: true },
      ];
    },
    columns: (ctx) => [
      { key: 'title', label: 'Task', render: (t) => h('strong', {}, t.title) },
      extra.fixedClient ? null : { ...clientColumn(ctx), render: (t) => t.client_id ? clientColumn(ctx).render(t) : h('span', { class: 'muted' }, 'Internal') },
      { key: 'status', label: 'Status', render: (t) => pill(t.status) },
      { key: 'priority', label: 'Priority', render: (t) => pill(t.priority) },
      { key: 'due_date', label: 'Due', render: (t) => dueCell(t.due_date, t.status === 'Done') },
      { key: 'assignee_id', label: 'Owner', text: who, render: (t) => who(t) },
    ].filter(Boolean),
    beforeSave: (v) => { v.assignee = v.assignee_id ? people[v.assignee_id] : null; return v; },
    editTitle: (t) => t.title,
    topView: extra.embedded ? null : (rows, ctx, edit) => h('div', { class: 'seg right' }, ['board', 'list'].map((v) => h('button', { class: view === v ? 'on' : '', onclick: () => { view = v; localStorage.setItem('gt-task-view', v); ctx.reload(); } }, v === 'board' ? 'Board' : 'List'))),
    customView: extra.embedded ? null : (rows, ctx, edit) => view !== 'board' ? null : board(rows, TASK_STATUS, 'status', (t) => h('div', {},
      h('strong', {}, t.title), h('div', { class: 'muted small' }, ctx.names[t.client_id] || 'Internal'),
      h('div', { class: 'card-meta' }, pill(t.priority), dueCell(t.due_date, t.status === 'Done')),
      t.assignee_id ? h('div', { class: 'muted small' }, '👤 ', who(t)) : null), edit, 'gt_tasks', ctx.reload),
  }).then((r) => r);
}

// Kanban board with drag & drop between columns
function board(rows, columns, key, renderCard, onOpen, tableName, reload, colTotal) {
  const el = h('div', { class: 'board' });
  for (const col of columns) {
    const items = rows.filter((r) => r[key] === col);
    const colEl = h('div', { class: 'board-col', 'data-col': col },
      h('div', { class: 'board-head' }, pill(col), h('span', { class: 'muted small' }, colTotal ? colTotal(items) : items.length)),
      items.map((r) => h('div', { class: 'board-card', draggable: 'true', onclick: () => onOpen(r),
        ondragstart: (e) => { e.dataTransfer.setData('text/plain', r.id); e.currentTarget.classList.add('dragging'); },
        ondragend: (e) => e.currentTarget.classList.remove('dragging') }, renderCard(r))));
    colEl.addEventListener('dragover', (e) => { e.preventDefault(); colEl.classList.add('over'); });
    colEl.addEventListener('dragleave', () => colEl.classList.remove('over'));
    colEl.addEventListener('drop', async (e) => {
      e.preventDefault(); colEl.classList.remove('over');
      const id = e.dataTransfer.getData('text/plain');
      const r = rows.find((x) => x.id === id);
      if (!r || r[key] === col) return;
      try { await update(tableName, id, { [key]: col }); toast(`Moved to ${col}`); reload(); } catch (ex) { toast(friendlyError(ex), 'error'); }
    });
    el.append(colEl);
  }
  return el;
}

// ═════════════════ Leads ═════════════════
export function leadsPage(root) {
  let view = localStorage.getItem('gt-lead-view') || 'board';
  return crudPage(root, {
    title: 'Leads pipeline', sub: 'Possible clients from Instagram, WhatsApp and referrals. Only your team sees this. Drag cards between stages.', table: 'gt_leads', newLabel: 'Add lead',
    filters: [{ key: 'source', label: 'Any source', options: LEAD_SOURCES }],
    fields: async () => [
      { name: 'business', label: 'Business name', required: true },
      { name: 'stage', label: 'Stage', type: 'select', options: LEAD_STAGES, required: true, default: 'New' },
      { name: 'contact', label: 'Contact person' },
      { name: 'phone', label: 'Phone / WhatsApp', type: 'tel' },
      { name: 'source', label: 'Source', type: 'select', options: LEAD_SOURCES, default: 'Instagram' },
      { name: 'interested_in', label: 'Interested in', type: 'select', options: [...SERVICES, 'Full bundle'] },
      { name: 'est_value', label: 'Est. monthly value (₹)', type: 'number', min: 0 },
      { name: 'next_follow_up', label: 'Next follow-up', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ],
    columns: () => [
      { key: 'business', label: 'Business', render: (l) => h('div', {}, h('strong', {}, l.business), h('div', { class: 'muted small' }, l.contact || '')) },
      { key: 'stage', label: 'Stage', render: (l) => pill(l.stage) },
      { key: 'interested_in', label: 'Interested in' },
      { key: 'est_value', label: 'Value', align: 'right', render: (l) => money(l.est_value) },
      { key: 'next_follow_up', label: 'Follow-up', render: (l) => dueCell(l.next_follow_up, ['Won', 'Lost'].includes(l.stage)) },
      { key: 'source', label: 'Source' },
    ],
    editTitle: (l) => l.business,
    topView: (rows, ctx) => h('div', { class: 'seg right' }, ['board', 'list'].map((v) => h('button', { class: view === v ? 'on' : '', onclick: () => { view = v; localStorage.setItem('gt-lead-view', v); ctx.reload(); } }, v === 'board' ? 'Board' : 'List'))),
    customView: (rows, ctx, edit) => view !== 'board' ? null : board(rows, LEAD_STAGES, 'stage', (l) => h('div', {},
      h('strong', {}, l.business), h('div', { class: 'muted small' }, [l.interested_in, l.source].filter(Boolean).join(' · ')),
      h('div', { class: 'card-meta' }, h('b', {}, money(l.est_value)), l.next_follow_up ? dueCell(l.next_follow_up, ['Won', 'Lost'].includes(l.stage)) : null)),
      edit, 'gt_leads', ctx.reload, (items) => money(items.reduce((s, l) => s + Number(l.est_value || 0), 0))),
    extraActions: (l, done) => {
      const out = [];
      const wa = waLink(l.phone, `Hello ${l.contact || ''}, this is ${AGENCY.name}. `);
      if (wa) out.push(h('a', { class: 'btn wa', href: wa, target: '_blank', rel: 'noopener' }, icon('whatsapp', 16), 'WhatsApp'));
      out.push(h('button', { class: 'btn primary', onclick: async () => {
        if (!(await confirmBox(`Create a client from “${l.business}” and mark this lead as Won?`, 'Convert'))) return;
        try {
          const c = await insert('gt_clients', { name: l.business, contact_person: l.contact, phone: l.phone, status: 'Onboarding',
            billing_type: 'Monthly retainer', monthly_fee: l.est_value || 0, start_date: today(), services: l.interested_in && SERVICES.includes(l.interested_in) ? [l.interested_in] : [], notes: l.notes });
          await update('gt_leads', l.id, { stage: 'Won' });
          forgetClients(); toast('Client created'); done(); location.hash = `#/clients/${c.id}`;
        } catch (e) { toast(friendlyError(e), 'error'); }
      } }, '★ Convert to client'));
      return out;
    },
  });
}

// ═════════════════ Requests ═════════════════
export function requestsPage(root, extra = {}) {
  return crudPage(root, {
    title: 'Client requests', sub: 'Things clients asked for from their portal.', table: 'gt_requests', newLabel: 'Add request',
    clientScoped: true, noAdd: !isAdmin(), ...extra, filters: [{ key: 'status', label: 'Any status', options: REQUEST_STATUS }],
    fields: async (ctx) => [
      { name: 'client_id', label: 'Client', type: 'select', options: ctx.opts, required: true },
      { name: 'title', label: 'Request', required: true, full: true },
      { name: 'status', label: 'Status', type: 'select', options: REQUEST_STATUS, required: true, default: 'Open' },
      { name: 'details', label: 'Details', type: 'textarea', rows: 4 },
    ],
    columns: (ctx) => [
      { key: 'title', label: 'Request', render: (r) => h('div', {}, h('strong', {}, r.title), r.details ? h('div', { class: 'muted small clamp' }, r.details) : null) },
      extra.fixedClient ? null : clientColumn(ctx),
      { key: 'status', label: 'Status', render: (r) => pill(r.status) },
      { key: 'created_at', label: 'Received', render: (r) => timeAgo(r.created_at) },
    ].filter(Boolean),
    editTitle: (r) => r.title,
    below: (r) => comments('request', r.id, r.client_id),
  });
}

