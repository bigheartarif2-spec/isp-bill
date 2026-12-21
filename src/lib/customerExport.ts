import * as XLSX from 'xlsx';
import type { Customer } from '../types/isp';

export function exportCustomersToSpreadsheet(
  customers: Customer[],
  format: 'xlsx' | 'csv',
  filenamePrefix: string
): void {
  const rows = customers.map((c, idx) => ({
    'ক্রমিক': idx + 1,
    'গ্রাহক আইডি': c.customer_code,
    'PPPoE ইউজারনেম': c.pppoe_username,
    'গ্রাহকের নাম': c.full_name,
    'মোবাইল': c.mobile,
    'এরিয়া': c.area,
    'POP': c.pop || '',
    'ঠিকানা': c.address || '',
    'প্যাকেজ': c.package_name,
    'মাসিক বিল (৳)': c.monthly_bill,
    'মেয়াদ শেষ': c.expiry_date,
    'ব্যালেন্স (৳)': c.balance,
    'বকেয়া (৳)': c.balance < 0 ? Math.abs(c.balance) : 0,
    'স্ট্যাটাস': c.status === 'active' ? 'চালু' : 'বন্ধ',
    'সর্বশেষ বিল মাস': c.last_billed_month || '',
    'মন্তব্য': c.notes || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 7 },
    { wch: 14 },
    { wch: 18 },
    { wch: 22 },
    { wch: 15 },
    { wch: 16 },
    { wch: 16 },
    { wch: 24 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 9 },
    { wch: 13 },
    { wch: 24 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Customers');

  const safePrefix = filenamePrefix.replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(worksheet);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safePrefix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } else {
    XLSX.writeFile(workbook, `${safePrefix}.xlsx`);
  }
}

export function exportGenericRowsToSpreadsheet(
  rows: Array<Record<string, string | number>>,
  sheetName: string,
  format: 'xlsx' | 'csv',
  filenamePrefix: string
): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  const safePrefix = filenamePrefix.replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, '_');
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(worksheet);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safePrefix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } else {
    XLSX.writeFile(workbook, `${safePrefix}.xlsx`);
  }
}
