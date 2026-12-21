import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Database,
  Download,
  Loader2,
  MapPin,
  Package,
  RadioTower,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AreaSelectField } from './AreaSelectField';
import { PackageSelectField } from './PackageSelectField';
import { PopSelectField } from './PopSelectField';
import {
  fetchDefaultAreas,
  fetchDefaultPackages,
  fetchDefaultPops,
  fetchWorkspaceAreas,
  fetchWorkspacePackages,
  fetchWorkspacePops,
  importCustomersBatchToWorkspace,
  type ImportedPdfCustomerInput,
} from '../lib/firestoreService';
import {
  autoDetectColumnMappings,
  buildCustomersFromMappedMatrix,
  downloadSampleSpreadsheet,
  extractSheetMatrix,
  IMPORT_FIELD_OPTIONS,
  parseDelimitedText,
  parseSpreadsheetFile,
  toBengaliDigits,
  type ImportFieldKey,
  type ParsedSheetMatrix,
  type ScientificNotationWarning,
} from '../lib/spreadsheetCustomerParser';
import type { AreaItem, PackageItem, PopItem } from '../types/isp';

interface SpreadsheetImportModalProps {
  workspaceId: string;
  workspaceName: string;
  existingCustomerCount?: number;
  today: string;
  onClose: () => void;
  onImported: (message: string) => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const SUPPORTED_EXT_REGEX = /\.(xlsx|xls|csv|ods)$/i;

export function SpreadsheetImportModal({
  workspaceId,
  workspaceName,
  existingCustomerCount = 0,
  today,
  onClose,
  onImported,
  onNotify,
}: SpreadsheetImportModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [sampleMenuOpen, setSampleMenuOpen] = useState(false);

  // Step 1 state
  const [isDragging, setIsDragging] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [parsingFile, setParsingFile] = useState(false);

  // Step 2 state
  const [matrix, setMatrix] = useState<ParsedSheetMatrix | null>(null);
  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [mappings, setMappings] = useState<ImportFieldKey[]>([]);

  // Step 3 state
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [clearPaymentsOnReplace, setClearPaymentsOnReplace] = useState(false);
  const [parsedCustomers, setParsedCustomers] = useState<ImportedPdfCustomerInput[]>([]);
  const [scientificWarnings, setScientificWarnings] = useState<ScientificNotationWarning[]>([]);
  const [showAllPreviewRows, setShowAllPreviewRows] = useState(false);

  const [defaultAreas, setDefaultAreas] = useState<AreaItem[]>([]);
  const [workspaceAreas, setWorkspaceAreas] = useState<AreaItem[]>([]);
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [defaultArea, setDefaultArea] = useState('');
  const [forceDefaultArea, setForceDefaultArea] = useState(false);

  const [defaultPops, setDefaultPops] = useState<PopItem[]>([]);
  const [workspacePops, setWorkspacePops] = useState<PopItem[]>([]);
  const [loadingPops, setLoadingPops] = useState(true);
  const [defaultPop, setDefaultPop] = useState('');
  const [forceDefaultPop, setForceDefaultPop] = useState(false);

  const [defaultPackages, setDefaultPackages] = useState<PackageItem[]>([]);
  const [workspacePackages, setWorkspacePackages] = useState<PackageItem[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(true);
  const [defaultPackageName, setDefaultPackageName] = useState('');
  const [forceDefaultPackage, setForceDefaultPackage] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveDone, setSaveDone] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ done: number; total: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [resultMsg, setResultMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const sampleMenuRef = useRef<HTMLDivElement>(null);

  const todayBengaliLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('bn-BD', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Dhaka',
      }).format(new Date());
    } catch {
      return today;
    }
  }, [today]);

  useEffect(() => {
    let active = true;
    setLoadingAreas(true);
    setLoadingPops(true);
    setLoadingPackages(true);
    Promise.all([
      fetchDefaultAreas(),
      fetchWorkspaceAreas(workspaceId),
      fetchDefaultPops(),
      fetchWorkspacePops(workspaceId),
      fetchDefaultPackages(),
      fetchWorkspacePackages(workspaceId),
    ])
      .then(([defAreas, wsAreas, defPops, wsPops, defPkgs, wsPkgs]) => {
        if (!active) return;
        setDefaultAreas(defAreas);
        setWorkspaceAreas(wsAreas);
        setDefaultPops(defPops);
        setWorkspacePops(wsPops);
        setDefaultPackages(defPkgs);
        setWorkspacePackages(wsPkgs);
      })
      .catch((err) => {
        if (!active) return;
        const msg =
          err instanceof Error
            ? `এলাকা/POP/প্যাকেজ তালিকা লোড করা যায়নি: ${err.message}`
            : 'এলাকা, POP ও প্যাকেজ তালিকা লোড করতে সমস্যা হয়েছে।';
        setErrorMsg(msg);
        onNotify(msg, true);
      })
      .finally(() => {
        if (active) {
          setLoadingAreas(false);
          setLoadingPops(false);
          setLoadingPackages(false);
        }
      });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  useEffect(() => {
    if (!sampleMenuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (sampleMenuRef.current && !sampleMenuRef.current.contains(e.target as Node)) {
        setSampleMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [sampleMenuOpen]);

  const combinedAreaNames = useMemo(() => {
    const names = new Set<string>();
    for (const a of defaultAreas) names.add(a.name);
    for (const a of workspaceAreas) names.add(a.name);
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'bn'));
  }, [defaultAreas, workspaceAreas]);

  const combinedPopNames = useMemo(() => {
    const names = new Set<string>();
    for (const p of defaultPops) names.add(p.name);
    for (const p of workspacePops) names.add(p.name);
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'bn'));
  }, [defaultPops, workspacePops]);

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

  const headersForMapping = useMemo(() => {
    if (!matrix || matrix.rows.length === 0) return [];
    const firstRow = matrix.rows[0];
    return firstRow.map((cell, idx) =>
      hasHeaderRow && cell.trim() ? cell.trim() : `কলাম ${toBengaliDigits(idx + 1)}`
    );
  }, [matrix, hasHeaderRow]);

  const sampleRowsForMapping = useMemo(() => {
    if (!matrix) return [];
    const start = hasHeaderRow ? 1 : 0;
    return matrix.rows.slice(start, start + 2);
  }, [matrix, hasHeaderRow]);

  const mappedFieldSet = useMemo(
    () => new Set(mappings.filter((m) => m !== 'ignore')),
    [mappings]
  );

  const hasIdentityMapping =
    mappedFieldSet.has('full_name') ||
    mappedFieldSet.has('pppoe_username') ||
    mappedFieldSet.has('customer_code');

  const flaggedRowIndexSet = useMemo(
    () => new Set(scientificWarnings.map((w) => w.rowIndex)),
    [scientificWarnings]
  );

  function loadMatrixIntoStep2(nextMatrix: ParsedSheetMatrix) {
    setErrorMsg('');
    setSaveDone(false);
    setResultMsg('');
    setMatrix(nextMatrix);

    const firstRow = nextMatrix.rows[0] || [];
    const autoDetected = autoDetectColumnMappings(firstRow);
    const recognizedCount = autoDetected.filter((k) => k !== 'ignore').length;
    const guessHasHeader = recognizedCount >= 2;
    setHasHeaderRow(guessHasHeader);
    setMappings(
      guessHasHeader
        ? autoDetected
        : firstRow.map((_, idx) => {
            const positional: ImportFieldKey[] = [
              'customer_code',
              'pppoe_username',
              'full_name',
              'mobile',
              'package_name',
              'address',
              'expiry_date',
              'monthly_bill',
              'balance',
              'status',
            ];
            return positional[idx] ?? 'ignore';
          })
    );
    setStep(2);
  }

  async function handleProcessFile(file: File) {
    if (!SUPPORTED_EXT_REGEX.test(file.name)) {
      setErrorMsg('অনুগ্রহ করে শুধুমাত্র .xlsx, .xls, .csv অথবা .ods ফাইল নির্বাচন করুন।');
      return;
    }

    setParsingFile(true);
    setErrorMsg('');
    try {
      const nextMatrix = await parseSpreadsheetFile(file);
      loadMatrixIntoStep2(nextMatrix);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ফাইলটি পড়া যায়নি। অনুগ্রহ করে ফরম্যাট যাচাই করুন।';
      setErrorMsg(msg);
    } finally {
      setParsingFile(false);
    }
  }

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void handleProcessFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    void handleProcessFile(file);
  }

  function handleTakePastedData() {
    const trimmed = pasteText.trim();
    if (!trimmed) {
      setErrorMsg('পেস্ট করার বক্সে আগে এক্সেল বা শিট থেকে কপি করা ডেটা বসান।');
      return;
    }
    const parsed = parseDelimitedText(trimmed, 'পেস্ট করা ডাটা');
    if (parsed.rows.length === 0) {
      setErrorMsg('পেস্ট করা টেক্সট থেকে কোনো সারি শনাক্ত করা যায়নি।');
      return;
    }
    loadMatrixIntoStep2(parsed);
  }

  function handleSheetSwitch(sheetName: string) {
    if (!matrix?.workbook) return;
    const nextMatrix = extractSheetMatrix(matrix.workbook, sheetName, matrix.sourceName);
    if (nextMatrix.rows.length === 0) {
      setErrorMsg(`"${sheetName}" শিটে কোনো ডেটা পাওয়া যায়নি।`);
      return;
    }
    loadMatrixIntoStep2(nextMatrix);
  }

  function handleToggleHeaderRow(checked: boolean) {
    setHasHeaderRow(checked);
    if (!matrix?.rows[0]) return;
    if (checked) {
      setMappings(autoDetectColumnMappings(matrix.rows[0]));
    }
  }

  function handleMappingChange(colIdx: number, nextField: ImportFieldKey) {
    setMappings((prev) => prev.map((val, idx) => (idx === colIdx ? nextField : val)));
  }

  function handleProceedToPreview() {
    if (!matrix) return;
    if (!hasIdentityMapping) {
      setErrorMsg('অন্তত "গ্রাহকের নাম", "PPPoE ইউজারনেম" অথবা "গ্রাহক আইডি" কলাম মিলিয়ে দিন।');
      return;
    }

    const { customers, scientificWarnings: warnings } = buildCustomersFromMappedMatrix({
      matrix,
      hasHeaderRow,
      mappings,
      fallbackYmd: today,
    });

    if (customers.length === 0) {
      setErrorMsg('নির্বাচিত কলাম ম্যাপিং অনুযায়ী কোনো বৈধ গ্রাহকের সারি পাওয়া যায়নি।');
      return;
    }

    setErrorMsg('');
    setParsedCustomers(customers);
    setScientificWarnings(warnings);
    setShowAllPreviewRows(false);
    setSaveDone(false);
    setStep(3);
  }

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

  function handlePopAdded(pop: PopItem) {
    if (pop.source === 'default') {
      setDefaultPops((prev) =>
        prev.some((p) => p.id === pop.id || p.name.toLowerCase() === pop.name.toLowerCase())
          ? prev
          : [...prev, pop].sort((a, b) => a.name.localeCompare(b.name, 'bn'))
      );
    } else {
      setWorkspacePops((prev) =>
        prev.some((p) => p.id === pop.id || p.name.toLowerCase() === pop.name.toLowerCase())
          ? prev
          : [...prev, pop].sort((a, b) => a.name.localeCompare(b.name, 'bn'))
      );
    }
  }

  function handleRowAreaChange(rowIdx: number, nextArea: string) {
    setParsedCustomers((prev) =>
      prev.map((row, idx) => (idx === rowIdx ? { ...row, area: nextArea } : row))
    );
  }

  function handleRowPopChange(rowIdx: number, nextPop: string) {
    setParsedCustomers((prev) =>
      prev.map((row, idx) => (idx === rowIdx ? { ...row, pop: nextPop } : row))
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

  async function handleSaveToFirebase() {
    if (parsedCustomers.length === 0) return;
    setSaving(true);
    setErrorMsg('');
    setSaveProgress({ done: 0, total: parsedCustomers.length });
    try {
      const res = await importCustomersBatchToWorkspace({
        workspaceId,
        customers: parsedCustomers,
        mode,
        clearPaymentsOnReplace: mode === 'replace' && clearPaymentsOnReplace,
        defaultArea,
        forceDefaultArea,
        defaultPop,
        forceDefaultPop,
        defaultPackageName,
        forceDefaultPackage,
        onProgress: (done, total) => {
          setSaveProgress({ done, total });
        },
      });
      setResultMsg(res.message);
      setSaveDone(true);
      onNotify(res.message);
      await onImported(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase-এ সংরক্ষণ করতে সমস্যা হয়েছে।';
      setErrorMsg(msg);
      onNotify(msg, true);
    } finally {
      setSaving(false);
    }
  }

  function handleResetForAnotherImport() {
    setStep(1);
    setMatrix(null);
    setMappings([]);
    setParsedCustomers([]);
    setScientificWarnings([]);
    setSaveDone(false);
    setResultMsg('');
    setErrorMsg('');
    setSaveProgress(null);
    setPasteText('');
  }

  const totalMonthlyBill = parsedCustomers.reduce((sum, c) => sum + (c.monthly_bill || 0), 0);
  const uniquePackagesCount = new Set(
    parsedCustomers.map((c) =>
      forceDefaultPackage && defaultPackageName.trim()
        ? defaultPackageName.trim()
        : (c.package_name || '').trim() || defaultPackageName.trim() || 'সাধারণ'
    )
  ).size;

  const previewRows = showAllPreviewRows
    ? parsedCustomers.slice(0, 200)
    : parsedCustomers.slice(0, 50);

  const busy = parsingFile || saving;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-50 border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-slate-900 truncate">
              এক্সেল থেকে গ্রাহক ইমপোর্ট
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {todayBengaliLabel} · ওয়ার্কস্পেস:{' '}
              <span className="font-semibold text-slate-700">{workspaceName}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {/* Intro text & Quick buttons */}
          <div className="space-y-4">
            <p className="text-sm text-slate-700 leading-relaxed max-w-3xl">
              অন্য সফটওয়্যার বা এক্সেল থেকে গ্রাহকের তালিকা এক বারে আনুন। কলাম মিলিয়ে দেখে নিয়ে তারপর ইমপোর্ট হবে — হুট করে কিছু সেভ হবে না।
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Sample File Dropdown */}
              <div className="relative" ref={sampleMenuRef}>
                <button
                  type="button"
                  onClick={() => setSampleMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                  <span>নমুনা ফাইল</span>
                </button>
                {sampleMenuOpen && (
                  <div className="absolute left-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-20">
                    <button
                      type="button"
                      onClick={() => {
                        downloadSampleSpreadsheet('xlsx');
                        setSampleMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-700" />
                      <span>এক্সেল নমুনা (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadSampleSpreadsheet('csv');
                        setSampleMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-blue-700" />
                      <span>CSV নমুনা (.csv)</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Users className="w-4 h-4 text-slate-500" />
                <span>গ্রাহক তালিকা ({toBengaliDigits(existingCustomerCount)})</span>
              </button>
            </div>

            {/* 3-Step Indicator */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {[
                { num: 1 as const, bn: '১', label: 'ফাইল দিন' },
                { num: 2 as const, bn: '২', label: 'কলাম মেলান' },
                { num: 3 as const, bn: '৩', label: 'দেখে ইমপোর্ট করুন' },
              ].map((s) => {
                const isActive = step === s.num;
                const isCompleted = step > s.num || (s.num === 3 && saveDone);
                const canClick =
                  !saving &&
                  (s.num === 1 ||
                    (s.num === 2 && Boolean(matrix)) ||
                    (s.num === 3 && parsedCustomers.length > 0));
                return (
                  <button
                    key={s.num}
                    type="button"
                    disabled={!canClick}
                    onClick={() => {
                      if (!canClick) return;
                      setErrorMsg('');
                      setStep(s.num);
                    }}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-full border transition-colors whitespace-nowrap ${
                      isActive
                        ? 'border-blue-600 bg-white text-blue-700'
                        : isCompleted
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 cursor-pointer'
                        : 'border-slate-200 bg-white text-slate-500 disabled:cursor-default'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] font-bold shrink-0 ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : isCompleted
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {isCompleted && !isActive ? <Check className="w-3 h-3" /> : s.bn}
                    </span>
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Error Banner */}
          {errorMsg && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* STEP 1: Upload or Paste */}
          {step === 1 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                {/* Left Dropzone */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !busy && fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !busy) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`min-h-[250px] p-6 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center text-center transition-colors cursor-pointer select-none ${
                    isDragging
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-300 bg-slate-50/50 hover:border-blue-500 hover:bg-blue-50/30'
                  }`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center mb-4">
                    {parsingFile ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      <Upload className="w-6 h-6" />
                    )}
                  </div>
                  <div className="text-base font-bold text-slate-900">
                    {parsingFile ? 'ফাইল পড়া হচ্ছে...' : 'এক্সেল / CSV ফাইল এখানে ছাড়ুন'}
                  </div>
                  <p className="text-sm text-slate-600 mt-1.5">
                    অথবা চাপ দিয়ে ফাইল বাছাই করুন
                  </p>
                  <p className="text-xs font-mono text-slate-500 mt-3 tracking-wide">
                    .xlsx · .xls · .csv · .ods
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/vnd.oasis.opendocument.spreadsheet,text/csv"
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                </div>

                {/* Right Paste Area */}
                <div className="flex flex-col gap-3">
                  <h4 className="text-sm font-bold text-slate-900">
                    অথবা এক্সেল থেকে কপি করে এখানে পেস্ট করুন
                  </h4>
                  <textarea
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    disabled={busy}
                    placeholder="হেডার সহ সারিগুলো সিলেক্ট করে Ctrl+C, তারপর এখানে Ctrl+V করুন..."
                    className="flex-1 min-h-[168px] w-full p-3.5 text-xs font-mono text-slate-800 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                  />
                  <div>
                    <button
                      type="button"
                      disabled={busy || !pasteText.trim()}
                      onClick={handleTakePastedData}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-4 h-4" />
                      <span>পেস্ট করা ডাটা নিন</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Scientific Notation Tip */}
              <div className="pt-4 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  এক্সেলে NID বা মোবাইলের মতো লম্বা নম্বর অনেক সময় <span className="font-mono font-semibold text-slate-800">7.528E+11</span> হয়ে যায় — তখন আসল নম্বর হারিয়ে যায়। ইমপোর্টের পরে এমন সারিগুলোর তালিকা দেখানো হবে।
                </span>
              </div>
            </div>
          )}

          {/* STEP 2: Column Mapping */}
          {step === 2 && matrix && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    ফাইল: {matrix.sourceName}
                  </div>
                  <div className="text-xs text-slate-500">
                    মোট <span className="font-mono font-semibold text-slate-800">{Math.max(0, matrix.rows.length - (hasHeaderRow ? 1 : 0))}</span> টি সারি ·{' '}
                    <span className="font-mono font-semibold text-slate-800">{headersForMapping.length}</span> টি কলাম শনাক্ত হয়েছে
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {matrix.sheetNames.length > 1 && (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                      <span className="font-semibold">শিট:</span>
                      <select
                        value={matrix.activeSheet}
                        onChange={(e) => handleSheetSwitch(e.target.value)}
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {matrix.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={hasHeaderRow}
                      onChange={(e) => handleToggleHeaderRow(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>প্রথম সারিটি কলামের নাম</span>
                  </label>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-4 font-semibold">ফাইলের কলাম</th>
                      <th className="py-2.5 px-4 font-semibold">নমুনা তথ্য (প্রথম ২ সারি)</th>
                      <th className="py-2.5 px-4 font-semibold min-w-[230px]">কোথায় বসবে</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {headersForMapping.map((colHeader, colIdx) => {
                      const mapped = mappings[colIdx] ?? 'ignore';
                      const sample1 = sampleRowsForMapping[0]?.[colIdx] || '';
                      const sample2 = sampleRowsForMapping[1]?.[colIdx] || '';
                      return (
                        <tr
                          key={`${colIdx}_${colHeader}`}
                          className={mapped === 'ignore' ? 'bg-slate-50/50' : 'bg-white'}
                        >
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {colHeader}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 max-w-[300px]">
                            <div className="truncate">{sample1 || '—'}</div>
                            {sample2 && (
                              <div className="truncate text-slate-400 mt-0.5">{sample2}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            <select
                              value={mapped}
                              onChange={(e) =>
                                handleMappingChange(colIdx, e.target.value as ImportFieldKey)
                              }
                              aria-label={`${colHeader} কলাম ম্যাপিং`}
                              className={`w-full px-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                                mapped === 'ignore'
                                  ? 'border-slate-300 text-slate-500 bg-white'
                                  : 'border-blue-300 text-blue-900 bg-blue-50/40 font-semibold'
                              }`}
                            >
                              {IMPORT_FIELD_OPTIONS.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs text-slate-600">
                  {hasIdentityMapping ? (
                    <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      কলাম শনাক্ত ঠিক আছে। পরবর্তী ধাপে গিয়ে যাচাই করুন।
                    </span>
                  ) : (
                    <span className="text-amber-700 font-medium inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      অন্তত নাম, PPPoE ইউজারনেম অথবা গ্রাহক আইডি কলাম বেছে নিন।
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setStep(1);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>পেছনে</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasIdentityMapping}
                    onClick={handleProceedToPreview}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <span>পরবর্তী: দেখে ইমপোর্ট করুন</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Review, Configure Area/Package, and Import */}
          {step === 3 && !saveDone && (
            <div className="space-y-4">
              {/* Mode selection */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setMode('merge')}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                      mode === 'merge'
                        ? 'border-blue-600 bg-blue-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">যোগ ও আপডেট করুন (Merge)</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      বর্তমান গ্রাহক রেখে নতুন গ্রাহক যোগ ও একই আইডি আপডেট হবে।
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setMode('replace')}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                      mode === 'replace'
                        ? 'border-amber-600 bg-amber-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">পুরনো মুছে প্রতিস্থাপন (Replace All)</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      এই ওয়ার্কস্পেসের পুরনো গ্রাহক তালিকা মুছে নতুন সব গ্রাহক সেভ হবে।
                    </div>
                  </button>
                </div>

                {mode === 'replace' && (
                  <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-950 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={saving}
                      checked={clearPaymentsOnReplace}
                      onChange={(e) => setClearPaymentsOnReplace(e.target.checked)}
                      className="mt-0.5 rounded border-amber-400 text-amber-700 focus:ring-amber-600"
                    />
                    <span>
                      <span className="font-bold">পুরনো পেমেন্ট রেকর্ডগুলোও মুছে ফেলুন</span>
                      <span className="block text-[11px] text-amber-800 mt-0.5">
                        টিক দিলে পুরনো সব বিল কালেকশন হিস্ট্রি স্থায়ীভাবে মুছে পেমেন্ট সংখ্যা ০ হবে (সতর্কতা: ফিরে পাওয়া যাবে না)।
                      </span>
                    </span>
                  </label>
                )}

                {/* Area, POP & Package Assignment */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>এলাকা নির্ধারণ</span>
                    </div>
                    <AreaSelectField
                      workspaceId={workspaceId}
                      value={defaultArea}
                      onChange={setDefaultArea}
                      defaultAreas={defaultAreas}
                      workspaceAreas={workspaceAreas}
                      onAreaAdded={handleAreaAdded}
                      disabled={saving || loadingAreas}
                      allowEmpty
                      emptyLabel={loadingAreas ? 'এলাকা লোড হচ্ছে...' : 'ফাইলের এলাকা রাখুন / সাধারণ'}
                    />
                    <div className="space-y-1 text-[11px] text-slate-700">
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="radio"
                          name="areaApplyMode"
                          disabled={saving}
                          checked={!forceDefaultArea}
                          onChange={() => setForceDefaultArea(false)}
                        />
                        <span>ফাইলে থাকলে সেটি রাখুন, না থাকলে এই এলাকা বসান</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="radio"
                          name="areaApplyMode"
                          disabled={saving}
                          checked={forceDefaultArea}
                          onChange={() => setForceDefaultArea(true)}
                        />
                        <span>সবার জন্য এই এলাকা ব্যবহার করুন</span>
                      </label>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <RadioTower className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>POP নির্ধারণ</span>
                    </div>
                    <PopSelectField
                      workspaceId={workspaceId}
                      value={defaultPop}
                      onChange={setDefaultPop}
                      defaultPops={defaultPops}
                      workspacePops={workspacePops}
                      onPopAdded={handlePopAdded}
                      disabled={saving || loadingPops}
                      allowEmpty
                      emptyLabel={loadingPops ? 'POP লোড হচ্ছে...' : 'ফাইলের POP রাখুন / খালি'}
                    />
                    <div className="space-y-1 text-[11px] text-slate-700">
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="radio"
                          name="popApplyMode"
                          disabled={saving}
                          checked={!forceDefaultPop}
                          onChange={() => setForceDefaultPop(false)}
                        />
                        <span>ফাইলে থাকলে সেটি রাখুন, না থাকলে এই POP বসান</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="radio"
                          name="popApplyMode"
                          disabled={saving}
                          checked={forceDefaultPop}
                          onChange={() => setForceDefaultPop(true)}
                        />
                        <span>সবার জন্য এই POP ব্যবহার করুন</span>
                      </label>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Package className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>প্যাকেজ নির্ধারণ</span>
                    </div>
                    <PackageSelectField
                      workspaceId={workspaceId}
                      value={defaultPackageName}
                      onChange={(pkgName) => setDefaultPackageName(pkgName)}
                      defaultPackages={defaultPackages}
                      workspacePackages={workspacePackages}
                      onPackageAdded={handlePackageAdded}
                      disabled={saving || loadingPackages}
                      allowEmpty
                      emptyLabel={loadingPackages ? 'প্যাকেজ লোড হচ্ছে...' : 'ফাইলের প্যাকেজ রাখুন / প্রথম ডিফল্ট'}
                    />
                    <div className="space-y-1 text-[11px] text-slate-700">
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="radio"
                          name="pkgApplyMode"
                          disabled={saving}
                          checked={!forceDefaultPackage}
                          onChange={() => setForceDefaultPackage(false)}
                        />
                        <span>ফাইলে থাকলে সেটি রাখুন, না থাকলে এই প্যাকেজ বসান</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="radio"
                          name="pkgApplyMode"
                          disabled={saving}
                          checked={forceDefaultPackage}
                          onChange={() => setForceDefaultPackage(true)}
                        />
                        <span>সবার জন্য এই প্যাকেজ ব্যবহার করুন</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Scientific Notation Warning Box */}
              {scientificWarnings.length > 0 && (
                <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      সতর্কতা: {toBengaliDigits(scientificWarnings.length)} টি ঘরে লম্বা নম্বর এক্সেলের কারণে বৈজ্ঞানিক ফরম্যাটে (যেমন 7.528E+11) পাওয়া গেছে
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-900">
                    নিচের সারিগুলো হলুদ রঙে চিহ্নিত করা হয়েছে। ইমপোর্টের পরেও এগুলোর সম্পূর্ণ তালিকা দেখানো হবে যাতে সহজে ঠিক করতে পারেন।
                  </p>
                </div>
              )}

              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 bg-white border border-slate-200 rounded-2xl divide-x divide-y sm:divide-y-0 divide-slate-200 overflow-hidden">
                <div className="p-4">
                  <div className="text-[11px] text-slate-500">মোট গ্রাহক</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {parsedCustomers.length} জন
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-slate-500">প্যাকেজ সংখ্যা</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-blue-700 mt-0.5">
                    {uniquePackagesCount} টি
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-slate-500">মোট মাসিক বিল</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                    ৳{totalMonthlyBill.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-slate-500">নম্বর সতর্কতা (E+)</div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                      scientificWarnings.length > 0 ? 'text-amber-700' : 'text-slate-400'
                    }`}
                  >
                    {scientificWarnings.length} টি
                  </div>
                </div>
              </div>

              {/* Saving Progress */}
              {saving && saveProgress && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-2">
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

              {/* Preview Table */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    তথ্য প্রিভিউ ({previewRows.length} / {parsedCustomers.length} জন)
                  </span>
                  {parsedCustomers.length > 50 && (
                    <button
                      type="button"
                      onClick={() => setShowAllPreviewRows((v) => !v)}
                      className="text-blue-700 hover:underline font-semibold cursor-pointer"
                    >
                      {showAllPreviewRows
                        ? 'প্রথম ৫০ জন দেখান'
                        : `আরো দেখান (সর্বোচ্চ ${Math.min(200, parsedCustomers.length)} জন)`}
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 sticky top-0 z-10">
                        <th className="py-2 px-3 font-semibold">#</th>
                        <th className="py-2 px-3 font-semibold">আইডি / PPPoE</th>
                        <th className="py-2 px-3 font-semibold">নাম ও মোবাইল</th>
                        <th className="py-2 px-3 font-semibold">এলাকা / POP</th>
                        <th className="py-2 px-3 font-semibold">ঠিকানা</th>
                        <th className="py-2 px-3 font-semibold">প্যাকেজ</th>
                        <th className="py-2 px-3 font-semibold text-right">বিল / ব্যালেন্স</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {previewRows.map((c, idx) => {
                        const effectiveArea =
                          forceDefaultArea && defaultArea.trim()
                            ? defaultArea.trim()
                            : (c.area || '').trim();
                        const effectivePop =
                          forceDefaultPop && defaultPop.trim()
                            ? defaultPop.trim()
                            : (c.pop || '').trim();
                        const hasSciFlag = flaggedRowIndexSet.has(idx);
                        return (
                          <tr
                            key={`${c.customer_code}_${idx}`}
                            className={hasSciFlag ? 'bg-amber-50/70' : 'hover:bg-slate-50'}
                          >
                            <td className="py-2 px-3 font-mono text-slate-500">{idx + 1}</td>
                            <td className="py-2 px-3 font-mono">
                              <div className="font-semibold text-slate-900">{c.customer_code}</div>
                              <div className="text-blue-700">{c.pppoe_username}</div>
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-medium text-slate-900">{c.full_name}</div>
                              <div className={`font-mono ${hasSciFlag ? 'text-amber-800 font-semibold' : 'text-slate-500'}`}>
                                {c.mobile}
                              </div>
                            </td>
                            <td className="py-2 px-3 min-w-[140px] space-y-1">
                              <select
                                disabled={saving || forceDefaultArea}
                                value={effectiveArea}
                                onChange={(e) => handleRowAreaChange(idx, e.target.value)}
                                aria-label="এলাকা"
                                className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded-md bg-white disabled:bg-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-600"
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
                              <select
                                disabled={saving || forceDefaultPop}
                                value={effectivePop}
                                onChange={(e) => handleRowPopChange(idx, e.target.value)}
                                aria-label="POP"
                                className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded-md bg-white disabled:bg-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-600"
                              >
                                <option value="">{defaultPop.trim() || 'POP নেই'}</option>
                                {combinedPopNames.map((name) => (
                                  <option key={name} value={name}>
                                    {name}
                                  </option>
                                ))}
                                {effectivePop && !combinedPopNames.includes(effectivePop) && (
                                  <option value={effectivePop}>{effectivePop}</option>
                                )}
                              </select>
                            </td>
                            <td className="py-2 px-3 text-slate-600 max-w-[160px] truncate" title={c.address || ''}>
                              {c.address || '—'}
                            </td>
                            <td className="py-2 px-3 min-w-[140px] space-y-1">
                              <select
                                disabled={saving || forceDefaultPackage}
                                value={
                                  forceDefaultPackage && defaultPackageName.trim()
                                    ? defaultPackageName.trim()
                                    : (c.package_name || '').trim()
                                }
                                onChange={(e) => handleRowPackageChange(idx, e.target.value)}
                                aria-label="প্যাকেজ"
                                className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded-md bg-white disabled:bg-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-600"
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
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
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

          {/* DONE SCREEN (with post-import scientific notation report) */}
          {step === 3 && saveDone && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3 text-sm font-semibold text-emerald-950">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
                <div>
                  <div>{resultMsg}</div>
                  <p className="text-xs font-normal text-emerald-800 mt-1">
                    গ্রাহক তালিকায় গিয়ে সব তথ্য দেখতে ও প্রয়োজনে এডিট করতে পারবেন।
                  </p>
                </div>
              </div>

              {scientificWarnings.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      বৈজ্ঞানিক ফরম্যাটে (E+) থাকা সারিগুলোর তালিকা ({toBengaliDigits(scientificWarnings.length)} টি)
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    নিচের গ্রাহকদের আসল মোবাইল বা NID নম্বর এক্সেল থেকে হারিয়ে গিয়ে থাকতে পারে — গ্রাহক তালিকায় গিয়ে এগুলো সংশোধন করে নিন।
                  </p>
                  <div className="border border-amber-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-amber-50 border-b border-amber-200 text-amber-900">
                          <th className="py-2 px-3 font-semibold">ফাইলের সারি</th>
                          <th className="py-2 px-3 font-semibold">আইডি / নাম</th>
                          <th className="py-2 px-3 font-semibold">কলাম</th>
                          <th className="py-2 px-3 font-semibold">পাওয়া মান</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {scientificWarnings.map((w, i) => (
                          <tr key={`${w.sheetRowNumber}_${w.columnLabel}_${i}`}>
                            <td className="py-2 px-3 font-mono text-slate-600">{w.sheetRowNumber}</td>
                            <td className="py-2 px-3">
                              <span className="font-mono font-semibold text-slate-900">{w.customerCode}</span>
                              <span className="text-slate-400 mx-1">·</span>
                              <span className="text-slate-800">{w.fullName}</span>
                            </td>
                            <td className="py-2 px-3 text-slate-700">{w.columnLabel}</td>
                            <td className="py-2 px-3 font-mono font-semibold text-amber-800">{w.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleResetForAnotherImport}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer"
                >
                  আরেকটি ফাইল ইমপোর্ট করুন
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  <span>গ্রাহক তালিকায় ফিরে যান</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Footer (only shown in Step 3 before completion) */}
        {step === 3 && !saveDone && (
          <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setErrorMsg('');
                setStep(2);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-xl cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>কলাম মেলানোতে ফিরুন</span>
            </button>

            <button
              type="button"
              disabled={saving || parsedCustomers.length === 0}
              onClick={() => void handleSaveToFirebase()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl cursor-pointer"
            >
              <Database className="w-4 h-4" />
              <span>
                {saving
                  ? 'Firebase-এ সেভ হচ্ছে...'
                  : `সব গ্রাহক (${parsedCustomers.length} জন) Firebase-এ সেভ করুন`}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
