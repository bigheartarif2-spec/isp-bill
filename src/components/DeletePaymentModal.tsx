import { useState, type FormEvent } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { formatBalanceLabel, formatMethodBn, formatTaka } from '../lib/api';
import { deletePaymentRecord } from '../lib/firestoreService';
import type { Customer, Payment, UserInfo } from '../types/isp';

interface DeletePaymentModalProps {
  workspaceId: string;
  currentUser: UserInfo;
  payment: Payment;
  customer: Customer | null;
  onClose: () => void;
  onDeleted: (message: string) => void;
}

export function DeletePaymentModal({
  workspaceId,
  currentUser,
  payment,
  customer,
  onClose,
  onDeleted,
}: DeletePaymentModalProps) {
  const payAmount = Number(payment.amount) || 0;
  const payDiscount = Number(payment.discount ?? 0) || 0;
  const totalSettled = payAmount + payDiscount;
  const canRevertExpiry =
    customer !== null &&
    customer.expiry_date === payment.new_expiry &&
    payment.previous_expiry !== payment.new_expiry;

  const [revertBalance, setRevertBalance] = useState<boolean>(Boolean(customer));
  const [revertExpiry, setRevertExpiry] = useState<boolean>(canRevertExpiry);
  const [reason, setReason] = useState<string>('');
  const [confirmed, setConfirmed] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const projectedBalance = customer ? customer.balance - totalSettled : null;

  async function handleConfirmDelete(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!confirmed) {
      setError('মুছে ফেলার আগে নিচের নিশ্চিতকরণ বক্সে টিক দিন।');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await deletePaymentRecord(
        workspaceId,
        payment,
        {
          revertBalance: Boolean(customer) && revertBalance,
          revertExpiry: Boolean(customer) && canRevertExpiry && revertExpiry,
          reason: reason.trim(),
        },
        currentUser
      );
      onDeleted(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পেমেন্ট রেকর্ডটি মুছতে সমস্যা হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3 className="text-base font-bold text-slate-900">পেমেন্ট ডিলেট নিশ্চিতকরণ</h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleConfirmDelete} className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            এই পেমেন্ট লেনদেনটি সরাসরি মুছে ফেলা হবে না। অনুগ্রহ করে তথ্যগুলো যাচাই করে নিচে নিশ্চিত
            করুন — স্থায়ীভাবে মুছে ফেললে এটি আর ফিরিয়ে আনা যাবে না।
          </p>

          <div className="p-3.5 bg-red-50/60 border border-red-200 rounded-lg text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">{payment.full_name}</span>
              <span className="font-mono text-slate-600">
                {payment.customer_code} · {payment.pppoe_username}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-700">
              <span>তারিখ ও সময়:</span>
              <span className="font-mono">{payment.paid_at}</span>
            </div>
            <div className="flex items-center justify-between text-slate-700">
              <span>মাধ্যম:</span>
              <span className="font-semibold">{formatMethodBn(payment.method)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-700">
              <span>আদায়ের পরিমাণ:</span>
              <span className="font-mono font-bold text-red-700">
                {formatTaka(payAmount)}
                {payDiscount > 0 ? ` + ছাড় ${formatTaka(payDiscount)}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-700">
              <span>মেয়াদ পরিবর্তন:</span>
              <span className="font-mono">
                {payment.previous_expiry} → {payment.new_expiry}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-700">
              <span>আদায়কারী:</span>
              <span>{payment.collected_by}</span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {customer ? (
            <div className="space-y-2.5">
              <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={revertBalance}
                  onChange={(e) => setRevertBalance(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>
                  গ্রাহকের ব্যালেন্স থেকে এই বিল ({formatTaka(totalSettled)}) বাদ দিন।
                  {projectedBalance !== null && (
                    <span className="block text-[11px] text-slate-500 mt-0.5 font-mono">
                      {formatBalanceLabel(customer.balance)} → {formatBalanceLabel(projectedBalance)}
                    </span>
                  )}
                </span>
              </label>

              {canRevertExpiry && (
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revertExpiry}
                    onChange={(e) => setRevertExpiry(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    গ্রাহকের মেয়াদ আগের তারিখে ফিরিয়ে নিন (
                    <span className="font-mono">
                      {payment.new_expiry} → {payment.previous_expiry}
                    </span>
                    )
                  </span>
                </label>
              )}
            </div>
          ) : (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              গ্রাহকের প্রোফাইল তালিকায় পাওয়া যায়নি; শুধুমাত্র পেমেন্ট রিসিটটি মুছে যাবে।
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ডিলেটের কারণ (ঐচ্ছিক — অ্যাক্টিভিটি লগে থাকবে)
            </label>
            <input
              type="text"
              maxLength={140}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="যেমন: ভুল এন্ট্রি বা ডাবল পেমেন্ট"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
            />
            <span>আমি নিশ্চিত, এই পেমেন্ট রেকর্ডটি স্থায়ীভাবে মুছে ফেলতে চাই।</span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting || !confirmed}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{submitting ? 'মুছে ফেলা হচ্ছে...' : 'স্থায়ীভাবে মুছুন'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
