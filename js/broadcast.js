// Bulk WhatsApp & email: pick an audience, write one message with {name} placeholders, send.
// WhatsApp "Quick send" works right away from your own WhatsApp (one tap per person).
// "WhatsApp API" and "Email" send automatically through the gt-send edge function (see the setup guide).
import { h, clear, icon, pill, date, today, toast, friendlyError, modal, confirmBox, loading, empty, table, timeAgo, csvDownload } from './ui.js';
import { sb, list, insert, clients, team, settings } from './db.js';
import { pageHead, card } from './shared.js';
import { session } from './state.js';
import { CLIENT_STATUS, LEAD_STAGES, LEAD_SOURCES, LEAD_PRIORITY, BILLING_TYPES, AGENCY } from './config.js';

const first = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const normPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '91' + d : d.length >= 11 ? d : ''; };
const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim());
export function fill(tpl, r) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => ({ name: r.name || '', first_name: first(r.name) || 'there', business: r.business || r.name || '', city: r.city || '', agency: AGENCY.name }[k] ?? m));
}
const htmlEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function emailHtml(body, s) {
  const paras = htmlEsc(body).split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`).join('');
  return `<div style="font-family:Arial,Helvetica,sans-serif;background:#f4f6fb;padding:24px"><div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">
<div style="height:6px;background:linear-gradient(90deg,#1754f8,#00c3ec)"></div><div style="padding:24px 28px;color:#0b1533;font-size:15px;line-height:1.55">
<div style="font-size:20px;font-weight:800;margin-bottom:18px">Grow <span style="color:#1754f8">Together</span></div>${paras}</div>
<div style="background:#0b1533;color:#c9d3ef;padding:14px 28px;font-size:12px"><b style="color:#00d7fc;letter-spacing:.12em">TURNING STRATEGY INTO SCALE.</b><br>${htmlEsc(s.address || '')}<br>${htmlEsc([s.phone, s.website].filter(Boolean).join(' · '))}<br>
<span style="color:#8792b0">You are receiving this because you are in touch with ${htmlEsc(s.business_name || 'Grow Together')}. Reply “unsubscribe” and we will stop.</span></div></div></div>`;
}

async function sendFn(payload) {
  const { data, error } = await sb.functions.invoke('gt-send', { body: payload });
  if (error) {
    let msg = error.message || String(error);
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* keep message */ }
    throw new Error(msg);
  }
  return data;
}

export async function broadcastPage(root) {
  const st = { tab: 'compose', source: 'clients', f: { status: 'Active', billing: '', stage: '', lsource: '', priority: '', owner: '', due: '' }, paste: '',
    channel: 'WhatsApp', method: 'quick', subject: '', body: 'Hi {first_name}, ', campaign: '', selected: new Set(), recipients: [] };
  const [s, people] = await Promise.all([settings(true), team()]);
  let status = null;
  sendFn({ action: 'status' }).then((r) => { status = r; drawSend(); }).catch((e) => { status = { error: e.message }; drawSend(); });
  root.append(pageHead('Bulk messages', 'Send one personalised message to many clients, leads or your team, by WhatsApp or email.'));
  const tabs = h('div', { class: 'seg tabs' });
  const body = h('div');
  root.append(tabs, body);
  let sendBox = h('div');

  function drawTabs() {
    clear(tabs).append(...[['compose', 'New message'], ['history', 'Sent history']].map(([k, l]) => h('button', { class: st.tab === k ? 'on' : '', onclick: () => { st.tab = k; drawTabs(); draw(); } }, l)));
  }

  async function buildRecipients() {
    let rows = [];
    if (st.source === 'clients') {
      const cl = await clients(true);
      rows = cl.filter((c) => (!st.f.status || c.status === st.f.status) && (!st.f.billing || c.billing_type === st.f.billing))
        .map((c) => ({ key: 'c' + c.id, name: c.contact_person || c.name, business: c.name, phone: c.phone, email: c.email, city: c.city, kind: 'Client' }));
    } else if (st.source === 'leads') {
      const ls = await list('gt_leads', { order: 'created_at', asc: false });
      const t = today();
      rows = ls.filter((l) => (!st.f.stage || l.stage === st.f.stage) && (!st.f.lsource || l.source === st.f.lsource) && (!st.f.priority || l.priority === st.f.priority)
        && (!st.f.owner || l.assigned_to === st.f.owner) && (st.f.stage === 'Won' || st.f.stage === 'Lost' || st.f.stage ? true : !['Won', 'Lost'].includes(l.stage))
        && (!st.f.due || (st.f.due === 'today' ? l.next_follow_up === t : st.f.due === 'overdue' ? l.next_follow_up && l.next_follow_up < t : true)))
        .map((l) => ({ key: 'l' + l.id, name: l.contact || l.business, business: l.business, phone: l.phone, email: l.email, city: l.city, kind: 'Lead' }));
    } else if (st.source === 'team') {
      rows = people.filter((p) => p.id !== session.user.id).map((p) => ({ key: 'p' + p.id, name: p.full_name || p.email, business: p.designation || '', phone: p.phone, email: p.email, kind: 'Team' }));
    } else {
      rows = st.paste.split('\n').map((line, i) => {
        const parts = line.split(/[,\t;]/).map((x) => x.trim()).filter(Boolean);
        if (!parts.length) return null;
        const email = parts.find(validEmail), phone = parts.find((x) => /\d{10}/.test(x.replace(/\D/g, '')) && !validEmail(x));
        const name = parts.find((x) => x !== email && x !== phone) || '';
        return { key: 'x' + i, name, business: name, phone, email, kind: 'Pasted' };
      }).filter(Boolean);
    }
    st.recipients = rows;
    st.selected = new Set(rows.map((r) => r.key));
  }

  const reachable = (r) => (st.channel === 'WhatsApp' ? !!normPhone(r.phone) : validEmail(r.email));
  const chosen = () => st.recipients.filter((r) => st.selected.has(r.key) && reachable(r));

  async function draw() {
    if (st.tab === 'history') return drawHistory();
    clear(body).append(loading());
    await buildRecipients();
    drawCompose();
  }

  function drawCompose() {
    const sel = (key, label, opts) => h('select', { onchange: async (e) => { st.f[key] = e.target.value; await buildRecipients(); drawCompose(); } }, h('option', { value: '' }, label),
      opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: st.f[key] === v }, l); }));
    const filterRow = st.source === 'clients' ? [sel('status', 'Any status', CLIENT_STATUS), sel('billing', 'Retainer & one-time', BILLING_TYPES)]
      : st.source === 'leads' ? [sel('stage', 'Open leads (all stages)', LEAD_STAGES), sel('lsource', 'Any source', LEAD_SOURCES), sel('priority', 'Any priority', LEAD_PRIORITY),
        sel('owner', 'Any owner', people.map((p) => [p.id, p.full_name || p.email])), sel('due', 'Any follow-up', [['today', 'Follow-up due today'], ['overdue', 'Follow-up overdue']])]
        : st.source === 'paste' ? [h('textarea', { rows: 5, placeholder: 'One person per line: name, phone, email\nRakesh Patel, 9876543210, rakesh@example.com', oninput: (e) => { st.paste = e.target.value; },
          onchange: async () => { await buildRecipients(); drawCompose(); } }, st.paste)] : [];
    const ok = st.recipients.filter(reachable);
    const listEl = h('div', { class: 'recip-list' }, st.recipients.length ? st.recipients.map((r) => h('label', { class: `recip ${reachable(r) ? '' : 'off'}` },
      h('input', { type: 'checkbox', checked: st.selected.has(r.key) && reachable(r), disabled: !reachable(r), onchange: (e) => { e.target.checked ? st.selected.add(r.key) : st.selected.delete(r.key); drawSend(); } }),
      h('span', {}, h('strong', {}, r.name || r.business || '—'), h('span', { class: 'muted small' }, ` ${r.business && r.business !== r.name ? r.business + ' · ' : ''}${st.channel === 'WhatsApp' ? (r.phone || 'no phone') : (r.email || 'no email')}`))))
      : h('p', { class: 'muted' }, 'No one matches.'));
    const msg = st.channel === 'Email'
      ? [h('div', { class: 'field' }, h('label', {}, 'Subject'), h('input', { value: st.subject, placeholder: 'e.g. Your December content plan is ready', oninput: (e) => { st.subject = e.target.value; drawPreview(); } }))] : [];
    const ta = h('textarea', { rows: 8, oninput: (e) => { st.body = e.target.value; drawPreview(); } }); ta.value = st.body;
    const prevBox = h('div', { class: 'msg-preview' });
    function drawPreview() {
      const r = chosen()[0] || { name: 'Rakesh Patel', business: 'Shree Sweets' };
      clear(prevBox).append(h('div', { class: 'muted small' }, `Preview for ${r.name || r.business}`),
        st.channel === 'Email' ? h('div', {}, h('strong', {}, fill(st.subject, r) || '(no subject)')) : null,
        h('div', { class: `bubble ${st.channel === 'WhatsApp' ? 'wa' : ''} pre` }, fill(st.body, r)));
    }
    drawPreview();
    clear(body).append(
      h('div', { class: 'bc-grid' },
        card('1 · Who gets it',
          h('div', { class: 'seg' }, [['clients', 'Clients'], ['leads', 'Leads'], ['team', 'Team'], ['paste', 'Paste a list']].map(([k, l]) => h('button', { class: st.source === k ? 'on' : '', onclick: async () => { st.source = k; await buildRecipients(); drawCompose(); } }, l))),
          h('div', { class: 'filters mt' }, filterRow),
          h('div', { class: 'row-between mt' }, h('span', { class: 'small' }, `${chosen().length} selected · ${ok.length} of ${st.recipients.length} have ${st.channel === 'WhatsApp' ? 'a phone number' : 'an email'}`),
            h('span', {}, h('button', { class: 'btn sm ghost', onclick: () => { ok.forEach((r) => st.selected.add(r.key)); drawCompose(); } }, 'All'), h('button', { class: 'btn sm ghost', onclick: () => { st.selected.clear(); drawCompose(); } }, 'None'))),
          listEl),
        card('2 · Message',
          h('div', { class: 'seg' }, ['WhatsApp', 'Email'].map((c) => h('button', { class: st.channel === c ? 'on' : '', onclick: () => { st.channel = c; if (c === 'Email' && st.method === 'quick') st.method = 'email'; if (c === 'WhatsApp') st.method = 'quick'; drawCompose(); } }, c === 'WhatsApp' ? '💬 WhatsApp' : '✉️ Email'))),
          h('div', { class: 'field mt' }, h('label', {}, 'Campaign name (for your history)'), h('input', { value: st.campaign, placeholder: 'e.g. December offer', oninput: (e) => { st.campaign = e.target.value; } })),
          msg, h('div', { class: 'field' }, h('label', {}, 'Message'), ta,
            h('div', { class: 'chips' }, ['{first_name}', '{name}', '{business}', '{city}'].map((t) => h('button', { class: 'chip-link', type: 'button', onclick: () => { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); st.body = ta.value; ta.focus(); drawPreview(); } }, '+ ' + t)))),
          prevBox),
        sendBox));
    drawSend();
  }

  function drawSend() {
    const n = chosen().length;
    const apiReady = status && !status.error;
    const methodBtns = st.channel === 'WhatsApp'
      ? [['quick', 'Quick send (your WhatsApp)'], ['api', 'Automatic (WhatsApp API)']]
      : [['email', 'Automatic (email service)']];
    if (st.channel === 'Email') st.method = 'email';
    const note = st.method === 'quick'
      ? h('p', { class: 'muted small' }, 'Opens each chat in WhatsApp with the message typed. You press send, then come back and tap Next. Works now, from your own number. Best for up to about 50 people.')
      : st.method === 'api'
        ? (apiReady && status.whatsapp ? h('p', { class: 'muted small' }, `Sends the approved template “${s.wa_template_name || 'not set'}” (language ${s.wa_template_lang || 'en'}), with {{1}} = first name. WhatsApp only allows approved templates for bulk messages; the message text above is not used.`)
          : h('p', { class: 'callout small' }, 'WhatsApp API isn’t set up yet. You need a Meta WhatsApp Business account, an approved template, and the gt-send function. See “Bulk messages setup” in the guide.'))
        : (apiReady && status.email ? h('p', { class: 'muted small' }, `Sends from ${s.email_from_name || 'Grow Together'} <${s.email_from_address || 'set the sender in Settings'}> through Brevo. Each email includes your address and an unsubscribe line.`)
          : h('p', { class: 'callout small' }, status?.error ? `Email sending isn’t available: ${status.error}` : 'Checking email setup…'));
    clear(sendBox).append(card('3 · Send',
      h('div', { class: 'seg' }, methodBtns.map(([k, l]) => h('button', { class: st.method === k ? 'on' : '', onclick: () => { st.method = k; drawSend(); } }, l))),
      note,
      h('button', { class: 'btn primary block mt', disabled: !n || (st.method === 'api' && !(apiReady && status.whatsapp)) || (st.method === 'email' && !(apiReady && status.email)), onclick: start },
        icon('send', 16), n ? `Send to ${n} ${n === 1 ? 'person' : 'people'}` : 'Choose who gets it')));
  }

  async function log(r, extra) {
    try { await insert('gt_messages', { campaign: st.campaign || null, channel: st.channel, to_name: r.name || r.business || null, to_address: st.channel === 'WhatsApp' ? normPhone(r.phone) : r.email, sent_by: session.user.id, ...extra }); }
    catch { /* logging must never block sending */ }
  }

  async function start() {
    const rs = chosen();
    if (!rs.length) return;
    if (!st.body.trim() && st.method !== 'api') { toast('Write a message first', 'error'); return; }
    if (st.channel === 'Email' && !st.subject.trim()) { toast('Add a subject', 'error'); return; }
    if (st.method === 'quick') return quickQueue(rs);
    if (!(await confirmBox(`Send to ${rs.length} ${rs.length === 1 ? 'person' : 'people'} now? This can’t be undone.`, 'Send now'))) return;
    const prog = h('div', { class: 'progress big' }, h('div', { style: { width: '0%' } }));
    const label = h('p', {}, 'Sending…');
    const close = modal('Sending', h('div', {}, label, prog));
    let sent = 0, failed = 0;
    const chunk = 20;
    for (let i = 0; i < rs.length; i += chunk) {
      const part = rs.slice(i, i + chunk);
      try {
        const res = st.method === 'email'
          ? await sendFn({ action: 'email', from: { name: s.email_from_name || 'Grow Together', email: s.email_from_address }, replyTo: s.email_reply_to || s.email,
            messages: part.map((r) => ({ to: r.email.trim(), name: r.name, subject: fill(st.subject, r), html: emailHtml(fill(st.body, r), s), text: fill(st.body, r) })) })
          : await sendFn({ action: 'whatsapp', template: s.wa_template_name, lang: s.wa_template_lang || 'en', messages: part.map((r) => ({ to: normPhone(r.phone), params: [first(r.name) || 'there'] })) });
        for (let j = 0; j < part.length; j++) {
          const ok = res?.results?.[j]?.ok;
          ok ? sent++ : failed++;
          await log(part[j], { method: st.method === 'email' ? 'Email API' : 'WhatsApp API', subject: st.channel === 'Email' ? fill(st.subject, part[j]) : null,
            body: st.method === 'api' ? `Template: ${s.wa_template_name}` : fill(st.body, part[j]), status: ok ? 'Sent' : 'Failed', error: ok ? null : String(res?.results?.[j]?.error || 'Unknown error').slice(0, 500) });
        }
      } catch (e) {
        failed += part.length;
        for (const r of part) await log(r, { method: st.method, body: fill(st.body, r), status: 'Failed', error: e.message?.slice(0, 500) });
        if (i === 0) { close(); toast(friendlyError(e), 'error'); return; }
      }
      prog.firstChild.style.width = `${Math.round(((i + part.length) / rs.length) * 100)}%`;
      label.textContent = `Sent ${sent}, failed ${failed} of ${rs.length}`;
    }
    label.textContent = `Done: ${sent} sent${failed ? `, ${failed} failed (see Sent history)` : ''}.`;
    toast(`${sent} message(s) sent`);
  }

  function quickQueue(rs) {
    let i = 0, sent = 0;
    const box = h('div');
    const close = modal(`Quick send · ${rs.length} people`, box, { wide: true });
    function step() {
      if (i >= rs.length) { clear(box).append(h('h3', {}, `All done: ${sent} sent, ${rs.length - sent} skipped`), h('button', { class: 'btn primary', onclick: close }, 'Close')); return; }
      const r = rs[i], text = fill(st.body, r), url = `https://wa.me/${normPhone(r.phone)}?text=${encodeURIComponent(text)}`;
      clear(box).append(
        h('div', { class: 'progress' }, h('div', { style: { width: `${Math.round((i / rs.length) * 100)}%` } })),
        h('p', { class: 'muted small mt' }, `${i + 1} of ${rs.length}`),
        h('h3', {}, r.name || r.business, h('span', { class: 'muted small' }, ` · ${r.phone}`)),
        h('div', { class: 'bubble wa pre' }, text),
        h('div', { class: 'form-actions' },
          h('button', { class: 'btn ghost', onclick: async () => { await log(r, { method: 'Quick send', body: text, status: 'Skipped' }); i++; step(); } }, 'Skip'),
          h('a', { class: 'btn wa', href: url, target: '_blank', rel: 'noopener', onclick: async () => {
            await log(r, { method: 'Quick send', body: text, status: 'Sent' }); sent++;
            setTimeout(() => { i++; step(); }, 400);
          } }, icon('whatsapp', 16), 'Open WhatsApp & next')));
    }
    step();
  }

  async function drawHistory() {
    clear(body).append(loading());
    const rows = await list('gt_messages', { order: 'created_at', asc: false, limit: 500 });
    clear(body).append(rows.length ? h('div', {},
      h('div', { class: 'toolbar' }, h('span', { class: 'small' }, `${rows.filter((r) => r.status === 'Sent').length} sent · ${rows.filter((r) => r.status === 'Failed').length} failed (last 500)`),
        h('button', { class: 'btn ghost sm', onclick: () => csvDownload('messages.csv', rows.map((r) => ({ When: r.created_at, Campaign: r.campaign || '', Channel: r.channel, Method: r.method || '', To: r.to_name || '', Address: r.to_address, Status: r.status, Error: r.error || '' }))) }, icon('download', 15), 'Export')),
      table([
        { key: 'created_at', label: 'When', render: (r) => timeAgo(r.created_at) },
        { key: 'campaign', label: 'Campaign', render: (r) => r.campaign || '—' },
        { key: 'channel', label: 'Channel', render: (r) => pill(r.channel) },
        { key: 'to_name', label: 'To', render: (r) => h('div', {}, h('strong', {}, r.to_name || ''), h('div', { class: 'muted small' }, r.to_address)) },
        { key: 'status', label: 'Status', render: (r) => h('span', { title: r.error || '' }, pill(r.status), r.error ? h('div', { class: 'muted small clamp' }, r.error) : null) },
      ], rows)) : empty('Nothing sent yet', 'Messages you send from here are listed with their status.'));
  }

  drawTabs();
  draw();
}
