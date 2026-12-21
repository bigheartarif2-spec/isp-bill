import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CheckCircle2, History, X } from 'lucide-react';
import { formatTaka } from '../lib/api';
import { fetchBillingRuns, generateMonthlyBillsForWorkspace } from '../lib/firestoreService';
import type { BillingRunItem, Customer, UserInfo } from '../types/isp';

interface MonthlyBillGeneratorModalProps {
  workspaceId: string;
  currentUser: UserInfo;
  allCustomers: Customer[];
  today: string;
  onClose: () => void;
  onGenerated: (message: string) => Promise<void> | void;
}

export function MonthlyBillGeneratorModal({
  workspaceId,
  currentUser,
  allCustomers,
  today,
  onClose,
  onGenerated,
}: MonthlyBillGeneratorModalProps) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [includeDisabled, setIncludeDisabled] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [runs, setRuns] = useState<BillingRunItem[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(true);

  useEffect(() => {
    let active = true;
    fetchBillingRuns(workspaceId)
      .then((data) => {
        if (active) setRuns(data);
      })
      .catch(() => {
        if (active) setRuns([]);
      })
      .finally(() => {
        if (active) setLoadingRuns(false);
      });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const preview = useMemo(() => {
    let eligibleCount = 0;
    let alreadyBilledCount = 0;
    let skippedDisabledCount = 0;
    let zeroBillCount = 0;
    let totalAmount = 0;

    for (const c of allCustomers) {
      if (!includeDisabled && c.status !== 'active') {
        skippedDisabledCount += 1;
        continue;
      }
      if (c.monthly_bill <= 0) {
        zeroBillCount += 1;
        continue;
      }
      if (c.last_billed_month === month) {
        alreadyBilledCount += 1;
        continue;
      }
      eligibleCount += 1;
      totalAmount += Number(c.monthly_bill) || 0;
    }

    return {
      eligibleCount,
      alreadyBilledCount,
      skippedDisabledCount,
      zeroBillCount,
      totalAmount,
    };
  }, [allCustomers, includeDisabled, month]);

  async function handleGenerate() {
    setError('');
    if (!/^\d{4}-\d{2}$/.test(month)) {
      setError('সঠিক মাস নির্বাচন করুন।');
      return;
    }
    if (preview.eligibleCount === 0) {
      setError('এই মাসের জন্য বিল যোগ করার মতো কোনো বাকি গ্রাহক নেই।');
      return;
    }
    setGenerating(true);
    setProgress({ done: 0, total: preview.eligibleCount });
    try {
      const res = await generateMonthlyBillsForWorkspace({
        workspaceId,
        month,
        customers: allCustomers,
        includeDisabled,
        actorUser: currentUser,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      await onGenerated(res.message);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'মাসিক বিল জেনারেট করতে সমস্যা হয়েছে।');
    } finally {
      setGenerating(false);
      setProgress(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <CalendarPlus className="w-5 h-5 text-blue-700" />
            <div>
              <h3 className="text-lg font-bold text-slate-900">মাসিক অটো-বিল জেনারেটর</h3>
              <p className="text-xs text-slate-500">
                নির্বাচিত মাসের বিল এক ক্লিকেই গ্রাহকদের বকেয়ায় যুক্ত করুন।
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={generating}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                বিলের মাস নির্বাচন করুন
              </label>
              <input
                type="month"
                value={month}
                disabled={generating}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDisabled}
                disabled={generating}
                onChange={(e) => setIncludeDisabled(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>বন্ধ (Disabled) গ্রাহকদেরও অন্তর্ভুক্ত করুন</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg">
              <div className="text-[11px] font-medium text-blue-800">বিল যোগ হবে</div>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-900 mt-1">
                {preview.eligibleCount}
              </div>
              <div className="text-[11px] text-blue-700">জন গ্রাহক</div>
            </div>

            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg">
              <div className="text-[11px] font-medium text-emerald-800">মোট বিলের টাকা</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-900 mt-1">
                {formatTaka(preview.totalAmount)}
              </div>
              <div className="text-[11px] text-emerald-700">বকেয়ায় যুক্ত হবে</div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-[11px] font-medium text-slate-600">আগেই বিল হয়েছে</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {preview.alreadyBilledCount}
              </div>
              <div className="text-[11px] text-slate-500">বাদ যাবে (ডুপ্লিকেট নয়)</div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-[11px] font-medium text-slate-600">বাদ দেওয়া</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {preview.skippedDisabledCount + preview.zeroBillCount}
              </div>
              <div className="text-[11px] text-slate-500">বন্ধ / ০ টাকা বিল</div>
            </div>
          </div>

          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
            একই মাসে দুবার ক্লিক করলেও কোনো গ্রাহকের বিল দ্বিতীয়বার যোগ হবে না। শুধুমাত্র যাদের <span className="font-mono font-semibold">{month}</span> মাসের বিল এখনো তৈরি হয়নি, তাদের মাসিক বিল বকেয়ায় যুক্ত হবে।
          </div>

          {progress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>বিল জেনারেট হচ্ছে...</span>
                <span className="font-mono tabular-nums">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1 border-b border-slate-200 pb-5">
            <button
              type="button"
              onClick={onClose}
              disabled={generating}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="button"
              disabled={generating || preview.eligibleCount === 0}
              onClick={() => void handleGenerate()}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {generating
                  ? 'প্রসেস হচ্ছে...'
                  : `${preview.eligibleCount} জন গ্রাহকের বিল জেনারেট করুন`}
              </span>
            </button>
          </div>

          {/* History */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="w-4 h-4 text-slate-500" />
              <span>পূর্বের বিল জেনারেট ইতিহাস</span>
            </div>
            {loadingRuns ? (
              <p className="text-xs text-slate-500">ইতিহাস লোড হচ্ছে...</p>
            ) : runs.length === 0 ? (
              <p className="text-xs text-slate-500">এখনো কোনো অটো-বিল জেনারেট করা হয়নি।</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3 font-semibold">মাস</th>
                      <th className="py-2 px-3 font-semibold text-right">গ্রাহক</th>
                      <th className="py-2 px-3 font-semibold text-right">মোট টাকা</th>
                      <th className="py-2 px-3 font-semibold">করেছেন</th>
                      <th className="py-2 px-3 font-semibold text-right">সময়</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {runs.slice(0, 8).map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900">{r.month}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{r.billed_count}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {formatTaka(r.total_amount)}
                        </td>
                        <td className="py-2 px-3 text-slate-700">{r.run_by}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                          {r.created_at.slice(0, 10)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
