import { useMemo } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { formatTaka } from '../lib/api';
import type { Customer, ExpenseItem, Payment } from '../types/isp';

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

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

interface DashboardKpiGridProps {
  allCustomers: Customer[];
  allPayments: Payment[];
  allExpenses: ExpenseItem[];
  today: string;
  canManageExpenses: boolean;
  onNavigatePayments: () => void;
  onNavigateExpenses: () => void;
  onNavigateCustomers: (preset: 'all' | 'active' | 'due' | 'expiring_7d' | 'newest') => void;
}

export function DashboardKpiGrid({
  allCustomers,
  allPayments,
  allExpenses,
  today,
  canManageExpenses,
  onNavigatePayments,
  onNavigateExpenses,
  onNavigateCustomers,
}: DashboardKpiGridProps) {
  const stats = useMemo(() => {
    const monthKey = today.slice(0, 7);
    const monthIdx = Math.max(0, Math.min(11, Number(today.slice(5, 7)) - 1));
    const monthNameBn = BN_MONTHS[monthIdx] ?? '';
    const plus7 = addDaysYmd(today, 7);

    let todayCollection = 0;
    let todayPaymentsCount = 0;
    let monthCollection = 0;

    for (const p of allPayments) {
      const paidDate = (p.paid_at || '').slice(0, 10);
      const paidMonth = paidDate.slice(0, 7);
      if (paidDate === today) {
        todayCollection += p.amount || 0;
        todayPaymentsCount += 1;
      }
      if (paidMonth === monthKey) {
        monthCollection += p.amount || 0;
      }
    }

    let monthExpense = 0;
    for (const e of allExpenses) {
      const key = e.month_key || (e.expense_date || '').slice(0, 7);
      if (key === monthKey) {
        monthExpense += e.amount || 0;
      }
    }

    let totalDue = 0;
    let dueCustomersCount = 0;
    let activeCustomers = 0;
    let disabledCustomers = 0;
    let expectedMonthlyBill = 0;
    let newMonthCount = 0;
    let newMonthBill = 0;
    let todayNewCount = 0;
    let expiring7dCount = 0;

    for (const c of allCustomers) {
      if (c.status === 'active') {
        activeCustomers += 1;
        expectedMonthlyBill += c.monthly_bill || 0;
      } else {
        disabledCustomers += 1;
      }

      if (c.balance < 0) {
        totalDue += Math.abs(c.balance);
        dueCustomersCount += 1;
      }

      const createdDate = (c.created_at || '').slice(0, 10);
      if (createdDate === today) {
        todayNewCount += 1;
      }
      if (createdDate.slice(0, 7) === monthKey) {
        newMonthCount += 1;
        newMonthBill += c.monthly_bill || 0;
      }

      if (c.expiry_date && c.expiry_date >= today && c.expiry_date <= plus7) {
        expiring7dCount += 1;
      }
    }

    const collectionPct =
      expectedMonthlyBill > 0
        ? Math.min(100, Math.round((monthCollection / expectedMonthlyBill) * 100))
        : 0;
    const monthProfit = monthCollection - monthExpense;

    return {
      monthNameBn,
      todayCollection,
      todayPaymentsCount,
      monthCollection,
      expectedMonthlyBill,
      collectionPct,
      totalDue,
      dueCustomersCount,
      monthExpense,
      monthProfit,
      newMonthCount,
      newMonthBill,
      totalCustomers: allCustomers.length,
      todayNewCount,
      activeCustomers,
      disabledCustomers,
      expiring7dCount,
    };
  }, [allCustomers, allPayments, allExpenses, today]);

  return (
    <div className="space-y-3.5">
      {/* Row 1: 5 Colorful Financial & Growth Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {/* Today's Collection */}
        <button
          type="button"
          onClick={onNavigatePayments}
          className="group text-left bg-white border border-emerald-200/90 border-t-[3px] border-t-emerald-500 rounded-xl p-4 shadow-xs hover:shadow-md hover:border-emerald-300 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">আজকের কালেকশন</span>
            </div>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatTaka(stats.todayCollection)}
            </span>
            <ArrowUpRight className="w-4 h-4 text-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-medium">
            <span className="font-mono tabular-nums">{stats.todayPaymentsCount}</span> টি পেমেন্ট
          </div>
        </button>

        {/* Monthly Collection + Progress */}
        <button
          type="button"
          onClick={onNavigatePayments}
          className="group text-left bg-white border border-blue-200/90 border-t-[3px] border-t-blue-600 rounded-xl p-4 shadow-xs hover:shadow-md hover:border-blue-300 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-800">
              <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
              <span className="truncate">{stats.monthNameBn} মাসে আদায়</span>
            </div>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-blue-700">
              {formatTaka(stats.monthCollection)}
            </span>
            <ArrowUpRight className="w-4 h-4 text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </div>
          <div className="mt-2 space-y-1">
            <div className="w-full h-1.5 rounded-full bg-blue-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-300"
                style={{ width: `${stats.collectionPct}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-500 font-medium truncate">
              মাসে আসার কথা{' '}
              <span className="font-mono tabular-nums">{formatTaka(stats.expectedMonthlyBill)}</span> ·{' '}
              <span className="font-mono tabular-nums font-semibold text-blue-700">
                {stats.collectionPct}%
              </span>
            </div>
          </div>
        </button>

        {/* Total Due */}
        <button
          type="button"
          onClick={() => onNavigateCustomers('due')}
          className="group text-left bg-white border border-rose-200/90 border-t-[3px] border-t-rose-500 rounded-xl p-4 shadow-xs hover:shadow-md hover:border-rose-300 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <span className="truncate">মোট বকেয়া</span>
            </div>
            <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-rose-600">
              {formatTaka(stats.totalDue)}
            </span>
            <ArrowUpRight className="w-4 h-4 text-rose-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-medium">
            <span className="font-mono tabular-nums">{stats.dueCustomersCount}</span> জন গ্রাহকের কাছে
          </div>
        </button>

        {/* Monthly Profit */}
        <button
          type="button"
          onClick={canManageExpenses ? onNavigateExpenses : onNavigatePayments}
          className={`group text-left bg-white border-t-[3px] rounded-xl p-4 shadow-xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between border ${
            stats.monthProfit >= 0
              ? 'border-teal-200/90 border-t-teal-500 hover:border-teal-300'
              : 'border-rose-200/90 border-t-rose-600 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className={`flex items-center gap-1.5 text-xs font-semibold ${
                stats.monthProfit >= 0 ? 'text-teal-800' : 'text-rose-800'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  stats.monthProfit >= 0 ? 'bg-teal-500' : 'bg-rose-600'
                }`}
              />
              <span className="truncate">{stats.monthNameBn} মাসের লাভ</span>
            </div>
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                stats.monthProfit >= 0
                  ? 'bg-teal-50 text-teal-600'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                stats.monthProfit >= 0 ? 'text-teal-700' : 'text-rose-600'
              }`}
            >
              {formatTaka(stats.monthProfit)}
            </span>
            <ArrowUpRight
              className={`w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ${
                stats.monthProfit >= 0 ? 'text-teal-500' : 'text-rose-500'
              }`}
            />
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-medium">
            খরচ <span className="font-mono tabular-nums">{formatTaka(stats.monthExpense)}</span>
          </div>
        </button>

        {/* New Connections this Month */}
        <button
          type="button"
          onClick={() => onNavigateCustomers('newest')}
          className="group text-left bg-white border border-indigo-200/90 border-t-[3px] border-t-indigo-500 rounded-xl p-4 shadow-xs hover:shadow-md hover:border-indigo-300 transition-all cursor-pointer flex flex-col justify-between sm:col-span-2 lg:col-span-1"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
              <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
              <span className="truncate">{stats.monthNameBn} মাসে নতুন সংযোগ</span>
            </div>
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-indigo-700">
              {stats.newMonthCount} <span className="text-sm font-sans font-semibold text-slate-600">টি</span>
            </span>
            <ArrowUpRight className="w-4 h-4 text-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-medium">
            মাসিক বিল <span className="font-mono tabular-nums">{formatTaka(stats.newMonthBill)}</span>
          </div>
        </button>
      </section>

      {/* Row 2: 4 Compact Clickable Status Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => onNavigateCustomers('all')}
          className="group px-5 py-4 text-left flex items-center justify-between gap-3 hover:bg-indigo-50/60 transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <Users className="w-4 h-4 text-indigo-500 shrink-0" />
              <span>মোট গ্রাহক</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              আজ নতুন <span className="font-mono tabular-nums">{stats.todayNewCount}</span>
            </div>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-indigo-700 shrink-0">
            {stats.totalCustomers}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateCustomers('active')}
          className="group px-5 py-4 text-left flex items-center justify-between gap-3 hover:bg-emerald-50/60 transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>চালু</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">সংযোগ চলছে</div>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700 shrink-0">
            {stats.activeCustomers}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateCustomers('due')}
          className="group px-5 py-4 text-left flex items-center justify-between gap-3 hover:bg-rose-50/60 transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
              <span>বিল বাকি</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              বন্ধ/বাতিল <span className="font-mono tabular-nums">{stats.disabledCustomers}</span>
            </div>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-rose-600 shrink-0">
            {stats.dueCustomersCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateCustomers('expiring_7d')}
          className="group px-5 py-4 text-left flex items-center justify-between gap-3 hover:bg-amber-50/60 transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <CalendarClock className="w-4 h-4 text-amber-500 shrink-0" />
              <span>৭ দিনে মেয়াদ শেষ</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">আগে থেকে যোগাযোগ করুন</div>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-amber-600 shrink-0">
            {stats.expiring7dCount}
          </span>
        </button>
      </section>
    </div>
  );
}
