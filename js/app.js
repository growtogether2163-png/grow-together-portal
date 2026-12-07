import { sb, one, list } from './db.js';
import { h, clear, icon, toast, friendlyError, initials, loading } from './ui.js';
import { session, can } from './state.js';
import { AGENCY, IS_CONFIGURED } from './config.js';
import { calendarPage } from './calendar.js';
import { reportsPage } from './reports.js';
import { dashboardPage, clientsPage, clientDetailPage, projectsPage, tasksPage, invoicesPage, leadsPage, requestsPage } from './admin.js';
import { myDayPage, attendancePage, leavesPage, timesheetPage, teamPage, profilePage } from './hr.js';
import { expensesPage, payrollPage, myPayslipsPage, businessReportPage, settingsPage } from './finance.js';
import { clientHome, clientWork, clientInvoices, clientRequests } from './client.js';
import { crmPage } from './crm.js';
import { cashPage } from './cash.js';
import { broadcastPage } from './broadcast.js';
import { adsPage } from './ads.js';

const app = document.getElementById('app');
const REDIRECT = location.origin + location.pathname + '?confirmed=1';

const ADMIN_NAV = [
  ['dashboard', 'Dashboard', 'home', dashboardPage],
  ['clients', 'Clients', 'users', clientsPage],
  ['calendar', 'Content calendar', 'calendar', calendarPage],
  ['ads', 'Meta ads calendar', 'megaphone', adsPage],
  ['projects', 'Projects', 'folder', projectsPage],
  ['tasks', 'Tasks', 'check', tasksPage],
  ['reports', 'Client reports', 'chart', reportsPage],
  ['crm', 'CRM & leads', 'funnel', crmPage],
  ['requests', 'Requests', 'inbox', requestsPage],
  ['broadcast', 'Bulk messages', 'send', broadcastPage],
  '—Money',
  ['invoices', 'Invoices', 'rupee', invoicesPage],
  ['expenses', 'Expenses', 'wallet', expensesPage],
  ['payroll', 'Salaries', 'payroll', payrollPage],
  ['cash', 'Cash & bank', 'bank', cashPage],
  ['business', 'Business report', 'pie', businessReportPage],
  '—People',
  ['team', 'Team', 'key', teamPage],
  ['attendance', 'Attendance', 'clock', attendancePage],
  ['leaves', 'Leave', 'sun', leavesPage],
  ['timesheet', 'Timesheets', 'timer', timesheetPage],
  '—Setup',
  ['settings', 'Settings', 'gear', settingsPage],
];
const EMPLOYEE_NAV = [
  ['myday', 'My day', 'home', myDayPage],
  ['clients', 'My clients', 'users', clientsPage],
  ['calendar', 'Content calendar', 'calendar', calendarPage],
  ['ads', 'Meta ads calendar', 'megaphone', adsPage],
  ['projects', 'Projects', 'folder', projectsPage],
  ['tasks', 'Tasks', 'check', tasksPage],
  ['reports', 'Reports', 'chart', reportsPage],
  ['requests', 'Client requests', 'inbox', requestsPage],
  ['crm', 'CRM & leads', 'funnel', crmPage],
  '—Me',
  ['timesheet', 'Timesheet', 'timer', timesheetPage],
  ['attendance', 'Attendance', 'clock', attendancePage],
  ['leaves', 'Leave', 'sun', leavesPage],
  ['payslips', 'My payslips', 'file', myPayslipsPage],
];
const CLIENT_NAV = [
  ['home', 'Overview', 'home', clientHome],
  ['calendar', 'Content calendar', 'calendar', calendarPage],
  ['ads', 'Ads', 'megaphone', adsPage],
  ['work', 'Projects', 'folder', clientWork],
  ['reports', 'Reports', 'chart', reportsPage],
  ['invoices', 'Invoices', 'rupee', clientInvoices],
  ['requests', 'Requests', 'inbox', clientRequests],
];

function brand(small = false) {
  return h('div', { class: `brand ${small ? 'small' : ''}` },
    h('img', { src: 'assets/logo-mark.svg', alt: '', width: small ? 30 : 44, height: small ? 30 : 44 }),
    h('div', {}, h('div', { class: 'brand-name' }, h('span', { class: 'navy' }, 'Grow '), h('span', { class: 'grad' }, 'Together')),
      h('div', { class: 'brand-sub' }, small ? 'Client portal' : 'DIGITAL MARKETING AGENCY')));
}

// ═════════════════ Auth screens ═════════════════
function authScreen(mode = 'signin', notice = null) {
  clear(app);
  const err = h('div', { class: 'form-error', role: 'alert' });
  const ok = h('div', { class: 'form-ok', role: 'status' });
  const email = h('input', { type: 'email', required: true, autocomplete: 'email', placeholder: 'you@business.com' });
  const pass = h('input', { type: 'password', required: true, minlength: 8, autocomplete: mode === 'signup' ? 'new-password' : 'current-password', placeholder: mode === 'signup' ? 'At least 8 characters' : '••••••••' });
  const name = h('input', { type: 'text', autocomplete: 'name', placeholder: 'Your full name' });
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, mode === 'signin' ? 'Log in' : mode === 'signup' ? 'Create account' : 'Send reset link');

  const f = h('form', { class: 'auth-form', novalidate: true },
    mode === 'signup' ? h('label', {}, 'Full name', name) : null,
    h('label', {}, 'Email', email),
    mode !== 'reset' ? h('label', {}, 'Password', pass) : null,
    err, ok, btn);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; ok.textContent = '';
    const em = email.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { err.textContent = 'Please enter a valid email.'; return; }
    if (mode !== 'reset' && pass.value.length < 8) { err.textContent = 'Password must be at least 8 characters.'; return; }
    btn.disabled = true;
    try {
      if (mode === 'signin') {
        const { error } = await sb.auth.signInWithPassword({ email: em, password: pass.value });
        if (error) throw error;
      } else if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email: em, password: pass.value, options: { data: { full_name: name.value.trim() }, emailRedirectTo: REDIRECT } });
        if (error) throw error;
        if (!data.session) ok.textContent = 'Almost done! Check your email and click the confirmation link, then log in.';
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: REDIRECT });
        if (error) throw error;
        ok.textContent = 'If that email has an account, a reset link is on its way.';
      }
    } catch (ex) {
      const m = ex.message || '';
      err.textContent = /Invalid login/.test(m) ? 'Wrong email or password.' : /Email not confirmed/.test(m) ? 'Please confirm your email first (check your inbox).' : /rate limit/i.test(m) ? 'Too many attempts. Please wait a few minutes.' : friendlyError(ex);
    }
    btn.disabled = false;
  });

  const links = h('div', { class: 'auth-links' },
    mode !== 'signin' ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); authScreen('signin'); } }, 'Back to log in') : null,
    mode === 'signin' ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); authScreen('signup'); } }, 'Create account') : null,
    mode === 'signin' ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); authScreen('reset'); } }, 'Forgot password?') : null);

  app.append(h('div', { class: 'auth' },
    h('div', { class: 'auth-side' }, h('div', { class: 'auth-side-inner' },
      h('img', { src: 'assets/logo-mark.svg', alt: '', width: 64, height: 64 }),
      h('h2', {}, AGENCY.tagline),
      h('p', {}, 'See your content calendar, approve posts, track projects, read monthly reports and pay invoices, all in one place.'),
      h('ul', { class: 'auth-points' }, ['Approve posts in one tap', 'Live project progress', 'Monthly growth reports', 'Invoices & payments'].map((t) => h('li', {}, '✓ ', t))))),
    h('div', { class: 'auth-main' }, h('div', { class: 'auth-card' }, brand(),
      notice ? h('div', { class: `notice ${notice.kind || 'ok'}` }, notice.text) : null,
      h('h1', {}, mode === 'signin' ? 'Welcome back' : mode === 'signup' ? 'Create your account' : 'Reset your password'),
      h('p', { class: 'muted' }, mode === 'signup' ? 'Use the email address you shared with Grow Together.' : mode === 'reset' ? 'We will email you a link to choose a new password.' : 'Log in to your Grow Together portal.'),
      f, links),
      h('p', { class: 'muted small foot' }, `© ${new Date().getFullYear()} ${AGENCY.name} · `, h('a', { href: AGENCY.website, target: '_blank', rel: 'noopener' }, 'growtogethers.com')))));
}

function newPasswordScreen() {
  clear(app);
  const pass = h('input', { type: 'password', minlength: 8, autocomplete: 'new-password', placeholder: 'New password (8+ characters)' });
  const err = h('div', { class: 'form-error' });
  const f = h('form', { class: 'auth-form' }, h('label', {}, 'New password', pass), err, h('button', { class: 'btn primary block' }, 'Save new password'));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pass.value.length < 8) { err.textContent = 'At least 8 characters, please.'; return; }
    const { error } = await sb.auth.updateUser({ password: pass.value });
    if (error) { err.textContent = friendlyError(error); return; }
    toast('Password updated'); boot();
  });
  app.append(h('div', { class: 'auth single' }, h('div', { class: 'auth-main' }, h('div', { class: 'auth-card' }, brand(), h('h1', {}, 'Choose a new password'), f))));
}

function pendingScreen() {
  clear(app);
  app.append(h('div', { class: 'auth single' }, h('div', { class: 'auth-main' }, h('div', { class: 'auth-card center' }, brand(),
    h('h1', {}, 'Your account is almost ready'),
    h('p', {}, `You are signed in as `, h('strong', {}, session.profile?.email || session.user.email), '.'),
    h('p', { class: 'muted' }, 'Grow Together hasn’t linked this email to your business yet. Please send us a message and we’ll switch on your access.'),
    h('a', { class: 'btn wa block', href: `https://wa.me/${AGENCY.whatsapp}?text=${encodeURIComponent(`Hello Grow Together, please give portal access to ${session.user.email}`)}`, target: '_blank', rel: 'noopener' }, icon('whatsapp', 16), 'Ask on WhatsApp'),
    h('div', { class: 'auth-links' },
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); boot(); } }, 'Check again'),
      h('a', { href: '#', onclick: async (e) => { e.preventDefault(); await sb.auth.signOut(); } }, 'Log out'))))));
}

// ═════════════════ Shell & router ═════════════════
let nav = [];
let routes = [];
const PROFILE_ROUTE = ['profile', 'My profile', 'user', profilePage];
function shell() {
  clear(app);
  const role = session.profile.role;
  const isAdminUser = role === 'admin';
  const isStaffUser = role === 'admin' || role === 'employee';
  const ALWAYS = ['myday', 'timesheet', 'attendance', 'leaves', 'payslips'];
  nav = role === 'admin' ? ADMIN_NAV : role === 'employee'
    ? EMPLOYEE_NAV.filter((n) => typeof n === 'string' || ALWAYS.includes(n[0]) || can(n[0]))
    : CLIENT_NAV;
  routes = [...nav.filter((n) => Array.isArray(n)), PROFILE_ROUTE];
  const main = h('main', { id: 'main', class: 'main', tabindex: '-1' });
  const side = h('aside', { class: 'side' },
    h('div', { class: 'side-top' }, brand(true)),
    !isAdminUser && session.client ? h('div', { class: 'side-client' }, h('span', { class: 'muted small' }, 'Business'), h('strong', {}, session.client.name)) : null,
    h('nav', {}, nav.map((n) => typeof n === 'string' ? h('div', { class: 'nav-section' }, n.slice(1))
      : h('a', { href: `#/${n[0]}`, 'data-key': n[0], onclick: () => document.body.classList.remove('nav-open') }, icon(n[2]), h('span', {}, n[1])))),
    h('div', { class: 'side-foot' },
      h('a', { class: 'me', href: '#/profile', 'data-key': 'profile', title: 'My profile' }, h('span', { class: 'avatar' }, initials(session.profile.full_name || session.profile.email)),
        h('div', {}, h('strong', {}, session.profile.full_name || 'You'), h('div', { class: 'muted small' }, isAdminUser ? 'Admin · Grow Together' : isStaffUser ? (session.profile.designation || 'Grow Together team') : session.profile.email))),
      h('button', { class: 'btn ghost block', onclick: async () => { await sb.auth.signOut(); } }, icon('logout', 16), 'Log out')));
  const top = h('header', { class: 'topbar' },
    h('button', { class: 'icon-btn', 'aria-label': 'Menu', onclick: () => document.body.classList.toggle('nav-open') }, icon('menu')),
    brand(true));
  app.append(h('div', { class: 'layout' }, side, h('div', { class: 'scrim', onclick: () => document.body.classList.remove('nav-open') }), h('div', { class: 'content' }, top, main)));
  route();
}

let routing = 0;
async function route() {
  const main = document.getElementById('main');
  if (!main) return;
  const raw = location.hash.replace(/^#\/?/, '') || routes[0][0];
  const [path, qs] = raw.split('?');
  const parts = path.split('/');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  if (parts[0] === 'leads') { location.hash = '#/crm'; return; }
  const entry = routes.find(([k]) => k === parts[0]);
  document.querySelectorAll('.side a[data-key]').forEach((a) => a.classList.toggle('active', a.dataset.key === parts[0]));
  const my = ++routing;
  clear(main).append(loading());
  window.scrollTo(0, 0);
  const view = h('div', { class: 'view' });
  try {
    if (!entry) { location.hash = `#/${routes[0][0]}`; return; }
    if (entry[0] === 'clients' && parts[1]) await clientDetailPage(view, parts[1]);
    else await entry[3](view, params);
    document.title = `${entry[1]} · ${AGENCY.name}`;
  } catch (e) {
    view.append(h('div', { class: 'card' }, h('h3', {}, 'Something went wrong'), h('p', { class: 'form-error' }, friendlyError(e)),
      h('button', { class: 'btn', onclick: route }, 'Try again')));
  }
  if (my === routing) clear(main).append(view);
}
window.addEventListener('hashchange', () => { if (session.profile && session.profile.role !== 'pending') route(); });

// ═════════════════ Boot ═════════════════
let booting = false;
async function boot() {
  if (booting) return; booting = true;
  try {
    const { data: { session: s } } = await sb.auth.getSession();
    if (!s) { session.user = null; session.profile = null; authScreen(location.hash === '#signup' ? 'signup' : 'signin'); return; }
    session.user = s.user;
    clear(app).append(h('div', { class: 'boot' }, loading()));
    session.profile = await one('gt_profiles', s.user.id);
    if (!session.profile) {
      session.profile = { email: s.user.email, role: 'pending' };
    }
    if (session.profile.role === 'pending') { pendingScreen(); return; }
    if (session.profile.role === 'client') session.client = (await list('gt_clients', { limit: 1, order: null }))[0] || null;
    shell();
  } catch (e) {
    clear(app).append(h('div', { class: 'auth single' }, h('div', { class: 'auth-main' }, h('div', { class: 'auth-card' }, brand(),
      h('h1', {}, 'Could not load the portal'), h('p', { class: 'form-error' }, friendlyError(e)), h('button', { class: 'btn primary', onclick: () => location.reload() }, 'Reload')))));
  } finally { booting = false; }
}

function notConfiguredScreen() {
  clear(app).append(h('div', { class: 'auth single' }, h('div', { class: 'auth-main' }, h('div', { class: 'auth-card' }, brand(),
    h('h1', {}, 'Almost there: connect your database'),
    h('p', {}, 'This portal isn’t connected to a Supabase project yet.'),
    h('ol', { class: 'setup-steps' },
      h('li', {}, 'In Supabase, open your project → Project Settings → API Keys.'),
      h('li', {}, 'Copy the Project URL and the Publishable key.'),
      h('li', {}, 'In GitHub, edit ', h('code', {}, 'js/config.js'), ' and paste them into SUPABASE_URL and SUPABASE_KEY.'),
      h('li', {}, 'Commit the change and reload this page after a minute.')),
    h('p', { class: 'muted small' }, 'Full instructions: the Go-Live Guide, Step A.')))));
}
if (!IS_CONFIGURED) { notConfiguredScreen(); throw new Error('Supabase not configured'); }

// After clicking the confirmation link in the email: confirm, then show the login page
let confirming = false;
async function handleConfirmLink() {
  confirming = true;
  const q = new URLSearchParams(location.search);
  const hashQ = new URLSearchParams(location.hash.replace(/^#/, ''));
  const err = q.get('error_description') || hashQ.get('error_description');
  try { await sb.auth.getSession(); await sb.auth.signOut({ scope: 'local' }); } catch { /* the email is confirmed either way */ }
  history.replaceState(null, '', location.pathname);
  session.user = null; session.profile = null;
  confirming = false;
  authScreen('signin', err && !/already|confirmed/i.test(err)
    ? { kind: 'warn', text: 'That link has expired or was already used. If your email is confirmed, just log in. Otherwise sign up again to get a new link.' }
    : { kind: 'ok', text: '✓ Your email is confirmed. Log in with your email and password.' });
}

sb.auth.onAuthStateChange((event, s) => {
  if (confirming) return;
  if (event === 'PASSWORD_RECOVERY') { newPasswordScreen(); return; }
  // Only re-render when the person actually changes (supabase also fires SIGNED_IN when a tab regains focus)
  if (event === 'SIGNED_OUT' && session.user) { session.user = null; session.profile = null; session.client = null; setTimeout(boot, 0); }
  if (event === 'SIGNED_IN' && s?.user?.id !== session.user?.id) setTimeout(boot, 0);
});
if (new URLSearchParams(location.search).has('confirmed') || /type=signup/.test(location.hash)) handleConfirmLink(); else boot();
