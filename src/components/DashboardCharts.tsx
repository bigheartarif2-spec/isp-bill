import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatTaka } from '../lib/api';
import type { Customer, Payment } from '../types/isp';

interface DashboardChartsProps {
  allCustomers: Customer[];
  allPayments: Payment[];
  today: string;
}

const BN_MONTHS = [
  'জানু',
  'ফেব্রু',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টে',
  'অক্টো',
  'নভে',
  'ডিসে',
];

function getLast6MonthKeys(today: string): Array<{ key: string; label: string }> {
  const [y, m] = today.slice(0, 7).split('-').map(Number);
  const result: Array<{ key: string; label: string }> = [];
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    const yy = dt.getUTCFullYear();
    const mm = dt.getUTCMonth();
    const key = `${yy}-${String(mm + 1).padStart(2, '0')}`;
    result.push({ key, label: `${BN_MONTHS[mm]} ${String(yy).slice(-2)}` });
  }
  return result;
}

export function DashboardCharts({ allCustomers, allPayments, today }: DashboardChartsProps) {
  const monthlyCollectionData = useMemo(() => {
    const months = getLast6MonthKeys(today);
    const totals = new Map<string, number>();
    const discounts = new Map<string, number>();

    for (const m of months) {
      totals.set(m.key, 0);
      discounts.set(m.key, 0);
    }

    for (const p of allPayments) {
      const mk = p.paid_at.slice(0, 7);
      if (totals.has(mk)) {
        totals.set(mk, (totals.get(mk) || 0) + (Number(p.amount) || 0));
        discounts.set(mk, (discounts.get(mk) || 0) + (Number(p.discount) || 0));
      }
    }

    return months.map((m) => ({
      month: m.label,
      collection: totals.get(m.key) || 0,
      discount: discounts.get(m.key) || 0,
    }));
  }, [allPayments, today]);

  const packageData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of allCustomers) {
      const key = c.package_name.trim() || 'অনির্ধারিত';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [allCustomers]);

  const areaData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of allCustomers) {
      const key = c.area.trim() || 'অনির্ধারিত';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [allCustomers]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* 6-month collection trend */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-slate-900">গত ৬ মাসের বিল আদায়</h3>
          <p className="text-xs text-slate-500 mt-0.5">মাস অনুযায়ী মোট কালেকশন ট্রেন্ড</p>
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={monthlyCollectionData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fill: '#475569', fontSize: 11 }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#64748b', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `৳${Number(v) >= 1000 ? `${Math.round(Number(v) / 1000)}k` : v}`}
              />
              <Tooltip
                formatter={(value: unknown, name: unknown) => [
                  formatTaka(Number(value) || 0),
                  name === 'collection' ? 'আদায়' : 'ছাড়',
                ]}
                contentStyle={{
                  backgroundColor: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="collection" fill="#1d4ed8" radius={[6, 6, 0, 0]} maxBarSize={44} />
              <Bar dataKey="discount" fill="#d97706" radius={[6, 6, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Package distribution */}
      <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-slate-900">প্যাকেজ অনুযায়ী গ্রাহক</h3>
          <p className="text-xs text-slate-500 mt-0.5">শীর্ষ প্যাকেজসমূহ</p>
        </div>
        {packageData.length === 0 ? (
          <div className="h-[260px] flex items-center justify-center text-xs text-slate-500">
            কোনো গ্রাহকের তথ্য নেই
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart
                data={packageData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={84}
                  tick={{ fill: '#334155', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) => [`${Number(value) || 0} জন`, 'গ্রাহক']}
                  contentStyle={{
                    backgroundColor: '#fff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" fill="#059669" radius={[0, 5, 5, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Area distribution */}
      <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-slate-900">এরিয়া অনুযায়ী গ্রাহক</h3>
          <p className="text-xs text-slate-500 mt-0.5">শীর্ষ এরিয়াসমূহ</p>
        </div>
        {areaData.length === 0 ? (
          <div className="h-[260px] flex items-center justify-center text-xs text-slate-500">
            কোনো গ্রাহকের তথ্য নেই
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart
                data={areaData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={84}
                  tick={{ fill: '#334155', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) => [`${Number(value) || 0} জন`, 'গ্রাহক']}
                  contentStyle={{
                    backgroundColor: '#fff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" fill="#0f172a" radius={[0, 5, 5, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
