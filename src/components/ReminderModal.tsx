import { useState } from 'react';
import { Check, Copy, MessageCircle, Smartphone, X } from 'lucide-react';
import {
  buildBillReminderMessage,
  formatBalanceLabel,
  formatBdPhoneForWhatsApp,
  normalizeBdMobileLocal,
} from '../lib/api';
import type { Customer } from '../types/isp';

interface ReminderModalProps {
  customer: Customer;
  company: {
    company_name: string;
    company_phone: string;
  };
  onClose: () => void;
  onSent: (msg: string, isError?: boolean) => void;
}

export function ReminderModal({
  customer,
  company,
  onClose,
  onSent,
}: ReminderModalProps) {
  const [message, setMessage] = useState(() => buildBillReminderMessage(customer, company));
  const [copied, setCopied] = useState(false);

  const waNumber = formatBdPhoneForWhatsApp(customer.mobile);
  const localMobile = normalizeBdMobileLocal(customer.mobile);

  const whatsappHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
  const smsHref = `sms:${localMobile}?body=${encodeURIComponent(message)}`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      onSent('রিমাইন্ডার মেসেজ কপি করা হয়েছে।');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onSent('মেসেজ কপি করা যায়নি।', true);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="w-5 h-5 text-emerald-700" />
            <h3 className="text-lg font-bold text-slate-900">বিল রিমাইন্ডার (SMS / WhatsApp)</h3>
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

        <div className="p-6 space-y-4">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-sm space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">{customer.full_name}</span>
              <span className="font-mono text-xs text-slate-600">
                {customer.pppoe_username} · {customer.mobile}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
              <span>
                মেয়াদ: <span className="font-mono">{customer.expiry_date}</span>
              </span>
              <span className={customer.balance < 0 ? 'font-semibold text-red-700' : 'text-emerald-700'}>
                {formatBalanceLabel(customer.balance)}
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-medium text-slate-700">রিমাইন্ডার মেসেজ</label>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'কপি হয়েছে' : 'মেসেজ কপি করুন'}</span>
              </button>
            </div>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>হোয়াটসঅ্যাপে পাঠান</span>
            </a>

            <a
              href={smsHref}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <Smartphone className="w-4 h-4" />
              <span>মোবাইল SMS অ্যাপ</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
