import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Banknote,
  BarChart3,
  Boxes,
  CalendarPlus,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Cloud,
  Database,
  Download,
  Edit3,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ActivityLogView } from './components/ActivityLogView';
import { AuthScreen } from './components/AuthScreen';
import { BackupView } from './components/BackupView';
import {
  BulkCustomerMemoModal,
  type BulkMemoLayout,
  type BulkMemoScope,
} from './components/BulkCustomerMemoModal';
import { CollectBillModal } from './components/CollectBillModal';
import { CollectionReportView } from './components/CollectionReportView';
import { CustomerAvatar } from './components/CustomerAvatar';
import { CustomerMemoModal } from './components/CustomerMemoModal';
import { CustomerModal } from './components/CustomerModal';
import { CustomerProfileDrawer } from './components/CustomerProfileDrawer';
import { DashboardCharts } from './components/DashboardCharts';
import { DashboardInsightsRow } from './components/DashboardInsightsRow';
import { DashboardKpiGrid } from './components/DashboardKpiGrid';
import { CustomerTableSkeletonRows, DashboardSkeleton } from './components/DashboardSkeleton';
import { DeletePaymentModal } from './components/DeletePaymentModal';
import { DueRechargeModal } from './components/DueRechargeModal';
import { EditPaymentModal } from './components/EditPaymentModal';
import { ExpensesView } from './components/ExpensesView';
import { InventoryView } from './components/InventoryView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MonthlyBillGeneratorModal } from './components/MonthlyBillGeneratorModal';
import { SpreadsheetImportModal } from './components/SpreadsheetImportModal';
import { PrintReportView } from './components/PrintReportView';
import { SidebarCustomerSearch } from './components/SidebarCustomerSearch';
import { ReminderModal } from './components/ReminderModal';
import { SettingsView } from './components/SettingsView';
import { SuperAdminView } from './components/SuperAdminView';
import { formatBalanceLabel, formatMethodBn, formatTaka } from './lib/api';
import { exportCustomersToSpreadsheet } from './lib/customerExport';
import { auth } from './lib/firebase';
import {
  addDaysToYmd,
  bootstrapSignedInUser,
  computeCustomerCounts,
  deleteCustomerRecord,
  deleteCustomersBulkBySuperAdmin,
  exportWorkspaceBackup,
  fetchSuperAdminWorkspaces,
  fetchWorkspaceExpenses,
  fetchWorkspaceSnapshot,
  filterCustomerList,
  getTodayDhakaYmd,
  HOME_WORKSPACE_ID,
  saveCustomerRecord,
  switchSuperAdminActiveWorkspace,
  type CustomerSortOption,
} from './lib/firestoreService';
import { autoSyncDailyBackupToDriveIfNeeded, getCachedGoogleToken, googleDriveSignOut } from './lib/googleDrive';
import type {
  AreaItem,
  Customer,
  DashboardData,
  ExpenseItem,
  PackageItem,
  Payment,
  PopItem,
  StaffPermissions,
  UserInfo,
} from './types/isp';

type ActiveTab =
  | 'dashboard'
  | 'customers'
  | 'payments'
  | 'collection_report'
  | 'expenses'
  | 'inventory'
  | 'reports'
  | 'activity_log'
  | 'backup'
  | 'settings'
  | 'superadmin';

const TAB_LABELS: Record<ActiveTab, string> = {
  dashboard: 'ড্যাশবোর্ড',
  customers: 'গ্রাহক তালিকা',
  payments: 'বিল ও আদায়',
  collection_report: 'কালেকশন রিপোর্ট',
  expenses: 'খরচ ও লাভ-ক্ষতি',
  inventory: 'স্টক / ইনভেন্টরি',
  reports: 'প্রিন্ট / PDF রিপোর্ট',
  activity_log: 'অ্যাক্টিভিটি লগ',
  backup: 'গুগল ব্যাকআপ ও রিস্টোর',
  settings: 'সেটিংস, প্যাকেজ ও POP',
  superadmin: 'সুপার অ্যাডমিন অনুমোদন',
};

const BN_MONTH_NAMES = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

function getBengaliGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'শুভ সকাল';
  if (hour >= 12 && hour < 15) return 'শুভ দুপুর';
  if (hour >= 15 && hour < 18) return 'শুভ বিকাল';
  if (hour >= 18 && hour < 21) return 'শুভ সন্ধ্যা';
  return 'শুভ রাত্রি';
}

function formatBengaliDate(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  const year = parts[0];
  const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  const day = Number(parts[2]);
  return `${day} ${BN_MONTH_NAMES[monthIdx]}, ${year}`;
}

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [pendingFirebaseUser, setPendingFirebaseUser] = useState<User | null>(null);
  const [needsWorkspaceInfo, setNeedsWorkspaceInfo] = useState<{
    autoApproveWorkspaces: boolean;
    email: string;
    suggestedName: string;
  } | null>(null);
  const [blockedNotice, setBlockedNotice] = useState<{
    status: 'pending' | 'rejected' | 'suspended';
    message: string;
    workspaceName?: string;
    identity?: string;
  } | null>(null);
  const [user, setUser] = useState<UserInfo | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [allPayments, setAllPayments] = useState<Payment[]>([]);
  const [allExpenses, setAllExpenses] = useState<ExpenseItem[]>([]);
  const [defaultPackages, setDefaultPackages] = useState<PackageItem[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [defaultAreas, setDefaultAreas] = useState<AreaItem[]>([]);
  const [workspaceAreas, setWorkspaceAreas] = useState<AreaItem[]>([]);
  const [defaultPops, setDefaultPops] = useState<PopItem[]>([]);
  const [workspacePops, setWorkspacePops] = useState<PopItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [pdfImportOpen, setPdfImportOpen] = useState(false);
  const [billGenOpen, setBillGenOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [packageFilter, setPackageFilter] = useState('all');
  const [areaFilter, setAreaFilter] = useState('all');
  const [popFilter, setPopFilter] = useState('all');
  const [balanceFilter, setBalanceFilter] = useState('all');
  const [expiryFilter, setExpiryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<CustomerSortOption>('newest');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');

  // Modals & action feedback
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [collectTarget, setCollectTarget] = useState<Customer | null>(null);
  const [profileTarget, setProfileTarget] = useState<Customer | null>(null);
  const [dueRechargeTarget, setDueRechargeTarget] = useState<Customer | null>(null);
  const [editPaymentTarget, setEditPaymentTarget] = useState<Payment | null>(null);
  const [deletePaymentTarget, setDeletePaymentTarget] = useState<Payment | null>(null);
  const [reminderTarget, setReminderTarget] = useState<Customer | null>(null);
  const [memoTarget, setMemoTarget] = useState<{ customer: Customer; initialPaymentId?: string } | null>(
    null
  );
  const [bulkMemoConfig, setBulkMemoConfig] = useState<{
    layout: BulkMemoLayout;
    scope?: BulkMemoScope;
    autoPrint?: boolean;
  } | null>(null);
  const [quickEditMode, setQuickEditMode] = useState(false);
  const [quickDrafts, setQuickDrafts] = useState<
    Record<
      string,
      {
        full_name: string;
        mobile: string;
        area: string;
        pop: string;
        address: string;
        package_name: string;
        monthly_bill: number;
        expiry_date: string;
        balance: number;
        status: 'active' | 'disabled';
      }
    >
  >({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [savingAllEdits, setSavingAllEdits] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleteModalOpen, setBulkDeleteModalOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteProgress, setBulkDeleteProgress] = useState<{ done: number; total: number } | null>(null);
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);
  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null);

  const notify = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    let mounted = true;
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!firebaseUser) {
        if (!mounted) return;
        setUser(null);
        setPendingFirebaseUser(null);
        setNeedsWorkspaceInfo(null);
        setBlockedNotice(null);
        setDashboard(null);
        setAllCustomers([]);
        setAllPayments([]);
        setPackages([]);
        setAuthChecking(false);
        return;
      }

      void (async () => {
        setAuthChecking(true);
        try {
          const result = await bootstrapSignedInUser(firebaseUser);
          if (!mounted) return;
          if (result.status === 'authenticated') {
            setUser(result.user);
            setPendingFirebaseUser(null);
            setNeedsWorkspaceInfo(null);
            setBlockedNotice(null);
          } else if (result.status === 'needs_workspace') {
            setUser(null);
            setPendingFirebaseUser(firebaseUser);
            setNeedsWorkspaceInfo({
              autoApproveWorkspaces: result.autoApproveWorkspaces,
              email: result.email,
              suggestedName: result.suggestedName,
            });
            setBlockedNotice(null);
          } else {
            setUser(null);
            setPendingFirebaseUser(firebaseUser);
            setNeedsWorkspaceInfo(null);
            setBlockedNotice({
              status: result.approvalStatus,
              message: result.message,
              workspaceName: result.workspaceName,
              identity: result.email,
            });
          }
        } catch (err) {
          if (!mounted) return;
          const msg = err instanceof Error ? err.message : 'অ্যাকাউন্ট যাচাই করতে সমস্যা হয়েছে।';
          setUser(null);
          setPendingFirebaseUser(firebaseUser);
          setNeedsWorkspaceInfo(null);
          setBlockedNotice({
            status: 'rejected',
            message: msg,
            identity: firebaseUser.email || undefined,
          });
        } finally {
          if (mounted) setAuthChecking(false);
        }
      })();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const canManageWorkspace = user?.role === 'super_admin' || user?.role === 'owner';

  const hasPerm = useCallback(
    (perm: keyof StaffPermissions): boolean => {
      if (!user) return false;
      if (user.role === 'super_admin' || user.role === 'owner') return true;
      return Boolean(user.permissions?.[perm]);
    },
    [user]
  );

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    setLoadingData(true);
    try {
      const canFetchExpenses = user.role === 'super_admin' || user.role === 'owner';
      const [snapshot, expenseList] = await Promise.all([
        fetchWorkspaceSnapshot(user.workspaceId, user),
        canFetchExpenses
          ? fetchWorkspaceExpenses(user.workspaceId).catch(() => [] as ExpenseItem[])
          : Promise.resolve([] as ExpenseItem[]),
      ]);
      setDashboard(snapshot.dashboard);
      setAllCustomers(snapshot.allCustomers);
      setDefaultPackages(snapshot.defaultPackages);
      setPackages(snapshot.packages);
      setDefaultAreas(snapshot.defaultAreas);
      setWorkspaceAreas(snapshot.workspaceAreas);
      setDefaultPops(snapshot.defaultPops);
      setWorkspacePops(snapshot.workspacePops);
      setAllPayments(snapshot.allPayments);
      setAllExpenses(expenseList);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'তথ্য লোড করা যায়নি।';
      notify(msg, true);
    } finally {
      setLoadingData(false);
    }
  }, [user, notify]);

  const handlePackageAdded = useCallback((pkg: PackageItem) => {
    if (pkg.source === 'default') {
      setDefaultPackages((prev) =>
        prev.some((p) => p.id === pkg.id || p.name.toLowerCase() === pkg.name.toLowerCase())
          ? prev
          : [...prev, pkg].sort((a, b) => a.monthly_price - b.monthly_price || a.name.localeCompare(b.name, 'bn'))
      );
    } else {
      setPackages((prev) =>
        prev.some((p) => p.id === pkg.id || p.name.toLowerCase() === pkg.name.toLowerCase())
          ? prev
          : [...prev, pkg].sort((a, b) => a.monthly_price - b.monthly_price || a.name.localeCompare(b.name, 'bn'))
      );
    }
  }, []);

  const handleAreaAdded = useCallback((area: AreaItem) => {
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
    setDashboard((prev) => {
      if (!prev) return prev;
      if (prev.areas.includes(area.name)) return prev;
      return {
        ...prev,
        areas: [...prev.areas, area.name].sort((a, b) => a.localeCompare(b, 'bn')),
      };
    });
  }, []);

  const handlePopAdded = useCallback((pop: PopItem) => {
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
    setDashboard((prev) => {
      if (!prev) return prev;
      const existingPops = prev.pops || [];
      if (existingPops.includes(pop.name)) return prev;
      return {
        ...prev,
        pops: [...existingPops, pop.name].sort((a, b) => a.localeCompare(b, 'bn')),
      };
    });
  }, []);

  useEffect(() => {
    if (user) {
      void loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  useEffect(() => {
    setSelectedCustomerIds(new Set());
    setBulkDeleteModalOpen(false);
  }, [user?.workspaceId, user?.role]);

  useEffect(() => {
    if (allCustomers.length === 0) {
      setSelectedCustomerIds(new Set());
      return;
    }
    const validIds = new Set(allCustomers.map((c) => c.id));
    setSelectedCustomerIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [allCustomers]);

  useEffect(() => {
    if (!user || user.role !== 'super_admin') {
      setPendingApprovalCount(0);
      return;
    }
    let mounted = true;
    async function loadPendingCount() {
      try {
        const res = await fetchSuperAdminWorkspaces();
        if (mounted) {
          setPendingApprovalCount(res.pendingCount);
        }
      } catch {
        // ignore silent count error
      }
    }
    void loadPendingCount();
    return () => {
      mounted = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user || !dashboard?.today || !canManageWorkspace) return;
    const todayDate = dashboard.today;
    const workspaceId = user.workspaceId;

    async function checkAndAutoSyncDrive() {
      if (!getCachedGoogleToken()) return;
      try {
        const result = await autoSyncDailyBackupToDriveIfNeeded(
          () => exportWorkspaceBackup(workspaceId),
          todayDate,
          workspaceId
        );
        if (result.uploaded) {
          notify(`দৈনিক অটো-ব্যাকআপ Google Drive-এ সংরক্ষিত হয়েছে (${result.filename})।`);
        }
      } catch {
        // silent background check
      }
    }

    void checkAndAutoSyncDrive();
    const timer = window.setInterval(() => {
      void checkAndAutoSyncDrive();
    }, 6 * 60 * 60 * 1000);

    return () => window.clearInterval(timer);
  }, [user, dashboard?.today, canManageWorkspace, notify]);

  const today = dashboard?.today || getTodayDhakaYmd();
  const tomorrow = useMemo(() => addDaysToYmd(today, 1), [today]);

  const customerCounts = useMemo(
    () => computeCustomerCounts(allCustomers, today),
    [allCustomers, today]
  );

  const packageFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of defaultPackages) {
      if (p.name.trim()) set.add(p.name.trim());
    }
    for (const p of packages) {
      if (p.name.trim()) set.add(p.name.trim());
    }
    for (const c of allCustomers) {
      if (c.package_name.trim()) set.add(c.package_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'bn'));
  }, [defaultPackages, packages, allCustomers]);

  const customers = useMemo(
    () =>
      filterCustomerList(allCustomers, today, searchQuery, areaFilter, statusFilter, popFilter, {
        packageFilter,
        balanceFilter,
        expiryFilter,
        sortBy,
      }),
    [
      allCustomers,
      today,
      searchQuery,
      packageFilter,
      areaFilter,
      popFilter,
      balanceFilter,
      expiryFilter,
      sortBy,
      statusFilter,
    ]
  );

  const hasActiveCustomerFilters =
    Boolean(searchQuery.trim()) ||
    packageFilter !== 'all' ||
    areaFilter !== 'all' ||
    popFilter !== 'all' ||
    balanceFilter !== 'all' ||
    expiryFilter !== 'all' ||
    statusFilter !== 'all' ||
    sortBy !== 'newest';

  function resetCustomerFilters() {
    setSearchQuery('');
    setPackageFilter('all');
    setAreaFilter('all');
    setPopFilter('all');
    setBalanceFilter('all');
    setExpiryFilter('all');
    setSortBy('newest');
    setStatusFilter('all');
  }

  const payments = useMemo(() => {
    if (paymentMethodFilter === 'all') return allPayments;
    return allPayments.filter((p) => p.method === paymentMethodFilter);
  }, [allPayments, paymentMethodFilter]);

  const paymentsTotal = useMemo(
    () => payments.reduce((sum, p) => sum + p.amount, 0),
    [payments]
  );

  const isSuperAdmin = user?.role === 'super_admin';
  const canPrintMemos = hasPerm('collect_bill') || hasPerm('view_reports');
  const canSelectCustomers = isSuperAdmin || canPrintMemos;

  const selectedCustomersList = useMemo(
    () => allCustomers.filter((c) => selectedCustomerIds.has(c.id)),
    [allCustomers, selectedCustomerIds]
  );

  const allVisibleSelected =
    canSelectCustomers && customers.length > 0 && customers.every((c) => selectedCustomerIds.has(c.id));

  function toggleSelectAllVisible() {
    if (!canSelectCustomers || customers.length === 0) return;
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const c of customers) {
          next.delete(c.id);
        }
      } else {
        for (const c of customers) {
          next.add(c.id);
        }
      }
      return next;
    });
  }

  function toggleSelectCustomer(id: string) {
    if (!canSelectCustomers) return;
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleSelectAllWorkspaceCustomers() {
    if (!canSelectCustomers || allCustomers.length === 0) return;
    setSelectedCustomerIds(new Set(allCustomers.map((c) => c.id)));
  }

  async function handleConfirmBulkDeleteCustomers() {
    if (!user || user.role !== 'super_admin' || selectedCustomerIds.size === 0) return;
    const targetIds = Array.from(selectedCustomerIds);
    setBulkDeleting(true);
    setBulkDeleteProgress({ done: 0, total: targetIds.length });
    try {
      const message = await deleteCustomersBulkBySuperAdmin({
        workspaceId: user.workspaceId,
        customerIds: targetIds,
        totalWorkspaceCustomers: allCustomers.length,
        onProgress: (done, total) => setBulkDeleteProgress({ done, total }),
      });
      setSelectedCustomerIds(new Set());
      setBulkDeleteModalOpen(false);
      notify(message);
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'গ্রাহকদের মুছে ফেলা যায়নি।', true);
    } finally {
      setBulkDeleting(false);
      setBulkDeleteProgress(null);
    }
  }

  async function handleDeleteCustomer(id: string) {
    if (!user) return;
    const targetName = allCustomers.find((c) => c.id === id)?.full_name;
    try {
      const message = await deleteCustomerRecord(user.workspaceId, id, targetName, user);
      setDeleteConfirmId(null);
      notify(message);
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', true);
    }
  }

  function updateQuickDraft(
    customer: Customer,
    patch: Partial<{
      full_name: string;
      mobile: string;
      area: string;
      pop: string;
      address: string;
      package_name: string;
      monthly_bill: number;
      expiry_date: string;
      balance: number;
      status: 'active' | 'disabled';
    }>
  ) {
    setQuickDrafts((prev) => {
      const current = prev[customer.id] ?? {
        full_name: customer.full_name,
        mobile: customer.mobile,
        area: customer.area,
        pop: customer.pop || '',
        address: customer.address,
        package_name: customer.package_name,
        monthly_bill: customer.monthly_bill,
        expiry_date: customer.expiry_date,
        balance: customer.balance,
        status: customer.status,
      };
      return {
        ...prev,
        [customer.id]: { ...current, ...patch },
      };
    });
  }

  function isRowDirty(c: Customer): boolean {
    const d = quickDrafts[c.id];
    if (!d) return false;
    return (
      d.full_name !== c.full_name ||
      d.mobile !== c.mobile ||
      d.area !== c.area ||
      d.pop !== (c.pop || '') ||
      d.address !== c.address ||
      d.package_name !== c.package_name ||
      d.monthly_bill !== c.monthly_bill ||
      d.expiry_date !== c.expiry_date ||
      d.balance !== c.balance ||
      d.status !== c.status
    );
  }

  async function handleSaveQuickRow(c: Customer) {
    if (!user) return;
    const d = quickDrafts[c.id];
    if (!d || !isRowDirty(c)) return;
    setSavingRowId(c.id);
    try {
      const message = await saveCustomerRecord(
        user.workspaceId,
        {
          customer_code: c.customer_code,
          pppoe_username: c.pppoe_username,
          pppoe_password: c.pppoe_password,
          full_name: d.full_name,
          mobile: d.mobile,
          area: d.area,
          pop: d.pop,
          address: d.address,
          package_name: d.package_name,
          monthly_bill: d.monthly_bill,
          expiry_date: d.expiry_date,
          balance: d.balance,
          status: d.status,
          notes: c.notes,
        },
        c.id,
        user
      );
      setQuickDrafts((prev) => {
        const next = { ...prev };
        delete next[c.id];
        return next;
      });
      notify(message);
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'তথ্য আপডেট করা যায়নি।', true);
    } finally {
      setSavingRowId(null);
    }
  }

  async function handleSaveAllQuickEdits() {
    if (!user) return;
    const dirtyCustomers = customers.filter((c) => isRowDirty(c));
    if (dirtyCustomers.length === 0) {
      setQuickEditMode(false);
      return;
    }
    setSavingAllEdits(true);
    let savedCount = 0;
    try {
      for (const c of dirtyCustomers) {
        const d = quickDrafts[c.id];
        if (!d) continue;
        await saveCustomerRecord(
          user.workspaceId,
          {
            customer_code: c.customer_code,
            pppoe_username: c.pppoe_username,
            pppoe_password: c.pppoe_password,
            full_name: d.full_name,
            mobile: d.mobile,
            area: d.area,
            pop: d.pop,
            address: d.address,
            package_name: d.package_name,
            monthly_bill: d.monthly_bill,
            expiry_date: d.expiry_date,
            balance: d.balance,
            status: d.status,
            notes: c.notes,
          },
          c.id,
          user
        );
        savedCount += 1;
      }
      setQuickDrafts({});
      setQuickEditMode(false);
      notify(`${savedCount} জন গ্রাহকের তথ্য সফলভাবে আপডেট হয়েছে।`);
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সব পরিবর্তন সেভ করতে সমস্যা হয়েছে।', true);
    } finally {
      setSavingAllEdits(false);
    }
  }

  async function handleReturnHomeWorkspace() {
    if (!user) return;
    const homeWsId = user.homeWorkspaceId ?? HOME_WORKSPACE_ID;
    try {
      const res = await switchSuperAdminActiveWorkspace(user, homeWsId);
      setUser(res.user);
      setSearchQuery('');
      setPackageFilter('all');
      setAreaFilter('all');
      setPopFilter('all');
      setBalanceFilter('all');
      setExpiryFilter('all');
      setSortBy('newest');
      setStatusFilter('all');
      setQuickEditMode(false);
      setQuickDrafts({});
      setActiveTab('superadmin');
      notify(res.message);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মূল ওয়ার্কস্পেসে ফেরা যায়নি।', true);
    }
  }

  if (authChecking) {
    return (
      <div className="min-h-screen app-shell flex items-center justify-center text-sm text-slate-600">
        Firebase সেশন যাচাই হচ্ছে...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        pendingFirebaseUser={pendingFirebaseUser}
        needsWorkspaceInfo={needsWorkspaceInfo}
        blockedNotice={blockedNotice}
        onAuthenticated={(loggedUser) => {
          setUser(loggedUser);
          setPendingFirebaseUser(null);
          setNeedsWorkspaceInfo(null);
          setBlockedNotice(null);
        }}
        onWorkspaceSubmittedPending={(notice) => {
          setNeedsWorkspaceInfo(null);
          setBlockedNotice(notice);
        }}
        onSignedOutReset={() => {
          setPendingFirebaseUser(null);
          setNeedsWorkspaceInfo(null);
          setBlockedNotice(null);
        }}
      />
    );
  }

  const areas = dashboard?.areas || [];
  const pops = dashboard?.pops || [];
  const company = dashboard?.company || {
    company_name: user.workspaceName || 'শাহাদাৎ ফাইবার নেটওয়ার্ক',
    company_address: 'সেনবাগ, নোয়াখালী',
    company_phone: '01800-000000',
  };

  const canShowDashboard =
    hasPerm('view_dashboard_summary') || hasPerm('view_customers') || hasPerm('view_payments');

  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof LayoutDashboard }> = [
    ...(canShowDashboard ? [{ id: 'dashboard' as ActiveTab, label: 'ড্যাশবোর্ড', icon: LayoutDashboard }] : []),
    ...(hasPerm('view_customers')
      ? [{ id: 'customers' as ActiveTab, label: 'গ্রাহক তালিকা', icon: Users }]
      : []),
    ...(hasPerm('view_payments')
      ? [{ id: 'payments' as ActiveTab, label: 'বিল ও আদায়', icon: Banknote }]
      : []),
    ...(canManageWorkspace || hasPerm('view_reports') || hasPerm('view_payments')
      ? [{ id: 'collection_report' as ActiveTab, label: 'কালেকশন রিপোর্ট', icon: BarChart3 }]
      : []),
    ...(canManageWorkspace
      ? [{ id: 'expenses' as ActiveTab, label: 'খরচ ও লাভ-ক্ষতি', icon: Wallet }]
      : []),
    ...(canManageWorkspace || hasPerm('view_customers')
      ? [{ id: 'inventory' as ActiveTab, label: 'স্টক / ইনভেন্টরি', icon: Boxes }]
      : []),
    ...(hasPerm('view_reports')
      ? [{ id: 'reports' as ActiveTab, label: 'প্রিন্ট রিপোর্ট', icon: FileText }]
      : []),
    ...(canManageWorkspace
      ? [
          { id: 'activity_log' as ActiveTab, label: 'অ্যাক্টিভিটি লগ', icon: ClipboardList },
          { id: 'backup' as ActiveTab, label: 'গুগল ব্যাকআপ', icon: Cloud },
          { id: 'settings' as ActiveTab, label: 'সেটিংস, প্যাকেজ ও POP', icon: Settings },
        ]
      : []),
    ...(user.role === 'super_admin'
      ? [
          {
            id: 'superadmin' as ActiveTab,
            label:
              pendingApprovalCount > 0
                ? `সুপার অ্যাডমিন (${pendingApprovalCount})`
                : 'সুপার অ্যাডমিন',
            icon: ShieldCheck,
          },
        ]
      : []),
  ];

  const resolvedActiveTab: ActiveTab =
    navItems.some((item) => item.id === activeTab)
      ? activeTab
      : navItems[0]?.id ?? 'dashboard';

  return (
    <>
      <div
        className={`min-h-screen app-shell text-slate-900 flex print-layout-root ${
          memoTarget || bulkMemoConfig ? 'no-print' : ''
        }`}
      >
        {/* Mobile Sidebar Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden no-print"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={`no-print fixed lg:sticky lg:top-0 lg:h-screen inset-y-0 left-0 z-50 w-64 shrink-0 app-sidebar border-r flex flex-col justify-between overflow-hidden lg:overflow-visible transition-transform duration-200 lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="min-h-0 flex-1 flex flex-col">
            <div className="h-16 shrink-0 px-5 border-b app-sidebar-divider flex items-center justify-between">
              <span className="text-lg font-bold tracking-tight app-sidebar-title whitespace-nowrap">
                NetBill Pro
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="lg:hidden p-1.5 app-sidebar-muted rounded-md"
                aria-label="মেনু বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(hasPerm('view_customers') || canPrintMemos) && (
              <SidebarCustomerSearch
                customers={allCustomers}
                canCollectBill={hasPerm('collect_bill')}
                canPrintMemo={canPrintMemos}
                onSelectCustomer={(cust) => {
                  resetCustomerFilters();
                  setSearchQuery(cust.customer_code || cust.pppoe_username || cust.full_name);
                  setActiveTab('customers');
                  setMobileMenuOpen(false);
                }}
                onViewAllMatches={(q) => {
                  resetCustomerFilters();
                  setSearchQuery(q);
                  setActiveTab('customers');
                  setMobileMenuOpen(false);
                }}
                onCollectBill={(cust) => {
                  setCollectTarget(cust);
                  setMobileMenuOpen(false);
                }}
                onOpenMemo={(cust) => {
                  setMemoTarget({ customer: cust });
                  setMobileMenuOpen(false);
                }}
              />
            )}

            <nav className="p-3 pt-2 space-y-1 flex-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = resolvedActiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      isActive ? 'app-sidebar-nav-active font-semibold' : 'app-sidebar-nav-btn'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'app-sidebar-nav-active-icon' : 'app-sidebar-muted'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="shrink-0 p-4 border-t app-sidebar-divider space-y-3">
            <div className="text-xs app-sidebar-muted space-y-0.5">
              <div className="font-semibold app-sidebar-title truncate">
                {company.company_name || user.workspaceName}
              </div>
              <div className="app-sidebar-muted truncate">
                {user.fullName} ·{' '}
                {user.role === 'super_admin'
                  ? `সুপার অ্যাডমিন · WS #${user.workspaceId}`
                  : user.role === 'owner'
                  ? `মালিক · WS #${user.workspaceId}`
                  : `স্টাফ / কালেক্টর · WS #${user.workspaceId}`}
              </div>
              <div className="font-mono text-[11px] app-sidebar-muted truncate">
                {user.email || `@${user.username}`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void googleDriveSignOut();
                setUser(null);
                setActiveTab('dashboard');
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold app-sidebar-logout rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>লগআউট</span>
            </button>
            <div className="pt-2 text-center text-[10px] app-sidebar-muted opacity-80 leading-tight">
              Software by AR enterprise
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex-1 min-w-0 flex flex-col print-layout-root">
          {/* Top Bar */}
          <header className="no-print h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                aria-label="মেনু খুলুন"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="text-slate-500 hidden sm:inline truncate">{company.company_name}</span>
                <span className="text-slate-400 hidden sm:inline">/</span>
                <h1 className="font-bold text-slate-900 truncate">{TAB_LABELS[resolvedActiveTab]}</h1>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline text-xs font-mono text-slate-500">আজ: {today}</span>
              {hasPerm('add_customer') && resolvedActiveTab !== 'dashboard' && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustomer(null);
                    setCustomerModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>নতুন গ্রাহক</span>
                </button>
              )}
            </div>
          </header>

          {/* Super Admin Switched Workspace Banner */}
          {user.role === 'super_admin' && user.workspaceId !== (user.homeWorkspaceId ?? HOME_WORKSPACE_ID) && (
            <div className="no-print px-4 lg:px-8 pt-4">
              <div className="px-4 py-2.5 rounded-lg border border-blue-200 bg-blue-50 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-3">
                <span>
                  সুপার অ্যাডমিন হিসেবে এখন{' '}
                  <strong className="font-bold">
                    {company.company_name || user.workspaceName} (WS #{user.workspaceId})
                  </strong>{' '}
                  ওয়ার্কস্পেস পরিচালনা করছেন।
                </span>
                <button
                  type="button"
                  onClick={() => void handleReturnHomeWorkspace()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  মূল ওয়ার্কস্পেসে ফিরুন
                </button>
              </div>
            </div>
          )}

          {/* Toast feedback */}
          {toast && (
            <div className="no-print px-4 lg:px-8 pt-4">
              <div
                className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between gap-4 ${
                  toast.isError
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <span>{toast.message}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="text-xs underline cursor-pointer shrink-0"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>
          )}

          <main className="flex-1 p-4 pb-24 lg:p-8 lg:pb-8 max-w-[1400px] w-full mx-auto space-y-6 print-main">
            {navItems.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
                <h2 className="text-base font-bold text-slate-900">কোনো সেকশন দেখার অনুমতি নেই</h2>
                <p className="text-sm text-slate-600">
                  আপনার অ্যাকাউন্টে এখনো কোনো তথ্য দেখা বা কাজ করার অনুমতি চালু করা হয়নি। অনুগ্রহ করে আপনার ISP মালিকের সাথে যোগাযোগ করুন।
                </p>
              </div>
            )}

            {/* DASHBOARD VIEW */}
            {resolvedActiveTab === 'dashboard' && canShowDashboard && (
              loadingData && !dashboard ? (
                <DashboardSkeleton />
              ) : (
                <div className="space-y-6 app-fade-in">
                  {/* Welcome + Quick Actions Bar */}
                  <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4 app-card">
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                        {getBengaliGreeting()}, {user.fullName || user.username}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        আজ {formatBengaliDate(today)} · {company.company_name || user.workspaceName}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {hasPerm('add_customer') && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCustomer(null);
                            setCustomerModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>নতুন গ্রাহক</span>
                        </button>
                      )}
                      {hasPerm('collect_bill') && (
                        <button
                          type="button"
                          onClick={() => {
                            resetCustomerFilters();
                            setStatusFilter('due');
                            setActiveTab('customers');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          <span>বিল আদায়</span>
                        </button>
                      )}
                      {canManageWorkspace && (
                        <button
                          type="button"
                          onClick={() => setBillGenOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>মাসিক বিল জেনারেট</span>
                        </button>
                      )}
                      {canPrintMemos && (
                        <button
                          type="button"
                          disabled={allCustomers.length === 0}
                          onClick={() =>
                            setBulkMemoConfig({
                              layout: 'pos80',
                              scope: 'all',
                              autoPrint: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 hover:bg-slate-200/80 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>POS প্রিন্ট</span>
                        </button>
                      )}
                    </div>
                  </section>

                  {!dashboard?.summaryHidden && hasPerm('view_dashboard_summary') && (
                    <DashboardKpiGrid
                      allCustomers={allCustomers}
                      allPayments={allPayments}
                      allExpenses={allExpenses}
                      today={today}
                      canManageExpenses={canManageWorkspace}
                      onNavigatePayments={() => {
                        setPaymentMethodFilter('all');
                        setActiveTab('payments');
                      }}
                      onNavigateExpenses={() => {
                        setActiveTab('expenses');
                      }}
                      onNavigateCustomers={(preset) => {
                        resetCustomerFilters();
                        if (preset === 'active') {
                          setStatusFilter('active');
                        } else if (preset === 'due') {
                          setBalanceFilter('due');
                        } else if (preset === 'expiring_7d') {
                          setExpiryFilter('expiring_7d');
                        } else if (preset === 'newest') {
                          setSortBy('newest');
                        }
                        setActiveTab('customers');
                      }}
                    />
                  )}

                  {/* Payment Method Ratio Breakdown + DUE Recharge Alert Card */}
                  {!dashboard?.summaryHidden && (hasPerm('view_payments') || hasPerm('view_customers')) && (
                    <DashboardInsightsRow
                      allCustomers={allCustomers}
                      allPayments={allPayments}
                      today={today}
                      showPaymentBreakdown={hasPerm('view_payments')}
                      onSelectPaymentMethod={(method) => {
                        setPaymentMethodFilter(method);
                        setActiveTab('payments');
                      }}
                      onOpenDueRechargeList={() => {
                        resetCustomerFilters();
                        setStatusFilter('due_recharge');
                        setActiveTab('customers');
                      }}
                    />
                  )}

                  {!dashboard?.summaryHidden && hasPerm('view_dashboard_summary') && (
                    <DashboardCharts
                      allCustomers={allCustomers}
                      allPayments={allPayments}
                      today={today}
                    />
                  )}

                  {(hasPerm('view_customers') || hasPerm('view_payments')) && (
                    <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                      {hasPerm('view_customers') && (
                        <div
                          className={`${
                            hasPerm('view_payments') ? 'xl:col-span-7' : 'xl:col-span-12'
                          } bg-white border border-slate-200 rounded-xl overflow-hidden app-card`}
                        >
                          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                            <div>
                              <h2 className="text-sm font-bold text-slate-900">
                                মেয়াদ শেষ ও আগামীকাল শেষ হবে
                              </h2>
                              <p className="text-xs text-slate-500 mt-0.5">
                                তারিখ {tomorrow} বা তার আগে যাদের মেয়াদ শেষ হচ্ছে
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setStatusFilter('expiring_today');
                                setActiveTab('customers');
                              }}
                              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                            >
                              সব দেখুন
                            </button>
                          </div>

                          {/* Mobile Zero-Scroll Card View */}
                          <div className="md:hidden divide-y divide-slate-200">
                            {!dashboard?.expiringToday?.length ? (
                              <div className="py-8 px-4 text-center text-xs text-slate-500">
                                আজ বা আগামীকাল মেয়াদ শেষ হচ্ছে এমন কোনো গ্রাহক নেই।
                              </div>
                            ) : (
                              dashboard.expiringToday.map((c) => {
                                const isExpired = c.expiry_date < today;
                                const isExpiringToday = c.expiry_date === today;
                                const isExpiringTomorrow = c.expiry_date === tomorrow;
                                return (
                                  <div key={c.id} className="p-4 space-y-2.5 hover:bg-slate-50/80 transition-colors">
                                    <div className="flex items-start justify-between gap-2.5">
                                      <button
                                        type="button"
                                        onClick={() => setProfileTarget(c)}
                                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                                      >
                                        <CustomerAvatar name={c.full_name} size="sm" />
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-semibold text-sm text-slate-900 group-hover:text-blue-700 truncate">
                                              {c.full_name}
                                            </span>
                                            {c.due_recharge_active && (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-violet-50 text-violet-800 border border-violet-200 whitespace-nowrap">
                                                DUE রিচার্জ
                                              </span>
                                            )}
                                          </div>
                                          <div className="text-xs text-slate-500 font-mono truncate">
                                            {c.pppoe_username} · {c.mobile}
                                          </div>
                                        </div>
                                      </button>
                                      <span
                                        className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                                          c.balance < 0 ? 'text-red-700' : 'text-slate-700'
                                        }`}
                                      >
                                        {formatBalanceLabel(c.balance)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                        <span
                                          className={`font-mono tabular-nums ${
                                            isExpired
                                              ? 'text-red-700 font-semibold'
                                              : isExpiringToday
                                              ? 'text-orange-700 font-semibold'
                                              : isExpiringTomorrow
                                              ? 'text-sky-700 font-semibold'
                                              : 'text-slate-700'
                                          }`}
                                        >
                                          {c.expiry_date}
                                        </span>
                                        {isExpired ? (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
                                            মেয়াদোত্তীর্ণ
                                          </span>
                                        ) : isExpiringToday ? (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-orange-50 text-orange-800 border border-orange-200 whitespace-nowrap">
                                            আজ শেষ
                                          </span>
                                        ) : isExpiringTomorrow ? (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 whitespace-nowrap">
                                            আগামীকাল শেষ
                                          </span>
                                        ) : null}
                                      </div>
                                      {hasPerm('collect_bill') && (
                                        <div className="inline-flex items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => setReminderTarget(c)}
                                            aria-label="রিমাইন্ডার"
                                            className="p-1.5 text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md cursor-pointer"
                                          >
                                            <MessageCircle className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setCollectTarget(c)}
                                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                                          >
                                            বিল আদায়
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>

                          {/* Desktop Table View */}
                          <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left border-collapse text-sm">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                                  <th className="py-3 px-4 font-semibold">গ্রাহক / PPPoE</th>
                                  <th className="py-3 px-4 font-semibold">মেয়াদ</th>
                                  <th className="py-3 px-4 font-semibold text-right">ব্যালেন্স</th>
                                  {hasPerm('collect_bill') && (
                                    <th className="py-3 px-4 font-semibold text-right">অ্যাকশন</th>
                                  )}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {!dashboard?.expiringToday?.length ? (
                                  <tr>
                                    <td
                                      colSpan={hasPerm('collect_bill') ? 4 : 3}
                                      className="py-8 text-center text-xs text-slate-500"
                                    >
                                      আজ বা আগামীকাল মেয়াদ শেষ হচ্ছে এমন কোনো গ্রাহক নেই।
                                    </td>
                                  </tr>
                                ) : (
                                  dashboard.expiringToday.map((c) => {
                                    const isExpired = c.expiry_date < today;
                                    const isExpiringToday = c.expiry_date === today;
                                    const isExpiringTomorrow = c.expiry_date === tomorrow;
                                    return (
                                      <tr key={c.id} className="hover:bg-slate-50/90 transition-colors">
                                        <td className="py-3 px-4">
                                          <button
                                            type="button"
                                            onClick={() => setProfileTarget(c)}
                                            className="flex items-center gap-2.5 text-left cursor-pointer group"
                                          >
                                            <CustomerAvatar name={c.full_name} size="sm" />
                                            <div>
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                                                  {c.full_name}
                                                </span>
                                                {c.due_recharge_active && (
                                                  <span
                                                    title={
                                                      [
                                                        c.due_recharge_until
                                                          ? `মেয়াদ: ${c.due_recharge_until}`
                                                          : '',
                                                        c.due_recharge_note || '',
                                                        c.due_recharge_by ? `দিয়েছেন: ${c.due_recharge_by}` : '',
                                                      ]
                                                        .filter(Boolean)
                                                        .join(' · ') || 'DUE রিচার্জ চালু'
                                                    }
                                                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-violet-50 text-violet-800 border border-violet-200 whitespace-nowrap"
                                                  >
                                                    DUE রিচার্জ
                                                  </span>
                                                )}
                                              </div>
                                              <div className="text-xs text-slate-500 font-mono">
                                                {c.pppoe_username} · {c.mobile}
                                              </div>
                                            </div>
                                          </button>
                                        </td>
                                        <td className="py-3 px-4 text-xs">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span
                                              className={`font-mono tabular-nums ${
                                                isExpired
                                                  ? 'text-red-700 font-semibold'
                                                  : isExpiringToday
                                                  ? 'text-orange-700 font-semibold'
                                                  : isExpiringTomorrow
                                                  ? 'text-sky-700 font-semibold'
                                                  : 'text-slate-700'
                                              }`}
                                            >
                                              {c.expiry_date}
                                            </span>
                                            {isExpired ? (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
                                                মেয়াদোত্তীর্ণ
                                              </span>
                                            ) : isExpiringToday ? (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-orange-50 text-orange-800 border border-orange-200 whitespace-nowrap">
                                                আজ শেষ
                                              </span>
                                            ) : isExpiringTomorrow ? (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 whitespace-nowrap">
                                                আগামীকাল শেষ
                                              </span>
                                            ) : null}
                                          </div>
                                        </td>
                                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                                          <span className={c.balance < 0 ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                                            {formatBalanceLabel(c.balance)}
                                          </span>
                                        </td>
                                        {hasPerm('collect_bill') && (
                                          <td className="py-3 px-4 text-right">
                                            <div className="inline-flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => setReminderTarget(c)}
                                                title="SMS বা হোয়াটসঅ্যাপে বিল রিমাইন্ডার পাঠান"
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md cursor-pointer whitespace-nowrap transition-colors"
                                              >
                                                <MessageCircle className="w-3.5 h-3.5" />
                                                <span>রিমাইন্ডার</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setCollectTarget(c)}
                                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap transition-colors"
                                              >
                                                বিল আদায়
                                              </button>
                                            </div>
                                          </td>
                                        )}
                                      </tr>
                                    );
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {hasPerm('view_payments') && (
                        <div
                          className={`${
                            hasPerm('view_customers') ? 'xl:col-span-5' : 'xl:col-span-12'
                          } bg-white border border-slate-200 rounded-xl overflow-hidden app-card`}
                        >
                          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                            <div>
                              <h2 className="text-sm font-bold text-slate-900">সাম্প্রতিক বিল আদায়</h2>
                              <p className="text-xs text-slate-500 mt-0.5">সর্বশেষ ৮টি পেমেন্ট রেকর্ড</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('payments')}
                              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                            >
                              সকল লেনদেন
                            </button>
                          </div>

                          <div className="divide-y divide-slate-200">
                            {!dashboard?.recentPayments?.length ? (
                              <div className="py-8 text-center text-xs text-slate-500">
                                এখনো কোনো পেমেন্ট রেকর্ড নেই।
                              </div>
                            ) : (
                              dashboard.recentPayments.map((p) => {
                                const matchedCustomer = allCustomers.find((c) => c.id === p.customer_id);
                                return (
                                  <div
                                    key={p.id}
                                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/90 transition-colors"
                                  >
                                    <button
                                      type="button"
                                      disabled={!matchedCustomer}
                                      onClick={() => matchedCustomer && setProfileTarget(matchedCustomer)}
                                      className={`flex items-center gap-2.5 min-w-0 text-left ${
                                        matchedCustomer ? 'cursor-pointer group' : 'cursor-default'
                                      }`}
                                    >
                                      <CustomerAvatar name={p.full_name} size="sm" />
                                      <div className="min-w-0">
                                        <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 truncate transition-colors">
                                          {p.full_name}
                                        </div>
                                        <div className="text-xs text-slate-500 font-mono truncate">
                                          {p.pppoe_username} · {formatMethodBn(p.method)} · {p.paid_at.slice(0, 10)}
                                        </div>
                                      </div>
                                    </button>
                                    <div className="text-right shrink-0">
                                      <div className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                                        +{formatTaka(p.amount)}
                                      </div>
                                      <div className="text-[11px] font-mono text-slate-500">
                                        মেয়াদ: {p.new_expiry}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </section>
                  )}
                </div>
              )
            )}

            {/* CUSTOMERS MANAGEMENT VIEW */}
            {resolvedActiveTab === 'customers' && hasPerm('view_customers') && (
              <section className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
                  {[
                    { id: 'all', label: 'মোট গ্রাহক', count: customerCounts.all, color: 'text-slate-900' },
                    { id: 'active', label: 'চালু', count: customerCounts.active, color: 'text-emerald-700' },
                    { id: 'disabled', label: 'বন্ধ', count: customerCounts.disabled, color: 'text-red-600' },
                    { id: 'due', label: 'বকেয়া', count: customerCounts.due, color: 'text-red-700' },
                    {
                      id: 'expiring_today',
                      label: 'মেয়াদ শেষ / আগামীকাল',
                      count: customerCounts.expiring_today,
                      color: 'text-orange-700',
                    },
                  ].map((stat, idx) => (
                    <button
                      key={stat.id}
                      type="button"
                      onClick={() => setStatusFilter(stat.id)}
                      className={`p-3.5 text-left transition-colors cursor-pointer ${
                        idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                      } ${statusFilter === stat.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <div className="text-xs font-medium text-slate-500">{stat.label}</div>
                      <div className={`mt-1 text-xl font-bold font-mono tabular-nums ${stat.color}`}>
                        {stat.count} <span className="text-xs font-sans font-medium text-slate-500">জন</span>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
                  {/* Search & Multi-Filter Row matching user layout */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 min-w-[240px] sm:min-w-[300px] lg:max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="নাম, ইউজারনেম, আইডি, মোবাইল, NID, IP বা ঠিকানা..."
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-500"
                      />
                    </div>

                    <div className="relative">
                      <select
                        value={packageFilter}
                        onChange={(e) => setPackageFilter(e.target.value)}
                        aria-label="প্যাকেজ ফিল্টার"
                        className="appearance-none min-w-[140px] pl-3.5 pr-9 py-2.5 text-sm text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                      >
                        <option value="all">সব প্যাকেজ</option>
                        {packageFilterOptions.map((pkgName) => (
                          <option key={pkgName} value={pkgName}>
                            {pkgName}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    <div className="relative">
                      <select
                        value={areaFilter}
                        onChange={(e) => setAreaFilter(e.target.value)}
                        aria-label="এরিয়া ফিল্টার"
                        className="appearance-none min-w-[130px] pl-3.5 pr-9 py-2.5 text-sm text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                      >
                        <option value="all">সব এরিয়া</option>
                        {areas.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    <div className="relative">
                      <select
                        value={popFilter}
                        onChange={(e) => setPopFilter(e.target.value)}
                        aria-label="POP ফিল্টার"
                        className="appearance-none min-w-[130px] pl-3.5 pr-9 py-2.5 text-sm text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                      >
                        <option value="all">সব POP</option>
                        {pops.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    <div className="relative">
                      <select
                        value={balanceFilter}
                        onChange={(e) => setBalanceFilter(e.target.value)}
                        aria-label="ব্যালেন্স ফিল্টার"
                        className="appearance-none min-w-[135px] pl-3.5 pr-9 py-2.5 text-sm text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                      >
                        <option value="all">সব ব্যালেন্স</option>
                        <option value="due">বকেয়া আছে</option>
                        <option value="paid">পরিশোধিত (৳০)</option>
                        <option value="advance">অগ্রিম / ক্রেডিট</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    <div className="relative">
                      <select
                        value={expiryFilter}
                        onChange={(e) => setExpiryFilter(e.target.value)}
                        aria-label="মেয়াদ ফিল্টার"
                        className="appearance-none min-w-[130px] pl-3.5 pr-9 py-2.5 text-sm text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                      >
                        <option value="all">সব মেয়াদ</option>
                        <option value="expired">মেয়াদোত্তীর্ণ</option>
                        <option value="expiring_today">আজ মেয়াদ শেষ</option>
                        <option value="expiring_tomorrow">আগামীকাল মেয়াদ শেষ</option>
                        <option value="expiring_3d">৩ দিনের মধ্যে শেষ</option>
                        <option value="expiring_7d">৭ দিনের মধ্যে শেষ</option>
                        <option value="valid">মেয়াদ সচল</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    <div className="relative">
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as CustomerSortOption)}
                        aria-label="সাজানোর ক্রম"
                        className="appearance-none min-w-[130px] pl-3.5 pr-9 py-2.5 text-sm text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                      >
                        <option value="newest">নতুন আগে</option>
                        <option value="oldest">পুরনো আগে</option>
                        <option value="name_asc">নাম (A-Z / ক-হ)</option>
                        <option value="due_desc">বেশি বকেয়া আগে</option>
                        <option value="expiry_asc">মেয়াদ আগে শেষ</option>
                        <option value="expiry_desc">মেয়াদ পরে শেষ</option>
                        <option value="bill_desc">বেশি বিল আগে</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    {hasActiveCustomerFilters && (
                      <button
                        type="button"
                        onClick={resetCustomerFilters}
                        className="inline-flex items-center gap-1 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>রিসেট</span>
                      </button>
                    )}
                  </div>

                  {/* Status tabs & Actions Row */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {[
                        { id: 'all', label: 'সবাই', count: customerCounts.all },
                        { id: 'active', label: 'চালু', count: customerCounts.active },
                        { id: 'disabled', label: 'বন্ধ', count: customerCounts.disabled },
                        { id: 'due', label: 'বকেয়া', count: customerCounts.due },
                        {
                          id: 'expiring_today',
                          label: 'মেয়াদ শেষ / আগামীকাল',
                          count: customerCounts.expiring_today,
                        },
                        {
                          id: 'due_recharge',
                          label: 'DUE রিচার্জ',
                          count: customerCounts.due_recharge,
                        },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStatusFilter(tab.id)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            statusFilter === tab.id
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}{' '}
                          <span className="font-mono tabular-nums opacity-75">({tab.count})</span>
                        </button>
                      ))}
                    </div>

                    {hasPerm('edit_customer') && (
                      quickEditMode ? (
                        <>
                          <button
                            type="button"
                            disabled={savingAllEdits}
                            onClick={() => void handleSaveAllQuickEdits()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            <Save className="w-4 h-4" />
                            <span>
                              {savingAllEdits
                                ? 'সেভ হচ্ছে...'
                                : `সব পরিবর্তন সেভ করুন (${customers.filter((c) => isRowDirty(c)).length})`}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={savingAllEdits}
                            onClick={() => {
                              setQuickEditMode(false);
                              setQuickDrafts({});
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            <X className="w-4 h-4" />
                            <span>এডিট বন্ধ করুন</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={customers.length === 0}
                          onClick={() => {
                            setQuickDrafts({});
                            setQuickEditMode(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="w-4 h-4" />
                          <span>তালিকা এডিট মোড</span>
                        </button>
                      )
                    )}

                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => setPdfImportOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Database className="w-4 h-4 text-blue-700" />
                        <span>এক্সেল / CSV ইমপোর্ট</span>
                      </button>
                    )}

                    {canSelectCustomers && allCustomers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedCustomerIds.size === allCustomers.length) {
                            setSelectedCustomerIds(new Set());
                          } else {
                            handleSelectAllWorkspaceCustomers();
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap ${
                          selectedCustomerIds.size === allCustomers.length
                            ? 'text-blue-800 bg-blue-50 border-blue-200 hover:bg-blue-100'
                            : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                        <span>
                          {selectedCustomerIds.size === allCustomers.length
                            ? `সিলেকশন বাতিল (${allCustomers.length})`
                            : `অল সিলেক্ট (${allCustomers.length})`}
                        </span>
                      </button>
                    )}

                    {canManageWorkspace && (
                      <button
                        type="button"
                        disabled={allCustomers.length === 0}
                        onClick={() => setBillGenOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        <span>মাসিক বিল জেনারেট</span>
                      </button>
                    )}

                    {(hasPerm('view_customers') || canManageWorkspace) && (
                      <div className="relative">
                        <button
                          type="button"
                          disabled={customers.length === 0}
                          onClick={() => setExportMenuOpen((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-4 h-4" />
                          <span>এক্সপোর্ট</span>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                        </button>
                        {exportMenuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-20"
                              onClick={() => setExportMenuOpen(false)}
                            />
                            <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-30 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  exportCustomersToSpreadsheet(customers, 'xlsx', `customers-${today}`);
                                  setExportMenuOpen(false);
                                  notify(`${customers.length} জন গ্রাহকের তালিকা Excel (.xlsx) হিসেবে ডাউনলোড হয়েছে।`);
                                }}
                                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                              >
                                বর্তমান তালিকা (.xlsx)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  exportCustomersToSpreadsheet(customers, 'csv', `customers-${today}`);
                                  setExportMenuOpen(false);
                                  notify(`${customers.length} জন গ্রাহকের তালিকা CSV হিসেবে ডাউনলোড হয়েছে।`);
                                }}
                                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                              >
                                বর্তমান তালিকা (.csv)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const dueList = allCustomers.filter((c) => c.balance < 0);
                                  if (dueList.length === 0) {
                                    notify('বর্তমানে কোনো বকেয়া গ্রাহক নেই।', true);
                                  } else {
                                    exportCustomersToSpreadsheet(dueList, 'xlsx', `due-customers-${today}`);
                                    notify(`${dueList.length} জন বকেয়া গ্রাহকের তালিকা Excel হিসেবে ডাউনলোড হয়েছে।`);
                                  }
                                  setExportMenuOpen(false);
                                }}
                                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-red-700 font-medium border-t border-slate-100 cursor-pointer"
                              >
                                শুধু বকেয়া তালিকা (.xlsx)
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {canPrintMemos && (
                      <>
                        <button
                          type="button"
                          disabled={customers.length === 0 && selectedCustomerIds.size === 0}
                          onClick={() =>
                            setBulkMemoConfig({
                              layout: 'pos80',
                              scope:
                                selectedCustomerIds.size > 0
                                  ? 'selected'
                                  : hasActiveCustomerFilters
                                  ? 'filtered'
                                  : 'all',
                              autoPrint: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                          title="সিলেক্ট বা সার্চ করা তালিকা সরাসরি POS প্রিন্টারে প্রিন্ট করুন"
                        >
                          <Printer className="w-4 h-4" />
                          <span>
                            {selectedCustomerIds.size > 0
                              ? `POS প্রিন্ট (${selectedCustomerIds.size})`
                              : 'POS প্রিন্ট'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={customers.length === 0 && selectedCustomerIds.size === 0}
                          onClick={() =>
                            setBulkMemoConfig({
                              layout: 'a4_two',
                              scope:
                                selectedCustomerIds.size > 0
                                  ? 'selected'
                                  : hasActiveCustomerFilters
                                  ? 'filtered'
                                  : 'all',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Layers className="w-4 h-4" />
                          <span>সবার মেমো প্রিন্ট / PDF</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {canSelectCustomers && selectedCustomerIds.size > 0 && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-blue-950">
                      <span className="font-bold">
                        {selectedCustomerIds.size} জন গ্রাহক নির্বাচিত হয়েছে
                      </span>
                      <span className="text-blue-700">
                        (মোট {allCustomers.length} জনের মধ্যে)
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedCustomerIds.size < allCustomers.length && (
                        <button
                          type="button"
                          onClick={handleSelectAllWorkspaceCustomers}
                          className="px-3 py-1.5 text-xs font-semibold text-blue-800 bg-white border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          সব {allCustomers.length} জন সিলেক্ট করুন
                        </button>
                      )}
                      {canPrintMemos && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setBulkMemoConfig({
                                layout: 'pos80',
                                scope: 'selected',
                                autoPrint: true,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>POS প্রিন্ট ({selectedCustomerIds.size})</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setBulkMemoConfig({
                                layout: 'a4_two',
                                scope: 'selected',
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-white border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>মেমো / PDF ({selectedCustomerIds.size})</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedCustomerIds(new Set())}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        সিলেকশন বাতিল
                      </button>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => setBulkDeleteModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>নির্বাচিতগুলো ডিলেট করুন ({selectedCustomerIds.size})</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                          {canSelectCustomers && (
                            <th className="py-3 px-3 w-10 text-center">
                              <input
                                type="checkbox"
                                checked={allVisibleSelected}
                                onChange={toggleSelectAllVisible}
                                disabled={customers.length === 0}
                                aria-label="সব গ্রাহক সিলেক্ট করুন"
                                className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                              />
                            </th>
                          )}
                          <th className="py-3 px-4 font-semibold">আইডি / PPPoE</th>
                          <th className="py-3 px-4 font-semibold">গ্রাহকের নাম ও মোবাইল</th>
                          <th className="py-3 px-4 font-semibold">এলাকা / POP</th>
                          <th className="py-3 px-4 font-semibold">প্যাকেজ ও বিল</th>
                          <th className="py-3 px-4 font-semibold">মেয়াদ</th>
                          <th className="py-3 px-4 font-semibold text-right">ব্যালেন্স / বকেয়া</th>
                          <th className="py-3 px-4 font-semibold">স্ট্যাটাস</th>
                          <th className="py-3 px-4 font-semibold text-right">অ্যাকশন</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {loadingData && customers.length === 0 ? (
                          <CustomerTableSkeletonRows colCount={canSelectCustomers ? 9 : 8} />
                        ) : customers.length === 0 ? (
                          <tr>
                            <td colSpan={canSelectCustomers ? 9 : 8} className="py-10 text-center text-slate-500 space-y-3">
                              <div>
                                কোনো গ্রাহক পাওয়া যায়নি। নতুন গ্রাহক যুক্ত করতে উপরের "নতুন গ্রাহক" বাটনে ক্লিক করুন।
                              </div>
                              {allCustomers.length === 0 &&
                                !hasActiveCustomerFilters &&
                                user.role === 'super_admin' && (
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() => setPdfImportOpen(true)}
                                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                                    >
                                      <Database className="w-4 h-4" />
                                      <span>এক্সেল / CSV তালিকা ইমপোর্ট করুন</span>
                                    </button>
                                  </div>
                                )}
                            </td>
                          </tr>
                        ) : (
                          customers.map((c) => {
                            const isExpired = c.expiry_date < today;
                            const isExpiringToday = c.expiry_date === today;
                            const isExpiringTomorrow = c.expiry_date === tomorrow;
                            const draft = quickDrafts[c.id];
                            const rowDirty = isRowDirty(c);

                            if (quickEditMode && hasPerm('edit_customer')) {
                              const fullNameVal = draft?.full_name ?? c.full_name;
                              const mobileVal = draft?.mobile ?? c.mobile;
                              const areaVal = draft?.area ?? c.area;
                              const popVal = draft?.pop ?? (c.pop || '');
                              const addressVal = draft?.address ?? c.address;
                              const pkgVal = draft?.package_name ?? c.package_name;
                              const billVal = draft?.monthly_bill ?? c.monthly_bill;
                              const expiryVal = draft?.expiry_date ?? c.expiry_date;
                              const balanceVal = draft?.balance ?? c.balance;
                              const statusVal = draft?.status ?? c.status;

                              return (
                                <tr
                                  key={c.id}
                                  className={rowDirty ? 'bg-amber-50/50' : 'hover:bg-slate-50 transition-colors'}
                                >
                                  {canSelectCustomers && (
                                    <td className="py-2 px-3 text-center align-top">
                                      <input
                                        type="checkbox"
                                        checked={selectedCustomerIds.has(c.id)}
                                        onChange={() => toggleSelectCustomer(c.id)}
                                        aria-label={`${c.full_name} সিলেক্ট করুন`}
                                        className="w-4 h-4 mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                                      />
                                    </td>
                                  )}
                                  <td className="py-2 px-3 font-mono text-xs align-top">
                                    <div className="font-semibold text-slate-900">{c.customer_code}</div>
                                    <div className="text-blue-700">{c.pppoe_username}</div>
                                  </td>
                                  <td className="py-2 px-3 space-y-1 align-top min-w-[175px]">
                                    <input
                                      type="text"
                                      value={fullNameVal}
                                      onChange={(e) => updateQuickDraft(c, { full_name: e.target.value })}
                                      aria-label="গ্রাহকের নাম"
                                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    />
                                    <input
                                      type="text"
                                      value={mobileVal}
                                      onChange={(e) => updateQuickDraft(c, { mobile: e.target.value })}
                                      aria-label="মোবাইল"
                                      className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    />
                                  </td>
                                  <td className="py-2 px-3 space-y-1 align-top min-w-[180px]">
                                    <select
                                      value={areaVal}
                                      onChange={(e) => updateQuickDraft(c, { area: e.target.value })}
                                      aria-label="এলাকা"
                                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    >
                                      {defaultAreas.length > 0 && (
                                        <optgroup label="ডিফল্ট এলাকা (অ্যাডমিন)">
                                          {defaultAreas.map((area) => (
                                            <option key={`def_${area.id}`} value={area.name}>
                                              {area.name}
                                            </option>
                                          ))}
                                        </optgroup>
                                      )}
                                      {workspaceAreas.length > 0 && (
                                        <optgroup label="নিজস্ব এলাকা (ISP)">
                                          {workspaceAreas
                                            .filter(
                                              (wa) =>
                                                !defaultAreas.some(
                                                  (da) => da.name.toLowerCase() === wa.name.toLowerCase()
                                                )
                                            )
                                            .map((area) => (
                                              <option key={`ws_${area.id}`} value={area.name}>
                                                {area.name}
                                              </option>
                                            ))}
                                        </optgroup>
                                      )}
                                      {areaVal &&
                                        !defaultAreas.some((da) => da.name === areaVal) &&
                                        !workspaceAreas.some((wa) => wa.name === areaVal) && (
                                          <option value={areaVal}>{areaVal}</option>
                                        )}
                                    </select>
                                    <select
                                      value={popVal}
                                      onChange={(e) => updateQuickDraft(c, { pop: e.target.value })}
                                      aria-label="POP"
                                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    >
                                      <option value="">POP নেই</option>
                                      {defaultPops.length > 0 && (
                                        <optgroup label="ডিফল্ট POP (অ্যাডমিন)">
                                          {defaultPops.map((pop) => (
                                            <option key={`def_${pop.id}`} value={pop.name}>
                                              {pop.name}
                                            </option>
                                          ))}
                                        </optgroup>
                                      )}
                                      {workspacePops.length > 0 && (
                                        <optgroup label="নিজস্ব POP (ISP)">
                                          {workspacePops
                                            .filter(
                                              (wp) =>
                                                !defaultPops.some(
                                                  (dp) => dp.name.toLowerCase() === wp.name.toLowerCase()
                                                )
                                            )
                                            .map((pop) => (
                                              <option key={`ws_${pop.id}`} value={pop.name}>
                                                {pop.name}
                                              </option>
                                            ))}
                                        </optgroup>
                                      )}
                                      {popVal &&
                                        !defaultPops.some((dp) => dp.name === popVal) &&
                                        !workspacePops.some((wp) => wp.name === popVal) && (
                                          <option value={popVal}>{popVal}</option>
                                        )}
                                    </select>
                                    <input
                                      type="text"
                                      value={addressVal}
                                      onChange={(e) => updateQuickDraft(c, { address: e.target.value })}
                                      placeholder="বিস্তারিত ঠিকানা (এলাকা ছাড়া)"
                                      aria-label="ঠিকানা"
                                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    />
                                  </td>
                                  <td className="py-2 px-3 space-y-1 align-top min-w-[155px]">
                                    <select
                                      value={pkgVal}
                                      onChange={(e) => {
                                        const nextPkg = e.target.value;
                                        const foundPkg =
                                          defaultPackages.find((p) => p.name === nextPkg) ??
                                          packages.find((p) => p.name === nextPkg);
                                        updateQuickDraft(c, {
                                          package_name: nextPkg,
                                          ...(foundPkg ? { monthly_bill: foundPkg.monthly_price } : {}),
                                        });
                                      }}
                                      aria-label="প্যাকেজ"
                                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    >
                                      {defaultPackages.length > 0 && (
                                        <optgroup label="ডিফল্ট প্যাকেজ (অ্যাডমিন)">
                                          {defaultPackages.map((pkg) => (
                                            <option key={`def_${pkg.id}`} value={pkg.name}>
                                              {pkg.name}
                                            </option>
                                          ))}
                                        </optgroup>
                                      )}
                                      {packages.length > 0 && (
                                        <optgroup label="নিজস্ব প্যাকেজ (ISP)">
                                          {packages
                                            .filter(
                                              (wp) =>
                                                !defaultPackages.some(
                                                  (dp) => dp.name.toLowerCase() === wp.name.toLowerCase()
                                                )
                                            )
                                            .map((pkg) => (
                                              <option key={`ws_${pkg.id}`} value={pkg.name}>
                                                {pkg.name}
                                              </option>
                                            ))}
                                        </optgroup>
                                      )}
                                      {pkgVal &&
                                        !defaultPackages.some((dp) => dp.name === pkgVal) &&
                                        !packages.some((wp) => wp.name === pkgVal) && (
                                          <option value={pkgVal}>{pkgVal}</option>
                                        )}
                                    </select>
                                    <input
                                      type="number"
                                      min={0}
                                      value={billVal}
                                      onChange={(e) =>
                                        updateQuickDraft(c, { monthly_bill: Number(e.target.value) })
                                      }
                                      aria-label="মাসিক বিল"
                                      className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    />
                                  </td>
                                  <td className="py-2 px-3 align-top">
                                    <input
                                      type="date"
                                      value={expiryVal}
                                      onChange={(e) => updateQuickDraft(c, { expiry_date: e.target.value })}
                                      aria-label="মেয়াদ"
                                      className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    />
                                  </td>
                                  <td className="py-2 px-3 text-right align-top">
                                    <input
                                      type="number"
                                      value={balanceVal}
                                      onChange={(e) => updateQuickDraft(c, { balance: Number(e.target.value) })}
                                      aria-label="ব্যালেন্স"
                                      className="w-24 px-2 py-1 text-xs text-right font-mono border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    />
                                  </td>
                                  <td className="py-2 px-3 align-top">
                                    <select
                                      value={statusVal}
                                      onChange={(e) =>
                                        updateQuickDraft(c, {
                                          status: e.target.value === 'disabled' ? 'disabled' : 'active',
                                        })
                                      }
                                      aria-label="স্ট্যাটাস"
                                      className="px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                                    >
                                      <option value="active">চালু</option>
                                      <option value="disabled">বন্ধ</option>
                                    </select>
                                  </td>
                                  <td className="py-2 px-3 text-right align-top">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={!rowDirty || savingRowId === c.id}
                                        onClick={() => void handleSaveQuickRow(c)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        <span>{savingRowId === c.id ? '...' : 'সেভ'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingCustomer(c);
                                          setCustomerModalOpen(true);
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                        <span>পূর্ণ এডিট</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            }

                            return (
                              <tr
                                key={c.id}
                                className={`transition-colors ${
                                  canSelectCustomers && selectedCustomerIds.has(c.id)
                                    ? 'bg-blue-50/50 hover:bg-blue-50'
                                    : 'hover:bg-slate-50'
                                }`}
                              >
                                {canSelectCustomers && (
                                  <td className="py-2.5 px-3 text-center">
                                    <input
                                      type="checkbox"
                                      checked={selectedCustomerIds.has(c.id)}
                                      onChange={() => toggleSelectCustomer(c.id)}
                                      aria-label={`${c.full_name} সিলেক্ট করুন`}
                                      className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                                    />
                                  </td>
                                )}
                                <td className="py-2.5 px-4 font-mono text-xs">
                                  <div className="font-semibold text-slate-900">{c.customer_code}</div>
                                  <div className="text-blue-700">{c.pppoe_username}</div>
                                </td>
                                <td className="py-3 px-4">
                                  <button
                                    type="button"
                                    onClick={() => setProfileTarget(c)}
                                    className="flex items-center gap-2.5 text-left cursor-pointer group"
                                  >
                                    <CustomerAvatar name={c.full_name} size="sm" />
                                    <div>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                                          {c.full_name}
                                        </span>
                                        {c.due_recharge_active && (
                                          <span
                                            title={
                                              [
                                                c.due_recharge_until
                                                  ? `মেয়াদ: ${c.due_recharge_until}`
                                                  : '',
                                                c.due_recharge_note || '',
                                                c.due_recharge_by ? `দিয়েছেন: ${c.due_recharge_by}` : '',
                                              ]
                                                .filter(Boolean)
                                                .join(' · ') || 'DUE রিচার্জ চালু'
                                            }
                                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-violet-50 text-violet-800 border border-violet-200 whitespace-nowrap"
                                          >
                                            DUE রিচার্জ
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-xs font-mono text-slate-500 tabular-nums">{c.mobile}</div>
                                    </div>
                                  </button>
                                </td>
                                <td className="py-2.5 px-4 text-xs text-slate-700">
                                  <div>
                                    {c.area}
                                    {c.pop ? <span className="text-slate-500"> · {c.pop}</span> : null}
                                  </div>
                                  {c.address && <div className="text-slate-400 truncate max-w-[160px]">{c.address}</div>}
                                </td>
                                <td className="py-2.5 px-4 text-xs">
                                  <div className="font-medium text-slate-800">{c.package_name}</div>
                                  <div className="font-mono tabular-nums text-slate-500">
                                    {formatTaka(c.monthly_bill)} / মাস
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-xs">
                                  <div className="flex flex-col items-start gap-1">
                                    <span
                                      className={`font-mono tabular-nums ${
                                        isExpired
                                          ? 'text-red-700 font-semibold'
                                          : isExpiringToday
                                          ? 'text-orange-700 font-semibold'
                                          : isExpiringTomorrow
                                          ? 'text-sky-700 font-semibold'
                                          : 'text-slate-700'
                                      }`}
                                    >
                                      {c.expiry_date}
                                    </span>
                                    {isExpired ? (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
                                        মেয়াদোত্তীর্ণ
                                      </span>
                                    ) : isExpiringToday ? (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-orange-50 text-orange-800 border border-orange-200 whitespace-nowrap">
                                        আজ শেষ
                                      </span>
                                    ) : isExpiringTomorrow ? (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 whitespace-nowrap">
                                        আগামীকাল শেষ
                                      </span>
                                    ) : null}
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                                  <span
                                    className={
                                      c.balance < 0
                                        ? 'text-red-700 font-semibold'
                                        : c.balance > 0
                                        ? 'text-blue-700 font-semibold'
                                        : 'text-emerald-700'
                                    }
                                  >
                                    {formatBalanceLabel(c.balance)}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-xs font-semibold">
                                  <span
                                    className={
                                      c.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                                    }
                                  >
                                    {c.status === 'active' ? 'চালু (Active)' : 'বন্ধ (Disabled)'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    {(hasPerm('collect_bill') || hasPerm('view_reports')) && (
                                      <button
                                        type="button"
                                        onClick={() => setMemoTarget({ customer: c })}
                                        title="গ্রাহকের মেমো রিসিট প্রিন্ট / PDF"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
                                      >
                                        <Receipt className="w-3.5 h-3.5" />
                                        <span>মেমো</span>
                                      </button>
                                    )}

                                    {hasPerm('collect_bill') && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => setReminderTarget(c)}
                                          title="SMS বা হোয়াটসঅ্যাপে বিল রিমাইন্ডার পাঠান"
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md cursor-pointer whitespace-nowrap"
                                        >
                                          <MessageCircle className="w-3.5 h-3.5" />
                                          <span>রিমাইন্ডার</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => setCollectTarget(c)}
                                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                                        >
                                          বিল আদায়
                                        </button>
                                      </>
                                    )}

                                    {canManageWorkspace && (
                                      <button
                                        type="button"
                                        onClick={() => setDueRechargeTarget(c)}
                                        title="বকেয়া রেখে লাইন চালু করুন (শুধু ISP অ্যাডমিন)"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 border border-violet-200 hover:bg-violet-100 rounded-md cursor-pointer whitespace-nowrap"
                                      >
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>DUE রিচার্জ</span>
                                      </button>
                                    )}

                                    {hasPerm('edit_customer') && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingCustomer(c);
                                          setCustomerModalOpen(true);
                                        }}
                                        title="গ্রাহকের তথ্য এডিট করুন"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md cursor-pointer whitespace-nowrap"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                        <span>এডিট</span>
                                      </button>
                                    )}

                                    {hasPerm('delete_customer') && (
                                      deleteConfirmId === c.id ? (
                                        <button
                                          type="button"
                                          onClick={() => void handleDeleteCustomer(c.id)}
                                          className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer whitespace-nowrap"
                                        >
                                          নিশ্চিত?
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setDeleteConfirmId(c.id)}
                                          aria-label="মুছুন"
                                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </button>
                                      )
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
                </div>
              </section>
            )}

            {/* PAYMENTS LEDGER VIEW */}
            {resolvedActiveTab === 'payments' && hasPerm('view_payments') && (
              <section className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {[
                      { id: 'all', label: 'সকল মাধ্যম' },
                      { id: 'Cash', label: 'ক্যাশ' },
                      { id: 'bKash', label: 'বিকাশ' },
                      { id: 'Nagad', label: 'নগদ' },
                      { id: 'Pay Bill', label: 'পে বিল' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethodFilter(m.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          paymentMethodFilter === m.id
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="text-sm text-slate-700">
                    তালিকাভুক্ত মোট আদায়:{' '}
                    <span className="font-mono font-bold tabular-nums text-emerald-700">
                      {formatTaka(paymentsTotal)}
                    </span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                          <th className="py-3 px-4 font-semibold">তারিখ ও সময়</th>
                          <th className="py-3 px-4 font-semibold">গ্রাহক / PPPoE</th>
                          <th className="py-3 px-4 font-semibold">মাধ্যম</th>
                          <th className="py-3 px-4 font-semibold">নতুন মেয়াদ</th>
                          <th className="py-3 px-4 font-semibold">আদায়কারী</th>
                          <th className="py-3 px-4 font-semibold text-right">পরিমাণ (৳)</th>
                          <th className="py-3 px-4 font-semibold text-right">
                            {canManageWorkspace ? 'অ্যাকশন' : 'রিসিট'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {payments.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-slate-500">
                              কোনো পেমেন্ট লেনদেন পাওয়া যায়নি।
                            </td>
                          </tr>
                        ) : (
                          payments.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{p.paid_at}</td>
                              <td className="py-2.5 px-4">
                                <div className="font-medium text-slate-900">{p.full_name}</div>
                                <div className="text-xs font-mono text-slate-500">
                                  {p.customer_code} · {p.pppoe_username}
                                </div>
                              </td>
                              <td className="py-2.5 px-4 text-xs font-semibold text-slate-700">
                                {formatMethodBn(p.method)}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-700">
                                {p.previous_expiry} → <span className="font-semibold">{p.new_expiry}</span>
                              </td>
                              <td className="py-2.5 px-4 text-xs text-slate-600">{p.collected_by}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                                <div className="font-bold text-emerald-700">
                                  {formatTaka(p.amount)}
                                </div>
                                {((p.discount ?? 0) > 0 || p.is_partial) && (
                                  <div className="text-[11px] font-sans text-amber-700">
                                    {(p.discount ?? 0) > 0 ? `ছাড়: ${formatTaka(p.discount ?? 0)}` : ''}
                                    {(p.discount ?? 0) > 0 && p.is_partial ? ' · ' : ''}
                                    {p.is_partial ? 'আংশিক' : ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const matchedCustomer = allCustomers.find((c) => c.id === p.customer_id);
                                      if (matchedCustomer) {
                                        setMemoTarget({ customer: matchedCustomer, initialPaymentId: p.id });
                                      } else {
                                        notify('গ্রাহকের তথ্য খুঁজে পাওয়া যায়নি।', true);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
                                  >
                                    <Receipt className="w-3.5 h-3.5" />
                                    <span>রিসিট</span>
                                  </button>
                                  {canManageWorkspace && (
                                    <>
                                      <button
                                        type="button"
                                        title="পেমেন্ট এডিট করুন"
                                        aria-label="পেমেন্ট এডিট করুন"
                                        onClick={() => setEditPaymentTarget(p)}
                                        className="inline-flex items-center justify-center p-1.5 text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md cursor-pointer"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="পেমেন্ট ডিলেট করুন (নিশ্চিতকরণ সহ)"
                                        aria-label="পেমেন্ট ডিলেট করুন"
                                        onClick={() => setDeletePaymentTarget(p)}
                                        className="inline-flex items-center justify-center p-1.5 text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* COLLECTION REPORT VIEW (AREA / POP / COLLECTOR) */}
            {resolvedActiveTab === 'collection_report' &&
              (canManageWorkspace || hasPerm('view_reports') || hasPerm('view_payments')) && (
                <CollectionReportView
                  allPayments={allPayments}
                  allCustomers={allCustomers}
                  today={today}
                  companyName={company.company_name}
                  companyAddress={company.company_address}
                  companyPhone={company.company_phone}
                />
              )}

            {/* EXPENSES & PROFIT/LOSS VIEW */}
            {resolvedActiveTab === 'expenses' && canManageWorkspace && (
              <ExpensesView
                workspaceId={user.workspaceId}
                currentUser={user}
                allPayments={allPayments}
                today={today}
                onNotify={notify}
              />
            )}

            {/* INVENTORY / STOCK TRACKER VIEW */}
            {resolvedActiveTab === 'inventory' &&
              (canManageWorkspace || hasPerm('view_customers')) && (
                <InventoryView
                  workspaceId={user.workspaceId}
                  currentUser={user}
                  canEdit={canManageWorkspace}
                  pops={pops}
                  onNotify={notify}
                />
              )}

            {/* ACTIVITY LOG VIEW */}
            {resolvedActiveTab === 'activity_log' && canManageWorkspace && (
              <ActivityLogView workspaceId={user.workspaceId} onNotify={notify} />
            )}

            {/* PRINT REPORT VIEW */}
            {resolvedActiveTab === 'reports' && hasPerm('view_reports') && (
              <PrintReportView
                workspaceId={user.workspaceId}
                areas={areas}
                today={today}
                company={company}
              />
            )}

            {/* GOOGLE DRIVE BACKUP VIEW */}
            {resolvedActiveTab === 'backup' && canManageWorkspace && (
              <BackupView
                today={today}
                workspaceId={user.workspaceId}
                workspaceName={company.company_name || user.workspaceName}
                customerCount={allCustomers.length}
                userRole={user.role}
                onRestored={loadWorkspaceData}
                onNotify={notify}
              />
            )}

            {/* SETTINGS VIEW */}
            {resolvedActiveTab === 'settings' && canManageWorkspace && (
              <SettingsView
                workspaceId={user.workspaceId}
                defaultPackages={defaultPackages}
                packages={packages}
                defaultAreas={defaultAreas}
                workspaceAreas={workspaceAreas}
                defaultPops={defaultPops}
                workspacePops={workspacePops}
                userRole={user.role}
                currentUserId={user.sub}
                onRefresh={loadWorkspaceData}
                onNotify={notify}
              />
            )}

            {/* SUPER ADMIN VIEW */}
            {resolvedActiveTab === 'superadmin' && user.role === 'super_admin' && (
              <SuperAdminView
                currentUser={user}
                today={today}
                onUserUpdated={(nextUser) => {
                  setUser(nextUser);
                  if (nextUser.workspaceId !== user.workspaceId) {
                    setSearchQuery('');
                    setPackageFilter('all');
                    setAreaFilter('all');
                    setPopFilter('all');
                    setBalanceFilter('all');
                    setExpiryFilter('all');
                    setSortBy('newest');
                    setStatusFilter('all');
                    setQuickEditMode(false);
                    setQuickDrafts({});
                    setActiveTab('dashboard');
                  }
                }}
                onDataChanged={loadWorkspaceData}
                onPendingCountChange={setPendingApprovalCount}
                onNotify={notify}
              />
            )}
          </main>

          <footer className="no-print border-t border-slate-200 bg-white px-4 lg:px-8 py-3 text-center text-xs text-slate-500">
            Software by <span className="font-semibold text-slate-700">AR enterprise</span>
          </footer>
        </div>

        {/* Add/Edit Customer Modal */}
        {customerModalOpen && (editingCustomer ? hasPerm('edit_customer') : hasPerm('add_customer')) && (
          <CustomerModal
            workspaceId={user.workspaceId}
            currentUser={user}
            defaultPackages={defaultPackages}
            packages={packages}
            onPackageAdded={handlePackageAdded}
            defaultAreas={defaultAreas}
            workspaceAreas={workspaceAreas}
            onAreaAdded={handleAreaAdded}
            defaultPops={defaultPops}
            workspacePops={workspacePops}
            onPopAdded={handlePopAdded}
            today={today}
            editingCustomer={editingCustomer}
            onClose={() => {
              setCustomerModalOpen(false);
              setEditingCustomer(null);
            }}
            onSaved={async (msg) => {
              setCustomerModalOpen(false);
              setEditingCustomer(null);
              notify(msg);
              await loadWorkspaceData();
            }}
          />
        )}

        {/* Monthly Auto-Bill Generator Modal */}
        {billGenOpen && canManageWorkspace && (
          <MonthlyBillGeneratorModal
            workspaceId={user.workspaceId}
            currentUser={user}
            allCustomers={allCustomers}
            today={today}
            onClose={() => setBillGenOpen(false)}
            onGenerated={async (msg) => {
              notify(msg);
              await loadWorkspaceData();
            }}
          />
        )}

        {/* Collect Bill Modal */}
        {collectTarget && hasPerm('collect_bill') && (
          <CollectBillModal
            workspaceId={user.workspaceId}
            currentUser={user}
            customer={collectTarget}
            today={today}
            onClose={() => setCollectTarget(null)}
            onCollected={async (msg) => {
              setCollectTarget(null);
              notify(msg);
              await loadWorkspaceData();
            }}
          />
        )}

        {/* SMS / WhatsApp Reminder Modal */}
        {reminderTarget && hasPerm('collect_bill') && (
          <ReminderModal
            customer={reminderTarget}
            company={company}
            onClose={() => setReminderTarget(null)}
            onSent={(msg, isError) => {
              notify(msg, isError);
            }}
          />
        )}

        {/* Super Admin Excel / CSV / ODS Import Modal */}
        {pdfImportOpen && user.role === 'super_admin' && (
          <SpreadsheetImportModal
            workspaceId={user.workspaceId}
            workspaceName={company.company_name || user.workspaceName}
            existingCustomerCount={allCustomers.length}
            today={today}
            onClose={() => setPdfImportOpen(false)}
            onImported={async () => {
              await loadWorkspaceData();
            }}
            onNotify={notify}
          />
        )}

        {/* Super Admin Bulk Delete Customers Confirmation Modal */}
        {bulkDeleteModalOpen && isSuperAdmin && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print app-fade-in">
            <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4 app-modal-panel">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900">
                    নির্বাচিত গ্রাহকদের স্থায়ীভাবে মুছুন
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    আপনি <strong className="text-slate-900">{company.company_name || user.workspaceName}</strong> ওয়ার্কস্পেস থেকে নির্বাচিত{' '}
                    <strong className="text-red-700">{selectedCustomerIds.size} জন</strong> গ্রাহককে Firebase থেকে স্থায়ীভাবে মুছে ফেলতে যাচ্ছেন। এই কাজটি আর ফিরিয়ে আনা যাবে না।
                  </p>
                </div>
              </div>

              {bulkDeleting && bulkDeleteProgress && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-700">
                    <span>গ্রাহক মুছে ফেলা হচ্ছে...</span>
                    <span className="font-mono tabular-nums">
                      {bulkDeleteProgress.done} / {bulkDeleteProgress.total}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-red-600 transition-all duration-200"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((bulkDeleteProgress.done / Math.max(1, bulkDeleteProgress.total)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => setBulkDeleteModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => void handleConfirmBulkDeleteCustomers()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {bulkDeleting
                    ? 'মুছে ফেলা হচ্ছে...'
                    : `হ্যাঁ, ${selectedCustomerIds.size} জন মুছুন`}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* ISP Admin DUE Recharge Modal */}
        {dueRechargeTarget && canManageWorkspace && (
          <DueRechargeModal
            workspaceId={user.workspaceId}
            currentUser={user}
            customer={dueRechargeTarget}
            today={today}
            onClose={() => setDueRechargeTarget(null)}
            onCompleted={async (msg) => {
              setDueRechargeTarget(null);
              notify(msg);
              await loadWorkspaceData();
            }}
          />
        )}

        {/* ISP Admin Edit Payment Modal */}
        {editPaymentTarget && canManageWorkspace && (
          <EditPaymentModal
            workspaceId={user.workspaceId}
            currentUser={user}
            payment={editPaymentTarget}
            customer={allCustomers.find((c) => c.id === editPaymentTarget.customer_id) || null}
            onClose={() => setEditPaymentTarget(null)}
            onUpdated={async (msg) => {
              setEditPaymentTarget(null);
              notify(msg);
              await loadWorkspaceData();
            }}
          />
        )}

        {/* ISP Admin Safe Delete Payment Confirmation Modal */}
        {deletePaymentTarget && canManageWorkspace && (
          <DeletePaymentModal
            workspaceId={user.workspaceId}
            currentUser={user}
            payment={deletePaymentTarget}
            customer={allCustomers.find((c) => c.id === deletePaymentTarget.customer_id) || null}
            onClose={() => setDeletePaymentTarget(null)}
            onDeleted={async (msg) => {
              setDeletePaymentTarget(null);
              notify(msg);
              await loadWorkspaceData();
            }}
          />
        )}
        {/* Mobile Fixed Bottom Navigation Bar */}
        <MobileBottomNav
          activeTab={resolvedActiveTab}
          showDashboard={canShowDashboard}
          showCustomers={hasPerm('view_customers')}
          showPayments={hasPerm('view_payments')}
          showReport={canManageWorkspace || hasPerm('view_reports') || hasPerm('view_payments')}
          reportTabId={
            canManageWorkspace || hasPerm('view_payments') ? 'collection_report' : 'reports'
          }
          onSelect={(tab) => {
            if (tab === 'payments') {
              setPaymentMethodFilter('all');
            }
            setActiveTab(tab);
          }}
        />

        {/* Customer Profile Details Slide-over Drawer */}
        {profileTarget && (
          <CustomerProfileDrawer
            customer={allCustomers.find((c) => c.id === profileTarget.id) || profileTarget}
            allPayments={allPayments}
            today={today}
            tomorrow={tomorrow}
            canCollectBill={hasPerm('collect_bill')}
            canPrintMemo={canPrintMemos}
            canEditCustomer={hasPerm('edit_customer')}
            canDueRecharge={canManageWorkspace}
            onClose={() => setProfileTarget(null)}
            onCollectBill={(cust) => {
              setProfileTarget(null);
              setCollectTarget(cust);
            }}
            onOpenReminder={(cust) => {
              setProfileTarget(null);
              setReminderTarget(cust);
            }}
            onOpenMemo={(cust, paymentId) => {
              setProfileTarget(null);
              setMemoTarget({ customer: cust, initialPaymentId: paymentId });
            }}
            onEditCustomer={(cust) => {
              setProfileTarget(null);
              setEditingCustomer(cust);
              setCustomerModalOpen(true);
            }}
            onOpenDueRecharge={(cust) => {
              setProfileTarget(null);
              setDueRechargeTarget(cust);
            }}
          />
        )}
      </div>

      {/* Customer Memo / Receipt Print Modal (outside no-print shell) */}
      {memoTarget && (
        <CustomerMemoModal
          workspaceId={user.workspaceId}
          customer={memoTarget.customer}
          today={today}
          company={company}
          initialPaymentId={memoTarget.initialPaymentId}
          onClose={() => setMemoTarget(null)}
        />
      )}

      {/* Bulk Customer Memo / Receipt Print & Single PDF Modal (outside no-print shell) */}
      {bulkMemoConfig && (
        <BulkCustomerMemoModal
          workspaceId={user.workspaceId}
          filteredCustomers={customers}
          selectedCustomers={selectedCustomersList}
          isFiltered={hasActiveCustomerFilters}
          initialScope={bulkMemoConfig.scope}
          initialLayout={bulkMemoConfig.layout}
          autoPrint={bulkMemoConfig.autoPrint}
          today={today}
          company={company}
          onClose={() => setBulkMemoConfig(null)}
        />
      )}
    </>
  );
}
