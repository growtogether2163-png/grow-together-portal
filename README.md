# Grow Together — Client Portal

The client portal for **Grow Together Digital Marketing Agency**, live at **https://app.growtogethers.com**.

The team manages clients, content, projects, reports, invoices and leads. Each client logs in and sees only their own business.

## What it does

**For the Grow Together team (admins)**
- **Dashboard**: active clients, monthly retainers, money collected, unpaid and overdue invoices, late tasks, posts waiting for approval, change requests, lead pipeline, renewals, recent comments
- **Clients**: full client records, plus a page per client covering their projects, tasks, invoices, requests, brand-assets link and portal access
- **Content calendar**: month or list view, posts per client and platform, statuses from Idea → In design → Awaiting approval → Approved → Scheduled → Posted. One click sends designed posts for approval. CSV export
- **Projects**: one per service, with progress % and scope
- **Tasks**: drag-and-drop board or list, priority, due dates. Can be hidden from the client
- **Reports**: monthly metrics (reach, impressions, followers, engagement, visits, leads, ad spend, revenue), with automatic cost per lead, ROAS, month-on-month change, charts, and Save as PDF. Publish when ready
- **Invoices**: billed, paid, unpaid and overdue totals, a payment link that shows as “Pay now”, mark as paid, WhatsApp reminder
- **Leads**: drag-and-drop pipeline with value per stage, WhatsApp follow-up, one-click **Convert to client**
- **Requests**: what clients asked for, with a conversation thread
- **Team & access**: add teammates, see who signed up, give access to people waiting

**Money (admins)**
- **Clients** are either a *Monthly retainer* (monthly fee and renewal date) or a *One-time project* (project value, no renewal, not counted in monthly retainers)
- **Invoices** with line items, discount and GST, amount in words, and your bank/UPI details. **Download as PDF**, or **Send on WhatsApp**: on a phone the PDF goes straight into WhatsApp; on a computer it downloads and WhatsApp opens with the message ready. One click creates this month's retainer invoices for every active retainer client
- **Expenses**: by category, with repeating monthly expenses copied in one click
- **Salaries**: set each person's salary, generate monthly payroll from attendance and approved leave (only unpaid leave is deducted automatically), mark paid, and download or WhatsApp **payslip PDFs**. Employees download their own payslips
- **Business report**: money collected, billed, expenses, salaries, profit and margin for any month, quarter or financial year (Apr–Mar). Includes a revenue vs costs chart, revenue per client with ₹ per hour worked, and PDF or CSV export
- **Settings**: agency details, GSTIN, bank and UPI, invoice prefix, default GST %

**For employees** (their own login, limited access)
- **My day**: one-tap check-in and check-out, my tasks with a quick “Done” button, my posts, hours this week, noticeboard, my leave
- Work only on the **clients they're assigned to**: content calendar, projects, tasks, reports and client requests
- **Never see** client fees, invoices, leads or other employees' HR records
- **Timesheet**: log hours per client and task
- **Attendance** history (check-in times are set by the server, so they can't be faked)
- **Leave**: apply, see remaining balance, cancel while pending
- **My profile**: name, phone, change password

**People tools for admins**
- **Team**: add employees or admins by email with a designation, choose which clients each works on, change access, remove access, and run a **noticeboard**
- **Attendance**: who's working, checked out, on leave or absent on any day, plus a monthly summary (days present, late check-ins, work-from-home days, hours, leave) with **Export for payroll**
- **Leave**: approve or reject with a note, and see who's away in the next 2 weeks
- **Timesheets**: hours by person and by client each month, with CSV export
- Every task and post has an **Assigned to** person, with an “Only mine” filter

**For clients**
- Overview of upcoming posts, approvals needed, project progress, latest report and amount due
- Approve posts or request changes, and comment on any post
- See project progress, published reports (with PDF) and invoices (with Pay now)
- Send new requests and chat with the team

## How it's built
- Plain HTML, CSS and JavaScript modules. No build step, hosted on **GitHub Pages**
- **Supabase** for login (email + password) and the database
- Every table is protected by **row-level security**: a client can only ever read their own rows, and can only approve posts, comment, and create requests. Tables are prefixed `gt_`.
- Database: run [`supabase/setup.sql`](supabase/setup.sql) once in a new Supabase project. Already installed before 30 Nov 2026? Run [`supabase/003_finance.sql`](supabase/003_finance.sql) once to add the money features (SQL Editor → Run), then put the project URL and publishable key in `js/config.js`
- Settings such as the leave allowance (12 casual, 6 sick, 12 paid) and office start time (10:00, used for “late”) are in `js/config.js`

## How access works
Roles: **Admin** (everything) · **Employee** (assigned clients only, no money) · **Client** (their own business only).
1. An admin adds an email: a client's email on the client page under **Portal access**, or an employee's under **Team → Add employee**.
2. That person opens the portal, chooses **Create account** and signs up with the same email.
3. They're automatically linked to the right business. Anyone else who signs up sees “waiting for access” until an admin links them.

`growtogether2163@gmail.com` is pre-approved as the first admin.

## One-time setup checklist
1. **DNS**: at the registrar for `growtogethers.com`, add
   `CNAME  app  →  trupalix9.github.io`
2. **GitHub Pages**: Settings → Pages → tick **Enforce HTTPS** once the certificate is ready, which takes up to an hour after DNS.
3. **Supabase**: create a project, run `supabase/setup.sql`, and put its URL and publishable key in `js/config.js`
4. **Supabase → Authentication → URL Configuration**: set the Site URL to `https://app.growtogethers.com` and add `https://app.growtogethers.com/**` to Redirect URLs
5. **Supabase → Authentication → Emails → SMTP**: custom SMTP (required: Supabase's built-in email only reaches your own Supabase team)

## Local preview
```bash
python3 -m http.server 8080
# open http://localhost:8080
```
