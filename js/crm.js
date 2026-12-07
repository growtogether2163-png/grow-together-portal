// CRM: lead dashboard, pipeline, day-by-day agenda, activity timeline, assignment to employees.
import { h, clear, icon, pill, money, number, date, today, iso, daysFromToday, stat, table, toast, friendlyError, modal, form, confirmBox, loading, empty, csvDownload, timeAgo, initials } from './ui.js';
import { list, insert, update, remove, team, forgetClients } from './db.js';
import { pageHead, card } from './shared.js';
import { session, isAdmin } from './state.js';
import { LEAD_STAGES, LEAD_SOURCES, LEAD_PRIORITY, ACTIVITY_KINDS, SERVICES, AGENCY } from './config.js';
import { quotesView, quoteEditor, quotePreview, quoteState, convertLeadToClient } from './quotes.js';
import { importLeads } from './leadimport.js';

const me = () => session.user.id;
const OPEN = (l) => !['Won', 'Lost'].includes(l.stage);
const KIND_ICON = { Call: '📞', WhatsApp: '💬', Email: '✉️', Meeting: '🤝', 'Follow-up': '⏰', Proposal: '📄', Note: '📝' };
const timeOf = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const dayOf = (ts) => iso(new Date(ts));
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
function addDays(isoDay, n) { const d = new Date(isoDay + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); }
function weekRange() { const d = new Date(); const s = new Date(d); s.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return [iso(s), addDays(iso(s), 6)]; }
function waLink(phone, text = '') {
  const d = String(phone || '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return `https://wa.me/${d.length === 10 ? '91' + d : d}?text=${encodeURIComponent(text)}`;
}
function localInput(ts) { const d = ts ? new Date(ts) : new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }

const DATE_FILTERS = {
  '': 'Any date',
  'fu-today': 'Follow-up today', 'fu-tomorrow': 'Follow-up tomorrow', 'fu-week': 'Follow-up this week', 'fu-overdue': 'Follow-up overdue', 'fu-none': 'No follow-up set',
  'add-today': 'Added today', 'add-week': 'Added this week', 'add-month': 'Added this month', 'fu-date': 'Follow-up on a date…',
};
function matchDate(l, f, pick) {
  const fu = l.next_follow_up, added = (l.created_at || '').slice(0, 10), t = today();
  const [ws, we] = weekRange();
  switch (f) {
    case 'fu-today': return fu === t;
    case 'fu-tomorrow': return fu === addDays(t, 1);
    case 'fu-week': return fu && fu >= ws && fu <= we;
    case 'fu-overdue': return fu && fu < t && OPEN(l);
    case 'fu-none': return !fu && OPEN(l);
    case 'add-today': return added === t;
    case 'add-week': return added >= ws && added <= we;
    case 'add-month': return added.slice(0, 7) === t.slice(0, 7);
    case 'fu-date': return fu === pick;
    default: return true;
  }
}

export async function crmPage(root, params = {}) {
  const admin = isAdmin();
  const st = { view: params.view || localStorage.getItem('gt-crm-view') || 'dashboard', layout: localStorage.getItem('gt-crm-layout') || 'board',
    stage: '', source: '', priority: '', owner: params.owner || '', date: params.date ? 'fu-date' : (params.filter || ''), pick: params.date || today(), q: '',
    day: params.day || today() };
  const people = await team(true);
  const pname = (id) => { const p = people.find((x) => x.id === id); return p ? (p.full_name || p.email) : 'Unassigned'; };
  root.append(pageHead('CRM & leads', admin ? 'Every lead, call, meeting and follow-up in one place. Assign leads to your team.' : 'Your leads, calls, meetings and follow-ups.',
    h('button', { class: 'btn ghost', onclick: () => importLeads({ people, existing: leads, onDone: load }) }, icon('upload', 16), 'Import'),
    h('button', { class: 'btn ghost', onclick: () => exportCsv() }, icon('download', 16), 'Export'),
    h('button', { class: 'btn primary', onclick: () => editLead({}) }, icon('plus', 16), 'Add lead')));
  const tabs = h('div', { class: 'seg tabs' });
  const body = h('div');
  root.append(tabs, body);
  let leads = [], acts = [], quotes = [], quotesReady = true;

  function drawTabs() {
    clear(tabs).append(...[['dashboard', 'Dashboard'], ['leads', 'All leads'], ['agenda', 'Day by day'], ['quotes', 'Quotes & proposals']].map(([k, l]) => h('button', { class: st.view === k ? 'on' : '', onclick: () => { st.view = k; localStorage.setItem('gt-crm-view', k); drawTabs(); draw(); } }, l)));
  }
  async function load() {
    clear(body).append(loading());
    try {
      [leads, acts, quotes] = await Promise.all([list('gt_leads', { order: 'created_at', asc: false }), list('gt_lead_activities', { order: 'scheduled_at', asc: true, limit: 2000 }),
        list('gt_quotes', { order: 'created_at', asc: false, limit: 1000 }).then((r) => { quotesReady = true; return r; }).catch(() => { quotesReady = false; return []; })]);
    } catch (e) { clear(body).append(h('p', { class: 'form-error' }, friendlyError(e))); return; }
    draw();
    if (params.lead) { const l = leads.find((x) => x.id === params.lead); params.lead = null; if (l) openLead(l); }
  }
  const leadById = (id) => leads.find((l) => l.id === id);
  function exportCsv() {
    csvDownload(`leads-${today()}.csv`, leads.map((l) => ({ Business: l.business, Contact: l.contact || '', Phone: l.phone || '', Email: l.email || '', City: l.city || '', Stage: l.stage, Priority: l.priority,
      Source: l.source || '', 'Interested in': l.interested_in || '', 'Est. value': Number(l.est_value || 0), Owner: pname(l.assigned_to), 'Next follow-up': l.next_follow_up || '', Added: (l.created_at || '').slice(0, 10), Notes: l.notes || '' })));
  }

  // ───────── shared: next follow-up stays in sync with the earliest open activity ─────────
  async function syncFollowUp(lead) {
    const pending = acts.filter((a) => a.lead_id === lead.id && !a.done && a.scheduled_at).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    const next = pending.length ? dayOf(pending[0].scheduled_at) : null;
    if (next !== lead.next_follow_up) { await update('gt_leads', lead.id, { next_follow_up: next }); lead.next_follow_up = next; }
  }

  // ═════════ Dashboard ═════════
  function drawDashboard() {
    const now = new Date(), sod = startOfDay(now), eod = new Date(sod.getTime() + 86400000);
    const pend = acts.filter((a) => !a.done && a.scheduled_at);
    const todayActs = pend.filter((a) => new Date(a.scheduled_at) >= sod && new Date(a.scheduled_at) < eod);
    const overdue = pend.filter((a) => new Date(a.scheduled_at) < sod);
    const meetingsToday = todayActs.filter((a) => a.kind === 'Meeting');
    const upcoming = pend.filter((a) => new Date(a.scheduled_at) >= eod && new Date(a.scheduled_at) < new Date(eod.getTime() + 7 * 86400000));
    const open = leads.filter(OPEN);
    const month = today().slice(0, 7);
    const wonM = leads.filter((l) => l.stage === 'Won' && (l.won_at || l.created_at || '').slice(0, 7) === month);
    const closed = leads.filter((l) => ['Won', 'Lost'].includes(l.stage));
    const conv = closed.length ? Math.round((leads.filter((l) => l.stage === 'Won').length / closed.length) * 100) : null;
    const [ws] = weekRange();
    const newWeek = leads.filter((l) => (l.created_at || '').slice(0, 10) >= ws);
    const noFollow = open.filter((l) => !l.next_follow_up);
    const actRow = (a) => {
      const l = leadById(a.lead_id) || {};
      return h('li', {},
        h('div', { class: 'act-main', onclick: () => l.id && openLead(l) },
          h('strong', {}, `${KIND_ICON[a.kind] || ''} ${a.kind}: ${l.business || 'Lead'}`),
          h('div', { class: 'muted small' }, new Date(a.scheduled_at) < sod ? h('span', { class: 'late' }, `Overdue · ${date(a.scheduled_at)} ${timeOf(a.scheduled_at)}`) : `${date(a.scheduled_at, { weekday: 'short', day: 'numeric', month: 'short' })} · ${timeOf(a.scheduled_at)}`,
            a.title ? ` · ${a.title}` : '', admin && a.assigned_to ? ` · ${pname(a.assigned_to)}` : '')),
        h('div', { class: 'inline-actions' },
          l.phone ? h('a', { class: 'icon-btn', href: `tel:${l.phone}`, title: 'Call', 'aria-label': 'Call' }, icon('phone', 16)) : null,
          waLink(l.phone) ? h('a', { class: 'icon-btn', href: waLink(l.phone, `Hello ${l.contact || ''}, this is ${session.profile.full_name || ''} from ${AGENCY.name}. `), target: '_blank', rel: 'noopener', title: 'WhatsApp', 'aria-label': 'WhatsApp' }, icon('whatsapp', 16)) : null,
          h('button', { class: 'btn sm', onclick: () => markDone(a) }, '✓ Done')));
    };
    const stageVals = LEAD_STAGES.filter((s) => !['Won', 'Lost'].includes(s)).map((s) => [s, open.filter((l) => l.stage === s)]);
    const maxV = Math.max(1, ...stageVals.map(([, ls]) => ls.reduce((t, l) => t + Number(l.est_value || 0), 0)));
    const bySource = LEAD_SOURCES.map((s) => { const ls = leads.filter((l) => l.source === s); return [s, ls.length, ls.filter((l) => l.stage === 'Won').length]; }).filter(([, n]) => n);
    const owners = admin ? people.filter((p) => leads.some((l) => l.assigned_to === p.id)) : [];

    clear(body).append(
      h('div', { class: 'stats-grid' },
        stat('Meetings today', number(meetingsToday.length), meetingsToday.length ? meetingsToday.map((a) => timeOf(a.scheduled_at)).join(', ') : 'none booked'),
        stat('Follow-ups due today', number(todayActs.length - meetingsToday.length), `${overdue.length} overdue`, overdue.length ? 'down' : null),
        stat('Open leads', number(open.length), `${noFollow.length} without a follow-up`, noFollow.length ? 'down' : null),
        stat('Pipeline value', money(open.reduce((t, l) => t + Number(l.est_value || 0), 0)), 'monthly value of open leads'),
        stat('Won this month', number(wonM.length), money(wonM.reduce((t, l) => t + Number(l.est_value || 0), 0))),
        stat('Win rate', conv === null ? '—' : `${conv}%`, `${closed.length} closed lead(s)`),
        stat('New this week', number(newWeek.length), 'leads added')),
      h('div', { class: 'dash-grid' },
        card(h('div', { class: 'row-between' }, h('h3', {}, `Today · ${date(today(), { weekday: 'long', day: 'numeric', month: 'short' })}`), h('button', { class: 'btn sm ghost', onclick: () => { st.view = 'agenda'; st.day = today(); drawTabs(); draw(); } }, 'Agenda →')),
          todayActs.length ? h('ul', { class: 'list' }, todayActs.map(actRow)) : h('p', { class: 'muted' }, 'Nothing scheduled today.')),
        card(h('div', { class: 'row-between' }, h('h3', {}, `Overdue (${overdue.length})`)),
          overdue.length ? h('ul', { class: 'list' }, overdue.slice(0, 12).map(actRow)) : h('p', { class: 'muted' }, 'You’re all caught up. 🎉')),
        card('Next 7 days', upcoming.length ? h('ul', { class: 'list' }, upcoming.slice(0, 12).map(actRow)) : h('p', { class: 'muted' }, 'Nothing planned for the next 7 days.')),
        card('Pipeline by stage', h('div', { class: 'sharebars' }, stageVals.map(([s, ls]) => {
          const v = ls.reduce((t, l) => t + Number(l.est_value || 0), 0);
          return h('div', { class: 'sharebar clickable', onclick: () => { st.view = 'leads'; st.stage = s; drawTabs(); draw(); } },
            h('div', { class: 'sb-top' }, h('span', {}, pill(s), ` ${ls.length} lead(s)`), h('b', {}, money(v))),
            h('div', { class: 'progress' }, h('div', { style: { width: `${(v / maxV) * 100}%` } })));
        }))),
        card('Where leads come from', bySource.length ? table([
          { key: '0', label: 'Source', render: (r) => r[0] }, { key: '1', label: 'Leads', align: 'right', render: (r) => r[1] },
          { key: '2', label: 'Won', align: 'right', render: (r) => r[2] }, { key: '3', label: 'Win %', align: 'right', sort: false, render: (r) => `${Math.round((r[2] / r[1]) * 100)}%` },
        ], bySource, { searchable: false }) : h('p', { class: 'muted' }, 'No leads yet.')),
        admin ? card('By team member', owners.length ? table([
          { key: 'n', label: 'Owner', render: (p) => p.full_name || p.email },
          { key: 'o', label: 'Open', align: 'right', render: (p) => leads.filter((l) => l.assigned_to === p.id && OPEN(l)).length },
          { key: 'd', label: 'Due today', align: 'right', render: (p) => todayActs.filter((a) => a.assigned_to === p.id).length },
          { key: 'w', label: 'Won', align: 'right', render: (p) => leads.filter((l) => l.assigned_to === p.id && l.stage === 'Won').length },
        ], owners, { searchable: false, onRow: (p) => { st.view = 'leads'; st.owner = p.id; drawTabs(); draw(); } }) : h('p', { class: 'muted' }, 'Assign leads to employees to see this.')) : null),
      noFollow.length ? h('div', { class: 'callout' }, `${noFollow.length} open lead(s) have no next follow-up. `, h('a', { href: '#', onclick: (e) => { e.preventDefault(); st.view = 'leads'; st.date = 'fu-none'; drawTabs(); draw(); } }, 'Show them →')) : null);
  }

  // ═════════ Leads list / board ═════════
  function drawLeads() {
    const q = st.q.toLowerCase();
    const rows = leads.filter((l) => (!st.stage || l.stage === st.stage) && (!st.source || l.source === st.source) && (!st.priority || l.priority === st.priority)
      && (!st.owner || (st.owner === 'none' ? !l.assigned_to : l.assigned_to === st.owner)) && matchDate(l, st.date, st.pick)
      && (!q || [l.business, l.contact, l.phone, l.email, l.city, l.notes].some((v) => String(v || '').toLowerCase().includes(q))));
    const sel = (key, label, opts) => h('select', { onchange: (e) => { st[key] = e.target.value; draw(); } }, h('option', { value: '' }, label),
      opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: st[key] === v }, l); }));
    const search = h('input', { type: 'search', placeholder: 'Search name, phone, city…', value: st.q });
    search.addEventListener('input', () => { st.q = search.value; clearTimeout(search._t); search._t = setTimeout(() => { draw(); const s = body.querySelector('input[type=search]'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); }, 250); });
    const filters = h('div', { class: 'filters' }, search,
      sel('date', 'Any date', Object.entries(DATE_FILTERS).filter(([k]) => k)),
      st.date === 'fu-date' ? h('span', { class: 'inline-form' },
        h('button', { class: 'icon-btn', onclick: () => { st.pick = addDays(st.pick, -1); draw(); }, 'aria-label': 'Previous day' }, icon('left', 16)),
        h('input', { type: 'date', value: st.pick, onchange: (e) => { st.pick = e.target.value || today(); draw(); } }),
        h('button', { class: 'icon-btn', onclick: () => { st.pick = addDays(st.pick, 1); draw(); }, 'aria-label': 'Next day' }, icon('right', 16))) : null,
      sel('stage', 'All stages', LEAD_STAGES), sel('priority', 'Any priority', LEAD_PRIORITY), sel('source', 'Any source', LEAD_SOURCES),
      admin ? sel('owner', 'Everyone', [['none', 'Unassigned'], ...people.map((p) => [p.id, p.full_name || p.email])]) : null,
      (st.stage || st.source || st.priority || st.owner || st.date || st.q) ? h('button', { class: 'btn sm ghost', onclick: () => { Object.assign(st, { stage: '', source: '', priority: '', owner: '', date: '', q: '' }); draw(); } }, 'Clear filters') : null);
    clear(body).append(h('div', { class: 'toolbar' }, filters,
      h('div', { class: 'seg' }, ['board', 'list'].map((v) => h('button', { class: st.layout === v ? 'on' : '', onclick: () => { st.layout = v; localStorage.setItem('gt-crm-layout', v); draw(); } }, v === 'board' ? 'Board' : 'List')))),
      h('p', { class: 'muted small' }, `${rows.length} lead(s) · ${money(rows.filter(OPEN).reduce((t, l) => t + Number(l.est_value || 0), 0))} open value`));
    if (st.layout === 'list') {
      body.append(table([
        { key: 'business', label: 'Lead', render: (l) => h('div', {}, h('strong', {}, l.business), h('div', { class: 'muted small' }, [l.contact, l.city].filter(Boolean).join(' · '))) },
        { key: 'stage', label: 'Stage', render: (l) => pill(l.stage) },
        { key: 'priority', label: 'Priority', render: (l) => pill(l.priority) },
        { key: 'next_follow_up', label: 'Next follow-up', render: (l) => followCell(l) },
        { key: 'est_value', label: 'Value', align: 'right', render: (l) => money(l.est_value) },
        admin ? { key: 'assigned_to', label: 'Owner', text: (l) => pname(l.assigned_to), render: (l) => l.assigned_to ? pname(l.assigned_to) : h('span', { class: 'muted' }, 'Unassigned') } : null,
        { key: 'source', label: 'Source' },
      ].filter(Boolean), rows, { onRow: openLead, searchable: false, emptyText: 'No leads match these filters.' }));
      return;
    }
    const boardEl = h('div', { class: 'board' });
    for (const stg of LEAD_STAGES) {
      const items = rows.filter((l) => l.stage === stg);
      const col = h('div', { class: 'board-col' },
        h('div', { class: 'board-head' }, pill(stg), h('span', { class: 'muted small' }, `${items.length} · ${money(items.reduce((t, l) => t + Number(l.est_value || 0), 0))}`)),
        items.map((l) => h('div', { class: 'board-card', draggable: 'true', onclick: () => openLead(l),
          ondragstart: (e) => { e.dataTransfer.setData('text/plain', l.id); } },
          h('div', { class: 'row-between' }, h('strong', {}, l.business), pill(l.priority)),
          h('div', { class: 'muted small' }, [l.interested_in, l.source].filter(Boolean).join(' · ')),
          h('div', { class: 'card-meta' }, h('b', {}, money(l.est_value)), followCell(l)),
          admin && l.assigned_to ? h('div', { class: 'muted small' }, '👤 ', pname(l.assigned_to)) : null)));
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', async (e) => {
        e.preventDefault(); col.classList.remove('over');
        const l = leadById(e.dataTransfer.getData('text/plain'));
        if (l && l.stage !== stg) await changeStage(l, stg);
      });
      boardEl.append(col);
    }
    body.append(boardEl);
  }
  function followCell(l) {
    if (!l.next_follow_up) return OPEN(l) ? h('span', { class: 'muted small' }, 'No follow-up') : h('span', { class: 'muted' }, '—');
    const n = daysFromToday(l.next_follow_up);
    return h('span', { class: n < 0 && OPEN(l) ? 'late' : n === 0 ? 'soon' : '' }, n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : date(l.next_follow_up, { day: 'numeric', month: 'short' }), n < 0 && OPEN(l) ? ` · ${-n}d late` : '');
  }

  // ═════════ Day by day agenda ═════════
  function drawAgenda() {
    const day = st.day;
    const owner = st.owner;
    const items = acts.filter((a) => a.scheduled_at && dayOf(a.scheduled_at) === day && (!owner || a.assigned_to === owner)).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    const leadsDue = leads.filter((l) => l.next_follow_up === day && OPEN(l) && !items.some((a) => a.lead_id === l.id) && (!owner || l.assigned_to === owner));
    const isToday = day === today();
    const overdue = isToday ? acts.filter((a) => !a.done && a.scheduled_at && dayOf(a.scheduled_at) < day && (!owner || a.assigned_to === owner)) : [];
    const picker = h('input', { type: 'date', value: day, onchange: (e) => { st.day = e.target.value || today(); draw(); } });
    const weekStrip = h('div', { class: 'week-strip' }, Array.from({ length: 7 }, (_, i) => {
      const d = addDays(day, i - 3);
      const n = acts.filter((a) => a.scheduled_at && !a.done && dayOf(a.scheduled_at) === d && (!owner || a.assigned_to === owner)).length;
      const dd = new Date(d + 'T00:00:00');
      return h('button', { class: `wday ${d === day ? 'on' : ''} ${d === today() ? 'today' : ''}`, onclick: () => { st.day = d; draw(); } },
        h('span', { class: 'small' }, dd.toLocaleDateString('en-IN', { weekday: 'short' })), h('strong', {}, dd.getDate()), n ? h('span', { class: 'dotn' }, n) : h('span', { class: 'dotn empty' }, ''));
    }));
    const row = (a) => {
      const l = leadById(a.lead_id) || {};
      return h('div', { class: `agenda-item ${a.done ? 'done' : ''}` },
        h('div', { class: 'agenda-time' }, a.scheduled_at ? timeOf(a.scheduled_at) : ''),
        h('div', { class: 'agenda-body', onclick: () => l.id && openLead(l) },
          h('div', {}, h('strong', {}, `${KIND_ICON[a.kind] || ''} ${a.kind}`), ' · ', h('span', {}, l.business || 'Lead'), l.priority ? [' ', pill(l.priority)] : null),
          h('div', { class: 'muted small' }, [a.title, a.location, l.contact, l.phone, admin && a.assigned_to ? '👤 ' + pname(a.assigned_to) : null].filter(Boolean).join(' · ')),
          a.done && a.outcome ? h('div', { class: 'quote' }, a.outcome) : null),
        h('div', { class: 'inline-actions' },
          l.phone ? h('a', { class: 'icon-btn', href: `tel:${l.phone}`, 'aria-label': 'Call' }, icon('phone', 16)) : null,
          waLink(l.phone) ? h('a', { class: 'icon-btn', href: waLink(l.phone, `Hello ${l.contact || ''}, `), target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp' }, icon('whatsapp', 16)) : null,
          a.done ? pill('Done') : h('button', { class: 'btn sm primary', onclick: () => markDone(a) }, '✓ Done')));
    };
    clear(body).append(
      h('div', { class: 'toolbar' },
        h('div', { class: 'month-nav' },
          h('button', { class: 'icon-btn', 'aria-label': 'Previous day', onclick: () => { st.day = addDays(day, -1); draw(); } }, icon('left')),
          h('strong', { class: 'month-label' }, new Date(day + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })),
          h('button', { class: 'icon-btn', 'aria-label': 'Next day', onclick: () => { st.day = addDays(day, 1); draw(); } }, icon('right')),
          h('button', { class: 'btn ghost sm', onclick: () => { st.day = today(); draw(); } }, 'Today'), picker),
        h('div', { class: 'filters' },
          admin ? h('select', { onchange: (e) => { st.owner = e.target.value; draw(); } }, h('option', { value: '' }, 'Everyone'), people.map((p) => h('option', { value: p.id, selected: st.owner === p.id }, p.full_name || p.email))) : null,
          h('button', { class: 'btn sm', onclick: () => scheduleActivity(null, day) }, icon('plus', 15), 'Schedule'))),
      weekStrip,
      overdue.length ? card(`Overdue from earlier (${overdue.length})`, h('div', { class: 'agenda' }, overdue.map(row))) : null,
      card(`${items.length} scheduled${leadsDue.length ? ` · ${leadsDue.length} lead follow-up(s)` : ''}`,
        items.length || leadsDue.length ? h('div', { class: 'agenda' }, items.map(row),
          leadsDue.map((l) => h('div', { class: 'agenda-item' }, h('div', { class: 'agenda-time' }, 'Any time'),
            h('div', { class: 'agenda-body', onclick: () => openLead(l) }, h('div', {}, h('strong', {}, '⏰ Follow up'), ' · ', l.business, ' ', pill(l.priority)), h('div', { class: 'muted small' }, [l.contact, l.phone].filter(Boolean).join(' · '))),
            h('div', { class: 'inline-actions' }, h('button', { class: 'btn sm', onclick: () => openLead(l) }, 'Open')))))
          : h('p', { class: 'muted' }, 'Nothing scheduled on this day.')));
  }

  function draw() {
    if (st.view === 'quotes') {
      if (!quotesReady) { clear(body).append(h('p', { class: 'callout' }, 'Quotations need a quick database update: run 005_quotes_ads.sql in Supabase → SQL Editor, then reload.')); return; }
      return quotesView(body, { leads: leads.filter(OPEN), quotes, reload: load, admin, pname });
    }
    if (st.view === 'leads') drawLeads(); else if (st.view === 'agenda') drawAgenda(); else drawDashboard();
  }

  // ═════════ Actions ═════════
  async function changeStage(l, stage) {
    const patch = { stage };
    if (stage === 'Won') patch.won_at = new Date().toISOString();
    if (stage === 'Lost') {
      const reason = await askText('Why was this lead lost?', 'e.g. budget too low, chose another agency, no response');
      if (reason === null) return;
      patch.lost_reason = reason;
    }
    try {
      await update('gt_leads', l.id, patch); Object.assign(l, patch);
      await insert('gt_lead_activities', { lead_id: l.id, kind: 'Note', title: `Stage → ${stage}${patch.lost_reason ? ` (${patch.lost_reason})` : ''}`, done: true, done_at: new Date().toISOString(), created_by: me(), assigned_to: l.assigned_to });
      toast(`Moved to ${stage}`); load();
    } catch (e) { toast(friendlyError(e), 'error'); }
  }
  function askText(title, placeholder) {
    return new Promise((resolve) => {
      const ta = h('textarea', { rows: 3, placeholder });
      let done = false;
      const close = modal(title, h('div', {}, ta, h('div', { class: 'form-actions' },
        h('button', { class: 'btn ghost', onclick: () => { done = true; resolve(null); close(); } }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: () => { done = true; resolve(ta.value.trim()); close(); } }, 'Save'))));
      void done;
    });
  }
  async function markDone(a) {
    const outcome = await askText(`${a.kind} done: what happened?`, 'e.g. Interested, wants proposal by Friday');
    if (outcome === null) return;
    try {
      await update('gt_lead_activities', a.id, { done: true, done_at: new Date().toISOString(), outcome: outcome || null });
      a.done = true;
      const l = leadById(a.lead_id);
      if (l) {
        const patch = { last_contacted_at: new Date().toISOString() };
        if (l.stage === 'New' && ['Call', 'WhatsApp', 'Email', 'Meeting'].includes(a.kind)) patch.stage = a.kind === 'Meeting' ? 'Meeting done' : 'Contacted';
        if (l.stage === 'Contacted' && a.kind === 'Meeting') patch.stage = 'Meeting done';
        await update('gt_leads', l.id, patch); Object.assign(l, patch);
        await syncFollowUp(l);
      }
      toast('Marked done ✓', 'ok');
      if (await confirmBox('Schedule the next follow-up now?', 'Schedule')) scheduleActivity(l, null); else load();
    } catch (e) { toast(friendlyError(e), 'error'); }
  }

  function scheduleActivity(lead, dayDefault) {
    let close;
    const myLeads = leads.filter(OPEN);
    const when = dayDefault ? `${dayDefault}T11:00` : (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(11, 0, 0, 0); return localInput(d); })();
    close = modal(lead ? `Schedule for ${lead.business}` : 'Schedule a call, meeting or follow-up', form([
      lead ? null : { name: 'lead_id', label: 'Lead', type: 'select', options: myLeads.map((l) => [l.id, l.business]), required: true, full: true },
      { name: 'kind', label: 'Type', type: 'select', options: ACTIVITY_KINDS.filter((k) => k !== 'Note'), required: true, default: 'Follow-up' },
      { name: 'when', label: 'Date & time', type: 'datetime-local', required: true, default: when },
      { name: 'title', label: 'What about', placeholder: 'e.g. Discuss December plan, send proposal', full: true },
      { name: 'location', label: 'Where (meetings)', placeholder: 'Office, Google Meet link, client office…', full: true },
      admin ? { name: 'assigned_to', label: 'Who', type: 'select', options: people.map((p) => [p.id, p.full_name || p.email]), default: lead?.assigned_to || me() } : null,
    ].filter(Boolean), {}, { submitLabel: 'Schedule', onSubmit: async (v) => {
      const lid = lead?.id || v.lead_id;
      const l = leadById(lid);
      const row = { lead_id: lid, kind: v.kind, scheduled_at: new Date(v.when).toISOString(), title: v.title, location: v.location,
        assigned_to: admin ? (v.assigned_to || l?.assigned_to || me()) : me(), created_by: me() };
      const saved = await insert('gt_lead_activities', row);
      acts.push(saved);
      if (l) await syncFollowUp(l);
      toast(`${v.kind} scheduled for ${date(row.scheduled_at)} ${timeOf(row.scheduled_at)}`); close(); load();
    } }));
  }

  function logActivity(lead) {
    let close;
    close = modal(`Log activity · ${lead.business}`, form([
      { name: 'kind', label: 'What did you do?', type: 'select', options: ACTIVITY_KINDS, required: true, default: 'Call' },
      { name: 'outcome', label: 'What happened / notes', type: 'textarea', rows: 4, required: true, full: true },
    ], {}, { submitLabel: 'Save', onSubmit: async (v) => {
      await insert('gt_lead_activities', { lead_id: lead.id, kind: v.kind, outcome: v.outcome, done: true, done_at: new Date().toISOString(), created_by: me(), assigned_to: lead.assigned_to || me() });
      const patch = { last_contacted_at: new Date().toISOString() };
      if (lead.stage === 'New' && v.kind !== 'Note') patch.stage = 'Contacted';
      await update('gt_leads', lead.id, patch);
      toast('Saved'); close(); load();
    } }));
  }

  // ═════════ Lead form & detail ═════════
  function editLead(l) {
    const isNew = !l.id;
    let close;
    const fields = [
      { name: 'business', label: 'Business name', required: true },
      { name: 'contact', label: 'Contact person' },
      { name: 'phone', label: 'Phone / WhatsApp', type: 'tel' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'city', label: 'City', default: 'Ahmedabad' },
      { name: 'industry', label: 'Industry' },
      { name: 'stage', label: 'Stage', type: 'select', options: LEAD_STAGES, required: true, default: 'New' },
      { name: 'priority', label: 'Priority', type: 'select', options: LEAD_PRIORITY, required: true, default: 'Warm' },
      { name: 'source', label: 'Source', type: 'select', options: LEAD_SOURCES, default: 'Instagram' },
      { name: 'interested_in', label: 'Interested in', type: 'select', options: [...SERVICES, 'Full bundle'] },
      { name: 'est_value', label: 'Est. monthly value (₹)', type: 'number', min: 0 },
      { name: 'next_follow_up', label: 'Next follow-up date', type: 'date', default: isNew ? addDays(today(), 1) : undefined },
      admin ? { name: 'assigned_to', label: 'Assigned to', type: 'select', options: people.map((p) => [p.id, `${p.full_name || p.email}${p.designation ? ' · ' + p.designation : ''}`]), emptyLabel: 'Unassigned' } : null,
      { name: 'social', label: 'Instagram / website', placeholder: '@handle or link' },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 3 },
    ].filter(Boolean);
    close = modal(isNew ? 'Add lead' : `Edit ${l.business}`, form(fields, l, {
      submitLabel: isNew ? 'Add lead' : 'Save',
      onSubmit: async (v) => {
        v.est_value = v.est_value || 0;
        if (!admin) { v.assigned_to = isNew ? me() : l.assigned_to; }
        if (v.stage === 'Won' && l.stage !== 'Won') v.won_at = new Date().toISOString();
        if (isNew) {
          const saved = await insert('gt_leads', { ...v, created_by: me() });
          if (v.next_follow_up) await insert('gt_lead_activities', { lead_id: saved.id, kind: 'Follow-up', title: 'First follow-up', scheduled_at: new Date(v.next_follow_up + 'T11:00:00').toISOString(), assigned_to: saved.assigned_to || me(), created_by: me() });
          if (v.assigned_to && v.assigned_to !== me()) toast(`Lead assigned to ${pname(v.assigned_to)}. They’ll see it in their CRM.`);
        } else {
          await update('gt_leads', l.id, v);
          if (admin && v.assigned_to !== l.assigned_to) {
            const { sb } = await import('./db.js');
            await sb.from('gt_lead_activities').update({ assigned_to: v.assigned_to }).eq('lead_id', l.id).eq('done', false);
          }
        }
        toast('Saved'); close(); load();
      },
      onDelete: isNew || !admin ? null : async () => {
        if (!(await confirmBox(`Delete ${l.business} and its history?`))) return;
        try { await remove('gt_leads', l.id); close(); load(); } catch (e) { toast(friendlyError(e), 'error'); }
      },
    }), { wide: true });
  }

  function openLead(l) {
    const mine = acts.filter((a) => a.lead_id === l.id);
    const pending = mine.filter((a) => !a.done && a.scheduled_at).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    const history = mine.filter((a) => a.done || !a.scheduled_at).sort((a, b) => (b.done_at || b.created_at).localeCompare(a.done_at || a.created_at));
    const wa = waLink(l.phone, `Hello ${l.contact || ''}, this is ${session.profile.full_name || ''} from ${AGENCY.name}. `);
    const leadQuotes = quotes.filter((q) => q.lead_id === l.id);
    let close;
    const stageSel = h('select', { onchange: async (e) => { close(); await changeStage(l, e.target.value); } }, LEAD_STAGES.map((s) => h('option', { value: s, selected: s === l.stage }, s)));
    close = modal(l.business, h('div', { class: 'lead-view' },
      h('div', { class: 'meta-row' }, pill(l.priority), h('span', {}, 'Stage '), stageSel, h('span', {}, money(l.est_value) + '/month'),
        admin ? h('span', {}, '👤 ', l.assigned_to ? pname(l.assigned_to) : 'Unassigned') : null, l.source ? h('span', {}, `via ${l.source}`) : null),
      h('div', { class: 'quick-actions' },
        l.phone ? h('a', { class: 'btn', href: `tel:${l.phone}` }, icon('phone', 16), 'Call') : null,
        wa ? h('a', { class: 'btn wa', href: wa, target: '_blank', rel: 'noopener' }, icon('whatsapp', 16), 'WhatsApp') : null,
        l.email ? h('a', { class: 'btn', href: `mailto:${l.email}` }, icon('mail', 16), 'Email') : null,
        h('button', { class: 'btn primary', onclick: () => { close(); scheduleActivity(l); } }, '⏰ Schedule'),
        h('button', { class: 'btn', onclick: () => { close(); logActivity(l); } }, '📝 Log activity'),
        quotesReady ? h('button', { class: 'btn', onclick: () => { close(); quoteEditor(null, { lead: l, type: 'Quotation', leads: leads.filter(OPEN), onDone: load }); } }, icon('quote', 16), 'Quotation') : null,
        quotesReady ? h('button', { class: 'btn', onclick: () => { close(); quoteEditor(null, { lead: l, type: 'Proposal', leads: leads.filter(OPEN), onDone: load }); } }, icon('quote', 16), 'Proposal') : null,
        h('button', { class: 'btn ghost', onclick: () => { close(); editLead(l); } }, icon('edit', 16), 'Edit'),
        admin && l.stage !== 'Won' ? h('button', { class: 'btn ghost', onclick: async () => {
          if (!(await confirmBox(`Create a client from “${l.business}” and mark this lead as Won?`, 'Convert'))) return;
          try {
            const c = await convertLeadToClient(l);
            close(); toast('Client created'); location.hash = `#/clients/${c.id}`;
          } catch (e) { toast(friendlyError(e), 'error'); }
        } }, '★ Convert to client') : null),
      leadQuotes.length ? h('div', { class: 'lead-quotes' }, h('h4', {}, `Quotations & proposals (${leadQuotes.length})`),
        h('ul', { class: 'list' }, leadQuotes.map((q) => h('li', { class: 'clickable', onclick: () => { close(); quotePreview(q, { leads: leads.filter(OPEN), onDone: load }); } },
          h('div', {}, h('strong', {}, `${q.doc_type} ${q.quote_no}`), h('div', { class: 'muted small' }, `${date(q.issue_date)}${q.title ? ' · ' + q.title : ''}`)),
          h('div', { class: 'inline-actions' }, h('strong', {}, money(q.amount)), pill(quoteState(q))))))) : null,
      h('div', { class: 'two-col' },
        h('div', {},
          h('h4', {}, 'Details'),
          h('ul', { class: 'list plain' }, [['Contact', l.contact], ['Phone', l.phone], ['Email', l.email], ['City', l.city], ['Industry', l.industry], ['Interested in', l.interested_in],
            ['Instagram / web', l.social], ['Added', date(l.created_at)], ['Last contacted', l.last_contacted_at ? timeAgo(l.last_contacted_at) : 'Never'], ['Lost reason', l.lost_reason]]
            .filter(([, v]) => v).map(([k, v]) => h('li', {}, h('span', { class: 'muted' }, k), h('strong', {}, v)))),
          l.notes ? h('div', { class: 'quote pre' }, l.notes) : null),
        h('div', {},
          h('h4', {}, `Coming up (${pending.length})`),
          pending.length ? h('ul', { class: 'list' }, pending.map((a) => h('li', {},
            h('div', {}, h('strong', {}, `${KIND_ICON[a.kind] || ''} ${a.kind}`), h('div', { class: 'muted small' }, `${date(a.scheduled_at, { weekday: 'short', day: 'numeric', month: 'short' })} ${timeOf(a.scheduled_at)}${a.title ? ' · ' + a.title : ''}`)),
            h('button', { class: 'btn sm', onclick: () => { close(); markDone(a); } }, '✓ Done'))))
            : h('p', { class: 'muted small' }, 'Nothing scheduled. Every open lead should have a next step.'),
          h('h4', { class: 'mt' }, 'History'),
          history.length ? h('div', { class: 'timeline' }, history.map((a) => h('div', { class: 'tl-item' },
            h('div', { class: 'tl-dot' }, KIND_ICON[a.kind] || '•'),
            h('div', {}, h('div', {}, h('strong', {}, a.title || a.kind), h('span', { class: 'muted small' }, ` · ${timeAgo(a.done_at || a.created_at)} · ${pname(a.created_by)}`)),
              a.outcome ? h('div', { class: 'small pre' }, a.outcome) : null))))
            : h('p', { class: 'muted small' }, 'No activity yet.')))), { wide: true });
  }

  drawTabs();
  load();
}
