import { useState, type FormEvent } from 'react';
import { Banknote, X } from 'lucide-react';
import { addOneMonthYmd, formatBalanceLabel, formatTaka } from '../lib/api';
import { collectBillRecord } from '../lib/firestoreService';
import type { Customer, UserInfo } from '../types/isp';

interface CollectBillModalProps {
  workspaceId: string;
  currentUser: UserInfo;
  customer: Customer;
  today: string;
  onClose: () => void;
  onCollected: (message: string) => void;
}

export function CollectBillModal({
  workspaceId,
  currentUser,
  customer,
  today,
  onClose,
  onCollected,
}: CollectBillModalProps) {
  const defaultAmount = customer.balance < 0 ? Math.abs(customer.balance) : customer.monthly_bill;
  const baseExpiry = customer.expiry_date >= today ? customer.expiry_date : today;
  const suggestedNextExpiry = addOneMonthYmd(baseExpiry);

  const [amount, setAmount] = useState<number>(defaultAmount);
  const [method, setMethod] = useState<'Cash' | 'bKash' | 'Nagad'>('Cash');
  const [extendMonth, setExtendMonth] = useState(true);
  const [customNewExpiry, setCustomNewExpiry] = useState(suggestedNextExpiry);
  const [reEnableStatus, setReEnableStatus] = useState(true);
  const [note, setNote] = useState('মাসিক ইন্টারনেট বিল');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const projectedBalance = customer.balance + (Number(amount) || 0);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const msg = await collectBillRecord(
        workspaceId,
        customer,
        {
          amount,
          method,
          extendMonth,
          customNewExpiry: extendMonth ? customNewExpiry : customer.expiry_date,
          reEnableStatus,
          note,
        },
        currentUser
      );
      onCollected(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'বিল আদায় করতে সমস্যা হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Banknote className="w-5 h-5 text-blue-700" />
            <h3 className="text-lg font-bold text-slate-900">বিল আদায় (Collect Bill)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-sm space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">{customer.full_name}</span>
              <span className="font-mono text-xs text-slate-600">
                {customer.customer_code} · {customer.pppoe_username}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
              <span>মাসিক বিল: {formatTaka(customer.monthly_bill)}</span>
              <span className={customer.balance < 0 ? 'font-semibold text-red-600' : 'text-emerald-700'}>
                বর্তমান অবস্থা: {formatBalanceLabel(customer.balance)}
              </span>
            </div>
            <div className="text-xs text-slate-600">
              বর্তমান মেয়াদ: <span className="font-mono">{customer.expiry_date}</span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">জমার পরিমাণ (৳) *</label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">পেমেন্ট মাধ্যম *</label>
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-lg">
                {(['Cash', 'bKash', 'Nagad'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      method === m
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m === 'Cash' ? 'ক্যাশ' : m === 'bKash' ? 'বিকাশ' : 'নগদ'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={extendMonth}
                onChange={(e) => setExtendMonth(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>মেয়াদ ১ মাস বাড়ান (Auto Extend 1 Month)</span>
            </label>

            {extendMonth && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  নতুন মেয়াদ শেষের তারিখ
                </label>
                <input
                  type="date"
                  required
                  value={customNewExpiry}
                  onChange={(e) => setCustomNewExpiry(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {customer.status === 'disabled' && (
              <label className="flex items-center gap-2.5 text-sm text-emerald-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reEnableStatus}
                  onChange={(e) => setReEnableStatus(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>বিল আদায়ের পর গ্রাহকের স্ট্যাটাস পুনরায় চালু (Active) করুন</span>
              </label>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">মন্তব্য (ঐচ্ছিক)</label>
            <input
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="যেমন: ডিসেম্বর মাসের বিল"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600 pt-2 border-t border-slate-200">
            <span>জমার পর নতুন ব্যালেন্স:</span>
            <span className="font-mono font-semibold text-slate-900">
              {formatBalanceLabel(projectedBalance)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'প্রসেস হচ্ছে...' : 'বিল নিশ্চিত করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
