import { formatBalanceLabel, formatMethodBn, formatTaka } from '../lib/api';
import type { Customer, Payment } from '../types/isp';

export type MemoMode = 'invoice' | 'receipt';
export type MemoPaperSize = 'a5' | 'pos80' | 'pos58';

interface CustomerMemoCardProps {
  customer: Customer;
  today: string;
  company: {
    company_name: string;
    company_address: string;
    company_phone: string;
  };
  memoMode: MemoMode;
  paperSize: MemoPaperSize;
  payment?: Payment | null;
  compact?: boolean;
  quad?: boolean;
  fillHeight?: boolean;
}

export function CustomerMemoCard({
  customer,
  today,
  company,
  memoMode,
  paperSize,
  payment = null,
  compact = false,
  quad = false,
  fillHeight = false,
}: CustomerMemoCardProps) {
  const isReceiptMode = memoMode === 'receipt' && payment !== null;
  const dueAmount = customer.balance < 0 ? Math.abs(customer.balance) : 0;
  const advanceAmount = customer.balance > 0 ? customer.balance : 0;
  const memoNumber = isReceiptMode
    ? `RCPT-${String(payment.id).replace(/^pay_/, '').slice(-6).toUpperCase().padStart(5, '0')}`
    : `BILL-${customer.customer_code}-${today.replace(/-/g, '')}`;

  const isPos58 = paperSize === 'pos58';
  const isPos = paperSize === 'pos80' || isPos58;
  const cellPad = quad
    ? 'py-[3px] px-1.5'
    : isPos58
    ? 'py-0.5 px-1'
    : isPos
    ? 'py-1 px-1.5'
    : compact
    ? 'py-1.5 px-2'
    : 'py-2 px-2.5';
  const highlightPad = quad
    ? 'py-[4px] px-1.5'
    : isPos58
    ? 'py-1 px-1'
    : isPos
    ? 'py-1.5 px-1.5'
    : compact
    ? 'py-2 px-2'
    : 'py-2.5 px-2.5';

  return (
    <div
      className={`memo-print-paper m-0 w-full bg-white border border-slate-300 text-slate-900 ${
        fillHeight ? 'h-full flex flex-col' : ''
      } ${
        quad
          ? 'p-2 text-[9.5px] leading-tight'
          : isPos58
          ? 'p-2 text-[9.5px] leading-tight'
          : isPos
          ? 'p-3 text-[11px] leading-snug'
          : compact
          ? 'p-4 text-[11px] leading-snug'
          : 'p-7 text-xs'
      }`}
    >
      {/* Company Header */}
      <div
        className={`border-b-2 border-slate-900 ${
          quad ? 'pb-1.5 mb-1.5' : isPos58 ? 'pb-1.5 mb-1.5' : compact ? 'pb-2 mb-2.5' : 'pb-3 mb-4'
        } ${isPos ? 'text-center space-y-0.5' : 'flex items-start justify-between gap-2'}`}
      >
        <div className="min-w-0">
          <h2
            className={`${
              quad
                ? 'text-[13px] leading-tight'
                : isPos58
                ? 'text-[13px] leading-tight'
                : isPos
                ? 'text-base'
                : compact
                ? 'text-lg'
                : 'text-xl'
            } font-bold text-slate-900`}
          >
            {company.company_name}
          </h2>
          <p className={`text-slate-600 ${quad || isPos58 ? 'text-[8px]' : 'mt-0.5'}`}>
            {company.company_address}
          </p>
          <p className={`font-mono text-slate-700 ${quad || isPos58 ? 'text-[8px]' : ''}`}>
            হেল্পলাইন: {company.company_phone}
          </p>
        </div>
        <div className={isPos ? 'pt-0.5' : 'text-right shrink-0'}>
          <div
            className={`inline-block border border-slate-900 font-bold tracking-wide ${
              quad || isPos58 ? 'px-1.5 py-0.5 text-[8px]' : 'px-2.5 py-0.5 text-[11px]'
            }`}
          >
            {isReceiptMode ? 'মানি রিসিট' : 'মাসিক বিল মেমো'}
          </div>
          <div className={`font-mono text-slate-600 ${quad || isPos58 ? 'text-[7.5px] mt-0.5' : 'text-[11px] mt-1'}`}>
            মেমো: {memoNumber}
          </div>
          <div className={`font-mono text-slate-600 ${quad || isPos58 ? 'text-[7.5px]' : 'text-[11px]'}`}>
            তারিখ: {isReceiptMode ? payment.paid_at.slice(0, 10) : today}
          </div>
        </div>
      </div>

      {/* Customer Details */}
      <div
        className={`border border-slate-200 bg-slate-50 ${
          quad ? 'p-1.5 mb-1.5 text-[9px]' : isPos58 ? 'p-1.5 mb-1.5 text-[9px]' : compact ? 'p-2.5 mb-2.5' : 'p-3 mb-4'
        } ${isPos ? 'space-y-0.5' : 'grid grid-cols-2 gap-x-3 gap-y-0.5'}`}
      >
        <div className="truncate leading-normal py-px">
          <span className="text-slate-500">নাম: </span>
          <span className="font-bold text-slate-900">{customer.full_name}</span>
        </div>
        <div className="truncate leading-normal py-px">
          <span className="text-slate-500">আইডি: </span>
          <span className="font-mono font-semibold">{customer.customer_code}</span>
        </div>
        <div className="truncate leading-normal py-px">
          <span className="text-slate-500">PPPoE: </span>
          <span className="font-mono font-semibold">{customer.pppoe_username}</span>
        </div>
        <div className="truncate leading-normal py-px">
          <span className="text-slate-500">মোবাইল: </span>
          <span className="font-mono">{customer.mobile}</span>
        </div>
        <div className="truncate leading-normal py-px">
          <span className="text-slate-500">এলাকা: </span>
          <span>{customer.area}</span>
        </div>
        <div className="truncate leading-normal py-px">
          <span className="text-slate-500">স্ট্যাটাস: </span>
          <span className="font-semibold">
            {customer.status === 'active' ? 'চালু' : 'বন্ধ'}
          </span>
        </div>
        {customer.address && (
          <div className={isPos ? 'leading-normal py-px' : 'col-span-2 truncate leading-normal py-px'}>
            <span className="text-slate-500">ঠিকানা: </span>
            <span>{customer.address}</span>
          </div>
        )}
      </div>

      {/* Billing / Receipt Line Items */}
      <table
        className={`w-full border-collapse border border-slate-300 ${
          quad
            ? 'mb-1.5 text-[9px] table-fixed break-words'
            : isPos58
            ? 'mb-1.5 text-[8.5px] table-fixed break-words'
            : compact
            ? 'mb-2.5'
            : 'mb-4'
        } ${isPos && !isPos58 ? 'table-fixed break-words text-[10.5px]' : ''}`}
      >
        <thead>
          <tr className="bg-slate-100 border-b border-slate-300">
            <th
              className={`${
                quad
                  ? 'py-1 px-1.5 w-[58%]'
                  : isPos
                  ? 'py-1.5 px-1.5 w-[55%]'
                  : compact
                  ? 'py-1.5 px-2'
                  : 'py-2 px-2.5'
              } text-left font-semibold border-r border-slate-300`}
            >
              বিবরণ
            </th>
            <th
              className={`${
                quad
                  ? 'py-1 px-1.5 w-[42%]'
                  : isPos
                  ? 'py-1.5 px-1.5 w-[45%]'
                  : compact
                  ? 'py-1.5 px-2'
                  : 'py-2 px-2.5'
              } text-right font-semibold`}
            >
              পরিমাণ / তথ্য
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          <tr>
            <td className={`${cellPad} border-r border-slate-300`}>
              ইন্টারনেট প্যাকেজ ({customer.package_name})
            </td>
            <td className={`${cellPad} text-right font-mono tabular-nums`}>
              {formatTaka(customer.monthly_bill)} / মাস
            </td>
          </tr>

          {isReceiptMode ? (
            <>
              <tr>
                <td className={`${cellPad} border-r border-slate-300`}>মেয়াদ হালনাগাদ</td>
                <td className={`${cellPad} text-right font-mono tabular-nums`}>
                  {payment.previous_expiry} → {payment.new_expiry}
                </td>
              </tr>
              <tr>
                <td className={`${cellPad} border-r border-slate-300`}>পেমেন্ট মাধ্যম</td>
                <td className={`${cellPad} text-right font-semibold`}>
                  {formatMethodBn(payment.method)}
                </td>
              </tr>
              <tr>
                <td className={`${cellPad} border-r border-slate-300`}>পূর্বের হিসাব</td>
                <td className={`${cellPad} text-right font-mono tabular-nums`}>
                  {formatBalanceLabel(payment.previous_balance)}
                </td>
              </tr>
              <tr className="bg-emerald-50 font-bold">
                <td className={`${highlightPad} border-r border-slate-300 text-emerald-950`}>
                  মোট পরিশোধিত {payment.is_partial ? '(আংশিক)' : '(Paid)'}
                </td>
                <td
                  className={`${highlightPad} text-right font-mono tabular-nums text-emerald-800 ${
                    quad ? 'text-[10.5px]' : compact ? 'text-xs' : 'text-sm'
                  }`}
                >
                  {formatTaka(payment.amount)}
                </td>
              </tr>
              {(payment.discount ?? 0) > 0 && (
                <tr className="bg-amber-50">
                  <td className={`${cellPad} border-r border-slate-300 text-amber-900 font-medium`}>
                    ছাড় / ডিসকাউন্ট
                  </td>
                  <td className={`${cellPad} text-right font-mono tabular-nums font-semibold text-amber-800`}>
                    {formatTaka(payment.discount ?? 0)}
                  </td>
                </tr>
              )}
              <tr>
                <td className={`${cellPad} border-r border-slate-300 font-semibold`}>
                  পেমেন্ট পরবর্তী ব্যালেন্স
                </td>
                <td className={`${cellPad} text-right font-mono tabular-nums font-semibold`}>
                  {formatBalanceLabel(payment.new_balance)}
                </td>
              </tr>
              {payment.note && (
                <tr>
                  <td className={`${cellPad} border-r border-slate-300`}>মন্তব্য</td>
                  <td className={`${cellPad} text-right`}>{payment.note}</td>
                </tr>
              )}
            </>
          ) : (
            <>
              <tr>
                <td className={`${cellPad} border-r border-slate-300`}>
                  বর্তমান মেয়াদ উত্তীর্ণের তারিখ
                </td>
                <td className={`${cellPad} text-right font-mono tabular-nums font-semibold`}>
                  {customer.expiry_date}
                </td>
              </tr>
              <tr>
                <td className={`${cellPad} border-r border-slate-300`}>বর্তমান হিসাব অবস্থা</td>
                <td className={`${cellPad} text-right font-mono tabular-nums`}>
                  {formatBalanceLabel(customer.balance)}
                </td>
              </tr>
              <tr className={dueAmount > 0 ? 'bg-red-50 font-bold' : 'bg-slate-50 font-bold'}>
                <td className={`${highlightPad} border-r border-slate-300`}>
                  {dueAmount > 0
                    ? 'মোট পরিশোধযোগ্য বকেয়া (Total Due)'
                    : advanceAmount > 0
                    ? 'অগ্রিম জমা (Advance)'
                    : 'মাসিক প্রদেয় বিল'}
                </td>
                <td
                  className={`${highlightPad} text-right font-mono tabular-nums ${
                    quad ? 'text-[10.5px]' : compact ? 'text-xs' : 'text-sm'
                  } ${dueAmount > 0 ? 'text-red-700' : 'text-slate-900'}`}
                >
                  {dueAmount > 0
                    ? formatTaka(dueAmount)
                    : advanceAmount > 0
                    ? formatTaka(advanceAmount)
                    : formatTaka(customer.monthly_bill)}
                </td>
              </tr>
            </>
          )}
        </tbody>
      </table>

      {/* Signature & Footer */}
      <div
        className={`${fillHeight ? (quad ? 'mt-auto pt-2' : 'mt-auto pt-4') : quad || isPos58 ? 'mt-3 pt-1' : compact ? 'mt-4 pt-2' : 'mt-8 pt-3'} ${
          quad || isPos58 ? 'text-[8px]' : 'text-[11px]'
        } flex items-end justify-between gap-2 text-slate-600`}
      >
        <div
          className={`border-t border-slate-400 pt-0.5 text-center ${
            isPos58 ? 'w-16 text-[7.5px]' : quad ? 'w-20' : isPos ? 'w-24 text-[10px]' : 'w-32'
          }`}
        >
          গ্রাহকের স্বাক্ষর
        </div>
        <div
          className={`border-t border-slate-400 pt-0.5 text-center ${
            isPos58 ? 'w-20 text-[7.5px]' : quad ? 'w-24' : isPos ? 'w-28 text-[10px]' : 'w-36'
          }`}
        >
          আদায়কারী{isReceiptMode ? ` (${payment.collected_by})` : ' / কর্তৃপক্ষ'}
        </div>
      </div>

      <div
        className={`${
          quad
            ? 'mt-1.5 pt-1 text-[7.5px]'
            : compact
            ? 'mt-2.5 pt-1.5 text-[10px]'
            : 'mt-4 pt-2 text-[10px]'
        } border-t border-dashed border-slate-300 text-center text-slate-500 space-y-0.5`}
      >
        <div>
          সময়মতো বিল পরিশোধ করে নিরবচ্ছিন্ন ইন্টারনেট সেবা উপভোগ করুন। ধন্যবাদ — {company.company_name}
        </div>
        <div className={`${quad ? 'text-[7px]' : 'text-[9px]'} text-slate-400`}>
          Software by AR enterprise
        </div>
      </div>
    </div>
  );
}
