import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileText,
  Loader2,
  MapPin,
  Package,
  Upload,
  X,
} from 'lucide-react';
import { AreaSelectField } from './AreaSelectField';
import { PackageSelectField } from './PackageSelectField';
import {
  fetchDefaultAreas,
  fetchDefaultPackages,
  fetchWorkspaceAreas,
  fetchWorkspacePackages,
  importCustomersBatchToWorkspace,
  type ImportedPdfCustomerInput,
} from '../lib/firestoreService';
import {
  parseCsvFileToCustomers,
  parsePdfFileToCustomers,
  type PdfParseProgress,
} from '../lib/pdfCustomerParser';
import type { AreaItem, PackageItem } from '../types/isp';

interface PdfImportModalProps {
  workspaceId: string;
  workspaceName: string;
  today: string;
  onClose: () => void;
  onImported: (message: string) => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function PdfImportModal({
  workspaceId,
  workspaceName,
  today,
  onClose,
  onImported,
  onNotify,
}: PdfImportModalProps) {
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [autoSave, setAutoSave] = useState(true);
  const [selectedFileName, setSelectedFileName] = useState('');

  const [defaultAreas, setDefaultAreas] = useState<AreaItem[]>([]);
  const [workspaceAreas, setWorkspaceAreas] = useState<AreaItem[]>([]);
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [defaultArea, setDefaultArea] = useState('');
  const [forceDefaultArea, setForceDefaultArea] = useState(false);

  const [defaultPackages, setDefaultPackages] = useState<PackageItem[]>([]);
  const [workspacePackages, setWorkspacePackages] = useState<PackageItem[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(true);
  const [defaultPackageName, setDefaultPackageName] = useState('');
  const [forceDefaultPackage, setForceDefaultPackage] = useState(false);

  const [phase, setPhase] = useState<'idle' | 'parsing' | 'ready' | 'saving' | 'done'>('idle');
  const [parseProgress, setParseProgress] = useState<PdfParseProgress | null>(null);
  const [saveProgress, setSaveProgress] = useState<{ done: number; total: number } | null>(null);
  const [parsedCustomers, setParsedCustomers] = useState<ImportedPdfCustomerInput[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [resultMsg, setResultMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingAreas(true);
    setLoadingPackages(true);
    Promise.all([
      fetchDefaultAreas(),
      fetchWorkspaceAreas(workspaceId),
      fetchDefaultPackages(),
      fetchWorkspacePackages(workspaceId),
    ])
      .then(([defAreas, wsAreas, defPkgs, wsPkgs]) => {
        if (!active) return;
        setDefaultAreas(defAreas);
        setWorkspaceAreas(wsAreas);
        setDefaultPackages(defPkgs);
        setWorkspacePackages(wsPkgs);
      })
      .catch(() => {
        // Leave lists empty if unavailable
      })
      .finally(() => {
        if (active) {
          setLoadingAreas(false);
          setLoadingPackages(false);
        }
      });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const combinedAreaNames = useMemo(() => {
    const names = new Set<string>();
    for (const a of defaultAreas) names.add(a.name);
    for (const a of workspaceAreas) names.add(a.name);
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'bn'));
  }, [defaultAreas, workspaceAreas]);

  const combinedPackages = useMemo(() => {
    const map = new Map<string, PackageItem>();
    for (const p of defaultPackages) map.set(p.name.toLowerCase(), p);
    for (const p of workspacePackages) {
      if (!map.has(p.name.toLowerCase())) map.set(p.name.toLowerCase(), p);
    }
    return Array.from(map.values()).sort(
      (a, b) => a.monthly_price - b.monthly_price || a.name.localeCompare(b.name, 'bn')
    );
  }, [defaultPackages, workspacePackages]);

  function handleAreaAdded(area: AreaItem) {
    if (area.source === 'default') {
      setDefaultAreas((prev) =>
        prev.some((a) => a.id === area.id || a.name.toLowerCase() === area.name.toLowerCase())
          ? prev
          : [...prev, area].sort((a, b) => a.name.localeCompare(b.name, 'bn'))
      );
    } else {
      setWorkspaceAreas((prev) =>
        prev.some((a) => a.id === area.id || a.name.toLowerCase() === area.name.toLowerCase())
          ? prev
          : [...prev, area].sort((a, b) => a.name.localeCompare(b.name, 'bn'))
      );
    }
  }

  function handlePackageAdded(pkg: PackageItem) {
    if (pkg.source === 'default') {
      setDefaultPackages((prev) =>
        prev.some((p) => p.id === pkg.id || p.name.toLowerCase() === pkg.name.toLowerCase())
          ? prev
          : [...prev, pkg].sort((a, b) => a.monthly_price - b.monthly_price || a.name.localeCompare(b.name, 'bn'))
      );
    } else {
      setWorkspacePackages((prev) =>
        prev.some((p) => p.id === pkg.id || p.name.toLowerCase() === pkg.name.toLowerCase())
          ? prev
          : [...prev, pkg].sort((a, b) => a.monthly_price - b.monthly_price || a.name.localeCompare(b.name, 'bn'))
      );
    }
  }

  function handleRowAreaChange(rowIdx: number, nextArea: string) {
    setParsedCustomers((prev) =>
      prev.map((row, idx) => (idx === rowIdx ? { ...row, area: nextArea } : row))
    );
  }

  function handleRowPackageChange(rowIdx: number, nextPkgName: string) {
    const matched = combinedPackages.find((p) => p.name === nextPkgName);
    setParsedCustomers((prev) =>
      prev.map((row, idx) =>
        idx === rowIdx
          ? {
              ...row,
              package_name: nextPkgName,
              ...(matched && (!row.monthly_bill || row.monthly_bill <= 0)
                ? { monthly_bill: matched.monthly_price }
                : {}),
            }
          : row
      )
    );
  }

  async function saveCustomersToFirebase(rows: ImportedPdfCustomerInput[], activeMode: 'merge' | 'replace') {
    setPhase('saving');
    setErrorMsg('');
    setSaveProgress({ done: 0, total: rows.length });
    try {
      const res = await importCustomersBatchToWorkspace({
        workspaceId,
        customers: rows,
        mode: activeMode,
        defaultArea,
        forceDefaultArea,
        defaultPackageName,
        forceDefaultPackage,
        onProgress: (done, total) => {
          setSaveProgress({ done, total });
        },
      });
      setResultMsg(res.message);
      setPhase('done');
      onNotify(res.message);
      await onImported(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase-এ সংরক্ষণ করতে সমস্যা হয়েছে।';
      setErrorMsg(msg);
      setPhase('ready');
      onNotify(msg, true);
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isCsv =
      file.type === 'text/csv' ||
      file.type === 'application/csv' ||
      file.type === 'application/vnd.ms-excel' ||
      lowerName.endsWith('.csv');

    if (!isPdf && !isCsv) {
      setErrorMsg('অনুগ্রহ করে শুধুমাত্র PDF (.pdf) অথবা CSV (.csv) ফাইল নির্বাচন করুন।');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSelectedFileName(file.name);
    setErrorMsg('');
    setResultMsg('');
    setParsedCustomers([]);
    setParseProgress({ completedPages: 0, totalPages: 0, extractedCount: 0, currentPage: 0 });
    setPhase('parsing');

    try {
      const rows = isCsv
        ? await parseCsvFileToCustomers({ file, fallbackYmd: today })
        : await parsePdfFileToCustomers({
            file,
            fallbackYmd: today,
            signal: controller.signal,
            onProgress: (progress) => {
              setParseProgress(progress);
            },
          });

      if (rows.length === 0) {
        setErrorMsg(
          isCsv
            ? 'এই CSV ফাইলে কোনো গ্রাহকের তথ্য পাওয়া যায়নি।'
            : 'এই PDF ফাইলে কোনো গ্রাহকের সারি শনাক্ত করা যায়নি।'
        );
        setPhase('idle');
        return;
      }

      setParsedCustomers(rows);

      if (autoSave) {
        await saveCustomersToFirebase(rows, mode);
      } else {
        setPhase('ready');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ফাইল পড়া যায়নি।';
      setErrorMsg(msg);
      setPhase('idle');
    } finally {
      abortRef.current = null;
    }
  }

  function handleClose() {
    abortRef.current?.abort();
    onClose();
  }

  const totalMonthlyBill = parsedCustomers.reduce((sum, c) => sum + (c.monthly_bill || 0), 0);
  const uniquePackagesCount = new Set(
    parsedCustomers.map((c) =>
      forceDefaultPackage && defaultPackageName.trim()
        ? defaultPackageName.trim()
        : (c.package_name || '').trim() || defaultPackageName.trim() || 'সাধারণ'
    )
  ).size;
  const busy = phase === 'parsing' || phase === 'saving';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-700 shrink-0" />
              <h3 className="text-base font-bold text-slate-900 truncate">
                PDF / CSV তালিকা ইমপোর্ট (সরাসরি Firebase-এ সেভ)
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              টার্গেট ওয়ার্কস্পেস:{' '}
              <span className="font-semibold text-slate-800">{workspaceName}</span>{' '}
              <span className="font-mono">(WS #{workspaceId})</span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Import Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('merge')}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                mode === 'merge'
                  ? 'border-blue-600 bg-blue-50/70'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold text-slate-900">যোগ ও আপডেট করুন (Merge)</div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                বর্তমান গ্রাহক রেখে PDF-এর নতুন গ্রাহক যোগ ও একই আইডি আপডেট হবে।
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('replace')}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                mode === 'replace'
                  ? 'border-amber-600 bg-amber-50/70'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold text-slate-900">পুরনো মুছে প্রতিস্থাপন (Replace All)</div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                এই ওয়ার্কস্পেসের পুরনো গ্রাহক তালিকা মুছে নতুন PDF-এর সব গ্রাহক সেভ হবে।
              </div>
            </button>
          </div>

          {/* Area Assignment */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
              <span>এলাকা নির্ধারণ (ঠিকানা ও এলাকা আলাদা রাখতে)</span>
            </div>
            <p className="text-[11px] text-slate-600">
              ফাইলের ঠিকানা আর এলাকার সাথে মিশবে না। নিচ থেকে ডিফল্ট বা নিজস্ব এলাকা নির্বাচন করুন অথবা নতুন এলাকা যোগ করুন।
            </p>
            <AreaSelectField
              workspaceId={workspaceId}
              value={defaultArea}
              onChange={setDefaultArea}
              defaultAreas={defaultAreas}
              workspaceAreas={workspaceAreas}
              onAreaAdded={handleAreaAdded}
              disabled={busy || loadingAreas}
              allowEmpty
              emptyLabel={loadingAreas ? 'এলাকা তালিকা লোড হচ্ছে...' : 'ফাইলের এলাকা রাখুন / সাধারণ'}
            />
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 pt-0.5 text-[11px] text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="radio"
                  name="areaApplyMode"
                  disabled={busy}
                  checked={!forceDefaultArea}
                  onChange={() => setForceDefaultArea(false)}
                  className="text-blue-700 focus:ring-blue-600"
                />
                <span>ফাইলে আলাদা 'এলাকা' কলাম থাকলে সেটি রাখুন, না থাকলে এই এলাকা বসান</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="radio"
                  name="areaApplyMode"
                  disabled={busy}
                  checked={forceDefaultArea}
                  onChange={() => setForceDefaultArea(true)}
                  className="text-blue-700 focus:ring-blue-600"
                />
                <span>সবার জন্য এই এলাকা ব্যবহার করুন</span>
              </label>
            </div>
          </div>

          {/* Package Assignment */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Package className="w-4 h-4 text-blue-700 shrink-0" />
              <span>ইন্টারনেট প্যাকেজ নির্ধারণ (উল্টাপাল্টা প্যাকেজ বন্ধ করতে)</span>
            </div>
            <p className="text-[11px] text-slate-600">
              ফাইল থেকে আর অপ্রয়োজনীয় প্যাকেজ তৈরি হবে না। ডিফল্ট বা নিজস্ব প্যাকেজ নির্বাচন করুন অথবা নতুন প্যাকেজ যোগ করুন।
            </p>
            <PackageSelectField
              workspaceId={workspaceId}
              value={defaultPackageName}
              onChange={(pkgName) => setDefaultPackageName(pkgName)}
              defaultPackages={defaultPackages}
              workspacePackages={workspacePackages}
              onPackageAdded={handlePackageAdded}
              disabled={busy || loadingPackages}
              allowEmpty
              emptyLabel={loadingPackages ? 'প্যাকেজ তালিকা লোড হচ্ছে...' : 'ফাইলের প্যাকেজ রাখুন / প্রথম ডিফল্ট'}
            />
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 pt-0.5 text-[11px] text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="radio"
                  name="pkgApplyMode"
                  disabled={busy}
                  checked={!forceDefaultPackage}
                  onChange={() => setForceDefaultPackage(false)}
                  className="text-blue-700 focus:ring-blue-600"
                />
                <span>ফাইলে প্যাকেজ থাকলে সেটি রাখুন, না থাকলে এই প্যাকেজ বসান</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="radio"
                  name="pkgApplyMode"
                  disabled={busy}
                  checked={forceDefaultPackage}
                  onChange={() => setForceDefaultPackage(true)}
                  className="text-blue-700 focus:ring-blue-600"
                />
                <span>সবার জন্য এই প্যাকেজ ব্যবহার করুন</span>
              </label>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={busy}
              checked={autoSave}
              onChange={(e) => setAutoSave(e.target.checked)}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>ফাইল পড়া শেষ হলেই সরাসরি Firebase-এ সেভ করুন (প্রিভিউ ছাড়া অটো-সেভ)</span>
          </label>

          {/* Upload Trigger Area */}
          <div className="p-5 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                {selectedFileName || 'গ্রাহক তালিকার PDF অথবা CSV ফাইল নির্বাচন করুন'}
              </div>
              <p className="text-xs text-slate-600">
                বাংলা বা ইংরেজি যেকোনো ISP গ্রাহক তালিকার <span className="font-mono font-semibold">.pdf</span> অথবা <span className="font-mono font-semibold">.csv</span> ফাইল আপলোড করুন।
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" />
              <span>{busy ? 'কাজ চলছে...' : 'PDF / CSV ফাইল আপলোড করুন'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf,text/csv,.csv,application/vnd.ms-excel"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
          </div>

          {/* Parsing Progress */}
          {phase === 'parsing' && parseProgress && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-blue-950">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  {parseProgress.totalPages > 0
                    ? `পৃষ্ঠা ${parseProgress.completedPages} / ${parseProgress.totalPages} বিশ্লেষণ সম্পন্ন`
                    : 'ফাইল পড়া হচ্ছে...'}
                </span>
                <span className="font-mono tabular-nums">
                  শনাক্ত: {parseProgress.extractedCount} জন
                </span>
              </div>
              <div className="w-full h-2 bg-blue-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-300"
                  style={{
                    width:
                      parseProgress.totalPages > 0
                        ? `${Math.round((parseProgress.completedPages / parseProgress.totalPages) * 100)}%`
                        : '12%',
                  }}
                />
              </div>
            </div>
          )}

          {/* Saving Progress */}
          {phase === 'saving' && saveProgress && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-950">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  Firebase Firestore-এ সংরক্ষণ হচ্ছে...
                </span>
                <span className="font-mono tabular-nums">
                  {saveProgress.done} / {saveProgress.total}
                </span>
              </div>
              <div className="w-full h-2 bg-emerald-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-700 transition-all duration-300"
                  style={{
                    width:
                      saveProgress.total > 0
                        ? `${Math.round((saveProgress.done / saveProgress.total) * 100)}%`
                        : '20%',
                  }}
                />
              </div>
            </div>
          )}

          {/* Error */}
          {errorMsg && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Done */}
          {phase === 'done' && resultMsg && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>{resultMsg}</span>
            </div>
          )}

          {/* Parsed Summary & Preview */}
          {parsedCustomers.length > 0 && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 bg-slate-50 border border-slate-200 rounded-xl divide-x divide-slate-200 overflow-hidden">
                <div className="p-3">
                  <div className="text-[11px] text-slate-500">মোট শনাক্তকৃত গ্রাহক</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                    {parsedCustomers.length} জন
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-slate-500">প্যাকেজ সংখ্যা</div>
                  <div className="text-base font-bold font-mono tabular-nums text-blue-700">
                    {uniquePackagesCount} টি
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-slate-500">মোট মাসিক বিল</div>
                  <div className="text-base font-bold font-mono tabular-nums text-emerald-700">
                    ৳{totalMonthlyBill.toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-between">
                  <span>তথ্য প্রিভিউ (প্রথম {Math.min(50, parsedCustomers.length)} জন)</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    মোট {parsedCustomers.length} সারি
                  </span>
                </div>
                <div className="max-h-56 overflow-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                        <th className="py-2 px-3 font-semibold">#</th>
                        <th className="py-2 px-3 font-semibold">আইডি / PPPoE</th>
                        <th className="py-2 px-3 font-semibold">নাম ও মোবাইল</th>
                        <th className="py-2 px-3 font-semibold">এলাকা</th>
                        <th className="py-2 px-3 font-semibold">ঠিকানা</th>
                        <th className="py-2 px-3 font-semibold">প্যাকেজ</th>
                        <th className="py-2 px-3 font-semibold text-right">বিল / ব্যালেন্স</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {parsedCustomers.slice(0, 50).map((c, idx) => {
                        const effectiveArea =
                          forceDefaultArea && defaultArea.trim()
                            ? defaultArea.trim()
                            : (c.area || '').trim();
                        return (
                          <tr key={`${c.customer_code}_${idx}`} className="hover:bg-slate-50">
                            <td className="py-1.5 px-3 font-mono text-slate-500">{idx + 1}</td>
                            <td className="py-1.5 px-3 font-mono">
                              <div className="font-semibold text-slate-900">{c.customer_code}</div>
                              <div className="text-blue-700">{c.pppoe_username}</div>
                            </td>
                            <td className="py-1.5 px-3">
                              <div className="font-medium text-slate-900">{c.full_name}</div>
                              <div className="font-mono text-slate-500">{c.mobile}</div>
                            </td>
                            <td className="py-1.5 px-3 min-w-[130px]">
                              <select
                                disabled={busy || forceDefaultArea}
                                value={effectiveArea}
                                onChange={(e) => handleRowAreaChange(idx, e.target.value)}
                                aria-label="এলাকা"
                                className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white disabled:bg-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-600"
                              >
                                <option value="">{defaultArea.trim() || 'সাধারণ'}</option>
                                {combinedAreaNames.map((name) => (
                                  <option key={name} value={name}>
                                    {name}
                                  </option>
                                ))}
                                {effectiveArea && !combinedAreaNames.includes(effectiveArea) && (
                                  <option value={effectiveArea}>{effectiveArea}</option>
                                )}
                              </select>
                            </td>
                            <td className="py-1.5 px-3 text-slate-600 max-w-[160px] truncate" title={c.address || ''}>
                              {c.address || '—'}
                            </td>
                            <td className="py-1.5 px-3 min-w-[140px] space-y-1">
                              <select
                                disabled={busy || forceDefaultPackage}
                                value={
                                  forceDefaultPackage && defaultPackageName.trim()
                                    ? defaultPackageName.trim()
                                    : (c.package_name || '').trim()
                                }
                                onChange={(e) => handleRowPackageChange(idx, e.target.value)}
                                aria-label="প্যাকেজ"
                                className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white disabled:bg-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-600"
                              >
                                <option value="">{defaultPackageName.trim() || 'ডিফল্ট'}</option>
                                {combinedPackages.map((pkg) => (
                                  <option key={`${pkg.source || 'ws'}_${pkg.id}`} value={pkg.name}>
                                    {pkg.name} (৳{pkg.monthly_price})
                                  </option>
                                ))}
                                {(c.package_name || '').trim() &&
                                  !combinedPackages.some(
                                    (p) => p.name.toLowerCase() === (c.package_name || '').trim().toLowerCase()
                                  ) && (
                                    <option value={(c.package_name || '').trim()}>
                                      {(c.package_name || '').trim()}
                                    </option>
                                  )}
                              </select>
                              <div className="text-slate-500 font-mono text-[10px]">{c.expiry_date}</div>
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                              <div>৳{c.monthly_bill}</div>
                              <div className={c.balance < 0 ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                                {c.balance}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            {phase === 'done' ? 'সম্পন্ন' : busy ? 'বাতিল করুন' : 'বন্ধ করুন'}
          </button>

          {phase === 'ready' && parsedCustomers.length > 0 && (
            <button
              type="button"
              onClick={() => void saveCustomersToFirebase(parsedCustomers, mode)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <Database className="w-4 h-4" />
              <span>সব গ্রাহক ({parsedCustomers.length} জন) Firebase-এ সেভ করুন</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
