import { h, clear, icon, timeAgo, toast, friendlyError } from './ui.js';
import { list, insert } from './db.js';
import { session } from './state.js';

// Comment thread used on posts, projects, requests and reports
export function comments(entityType, entityId, clientId) {
  const box = h('div', { class: 'comments' });
  const listEl = h('div', { class: 'comment-list' });
  const input = h('textarea', { rows: 2, placeholder: 'Write a comment…', maxlength: 4000 });
  const btn = h('button', { class: 'btn primary sm', type: 'button' }, icon('message', 15), 'Send');

  async function load() {
    try {
      const rows = await list('gt_comments', { eq: { entity_type: entityType, entity_id: entityId }, order: 'created_at', asc: true });
      clear(listEl);
      if (!rows.length) listEl.append(h('p', { class: 'muted small' }, 'No comments yet.'));
      for (const c of rows) {
        const mine = c.author_id === session.user?.id;
        listEl.append(h('div', { class: `comment ${mine ? 'mine' : ''}` },
          h('div', { class: 'comment-meta' }, h('strong', {}, c.author_name || 'Someone'), h('span', { class: 'muted' }, ' · ' + timeAgo(c.created_at))),
          h('div', { class: 'comment-body' }, c.body)));
      }
      listEl.scrollTop = listEl.scrollHeight;
    } catch (e) { listEl.append(h('p', { class: 'form-error' }, friendlyError(e))); }
  }
  btn.addEventListener('click', async () => {
    const body = input.value.trim();
    if (!body) return;
    btn.disabled = true;
    try {
      await insert('gt_comments', { entity_type: entityType, entity_id: entityId, client_id: clientId,
        author_id: session.user.id, author_name: session.profile.full_name || session.profile.email, body });
      input.value = '';
      await load();
    } catch (e) { toast(friendlyError(e), 'error'); }
    btn.disabled = false;
  });
  box.append(h('h4', {}, 'Comments'), listEl, h('div', { class: 'comment-new' }, input, btn));
  load();
  return box;
}

export function pageHead(title, sub, ...actions) {
  return h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, title), sub ? h('p', { class: 'muted' }, sub) : null),
    h('div', { class: 'page-actions' }, actions));
}

export function card(title, ...children) {
  return h('section', { class: 'card' }, title ? h('div', { class: 'card-head' }, typeof title === 'string' ? h('h3', {}, title) : title) : null, children);
}
