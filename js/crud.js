import { h, clear, icon, modal, form, toast, confirmBox, table, csvDownload, friendlyError, loading } from './ui.js';
import { list, insert, update, remove, clientOptions, clients, forgetClients } from './db.js';
import { pageHead } from './shared.js';
import { isAdmin } from './state.js';

/*
 Generic list + add/edit page.
 cfg = {
   title, sub, table, newLabel, order, asc,
   fields: async (ctx) => [...form fields],
   columns: (ctx) => [...table columns],
   filters: [{ key, label, options }],     // dropdown filters on a column
   clientScoped: true,                     // adds a client filter / fixed client
   fixedClient: uuid,                      // embedded on a client page
   embedded: true,                         // no page header
   defaults: {}, beforeSave(v, row), afterSave(), extraActions(row, reload) -> nodes in edit modal
   rowFilter(row) -> bool, exportName
 }
*/
export async function crudPage(root, cfg) {
  const st = { filters: {}, rows: [] };
  if (cfg.fixedClient) st.filters.client_id = cfg.fixedClient;
  const opts = cfg.clientScoped ? await clientOptions() : [];
  const names = cfg.clientScoped ? Object.fromEntries((await clients()).map((c) => [c.id, c.name])) : {};
  const ctx = { opts, names, reload: () => load() };
  const body = h('div');
  const addBtn = h('button', { class: `btn primary ${cfg.embedded ? 'sm' : ''}`, onclick: () => edit({ ...(cfg.defaults || {}), client_id: st.filters.client_id || cfg.defaults?.client_id }) },
    icon('plus', 16), cfg.newLabel || 'Add');
  if (cfg.embedded) root.append(h('div', { class: 'embed-head' }, h('h3', {}, cfg.title), cfg.noAdd ? null : addBtn), body);
  else root.append(pageHead(cfg.title, cfg.sub,
    h('button', { class: 'btn ghost', onclick: () => exportCsv() }, icon('download', 16), 'Export'), cfg.noAdd ? null : addBtn), body);

  async function load() {
    clear(body).append(loading());
    try { st.rows = await list(cfg.table, { eq: st.filters, order: cfg.order || 'created_at', asc: cfg.asc ?? false }); }
    catch (e) { clear(body).append(h('p', { class: 'form-error' }, friendlyError(e))); return; }
    draw();
  }

  function draw() {
    clear(body);
    const filterBar = [];
    if (cfg.clientScoped && !cfg.fixedClient) {
      filterBar.push(h('select', { onchange: (e) => { st.filters.client_id = e.target.value; load(); } },
        h('option', { value: '' }, 'All clients'), opts.map(([v, l]) => h('option', { value: v, selected: st.filters.client_id === v }, l))));
    }
    if (cfg.mineToggle) {
      filterBar.push(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.filters[cfg.mineToggle.key],
        onchange: (e) => { st.filters[cfg.mineToggle.key] = e.target.checked ? cfg.mineToggle.value : ''; load(); } }), h('span', {}, cfg.mineToggle.label)));
    }
    for (const f of cfg.filters || []) {
      filterBar.push(h('select', { onchange: (e) => { st.filters[f.key] = e.target.value; load(); } },
        h('option', { value: '' }, f.label), f.options.map((o) => h('option', { value: o, selected: st.filters[f.key] === o }, o))));
    }
    if (filterBar.length && !cfg.embedded) body.append(h('div', { class: 'toolbar' }, h('div', { class: 'filters' }, filterBar)));
    const top = cfg.topView ? cfg.topView(st.rows, ctx, edit) : null;
    if (top) body.append(top);
    const rows = cfg.rowFilter ? st.rows.filter(cfg.rowFilter) : st.rows;
    const custom = cfg.customView ? cfg.customView(rows, ctx, edit) : null;
    if (custom) body.append(custom);
    else body.append(table(cfg.columns(ctx), rows, { onRow: cfg.onRow || edit, searchable: !cfg.embedded, emptyText: cfg.emptyText || 'Nothing here yet. Click “' + (cfg.newLabel || 'Add') + '” to start.' }));
  }

  async function edit(row) {
    if (cfg.editor) return cfg.editor(row, load);
    const isNew = !row?.id;
    let close;
    const fields = await cfg.fields(ctx, row);
    const f = form(fields, row || {}, {
      submitLabel: isNew ? (cfg.newLabel || 'Add') : 'Save changes',
      onSubmit: async (v) => {
        if (cfg.fixedClient && !('client_id' in v)) v.client_id = cfg.fixedClient;
        if (cfg.beforeSave) v = (await cfg.beforeSave(v, row)) || v;
        if (isNew) await insert(cfg.table, v); else await update(cfg.table, row.id, v);
        if (cfg.table === 'gt_clients') forgetClients();
        toast(isNew ? 'Added' : 'Saved');
        close(); await load(); cfg.afterSave?.();
      },
      onDelete: isNew || (cfg.canDelete ? !cfg.canDelete(row) : !isAdmin()) ? null : async () => {
        if (!(await confirmBox(cfg.deleteText || 'Delete this item? This cannot be undone.'))) return;
        try { await remove(cfg.table, row.id); if (cfg.table === 'gt_clients') forgetClients(); toast('Deleted'); close(); load(); }
        catch (e) { toast(friendlyError(e), 'error'); }
      },
    });
    const extra = !isNew && cfg.extraActions ? cfg.extraActions(row, () => { close(); load(); }) : null;
    close = modal(isNew ? (cfg.newLabel || 'Add') : (cfg.editTitle ? cfg.editTitle(row) : 'Edit'),
      h('div', {}, extra ? h('div', { class: 'quick-actions' }, extra) : null, f, !isNew && cfg.below ? cfg.below(row) : null), { wide: fields.length > 6 });
  }

  function exportCsv() {
    const cols = cfg.columns(ctx);
    csvDownload(`${cfg.exportName || cfg.table.replace('gt_', '')}.csv`, st.rows.map((r) => {
      const o = {};
      for (const c of cols) o[c.label] = c.text ? c.text(r) : r[c.key];
      return o;
    }));
  }

  await load();
  return { reload: load, edit };
}
