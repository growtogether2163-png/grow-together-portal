// ─────────────────────────────────────────────────────────────────────
// CONNECT YOUR SUPABASE PROJECT HERE (see the Go-Live Guide, Step A)
// Supabase → your project → Project Settings → API Keys / Data API
//   SUPABASE_URL = your "Project URL", e.g. https://abcdefghijkl.supabase.co
//   SUPABASE_KEY = your "Publishable key" (starts with sb_publishable_)
//                  or the legacy "anon public" key (starts with eyJ…)
// Both are safe to publish: every table is protected by row-level security.
// NEVER put the "secret" / "service_role" key here.
// ─────────────────────────────────────────────────────────────────────
export const SUPABASE_URL = 'https://nubaafitqrejgwnoxvkf.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_OiW2ZIavqTGwSZao96DEJg_R4Kbc6l8';
export const IS_CONFIGURED = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL) && !SUPABASE_KEY.startsWith('PASTE');

export const AGENCY = {
  name: 'Grow Together',
  tagline: 'Turning Strategy Into Scale.',
  phone: '+91 70165 92217',
  whatsapp: '917016592217',
  email: 'growtogether2163@gmail.com',
  website: 'https://growtogethers.com',
};

export const SERVICES = [
  'Website Development', 'Social Media Management', 'Paid Advertising',
  'WhatsApp Marketing', 'Graphic Design & Video', 'SEO & Tracking',
];
export const PACKAGES = ['Starter Growth', 'Business Growth', 'Performance Growth', 'Custom', 'One-time project'];
export const BILLING_TYPES = ['Monthly retainer', 'One-time project'];
export const isOneTime = (c) => c?.billing_type === 'One-time project';
export const INVOICE_TYPES = ['Retainer', 'Project', 'Ad spend', 'Other'];
export const PAY_MODES = ['UPI', 'Bank transfer', 'Cash', 'Cheque', 'Card'];
export const EXPENSE_CATEGORIES = ['Rent', 'Software & tools', 'Internet & phone', 'Electricity & utilities', 'Equipment', 'Office supplies',
  'Travel', 'Food & refreshments', 'Marketing (own)', 'Ad spend for clients', 'Freelancers', 'Training', 'Taxes & fees', 'Bank charges', 'Other'];
export const CLIENT_STATUS = ['Lead', 'Onboarding', 'Active', 'Paused', 'Ended'];
export const PROJECT_STATUS = ['Not started', 'In progress', 'Waiting on client', 'On hold', 'Completed'];
export const TASK_STATUS = ['To do', 'In progress', 'Waiting on client', 'Done'];
export const PRIORITY = ['High', 'Medium', 'Low'];
export const PLATFORMS = ['Instagram', 'Facebook', 'LinkedIn', 'YouTube', 'WhatsApp', 'Google Business', 'Website', 'X'];
export const FORMATS = ['Reel', 'Carousel', 'Static post', 'Story', 'Video', 'Blog', 'Ad', 'Broadcast'];
export const POST_STATUS = ['Idea', 'In design', 'Awaiting approval', 'Changes requested', 'Approved', 'Scheduled', 'Posted'];
export const INVOICE_STATUS = ['Pending', 'Partially paid', 'Paid', 'Cancelled'];
export const LEAD_STAGES = ['New', 'Contacted', 'Meeting done', 'Proposal sent', 'Negotiation', 'Won', 'Lost'];
export const LEAD_SOURCES = ['Instagram', 'WhatsApp', 'Referral', 'Website', 'Google', 'Walk-in', 'Other'];
export const REQUEST_STATUS = ['Open', 'In progress', 'Done', 'Declined'];
export const WORK_MODES = ['Office', 'Work from home', 'Client visit'];
export const LEAVE_TYPES = ['Casual', 'Sick', 'Paid', 'Unpaid', 'Half day'];
export const LEAVE_STATUS = ['Pending', 'Approved', 'Rejected', 'Cancelled'];
export const DESIGNATIONS = ['Manager', 'Social Media Manager', 'Graphic Designer', 'Video Editor', 'Ads Specialist', 'SEO Specialist', 'Web Developer', 'Content Writer', 'Sales / BD', 'Intern'];
// Yearly leave allowance shown to employees (edit to match your HR policy)
export const LEAVE_ALLOWANCE = { Casual: 12, Sick: 6, Paid: 12 };
// ───────── Employee permissions ─────────
// What an employee can open. Their own time, attendance, leave and payslips are always available.
export const PERMISSIONS = [
  ['clients', 'My clients', 'See the clients assigned to them'],
  ['calendar', 'Content calendar', 'Plan and design posts for their clients'],
  ['projects', 'Projects', 'Projects of their clients'],
  ['tasks', 'Tasks', 'Their tasks and their clients’ tasks'],
  ['reports', 'Client reports', 'Monthly reports for their clients'],
  ['requests', 'Client requests', 'Requests from their clients'],
  ['crm', 'CRM & leads', 'Leads assigned to them, follow-ups, meetings, quotations & proposals'],
  ['ads', 'Meta ads calendar', 'Ad creatives and upload dates for their clients'],
];
export const DEFAULT_PERMISSIONS = ['clients', 'calendar', 'projects', 'tasks', 'reports', 'requests'];
export const PERMISSION_PRESETS = {
  'Manager': ['clients', 'calendar', 'projects', 'tasks', 'reports', 'requests', 'crm', 'ads'],
  'Sales / BD': ['clients', 'requests', 'crm'],
  'Social Media Manager': ['clients', 'calendar', 'projects', 'tasks', 'reports', 'requests', 'ads'],
  'Graphic Designer': ['clients', 'calendar', 'projects', 'tasks', 'ads'],
  'Video Editor': ['clients', 'calendar', 'projects', 'tasks', 'ads'],
  'Ads Specialist': ['clients', 'calendar', 'projects', 'tasks', 'reports', 'requests', 'ads'],
  'SEO Specialist': ['clients', 'projects', 'tasks', 'reports'],
  'Web Developer': ['clients', 'projects', 'tasks', 'requests'],
  'Content Writer': ['clients', 'calendar', 'tasks'],
  'Intern': ['calendar', 'tasks'],
};

// ───────── CRM ─────────
export const LEAD_PRIORITY = ['Hot', 'Warm', 'Cold'];
export const ACTIVITY_KINDS = ['Call', 'WhatsApp', 'Email', 'Meeting', 'Follow-up', 'Proposal', 'Note'];
export const ACCOUNT_KINDS = ['Bank', 'Cash', 'UPI / Wallet', 'Loan'];
export const QUOTE_TYPES = ['Quotation', 'Proposal'];
export const QUOTE_STATUS = ['Draft', 'Sent', 'Accepted', 'Rejected'];
// Starting sections for a new proposal. {business} and {service} are filled in from the lead; everything stays editable.
export const PROPOSAL_SECTIONS = [
  ['About Grow Together', 'Grow Together is a digital marketing agency in Ahmedabad. We plan, create and run marketing that brings real enquiries: social media, Meta and Google ads, websites and WhatsApp marketing, all managed by one team and reported every month.'],
  ['Understanding your business', 'We spoke with {business} about where you are today and where you want to grow. Your main goals:\n• More enquiries and sales from online channels\n• A consistent, professional brand presence\n• Clear monthly numbers so you know what is working'],
  ['Our approach', '1. Research: your audience, competitors and current accounts.\n2. Plan: a monthly content and ads plan agreed with you.\n3. Create: designs, reels and ad creatives, approved by you before anything goes live.\n4. Run & optimise: we publish, run ads and improve them every week.\n5. Report: a monthly report with reach, leads, cost per lead and next steps.'],
  ['Scope of work', '{service}\n• Monthly content calendar shared in your client portal\n• Posts and ads go live only after your approval\n• Monthly performance report and review call'],
  ['Timeline', 'Week 1: onboarding, account access and research\nWeek 2: first month’s plan and creatives for approval\nWeek 3 onwards: content goes live, ads start, weekly optimisation\nEnd of month: report and review call'],
  ['What we need from you', '• Access to your Facebook page, Instagram and Ads account\n• Brand logo, colours and product/service photos\n• One contact person for approvals (we reply within one working day)'],
];
// ───────── Meta ads calendar ─────────
export const AD_STATUS = ['Idea', 'In design', 'Awaiting approval', 'Changes requested', 'Approved', 'Uploaded', 'Live', 'Paused', 'Completed'];
export const AD_OBJECTIVES = ['Awareness', 'Traffic', 'Engagement', 'Leads', 'App promotion', 'Sales'];
export const AD_FORMATS = ['Image', 'Video', 'Carousel', 'Reel', 'Story', 'Collection'];
export const AD_PLACEMENTS = ['Facebook & Instagram', 'Instagram only', 'Facebook only', 'Advantage+ (all placements)', 'Messenger', 'WhatsApp'];
export const AD_SIZES = ['1:1 (1080×1080)', '4:5 (1080×1350)', '9:16 (1080×1920)', '1.91:1 (1200×628)'];
export const AD_CTAS = ['Learn more', 'Send WhatsApp message', 'Send message', 'Call now', 'Sign up', 'Get quote', 'Book now', 'Shop now', 'Order now', 'Contact us', 'Apply now', 'Download', 'Subscribe', 'Get offer', 'No button'];
export const AD_RESULT_TYPES = ['Leads', 'Messages', 'Calls', 'Purchases', 'Link clicks', 'Reach', 'Profile visits', 'Video views'];

export const WEEKLY_OFF = [0]; // Sunday is the weekly off (0 = Sun … 6 = Sat). Used to count working days for payroll.
export const WORK_START = '10:00';
// Payroll: should working days with no check-in be deducted as loss of pay automatically?
// false = only approved Unpaid leave is deducted; days without check-in are shown so you can decide.
export const PAYROLL_UNMARKED_IS_LOP = false; // check-ins after this time are marked late

// Pill colours for statuses (keys are lower-case labels)
export const TONE = {
  active: 'green', onboarding: 'blue', paused: 'yellow', ended: 'gray', lead: 'purple',
  'not started': 'gray', 'in progress': 'blue', 'waiting on client': 'orange', 'on hold': 'yellow', completed: 'green',
  'to do': 'gray', done: 'green',
  high: 'red', medium: 'orange', low: 'gray',
  idea: 'gray', 'in design': 'purple', 'awaiting approval': 'orange', 'changes requested': 'red',
  approved: 'green', scheduled: 'blue', posted: 'teal',
  pending: 'yellow', 'partially paid': 'orange', paid: 'green', cancelled: 'gray', overdue: 'red',
  new: 'gray', contacted: 'blue', 'meeting done': 'teal', 'proposal sent': 'purple', negotiation: 'orange', won: 'green', lost: 'red',
  open: 'orange', declined: 'gray', published: 'green', draft: 'gray', admin: 'blue', client: 'teal', employee: 'purple', rejected: 'red', 'monthly retainer': 'blue', hot: 'red', warm: 'orange', cold: 'blue', call: 'teal', whatsapp: 'green', email: 'purple', meeting: 'blue', 'follow-up': 'orange', proposal: 'purple', note: 'gray', bank: 'blue', cash: 'green', 'upi / wallet': 'teal', loan: 'red', failed: 'red', skipped: 'gray', sent: 'green', 'one-time project': 'orange', 'one-time': 'orange', retainer: 'blue', project: 'orange', 'ad spend': 'purple', other: 'gray',
  quotation: 'blue', accepted: 'green', expired: 'gray', uploaded: 'blue', live: 'green', 'live now': 'green',
  office: 'blue', 'work from home': 'teal', 'client visit': 'purple', present: 'green', 'on leave': 'yellow', absent: 'gray', late: 'orange', 'checked out': 'gray', working: 'green',
};
