import { useMemo } from 'react';
import { ArrowUpRight, Clock } from 'lucide-react';
import { formatTaka } from '../lib/api';
import type { Customer, Payment, PaymentMethod } from '../types/isp';

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

interface DashboardInsightsRowProps {
  allCustomers: Customer[];
  allPayments: Payment[];
  today: string;
  showPaymentBreakdown: boolean;
  onSelectPaymentMethod: (method: PaymentMethod) => void;
  onOpenDueRechargeList: () => void;
}

const METHOD_META: ReadonlyArray<{
  id: PaymentMethod;
  label: string;
  barClass: string;
  dotClass: string;
}> = [
  { id: 'Cash', label: 'ক্যাশ', barClass: 'bg-emerald-600', dotClass: 'bg-emerald-600' },
  { id: 'bKash', label: 'বিকাশ', barClass: 'bg-pink-600', dotClass: 'bg-pink-600' },
  { id: 'Nagad', label: 'নগদ', barClass: 'bg-orange-500', dotClass: 'bg-orange-500' },
  { id: 'Pay Bill', label: 'পে বিল', barClass: 'bg-indigo-600', dotClass: 'bg-indigo-600' },
];

export function DashboardInsightsRow({
  allCustomers,
  allPayments,
  today,
  showPaymentBreakdown,
  onSelectPaymentMethod,
  onOpenDueRechargeList,
}: DashboardInsightsRowProps) {
  const monthKey = today.slice(0, 7);
  const monthIdx = Math.max(0, Math.min(11, Number(today.slice(5, 7)) - 1));
  const monthLabel = BN_MONTHS[monthIdx];

  const breakdown = useMemo(() => {
    const sums: Record<PaymentMethod, number> = {
      Cash: 0,
      bKash: 0,
      Nagad: 0,
      'Pay Bill': 0,
    };
    const counts: Record<PaymentMethod, number> = {
      Cash: 0,
      bKash: 0,
      Nagad: 0,
      'Pay Bill': 0,
    };
    let total = 0;

    for (const p of allPayments) {
      if (!p.paid_at.startsWith(monthKey)) continue;
      const amt = Number(p.amount) || 0;
      const method: PaymentMethod =
        p.method === 'bKash' || p.method === 'Nagad' || p.method === 'Pay Bill'
          ? p.method
          : 'Cash';
      sums[method] += amt;
      counts[method] += 1;
      total += amt;
    }

    return { sums, counts, total };
  }, [allPayments, monthKey]);

  const dueRechargeStats = useMemo(() => {
    let count = 0;
    let totalDue = 0;
    for (const c of allCustomers) {
      if (!c.due_recharge_active) continue;
      count += 1;
      if (c.balance < 0) totalDue += Math.abs(c.balance);
    }
    return { count, totalDue };
  }, [allCustomers]);

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {showPaymentBreakdown && (
        <div
          className={`${
            showPaymentBreakdown ? 'lg:col-span-8' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl p-5 app-card`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {monthLabel} মাসের পেমেন্ট মাধ্যম অনুযায়ী আদায়
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                যেকোনো মাধ্যমে ক্লিক করে ওই তালিকার লেনদেন দেখুন
              </p>
            </div>
            <span className="text-sm font-bold font-mono tabular-nums text-emerald-700">
              মোট {formatTaka(breakdown.total)}
            </span>
          </div>

          <div
            className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex gap-0.5 mb-4"
            aria-label="পেমেন্ট মাধ্যম অনুপাত বার"
          >
            {breakdown.total > 0 ? (
              METHOD_META.map((m) => {
                const pct = (breakdown.sums[m.id] / breakdown.total) * 100;
                if (pct <= 0) return null;
                return (
                  <div
                    key={m.id}
                    style={{ width: `${pct}%` }}
                    title={`${m.label}: ${formatTaka(breakdown.sums[m.id])} (${Math.round(pct)}%)`}
                    className={`h-full transition-all duration-500 ${m.barClass}`}
                  />
                );
              })
            ) : (
              <div className="w-full h-full bg-slate-200/70" />
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {METHOD_META.map((m) => {
              const amount = breakdown.sums[m.id];
              const pct = breakdown.total > 0 ? Math.round((amount / breakdown.total) * 100) : 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectPaymentMethod(m.id)}
                  className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <span className={`w-2 h-2 rounded-full ${m.dotClass}`} aria-hidden="true" />
                      {m.label}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 group-hover:text-slate-600">
                      {pct}%
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-bold font-mono tabular-nums text-slate-900">
                    {formatTaka(amount)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {breakdown.counts[m.id]} টি রিসিট
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onOpenDueRechargeList}
        className={`${
          showPaymentBreakdown ? 'lg:col-span-4' : 'lg:col-span-12'
        } text-left rounded-xl p-5 border transition-all cursor-pointer group flex flex-col justify-between app-card ${
          dueRechargeStats.count > 0
            ? 'bg-violet-50/70 border-violet-200 hover:border-violet-300 hover:bg-violet-50'
            : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                dueRechargeStats.count > 0
                  ? 'bg-violet-100 text-violet-700 border border-violet-200'
                  : 'bg-slate-100 text-slate-500 border border-slate-200'
              }`}
            >
              <Clock className="w-4.5 h-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">DUE রিচার্জ সতর্কতা</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {dueRechargeStats.count > 0
                  ? 'বকেয়া রেখে চালু রাখা সংযোগসমূহ'
                  : 'কোনো গ্রাহক বর্তমানে DUE রিচার্জে নেই'}
              </p>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-violet-700 transition-colors shrink-0" />
        </div>

        <div className="mt-5 flex items-end justify-between gap-3">
          <div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums ${
                dueRechargeStats.count > 0 ? 'text-violet-800' : 'text-slate-700'
              }`}
            >
              {dueRechargeStats.count}{' '}
              <span className="text-xs font-sans font-semibold text-slate-600">জন গ্রাহক</span>
            </div>
            <div className="text-xs text-slate-600 mt-1">
              মোট বকেয়া:{' '}
              <span
                className={`font-mono font-bold tabular-nums ${
                  dueRechargeStats.totalDue > 0 ? 'text-red-700' : 'text-slate-700'
                }`}
              >
                {formatTaka(dueRechargeStats.totalDue)}
              </span>
            </div>
          </div>
          <span className="text-xs font-semibold text-violet-700 group-hover:underline whitespace-nowrap">
            তালিকা দেখুন
          </span>
        </div>
      </button>
    </section>
  );
}
