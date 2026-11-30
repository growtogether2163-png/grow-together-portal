import { h, clear, icon, pill, modal, form, toast, confirmBox, iso, today, date, table, csvDownload, friendlyError, safeUrl, loading } from './ui.js';
import { list, insert, update, remove, rpc, clientOptions, clients, teamOptions } from './db.js';
import { PLATFORMS, FORMATS, POST_STATUS } from './config.js';
import { session, isAdmin, isStaff } from './state.js';
import { comments, pageHead } from './shared.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export async function calendarPage(root, params = {}) {
  const admin = isStaff(); // admins and employees plan content; clients review it
  const st = {
    month: params.month ? new Date(params.month + '-01T00:00:00') : new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    client: params.client || (admin ? '' : session.profile.client_id),
    platform: '', mine: false, view: localStorage.getItem('gt-cal-view') || 'month', posts: [],
  };
  const opts = admin ? await clientOptions() : [];
  const people = admin ? await teamOptions() : [];
  const body = h('div');
  const head = pageHead('Content calendar',
    admin ? 'Plan, design and get client approval on every post.' : 'Review your upcoming posts. Approve them or ask for changes.',
    admin ? h('button', { class: 'btn primary', onclick: () => editPost({ publish_date: today(), client_id: st.client || undefined }) }, icon('plus', 16), 'Add post') : null);
  root.append(head, body);

  async function load() {
    clear(body).append(loading());
    const start = new Date(st.month), end = new Date(st.month.getFullYear(), st.month.getMonth() + 1, 0);
    try {
      st.posts = await list('gt_posts', { eq: { client_id: st.client, platform: st.platform, assignee_id: st.mine ? session.user.id : '' },
        gte: ['publish_date', iso(start)], lte: ['publish_date', iso(end)], order: 'publish_date', asc: true });
    } catch (e) { clear(body).append(h('p', { class: 'form-error' }, friendlyError(e))); return; }
    draw();
  }

  function toolbar() {
    const label = st.month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const shift = (n) => { st.month = new Date(st.month.getFullYear(), st.month.getMonth() + n, 1); load(); };
    const counts = POST_STATUS.map((s) => [s, st.posts.filter((p) => p.status === s).length]).filter(([, n]) => n);
    const waiting = st.posts.filter((p) => p.status === 'Awaiting approval').length;
    return h('div', { class: 'toolbar' },
      h('div', { class: 'month-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('left')),
        h('strong', { class: 'month-label' }, label),
        h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('right')),
        h('button', { class: 'btn ghost sm', onclick: () => { st.month = new Date(new Date().getFullYear(), new Date().getMonth(), 1); load(); } }, 'Today')),
      h('div', { class: 'filters' },
        admin ? h('select', { onchange: (e) => { st.client = e.target.value; load(); } },
          h('option', { value: '' }, 'All clients'), opts.map(([v, l]) => h('option', { value: v, selected: st.client === v }, l))) : null,
        h('select', { onchange: (e) => { st.platform = e.target.value; load(); } },
          h('option', { value: '' }, 'All platforms'), PLATFORMS.map((p) => h('option', { value: p, selected: st.platform === p }, p))),
        admin ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.mine, onchange: (e) => { st.mine = e.target.checked; load(); } }), h('span', {}, 'Only mine')) : null,
        h('div', { class: 'seg' }, ['month', 'list'].map((v) => h('button', { class: st.view === v ? 'on' : '', onclick: () => { st.view = v; localStorage.setItem('gt-cal-view', v); draw(); } }, v === 'month' ? 'Month' : 'List'))),
        h('button', { class: 'btn ghost sm', title: 'Download as CSV', onclick: () => exportCsv() }, icon('download', 15), 'Export')),
      h('div', { class: 'legend' },
        counts.length ? counts.map(([s, n]) => h('span', { class: 'legend-item' }, pill(s), ' ', n)) : h('span', { class: 'muted small' }, 'No posts planned this month.'),
        admin && st.client && st.posts.some((p) => p.status === 'In design')
          ? h('button', { class: 'btn sm', onclick: sendForApproval }, 'Send designed posts for approval') : null,
        !admin && waiting ? h('span', { class: 'callout' }, `${waiting} post${waiting > 1 ? 's' : ''} waiting for your approval`) : null));
  }

  async function sendForApproval() {
    const ids = st.posts.filter((p) => p.status === 'In design').map((p) => p.id);
    try {
      for (const id of ids) await update('gt_posts', id, { status: 'Awaiting approval' });
      toast(`${ids.length} post(s) sent to the client for approval`);
      load();
    } catch (e) { toast(friendlyError(e), 'error'); }
  }

  async function exportCsv() {
    const names = Object.fromEntries((admin ? await clients() : [session.client]).filter(Boolean).map((c) => [c.id, c.name]));
    csvDownload(`content-calendar-${iso(st.month).slice(0, 7)}.csv`, st.posts.map((p) => ({
      Date: p.publish_date, Time: p.publish_time?.slice(0, 5) || '', Client: names[p.client_id] || '', Platform: p.platform,
      Format: p.format, Title: p.title, Caption: p.caption || '', Hashtags: p.hashtags || '', Status: p.status, 'Client feedback': p.client_feedback || '',
    })));
  }

  function chip(p, names) {
    return h('button', { class: `chip status-${p.status.toLowerCase().replace(/\s+/g, '-')}`, onclick: (e) => { e.stopPropagation(); openPost(p); }, title: `${p.title} · ${p.status}` },
      h('span', { class: 'chip-fmt' }, p.format === 'Reel' ? '▶' : p.format === 'Carousel' ? '❐' : p.format === 'Story' ? '◔' : '■'),
      h('span', { class: 'chip-text' }, admin && !st.client && names[p.client_id] ? `${names[p.client_id]}: ${p.title}` : p.title));
  }

  async function draw() {
    const names = admin ? Object.fromEntries((await clients()).map((c) => [c.id, c.name])) : {};
    clear(body).append(toolbar());
    if (st.view === 'list') {
      body.append(table([
        { key: 'publish_date', label: 'Date', render: (p) => date(p.publish_date, { day: '2-digit', month: 'short', weekday: 'short' }) },
        admin ? { key: 'client_id', label: 'Client', text: (p) => names[p.client_id], render: (p) => names[p.client_id] || '—' } : null,
        { key: 'title', label: 'Post' },
        { key: 'platform', label: 'Platform' },
        { key: 'format', label: 'Format' },
        { key: 'status', label: 'Status', render: (p) => pill(p.status) },
      ].filter(Boolean), st.posts, { onRow: openPost, emptyText: 'No posts this month.' }));
      return;
    }
    const first = new Date(st.month), offset = (first.getDay() + 6) % 7;
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const grid = h('div', { class: 'cal-grid' }, WEEKDAYS.map((d) => h('div', { class: 'cal-wd' }, d)));
    for (let i = 0; i < offset; i++) grid.append(h('div', { class: 'cal-day out' }));
    const t = today();
    for (let d = 1; d <= days; d++) {
      const ds = iso(new Date(first.getFullYear(), first.getMonth(), d));
      const dayPosts = st.posts.filter((p) => p.publish_date === ds);
      grid.append(h('div', { class: `cal-day ${ds === t ? 'today' : ''} ${admin ? 'can-add' : ''}`,
        onclick: admin ? () => editPost({ publish_date: ds, client_id: st.client || undefined }) : null },
        h('div', { class: 'cal-num' }, d, admin ? h('span', { class: 'cal-add' }, '+') : null),
        dayPosts.map((p) => chip(p, names))));
    }
    const trailing = (7 - ((offset + days) % 7)) % 7;
    for (let i = 0; i < trailing; i++) grid.append(h('div', { class: 'cal-day out' }));
    body.append(h('div', { class: 'cal-scroll' }, grid));
  }

  function openPost(p) {
    if (admin) return editPost(p);
    const media = safeUrl(p.media_url), live = safeUrl(p.post_url);
    const fb = h('textarea', { rows: 3, placeholder: 'What should we change? (optional when approving)' });
    fb.value = p.client_feedback || '';
    const canReview = ['Awaiting approval', 'Changes requested', 'Approved'].includes(p.status);
    const decide = async (decision) => {
      if (decision === 'Changes requested' && !fb.value.trim()) { toast('Please tell us what to change', 'error'); fb.focus(); return; }
      try { await rpc('gt_review_post', { p_post: p.id, p_decision: decision, p_feedback: fb.value }); toast(decision === 'Approved' ? 'Approved, thank you!' : 'Sent to the team'); close(); load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    };
    const close = modal(p.title, h('div', { class: 'post-view' },
      h('div', { class: 'meta-row' }, pill(p.status), h('span', {}, `${p.platform} · ${p.format}`),
        h('span', {}, date(p.publish_date, { weekday: 'long', day: 'numeric', month: 'long' }) + (p.publish_time ? ` · ${p.publish_time.slice(0, 5)}` : ''))),
      p.caption ? h('div', { class: 'caption' }, h('h4', {}, 'Caption'), h('p', { class: 'pre' }, p.caption)) : null,
      p.hashtags ? h('p', { class: 'hashtags' }, p.hashtags) : null,
      media ? h('a', { class: 'btn ghost', href: media, target: '_blank', rel: 'noopener' }, icon('link', 16), 'View design / media') : null,
      live ? h('a', { class: 'btn ghost', href: live, target: '_blank', rel: 'noopener' }, icon('link', 16), 'View live post') : null,
      canReview ? h('div', { class: 'review' }, h('h4', {}, 'Your decision'), fb,
        h('div', { class: 'form-actions' },
          h('button', { class: 'btn warn', onclick: () => decide('Changes requested') }, 'Request changes'),
          h('button', { class: 'btn primary', onclick: () => decide('Approved') }, 'Approve'))) : null,
      comments('post', p.id, p.client_id)), { wide: true });
  }

  async function editPost(p) {
    const isNew = !p.id;
    const fields = [
      { name: 'client_id', label: 'Client', type: 'select', options: opts, required: true },
      { name: 'title', label: 'Post title / idea', required: true, full: true, placeholder: 'e.g. 3 reasons your ads are not converting' },
      { name: 'publish_date', label: 'Date', type: 'date', required: true },
      { name: 'publish_time', label: 'Time', type: 'time' },
      { name: 'platform', label: 'Platform', type: 'select', options: PLATFORMS, required: true, default: 'Instagram' },
      { name: 'format', label: 'Format', type: 'select', options: FORMATS, required: true, default: 'Reel' },
      { name: 'status', label: 'Status', type: 'select', options: POST_STATUS, required: true, default: 'Idea',
        help: 'Clients can’t see “Idea” posts. Set “Awaiting approval” to ask them.' },
      { name: 'assignee_id', label: 'Assigned to', type: 'select', options: people, emptyLabel: 'Nobody yet', default: isAdmin() ? '' : session.user.id },
      { name: 'media_url', label: 'Design / media link', type: 'url', placeholder: 'Canva, Drive or Figma link' },
      { name: 'caption', label: 'Caption', type: 'textarea', rows: 5 },
      { name: 'hashtags', label: 'Hashtags', type: 'textarea', rows: 2 },
      { name: 'post_url', label: 'Live post link (after posting)', type: 'url', full: true },
    ];
    let close;
    const f = form(fields, p, {
      submitLabel: isNew ? 'Add post' : 'Save changes',
      onSubmit: async (v) => {
        if (isNew) await insert('gt_posts', v); else await update('gt_posts', p.id, v);
        toast(isNew ? 'Post added' : 'Saved'); close(); load();
      },
      onDelete: isNew || (!isAdmin() && !['Idea', 'In design'].includes(p.status)) ? null : async () => {
        if (!(await confirmBox('Delete this post from the calendar?'))) return;
        try { await remove('gt_posts', p.id); toast('Deleted'); close(); load(); } catch (e) { toast(friendlyError(e), 'error'); }
      },
    });
    const extra = [];
    if (!isNew && p.client_feedback) extra.push(h('div', { class: 'callout full' }, h('strong', {}, 'Client feedback: '), p.client_feedback));
    close = modal(isNew ? 'New post' : 'Edit post', h('div', {}, extra, f, !isNew ? comments('post', p.id, p.client_id) : null), { wide: true });
  }

  load();
}
