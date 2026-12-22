import { useState, type FormEvent } from 'react';
import { Edit3, X } from 'lucide-react';
import { formatBalanceLabel, formatTaka } from '../lib/api';
import { updatePaymentRecord } from '../lib/firestoreService';
import type { Customer, Payment, PaymentMethod, UserInfo } from '../types/isp';

interface EditPaymentModalProps {
  workspaceId: string;
  currentUser: UserInfo;
  payment: Payment;
  customer: Customer | null;
  onClose: () => void;
  onUpdated: (message: string) => void;
}

const METHOD_OPTIONS: ReadonlyArray<{ id: PaymentMethod; label: string }> = [
  { id: 'Cash', label: 'ক্যাশ' },
  { id: 'bKash', label: 'বিকাশ' },
  { id: 'Nagad', label: 'নগদ' },
  { id: 'Pay Bill', label: 'পে বিল' },
];

export function EditPaymentModal({
  workspaceId,
  currentUser,
  payment,
  customer,
  onClose,
  onUpdated,
}: EditPaymentModalProps) {
  const initialAmount = Number(payment.amount) || 0;
  const initialDiscount = Number(payment.discount ?? 0) || 0;
  const oldTotalSettled = initialAmount + initialDiscount;
  const expiryMatchesCustomer = customer !== null && customer.expiry_date === payment.new_expiry;

  const [amount, setAmount] = useState<number>(initialAmount);
  const [discount, setDiscount] = useState<number>(initialDiscount);
  const [method, setMethod] = useState<PaymentMethod>(payment.method);
  const [newExpiry, setNewExpiry] = useState<string>(payment.new_expiry);
  const [paidAt, setPaidAt] = useState<string>(payment.paid_at);
  const [isPartial, setIsPartial] = useState<boolean>(Boolean(payment.is_partial));
  const [note, setNote] = useState<string>(payment.note || '');
  const [syncCustomerBalance, setSyncCustomerBalance] = useState<boolean>(Boolean(customer));
  const [syncCustomerExpiry, setSyncCustomerExpiry] = useState<boolean>(expiryMatchesCustomer);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const safeAmount = Math.max(0, Number(amount) || 0);
  const safeDiscount = Math.max(0, Number(discount) || 0);
  const newTotalSettled = safeAmount + safeDiscount;
  const balanceDelta = newTotalSettled - oldTotalSettled;
  const projectedCustomerBalance = customer ? customer.balance + balanceDelta : null;
  const expiryChanged = newExpiry !== payment.new_expiry;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (newTotalSettled <= 0) {
      setError('জমা বা ছাড়ের পরিমাণ অবশ্যই ১ টাকা বা তার বেশি হতে হবে।');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newExpiry.trim())) {
      setError('মেয়াদের তারিখ YYYY-MM-DD ফরম্যাটে হতে হবে।');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await updatePaymentRecord(
        workspaceId,
        payment,
        {
          amount: safeAmount,
          discount: safeDiscount,
          isPartial,
          method,
          newExpiry: newExpiry.trim(),
          paidAt: paidAt.trim().slice(0, 25) || payment.paid_at,
          note: note.trim(),
          syncCustomerBalance: Boolean(customer) && syncCustomerBalance,
          syncCustomerExpiry: Boolean(customer) && syncCustomerExpiry && expiryChanged,
        },
        currentUser
      );
      onUpdated(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পেমেন্ট তথ্য আপডেট করতে সমস্যা হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Edit3 className="w-5 h-5 text-blue-700" />
            <h3 className="text-lg font-bold text-slate-900">পেমেন্ট এডিট করুন</h3>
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
              <span className="font-semibold text-slate-900 truncate">{payment.full_name}</span>
              <span className="font-mono text-xs text-slate-600 shrink-0">
                {payment.customer_code} · {payment.pppoe_username}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
              <span>আদায়কারী: {payment.collected_by}</span>
              <span className="font-mono">
                আগের মেয়াদ: {payment.previous_expiry}
              </span>
            </div>
            {customer ? (
              <div className="text-xs text-slate-600">
                বর্তমান গ্রাহক অবস্থা:{' '}
                <span
                  className={
                    customer.balance < 0 ? 'font-semibold text-red-600' : 'font-semibold text-emerald-700'
                  }
                >
                  {formatBalanceLabel(customer.balance)}
                </span>{' '}
                · মেয়াদ: <span className="font-mono">{customer.expiry_date}</span>
              </div>
            ) : (
              <div className="text-xs text-amber-700">
                গ্রাহকের প্রোফাইল তালিকায় পাওয়া যায়নি; শুধুমাত্র পেমেন্ট রিসিটটি আপডেট হবে।
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                জমার পরিমাণ (৳) *
              </label>
              <input
                type="number"
                required
                min={0}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                ছাড় / ডিসকাউন্ট (৳)
              </label>
              <input
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">পেমেন্ট মাধ্যম *</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-lg">
              {METHOD_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    method === m.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                নতুন মেয়াদ শেষের তারিখ *
              </label>
              <input
                type="date"
                required
                value={newExpiry}
                onChange={(e) => setNewExpiry(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                পেমেন্ট তারিখ ও সময়
              </label>
              <input
                type="text"
                maxLength={25}
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isPartial}
                onChange={(e) => setIsPartial(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span>আংশিক পেমেন্ট হিসেবে চিহ্নিত</span>
            </label>

            {customer && (
              <>
                <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncCustomerBalance}
                    onChange={(e) => setSyncCustomerBalance(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    গ্রাহকের ব্যালেন্স পার্থক্য অনুযায়ী সমন্বয় করুন (
                    {balanceDelta === 0
                      ? 'কোনো পরিবর্তন নেই'
                      : `${balanceDelta > 0 ? '+' : '-'}${formatTaka(Math.abs(balanceDelta))}`}
                    )
                  </span>
                </label>

                {expiryChanged && (
                  <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncCustomerExpiry}
                      onChange={(e) => setSyncCustomerExpiry(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>
                      গ্রাহকের বর্তমান মেয়াদও পরিবর্তন করে{' '}
                      <span className="font-mono font-semibold">{newExpiry}</span> করুন
                    </span>
                  </label>
                )}
              </>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">মন্তব্য (ঐচ্ছিক)</label>
            <input
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="সংশোধনের বিবরণ বা মন্তব্য"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {customer && syncCustomerBalance && projectedCustomerBalance !== null && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs space-y-1">
              <div className="flex items-center justify-between text-slate-700">
                <span>মোট সমন্বয় (আগের → নতুন):</span>
                <span className="font-mono font-semibold text-slate-900">
                  {formatTaka(oldTotalSettled)} → {formatTaka(newTotalSettled)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-700">
                <span>আপডেটের পর গ্রাহকের ব্যালেন্স:</span>
                <span className="font-mono font-semibold text-slate-900">
                  {formatBalanceLabel(projectedCustomerBalance)}
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন সেভ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
