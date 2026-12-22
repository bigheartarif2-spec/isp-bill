import { useState, type FormEvent } from 'react';
import { Clock, X } from 'lucide-react';
import { addOneMonthYmd, formatBalanceLabel } from '../lib/api';
import { addDaysToYmd, clearDueRecharge, grantDueRecharge } from '../lib/firestoreService';
import type { Customer, UserInfo } from '../types/isp';

interface DueRechargeModalProps {
  workspaceId: string;
  currentUser: UserInfo;
  customer: Customer;
  today: string;
  onClose: () => void;
  onCompleted: (message: string) => void;
}

type DurationPreset = '3d' | '7d' | '1m' | 'custom';

export function DueRechargeModal({
  workspaceId,
  currentUser,
  customer,
  today,
  onClose,
  onCompleted,
}: DueRechargeModalProps) {
  const baseDate = customer.expiry_date >= today ? customer.expiry_date : today;
  const presetDates = {
    '3d': addDaysToYmd(baseDate, 3),
    '7d': addDaysToYmd(baseDate, 7),
    '1m': addOneMonthYmd(baseDate),
  };

  const [preset, setPreset] = useState<DurationPreset>('7d');
  const [newExpiry, setNewExpiry] = useState<string>(presetDates['7d']);
  const [note, setNote] = useState<string>(customer.due_recharge_note || '');
  const [submitting, setSubmitting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');

  function selectPreset(next: DurationPreset) {
    setPreset(next);
    if (next === '3d' || next === '7d' || next === '1m') {
      setNewExpiry(presetDates[next]);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newExpiry.trim())) {
      setError('সঠিক মেয়াদের তারিখ নির্বাচন করুন।');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await grantDueRecharge(
        workspaceId,
        customer,
        {
          newExpiry: newExpiry.trim(),
          note: note.trim(),
        },
        currentUser
      );
      onCompleted(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'DUE রিচার্জ করতে সমস্যা হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClear() {
    setError('');
    setClearing(true);
    try {
      const msg = await clearDueRecharge(workspaceId, customer, currentUser);
      onCompleted(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'DUE রিচার্জ চিহ্ন সরাতে সমস্যা হয়েছে।');
    } finally {
      setClearing(false);
    }
  }

  const busy = submitting || clearing;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-violet-50 border border-violet-200 flex items-center justify-center text-violet-700 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <h3 className="text-base font-bold text-slate-900">DUE রিচার্জ (বকেয়া রেখে চালু)</h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-sm space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 truncate">{customer.full_name}</span>
              <span className="font-mono text-xs text-slate-600 shrink-0">
                {customer.customer_code} · {customer.pppoe_username}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
              <span>
                বর্তমান মেয়াদ: <span className="font-mono">{customer.expiry_date}</span>
              </span>
              <span
                className={
                  customer.balance < 0
                    ? 'font-semibold text-red-700'
                    : 'font-semibold text-emerald-700'
                }
              >
                {formatBalanceLabel(customer.balance)}
              </span>
            </div>
            {customer.due_recharge_active && (
              <div className="pt-1 text-xs text-violet-700 font-medium">
                বর্তমানে DUE রিচার্জ চালু আছে
                {customer.due_recharge_until ? ` (মেয়াদ: ${customer.due_recharge_until})` : ''}
              </div>
            )}
          </div>

          <div className="p-3 rounded-lg bg-violet-50 border border-violet-200 text-xs text-violet-900 leading-relaxed">
            <strong>নোট:</strong> DUE রিচার্জ দিলে লাইন চালু হবে এবং পাশে{' '}
            <strong>DUE রিচার্জ</strong> লেখা দেখাবে। গ্রাহকের বকেয়া ব্যালেন্স (
            <span className="font-mono font-semibold">{formatBalanceLabel(customer.balance)}</span>)
            একই থাকবে এবং কোনো পেমেন্ট এন্ট্রি হবে না। পরে বিল আদায় করলে লেবেলটি নিজে থেকেই সরে যাবে।
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              মেয়াদ বৃদ্ধির সময়কাল *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-lg">
              {(
                [
                  { id: '3d', label: '৩ দিন' },
                  { id: '7d', label: '৭ দিন' },
                  { id: '1m', label: '১ মাস' },
                  { id: 'custom', label: 'কাস্টম তারিখ' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectPreset(opt.id)}
                  className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    preset === opt.id
                      ? 'bg-white text-violet-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              নতুন মেয়াদ শেষের তারিখ *
            </label>
            <input
              type="date"
              required
              min={today}
              value={newExpiry}
              onChange={(e) => {
                setNewExpiry(e.target.value);
                setPreset('custom');
              }}
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              মন্তব্য / কারণ (ঐচ্ছিক)
            </label>
            <input
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="যেমন: আগামী সপ্তাহে বিল পরিশোধ করবেন"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
            <div className="flex items-center justify-between text-slate-600">
              <span>নতুন মেয়াদ:</span>
              <span className="font-mono font-semibold text-slate-900">{newExpiry}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>লাইন স্ট্যাটাস:</span>
              <span className="font-semibold text-emerald-700">চালু (Active)</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>বকেয়া ব্যালেন্স:</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatBalanceLabel(customer.balance)} (অপরিবর্তিত)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div>
              {customer.due_recharge_active && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleClear()}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {clearing ? 'সরানো হচ্ছে...' : 'DUE চিহ্ন সরান'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {submitting ? 'প্রসেস হচ্ছে...' : 'DUE রিচার্জ দিন'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
