import { useEffect, useMemo, useRef, useState } from 'react';
import { toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { Download, FileDown, Printer } from 'lucide-react';
import { formatTaka } from '../lib/api';
import { fetchCustomersForModal } from '../lib/firestoreService';
import type { Customer } from '../types/isp';

interface PrintReportViewProps {
  workspaceId: string;
  areas: string[];
  today: string;
  company: {
    company_name: string;
    company_address: string;
    company_phone: string;
  };
}

export function PrintReportView({ workspaceId, areas, today, company }: PrintReportViewProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState('');
  const [areaFilter, setAreaFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState<'due' | 'all' | 'disabled'>('due');
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    async function loadAll() {
      try {
        const list = await fetchCustomersForModal(workspaceId);
        if (mounted) setCustomers(list);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void loadAll();
    return () => {
      mounted = false;
    };
  }, [workspaceId]);

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (areaFilter !== 'all' && c.area !== areaFilter) return false;
      if (modeFilter === 'due' && c.balance >= 0) return false;
      if (modeFilter === 'disabled' && c.status !== 'disabled') return false;
      return true;
    });
  }, [customers, areaFilter, modeFilter]);

  const totalMonthlyBill = filtered.reduce((sum, c) => sum + c.monthly_bill, 0);
  const totalDue = filtered.reduce((sum, c) => sum + (c.balance < 0 ? Math.abs(c.balance) : 0), 0);

  async function handleDownloadPdf() {
    const node = reportRef.current;
    if (!node) return;
    setGeneratingPdf(true);
    setPdfNotice('');

    try {
      const nodeRect = node.getBoundingClientRect();
      const captureWidth = Math.max(node.scrollWidth, node.offsetWidth);
      const captureHeight = Math.max(node.scrollHeight, node.offsetHeight);
      // Scale pixelRatio down on very tall reports to stay well within low-RAM browser canvas limits
      const pixelRatio = captureHeight > 12000 ? 1.2 : captureHeight > 6000 ? 1.5 : 2;
      const captureOpts = {
        backgroundColor: '#ffffff',
        pixelRatio,
        width: captureWidth,
        height: captureHeight,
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
        // Fallback if cross-origin font CSS rules cannot be serialized
        canvas = await toCanvas(node, {
          ...captureOpts,
          skipFonts: true,
        });
      }

      const scaleY = canvas.height / Math.max(1, nodeRect.height);
      const toCanvasY = (cssTop: number) => Math.round((cssTop - nodeRect.top) * scaleY);

      const theadEl = node.querySelector('thead');
      const theadRect = theadEl?.getBoundingClientRect();
      const theadBottomPx = theadRect ? Math.min(canvas.height, toCanvasY(theadRect.bottom)) : 0;

      const blockElements = Array.from(
        node.querySelectorAll('tbody tr, tfoot tr, .report-signature-block')
      );
      const blocks = blockElements
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            top: Math.max(0, Math.floor((r.top - nodeRect.top) * scaleY)),
            bottom: Math.min(canvas.height, Math.ceil((r.bottom - nodeRect.top) * scaleY)),
          };
        })
        .filter((b) => b.bottom > b.top);

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const marginMm = 10;
      const printableWidthMm = pdf.internal.pageSize.getWidth() - marginMm * 2;
      const printableHeightMm = pdf.internal.pageSize.getHeight() - marginMm * 2;

      const pxPerMm = canvas.width / printableWidthMm;
      const fullPageHeightPx = Math.floor(printableHeightMm * pxPerMm);

      let offsetY = 0;
      let pageIndex = 0;

      const useJpeg = canvas.height > 4000;
      const imgFormat = useJpeg ? 'JPEG' : 'PNG';
      const imgMime = useJpeg ? 'image/jpeg' : 'image/png';
      const imgQuality = useJpeg ? 0.88 : undefined;

      try {
        while (offsetY < canvas.height) {
          const repeatHeader = pageIndex > 0 && theadBottomPx > 0 && offsetY >= theadBottomPx;
          const headerOffsetPx = repeatHeader ? theadBottomPx : 0;
          const availableBodyHeightPx = Math.max(200, fullPageHeightPx - headerOffsetPx);
          const maxBottomPx = Math.min(canvas.height, offsetY + availableBodyHeightPx);

          let cutY = maxBottomPx;
          if (cutY < canvas.height) {
            const straddling = blocks.find((b) => b.top < maxBottomPx && b.bottom > maxBottomPx);
            if (straddling && straddling.top > offsetY + 20) {
              cutY = straddling.top;
            }
          }

          if (cutY <= offsetY) {
            cutY = maxBottomPx;
          }

          const bodySliceHeightPx = cutY - offsetY;
          const pageCanvas = document.createElement('canvas');
          pageCanvas.width = canvas.width;
          pageCanvas.height = headerOffsetPx + bodySliceHeightPx;

          const ctx = pageCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);

            if (repeatHeader) {
              ctx.drawImage(
                canvas,
                0,
                0,
                canvas.width,
                theadBottomPx,
                0,
                0,
                canvas.width,
                theadBottomPx
              );
            }

            ctx.drawImage(
              canvas,
              0,
              offsetY,
              canvas.width,
              bodySliceHeightPx,
              0,
              headerOffsetPx,
              canvas.width,
              bodySliceHeightPx
            );
          }

          const imgData = pageCanvas.toDataURL(imgMime, imgQuality);
          const pageSliceHeightMm = pageCanvas.height / pxPerMm;
          pageCanvas.width = 0;
          pageCanvas.height = 0;

          if (pageIndex > 0) {
            pdf.addPage();
          }
          pdf.addImage(
            imgData,
            imgFormat,
            marginMm,
            marginMm,
            printableWidthMm,
            pageSliceHeightMm,
            undefined,
            'FAST'
          );

          offsetY = cutY;
          pageIndex += 1;
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }

      pdf.save(`isp-billing-report-${today}.pdf`);
      setPdfNotice(`PDF ডাউনলোড সম্পন্ন হয়েছে (isp-billing-report-${today}.pdf)।`);
    } catch (err) {
      setPdfNotice(
        err instanceof Error
          ? `PDF তৈরি করতে সমস্যা হয়েছে: ${err.message}`
          : 'PDF তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে CSV ডাউনলোড ব্যবহার করুন।'
      );
    } finally {
      setGeneratingPdf(false);
    }
  }

  function handlePrint() {
    setPdfNotice('');
    const inIframe = window.self !== window.top;
    window.print();
    if (inIframe) {
      setPdfNotice(
        'প্রিভিউ ফ্রেমে ব্রাউজার প্রিন্ট ডায়ালগ ব্লক থাকলে সরাসরি "PDF ডাউনলোড" বাটনে ক্লিক করুন।'
      );
    }
  }

  function handleExportCsv() {
    const headers = [
      'Customer ID',
      'PPPoE Username',
      'Name',
      'Mobile',
      'Area',
      'Address',
      'Package',
      'Monthly Bill',
      'Expiry Date',
      'Due Amount',
      'Status',
    ];
    const rows = filtered.map((c) => [
      c.customer_code,
      c.pppoe_username,
      c.full_name,
      c.mobile,
      c.area,
      c.address,
      c.package_name,
      String(c.monthly_bill),
      c.expiry_date,
      String(c.balance < 0 ? Math.abs(c.balance) : 0),
      c.status === 'active' ? 'Active' : 'Disabled',
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `isp-billing-report-${today}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setModeFilter('due')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                modeFilter === 'due' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              শুধু বকেয়া তালিকা
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                modeFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              সকল গ্রাহক
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('disabled')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                modeFilter === 'disabled' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              বন্ধ গ্রাহক
            </button>
          </div>

          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">সব এলাকা</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>CSV ডাউনলোড</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>প্রিন্ট করুন</span>
          </button>

          <button
            type="button"
            disabled={generatingPdf || loading}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>{generatingPdf ? 'PDF তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
          </button>
        </div>
      </div>

      {pdfNotice && (
        <div className="no-print px-4 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
          {pdfNotice}
        </div>
      )}

      <div
        ref={reportRef}
        className="print-only-container bg-white border border-slate-200 rounded-xl p-6 lg:p-8"
      >
        <div className="print-screen-only-heading border-b-2 border-slate-800 pb-4 mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{company.company_name}</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {company.company_address} · হেল্পলাইন: {company.company_phone}
            </p>
            <p className="text-sm font-semibold text-slate-800 mt-2">
              {modeFilter === 'due'
                ? 'গ্রাহক বকেয়া বিল কালেকশন শিট'
                : modeFilter === 'disabled'
                ? 'বন্ধ (Disabled) গ্রাহক তালিকা'
                : 'সকল গ্রাহক ও বিলিং তালিকা'}
              {areaFilter !== 'all' ? ` — এলাকা: ${areaFilter}` : ''}
            </p>
          </div>
          <div className="text-left sm:text-right text-xs text-slate-700 space-y-1">
            <div>
              রিপোর্টের তারিখ: <span className="font-mono font-semibold">{today}</span>
            </div>
            <div>
              মোট গ্রাহক: <span className="font-mono font-semibold tabular-nums">{filtered.length} জন</span>
            </div>
            <div className="text-sm font-bold text-red-700">
              মোট বকেয়া: <span className="font-mono tabular-nums">{formatTaka(totalDue)}</span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto print-overflow-reset">
          <table className="print-table w-full text-left border-collapse text-xs">
            <thead>
              <tr className="print-only-heading-row">
                <th colSpan={12}>
                  <div className="border-b-2 border-slate-800 pb-3 mb-2 flex items-end justify-between gap-4 text-left">
                    <div>
                      <h2 className="text-xl font-bold text-slate-900">{company.company_name}</h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {company.company_address} · হেল্পলাইন: {company.company_phone}
                      </p>
                      <p className="text-sm font-semibold text-slate-800 mt-2">
                        {modeFilter === 'due'
                          ? 'গ্রাহক বকেয়া বিল কালেকশন শিট'
                          : modeFilter === 'disabled'
                          ? 'বন্ধ (Disabled) গ্রাহক তালিকা'
                          : 'সকল গ্রাহক ও বিলিং তালিকা'}
                        {areaFilter !== 'all' ? ` — এলাকা: ${areaFilter}` : ''}
                      </p>
                    </div>
                    <div className="text-right text-xs text-slate-700 space-y-1">
                      <div>
                        রিপোর্টের তারিখ: <span className="font-mono font-semibold">{today}</span>
                      </div>
                      <div>
                        মোট গ্রাহক:{' '}
                        <span className="font-mono font-semibold tabular-nums">{filtered.length} জন</span>
                      </div>
                      <div className="text-sm font-bold text-red-700">
                        মোট বকেয়া: <span className="font-mono tabular-nums">{formatTaka(totalDue)}</span>
                      </div>
                    </div>
                  </div>
                </th>
              </tr>
              <tr className="bg-slate-100 text-slate-700 border-b border-slate-300">
                <th className="py-2 px-2.5 font-semibold">ক্রম</th>
                <th className="py-2 px-2.5 font-semibold">আইডি</th>
                <th className="py-2 px-2.5 font-semibold">PPPoE</th>
                <th className="py-2 px-2.5 font-semibold">গ্রাহকের নাম</th>
                <th className="py-2 px-2.5 font-semibold">মোবাইল</th>
                <th className="py-2 px-2.5 font-semibold min-w-[150px]">ঠিকানা ও এলাকা</th>
                <th className="py-2 px-2.5 font-semibold">প্যাকেজ</th>
                <th className="py-2 px-2.5 font-semibold text-right">মাসিক বিল</th>
                <th className="py-2 px-2.5 font-semibold">মেয়াদ</th>
                <th className="py-2 px-2.5 font-semibold text-right">বকেয়া (৳)</th>
                <th className="py-2 px-2.5 font-semibold text-center">স্ট্যাটাস</th>
                <th className="py-2 px-2.5 font-semibold text-center">আদায় / স্বাক্ষর</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-slate-500">
                    রিপোর্ট লোড হচ্ছে...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-slate-500">
                    নির্বাচিত ফিল্টারে কোনো গ্রাহক পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filtered.map((c, idx) => {
                  const due = c.balance < 0 ? Math.abs(c.balance) : 0;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2 px-2.5 font-mono tabular-nums text-slate-600">{idx + 1}</td>
                      <td className="py-2 px-2.5 font-mono tabular-nums">{c.customer_code}</td>
                      <td className="py-2 px-2.5 font-mono">{c.pppoe_username}</td>
                      <td className="py-2 px-2.5 font-medium text-slate-900">{c.full_name}</td>
                      <td className="py-2 px-2.5 font-mono tabular-nums">{c.mobile}</td>
                      <td className="py-2 px-2.5 max-w-[230px]">
                        {c.address ? (
                          <>
                            <div className="text-slate-800">{c.address}</div>
                            {c.area && !c.address.includes(c.area) && (
                              <div className="text-[10px] text-slate-500">এলাকা: {c.area}</div>
                            )}
                          </>
                        ) : (
                          <span>{c.area}</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5">{c.package_name}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                        {formatTaka(c.monthly_bill)}
                      </td>
                      <td className="py-2 px-2.5 font-mono tabular-nums">{c.expiry_date}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold text-red-700">
                        {due > 0 ? formatTaka(due) : '৳0'}
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        {c.status === 'active' ? 'চালু' : 'বন্ধ'}
                      </td>
                      <td className="py-2 px-2.5 text-center text-slate-400">___________</td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filtered.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 font-bold border-t-2 border-slate-400 text-slate-900">
                  <td colSpan={7} className="py-2.5 px-2.5 text-right">
                    সর্বমোট ({filtered.length} জন):
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                    {formatTaka(totalMonthlyBill)}
                  </td>
                  <td className="py-2.5 px-2.5" />
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-red-700">
                    {formatTaka(totalDue)}
                  </td>
                  <td colSpan={2} className="py-2.5 px-2.5" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="report-signature-block mt-12 pt-4 flex items-center justify-between text-xs text-slate-600">
          <div className="border-t border-slate-400 pt-1.5 w-44 text-center">বিল কালেক্টরের স্বাক্ষর</div>
          <div className="border-t border-slate-400 pt-1.5 w-44 text-center">অফিস / ম্যানেজার স্বাক্ষর</div>
        </div>

        <div className="mt-6 pt-2 border-t border-dashed border-slate-300 text-center text-[10px] text-slate-500">
          Software by AR enterprise
        </div>
      </div>
    </div>
  );
}
