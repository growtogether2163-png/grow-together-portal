// PDF documents (invoices, payslips, business report): built as styled HTML, turned into a real PDF in the browser.
import { h, money, date, toast } from './ui.js';

const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
let libPromise = null;
function loadLib() {
  if (window.html2pdf) return Promise.resolve(window.html2pdf);
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = LIB; s.async = true;
      s.onload = () => window.html2pdf ? resolve(window.html2pdf) : reject(new Error('PDF tool did not load'));
      s.onerror = () => { libPromise = null; reject(new Error('Could not load the PDF tool. Check your internet connection.')); };
      document.head.append(s);
    });
  }
  return libPromise;
}

// Render an element to a PDF Blob (A4)
export async function toPdfBlob(node, filename) {
  const html2pdf = await loadLib();
  const holder = h('div', { class: 'pdf-holder' }, node);
  document.body.append(holder);
  try {
    await document.fonts?.ready;
    return await html2pdf().set({
      margin: 0, filename, image: { type: 'jpeg', quality: 0.97 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 794, scrollX: 0, scrollY: 0 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.pdf-avoid'] },
    }).from(node).outputPdf('blob');
  } finally { holder.remove(); }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadPdf(node, filename) {
  try { downloadBlob(await toPdfBlob(node, filename), filename); toast('PDF downloaded'); }
  catch (e) { toast(e.message || String(e), 'error'); }
}

// Share a PDF to WhatsApp. On phones the PDF itself goes into WhatsApp via the share sheet.
// On computers (where browsers can't attach files to WhatsApp) the PDF downloads and WhatsApp opens with the message ready.
export async function sharePdfToWhatsApp(node, filename, message, phone) {
  let blob;
  try { blob = await toPdfBlob(node, filename); } catch (e) { toast(e.message || String(e), 'error'); return; }
  const file = new File([blob], filename, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename, text: message }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  downloadBlob(blob, filename);
  const digits = String(phone || '').replace(/\D/g, '');
  const to = digits.length === 10 ? '91' + digits : digits;
  window.open(`https://wa.me/${to.length >= 11 ? to : ''}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  toast('PDF downloaded. In WhatsApp, tap 📎 and attach it to the message.', 'ok');
}

// ───────── Amount in words (Indian numbering) ─────────
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); }
function three(n) { const hd = Math.floor(n / 100), r = n % 100; return (hd ? ONES[hd] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : ''); }
export function rupeesInWords(amount) {
  let n = Math.round(Number(amount || 0) * 100);
  const paise = n % 100; n = Math.floor(n / 100);
  if (n === 0 && paise === 0) return 'Zero Rupees Only';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(rupeesInWords(crore).replace(/ Rupees Only$/, '') + ' Crore');
  if (lakh) parts.push(two(lakh) + ' Lakh');
  if (thousand) parts.push(two(thousand) + ' Thousand');
  if (n) parts.push(three(n));
  let out = (parts.join(' ') || 'Zero') + ' Rupees';
  if (paise) out += ' and ' + two(paise) + ' Paise';
  return out + ' Only';
}

// ───────── Shared page shell (matches the Grow Together quotation template) ─────────
// Gradient strip on top, logo + document title, content, signature line, navy footer band.
export function pageShell(s = {}, title, content, { signatures = true, leftSign = 'Client Signature & Date' } = {}) {
  return h('div', { class: 'pdf-page' },
    h('div', { class: 'pdf-topbar' }),
    h('div', { class: 'pdf-inner' },
      h('div', { class: 'pdf-head' },
        h('img', { class: 'pdf-logo', src: 'assets/logo-full.png', alt: s.business_name || 'Grow Together' }),
        h('div', { class: 'pdf-title' }, h('div', { class: 'pdf-doc' }, title),
          h('div', { class: 'pdf-contact' }, [s.phone, s.email].filter(Boolean).join(' · ')),
          h('div', { class: 'pdf-contact' }, s.website || ''),
          s.gstin ? h('div', { class: 'pdf-contact' }, `GSTIN: ${s.gstin}`) : null)),
      h('div', { class: 'pdf-rule' }),
      content,
      signatures ? h('div', { class: 'pdf-signs pdf-avoid' },
        h('div', {}, h('div', { class: 'pdf-signline' }), leftSign),
        h('div', { class: 'r' }, h('div', { class: 'pdf-signline' }), `For ${s.business_name || 'Grow Together'} — Authorized Signatory`)) : null),
    h('div', { class: 'pdf-band' },
      h('div', { class: 'pdf-band-tag' }, 'TURNING STRATEGY INTO SCALE.'),
      h('div', {}, s.address || '')));
}

function infoCard(label, rows) {
  return h('div', { class: 'pdf-card' }, h('div', { class: 'pdf-card-label' }, label),
    h('table', { class: 'pdf-kv' }, rows.filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== '').map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v)))));
}
function termsList(text) {
  const lines = String(text || '').split(/\n+|\\n/).map((t) => t.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);
  return lines.length ? h('ol', { class: 'pdf-terms' }, lines.map((t) => h('li', {}, t))) : null;
}

// ───────── Invoice ─────────
export function invoiceDoc(inv, client = {}, s = {}) {
  const items = (Array.isArray(inv.items) && inv.items.length ? inv.items : [{ description: inv.description || 'Services', qty: 1, rate: inv.subtotal ?? inv.amount }])
    .map((it) => ({ ...it, qty: Number(it.qty || 0), rate: Number(it.rate || 0) }));
  const subtotal = inv.subtotal ?? items.reduce((t, it) => t + it.qty * it.rate, 0);
  const discount = Number(inv.discount || 0);
  const taxPct = Number(inv.tax_percent || 0);
  const tax = Number(inv.tax_amount || 0);
  const total = Number(inv.amount || 0);
  const paid = inv.status === 'Paid';
  const payRows = [['UPI', s.upi_id], ['Account name', s.account_name], ['Bank', s.bank_name], ['Account no.', s.account_number], ['IFSC', s.ifsc], ['Pay online', inv.payment_link]].filter(([, v]) => v);
  const content = h('div', {},
    h('div', { class: 'pdf-cards' },
      infoCard('INVOICE TO', [['Client', client.name || '—'], ['Contact', [client.contact_person, client.phone].filter(Boolean).join(' · ')],
        ['Email', client.email], ['Address', client.address || client.city], ['GSTIN', client.gstin]]),
      infoCard('DETAILS', [['Invoice No.', inv.invoice_no], ['Date', date(inv.issue_date)], ['Due Date', inv.due_date ? date(inv.due_date) : null],
        ['Type', inv.invoice_type], ['Status', paid ? `Paid${inv.paid_on ? ' on ' + date(inv.paid_on) : ''}` : 'Payment due']])),
    h('table', { class: 'pdf-table' },
      h('thead', {}, h('tr', {}, h('th', { style: { width: '8%' } }, 'NO.'), h('th', {}, 'SERVICE / DESCRIPTION'), h('th', { class: 'c', style: { width: '9%' } }, 'QTY'),
        h('th', { class: 'r', style: { width: '16%' } }, 'RATE (₹)'), h('th', { class: 'r', style: { width: '18%' } }, 'AMOUNT (₹)'))),
      h('tbody', {}, items.map((it, i) => h('tr', {}, h('td', { class: 'muted' }, i + 1), h('td', { class: 'pre' }, it.description || ''), h('td', { class: 'c' }, it.qty),
        h('td', { class: 'r' }, money(it.rate)), h('td', { class: 'r' }, money(it.qty * it.rate)))))),
    h('div', { class: 'pdf-sum pdf-avoid' },
      h('div', { class: 'pdf-words' },
        h('div', { class: 'pdf-card-label' }, 'AMOUNT IN WORDS'), h('div', {}, rupeesInWords(total)),
        paid ? h('div', { class: 'pdf-paid' }, 'PAID') : null),
      h('div', { class: 'pdf-totalbox' },
        h('div', { class: 'pdf-trow' }, h('span', {}, 'Subtotal'), h('span', {}, money(subtotal))),
        discount ? h('div', { class: 'pdf-trow' }, h('span', {}, 'Discount'), h('span', {}, '− ' + money(discount))) : null,
        h('div', { class: 'pdf-trow' }, h('span', {}, `GST (${taxPct} %)`), h('span', {}, money(tax))),
        h('div', { class: 'pdf-tgrand' }, h('span', {}, paid ? 'TOTAL PAID' : 'TOTAL'), h('span', {}, money(total))))),
    h('div', { class: 'pdf-cols pdf-avoid' },
      h('div', {},
        !paid && payRows.length ? h('div', {}, h('div', { class: 'pdf-sec' }, 'HOW TO PAY'), h('table', { class: 'pdf-kv' }, payRows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v))))) : null,
        termsList(s.invoice_terms) ? h('div', {}, h('div', { class: 'pdf-sec' }, 'TERMS & CONDITIONS'), termsList(s.invoice_terms)) : null),
      h('div', {}, h('div', { class: 'pdf-sec' }, 'NOTES'), h('div', { class: 'pdf-notebox pre' }, inv.notes || ''))));
  return pageShell(s, 'INVOICE', content, { leftSign: 'Received by (Client Signature & Date)' });
}

export const invoiceFile = (inv) => `Invoice-${String(inv.invoice_no).replace(/[^\w-]+/g, '_')}.pdf`;
export function invoiceMessage(inv, client = {}, s = {}) {
  const lines = [`Hello ${client.contact_person || client.name || ''},`, '',
    `Please find attached invoice ${inv.invoice_no} from ${s.business_name || 'Grow Together'} for ${money(inv.amount)}${inv.due_date ? `, due on ${date(inv.due_date)}` : ''}.`];
  if (inv.status === 'Paid') lines[2] = `Please find attached invoice ${inv.invoice_no} for ${money(inv.amount)}, marked PAID. Thank you!`;
  else {
    if (s.upi_id) lines.push(`UPI: ${s.upi_id}`);
    if (inv.payment_link) lines.push(`Pay online: ${inv.payment_link}`);
  }
  lines.push('', 'Thank you for growing with us! 🌱');
  return lines.join('\n');
}

// ───────── Payslip ─────────
export function payslipDoc(p, person = {}, s = {}, salary = {}) {
  const month = new Date(p.month + 'T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const note = p.notes && !String(p.notes).includes('without check-in') ? p.notes : '';
  const earn = (p.earnings?.length ? p.earnings : [{ label: 'Basic salary', amount: p.base_salary }, ...(Number(p.bonus) ? [{ label: 'Bonus / incentive', amount: p.bonus }] : [])])
    .map((x) => ({ label: x.label, amount: Number(x.amount || 0) }));
  const deds = [...(Number(p.lop_amount) ? [{ label: `Loss of pay (${Number(p.lop_days)} day${Number(p.lop_days) === 1 ? '' : 's'})`, amount: Number(p.lop_amount) }] : []),
    ...(p.deduction_items?.length ? p.deduction_items : (Number(p.deductions) ? [{ label: p.deduction_note || 'Other deductions', amount: p.deductions }] : []))
      .map((x) => ({ label: x.label, amount: Number(x.amount || 0) }))];
  const totalEarn = earn.reduce((t, x) => t + x.amount, 0), totalDed = deds.reduce((t, x) => t + x.amount, 0);
  const rows = Math.max(earn.length, deds.length, 1);
  const content = h('div', {},
    h('div', { class: 'pdf-cards' },
      infoCard('EMPLOYEE', [['Name', person.full_name || person.email || '—'], ['Employee ID', person.employee_code], ['Designation', person.designation],
        ['Date of joining', person.joined_on ? date(person.joined_on) : null], ['PAN', salary.pan], ['UAN / PF', salary.uan]]),
      infoCard('PAY DETAILS', [['Pay period', month], ['Pay date', p.paid_on ? date(p.paid_on) : (p.status === 'Paid' ? '—' : 'Not paid yet')], ['Paid by', p.pay_mode],
        ['Bank account', salary.bank_account], ['Status', p.status === 'Paid' ? 'Paid' : 'Draft']])),
    h('div', { class: 'pdf-att' }, [['Working days', p.working_days], ['Days present', p.present_days], ['Paid leave', p.paid_leave_days], ['Loss-of-pay days', p.lop_days]]
      .map(([k, v]) => h('div', {}, h('b', {}, Number(v || 0)), h('span', {}, k)))),
    h('table', { class: 'pdf-table pdf-slip' },
      h('thead', {}, h('tr', {}, h('th', {}, 'EARNINGS'), h('th', { class: 'r' }, 'AMOUNT (₹)'), h('th', { class: 'gap' }, ''), h('th', {}, 'DEDUCTIONS'), h('th', { class: 'r' }, 'AMOUNT (₹)'))),
      h('tbody', {}, Array.from({ length: rows }, (_, i) => h('tr', {},
        h('td', {}, earn[i]?.label || ''), h('td', { class: 'r' }, earn[i] ? money(earn[i].amount) : ''), h('td', { class: 'gap' }),
        h('td', {}, deds[i]?.label || (i === 0 && !deds.length ? 'None' : '')), h('td', { class: 'r' }, deds[i] ? money(deds[i].amount) : (i === 0 && !deds.length ? money(0) : '')))),
        h('tr', { class: 'pdf-grand' }, h('td', {}, 'Total earnings'), h('td', { class: 'r' }, money(totalEarn)), h('td', { class: 'gap' }), h('td', {}, 'Total deductions'), h('td', { class: 'r' }, money(totalDed))))),
    h('div', { class: 'pdf-sum pdf-avoid' },
      h('div', { class: 'pdf-words' }, h('div', { class: 'pdf-card-label' }, 'NET PAY IN WORDS'), h('div', {}, rupeesInWords(p.net_pay)),
        p.status === 'Paid' ? h('div', { class: 'pdf-paid' }, 'PAID') : h('div', { class: 'pdf-paid draft' }, 'DRAFT')),
      h('div', { class: 'pdf-totalbox' },
        h('div', { class: 'pdf-trow' }, h('span', {}, 'Total earnings'), h('span', {}, money(totalEarn))),
        h('div', { class: 'pdf-trow' }, h('span', {}, 'Total deductions'), h('span', {}, '− ' + money(totalDed))),
        h('div', { class: 'pdf-tgrand' }, h('span', {}, 'NET PAY'), h('span', {}, money(p.net_pay))))),
    note ? h('div', { class: 'mt' }, h('div', { class: 'pdf-sec' }, 'NOTES'), h('div', { class: 'pdf-notebox pre' }, note)) : null,
    h('p', { class: 'pdf-small' }, 'This is a computer-generated payslip and is valid without a signature.'));
  return pageShell(s, 'PAYSLIP', content, { leftSign: 'Employee Signature & Date' });
}
export const payslipFile = (p, person = {}) => `Payslip-${(person.full_name || 'employee').replace(/[^\w-]+/g, '_')}-${p.month.slice(0, 7)}.pdf`;
