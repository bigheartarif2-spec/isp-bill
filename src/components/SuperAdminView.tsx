import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRightLeft,
  Ban,
  Building2,
  CheckCircle2,
  FileText,
  MapPin,
  Package,
  Plus,
  RadioTower,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { formatTaka } from '../lib/api';
import { SpreadsheetImportModal } from './SpreadsheetImportModal';
import {
  addDefaultAreaBySuperAdmin,
  addDefaultPackageBySuperAdmin,
  addDefaultPopBySuperAdmin,
  createWorkspaceBySuperAdmin,
  deleteDefaultAreaBySuperAdmin,
  deleteDefaultPackageBySuperAdmin,
  deleteDefaultPopBySuperAdmin,
  deleteWorkspaceBySuperAdmin,
  fetchDefaultAreas,
  fetchDefaultPackages,
  fetchDefaultPops,
  fetchSuperAdminWorkspaces,
  HOME_WORKSPACE_ID,
  setAutoApproveWorkspacesConfig,
  switchSuperAdminActiveWorkspace,
  updateWorkspaceApprovalStatus,
} from '../lib/firestoreService';
import type { AreaItem, PackageItem, PopItem, UserInfo, WorkspaceSummary } from '../types/isp';

interface SuperAdminViewProps {
  currentUser: UserInfo;
  today: string;
  onUserUpdated: (user: UserInfo) => void;
  onDataChanged: () => Promise<void> | void;
  onPendingCountChange: (count: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SuperAdminView({
  currentUser,
  today,
  onUserUpdated,
  onDataChanged,
  onPendingCountChange,
  onNotify,
}: SuperAdminViewProps) {
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyWsId, setBusyWsId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerGoogleEmail, setOwnerGoogleEmail] = useState('');
  const [creating, setCreating] = useState(false);

  const [pendingDeleteWs, setPendingDeleteWs] = useState<WorkspaceSummary | null>(null);
  const [deletingWs, setDeletingWs] = useState(false);

  const [autoApproveWorkspaces, setAutoApproveWorkspaces] = useState(true);
  const [togglingAutoApprove, setTogglingAutoApprove] = useState(false);
  const [switchingWsId, setSwitchingWsId] = useState<string | null>(null);
  const [pdfTargetWs, setPdfTargetWs] = useState<WorkspaceSummary | null>(null);

  const [defaultAreas, setDefaultAreas] = useState<AreaItem[]>([]);
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [newDefaultAreaName, setNewDefaultAreaName] = useState('');
  const [savingDefaultArea, setSavingDefaultArea] = useState(false);

  const [defaultPackages, setDefaultPackages] = useState<PackageItem[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(true);
  const [newPkgName, setNewPkgName] = useState('');
  const [newPkgSpeed, setNewPkgSpeed] = useState('');
  const [newPkgPrice, setNewPkgPrice] = useState<number>(500);
  const [savingDefaultPkg, setSavingDefaultPkg] = useState(false);

  const [defaultPops, setDefaultPops] = useState<PopItem[]>([]);
  const [loadingPops, setLoadingPops] = useState(true);
  const [newDefaultPopName, setNewDefaultPopName] = useState('');
  const [savingDefaultPop, setSavingDefaultPop] = useState(false);

  const loadDefaultAreas = useCallback(async () => {
    setLoadingAreas(true);
    try {
      const list = await fetchDefaultAreas();
      setDefaultAreas(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট এলাকা তালিকা লোড করা যায়নি।', true);
    } finally {
      setLoadingAreas(false);
    }
  }, [onNotify]);

  const loadDefaultPops = useCallback(async () => {
    setLoadingPops(true);
    try {
      const list = await fetchDefaultPops();
      setDefaultPops(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট POP তালিকা লোড করা যায়নি।', true);
    } finally {
      setLoadingPops(false);
    }
  }, [onNotify]);

  const loadDefaultPackages = useCallback(async () => {
    setLoadingPackages(true);
    try {
      const list = await fetchDefaultPackages();
      setDefaultPackages(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট প্যাকেজ তালিকা লোড করা যায়নি।', true);
    } finally {
      setLoadingPackages(false);
    }
  }, [onNotify]);

  const loadWorkspaces = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSuperAdminWorkspaces();
      setWorkspaces(res.workspaces);
      setAutoApproveWorkspaces(res.autoApproveWorkspaces);
      onPendingCountChange(res.pendingCount);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ওয়ার্কস্পেস তালিকা লোড করা যায়নি।', true);
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange, onNotify]);

  useEffect(() => {
    void loadWorkspaces();
    void loadDefaultAreas();
    void loadDefaultPops();
    void loadDefaultPackages();
  }, [loadWorkspaces, loadDefaultAreas, loadDefaultPops, loadDefaultPackages]);

  async function handleAddDefaultArea(e: FormEvent) {
    e.preventDefault();
    const trimmed = newDefaultAreaName.trim();
    if (!trimmed) return;
    setSavingDefaultArea(true);
    try {
      await addDefaultAreaBySuperAdmin(trimmed);
      setNewDefaultAreaName('');
      onNotify(`ডিফল্ট এলাকা "${trimmed}" যুক্ত হয়েছে।`);
      await loadDefaultAreas();
      await onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট এলাকা যোগ করা যায়নি।', true);
    } finally {
      setSavingDefaultArea(false);
    }
  }

  async function handleDeleteDefaultArea(areaId: string) {
    try {
      await deleteDefaultAreaBySuperAdmin(areaId);
      onNotify('ডিফল্ট এলাকা মুছে ফেলা হয়েছে।');
      await loadDefaultAreas();
      await onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট এলাকা মুছে ফেলা যায়নি।', true);
    }
  }

  async function handleAddDefaultPop(e: FormEvent) {
    e.preventDefault();
    const trimmed = newDefaultPopName.trim();
    if (!trimmed) return;
    setSavingDefaultPop(true);
    try {
      await addDefaultPopBySuperAdmin(trimmed);
      setNewDefaultPopName('');
      onNotify(`ডিফল্ট POP "${trimmed}" যুক্ত হয়েছে।`);
      await loadDefaultPops();
      await onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট POP যোগ করা যায়নি।', true);
    } finally {
      setSavingDefaultPop(false);
    }
  }

  async function handleDeleteDefaultPop(popId: string) {
    try {
      await deleteDefaultPopBySuperAdmin(popId);
      onNotify('ডিফল্ট POP মুছে ফেলা হয়েছে।');
      await loadDefaultPops();
      await onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট POP মুছে ফেলা যায়নি।', true);
    }
  }

  async function handleAddDefaultPackage(e: FormEvent) {
    e.preventDefault();
    const trimmed = newPkgName.trim();
    if (!trimmed) return;
    setSavingDefaultPkg(true);
    try {
      await addDefaultPackageBySuperAdmin({
        name: trimmed,
        speed_label: newPkgSpeed.trim() || trimmed,
        monthly_price: Math.max(1, Number(newPkgPrice) || 1),
      });
      setNewPkgName('');
      setNewPkgSpeed('');
      setNewPkgPrice(500);
      onNotify(`ডিফল্ট প্যাকেজ "${trimmed}" যুক্ত হয়েছে।`);
      await loadDefaultPackages();
      await onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট প্যাকেজ যোগ করা যায়নি।', true);
    } finally {
      setSavingDefaultPkg(false);
    }
  }

  async function handleDeleteDefaultPackage(pkgId: string) {
    try {
      await deleteDefaultPackageBySuperAdmin(pkgId);
      onNotify('ডিফল্ট প্যাকেজ মুছে ফেলা হয়েছে।');
      await loadDefaultPackages();
      await onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ডিফল্ট প্যাকেজ মুছে ফেলা যায়নি।', true);
    }
  }

  async function handleStatusChange(workspaceId: string, status: 'approved' | 'rejected' | 'suspended') {
    setBusyWsId(workspaceId);
    try {
      const message = await updateWorkspaceApprovalStatus(workspaceId, status);
      onNotify(message);
      await loadWorkspaces();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।', true);
    } finally {
      setBusyWsId(null);
    }
  }

  async function handleCreateWorkspace(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const message = await createWorkspaceBySuperAdmin({
        companyName: companyName.trim(),
        ownerName: ownerName.trim(),
        ownerGoogleEmail: ownerGoogleEmail.trim(),
      });
      onNotify(message);
      setCreateOpen(false);
      setCompanyName('');
      setOwnerName('');
      setOwnerGoogleEmail('');
      await loadWorkspaces();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ওয়ার্কস্পেস তৈরি করা যায়নি।', true);
    } finally {
      setCreating(false);
    }
  }

  async function handleConfirmDeleteWorkspace() {
    if (!pendingDeleteWs) return;
    setDeletingWs(true);
    try {
      const message = await deleteWorkspaceBySuperAdmin(pendingDeleteWs.workspace_id);
      onNotify(message);
      setPendingDeleteWs(null);
      await loadWorkspaces();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ওয়ার্কস্পেস মুছে ফেলা যায়নি।', true);
    } finally {
      setDeletingWs(false);
    }
  }

  async function handleToggleAutoApprove() {
    setTogglingAutoApprove(true);
    const nextValue = !autoApproveWorkspaces;
    try {
      const res = await setAutoApproveWorkspacesConfig(nextValue);
      setAutoApproveWorkspaces(res.autoApproveWorkspaces);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'সেটিংস পরিবর্তন করা যায়নি।', true);
    } finally {
      setTogglingAutoApprove(false);
    }
  }

  async function handleSwitchWorkspace(workspaceId: string) {
    setSwitchingWsId(workspaceId);
    try {
      const res = await switchSuperAdminActiveWorkspace(currentUser, workspaceId);
      onUserUpdated(res.user);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ওয়ার্কস্পেসে প্রবেশ করা যায়নি।', true);
    } finally {
      setSwitchingWsId(null);
    }
  }

  const totalWorkspaces = workspaces.length;
  const pendingCount = workspaces.filter((w) => w.approval_status === 'pending').length;
  const approvedCount = workspaces.filter((w) => w.approval_status === 'approved').length;
  const blockedCount = workspaces.filter(
    (w) => w.approval_status === 'suspended' || w.approval_status === 'rejected'
  ).length;

  function renderStatusLabel(status: WorkspaceSummary['approval_status']) {
    if (status === 'approved') {
      return <span className="font-semibold text-emerald-700">অনুমোদিত (Active)</span>;
    }
    if (status === 'pending') {
      return <span className="font-semibold text-amber-700">অপেক্ষমাণ (Pending)</span>;
    }
    if (status === 'suspended') {
      return <span className="font-semibold text-red-700">স্থগিত (Suspended)</span>;
    }
    return <span className="font-semibold text-slate-500">বাতিল (Rejected)</span>;
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">মোট ISP ওয়ার্কস্পেস</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">{totalWorkspaces}</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">অনুমোদনের অপেক্ষায়</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700">{pendingCount}</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">অনুমোদিত সচল ISP</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">{approvedCount}</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">স্থগিত / বাতিল</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-red-600">{blockedCount}</div>
        </div>
      </section>

      {/* Auto-Approve Toggle + Create Pre-Approved Workspace */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-700" />
              <h3 className="text-base font-bold text-slate-900">মাল্টি-ISP ওয়ার্কস্পেস নিয়ন্ত্রণ</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              প্রতিটি ISP মালিক Google দিয়ে লগইন করলে সম্পূর্ণ আলাদা ক্লাউড ওয়ার্কস্পেস পায়। আপনি যেকোনো ISP ওয়ার্কস্পেসে প্রবেশ করতে, অনুমোদন দিতে বা স্থগিত করতে পারবেন।
            </p>
            {currentUser.email && (
              <div className="text-xs font-mono text-emerald-700 pt-1">
                সুপার অ্যাডমিন Google অ্যাকাউন্ট: {currentUser.email}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>নতুন ISP ওয়ার্কস্পেস খুলুন</span>
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-slate-900">
              নতুন ISP স্বয়ংক্রিয় অনুমোদন (Auto-Approve)
            </div>
            <div className="text-xs text-slate-500">
              {autoApproveWorkspaces
                ? 'চালু আছে — নতুন যেকোনো ISP মালিক Google লগইন করে সাথে সাথে নিজের ওয়ার্কস্পেস খুলে ঢুকতে পারবে।'
                : 'বন্ধ আছে — নতুন ISP ওয়ার্কস্পেস আবেদন করলে আগে আপনার অনুমোদন লাগবে।'}
            </div>
          </div>
          <button
            type="button"
            disabled={togglingAutoApprove}
            onClick={() => void handleToggleAutoApprove()}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap shrink-0 ${
              autoApproveWorkspaces
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
            }`}
          >
            {togglingAutoApprove
              ? 'পরিবর্তন হচ্ছে...'
              : autoApproveWorkspaces
              ? 'অটো-অনুমোদন: চালু (বন্ধ করতে ক্লিক)'
              : 'অটো-অনুমোদন: বন্ধ (চালু করতে ক্লিক)'}
          </button>
        </div>
      </section>

      {/* Global Default Areas (visible to all ISP workspaces) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MapPin className="w-5 h-5 text-blue-700 shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                ডিফল্ট এলাকা তালিকা (সকল ISP-এর জন্য)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                এখানে যোগ করা এলাকাগুলো সব ISP-এর নতুন গ্রাহক তৈরি, এডিট এবং এক্সেল/CSV ফাইল ইমপোর্টের ড্রপডাউনে দেখা যাবে।
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-600">
            মোট: {defaultAreas.length} টি
          </span>
        </div>

        <form onSubmit={handleAddDefaultArea} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            maxLength={80}
            value={newDefaultAreaName}
            onChange={(e) => setNewDefaultAreaName(e.target.value)}
            placeholder="নতুন ডিফল্ট এলাকার নাম লিখুন (যেমন: সেনবাগ, ছাতারপাইয়া, কাবিলপুর)"
            className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={savingDefaultArea}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{savingDefaultArea ? 'যোগ হচ্ছে...' : 'ডিফল্ট এলাকা যোগ করুন'}</span>
          </button>
        </form>

        {loadingAreas && defaultAreas.length === 0 ? (
          <p className="text-xs text-slate-500">ডিফল্ট এলাকা তালিকা লোড হচ্ছে...</p>
        ) : defaultAreas.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
            এখনো কোনো ডিফল্ট এলাকা যোগ করা হয়নি।
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {defaultAreas.map((area) => (
              <div
                key={area.id}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2"
              >
                <span className="text-sm font-medium text-slate-800 truncate">{area.name}</span>
                <button
                  type="button"
                  onClick={() => void handleDeleteDefaultArea(area.id)}
                  aria-label={`${area.name} মুছুন`}
                  className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Global Default Packages (visible to all ISP workspaces) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Package className="w-5 h-5 text-blue-700 shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                ডিফল্ট ইন্টারনেট প্যাকেজ তালিকা (সকল ISP-এর জন্য)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                এখানে যোগ করা প্যাকেজগুলো সব ISP-এর নতুন গ্রাহক তৈরি, এডিট এবং এক্সেল/CSV ফাইল ইমপোর্টের ড্রপডাউনে দেখা যাবে।
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-600">
            মোট: {defaultPackages.length} টি
          </span>
        </div>

        <form onSubmit={handleAddDefaultPackage} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            required
            maxLength={80}
            value={newPkgName}
            onChange={(e) => setNewPkgName(e.target.value)}
            placeholder="প্যাকেজের নাম (যেমন: 30Mbps-Mac)"
            className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <input
            type="text"
            maxLength={80}
            value={newPkgSpeed}
            onChange={(e) => setNewPkgSpeed(e.target.value)}
            placeholder="স্পিড (যেমন: 30 Mbps)"
            className="px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <input
            type="number"
            required
            min={1}
            value={newPkgPrice}
            onChange={(e) => setNewPkgPrice(Number(e.target.value))}
            placeholder="মাসিক বিল (৳)"
            className="px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={savingDefaultPkg}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{savingDefaultPkg ? 'যোগ হচ্ছে...' : 'ডিফল্ট প্যাকেজ যোগ'}</span>
          </button>
        </form>

        {loadingPackages && defaultPackages.length === 0 ? (
          <p className="text-xs text-slate-500">ডিফল্ট প্যাকেজ তালিকা লোড হচ্ছে...</p>
        ) : defaultPackages.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
            এখনো কোনো ডিফল্ট প্যাকেজ যোগ করা হয়নি।
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {defaultPackages.map((pkg) => (
              <div
                key={pkg.id}
                className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800 truncate">{pkg.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {pkg.speed_label || pkg.mikrotik_profile} · {formatTaka(pkg.monthly_price)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteDefaultPackage(pkg.id)}
                  aria-label={`${pkg.name} মুছুন`}
                  className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Global Default POPs (visible to all ISP workspaces) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <RadioTower className="w-5 h-5 text-blue-700 shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                ডিফল্ট POP তালিকা (সকল ISP-এর জন্য)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                এখানে যোগ করা POP গুলো সব ISP-এর নতুন গ্রাহক তৈরি, এডিট এবং এক্সেল/CSV ফাইল ইমপোর্টের ড্রপডাউনে দেখা যাবে।
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-600">
            মোট: {defaultPops.length} টি
          </span>
        </div>

        <form onSubmit={handleAddDefaultPop} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            maxLength={80}
            value={newDefaultPopName}
            onChange={(e) => setNewDefaultPopName(e.target.value)}
            placeholder="নতুন ডিফল্ট POP-এর নাম লিখুন (যেমন: মেইন POP, বাজার OLT)"
            className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={savingDefaultPop}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{savingDefaultPop ? 'যোগ হচ্ছে...' : 'ডিফল্ট POP যোগ করুন'}</span>
          </button>
        </form>

        {loadingPops && defaultPops.length === 0 ? (
          <p className="text-xs text-slate-500">ডিফল্ট POP তালিকা লোড হচ্ছে...</p>
        ) : defaultPops.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
            এখনো কোনো ডিফল্ট POP যোগ করা হয়নি।
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {defaultPops.map((pop) => (
              <div
                key={pop.id}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2"
              >
                <span className="text-sm font-medium text-slate-800 truncate">{pop.name}</span>
                <button
                  type="button"
                  onClick={() => void handleDeleteDefaultPop(pop.id)}
                  aria-label={`${pop.name} মুছুন`}
                  className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Workspaces Approval Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">সকল ISP ওয়ার্কস্পেস ও ইউজার অনুমোদন তালিকা</h4>
            <p className="text-xs text-slate-500 mt-0.5">
              অপেক্ষমাণ আবেদনগুলো যাচাই করে অনুমোদন, বাতিল বা স্থগিত করুন।
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadWorkspaces()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>রিফ্রেশ</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-3 px-4 font-semibold">WS আইডি / ISP প্রতিষ্ঠান</th>
                <th className="py-3 px-4 font-semibold">মালিক / অ্যাকাউন্ট</th>
                <th className="py-3 px-4 font-semibold text-right">গ্রাহক / পেমেন্ট</th>
                <th className="py-3 px-4 font-semibold">স্ট্যাটাস</th>
                <th className="py-3 px-4 font-semibold">আবেদনের তারিখ</th>
                <th className="py-3 px-4 font-semibold text-right">অনুমোদন / অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading && workspaces.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    তালিকা লোড হচ্ছে...
                  </td>
                </tr>
              ) : workspaces.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    কোনো ওয়ার্কস্পেস পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                workspaces.map((ws) => {
                  const isSuperAdminRow = ws.role === 'super_admin' || ws.workspace_id === HOME_WORKSPACE_ID;
                  const isBusy = busyWsId === ws.workspace_id;
                  return (
                    <tr key={ws.workspace_id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{ws.workspace_name}</div>
                        <div className="text-xs font-mono text-slate-500">
                          WS #{ws.workspace_id} · {isSuperAdminRow ? 'Super Admin' : 'ISP Owner'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{ws.full_name}</div>
                        <div className="text-xs font-mono text-slate-500">
                          {ws.email || `@${ws.username}`}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                        {ws.customer_count} জন · {ws.payment_count} টি
                      </td>
                      <td className="py-3 px-4 text-xs">{renderStatusLabel(ws.approval_status)}</td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500">
                        {ws.created_at.slice(0, 10)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {ws.approval_status === 'approved' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setPdfTargetWs(ws)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-300 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>এক্সেল / CSV ইমপোর্ট</span>
                              </button>
                              <button
                                type="button"
                                disabled={switchingWsId === ws.workspace_id || currentUser.workspaceId === ws.workspace_id}
                                onClick={() => void handleSwitchWorkspace(ws.workspace_id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>
                                  {currentUser.workspaceId === ws.workspace_id
                                    ? 'বর্তমান'
                                    : switchingWsId === ws.workspace_id
                                    ? '...'
                                    : 'প্রবেশ করুন'}
                                </span>
                              </button>
                            </>
                          )}

                          {!isSuperAdminRow && (
                            <>
                              {ws.approval_status !== 'approved' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleStatusChange(ws.workspace_id, 'approved')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{ws.approval_status === 'pending' ? 'অনুমোদন দিন' : 'পুনরায় চালু'}</span>
                                </button>
                              )}

                              {ws.approval_status === 'pending' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleStatusChange(ws.workspace_id, 'rejected')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>বাতিল</span>
                                </button>
                              )}

                              {ws.approval_status === 'approved' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleStatusChange(ws.workspace_id, 'suspended')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>স্থগিত</span>
                                </button>
                              )}

                              {ws.workspace_id !== HOME_WORKSPACE_ID && (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteWs(ws)}
                                  aria-label="মুছুন"
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create Pre-Approved ISP Workspace Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-700" />
                <h3 className="text-base font-bold text-slate-900">নতুন অনুমোদিত ISP তৈরি করুন</h3>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateWorkspace} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ISP প্রতিষ্ঠানের নাম *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="যেমন: মেঘনা ফাইবার নেটওয়ার্ক"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">মালিকের পূর্ণ নাম *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="যেমন: মোঃ কামরুল ইসলাম"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  মালিকের Google ইমেইল (ঐচ্ছিক)
                </label>
                <input
                  type="email"
                  maxLength={160}
                  value={ownerGoogleEmail}
                  onChange={(e) => setOwnerGoogleEmail(e.target.value)}
                  placeholder="owner@gmail.com (লগইন করলেই সরাসরি ওয়ার্কস্পেস পাবে)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {creating ? 'তৈরি হচ্ছে...' : 'ওয়ার্কস্পেস তৈরি করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Workspace Confirmation Dialog */}
      {pendingDeleteWs && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">ISP ওয়ার্কস্পেস মুছে ফেলুন</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  আপনি কি নিশ্চিত যে <span className="font-semibold text-slate-900">"{pendingDeleteWs.workspace_name}"</span> (WS #{pendingDeleteWs.workspace_id}) ওয়ার্কস্পেস এবং এর সকল গ্রাহক/পেমেন্ট ডেটা স্থায়ীভাবে মুছে ফেলতে চান?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingWs}
                onClick={() => setPendingDeleteWs(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={deletingWs}
                onClick={() => void handleConfirmDeleteWorkspace()}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {deletingWs ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, স্থায়ীভাবে মুছুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pdfTargetWs && (
        <SpreadsheetImportModal
          workspaceId={pdfTargetWs.workspace_id}
          workspaceName={pdfTargetWs.workspace_name}
          existingCustomerCount={pdfTargetWs.customer_count}
          today={today}
          onClose={() => setPdfTargetWs(null)}
          onImported={async () => {
            await loadWorkspaces();
            if (pdfTargetWs.workspace_id === currentUser.workspaceId) {
              await onDataChanged();
            }
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
