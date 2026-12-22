import type { Customer } from '../types/isp';

export function formatTaka(amount: number): string {
  const num = Number(amount) || 0;
  return `৳${num.toLocaleString('en-US')}`;
}

export function formatBalanceLabel(balance: number): string {
  if (balance < 0) {
    return `বকেয়া ৳${Math.abs(balance).toLocaleString('en-US')}`;
  }
  if (balance > 0) {
    return `অগ্রিম ৳${balance.toLocaleString('en-US')}`;
  }
  return 'পরিশোধিত (৳0)';
}

export function formatMethodBn(method: string): string {
  if (method === 'Cash') return 'ক্যাশ';
  if (method === 'bKash') return 'বিকাশ';
  if (method === 'Nagad') return 'নগদ';
  if (method === 'Pay Bill') return 'পে বিল';
  return method;
}

export function addOneMonthYmd(baseYmd: string): string {
  const parts = baseYmd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return baseYmd;
  }
  const [y, m, d] = parts;
  const targetMonthIndex = m;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = targetMonthIndex % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfTargetMonth);
  return new Date(Date.UTC(targetYear, normalizedMonth, clampedDay)).toISOString().slice(0, 10);
}

export function normalizeBdMobileLocal(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) {
    return `0${digits.slice(3)}`;
  }
  return digits;
}

export function formatBdPhoneForWhatsApp(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return `88${digits}`;
  if (digits.length === 10 && digits.startsWith('1')) return `880${digits}`;
  return digits;
}

export function buildBillReminderMessage(
  customer: Customer,
  company: { company_name: string; company_phone: string }
): string {
  const dueAmount = customer.balance < 0 ? Math.abs(customer.balance) : customer.monthly_bill;
  return `আসসালামু আলাইকুম ${customer.full_name}, আপনার ইন্টারনেট সংযোগ (ID: ${customer.pppoe_username}) এর বকেয়া বিল ${dueAmount} টাকা। মেয়াদ: ${customer.expiry_date}। সংযোগ সচল রাখতে অনুগ্রহ করে দ্রুত বিল পরিশোধ করুন। ধন্যবাদ — ${company.company_name} (${company.company_phone})`;
}
