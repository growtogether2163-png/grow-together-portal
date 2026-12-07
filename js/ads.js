// Meta ads calendar: plan ad creatives per client, get client approval, track upload / go-live dates and results.
import { h, clear, icon, pill, money, number, modal, form, toast, confirmBox, iso, today, date, table, csvDownload, friendlyError, safeUrl, loading, stat } from './ui.js';
import { list, insert, update, remove, rpc, clientOptions, clients, teamOptions } from './db.js';
import { AD_STATUS, AD_OBJECTIVES, AD_FORMATS, AD_PLACEMENTS, AD_SIZES, AD_CTAS, AD_RESULT_TYPES } from './config.js';
import { session, isAdmin, isStaff } from './state.js';
import { comments, pageHead } from './shared.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FMT_ICON = { Image: '■', Video: '▶', Reel: '▶', Carousel: '❐', Story: '◔', Collection: '▦' };
const RUNNING = ['Uploaded', 'Live'];
const slug = (s) => String(s).toLowerCase().replace(/\s+/g, '-');
const isImage = (u) => /^https:\/\/\S+\.(png|jpe?g|webp|gif)(\?\S*)?$/i.test(String(u || ''));
const ratio = (size) => { const m = String(size || '').match(/^([\d.]+):([\d.]+)/); return m ? `${m[1]} / ${m[2]}` : '1 / 1'; };
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000) + 1;
export function plannedBudget(a) {
  if (Number(a.total_budget)) return Number(a.total_budget);
  if (Number(a.daily_budget)) return Number(a.daily_budget) * (a.end_date ? Math.max(1, daysBetween(a.upload_date, a.end_date)) : 30);
  return 0;
}
function adState(a) {
  if (a.status === 'Live' && a.end_date && a.end_date < today()) return 'Completed';
  return a.status;
}

// Facebook / Instagram feed-style preview of the ad
export function adPreview(a, pageName = 'Your page') {
  const img = safeUrl(a.thumbnail_url) || (isImage(a.creative_url) ? safeUrl(a.creative_url) : null);
  const link = safeUrl(a.creative_url);
  const dest = String(a.destination || '').replace(/^https?:\/\//, '').split('/')[0];
  return h('div', { class: 'adp' },
    h('div', { class: 'adp-head' }, h('span', { class: 'adp-avatar' }, (pageName || '?').slice(0, 1).toUpperCase()),
      h('div', {}, h('strong', {}, pageName || 'Your page'), h('div', { class: 'adp-sp' }, 'Sponsored · ', a.placement || 'Facebook & Instagram'))),
    a.primary_text ? h('div', { class: 'adp-text pre' }, a.primary_text) : h('div', { class: 'adp-text muted' }, 'Primary text appears here.'),
    h('div', { class: 'adp-media', style: { aspectRatio: ratio(a.creative_size) } },
      img ? h('img', { src: img, alt: a.title || 'Ad creative', loading: 'lazy', referrerpolicy: 'no-referrer' })
        : h('div', { class: 'adp-ph' }, h('span', { class: 'adp-fmt' }, FMT_ICON[a.format] || '■'), h('span', {}, `${a.format || 'Image'} · ${String(a.creative_size || '1:1').split(' ')[0]}`),
          link ? h('a', { href: link, target: '_blank', rel: 'noopener', class: 'btn sm' }, icon('link', 14), 'Open creative') : h('span', { class: 'muted small' }, 'No creative link yet'))),
    h('div', { class: 'adp-foot' },
      h('div', { class: 'adp-copy' }, dest ? h('div', { class: 'adp-dest' }, dest.toUpperCase()) : null,
        h('div', { class: 'adp-headline' }, a.headline || 'Headline'), a.description ? h('div', { class: 'adp-desc' }, a.description) : null),
      a.cta && a.cta !== 'No button' ? h('span', { class: 'adp-cta' }, a.cta) : null));
}

export async function adsPage(root, params = {}) {
  const staff = isStaff();
  const admin = isAdmin();
  const st = {
    month: params.month ? new Date(params.month + '-01T00:00:00') : new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    client: params.client || (staff ? '' : session.profile.client_id), status: '', mine: false,
    view: localStorage.getItem('gt-ads-view') || 'month', ads: [], live: [],
  };
  const opts = staff ? await clientOptions() : [];
  const people = staff ? await teamOptions() : [];
  const names = staff ? Object.fromEntries((await clients()).map((c) => [c.id, c.name])) : { [session.client?.id]: session.client?.name };
  const body = h('div');
  root.append(pageHead('Meta ads calendar',
    staff ? 'Plan ad creatives, get client approval, and track when each ad goes into Ads Manager and how it performs.' : 'Review the ads we’re preparing for you. Approve them or ask for changes.',
    staff ? h('button', { class: 'btn primary', onclick: () => editAd({ upload_date: today(), client_id: st.client || undefined }) }, icon('plus', 16), 'Add ad') : null), body);

  async function load() {
    clear(body).append(loading());
    const start = iso(st.month), end = iso(new Date(st.month.getFullYear(), st.month.getMonth() + 1, 0));
    try {
      const eq = { client_id: st.client, assignee_id: st.mine ? session.user.id : '' };
      [st.ads, st.live] = await Promise.all([
        list('gt_ads', { eq, gte: ['upload_date', start], lte: ['upload_date', end], order: 'upload_date', asc: true }),
        list('gt_ads', { eq: { ...eq, status: 'Live' }, order: 'upload_date', asc: true, limit: 200 }),
      ]);
    } catch (e) {
      clear(body).append(h('p', { class: /gt_ads|relation|schema cache/.test(e.message || '') ? 'callout' : 'form-error' },
        /gt_ads|relation|schema cache/.test(e.message || '') ? 'The ads calendar needs a quick database update: run 005_quotes_ads.sql in Supabase → SQL Editor, then reload.' : friendlyError(e)));
      return;
    }
    draw();
    if (params.ad) { const a = st.ads.find((x) => x.id === params.ad); params.ad = null; if (a) openAd(a); }
  }

  function toolbar() {
    const label = st.month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const shift = (n) => { st.month = new Date(st.month.getFullYear(), st.month.getMonth() + n, 1); load(); };
    const waiting = st.ads.filter((a) => a.status === 'Awaiting approval').length;
    return h('div', { class: 'toolbar' },
      h('div', { class: 'month-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('left')),
        h('strong', { class: 'month-label' }, label),
        h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('right')),
        h('button', { class: 'btn ghost sm', onclick: () => { st.month = new Date(new Date().getFullYear(), new Date().getMonth(), 1); load(); } }, 'Today')),
      h('div', { class: 'filters' },
        staff ? h('select', { onchange: (e) => { st.client = e.target.value; load(); } }, h('option', { value: '' }, 'All clients'), opts.map(([v, l]) => h('option', { value: v, selected: st.client === v }, l))) : null,
        h('select', { onchange: (e) => { st.status = e.target.value; draw(); } }, h('option', { value: '' }, 'Any status'), AD_STATUS.filter((s) => staff || !['Idea', 'In design'].includes(s)).map((s) => h('option', { value: s, selected: st.status === s }, s))),
        staff ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.mine, onchange: (e) => { st.mine = e.target.checked; load(); } }), h('span', {}, 'Only mine')) : null,
        h('div', { class: 'seg' }, ['month', 'list'].map((v) => h('button', { class: st.view === v ? 'on' : '', onclick: () => { st.view = v; localStorage.setItem('gt-ads-view', v); draw(); } }, v === 'month' ? 'Month' : 'List'))),
        h('button', { class: 'btn ghost sm', onclick: exportCsv }, icon('download', 15), 'Export')),
      h('div', { class: 'legend' },
        staff && st.client && st.ads.some((a) => a.status === 'In design') ? h('button', { class: 'btn sm', onclick: sendForApproval }, 'Send designed ads for approval') : null,
        !staff && waiting ? h('span', { class: 'callout' }, `${waiting} ad${waiting > 1 ? 's' : ''} waiting for your approval`) : null));
  }

  async function sendForApproval() {
    const ids = st.ads.filter((a) => a.status === 'In design').map((a) => a.id);
    try { for (const id of ids) await update('gt_ads', id, { status: 'Awaiting approval' }); toast(`${ids.length} ad(s) sent to the client for approval`); load(); }
    catch (e) { toast(friendlyError(e), 'error'); }
  }

  function exportCsv() {
    csvDownload(`meta-ads-${iso(st.month).slice(0, 7)}.csv`, st.ads.map((a) => ({
      'Upload date': a.upload_date, 'End date': a.end_date || '', Client: names[a.client_id] || '', Ad: a.title, Campaign: a.campaign || '', 'Ad set': a.ad_set || '',
      Objective: a.objective, Placement: a.placement, Format: a.format, Size: a.creative_size || '', 'Primary text': a.primary_text || '', Headline: a.headline || '',
      Description: a.description || '', CTA: a.cta || '', Destination: a.destination || '', Audience: a.audience || '', 'Daily budget': a.daily_budget ?? '', 'Total budget': a.total_budget ?? '',
      Status: adState(a), 'Creative link': a.creative_url || '', 'Meta ad ID': a.meta_ad_id || '', Spend: a.spend ?? '', Results: a.results ?? '', 'Result type': a.result_type || '',
    })));
  }

  function chip(a) {
    return h('button', { class: `chip status-${slug(adState(a))}`, onclick: (e) => { e.stopPropagation(); openAd(a); }, title: `${a.title} · ${adState(a)}` },
      h('span', { class: 'chip-fmt' }, FMT_ICON[a.format] || '■'),
      h('span', { class: 'chip-text' }, staff && !st.client && names[a.client_id] ? `${names[a.client_id]}: ${a.title}` : a.title));
  }

  function draw() {
    const ads = st.ads.filter((a) => !st.status || adState(a) === st.status);
    const month = st.ads;
    const live = st.live.filter((a) => adState(a) === 'Live');
    const spend = month.reduce((t, a) => t + Number(a.spend || 0), 0);
    clear(body).append(
      h('div', { class: 'stats-grid small' },
        stat('Ads this month', number(month.length), `${month.filter((a) => ['Approved', ...RUNNING, 'Completed'].includes(a.status)).length} approved or live`),
        stat('Live now', number(live.length), live.length ? live.slice(0, 3).map((a) => a.title).join(', ') : 'none running'),
        stat('Waiting for approval', number(month.filter((a) => a.status === 'Awaiting approval').length), `${month.filter((a) => a.status === 'Changes requested').length} need changes`, month.some((a) => a.status === 'Changes requested') ? 'down' : null),
        stat('Planned budget', money(month.reduce((t, a) => t + plannedBudget(a), 0)), spend ? `${money(spend)} spent so far` : 'daily × days, or total budget')),
      toolbar());
    if (st.view === 'list') {
      body.append(table([
        { key: 'upload_date', label: 'Upload', render: (a) => h('div', {}, date(a.upload_date, { day: '2-digit', month: 'short', weekday: 'short' }), a.end_date ? h('div', { class: 'muted small' }, `until ${date(a.end_date, { day: '2-digit', month: 'short' })}`) : null) },
        staff ? { key: 'client_id', label: 'Client', text: (a) => names[a.client_id], render: (a) => names[a.client_id] || '—' } : null,
        { key: 'title', label: 'Ad', render: (a) => h('div', {}, h('strong', {}, a.title), h('div', { class: 'muted small' }, [a.campaign, a.format, a.cta].filter(Boolean).join(' · '))) },
        { key: 'objective', label: 'Objective' },
        { key: 'budget', label: 'Budget', align: 'right', text: (a) => plannedBudget(a), render: (a) => a.daily_budget ? `${money(a.daily_budget)}/day` : (a.total_budget ? money(a.total_budget) : '—') },
        staff ? { key: 'results', label: 'Results', align: 'right', render: (a) => a.results ? `${number(a.results)} ${a.result_type || ''}` : '—' } : null,
        { key: 'status', label: 'Status', text: adState, render: (a) => pill(adState(a)) },
      ].filter(Boolean), ads, { onRow: openAd, emptyText: 'No ads planned this month.' }));
      return;
    }
    const first = new Date(st.month), offset = (first.getDay() + 6) % 7;
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const grid = h('div', { class: 'cal-grid' }, WEEKDAYS.map((d) => h('div', { class: 'cal-wd' }, d)));
    for (let i = 0; i < offset; i++) grid.append(h('div', { class: 'cal-day out' }));
    const t = today();
    for (let d = 1; d <= days; d++) {
      const ds = iso(new Date(first.getFullYear(), first.getMonth(), d));
      const running = ads.filter((a) => RUNNING.includes(a.status) && a.upload_date < ds && (a.end_date ? a.end_date >= ds : ds <= t)).length;
      grid.append(h('div', { class: `cal-day ${ds === t ? 'today' : ''} ${staff ? 'can-add' : ''}`, onclick: staff ? () => editAd({ upload_date: ds, client_id: st.client || undefined }) : null },
        h('div', { class: 'cal-num' }, d, running ? h('span', { class: 'cal-running', title: `${running} ad(s) running` }, `● ${running}`) : null, staff ? h('span', { class: 'cal-add' }, '+') : null),
        ads.filter((a) => a.upload_date === ds).map(chip)));
    }
    const trailing = (7 - ((offset + days) % 7)) % 7;
    for (let i = 0; i < trailing; i++) grid.append(h('div', { class: 'cal-day out' }));
    body.append(h('div', { class: 'cal-scroll' }, grid),
      h('p', { class: 'muted small' }, 'Ads show on their upload / go-live date. ● = ads already running that day.'));
  }

  function details(a) {
    return h('ul', { class: 'list plain' }, [
      ['Client', names[a.client_id]], ['Campaign', a.campaign], ['Ad set', a.ad_set], ['Objective', a.objective], ['Placement', a.placement],
      ['Format', [a.format, a.creative_size].filter(Boolean).join(' · ')], ['Goes live', date(a.upload_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })],
      ['Ends', a.end_date ? date(a.end_date, { weekday: 'short', day: 'numeric', month: 'short' }) : null], ['Audience', a.audience],
      ['Daily budget', a.daily_budget ? money(a.daily_budget) : null], ['Total budget', a.total_budget ? money(a.total_budget) : null],
      ['Destination', a.destination], ['Spend so far', a.spend ? money(a.spend) : null], ['Results', a.results ? `${number(a.results)} ${a.result_type || ''}` : null],
      ['Cost per result', a.spend && a.results ? money(Number(a.spend) / Number(a.results)) : null],
    ].filter(([, v]) => v).map(([k, v]) => h('li', {}, h('span', { class: 'muted' }, k), h('strong', {}, v))));
  }

  function openAd(a) {
    if (staff) return editAd(a);
    const fb = h('textarea', { rows: 3, placeholder: 'What should we change? (optional when approving)' });
    fb.value = a.client_feedback || '';
    const canReview = ['Awaiting approval', 'Changes requested', 'Approved'].includes(a.status);
    const decide = async (decision) => {
      if (decision === 'Changes requested' && !fb.value.trim()) { toast('Please tell us what to change', 'error'); fb.focus(); return; }
      try { await rpc('gt_review_ad', { p_ad: a.id, p_decision: decision, p_feedback: fb.value }); toast(decision === 'Approved' ? 'Approved, thank you!' : 'Sent to the team'); close(); load(); }
      catch (e) { toast(friendlyError(e), 'error'); }
    };
    const close = modal(a.title, h('div', { class: 'ad-view' },
      h('div', { class: 'meta-row' }, pill(adState(a)), h('span', {}, `${a.objective} · ${a.format}`), h('span', {}, `Goes live ${date(a.upload_date, { weekday: 'long', day: 'numeric', month: 'long' })}`)),
      h('div', { class: 'two-col' }, adPreview(a, names[a.client_id]), h('div', {}, details(a),
        canReview ? h('div', { class: 'review' }, h('h4', {}, 'Your decision'), fb,
          h('div', { class: 'form-actions' },
            h('button', { class: 'btn warn', onclick: () => decide('Changes requested') }, 'Request changes'),
            h('button', { class: 'btn primary', onclick: () => decide('Approved') }, 'Approve'))) : null)),
      comments('ad', a.id, a.client_id)), { wide: true });
  }

  function editAd(a) {
    const isNew = !a.id;
    const fields = [
      { name: 'client_id', label: 'Client', type: 'select', options: opts, required: true },
      { name: 'title', label: 'Ad name', required: true, placeholder: 'e.g. Diwali offer – carousel v1' },
      { name: 'upload_date', label: 'Upload / go-live date', type: 'date', required: true },
      { name: 'end_date', label: 'End date', type: 'date' },
      { name: 'status', label: 'Status', type: 'select', options: AD_STATUS, required: true, default: 'Idea', help: 'Clients can’t see “Idea” or “In design”. Set “Awaiting approval” to ask them.' },
      { name: 'assignee_id', label: 'Assigned to', type: 'select', options: people, emptyLabel: 'Nobody yet', default: admin ? '' : session.user.id },
      { name: 'campaign', label: 'Campaign', placeholder: 'e.g. Leads – December' },
      { name: 'ad_set', label: 'Ad set', placeholder: 'e.g. Ahmedabad 25–45, interests' },
      { name: 'objective', label: 'Objective', type: 'select', options: AD_OBJECTIVES, required: true, default: 'Leads' },
      { name: 'placement', label: 'Placement', type: 'select', options: AD_PLACEMENTS, required: true, default: 'Facebook & Instagram' },
      { name: 'format', label: 'Format', type: 'select', options: AD_FORMATS, required: true, default: 'Image' },
      { name: 'creative_size', label: 'Creative size', type: 'select', options: AD_SIZES, default: '4:5 (1080×1350)' },
      { name: 'creative_url', label: 'Creative link', type: 'url', placeholder: 'Canva, Drive, Figma or image link', full: true },
      { name: 'thumbnail_url', label: 'Preview image link (optional)', type: 'url', placeholder: 'Direct .jpg / .png link to show in the preview', full: true },
      { name: 'primary_text', label: 'Primary text', type: 'textarea', rows: 4, help: 'About 125 characters show before “See more”.' },
      { name: 'headline', label: 'Headline', help: 'Keep it under 40 characters.' },
      { name: 'description', label: 'Description', help: 'Optional, under 30 characters.' },
      { name: 'cta', label: 'Button (CTA)', type: 'select', options: AD_CTAS, default: 'Learn more' },
      { name: 'destination', label: 'Destination', placeholder: 'Website link, WhatsApp number, lead form…' },
      { name: 'audience', label: 'Audience', type: 'textarea', rows: 2, placeholder: 'Location, age, gender, interests, custom / lookalike audiences' },
      { name: 'daily_budget', label: 'Daily budget (₹)', type: 'number', min: 0 },
      { name: 'total_budget', label: 'Total / lifetime budget (₹)', type: 'number', min: 0 },
      { name: 'meta_ad_id', label: 'Meta ad ID (after upload)', placeholder: 'From Ads Manager' },
      { name: 'spend', label: 'Spend so far (₹)', type: 'number', min: 0 },
      { name: 'results', label: 'Results', type: 'number', min: 0 },
      { name: 'result_type', label: 'Result type', type: 'select', options: AD_RESULT_TYPES, emptyLabel: '—' },
      { name: 'notes', label: 'Internal notes', type: 'textarea', rows: 2 },
    ];
    let close;
    const previewBox = h('div', { class: 'ad-preview-side' });
    const f = form(fields, a, {
      submitLabel: isNew ? 'Add ad' : 'Save changes',
      onSubmit: async (v) => {
        if (v.end_date && v.end_date < v.upload_date) throw new Error('End date is before the upload date.');
        if (isNew) await insert('gt_ads', v); else await update('gt_ads', a.id, v);
        toast(isNew ? 'Ad added to the calendar' : 'Saved'); close(); load();
      },
      onDelete: isNew || (!admin && !['Idea', 'In design'].includes(a.status)) ? null : async () => {
        if (!(await confirmBox('Delete this ad from the calendar?'))) return;
        try { await remove('gt_ads', a.id); toast('Deleted'); close(); load(); } catch (e) { toast(friendlyError(e), 'error'); }
      },
    });
    const current = () => { const o = { ...a }; for (const el of f.querySelectorAll('[name]')) o[el.name] = el.value; return o; };
    const renderPreview = () => clear(previewBox).append(h('div', { class: 'muted small' }, 'Live preview'), adPreview(current(), names[f.querySelector('[name=client_id]')?.value] || 'Client page'));
    f.addEventListener('input', renderPreview); f.addEventListener('change', renderPreview);
    renderPreview();
    close = modal(isNew ? 'New ad' : `Edit ad · ${a.title}`, h('div', {},
      !isNew && a.client_feedback ? h('div', { class: 'callout' }, h('strong', {}, 'Client feedback: '), a.client_feedback) : null,
      h('div', { class: 'ad-edit' }, f, previewBox),
      !isNew ? comments('ad', a.id, a.client_id) : null), { wide: true });
  }

  load();
}
