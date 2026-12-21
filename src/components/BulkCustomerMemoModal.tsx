import { useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, Layers, Printer, X } from 'lucide-react';
import { fetchCustomersForModal, fetchPaymentsForModal } from '../lib/firestoreService';
import {
  applyDynamicPrintPageStyle,
  clearDynamicPrintPageStyle,
  exportMemoNodesToPdf,
  getLayoutPreviewWidthClass,
  type MemoPdfLayout,
} from '../lib/memoPdf';
import type { Customer, Payment } from '../types/isp';
import { CustomerMemoCard, type MemoMode, type MemoPaperSize } from './CustomerMemoCard';

export type BulkMemoScope = 'selected' | 'all' | 'filtered' | 'due';
export type BulkMemoLayout = Exclude<MemoPdfLayout, 'a4_one'>;

interface BulkCustomerMemoModalProps {
  workspaceId: string;
  filteredCustomers: Customer[];
  selectedCustomers?: Customer[];
  isFiltered: boolean;
  initialScope?: BulkMemoScope;
  initialLayout?: BulkMemoLayout;
  autoPrint?: boolean;
  today: string;
  company: {
    company_name: string;
    company_address: string;
    company_phone: string;
  };
  onClose: () => void;
}

type ScopeMode = BulkMemoScope;
type BulkLayout = BulkMemoLayout;

export function BulkCustomerMemoModal({
  workspaceId,
  filteredCustomers,
  selectedCustomers = [],
  isFiltered,
  initialScope,
  initialLayout = 'a4_two',
  autoPrint = false,
  today,
  company,
  onClose,
}: BulkCustomerMemoModalProps) {
  const [allCustomers, setAllCustomers] = useState<Customer[]>(filteredCustomers);
  const [latestPaymentsByCustomer, setLatestPaymentsByCustomer] = useState<Record<string, Payment>>({});
  const [loading, setLoading] = useState(true);

  const defaultScope: ScopeMode =
    initialScope && (initialScope !== 'selected' || selectedCustomers.length > 0)
      ? initialScope
      : selectedCustomers.length > 0
      ? 'selected'
      : isFiltered
      ? 'filtered'
      : 'all';

  const [scopeMode, setScopeMode] = useState<ScopeMode>(defaultScope);
  const [memoMode, setMemoMode] = useState<MemoMode>('invoice');
  const [layout, setLayout] = useState<BulkLayout>(initialLayout);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<{ current: number; total: number } | null>(null);
  const [notice, setNotice] = useState('');

  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const hasAutoPrintedRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    async function loadAllData() {
      setLoading(true);
      try {
        const [custList, payList] = await Promise.all([
          fetchCustomersForModal(workspaceId),
          fetchPaymentsForModal(workspaceId).catch(() => [] as Payment[]),
        ]);
        if (!mounted) return;
        setAllCustomers(custList);

        const latestMap: Record<string, Payment> = {};
        for (const p of payList) {
          if (!latestMap[p.customer_id]) {
            latestMap[p.customer_id] = p;
          }
        }
        setLatestPaymentsByCustomer(latestMap);
      } catch {
        // Fallback to filteredCustomers if request fails
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void loadAllData();
    return () => {
      mounted = false;
    };
  }, [workspaceId]);

  useEffect(() => {
    applyDynamicPrintPageStyle(layout);
    return () => {
      clearDynamicPrintPageStyle();
    };
  }, [layout]);

  const targetCustomers = useMemo(() => {
    let list: Customer[];
    if (scopeMode === 'selected') {
      list = selectedCustomers;
    } else if (scopeMode === 'filtered') {
      list = filteredCustomers;
    } else if (scopeMode === 'due') {
      list = allCustomers.filter((c) => c.balance < 0);
    } else {
      list = allCustomers;
    }

    if (memoMode === 'receipt') {
      return list.filter((c) => Boolean(latestPaymentsByCustomer[c.id]));
    }
    return list;
  }, [scopeMode, memoMode, selectedCustomers, filteredCustomers, allCustomers, latestPaymentsByCustomer]);

  const pages = useMemo(() => {
    if (layout === 'a4_four') {
      const chunks: Customer[][] = [];
      for (let i = 0; i < targetCustomers.length; i += 4) {
        chunks.push(targetCustomers.slice(i, i + 4));
      }
      return chunks;
    }
    if (layout === 'a4_two') {
      const chunks: Customer[][] = [];
      for (let i = 0; i < targetCustomers.length; i += 2) {
        chunks.push(targetCustomers.slice(i, i + 2));
      }
      return chunks;
    }
    return targetCustomers.map((c) => [c]);
  }, [layout, targetCustomers]);

  const dueCount = useMemo(
    () => allCustomers.filter((c) => c.balance < 0).length,
    [allCustomers]
  );

  const receiptsAvailableCount = useMemo(() => {
    const base =
      scopeMode === 'selected'
        ? selectedCustomers
        : scopeMode === 'filtered'
        ? filteredCustomers
        : scopeMode === 'due'
        ? allCustomers.filter((c) => c.balance < 0)
        : allCustomers;
    return base.filter((c) => Boolean(latestPaymentsByCustomer[c.id])).length;
  }, [scopeMode, selectedCustomers, filteredCustomers, allCustomers, latestPaymentsByCustomer]);

  const paperSize: MemoPaperSize =
    layout === 'pos58' ? 'pos58' : layout === 'pos80' ? 'pos80' : 'a5';

  async function handlePrint() {
    setNotice('');
    applyDynamicPrintPageStyle(layout);
    try {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
    } catch {
      // Proceed even if font readiness check fails
    }
    const inIframe = window.self !== window.top;
    window.print();
    if (inIframe) {
      setNotice(
        'প্রিভিউ ফ্রেমে ব্রাউজার প্রিন্ট ডায়ালগ ব্লক থাকলে সরাসরি "সবাইকে ১টি PDF ডাউনলোড" বাটনে ক্লিক করুন।'
      );
    }
  }

  useEffect(() => {
    if (!autoPrint || loading || targetCustomers.length === 0 || hasAutoPrintedRef.current) {
      return;
    }
    hasAutoPrintedRef.current = true;
    const timer = window.setTimeout(() => {
      void handlePrint();
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrint, loading, targetCustomers.length]);

  async function handleDownloadAllPdf() {
    const activeNodes = pageRefs.current
      .slice(0, pages.length)
      .filter((el): el is HTMLDivElement => el !== null);
    if (activeNodes.length === 0) return;

    setGeneratingPdf(true);
    setNotice('');
    setPdfProgress({ current: 0, total: activeNodes.length });

    const fileName = `all-customer-memos-${targetCustomers.length}-${today}.pdf`;

    try {
      await exportMemoNodesToPdf({
        nodes: activeNodes,
        layout,
        fileName,
        onProgress: (current, total) => setPdfProgress({ current, total }),
      });
      setNotice(
        `মোট ${targetCustomers.length} জন গ্রাহকের মেমো ১টি PDF ফাইলে ডাউনলোড হয়েছে (${fileName})।`
      );
    } catch (err) {
      setNotice(
        err instanceof Error
          ? `PDF তৈরি করতে সমস্যা হয়েছে: ${err.message}`
          : 'PDF তৈরি করতে সমস্যা হয়েছে।'
      );
    } finally {
      setGeneratingPdf(false);
      setPdfProgress(null);
    }
  }

  const printModalLayoutClass =
    layout === 'pos58'
      ? 'memo-print-pos58'
      : layout === 'pos80'
      ? 'memo-print-pos80'
      : layout === 'a4_four'
      ? 'memo-print-a4 memo-print-a4-four'
      : 'memo-print-a4 memo-print-a4-two';

  return (
    <div
      className={`fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 memo-print-modal ${printModalLayoutClass}`}
    >
      <div
        className={`bg-white border border-slate-200 rounded-xl w-full max-h-[92vh] flex flex-col overflow-hidden memo-print-dialog ${
          layout === 'a4_four' ? 'max-w-6xl' : 'max-w-4xl'
        }`}
      >
        {/* Header (Hidden on Print) */}
        <div className="no-print px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate">
                সকল গ্রাহকের মেমো ও রিসিট একসাথে প্রিন্ট / PDF
              </h3>
              <p className="text-xs text-slate-500 truncate">
                মোট {targetCustomers.length} জন গ্রাহক · {pages.length} পেজ তৈরি হবে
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
        <div className="no-print px-6 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {selectedCustomers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setScopeMode('selected')}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                      scopeMode === 'selected'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    নির্বাচিত ({selectedCustomers.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScopeMode('all')}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    scopeMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  সকল গ্রাহক ({allCustomers.length})
                </button>
                {isFiltered && (
                  <button
                    type="button"
                    onClick={() => setScopeMode('filtered')}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                      scopeMode === 'filtered'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ফিল্টারকৃত ({filteredCustomers.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScopeMode('due')}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    scopeMode === 'due' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  শুধু বকেয়া ({dueCount})
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMemoMode('invoice')}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    memoMode === 'invoice'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  বিল / বকেয়া মেমো
                </button>
                <button
                  type="button"
                  disabled={receiptsAvailableCount === 0}
                  onClick={() => setMemoMode('receipt')}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                    memoMode === 'receipt'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  পেমেন্ট রিসিট ({receiptsAvailableCount})
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loading || targetCustomers.length === 0 || generatingPdf}
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>সব একসাথে প্রিন্ট</span>
              </button>

              <button
                type="button"
                disabled={loading || targetCustomers.length === 0 || generatingPdf}
                onClick={handleDownloadAllPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>
                  {generatingPdf && pdfProgress
                    ? `PDF তৈরি হচ্ছে (${pdfProgress.current}/${pdfProgress.total})...`
                    : 'সবাইকে ১টি PDF ডাউনলোড'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setLayout('a4_four')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  layout === 'a4_four' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4 (প্রতি পেজে ৪টি)
              </button>
              <button
                type="button"
                onClick={() => setLayout('a4_two')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  layout === 'a4_two' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4 (প্রতি পেজে ২টি)
              </button>
              <button
                type="button"
                onClick={() => setLayout('pos80')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  layout === 'pos80' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                POS (80mm)
              </button>
              <button
                type="button"
                onClick={() => setLayout('pos58')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  layout === 'pos58' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                POS (58mm)
              </button>
            </div>

            {generatingPdf && pdfProgress && (
              <div className="flex items-center gap-2 text-xs text-blue-800 font-medium">
                <progress
                  value={pdfProgress.current}
                  max={Math.max(1, pdfProgress.total)}
                  className="w-32 h-2 rounded-full overflow-hidden accent-blue-700"
                />
                <span className="font-mono tabular-nums">
                  {pdfProgress.current}/{pdfProgress.total}
                </span>
              </div>
            )}
          </div>
        </div>

        {notice && (
          <div className="no-print mx-6 mt-3 px-4 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 shrink-0">
            {notice}
          </div>
        )}

        {/* Preview & Printable Pages */}
        <div className="p-6 overflow-y-auto bg-slate-100 flex-1 print-overflow-reset memo-print-body space-y-6">
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 text-center text-sm text-slate-500">
              সকল গ্রাহকের তথ্য লোড হচ্ছে...
            </div>
          ) : targetCustomers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 text-center text-sm text-slate-500">
              নির্বাচিত তালিকায় প্রিন্ট করার মতো কোনো গ্রাহক বা পেমেন্ট রেকর্ড পাওয়া যায়নি।
            </div>
          ) : (
            pages.map((chunk, pageIndex) => {
              const isPos = layout === 'pos80' || layout === 'pos58';
              const isQuad = layout === 'a4_four';
              const isLastPage = pageIndex === pages.length - 1;
              return (
                <div
                  key={`${chunk.map((c) => c.id).join('-')}-${layout}`}
                  className={`mx-auto w-full memo-print-paper-wrap ${getLayoutPreviewWidthClass(layout)} ${
                    !isLastPage ? (isPos ? 'bulk-memo-pos-break' : 'bulk-memo-page-break') : ''
                  }`}
                >
                  <div
                    ref={(el) => {
                      pageRefs.current[pageIndex] = el;
                    }}
                    className={`bg-white memo-print-sheet ${
                      isQuad
                        ? 'p-2.5 sm:aspect-[284/197] grid grid-cols-2 grid-rows-2 gap-3 items-stretch border border-slate-200 shadow-sm bulk-memo-a4-sheet bulk-memo-a4-quad'
                        : layout === 'a4_two'
                        ? 'p-3 sm:aspect-[198/284] grid grid-rows-2 gap-0 border border-slate-200 shadow-sm bulk-memo-a4-sheet bulk-memo-a4-two'
                        : ''
                    }`}
                  >
                    {chunk.map((cust, itemIdx) => (
                      <div
                        key={cust.id}
                        className={`break-inside-avoid min-h-0 ${
                          isQuad
                            ? 'border border-dashed border-slate-400 p-1.5 bg-white h-full'
                            : layout === 'a4_two'
                            ? `flex flex-col h-full ${itemIdx === 0 ? 'pb-3' : 'pt-3 relative border-t-2 border-dashed border-slate-400'}`
                            : ''
                        }`}
                      >
                        {itemIdx > 0 && layout === 'a4_two' && (
                          <span className="bg-white px-2 text-[10px] text-slate-400 absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap">
                            ✂ এখান থেকে কাটুন
                          </span>
                        )}
                        <div className={isQuad || layout === 'a4_two' ? 'flex-1 min-h-0 h-full' : ''}>
                          <CustomerMemoCard
                            customer={cust}
                            today={today}
                            company={company}
                            memoMode={memoMode}
                            paperSize={paperSize}
                            payment={latestPaymentsByCustomer[cust.id] ?? null}
                            compact={layout === 'a4_two'}
                            quad={isQuad}
                            fillHeight={isQuad || layout === 'a4_two'}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
