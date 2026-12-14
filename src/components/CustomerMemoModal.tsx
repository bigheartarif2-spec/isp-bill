import { useEffect, useRef, useState } from 'react';
import { toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { FileDown, Printer, Receipt, X } from 'lucide-react';
import { formatMethodBn, formatTaka } from '../lib/api';
import { fetchPaymentsForModal } from '../lib/firestoreService';
import type { Customer, Payment } from '../types/isp';
import { CustomerMemoCard, type MemoMode, type MemoPaperSize } from './CustomerMemoCard';

interface CustomerMemoModalProps {
  workspaceId: string;
  customer: Customer;
  today: string;
  company: {
    company_name: string;
    company_address: string;
    company_phone: string;
  };
  initialPaymentId?: string;
  onClose: () => void;
}

export function CustomerMemoModal({
  workspaceId,
  customer,
  today,
  company,
  initialPaymentId,
  onClose,
}: CustomerMemoModalProps) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(true);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(initialPaymentId ?? null);
  const [memoMode, setMemoMode] = useState<MemoMode>(initialPaymentId ? 'receipt' : 'invoice');
  const [paperSize, setPaperSize] = useState<MemoPaperSize>('a5');
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [notice, setNotice] = useState('');
  const memoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    async function loadCustomerPayments() {
      setLoadingPayments(true);
      try {
        const list = await fetchPaymentsForModal(workspaceId, customer.id);
        if (!mounted) return;
        setPayments(list);
        if (initialPaymentId && list.some((p) => p.id === initialPaymentId)) {
          setSelectedPaymentId(initialPaymentId);
          setMemoMode('receipt');
        } else if (list.length > 0) {
          setSelectedPaymentId(list[0].id);
          if (customer.balance >= 0) {
            setMemoMode('receipt');
          }
        }
      } catch {
        // fallback to billing invoice mode
      } finally {
        if (mounted) setLoadingPayments(false);
      }
    }
    void loadCustomerPayments();
    return () => {
      mounted = false;
    };
  }, [workspaceId, customer.id, customer.balance, initialPaymentId]);

  const activePayment = payments.find((p) => p.id === selectedPaymentId) || payments[0] || null;
  const isReceiptMode = memoMode === 'receipt' && activePayment !== null;

  function handlePrint() {
    setNotice('');
    const inIframe = window.self !== window.top;
    window.print();
    if (inIframe) {
      setNotice(
        'প্রিভিউ ফ্রেমে ব্রাউজার প্রিন্ট ডায়ালগ ব্লক থাকলে সরাসরি "PDF মেমো ডাউনলোড" বাটনে ক্লিক করুন।'
      );
    }
  }

  async function handleDownloadPdf() {
    const node = memoRef.current;
    if (!node) return;
    setGeneratingPdf(true);
    setNotice('');

    try {
      const targetWidth = node.offsetWidth;
      const targetHeight = node.offsetHeight;
      const captureOpts = {
        backgroundColor: '#ffffff',
        pixelRatio: 2,
        width: targetWidth,
        height: targetHeight,
        style: {
          margin: '0',
          boxSizing: 'border-box',
        },
      };

      let canvas: HTMLCanvasElement;
      try {
        canvas = await toCanvas(node, {
          ...captureOpts,
          cacheBust: true,
        });
      } catch {
        canvas = await toCanvas(node, {
          ...captureOpts,
          skipFonts: true,
        });
      }

      if (paperSize === 'pos80') {
        const pageWidthMm = 80;
        const marginMm = 2;
        const contentWidthMm = pageWidthMm - marginMm * 2;
        const contentHeightMm = (canvas.height / canvas.width) * contentWidthMm;
        const pageHeightMm = Math.max(90, contentHeightMm + marginMm * 2);

        const pdf = new jsPDF({
          orientation: pageHeightMm >= pageWidthMm ? 'portrait' : 'landscape',
          unit: 'mm',
          format: [pageWidthMm, pageHeightMm],
        });
        pdf.addImage(
          canvas.toDataURL('image/png'),
          'PNG',
          marginMm,
          marginMm,
          contentWidthMm,
          contentHeightMm
        );
        pdf.save(`memo-${customer.customer_code}-${today}.pdf`);
      } else {
        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });
        const marginMm = 14;
        const printableWidthMm = pdf.internal.pageSize.getWidth() - marginMm * 2;
        const imgHeightMm = (canvas.height / canvas.width) * printableWidthMm;
        pdf.addImage(
          canvas.toDataURL('image/png'),
          'PNG',
          marginMm,
          marginMm,
          printableWidthMm,
          imgHeightMm
        );
        pdf.save(`memo-${customer.customer_code}-${today}.pdf`);
      }

      setNotice(`PDF মেমো ডাউনলোড সম্পন্ন হয়েছে (memo-${customer.customer_code}-${today}.pdf)।`);
    } catch (err) {
      setNotice(
        err instanceof Error
          ? `PDF তৈরি করতে সমস্যা হয়েছে: ${err.message}`
          : 'PDF তৈরি করতে সমস্যা হয়েছে।'
      );
    } finally {
      setGeneratingPdf(false);
    }
  }

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 memo-print-modal ${
        paperSize === 'pos80' ? 'memo-print-pos80' : 'memo-print-a4'
      }`}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden memo-print-dialog">
        {/* Modal Header (Hidden on Print) */}
        <div className="no-print px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate">
                গ্রাহকের মেমো ও রিসিট প্রিন্ট — {customer.full_name}
              </h3>
              <p className="text-xs font-mono text-slate-500 truncate">
                {customer.customer_code} · {customer.pppoe_username}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls Bar (Hidden on Print) */}
        <div className="no-print px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setMemoMode('invoice')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  !isReceiptMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                বিল / বকেয়া মেমো
              </button>
              <button
                type="button"
                disabled={payments.length === 0}
                onClick={() => setMemoMode('receipt')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                  isReceiptMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                পেমেন্ট রিসিট ({payments.length})
              </button>
            </div>

            {isReceiptMode && payments.length > 1 && (
              <select
                value={selectedPaymentId ?? ''}
                onChange={(e) => setSelectedPaymentId(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {payments.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.paid_at.slice(0, 10)} — {formatTaka(p.amount)} ({formatMethodBn(p.method)})
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setPaperSize('a5')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  paperSize === 'a5' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4 / মেমো সাইজ
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('pos80')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  paperSize === 'pos80'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                POS রিসিট (80mm)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>প্রিন্ট করুন</span>
            </button>

            <button
              type="button"
              disabled={generatingPdf || loadingPayments}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{generatingPdf ? 'তৈরি হচ্ছে...' : 'PDF মেমো ডাউনলোড'}</span>
            </button>
          </div>
        </div>

        {notice && (
          <div className="no-print mx-6 mt-3 px-4 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 shrink-0">
            {notice}
          </div>
        )}

        {/* Printable Memo Area */}
        <div className="p-6 overflow-y-auto bg-slate-100 flex-1 print-overflow-reset memo-print-body">
          <div
            className={`mx-auto w-full memo-print-paper-wrap ${
              paperSize === 'pos80' ? 'max-w-[280px]' : 'max-w-[650px]'
            }`}
          >
            <div ref={memoRef} className="m-0 w-full">
              <CustomerMemoCard
                customer={customer}
                today={today}
                company={company}
                memoMode={memoMode}
                paperSize={paperSize}
                payment={activePayment}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
