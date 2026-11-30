import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { SUPABASE_URL, SUPABASE_KEY, IS_CONFIGURED } from './config.js';
import { isAdmin } from './state.js';

export const sb = createClient(IS_CONFIGURED ? SUPABASE_URL : 'https://not-configured.supabase.co', IS_CONFIGURED ? SUPABASE_KEY : 'not-configured', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'gt-portal-auth' },
});

function check({ data, error }) { if (error) throw error; return data; }

export async function list(table, { eq = {}, order = 'created_at', asc = false, select = '*', gte, lte, limit } = {}) {
  let q = sb.from(table).select(select);
  for (const [k, v] of Object.entries(eq)) if (v !== undefined && v !== null && v !== '') q = q.eq(k, v);
  if (gte) q = q.gte(gte[0], gte[1]);
  if (lte) q = q.lte(lte[0], lte[1]);
  if (order) q = q.order(order, { ascending: asc, nullsFirst: false });
  if (limit) q = q.limit(limit);
  return check(await q);
}
export async function one(table, id) { return check(await sb.from(table).select('*').eq('id', id).maybeSingle()); }
export async function insert(table, row) { return check(await sb.from(table).insert(row).select().single()); }
export async function update(table, id, row, key = 'id') { return check(await sb.from(table).update(row).eq(key, id).select().maybeSingle()); }
export async function remove(table, id, key = 'id') { return check(await sb.from(table).delete().eq(key, id)); }
export async function rpc(fn, args) { return check(await sb.rpc(fn, args)); }

// Small cache of client names for dropdowns / labels (staff only).
// Admins read the full table; employees get only their assigned clients, without fees.
let clientCache = null;
export async function clients(force = false) {
  if (!clientCache || force) {
    clientCache = isAdmin() ? await list('gt_clients', { order: 'name', asc: true }) : (await rpc('gt_team_clients', {})) || [];
  }
  return clientCache;
}
export function forgetClients() { clientCache = null; teamCache = null; }

// Staff directory (admins + employees) for "assign to" dropdowns
let teamCache = null;
export async function team(force = false) {
  if (!teamCache || force) teamCache = (await list('gt_profiles', { order: 'full_name', asc: true })).filter((p) => ['admin', 'employee'].includes(p.role));
  return teamCache;
}
export async function teamOptions() { return (await team()).map((p) => [p.id, p.full_name || p.email]); }
export async function clientOptions() { return (await clients()).map((c) => [c.id, c.name]); }
export async function clientName(id) { return (await clients()).find((c) => c.id === id)?.name || '—'; }

// Agency details for invoices and payslips (one row, id = 1)
let settingsCache = null;
export async function settings(force = false) {
  if (!settingsCache || force) settingsCache = (await one('gt_settings', 1)) || {};
  return settingsCache;
}
