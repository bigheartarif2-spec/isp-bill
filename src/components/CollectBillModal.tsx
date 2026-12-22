import { useState, type FormEvent } from 'react';
import { Banknote, X } from 'lucide-react';
import { addOneMonthYmd, formatBalanceLabel, formatTaka } from '../lib/api';
import { collectBillRecord } from '../lib/firestoreService';
import type { Customer, PaymentMethod, UserInfo } from '../types/isp';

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
  const expectedFullDue = customer.balance < 0 ? Math.abs(customer.balance) : customer.monthly_bill;
  const baseExpiry = customer.expiry_date >= today ? customer.expiry_date : today;
  const suggestedNextExpiry = addOneMonthYmd(baseExpiry);

  const [amount, setAmount] = useState<number>(defaultAmount);
  const [discount, setDiscount] = useState<number>(0);
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [extendMonth, setExtendMonth] = useState(true);
  const [customNewExpiry, setCustomNewExpiry] = useState(suggestedNextExpiry);
  const [reEnableStatus, setReEnableStatus] = useState(true);
  const [isPartialOverride, setIsPartialOverride] = useState<boolean | null>(null);
  const [note, setNote] = useState('মাসিক ইন্টারনেট বিল');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const safeAmount = Math.max(0, Number(amount) || 0);
  const safeDiscount = Math.max(0, Number(discount) || 0);
  const totalSettled = safeAmount + safeDiscount;
  const projectedBalance = customer.balance + totalSettled;
  const autoPartial = expectedFullDue > 0 && totalSettled > 0 && totalSettled < expectedFullDue;
  const isPartial = isPartialOverride ?? autoPartial;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (totalSettled <= 0) {
      setError('জমা বা ছাড়ের পরিমাণ অবশ্যই ১ টাকা বা তার বেশি হতে হবে।');
      return;
    }
    setSubmitting(true);
    try {
      const msg = await collectBillRecord(
        workspaceId,
        customer,
        {
          amount: safeAmount,
          discount: safeDiscount,
          isPartial,
          method,
          extendMonth,
          customNewExpiry: extendMonth ? customNewExpiry : customer.expiry_date,
          reEnableStatus,
          note: note.trim() || (isPartial ? 'আংশিক বিল পরিশোধ' : 'মাসিক ইন্টারনেট বিল'),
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
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Banknote className="w-5 h-5 text-blue-700" />
            <h3 className="text-lg font-bold text-slate-900">বিল আদায়</h3>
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
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 truncate">{customer.full_name}</span>
              <span className="font-mono text-xs text-slate-600 shrink-0">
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

          {/* Quick preset buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {customer.balance < 0 && (
              <button
                type="button"
                onClick={() => {
                  setAmount(Math.abs(customer.balance));
                  setDiscount(0);
                  setIsPartialOverride(null);
                  setExtendMonth(true);
                }}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                সম্পূর্ণ বকেয়া ({formatTaka(Math.abs(customer.balance))})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAmount(customer.monthly_bill);
                setDiscount(0);
                setIsPartialOverride(null);
                setExtendMonth(true);
              }}
              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
            >
              মাসিক বিল ({formatTaka(customer.monthly_bill)})
            </button>
            {expectedFullDue > 100 && (
              <button
                type="button"
                onClick={() => {
                  setAmount(Math.floor(expectedFullDue / 2));
                  setDiscount(0);
                  setIsPartialOverride(true);
                  setExtendMonth(false);
                }}
                className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md cursor-pointer"
              >
                আংশিক (৫০%)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">নগদ/ডিজিটাল জমা (৳) *</label>
              <input
                type="number"
                required
                min={0}
                value={amount}
                onChange={(e) => {
                  setAmount(Number(e.target.value));
                  setIsPartialOverride(null);
                }}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">ছাড় / ডিসকাউন্ট (৳)</label>
              <input
                type="number"
                min={0}
                value={discount}
                onChange={(e) => {
                  setDiscount(Math.max(0, Number(e.target.value) || 0));
                  setIsPartialOverride(null);
                }}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">পেমেন্ট মাধ্যম *</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-lg">
              {(['Cash', 'bKash', 'Nagad', 'Pay Bill'] as const).map((m) => (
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
                  {m === 'Cash'
                    ? 'ক্যাশ'
                    : m === 'bKash'
                    ? 'বিকাশ'
                    : m === 'Nagad'
                    ? 'নগদ'
                    : 'পে বিল'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isPartial}
                onChange={(e) => setIsPartialOverride(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span>আংশিক পেমেন্ট হিসেবে চিহ্নিত করুন (মেমোতে দেখাবে)</span>
            </label>

            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={extendMonth}
                onChange={(e) => setExtendMonth(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>মেয়াদ ১ মাস বাড়ান</span>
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
                <span>বিল আদায়ের পর গ্রাহকের স্ট্যাটাস পুনরায় চালু করুন</span>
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

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
            <div className="flex items-center justify-between text-slate-600">
              <span>মোট সমন্বয় (জমা + ছাড়):</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatTaka(safeAmount)}
                {safeDiscount > 0 ? ` + ${formatTaka(safeDiscount)} = ${formatTaka(totalSettled)}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>জমার পর নতুন ব্যালেন্স:</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatBalanceLabel(projectedBalance)}
              </span>
            </div>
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
