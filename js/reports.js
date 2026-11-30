import { h, clear, icon, modal, form, toast, confirmBox, number, money, monthLabel, barChart, stat, empty, pill, friendlyError, loading } from './ui.js';
import { list, insert, update, remove, clientOptions, clients } from './db.js';
import { session, isAdmin, isStaff } from './state.js';
import { comments, pageHead, card } from './shared.js';

const METRICS = [
  { name: 'reach', label: 'Reach', fmt: number },
  { name: 'impressions', label: 'Impressions', fmt: number },
  { name: 'followers_gained', label: 'New followers', fmt: number },
  { name: 'engagement_rate', label: 'Engagement rate', fmt: (v) => `${Number(v || 0).toFixed(2)}%` },
  { name: 'website_visits', label: 'Website visits', fmt: number },
  { name: 'leads', label: 'Leads', fmt: number },
  { name: 'ad_spend', label: 'Ad spend', fmt: money },
  { name: 'revenue', label: 'Revenue from ads', fmt: money },
];

export async function reportsPage(root, params = {}) {
  const admin = isStaff();
  let clientId = params.client || (admin ? '' : session.profile.client_id);
  const opts = admin ? await clientOptions() : [];
  const body = h('div');
  root.append(pageHead('Reports', admin ? 'Monthly results for each client. Publish a report to show it in their portal.' : 'Your monthly results from Grow Together.',
    admin ? h('button', { class: 'btn primary', onclick: () => editReport({ client_id: clientId || undefined }) }, icon('plus', 16), 'New report') : null), body);

  async function load() {
    clear(body).append(loading());
    let rows;
    try { rows = await list('gt_reports', { eq: { client_id: clientId }, order: 'period_month', asc: false }); }
    catch (e) { clear(body).append(h('p', { class: 'form-error' }, friendlyError(e))); return; }
    const names = admin ? Object.fromEntries((await clients()).map((c) => [c.id, c.name])) : {};
    clear(body);
    if (admin) body.append(h('div', { class: 'toolbar' }, h('div', { class: 'filters' },
      h('select', { onchange: (e) => { clientId = e.target.value; load(); } },
        h('option', { value: '' }, 'All clients'), opts.map(([v, l]) => h('option', { value: v, selected: clientId === v }, l))))));
    if (!rows.length) { body.append(empty('No reports yet', admin ? 'Create the first monthly report for a client.' : 'Your first monthly report will appear here.')); return; }
    const grid = h('div', { class: 'report-cards' });
    for (const r of rows) {
      grid.append(h('button', { class: 'report-card', onclick: () => viewReport(r, rows.filter((x) => x.client_id === r.client_id)) },
        h('div', { class: 'rc-top' }, h('strong', {}, monthLabel(r.period_month)), admin ? pill(r.published ? 'Published' : 'Draft') : null),
        admin ? h('div', { class: 'muted small' }, names[r.client_id] || '') : null,
        h('div', { class: 'rc-stats' },
          h('div', {}, h('span', { class: 'muted small' }, 'Reach'), h('b', {}, number(r.reach))),
          h('div', {}, h('span', { class: 'muted small' }, 'Leads'), h('b', {}, number(r.leads))),
          h('div', {}, h('span', { class: 'muted small' }, 'Followers'), h('b', {}, '+' + number(r.followers_gained))))));
    }
    body.append(grid);
    if (admin) body.append(h('p', { class: 'muted small' }, 'Drafts are visible only to your team. Published reports show in the client’s portal.'));
  }

  function viewReport(r, history) {
    const sorted = [...history].sort((a, b) => a.period_month.localeCompare(b.period_month));
    const idx = sorted.findIndex((x) => x.id === r.id);
    const prev = idx > 0 ? sorted[idx - 1] : null;
    const last6 = sorted.slice(Math.max(0, idx - 5), idx + 1);
    const change = (k) => {
      if (!prev || !Number(prev[k])) return null;
      const pct = ((Number(r[k]) - Number(prev[k])) / Number(prev[k])) * 100;
      return `${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(0)}% vs last month`;
    };
    const cpl = Number(r.leads) ? Number(r.ad_spend) / Number(r.leads) : null;
    const roas = Number(r.ad_spend) ? Number(r.revenue) / Number(r.ad_spend) : null;
    const short = (m) => new Date(m + 'T00:00:00').toLocaleDateString('en-IN', { month: 'short' });
    const content = h('div', { class: 'report-view printable' },
      h('div', { class: 'stats-grid' },
        METRICS.map((m) => stat(m.label, m.fmt(r[m.name]), change(m.name),
          change(m.name)?.startsWith('▼') && !['ad_spend'].includes(m.name) ? 'down' : null)),
        stat('Cost per lead', cpl === null ? '—' : money(cpl)),
        stat('Return on ad spend', roas === null ? '—' : `${roas.toFixed(2)}×`)),
      last6.length > 1 ? h('div', { class: 'chart-row' },
        card('Reach, last months', barChart(last6.map((x) => ({ label: short(x.period_month), value: Number(x.reach) })))),
        card('Leads, last months', barChart(last6.map((x) => ({ label: short(x.period_month), value: Number(x.leads) })), { color: 'var(--cyan-d)' }))) : null,
      r.highlights ? card('Highlights', h('p', { class: 'pre' }, r.highlights)) : null,
      r.next_steps ? card('Plan for next month', h('p', { class: 'pre' }, r.next_steps)) : null,
      h('div', { class: 'form-actions no-print' },
        h('button', { class: 'btn ghost', onclick: () => window.print() }, icon('download', 16), 'Save as PDF / Print'),
        admin ? h('button', { class: 'btn', onclick: () => { close(); editReport(r); } }, icon('edit', 16), 'Edit report') : null),
      h('div', { class: 'no-print' }, comments('report', r.id, r.client_id)));
    const close = modal(`Report · ${monthLabel(r.period_month)}`, content, { wide: true });
  }

  function editReport(r) {
    const isNew = !r.id;
    const fields = [
      { name: 'client_id', label: 'Client', type: 'select', options: opts, required: true },
      { name: 'period_month', label: 'Month', type: 'month', required: true },
      ...METRICS.map((m) => ({ name: m.name, label: m.label + (m.fmt === money ? ' (₹)' : ''), type: 'number', step: m.name === 'engagement_rate' ? '0.01' : '1', min: 0 })),
      { name: 'highlights', label: 'Highlights (what went well)', type: 'textarea', rows: 4 },
      { name: 'next_steps', label: 'Plan for next month', type: 'textarea', rows: 4 },
      { name: 'published', label: 'Publish to the client’s portal', type: 'checkbox' },
    ];
    let close;
    const f = form(fields, r, {
      submitLabel: isNew ? 'Create report' : 'Save report',
      onSubmit: async (v) => {
        for (const m of METRICS) if (v[m.name] === null) v[m.name] = 0;
        if (isNew) await insert('gt_reports', v); else await update('gt_reports', r.id, v);
        toast('Report saved'); close(); load();
      },
      onDelete: isNew || !isAdmin() ? null : async () => {
        if (!(await confirmBox('Delete this report?'))) return;
        try { await remove('gt_reports', r.id); close(); load(); } catch (e) { toast(friendlyError(e), 'error'); }
      },
    });
    close = modal(isNew ? 'New monthly report' : 'Edit report', f, { wide: true });
  }

  load();
}
