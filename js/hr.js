import { h, clear, icon, pill, date, today, iso, daysFromToday, stat, table, toast, friendlyError, modal, form, confirmBox, loading, empty, csvDownload, timeAgo, initials, number } from './ui.js';
import { sb, list, insert, update, remove, rpc, clients, team, forgetClients } from './db.js';
import { pageHead, card } from './shared.js';
import { session, isAdmin, can, perms } from './state.js';
import { WORK_MODES, LEAVE_TYPES, LEAVE_STATUS, DESIGNATIONS, LEAVE_ALLOWANCE, WORK_START, AGENCY, PERMISSIONS, DEFAULT_PERMISSIONS, PERMISSION_PRESETS } from './config.js';

// ───────── helpers ─────────
const me = () => session.user.id;
const timeOf = (ts) => ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—';
const hoursBetween = (a, b) => (!a ? 0 : ((b ? new Date(b) : new Date()) - new Date(a)) / 3600000);
const hrs = (n) => `${Math.floor(n)}h ${String(Math.round((n % 1) * 60)).padStart(2, '0')}m`;
const isLate = (ts) => { if (!ts) return false; const d = new Date(ts); const [H, M] = WORK_START.split(':').map(Number); return d.getHours() * 60 + d.getMinutes() > H * 60 + M; };
const monthStart = (d = new Date()) => iso(new Date(d.getFullYear(), d.getMonth(), 1));
const monthEnd = (d = new Date()) => iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
function weekStart(d = new Date()) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return iso(x); }
function leaveDays(l) {
  if (l.leave_type === 'Half day') return 0.5;
  return Math.round((new Date(l.to_date + 'T00:00:00') - new Date(l.from_date + 'T00:00:00')) / 86400000) + 1;
}
const onLeaveOn = (leaves, userId, day) => leaves.find((l) => l.user_id === userId && l.status === 'Approved' && l.from_date <= day && l.to_date >= day);
const nameOf = (people, id) => { const p = people.find((x) => x.id === id); return p?.full_name || p?.email || '—'; };

// ───────── Check-in widget (used on My day and Attendance) ─────────
export function checkInCard(onChange) {
  const el = h('section', { class: 'card checkin' });
  let timer;
  async function draw() {
    clearInterval(timer);
    clear(el).append(loading());
    let rec;
    try { rec = (await list('gt_attendance', { eq: { user_id: me(), work_date: today() } }))[0]; }
    catch (e) { clear(el).append(h('p', { class: 'form-error' }, friendlyError(e))); return; }
    clear(el);
    const dayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
    if (!rec) {
      const mode = h('select', {}, WORK_MODES.map((m) => h('option', { value: m }, m)));
      el.append(h('div', { class: 'checkin-row' },
        h('div', {}, h('div', { class: 'muted small' }, dayLabel), h('h3', {}, 'You haven’t checked in yet'), h('div', { class: 'muted small' }, `Office hours start at ${WORK_START}`)),
        h('div', { class: 'inline-form' }, mode, h('button', { class: 'btn primary', onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { await insert('gt_attendance', { user_id: me(), work_date: today(), work_mode: mode.value }); toast('Checked in. Have a great day!'); draw(); onChange?.(); }
          catch (ex) { toast(friendlyError(ex), 'error'); draw(); }
        } }, '▶ Check in'))));
      return;
    }
    const clock = h('strong', { class: 'clock' }, hrs(hoursBetween(rec.check_in, rec.check_out)));
    if (!rec.check_out) timer = setInterval(() => { if (!document.body.contains(clock)) return clearInterval(timer); clock.textContent = hrs(hoursBetween(rec.check_in)); }, 30000);
    el.append(h('div', { class: 'checkin-row' },
      h('div', {}, h('div', { class: 'muted small' }, dayLabel),
        h('h3', {}, rec.check_out ? 'Day complete ✓' : 'You are checked in'),
        h('div', { class: 'meta-row' }, pill(rec.work_mode), `In ${timeOf(rec.check_in)}`, rec.check_out ? `Out ${timeOf(rec.check_out)}` : null, isLate(rec.check_in) ? pill('Late') : null)),
      h('div', { class: 'checkin-right' }, h('div', { class: 'muted small' }, 'Worked today'), clock,
        !rec.check_out ? h('button', { class: 'btn', onclick: async () => {
          if (!(await confirmBox('Check out for today? You can’t check in again until tomorrow.', 'Check out'))) return;
          try { await update('gt_attendance', rec.id, { check_out: new Date().toISOString() }); toast('Checked out. See you tomorrow!'); draw(); onChange?.(); }
          catch (ex) { toast(friendlyError(ex), 'error'); }
        } }, '■ Check out') : null)));
  }
  draw();
  return el;
}

// ═════════════════ My day (employee home) ═════════════════
export async function myDayPage(root) {
  const hour = new Date().getHours();
  root.append(pageHead(`Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}${session.profile.full_name ? ', ' + session.profile.full_name.split(' ')[0] : ''} 👋`,
    [session.profile.designation, AGENCY.name].filter(Boolean).join(' · ')));
  root.append(checkInCard());
  const body = h('div', {}, loading()); root.append(body);
  const wk = weekStart();
  const none = Promise.resolve([]);
  const endToday = new Date(); endToday.setHours(23, 59, 59, 999);
  const [tasks, posts, logs, notices, cl, leaves, acts, myLeads] = await Promise.all([
    can('tasks') ? list('gt_tasks', { eq: { assignee_id: me() }, order: 'due_date', asc: true }) : none,
    can('calendar') ? list('gt_posts', { eq: { assignee_id: me() }, gte: ['publish_date', today()], order: 'publish_date', asc: true, limit: 50 }) : none,
    list('gt_time_logs', { eq: { user_id: me() }, gte: ['work_date', wk] }),
    list('gt_announcements', { limit: 5 }),
    can('clients') || can('calendar') || can('tasks') ? clients(true) : none,
    list('gt_leaves', { eq: { user_id: me() }, order: 'from_date', asc: false, limit: 5 }),
    can('crm') ? list('gt_lead_activities', { eq: { done: false }, lte: ['scheduled_at', endToday.toISOString()], order: 'scheduled_at', asc: true, limit: 100 }) : none,
    can('crm') ? list('gt_leads', { order: 'next_follow_up', asc: true }) : none,
  ]);
  const leadName = Object.fromEntries(myLeads.map((l) => [l.id, l.business]));
  const openLeads = myLeads.filter((l) => !['Won', 'Lost'].includes(l.stage));
  const todayActs = acts.filter((a) => a.scheduled_at && (a.assigned_to === me() || a.created_by === me() || !a.assigned_to));
  const open = tasks.filter((t) => t.status !== 'Done');
  const late = open.filter((t) => t.due_date && daysFromToday(t.due_date) < 0);
  const dueSoon = open.filter((t) => !t.due_date || daysFromToday(t.due_date) <= 7);
  const weekHours = logs.reduce((s, l) => s + Number(l.hours), 0);
  const names = Object.fromEntries(cl.map((c) => [c.id, c.name]));

  const taskItem = (t) => h('li', {},
    h('div', {}, h('strong', {}, t.title), h('div', { class: 'muted small' }, names[t.client_id] || 'Internal', t.due_date ? ` · due ${date(t.due_date)}` : '',
      t.due_date && daysFromToday(t.due_date) < 0 ? h('span', { class: 'late' }, ` · ${-daysFromToday(t.due_date)}d late`) : null)),
    h('div', { class: 'inline-actions' }, pill(t.priority), h('button', { class: 'btn sm', title: 'Mark as done', onclick: async (e) => {
      e.currentTarget.disabled = true;
      try { await update('gt_tasks', t.id, { status: 'Done' }); toast('Nice work! Task done ✓'); e.target.closest('li').remove(); } catch (ex) { toast(friendlyError(ex), 'error'); }
    } }, '✓ Done')));

  const timeOfAct = (a) => new Date(a.scheduled_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  clear(body).append(
    h('div', { class: 'stats-grid' },
      can('crm') ? stat('CRM today', number(todayActs.length), `${todayActs.filter((a) => new Date(a.scheduled_at) < new Date(new Date().setHours(0, 0, 0, 0))).length} overdue · ${openLeads.length} open lead(s)`, todayActs.length ? 'down' : null) : null,
      can('tasks') ? stat('My open tasks', number(open.length), `${late.length} late`, late.length ? 'down' : null) : null,
      can('calendar') ? stat('My posts coming up', number(posts.length), `${posts.filter((p) => ['Idea', 'In design', 'Changes requested'].includes(p.status)).length} still to design`) : null,
      stat('Hours logged this week', hrs(weekHours), h('a', { href: '#/timesheet' }, 'Log time →')),
      can('clients') ? stat('My clients', number(cl.length)) : null),
    h('div', { class: 'dash-grid' },
      can('crm') ? card(h('div', { class: 'row-between' }, h('h3', {}, 'Today’s calls, meetings & follow-ups'), h('a', { href: '#/crm?view=agenda' }, 'Agenda →')),
        todayActs.length ? h('ul', { class: 'list' }, todayActs.slice(0, 10).map((a) => h('li', {},
          h('div', {}, h('strong', {}, `${a.kind}: ${leadName[a.lead_id] || 'Lead'}`), h('div', { class: 'muted small' },
            new Date(a.scheduled_at) < new Date(new Date().setHours(0, 0, 0, 0)) ? h('span', { class: 'late' }, `Overdue since ${date(a.scheduled_at)}`) : timeOfAct(a), a.title ? ` · ${a.title}` : '')),
          h('a', { class: 'btn sm', href: `#/crm?lead=${a.lead_id}` }, 'Open'))))
          : h('p', { class: 'muted' }, 'Nothing scheduled for today. Plan your next follow-ups in the CRM.')) : null,
      can('tasks') ? card(h('div', { class: 'row-between' }, h('h3', {}, 'My tasks this week'), h('a', { href: '#/tasks' }, 'All tasks →')),
        dueSoon.length ? h('ul', { class: 'list' }, dueSoon.slice(0, 10).map(taskItem)) : h('p', { class: 'muted' }, 'Nothing due this week. 🎉')) : null,
      !can('calendar') ? null : card(h('div', { class: 'row-between' }, h('h3', {}, 'My posts'), h('a', { href: '#/calendar' }, 'Calendar →')),
        posts.length ? h('ul', { class: 'list' }, posts.slice(0, 8).map((p) => h('li', {},
          h('div', {}, h('strong', {}, p.title), h('div', { class: 'muted small' }, `${names[p.client_id] || ''} · ${date(p.publish_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${p.format}`),
            p.client_feedback && p.status === 'Changes requested' ? h('div', { class: 'quote' }, p.client_feedback) : null), pill(p.status))))
          : h('p', { class: 'muted' }, 'No posts assigned to you yet.')),
      card('Noticeboard', notices.length ? h('ul', { class: 'list' }, notices.map((n) => h('li', { class: 'stack' },
        h('div', { class: 'row-between' }, h('strong', {}, (n.pinned ? '📌 ' : '') + n.title), h('span', { class: 'muted small' }, timeAgo(n.created_at))),
        n.body ? h('div', { class: 'small pre' }, n.body) : null))) : h('p', { class: 'muted' }, 'No announcements.')),
      can('clients') ? card(h('div', { class: 'row-between' }, h('h3', {}, 'My clients'), h('a', { href: '#/clients' }, 'All →')),
        cl.length ? h('div', { class: 'chips' }, cl.map((c) => h('a', { class: 'chip-link', href: `#/clients/${c.id}` }, c.name))) : h('p', { class: 'muted' }, 'You are not assigned to any clients yet.')) : null,
      card(h('div', { class: 'row-between' }, h('h3', {}, 'My leave'), h('a', { href: '#/leaves' }, 'Apply →')),
        leaves.length ? h('ul', { class: 'list' }, leaves.map((l) => h('li', {}, h('div', {}, h('strong', {}, `${l.leave_type} · ${leaveDays(l)} day(s)`), h('div', { class: 'muted small' }, `${date(l.from_date)} – ${date(l.to_date)}`)), pill(l.status))))
          : h('p', { class: 'muted' }, 'No leave requests.'))));
}

// ═════════════════ Attendance ═════════════════
export async function attendancePage(root) {
  const admin = isAdmin();
  root.append(pageHead('Attendance', admin ? 'Check in yourself, and see who is in today and the monthly summary for your team.' : 'Check in when you start and check out when you finish.'));
  root.append(checkInCard(() => admin && drawTeam()));
  const body = h('div'); root.append(body);
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let day = today();
  const people = admin ? (await team(true)) : [];

  async function drawTeam() {
    clear(body).append(loading());
    const [recs, leaves, monthRecs] = await Promise.all([
      list('gt_attendance', { eq: { work_date: day } }),
      list('gt_leaves', { eq: { status: 'Approved' }, lte: ['from_date', monthEnd(month)] }),
      list('gt_attendance', { gte: ['work_date', monthStart(month)], lte: ['work_date', monthEnd(month)] }),
    ]);
    const dayPicker = h('input', { type: 'date', value: day, onchange: (e) => { day = e.target.value || today(); drawTeam(); } });
    const rows = people.map((p) => {
      const r = recs.find((x) => x.user_id === p.id);
      const lv = onLeaveOn(leaves, p.id, day);
      const status = r ? (r.check_out ? 'Checked out' : 'Working') : lv ? 'On leave' : 'Absent';
      return { p, r, lv, status };
    });
    const monthLabel = month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const summary = people.map((p) => {
      const mine = monthRecs.filter((r) => r.user_id === p.id);
      const lvDays = leaves.filter((l) => l.user_id === p.id && l.to_date >= monthStart(month)).reduce((s, l) => s + leaveDays(l), 0);
      return { Name: p.full_name || p.email, Role: p.designation || (p.role === 'admin' ? 'Admin' : 'Employee'), 'Days present': mine.length, 'Late check-ins': mine.filter((r) => isLate(r.check_in)).length,
        'Work from home': mine.filter((r) => r.work_mode === 'Work from home').length,
        'Total hours': Number(mine.reduce((s, r) => s + (r.check_out ? hoursBetween(r.check_in, r.check_out) : 0), 0).toFixed(1)), 'Leave days': lvDays };
    });
    clear(body).append(
      h('section', { class: 'card' },
        h('div', { class: 'row-between' }, h('h3', {}, `Team on ${date(day, { weekday: 'long', day: 'numeric', month: 'short' })}`), dayPicker),
        h('div', { class: 'stats-grid small' }, ['Working', 'Checked out', 'On leave', 'Absent'].map((s) => stat(s, number(rows.filter((r) => r.status === s).length)))),
        table([
          { key: 'name', label: 'Person', text: (x) => x.p.full_name || x.p.email, render: (x) => h('div', { class: 'who' }, h('span', { class: 'avatar' }, initials(x.p.full_name || x.p.email)), h('div', {}, h('strong', {}, x.p.full_name || x.p.email), h('div', { class: 'muted small' }, x.p.designation || (x.p.role === 'admin' ? 'Admin' : 'Employee')))) },
          { key: 'status', label: 'Status', text: (x) => x.status, render: (x) => h('span', {}, pill(x.status), ' ', x.r && isLate(x.r.check_in) ? pill('Late') : null) },
          { key: 'in', label: 'In', render: (x) => timeOf(x.r?.check_in) },
          { key: 'out', label: 'Out', render: (x) => timeOf(x.r?.check_out) },
          { key: 'hrs', label: 'Hours', render: (x) => x.r ? hrs(hoursBetween(x.r.check_in, x.r.check_out)) : '—' },
          { key: 'mode', label: 'Where', render: (x) => x.r ? x.r.work_mode : x.lv ? x.lv.leave_type + ' leave' : '—' },
        ], rows, { searchable: false, emptyText: 'Add employees on the Team page.' })),
      h('section', { class: 'card' },
        h('div', { class: 'row-between' }, h('div', { class: 'month-nav' },
          h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => { month = new Date(month.getFullYear(), month.getMonth() - 1, 1); drawTeam(); } }, icon('left')),
          h('h3', { class: 'month-label' }, monthLabel),
          h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => { month = new Date(month.getFullYear(), month.getMonth() + 1, 1); drawTeam(); } }, icon('right'))),
          h('button', { class: 'btn ghost sm', onclick: () => csvDownload(`attendance-${monthStart(month).slice(0, 7)}.csv`, summary) }, icon('download', 15), 'Export for payroll')),
        table(Object.keys(summary[0] || { Name: 1 }).map((k) => ({ key: k, label: k, align: typeof summary[0]?.[k] === 'number' ? 'right' : undefined })), summary, { searchable: false })));
  }

  async function drawMine() {
    clear(body).append(loading());
    const recs = await list('gt_attendance', { eq: { user_id: me() }, gte: ['work_date', monthStart(month)], lte: ['work_date', monthEnd(month)], order: 'work_date', asc: false });
    const total = recs.reduce((s, r) => s + (r.check_out ? hoursBetween(r.check_in, r.check_out) : 0), 0);
    clear(body).append(h('section', { class: 'card' },
      h('div', { class: 'month-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => { month = new Date(month.getFullYear(), month.getMonth() - 1, 1); drawMine(); } }, icon('left')),
        h('h3', { class: 'month-label' }, month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })),
        h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => { month = new Date(month.getFullYear(), month.getMonth() + 1, 1); drawMine(); } }, icon('right'))),
      h('div', { class: 'stats-grid small' }, stat('Days present', number(recs.length)), stat('Late check-ins', number(recs.filter((r) => isLate(r.check_in)).length)), stat('Total hours', hrs(total))),
      table([
        { key: 'work_date', label: 'Date', render: (r) => date(r.work_date, { weekday: 'short', day: 'numeric', month: 'short' }) },
        { key: 'check_in', label: 'In', render: (r) => h('span', {}, timeOf(r.check_in), isLate(r.check_in) ? h('span', { class: 'late' }, ' · late') : null) },
        { key: 'check_out', label: 'Out', render: (r) => r.check_out ? timeOf(r.check_out) : h('span', { class: 'muted' }, 'not yet') },
        { key: 'hours', label: 'Hours', render: (r) => r.check_out ? hrs(hoursBetween(r.check_in, r.check_out)) : '—' },
        { key: 'work_mode', label: 'Where', render: (r) => pill(r.work_mode) },
      ], recs, { searchable: false, emptyText: 'No attendance this month.' })));
  }
  admin ? drawTeam() : drawMine();
}

// ═════════════════ Leaves ═════════════════
export async function leavesPage(root) {
  const admin = isAdmin();
  root.append(pageHead('Leave', admin ? 'Approve or reject leave, and see who is away.' : 'Apply for leave and track your requests.',
    h('button', { class: 'btn primary', onclick: () => apply() }, icon('plus', 16), 'Apply for leave')));
  const body = h('div'); root.append(body);
  const people = admin ? await team(true) : [];
  let filterStatus = admin ? 'Pending' : '';

  function apply() {
    let close;
    close = modal('Apply for leave', form([
      { name: 'leave_type', label: 'Type', type: 'select', options: LEAVE_TYPES, required: true, default: 'Casual' },
      { name: 'from_date', label: 'From', type: 'date', required: true, default: today() },
      { name: 'to_date', label: 'To', type: 'date', required: true, default: today(), help: 'For a half day, use the same date.' },
      { name: 'reason', label: 'Reason', type: 'textarea', rows: 3 },
    ], {}, { submitLabel: 'Send request', onSubmit: async (v) => {
      if (v.to_date < v.from_date) throw new Error('“To” must be on or after “From”.');
      if (v.leave_type === 'Half day') v.to_date = v.from_date;
      await insert('gt_leaves', { ...v, user_id: me(), status: 'Pending' });
      toast('Leave request sent'); close(); load();
    } }));
  }

  async function decide(l, status) {
    const note = h('textarea', { rows: 2, placeholder: 'Note for the employee (optional)' });
    const close = modal(`${status === 'Approved' ? 'Approve' : 'Reject'} leave`, h('div', {},
      h('p', {}, h('strong', {}, nameOf(people, l.user_id)), ` · ${l.leave_type} · ${date(l.from_date)} – ${date(l.to_date)} (${leaveDays(l)} day(s))`),
      l.reason ? h('p', { class: 'quote' }, l.reason) : null, note,
      h('div', { class: 'form-actions' }, h('button', { class: `btn ${status === 'Approved' ? 'primary' : 'danger'}`, onclick: async () => {
        try { await update('gt_leaves', l.id, { status, admin_note: note.value.trim() || null }); toast(`Leave ${status.toLowerCase()}`); close(); load(); }
        catch (e) { toast(friendlyError(e), 'error'); }
      } }, status === 'Approved' ? 'Approve' : 'Reject'))));
  }

  async function load() {
    clear(body).append(loading());
    const year = String(new Date().getFullYear());
    const rows = await list('gt_leaves', { eq: { user_id: admin ? '' : me(), status: filterStatus }, order: 'from_date', asc: false });
    clear(body);
    if (!admin) {
      const all = await list('gt_leaves', { eq: { user_id: me(), status: 'Approved' } });
      const used = (t) => all.filter((l) => l.from_date.startsWith(year) && (l.leave_type === t || (t === 'Casual' && l.leave_type === 'Half day'))).reduce((s, l) => s + leaveDays(l), 0);
      body.append(h('div', { class: 'stats-grid' }, Object.entries(LEAVE_ALLOWANCE).map(([t, n]) => stat(`${t} leave left`, `${n - used(t)} / ${n}`, `${used(t)} used in ${year}`))));
    } else {
      const away = (await list('gt_leaves', { eq: { status: 'Approved' }, gte: ['to_date', today()], order: 'from_date', asc: true })).filter((l) => daysFromToday(l.from_date) <= 14);
      body.append(card('Away in the next 2 weeks', away.length ? h('ul', { class: 'list' }, away.map((l) => h('li', {},
        h('div', {}, h('strong', {}, nameOf(people, l.user_id)), h('div', { class: 'muted small' }, `${l.leave_type} · ${date(l.from_date)} – ${date(l.to_date)}`)), pill(daysFromToday(l.from_date) <= 0 ? 'On leave' : 'Upcoming'))))
        : h('p', { class: 'muted' }, 'Everyone is in.')));
    }
    body.append(h('div', { class: 'toolbar' }, h('div', { class: 'filters' },
      h('select', { onchange: (e) => { filterStatus = e.target.value; load(); } }, h('option', { value: '' }, 'All requests'),
        LEAVE_STATUS.map((s) => h('option', { value: s, selected: filterStatus === s }, s))))));
    body.append(table([
      admin ? { key: 'user_id', label: 'Person', text: (l) => nameOf(people, l.user_id), render: (l) => h('strong', {}, nameOf(people, l.user_id)) } : null,
      { key: 'leave_type', label: 'Type' },
      { key: 'from_date', label: 'Dates', render: (l) => `${date(l.from_date)} – ${date(l.to_date)}` },
      { key: 'days', label: 'Days', align: 'right', sortValue: leaveDays, render: leaveDays },
      { key: 'reason', label: 'Reason', render: (l) => h('div', {}, l.reason ? h('span', { class: 'small clamp' }, l.reason) : '—', l.admin_note ? h('div', { class: 'muted small' }, 'Note: ', l.admin_note) : null) },
      { key: 'status', label: 'Status', render: (l) => pill(l.status) },
      { key: 'act', label: '', sort: false, render: (l) => l.status !== 'Pending' ? '' : admin
        ? h('div', { class: 'inline-actions' }, h('button', { class: 'btn sm primary', onclick: () => decide(l, 'Approved') }, 'Approve'), h('button', { class: 'btn sm danger ghost', onclick: () => decide(l, 'Rejected') }, 'Reject'))
        : l.user_id === me() ? h('button', { class: 'btn sm ghost', onclick: async () => {
          if (!(await confirmBox('Cancel this leave request?', 'Cancel request'))) return;
          try { await update('gt_leaves', l.id, { status: 'Cancelled' }); load(); } catch (e) { toast(friendlyError(e), 'error'); }
        } }, 'Cancel') : '' },
    ].filter(Boolean), rows, { emptyText: filterStatus === 'Pending' ? 'No requests waiting.' : 'No leave requests.' }));
  }
  load();
}

// ═════════════════ Timesheet ═════════════════
export async function timesheetPage(root) {
  const admin = isAdmin();
  root.append(pageHead('Timesheet', admin ? 'Hours your team spent, by person and by client.' : 'Log the hours you spend on each client.',
    h('button', { class: 'btn primary', onclick: () => logTime() }, icon('plus', 16), 'Log time')));
  const body = h('div'); root.append(body);
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let person = admin ? '' : me();
  const cl = await clients(true);
  const cname = (id) => cl.find((c) => c.id === id)?.name || 'Internal';
  const people = admin ? await team(true) : [];

  async function logTime(row = {}) {
    let close;
    const isNew = !row.id;
    const myTasks = (await list('gt_tasks', { eq: { assignee_id: me() }, order: 'due_date', asc: true })).filter((t) => t.status !== 'Done' || t.id === row.task_id);
    close = modal(isNew ? 'Log time' : 'Edit entry', form([
      { name: 'work_date', label: 'Date', type: 'date', required: true, default: today() },
      { name: 'hours', label: 'Hours', type: 'number', step: '0.25', min: 0.25, max: 16, required: true, placeholder: 'e.g. 1.5' },
      { name: 'client_id', label: 'Client', type: 'select', options: cl.map((c) => [c.id, c.name]), emptyLabel: 'Internal / no client' },
      { name: 'task_id', label: 'Task', type: 'select', options: myTasks.map((t) => [t.id, t.title]), emptyLabel: 'No specific task' },
      { name: 'description', label: 'What did you do?', type: 'textarea', rows: 3, required: true },
    ], row, { submitLabel: isNew ? 'Save' : 'Save changes',
      onSubmit: async (v) => {
        if (!(v.hours > 0 && v.hours <= 16)) throw new Error('Hours must be between 0.25 and 16.');
        if (isNew) await insert('gt_time_logs', { ...v, user_id: me() }); else await update('gt_time_logs', row.id, v);
        toast('Time logged'); close(); load();
      },
      onDelete: isNew ? null : async () => {
        if (!(await confirmBox('Delete this time entry?'))) return;
        try { await remove('gt_time_logs', row.id); close(); load(); } catch (e) { toast(friendlyError(e), 'error'); }
      } }));
  }

  async function load() {
    clear(body).append(loading());
    const rows = await list('gt_time_logs', { eq: { user_id: person }, gte: ['work_date', monthStart(month)], lte: ['work_date', monthEnd(month)], order: 'work_date', asc: false });
    const total = rows.reduce((s, r) => s + Number(r.hours), 0);
    const byClient = {}; const byPerson = {};
    rows.forEach((r) => { byClient[cname(r.client_id)] = (byClient[cname(r.client_id)] || 0) + Number(r.hours); byPerson[r.user_id] = (byPerson[r.user_id] || 0) + Number(r.hours); });
    const wk = weekStart();
    const thisWeek = rows.filter((r) => r.work_date >= wk && (admin ? true : r.user_id === me())).reduce((s, r) => s + Number(r.hours), 0);
    clear(body).append(
      h('div', { class: 'toolbar' },
        h('div', { class: 'month-nav' },
          h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => { month = new Date(month.getFullYear(), month.getMonth() - 1, 1); load(); } }, icon('left')),
          h('strong', { class: 'month-label' }, month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })),
          h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => { month = new Date(month.getFullYear(), month.getMonth() + 1, 1); load(); } }, icon('right'))),
        h('div', { class: 'filters' },
          admin ? h('select', { onchange: (e) => { person = e.target.value; load(); } }, h('option', { value: '' }, 'Everyone'), people.map((p) => h('option', { value: p.id, selected: person === p.id }, p.full_name || p.email))) : null,
          h('button', { class: 'btn ghost sm', onclick: () => csvDownload(`timesheet-${monthStart(month).slice(0, 7)}.csv`, rows.map((r) => ({
            Date: r.work_date, Person: admin ? nameOf(people, r.user_id) : session.profile.full_name, Client: cname(r.client_id), Hours: Number(r.hours), Work: r.description }))) }, icon('download', 15), 'Export'))),
      h('div', { class: 'stats-grid' }, stat('Hours this month', hrs(total)), stat('Hours this week', hrs(thisWeek)), stat('Clients worked on', number(Object.keys(byClient).filter((k) => k !== 'Internal').length))),
      h('div', { class: 'two-col' },
        card('By client', Object.keys(byClient).length ? h('ul', { class: 'list' }, Object.entries(byClient).sort((a, b) => b[1] - a[1]).map(([k, v]) => h('li', {}, h('span', {}, k), h('strong', {}, hrs(v))))) : h('p', { class: 'muted' }, 'No time logged.')),
        admin ? card('By person', Object.keys(byPerson).length ? h('ul', { class: 'list' }, Object.entries(byPerson).sort((a, b) => b[1] - a[1]).map(([k, v]) => h('li', {}, h('span', {}, nameOf(people, k)), h('strong', {}, hrs(v))))) : h('p', { class: 'muted' }, 'No time logged.')) : null),
      table([
        { key: 'work_date', label: 'Date', render: (r) => date(r.work_date, { weekday: 'short', day: 'numeric', month: 'short' }) },
        admin ? { key: 'user_id', label: 'Person', text: (r) => nameOf(people, r.user_id), render: (r) => nameOf(people, r.user_id) } : null,
        { key: 'client_id', label: 'Client', text: (r) => cname(r.client_id), render: (r) => cname(r.client_id) },
        { key: 'description', label: 'Work', render: (r) => h('span', { class: 'small' }, r.description) },
        { key: 'hours', label: 'Hours', align: 'right', render: (r) => Number(r.hours).toFixed(2) },
      ].filter(Boolean), rows, { onRow: (r) => (r.user_id === me() || admin) && logTime(r), emptyText: 'No time logged this month.' }));
  }
  load();
}

// ───────── permission picker ─────────
const permLabel = Object.fromEntries(PERMISSIONS.map(([k, l]) => [k, l]));
const permKey = Object.fromEntries(PERMISSIONS.map(([k, l]) => [l, k]));
function permPicker(initial, designationSelect) {
  const set = new Set(initial || DEFAULT_PERMISSIONS);
  const box = h('div', { class: 'perm-box' });
  function draw() {
    clear(box).append(
      h('div', { class: 'perm-grid' }, PERMISSIONS.map(([k, l, d]) => h('label', { class: `perm ${set.has(k) ? 'on' : ''}` },
        h('input', { type: 'checkbox', checked: set.has(k), onchange: (e) => { e.target.checked ? set.add(k) : set.delete(k); draw(); } }),
        h('span', {}, h('strong', {}, l), h('small', { class: 'muted' }, d))))),
      h('div', { class: 'muted small' }, 'Always included: My day, Timesheet, Attendance, Leave and My payslips. Employees never see fees, invoices, expenses, salaries or other people’s leads.'));
  }
  if (designationSelect) designationSelect.addEventListener('change', () => {
    const preset = PERMISSION_PRESETS[designationSelect.value];
    if (preset) { set.clear(); preset.forEach((k) => set.add(k)); draw(); toast(`Applied the ${designationSelect.value} preset`); }
  });
  draw();
  return { el: box, value: () => PERMISSIONS.map(([k]) => k).filter((k) => set.has(k)) };
}

// ═════════════════ Team (admin) ═════════════════
export async function teamPage(root) {
  root.append(pageHead('Team', 'Employees and admins: logins, roles, which clients they work on, and the noticeboard.',
    h('button', { class: 'btn primary', onclick: () => addMember() }, icon('plus', 16), 'Add employee')));
  const body = h('div'); root.append(body);

  function addMember() {
    let close;
    const f = form([
      { name: 'email', label: 'Work email', type: 'email', required: true, full: true },
      { name: 'role', label: 'Access', type: 'select', options: [['employee', 'Employee: only what you allow below'], ['admin', 'Admin: everything']], required: true, default: 'employee' },
      { name: 'designation', label: 'Designation (sets permissions)', type: 'select', options: DESIGNATIONS },
    ], {}, { submitLabel: 'Add to team', onSubmit: async (v) => {
      const email = v.email.toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email.');
      await insert('gt_invites', { email, role: v.role, designation: v.designation, client_id: null, permissions: v.role === 'employee' ? picker.value() : null });
      toast('Added. Send them the portal link.'); close(); load();
    } });
    const picker = permPicker(DEFAULT_PERMISSIONS, f.querySelector('select[name=designation]'));
    f.insertBefore(h('div', { class: 'field full' }, h('label', {}, 'What they can use'), picker.el), f.querySelector('.form-error'));
    close = modal('Add employee', h('div', {},
      h('p', { class: 'muted small' }, `After saving, ask them to open ${location.origin}, tap “Create account” and sign up with this exact email. They will land on their own “My day” page.`), f), { wide: true });
  }

  async function editMember(p, assigned, cl) {
    let close;
    const fields = [
      { name: 'full_name', label: 'Full name' },
      { name: 'designation', label: 'Designation', type: 'select', options: [...new Set([...DESIGNATIONS, p.designation].filter(Boolean))] },
      { name: 'employee_code', label: 'Employee ID (on payslips)', placeholder: 'e.g. GT-E01' },
      { name: 'department', label: 'Department' },
      { name: 'phone', label: 'Phone', type: 'tel' },
      { name: 'joined_on', label: 'Joined on', type: 'date' },
      { name: 'role', label: 'Access', type: 'select', options: [['employee', 'Employee'], ['admin', 'Admin']], required: true },
      { name: 'clients', label: 'Works on these clients (employees only; admins see all)', type: 'multiselect', options: cl.map((c) => c.name) },
    ];
    const values = { ...p, clients: cl.filter((c) => assigned.has(c.id)).map((c) => c.name) };
    let picker;
    const f = form(fields, values, {
        onSubmit: async (v) => {
          const wanted = new Set(cl.filter((c) => v.clients.includes(c.name)).map((c) => c.id));
          const { clients: _x, role, ...rest } = v;
          rest.permissions = picker.value();
          await update('gt_profiles', p.id, rest);
          await update('gt_invites', p.email, { permissions: rest.permissions, designation: rest.designation }, 'email').catch(() => {});
          if (role !== p.role) {
            if (p.id === me()) throw new Error('You can’t change your own access level.');
            await update('gt_invites', p.email, { role, client_id: null }, 'email'); // trigger updates the profile
          }
          for (const id of wanted) if (!assigned.has(id)) await insert('gt_client_team', { client_id: id, user_id: p.id });
          for (const id of assigned) if (!wanted.has(id)) {
            const { error } = await sb.from('gt_client_team').delete().eq('client_id', id).eq('user_id', p.id);
            if (error) throw error;
          }
          forgetClients(); toast('Saved'); close(); load();
        },
        onDelete: p.id === me() ? null : async () => {
          if (!(await confirmBox(`Remove ${p.full_name || p.email} from the team? They will lose access immediately. Their past attendance and timesheets are kept.`, 'Remove access'))) return;
          try { await remove('gt_invites', p.email, 'email'); forgetClients(); toast('Access removed'); close(); load(); } catch (e) { toast(friendlyError(e), 'error'); }
        },
      });
    picker = permPicker(p.permissions || DEFAULT_PERMISSIONS, f.querySelector('select[name=designation]'));
    const permField = h('div', { class: 'field full' }, h('label', {}, 'What they can use (employees)'), picker.el);
    f.insertBefore(permField, f.querySelector('.form-error'));
    close = modal(p.full_name || p.email, h('div', {}, h('p', { class: 'muted small' }, p.email), f), { wide: true });
  }

  async function load() {
    clear(body).append(loading());
    const [profiles, invites, cl, links, att, notices] = await Promise.all([
      list('gt_profiles'), list('gt_invites'), clients(true), list('gt_client_team'),
      list('gt_attendance', { eq: { work_date: today() } }), list('gt_announcements')]);
    const staff = profiles.filter((p) => ['admin', 'employee'].includes(p.role));
    const pending = profiles.filter((p) => p.role === 'pending');
    const joined = new Set(profiles.map((p) => p.email));
    const waiting = invites.filter((i) => i.role !== 'client' && !joined.has(i.email));
    const clientNames = (uid) => links.filter((l) => l.user_id === uid).map((l) => cl.find((c) => c.id === l.client_id)?.name).filter(Boolean).sort();
    const inToday = (uid) => att.find((a) => a.user_id === uid);

    clear(body).append(
      h('section', { class: 'card' }, h('h3', {}, `Team members (${staff.length})`),
        table([
          { key: 'full_name', label: 'Name', text: (p) => p.full_name || p.email, render: (p) => h('div', { class: 'who' }, h('span', { class: 'avatar' }, initials(p.full_name || p.email)),
            h('div', {}, h('strong', {}, p.full_name || '(no name yet)'), h('div', { class: 'muted small' }, p.email))) },
          { key: 'role', label: 'Access', render: (p) => pill(p.role === 'admin' ? 'Admin' : 'Employee') },
          { key: 'designation', label: 'Designation', render: (p) => p.designation || '—' },
          { key: 'clients', label: 'Clients', sort: false, text: (p) => clientNames(p.id).join(', '), render: (p) => p.role === 'admin' ? h('span', { class: 'muted small' }, 'All clients') : (clientNames(p.id).join(', ') || h('span', { class: 'muted small' }, 'None yet')) },
          { key: 'permissions', label: 'Can use', sort: false, text: (p) => p.role === 'admin' ? 'Everything' : (p.permissions || DEFAULT_PERMISSIONS).map((k) => permLabel[k]).join(', '),
            render: (p) => p.role === 'admin' ? h('span', { class: 'muted small' }, 'Everything') : h('span', { class: 'small' }, (p.permissions || DEFAULT_PERMISSIONS).map((k) => permLabel[k]).join(', ')) },
          { key: 'today', label: 'Today', sort: false, render: (p) => inToday(p.id) ? pill(inToday(p.id).check_out ? 'Checked out' : 'Working') : pill('Absent') },
          { key: 'phone', label: 'Phone', render: (p) => p.phone || '—' },
        ], staff, { onRow: (p) => editMember(p, new Set(links.filter((l) => l.user_id === p.id).map((l) => l.client_id)), cl) })),
      waiting.length ? h('section', { class: 'card' }, h('h3', {}, 'Invited, not signed up yet'),
        h('ul', { class: 'list' }, waiting.map((i) => h('li', {}, h('div', {}, h('strong', {}, i.email), h('div', { class: 'muted small' }, `${i.role === 'admin' ? 'Admin' : 'Employee'}${i.designation ? ' · ' + i.designation : ''} · added ${timeAgo(i.created_at)}`)),
          h('button', { class: 'btn sm danger ghost', onclick: async () => {
            if (!(await confirmBox(`Cancel the invite for ${i.email}?`, 'Cancel invite'))) return;
            try { await remove('gt_invites', i.email, 'email'); load(); } catch (e) { toast(friendlyError(e), 'error'); }
          } }, 'Cancel'))))) : null,
      h('section', { class: 'card' }, h('h3', {}, `Waiting for access (${pending.length})`),
        h('p', { class: 'muted small' }, 'People who signed up with an email you haven’t added yet.'),
        pending.length ? h('ul', { class: 'list' }, pending.map((p) => {
          const sel = h('select', {}, h('option', { value: '' }, 'Give access as…'), h('option', { value: 'employee' }, 'Employee'), h('option', { value: 'admin' }, 'Admin'),
            h('optgroup', { label: 'Client of' }, cl.map((c) => h('option', { value: 'client:' + c.id }, c.name))));
          return h('li', {}, h('div', {}, h('strong', {}, p.full_name || p.email), h('div', { class: 'muted small' }, `${p.email} · ${timeAgo(p.created_at)}`)),
            h('div', { class: 'inline-form' }, sel, h('button', { class: 'btn sm primary', onclick: async () => {
              if (!sel.value) { toast('Choose an access level', 'error'); return; }
              const [role, cid] = sel.value.split(':');
              try { await insert('gt_invites', { email: p.email, role, client_id: cid || null }); toast('Access given'); load(); } catch (ex) { toast(friendlyError(ex), 'error'); }
            } }, 'Give access')));
        })) : h('p', { class: 'muted' }, 'No one is waiting.')),
      noticeboard(notices));
  }

  function noticeboard(notices) {
    const sec = h('section', { class: 'card' });
    sec.append(h('div', { class: 'embed-head' }, h('h3', {}, 'Noticeboard'), h('button', { class: 'btn sm primary', onclick: () => {
      let close;
      close = modal('New announcement', form([
        { name: 'title', label: 'Title', required: true, full: true },
        { name: 'body', label: 'Message', type: 'textarea', rows: 4 },
        { name: 'pinned', label: 'Pin to the top', type: 'checkbox' },
      ], {}, { submitLabel: 'Post', onSubmit: async (v) => { await insert('gt_announcements', { ...v, author_id: me() }); toast('Posted to the team'); close(); load(); } }));
    } }, icon('plus', 15), 'Post update')),
      h('p', { class: 'muted small' }, 'Shown on every employee’s “My day” page. Clients never see this.'),
      notices.length ? h('ul', { class: 'list' }, [...notices].sort((a, b) => b.pinned - a.pinned).map((n) => h('li', {},
        h('div', {}, h('strong', {}, (n.pinned ? '📌 ' : '') + n.title), n.body ? h('div', { class: 'small pre' }, n.body) : null, h('div', { class: 'muted small' }, timeAgo(n.created_at))),
        h('button', { class: 'btn sm danger ghost', onclick: async () => {
          if (!(await confirmBox('Delete this announcement?'))) return;
          try { await remove('gt_announcements', n.id); load(); } catch (e) { toast(friendlyError(e), 'error'); }
        } }, 'Delete')))) : h('p', { class: 'muted' }, 'No announcements yet.'));
    return sec;
  }
  load();
}

// ═════════════════ My profile (everyone) ═════════════════
export async function profilePage(root) {
  const p = session.profile;
  root.append(pageHead('My profile', p.email));
  const roleLabel = { admin: 'Admin', employee: 'Employee', client: 'Client' }[p.role];
  root.append(h('div', { class: 'two-col' },
    card('Your details',
      h('div', { class: 'meta-row' }, pill(roleLabel), p.designation ? h('span', {}, p.designation) : null, p.joined_on ? h('span', {}, `Joined ${date(p.joined_on)}`) : null),
      form([
        { name: 'full_name', label: 'Full name', required: true },
        { name: 'phone', label: 'Phone / WhatsApp', type: 'tel' },
      ], p, { onSubmit: async (v) => {
        await rpc('gt_update_my_profile', { p_full_name: v.full_name, p_phone: v.phone });
        Object.assign(session.profile, v); toast('Profile saved');
      } })),
    card('Change password',
      form([
        { name: 'password', label: 'New password', type: 'password', required: true, autocomplete: 'new-password', help: 'At least 8 characters.' },
        { name: 'confirm', label: 'Repeat new password', type: 'password', required: true, autocomplete: 'new-password' },
      ], {}, { submitLabel: 'Update password', onSubmit: async (v) => {
        if (v.password.length < 8) throw new Error('Password must be at least 8 characters.');
        if (v.password !== v.confirm) throw new Error('The two passwords don’t match.');
        const { error } = await sb.auth.updateUser({ password: v.password });
        if (error) throw error;
        toast('Password updated');
      } }))));
}
