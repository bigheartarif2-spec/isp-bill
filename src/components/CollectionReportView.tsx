import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { formatTaka } from '../lib/api';
import { exportGenericRowsToSpreadsheet } from '../lib/customerExport';
import type { Customer, Payment } from '../types/isp';

interface CollectionReportViewProps {
  allPayments: Payment[];
  allCustomers: Customer[];
  today: string;
  companyName: string;
  companyAddress: string;
  companyPhone: string;
}

type GroupMode = 'collector' | 'area' | 'pop';

interface SummaryRow {
  label: string;
  count: number;
  cash: number;
  bkash: number;
  nagad: number;
  payBill: number;
  discount: number;
  partialCount: number;
  total: number;
}

function getPreviousMonthRange(today: string): { from: string; to: string } {
  const [y, m] = today.slice(0, 7).split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const last = new Date(Date.UTC(y, m - 1, 0));
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`;
  return { from: fmt(prev), to: fmt(last) };
}

export function CollectionReportView({
  allPayments,
  allCustomers,
  today,
  companyName,
  companyAddress,
  companyPhone,
}: CollectionReportViewProps) {
  const monthStart = `${today.slice(0, 7)}-01`;
  const [fromDate, setFromDate] = useState(monthStart);
  const [toDate, setToDate] = useState(today);
  const [groupMode, setGroupMode] = useState<GroupMode>('collector');

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of allCustomers) {
      map.set(c.id, c);
    }
    return map;
  }, [allCustomers]);

  const filteredPayments = useMemo(() => {
    return allPayments.filter((p) => {
      const datePart = p.paid_at.slice(0, 10);
      if (fromDate && datePart < fromDate) return false;
      if (toDate && datePart > toDate) return false;
      return true;
    });
  }, [allPayments, fromDate, toDate]);

  const totals = useMemo(() => {
    let amount = 0;
    let discount = 0;
    let cash = 0;
    let bkash = 0;
    let nagad = 0;
    let payBill = 0;
    let partialCount = 0;

    for (const p of filteredPayments) {
      amount += Number(p.amount) || 0;
      discount += Number(p.discount) || 0;
      if (p.method === 'Cash') cash += Number(p.amount) || 0;
      else if (p.method === 'bKash') bkash += Number(p.amount) || 0;
      else if (p.method === 'Nagad') nagad += Number(p.amount) || 0;
      else if (p.method === 'Pay Bill') payBill += Number(p.amount) || 0;
      if (p.is_partial) partialCount += 1;
    }

    return {
      count: filteredPayments.length,
      amount,
      discount,
      cash,
      bkash,
      nagad,
      payBill,
      partialCount,
    };
  }, [filteredPayments]);

  const buildRows = (mode: GroupMode): SummaryRow[] => {
    const map = new Map<string, SummaryRow>();
    for (const p of filteredPayments) {
      const cust = customerMap.get(p.customer_id);
      const rawLabel =
        mode === 'collector'
          ? p.collected_by || 'অনির্ধারিত'
          : mode === 'area'
          ? p.area || cust?.area || 'অনির্ধারিত'
          : p.pop || cust?.pop || 'POP নির্ধারিত নয়';
      const label = rawLabel.trim() || 'অনির্ধারিত';

      const row = map.get(label) || {
        label,
        count: 0,
        cash: 0,
        bkash: 0,
        nagad: 0,
        payBill: 0,
        discount: 0,
        partialCount: 0,
        total: 0,
      };
      const amt = Number(p.amount) || 0;
      row.count += 1;
      row.total += amt;
      row.discount += Number(p.discount) || 0;
      if (p.method === 'Cash') row.cash += amt;
      else if (p.method === 'bKash') row.bkash += amt;
      else if (p.method === 'Nagad') row.nagad += amt;
      else if (p.method === 'Pay Bill') row.payBill += amt;
      if (p.is_partial) row.partialCount += 1;
      map.set(label, row);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  };

  const collectorRows = useMemo(() => buildRows('collector'), [filteredPayments, customerMap]);
  const areaRows = useMemo(() => buildRows('area'), [filteredPayments, customerMap]);
  const popRows = useMemo(() => buildRows('pop'), [filteredPayments, customerMap]);

  const activeRows =
    groupMode === 'collector' ? collectorRows : groupMode === 'area' ? areaRows : popRows;
  const activeTitle =
    groupMode === 'collector' ? 'কালেক্টর' : groupMode === 'area' ? 'এরিয়া' : 'POP';

  function handleExport(format: 'xlsx' | 'csv') {
    const rows = activeRows.map((r, idx) => ({
      ক্রমিক: idx + 1,
      [activeTitle]: r.label,
      'আদায় সংখ্যা': r.count,
      'আংশিক পেমেন্ট': r.partialCount,
      'ক্যাশ (৳)': r.cash,
      'বিকাশ (৳)': r.bkash,
      'নগদ (৳)': r.nagad,
      'পে বিল (৳)': r.payBill,
      'ছাড় / ডিসকাউন্ট (৳)': r.discount,
      'মোট আদায় (৳)': r.total,
    }));
    exportGenericRowsToSpreadsheet(
      rows,
      `${activeTitle}_Report`,
      format,
      `collection-${groupMode}-${fromDate}-to-${toDate}`
    );
  }

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFromDate(today);
                setToDate(today);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                fromDate === today && toDate === today
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              আজ
            </button>
            <button
              type="button"
              onClick={() => {
                setFromDate(monthStart);
                setToDate(today);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                fromDate === monthStart && toDate === today
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              এই মাস
            </button>
            <button
              type="button"
              onClick={() => {
                const prev = getPreviousMonthRange(today);
                setFromDate(prev.from);
                setToDate(prev.to);
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              গত মাস
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              disabled={activeRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={activeRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>প্রিন্ট রিপোর্ট</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">শুরুর তারিখ</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">শেষ তারিখ</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex bg-slate-100 p-1 rounded-lg">
            {(
              [
                ['collector', 'কালেক্টর ভিত্তিক'],
                ['area', 'এরিয়া ভিত্তিক'],
                ['pop', 'POP ভিত্তিক'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setGroupMode(key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  groupMode === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-3 mb-4 text-center">
        <h2 className="text-xl font-bold text-slate-900">{companyName}</h2>
        <p className="text-xs text-slate-600">
          {companyAddress} · হেল্পলাইন: {companyPhone}
        </p>
        <p className="text-sm font-bold text-slate-900 mt-1">
          {activeTitle} ভিত্তিক আদায় রিপোর্ট ({fromDate} থেকে {toDate})
        </p>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">মোট আদায়</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatTaka(totals.amount)}
          </div>
          <div className="text-[11px] text-slate-500">{totals.count} টি রিসিট</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">ক্যাশ</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatTaka(totals.cash)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">বিকাশ</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatTaka(totals.bkash)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">নগদ</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatTaka(totals.nagad)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">পে বিল</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatTaka(totals.payBill)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">মোট ছাড় / আংশিক</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">
            {formatTaka(totals.discount)}
          </div>
          <div className="text-[11px] text-slate-500">{totals.partialCount} টি আংশিক পেমেন্ট</div>
        </div>
      </div>

      {/* Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {activeTitle} অনুযায়ী বিস্তারিত আদায় ({fromDate} থেকে {toDate})
          </h3>
          <span className="text-xs font-mono text-slate-500">{activeRows.length} টি গ্রুপ</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2.5 px-4 font-semibold">{activeTitle}</th>
                <th className="py-2.5 px-4 font-semibold text-right">রিসিট</th>
                <th className="py-2.5 px-4 font-semibold text-right">ক্যাশ</th>
                <th className="py-2.5 px-4 font-semibold text-right">বিকাশ</th>
                <th className="py-2.5 px-4 font-semibold text-right">নগদ</th>
                <th className="py-2.5 px-4 font-semibold text-right">পে বিল</th>
                <th className="py-2.5 px-4 font-semibold text-right">ছাড়</th>
                <th className="py-2.5 px-4 font-semibold text-right">মোট আদায়</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {activeRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                    নির্বাচিত তারিখের মধ্যে কোনো আদায়ের তথ্য পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                activeRows.map((row) => (
                  <tr key={row.label} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {row.label}
                      {row.partialCount > 0 && (
                        <span className="ml-2 text-[11px] font-normal text-amber-700">
                          ({row.partialCount} আংশিক)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.count}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatTaka(row.cash)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatTaka(row.bkash)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatTaka(row.nagad)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatTaka(row.payBill)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                      {row.discount > 0 ? formatTaka(row.discount) : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {formatTaka(row.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {activeRows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900 text-xs">
                  <td className="py-2.5 px-4">সর্বমোট</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{totals.count}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatTaka(totals.cash)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatTaka(totals.bkash)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatTaka(totals.nagad)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatTaka(totals.payBill)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-800">
                    {formatTaka(totals.discount)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-800">
                    {formatTaka(totals.amount)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
