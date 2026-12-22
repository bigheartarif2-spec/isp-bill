import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  MessageCircle,
  Phone,
  Receipt,
  X,
} from 'lucide-react';
import {
  formatBalanceLabel,
  formatMethodBn,
  formatTaka,
  normalizeBdMobileLocal,
} from '../lib/api';
import type { Customer, Payment } from '../types/isp';
import { CustomerAvatar } from './CustomerAvatar';

interface CustomerProfileDrawerProps {
  customer: Customer;
  allPayments: Payment[];
  today: string;
  tomorrow: string;
  canCollectBill: boolean;
  canPrintMemo: boolean;
  canEditCustomer: boolean;
  canDueRecharge: boolean;
  onClose: () => void;
  onCollectBill: (customer: Customer) => void;
  onOpenReminder: (customer: Customer) => void;
  onOpenMemo: (customer: Customer, paymentId?: string) => void;
  onEditCustomer: (customer: Customer) => void;
  onOpenDueRecharge: (customer: Customer) => void;
}

export function CustomerProfileDrawer({
  customer,
  allPayments,
  today,
  tomorrow,
  canCollectBill,
  canPrintMemo,
  canEditCustomer,
  canDueRecharge,
  onClose,
  onCollectBill,
  onOpenReminder,
  onOpenMemo,
  onEditCustomer,
  onOpenDueRecharge,
}: CustomerProfileDrawerProps) {
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const customerPayments = useMemo(
    () =>
      allPayments
        .filter((p) => p.customer_id === customer.id)
        .sort((a, b) => b.paid_at.localeCompare(a.paid_at)),
    [allPayments, customer.id]
  );

  const isExpired = customer.expiry_date < today;
  const isExpiringToday = customer.expiry_date === today;
  const isExpiringTomorrow = customer.expiry_date === tomorrow;
  const telHref = customer.mobile ? `tel:${normalizeBdMobileLocal(customer.mobile)}` : '';

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div
        className="fixed inset-0 bg-slate-900/45 app-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${customer.full_name} প্রোফাইল`}
        className="relative z-10 w-full max-w-md bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col app-drawer-panel"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <CustomerAvatar name={customer.full_name} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  {customer.full_name}
                </h3>
                {customer.due_recharge_active && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-violet-50 text-violet-800 border border-violet-200 whitespace-nowrap">
                    DUE রিচার্জ
                  </span>
                )}
              </div>
              <div className="text-xs font-mono text-slate-500 mt-0.5">
                {customer.customer_code} · {customer.pppoe_username}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Status + Balance Summary */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-medium text-slate-500">ব্যালেন্স অবস্থা</div>
              <div
                className={`mt-1 text-sm font-bold font-mono tabular-nums ${
                  customer.balance < 0
                    ? 'text-red-700'
                    : customer.balance > 0
                    ? 'text-blue-700'
                    : 'text-emerald-700'
                }`}
              >
                {formatBalanceLabel(customer.balance)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                মাসিক: {formatTaka(customer.monthly_bill)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-medium text-slate-500">মেয়াদ ও স্ট্যাটাস</div>
              <div
                className={`mt-1 text-sm font-bold font-mono tabular-nums ${
                  isExpired
                    ? 'text-red-700'
                    : isExpiringToday
                    ? 'text-orange-700'
                    : isExpiringTomorrow
                    ? 'text-sky-700'
                    : 'text-slate-900'
                }`}
              >
                {customer.expiry_date}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold">
                <span className={customer.status === 'active' ? 'text-emerald-700' : 'text-red-700'}>
                  {customer.status === 'active' ? 'চালু' : 'বন্ধ'}
                </span>
                {isExpired ? (
                  <span className="text-red-600"> · মেয়াদোত্তীর্ণ</span>
                ) : isExpiringToday ? (
                  <span className="text-orange-700"> · আজ শেষ</span>
                ) : isExpiringTomorrow ? (
                  <span className="text-sky-700"> · আগামীকাল শেষ</span>
                ) : null}
              </div>
            </div>
          </div>

          {customer.due_recharge_active && (
            <div className="p-3 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-900 space-y-0.5">
              <div className="font-bold">DUE রিচার্জ চালু আছে</div>
              {customer.due_recharge_until && (
                <div>মেয়াদ: <span className="font-mono font-semibold">{customer.due_recharge_until}</span></div>
              )}
              {customer.due_recharge_note && <div>মন্তব্য: {customer.due_recharge_note}</div>}
              {customer.due_recharge_by && (
                <div className="text-[11px] text-violet-700">দিয়েছেন: {customer.due_recharge_by}</div>
              )}
            </div>
          )}

          {/* Quick Actions */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {telHref && (
              <a
                href={telHref}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>কল করুন</span>
              </a>
            )}
            {canCollectBill && (
              <button
                type="button"
                onClick={() => onOpenReminder(customer)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>রিমাইন্ডার</span>
              </button>
            )}
            {canCollectBill && (
              <button
                type="button"
                onClick={() => onCollectBill(customer)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Banknote className="w-3.5 h-3.5" />
                <span>বিল আদায়</span>
              </button>
            )}
            {canPrintMemo && (
              <button
                type="button"
                onClick={() => onOpenMemo(customer)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>মেমো</span>
              </button>
            )}
            {canDueRecharge && (
              <button
                type="button"
                onClick={() => onOpenDueRecharge(customer)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-violet-800 bg-violet-50 border border-violet-200 hover:bg-violet-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>DUE রিচার্জ</span>
              </button>
            )}
            {canEditCustomer && (
              <button
                type="button"
                onClick={() => onEditCustomer(customer)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>এডিট</span>
              </button>
            )}
          </div>

          {/* Connection & Contact Details */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-700">সংযোগ ও যোগাযোগের তথ্য</h4>
            <dl className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500">মোবাইল</dt>
                <dd className="font-mono font-semibold text-slate-900">{customer.mobile || '-'}</dd>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500">প্যাকেজ</dt>
                <dd className="font-semibold text-slate-900">{customer.package_name || '-'}</dd>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500">এলাকা / POP</dt>
                <dd className="font-medium text-slate-900 text-right">
                  {customer.area || '-'}
                  {customer.pop ? ` · ${customer.pop}` : ''}
                </dd>
              </div>
              <div className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                <dt className="text-slate-500 shrink-0">ঠিকানা</dt>
                <dd className="text-slate-800 text-right">{customer.address || '-'}</dd>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500">PPPoE পাসওয়ার্ড</dt>
                <dd className="inline-flex items-center gap-1.5 font-mono text-slate-900">
                  <span>{showPassword ? customer.pppoe_password || '-' : '••••••'}</span>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </dd>
              </div>
              {customer.notes && (
                <div className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                  <dt className="text-slate-500 shrink-0">নোট</dt>
                  <dd className="text-slate-700 text-right">{customer.notes}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* Payment History */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-700">পেমেন্ট হিস্ট্রি</h4>
              <span className="text-[11px] font-mono text-slate-500">
                {customerPayments.length} টি লেনদেন
              </span>
            </div>

            {customerPayments.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-500 border border-slate-200 rounded-xl bg-slate-50">
                এই গ্রাহকের এখনো কোনো পেমেন্ট রেকর্ড নেই।
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {customerPayments.slice(0, 20).map((p) => (
                  <div
                    key={p.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        {formatMethodBn(p.method)}
                        {p.is_partial && (
                          <span className="ml-1.5 text-[10px] font-semibold text-amber-700">
                            · আংশিক
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {p.paid_at.slice(0, 16)} · মেয়াদ {p.new_expiry}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-bold text-emerald-700">
                          +{formatTaka(p.amount)}
                        </div>
                        {(p.discount ?? 0) > 0 && (
                          <div className="text-[10px] text-amber-700">
                            ছাড় {formatTaka(p.discount ?? 0)}
                          </div>
                        )}
                      </div>
                      {canPrintMemo && (
                        <button
                          type="button"
                          onClick={() => onOpenMemo(customer, p.id)}
                          title="রিসিট দেখুন"
                          aria-label="রিসিট দেখুন"
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
