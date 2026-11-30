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
      margin: [8, 8, 10, 8], filename, image: { type: 'jpeg', quality: 0.96 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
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

// ───────── Shared letterhead ─────────
function letterhead(s, title, sub) {
  return h('div', { class: 'pdf-head' },
    h('div', { class: 'pdf-brand' },
      h('img', { src: 'assets/logo-mark.svg', width: 52, height: 52, alt: '' }),
      h('div', {},
        h('div', { class: 'pdf-name' }, h('span', { class: 'navy' }, 'Grow '), h('span', { class: 'pdf-cyan' }, 'Together')),
        h('div', { class: 'pdf-sub' }, (s.tagline || 'Digital Marketing Agency').toUpperCase()),
        h('div', { class: 'pdf-contact' }, [s.address].filter(Boolean).join('')),
        h('div', { class: 'pdf-contact' }, [s.phone, s.email, s.website].filter(Boolean).join('  ·  ')),
        s.gstin ? h('div', { class: 'pdf-contact' }, `GSTIN: ${s.gstin}`) : null)),
    h('div', { class: 'pdf-title' }, h('div', { class: 'pdf-doc' }, title), sub));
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
  return h('div', { class: 'pdf-page' },
    letterhead(s, 'INVOICE', h('div', { class: 'pdf-meta' },
      h('div', {}, h('span', {}, 'Invoice no.'), h('b', {}, inv.invoice_no)),
      h('div', {}, h('span', {}, 'Invoice date'), h('b', {}, date(inv.issue_date))),
      inv.due_date ? h('div', {}, h('span', {}, 'Due date'), h('b', {}, date(inv.due_date))) : null,
      paid ? h('div', { class: 'pdf-paid' }, 'PAID') : null)),
    h('div', { class: 'pdf-parties' },
      h('div', {}, h('div', { class: 'pdf-label' }, 'Bill to'),
        h('div', { class: 'pdf-strong' }, client.name || '—'),
        client.contact_person ? h('div', {}, client.contact_person) : null,
        client.address ? h('div', { class: 'pre' }, client.address) : (client.city ? h('div', {}, client.city) : null),
        [client.phone, client.email].filter(Boolean).length ? h('div', {}, [client.phone, client.email].filter(Boolean).join(' · ')) : null,
        client.gstin ? h('div', {}, `GSTIN: ${client.gstin}`) : null),
      h('div', { class: 'pdf-amountbox' }, h('div', { class: 'pdf-label' }, paid ? 'Amount paid' : 'Amount due'), h('div', { class: 'pdf-big' }, money(total)),
        paid && inv.paid_on ? h('div', { class: 'small' }, `Paid on ${date(inv.paid_on)}`) : inv.due_date ? h('div', { class: 'small' }, `Due by ${date(inv.due_date)}`) : null)),
    h('table', { class: 'pdf-table' },
      h('thead', {}, h('tr', {}, h('th', { style: { width: '6%' } }, '#'), h('th', {}, 'Description'), h('th', { class: 'r', style: { width: '10%' } }, 'Qty'), h('th', { class: 'r', style: { width: '18%' } }, 'Rate'), h('th', { class: 'r', style: { width: '18%' } }, 'Amount'))),
      h('tbody', {}, items.map((it, i) => h('tr', {}, h('td', {}, i + 1), h('td', { class: 'pre' }, it.description || ''), h('td', { class: 'r' }, it.qty), h('td', { class: 'r' }, money(it.rate)), h('td', { class: 'r' }, money(it.qty * it.rate)))))),
    h('div', { class: 'pdf-bottom pdf-avoid' },
      h('div', { class: 'pdf-words' }, h('div', { class: 'pdf-label' }, 'Amount in words'), h('div', {}, rupeesInWords(total)),
        inv.notes ? h('div', { class: 'pdf-notes' }, h('div', { class: 'pdf-label' }, 'Notes'), h('div', { class: 'pre' }, inv.notes)) : null),
      h('table', { class: 'pdf-totals' },
        h('tr', {}, h('td', {}, 'Subtotal'), h('td', { class: 'r' }, money(subtotal))),
        discount ? h('tr', {}, h('td', {}, 'Discount'), h('td', { class: 'r' }, '− ' + money(discount))) : null,
        taxPct ? h('tr', {}, h('td', {}, `GST @ ${taxPct}%`), h('td', { class: 'r' }, money(tax))) : null,
        h('tr', { class: 'pdf-grand' }, h('td', {}, 'Total'), h('td', { class: 'r' }, money(total))))),
    !paid && (s.bank_name || s.account_number || s.upi_id || inv.payment_link) ? h('div', { class: 'pdf-pay pdf-avoid' },
      h('div', { class: 'pdf-label' }, 'How to pay'),
      h('div', { class: 'pdf-paygrid' },
        s.upi_id ? h('div', {}, h('span', {}, 'UPI'), h('b', {}, s.upi_id)) : null,
        s.account_name ? h('div', {}, h('span', {}, 'Account name'), h('b', {}, s.account_name)) : null,
        s.bank_name ? h('div', {}, h('span', {}, 'Bank'), h('b', {}, s.bank_name)) : null,
        s.account_number ? h('div', {}, h('span', {}, 'Account no.'), h('b', {}, s.account_number)) : null,
        s.ifsc ? h('div', {}, h('span', {}, 'IFSC'), h('b', {}, s.ifsc)) : null,
        inv.payment_link ? h('div', {}, h('span', {}, 'Pay online'), h('b', {}, inv.payment_link)) : null)) : null,
    s.invoice_terms ? h('div', { class: 'pdf-terms' }, s.invoice_terms) : null,
    h('div', { class: 'pdf-foot' }, `${s.business_name || 'Grow Together'} · Turning Strategy Into Scale.`, h('span', {}, 'This is a computer-generated invoice.')));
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
  const gross = Number(p.base_salary) - Number(p.lop_amount) + Number(p.bonus);
  return h('div', { class: 'pdf-page' },
    letterhead(s, 'PAYSLIP', h('div', { class: 'pdf-meta' }, h('div', {}, h('span', {}, 'Month'), h('b', {}, month)),
      p.paid_on ? h('div', {}, h('span', {}, 'Paid on'), h('b', {}, date(p.paid_on))) : null,
      p.status === 'Paid' ? h('div', { class: 'pdf-paid' }, 'PAID') : h('div', { class: 'pdf-draft' }, 'DRAFT'))),
    h('div', { class: 'pdf-parties' },
      h('div', {}, h('div', { class: 'pdf-label' }, 'Employee'), h('div', { class: 'pdf-strong' }, person.full_name || person.email || '—'),
        person.designation ? h('div', {}, person.designation) : null, h('div', {}, person.email || ''),
        person.joined_on ? h('div', {}, `Joined ${date(person.joined_on)}`) : null,
        salary.pan ? h('div', {}, `PAN: ${salary.pan}`) : null),
      h('div', { class: 'pdf-amountbox' }, h('div', { class: 'pdf-label' }, 'Net pay'), h('div', { class: 'pdf-big' }, money(p.net_pay)),
        p.pay_mode ? h('div', { class: 'small' }, `Paid by ${p.pay_mode}`) : null)),
    h('table', { class: 'pdf-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Attendance'), h('th', { class: 'r' }, 'Days'))),
      h('tbody', {},
        h('tr', {}, h('td', {}, 'Working days in month'), h('td', { class: 'r' }, Number(p.working_days))),
        h('tr', {}, h('td', {}, 'Days present'), h('td', { class: 'r' }, Number(p.present_days))),
        h('tr', {}, h('td', {}, 'Paid leave'), h('td', { class: 'r' }, Number(p.paid_leave_days))),
        h('tr', {}, h('td', {}, 'Loss of pay (LOP) days'), h('td', { class: 'r' }, Number(p.lop_days))))),
    h('div', { class: 'pdf-two' },
      h('table', { class: 'pdf-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Earnings'), h('th', { class: 'r' }, 'Amount'))),
        h('tbody', {}, h('tr', {}, h('td', {}, 'Monthly salary'), h('td', { class: 'r' }, money(p.base_salary))),
          Number(p.bonus) ? h('tr', {}, h('td', {}, 'Bonus / incentive'), h('td', { class: 'r' }, money(p.bonus))) : null,
          h('tr', { class: 'pdf-grand' }, h('td', {}, 'Total earnings'), h('td', { class: 'r' }, money(Number(p.base_salary) + Number(p.bonus)))))),
      h('table', { class: 'pdf-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Deductions'), h('th', { class: 'r' }, 'Amount'))),
        h('tbody', {}, h('tr', {}, h('td', {}, `Loss of pay (${Number(p.lop_days)} days)`), h('td', { class: 'r' }, money(p.lop_amount))),
          h('tr', {}, h('td', {}, p.deduction_note || 'Other deductions'), h('td', { class: 'r' }, money(p.deductions))),
          h('tr', { class: 'pdf-grand' }, h('td', {}, 'Total deductions'), h('td', { class: 'r' }, money(Number(p.lop_amount) + Number(p.deductions))))))),
    h('div', { class: 'pdf-bottom pdf-avoid' },
      h('div', { class: 'pdf-words' }, h('div', { class: 'pdf-label' }, 'Net pay in words'), h('div', {}, rupeesInWords(p.net_pay)),
        p.notes && !String(p.notes).includes('without check-in') ? h('div', { class: 'pdf-notes' }, h('div', { class: 'pdf-label' }, 'Notes'), h('div', { class: 'pre' }, p.notes)) : null),
      h('table', { class: 'pdf-totals' },
        h('tr', {}, h('td', {}, 'Gross earned'), h('td', { class: 'r' }, money(gross))),
        h('tr', {}, h('td', {}, 'Other deductions'), h('td', { class: 'r' }, '− ' + money(p.deductions))),
        h('tr', { class: 'pdf-grand' }, h('td', {}, 'Net pay'), h('td', { class: 'r' }, money(p.net_pay))))),
    h('div', { class: 'pdf-foot' }, `${s.business_name || 'Grow Together'} · Payslip for ${month}`, h('span', {}, 'This is a computer-generated payslip and needs no signature.')));
}
export const payslipFile = (p, person = {}) => `Payslip-${(person.full_name || 'employee').replace(/[^\w-]+/g, '_')}-${p.month.slice(0, 7)}.pdf`;
