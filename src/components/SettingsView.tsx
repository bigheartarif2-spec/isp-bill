import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Mail,
  MapPin,
  Palette,
  PauseCircle,
  PlayCircle,
  Plus,
  RadioTower,
  Save,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatTaka } from '../lib/api';
import {
  addWorkspaceArea,
  addWorkspacePackage,
  addWorkspacePop,
  deleteWorkspaceArea,
  deleteWorkspacePackage,
  deleteWorkspacePop,
  fetchWorkspaceSettings,
  fetchWorkspaceTeam,
  inviteWorkspaceStaff,
  removeWorkspaceMember,
  saveWorkspaceSettings,
  toggleWorkspaceMemberStatus,
  updateWorkspaceMemberPermissions,
} from '../lib/firestoreService';
import { APP_THEMES, applyTheme, getStoredThemeId, type AppThemeId } from '../lib/theme';
import type { AreaItem, PackageItem, PopItem, StaffPermissions, WorkspaceUser } from '../types/isp';

const DEFAULT_STAFF_PERMISSIONS: StaffPermissions = {
  view_dashboard_summary: false,
  view_customers: true,
  view_payments: true,
  view_reports: false,
  collect_bill: true,
  add_customer: false,
  edit_customer: false,
  delete_customer: false,
  toggle_mikrotik: false,
};

const PERMISSION_GROUPS: Array<{
  title: string;
  items: Array<{ key: keyof StaffPermissions; label: string; hint: string }>;
}> = [
  {
    title: 'দেখার অনুমতি (কোন তথ্য দেখতে পারবে)',
    items: [
      {
        key: 'view_dashboard_summary',
        label: 'ড্যাশবোর্ডের মোট হিসাব',
        hint: 'মোট গ্রাহক, চলতি মাসের আদায় ও মোট বকেয়া সংখ্যা দেখতে পারবে',
      },
      {
        key: 'view_customers',
        label: 'গ্রাহক তালিকা দেখা',
        hint: 'সব গ্রাহকের নাম, মোবাইল, এলাকা, মেয়াদ ও বকেয়া দেখতে পারবে',
      },
      {
        key: 'view_payments',
        label: 'বিল ও পেমেন্টের তালিকা',
        hint: 'সাম্প্রতিক ও পূর্বের সকল আদায় করা পেমেন্ট দেখতে পারবে',
      },
      {
        key: 'view_reports',
        label: 'প্রিন্ট / PDF রিপোর্ট',
        hint: 'বকেয়া ও গ্রাহক তালিকার প্রিন্ট ও PDF রিপোর্ট তৈরি করতে পারবে',
      },
    ],
  },
  {
    title: 'কাজ ও এডিটের অনুমতি (কোন কাজ করতে পারবে)',
    items: [
      {
        key: 'collect_bill',
        label: 'বিল আদায়, মেমো ও রিমাইন্ডার',
        hint: 'বিল আদায়, গ্রাহকের মেমো প্রিন্ট ও SMS/হোয়াটসঅ্যাপ রিমাইন্ডার পাঠাতে পারবে',
      },
      {
        key: 'add_customer',
        label: 'নতুন গ্রাহক যুক্ত করা',
        hint: 'নতুন গ্রাহক তৈরি করে তালিকায় যোগ করতে পারবে',
      },
      {
        key: 'edit_customer',
        label: 'গ্রাহকের তথ্য এডিট করা',
        hint: 'গ্রাহকের নাম, মোবাইল, প্যাকেজ, বিল, মেয়াদ বা PPPoE পাসওয়ার্ড পরিবর্তন করতে পারবে',
      },
      {
        key: 'delete_customer',
        label: 'গ্রাহক মুছে ফেলা (Delete)',
        hint: 'তালিকা থেকে গ্রাহক স্থায়ীভাবে মুছে ফেলতে পারবে',
      },
    ],
  },
];

const PERMISSION_SHORT_LABELS: Array<{ key: keyof StaffPermissions; short: string }> = [
  { key: 'view_dashboard_summary', short: 'ড্যাশবোর্ড হিসাব' },
  { key: 'view_customers', short: 'গ্রাহক দেখা' },
  { key: 'view_payments', short: 'পেমেন্ট তালিকা' },
  { key: 'view_reports', short: 'প্রিন্ট রিপোর্ট' },
  { key: 'collect_bill', short: 'বিল আদায়' },
  { key: 'add_customer', short: 'গ্রাহক যুক্ত' },
  { key: 'edit_customer', short: 'গ্রাহক এডিট' },
  { key: 'delete_customer', short: 'গ্রাহক ডিলিট' },
];

const PRESETS: Array<{ label: string; perms: StaffPermissions }> = [
  {
    label: 'শুধু বিল কালেক্টর',
    perms: { ...DEFAULT_STAFF_PERMISSIONS },
  },
  {
    label: 'কালেক্টর + গ্রাহক যুক্ত',
    perms: {
      ...DEFAULT_STAFF_PERMISSIONS,
      add_customer: true,
    },
  },
  {
    label: 'ম্যানেজার (এডিটসহ)',
    perms: {
      view_dashboard_summary: true,
      view_customers: true,
      view_payments: true,
      view_reports: true,
      collect_bill: true,
      add_customer: true,
      edit_customer: true,
      delete_customer: false,
      toggle_mikrotik: false,
    },
  },
  {
    label: 'সব অনুমতি',
    perms: {
      view_dashboard_summary: true,
      view_customers: true,
      view_payments: true,
      view_reports: true,
      collect_bill: true,
      add_customer: true,
      edit_customer: true,
      delete_customer: true,
      toggle_mikrotik: false,
    },
  },
];

interface SettingsViewProps {
  workspaceId: string;
  defaultPackages: PackageItem[];
  packages: PackageItem[];
  defaultAreas: AreaItem[];
  workspaceAreas: AreaItem[];
  defaultPops: PopItem[];
  workspacePops: PopItem[];
  userRole: 'super_admin' | 'owner' | 'staff';
  currentUserId: string;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SettingsView({
  workspaceId,
  defaultPackages,
  packages,
  defaultAreas,
  workspaceAreas,
  defaultPops,
  workspacePops,
  userRole,
  currentUserId,
  onRefresh,
  onNotify,
}: SettingsViewProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedTheme, setSelectedTheme] = useState<AppThemeId>(() => getStoredThemeId());

  const [companyName, setCompanyName] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [smsApiUrl, setSmsApiUrl] = useState('');
  const [smsSenderId, setSmsSenderId] = useState('');
  const [smsApiKey, setSmsApiKey] = useState('');
  const [hasSavedSmsKey, setHasSavedSmsKey] = useState(false);

  const [pkgName, setPkgName] = useState('');
  const [pkgSpeed, setPkgSpeed] = useState('');
  const [pkgPrice, setPkgPrice] = useState<number>(800);

  const [newAreaName, setNewAreaName] = useState('');
  const [savingArea, setSavingArea] = useState(false);

  const [newPopName, setNewPopName] = useState('');
  const [savingPop, setSavingPop] = useState(false);

  const canManageTeam = userRole === 'super_admin' || userRole === 'owner';
  const [teamUsers, setTeamUsers] = useState<WorkspaceUser[]>([]);
  const [staffFullName, setStaffFullName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<'staff' | 'owner'>('staff');
  const [staffPermissions, setStaffPermissions] = useState<StaffPermissions>({ ...DEFAULT_STAFF_PERMISSIONS });
  const [addingStaff, setAddingStaff] = useState(false);

  // Edit permissions modal state
  const [editingUser, setEditingUser] = useState<WorkspaceUser | null>(null);
  const [editRole, setEditRole] = useState<'staff' | 'owner'>('staff');
  const [editPermissions, setEditPermissions] = useState<StaffPermissions>({ ...DEFAULT_STAFF_PERMISSIONS });
  const [savingPerms, setSavingPerms] = useState(false);

  const loadTeamUsers = useCallback(async () => {
    if (!canManageTeam) return;
    try {
      const users = await fetchWorkspaceTeam(workspaceId);
      setTeamUsers(users);
    } catch {
      // ignore if restricted
    }
  }, [canManageTeam, workspaceId]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      try {
        const s = await fetchWorkspaceSettings(workspaceId);
        if (!mounted) return;
        setCompanyName(s.company_name);
        setCompanyAddress(s.company_address);
        setCompanyPhone(s.company_phone);
        setSmsApiUrl(s.sms_api_url || '');
        setSmsSenderId(s.sms_sender_id || '');
        setHasSavedSmsKey(s.has_sms_api_key);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'সেটিংস লোড হয়নি।', true);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    void loadTeamUsers();
    return () => {
      mounted = false;
    };
  }, [workspaceId, onNotify, loadTeamUsers]);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const message = await saveWorkspaceSettings(workspaceId, {
        company_name: companyName,
        company_address: companyAddress,
        company_phone: companyPhone,
        sms_api_url: smsApiUrl,
        sms_sender_id: smsSenderId,
        sms_api_key: smsApiKey,
      });
      if (smsApiKey.trim()) {
        setHasSavedSmsKey(true);
        setSmsApiKey('');
      }
      onNotify(message);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'সেভ ব্যর্থ হয়েছে।', true);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPackage(e: FormEvent) {
    e.preventDefault();
    try {
      await addWorkspacePackage(workspaceId, {
        name: pkgName,
        speed_label: pkgSpeed || pkgName,
        monthly_price: pkgPrice,
      });
      setPkgName('');
      setPkgSpeed('');
      onNotify('নতুন প্যাকেজ যুক্ত হয়েছে।');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'প্যাকেজ যোগ করা যায়নি।', true);
    }
  }

  async function handleDeletePackage(id: string) {
    try {
      await deleteWorkspacePackage(workspaceId, id);
      onNotify('প্যাকেজ মুছে ফেলা হয়েছে।');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', true);
    }
  }

  async function handleAddArea(e: FormEvent) {
    e.preventDefault();
    const trimmed = newAreaName.trim();
    if (!trimmed) return;
    setSavingArea(true);
    try {
      await addWorkspaceArea(workspaceId, trimmed);
      setNewAreaName('');
      onNotify(`এলাকা "${trimmed}" যুক্ত হয়েছে।`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'এলাকা যোগ করা যায়নি।', true);
    } finally {
      setSavingArea(false);
    }
  }

  async function handleDeleteArea(areaId: string) {
    try {
      await deleteWorkspaceArea(workspaceId, areaId);
      onNotify('নিজস্ব এলাকা মুছে ফেলা হয়েছে।');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'এলাকা মুছে ফেলা যায়নি।', true);
    }
  }

  async function handleAddPop(e: FormEvent) {
    e.preventDefault();
    const trimmed = newPopName.trim();
    if (!trimmed) return;
    setSavingPop(true);
    try {
      await addWorkspacePop(workspaceId, trimmed);
      setNewPopName('');
      onNotify(`POP "${trimmed}" যুক্ত হয়েছে।`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'POP যোগ করা যায়নি।', true);
    } finally {
      setSavingPop(false);
    }
  }

  async function handleDeletePop(popId: string) {
    try {
      await deleteWorkspacePop(workspaceId, popId);
      onNotify('নিজস্ব POP মুছে ফেলা হয়েছে।');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'POP মুছে ফেলা যায়নি।', true);
    }
  }

  async function handleAddStaff(e: FormEvent) {
    e.preventDefault();
    setAddingStaff(true);
    try {
      const message = await inviteWorkspaceStaff({
        workspaceId,
        fullName: staffFullName.trim(),
        email: staffEmail.trim(),
        role: staffRole,
        permissions: staffPermissions,
      });
      setStaffFullName('');
      setStaffEmail('');
      setStaffRole('staff');
      setStaffPermissions({ ...DEFAULT_STAFF_PERMISSIONS });
      onNotify(message);
      await loadTeamUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'অপারেটর যোগ করা যায়নি।', true);
    } finally {
      setAddingStaff(false);
    }
  }

  async function handleSaveUserPermissions(e: FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSavingPerms(true);
    try {
      const message = await updateWorkspaceMemberPermissions(
        workspaceId,
        editingUser,
        editRole,
        editPermissions
      );
      setEditingUser(null);
      onNotify(message);
      await loadTeamUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'পারমিশন আপডেট করা যায়নি।', true);
    } finally {
      setSavingPerms(false);
    }
  }

  async function handleToggleUserStatus(u: WorkspaceUser) {
    const nextStatus = u.approval_status === 'approved' ? 'suspended' : 'approved';
    try {
      const message = await toggleWorkspaceMemberStatus(workspaceId, u, nextStatus);
      onNotify(message);
      await loadTeamUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।', true);
    }
  }

  async function handleDeleteStaff(u: WorkspaceUser) {
    try {
      const message = await removeWorkspaceMember(workspaceId, u);
      onNotify(message);
      await loadTeamUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', true);
    }
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        সেটিংস লোড হচ্ছে...
      </div>
    );
  }

  function handleSelectTheme(themeId: AppThemeId) {
    const applied = applyTheme(themeId);
    setSelectedTheme(applied);
    const chosen = APP_THEMES.find((t) => t.id === applied);
    if (chosen) {
      onNotify(`অ্যাপের থিম "${chosen.name}" পরিবর্তন করা হয়েছে।`);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-12 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Palette className="w-5 h-5 text-blue-700" />
          <div>
            <h3 className="text-base font-bold text-slate-900">অ্যাপের থিম ও রঙ পরিবর্তন করুন</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              পছন্দের থিম বেছে নিলেই পুরো অ্যাপ ও লগইন পেজের রঙ সাথে সাথে পরিবর্তন হবে (প্রিন্ট রিপোর্ট ও মেমো সবসময় সাদা কাগজে প্রিন্ট হবে)।
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {APP_THEMES.map((theme) => {
            const isActive = selectedTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => handleSelectTheme(theme.id)}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  isActive
                    ? 'border-blue-600 ring-2 ring-blue-600/25 bg-blue-50/40'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div
                  className="h-12 rounded-lg border border-black/10 overflow-hidden flex mb-2.5"
                  style={{ backgroundColor: theme.swatchBg }}
                >
                  <div
                    className="w-6 h-full border-r border-black/10"
                    style={{ backgroundColor: theme.swatchSidebar }}
                  />
                  <div className="flex-1 p-1.5 flex flex-col justify-between">
                    <div
                      className="h-2 w-10 rounded-sm"
                      style={{ backgroundColor: theme.swatchAccent }}
                    />
                    <div className="space-y-1">
                      <div
                        className="h-1.5 w-full rounded-sm opacity-25"
                        style={{ backgroundColor: theme.isDark ? '#e2e8f0' : '#0f172a' }}
                      />
                      <div
                        className="h-1.5 w-2/3 rounded-sm opacity-15"
                        style={{ backgroundColor: theme.isDark ? '#e2e8f0' : '#0f172a' }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{theme.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{theme.subtitle}</div>
                  </div>
                  {isActive && (
                    <span className="w-4 h-4 rounded-full bg-blue-700 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <form
        onSubmit={handleSaveSettings}
        className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
      >
        <div>
          <h3 className="text-base font-bold text-slate-900">কোম্পানি ও রিপোর্ট তথ্য</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            প্রিন্ট করা বিল ও বকেয়া রিপোর্টের হেডারে এই তথ্য দেখাবে।
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">আইএসপি কোম্পানির নাম</label>
              <input
                type="text"
                required
                maxLength={140}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">অফিসের ঠিকানা</label>
              <input
                type="text"
                maxLength={240}
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">হেল্পলাইন মোবাইল</label>
              <input
                type="text"
                maxLength={40}
                value={companyPhone}
                onChange={(e) => setCompanyPhone(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-6">
          <h3 className="text-base font-bold text-slate-900">SMS গেটওয়ে তথ্য সংরক্ষণ (ঐচ্ছিক)</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            ভবিষ্যতে গেটওয়ে সংযোগের জন্য আপনার SMS API URL ও Sender ID এখানে সংরক্ষণ করে রাখতে পারেন (রিমাইন্ডার বাটন দিয়ে সরাসরি হোয়াটসঅ্যাপ ও মোবাইল SMS পাঠানো যাবে)।
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">SMS API URL</label>
              <input
                type="url"
                maxLength={300}
                value={smsApiUrl}
                onChange={(e) => setSmsApiUrl(e.target.value)}
                placeholder="https://bulksmsbd.net/api/smsapi"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Sender ID / Masking</label>
              <input
                type="text"
                maxLength={60}
                value={smsSenderId}
                onChange={(e) => setSmsSenderId(e.target.value)}
                placeholder="8809617612345"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                SMS API Key {hasSavedSmsKey && <span className="text-xs text-emerald-700">(সংরক্ষিত আছে)</span>}
              </label>
              <input
                type="password"
                maxLength={160}
                value={smsApiKey}
                onChange={(e) => setSmsApiKey(e.target.value)}
                placeholder={hasSavedSmsKey ? 'নতুন কী দিলে পরিবর্তন হবে' : 'API Key লিখুন'}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সেভ করুন'}</span>
          </button>
        </div>
      </form>

      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="text-base font-bold text-slate-900">ইন্টারনেট প্যাকেজ তালিকা</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            গ্রাহক যুক্ত করার সময় প্যাকেজ সিলেক্ট করলে মাসিক বিল অটো-ফিল হবে।
          </p>
        </div>

        <form onSubmit={handleAddPackage} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-slate-200">
          <input
            type="text"
            required
            maxLength={80}
            value={pkgName}
            onChange={(e) => setPkgName(e.target.value)}
            placeholder="প্যাকেজ নাম (যেমন: 40Mbps-Pro)"
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <input
            type="text"
            maxLength={80}
            value={pkgSpeed}
            onChange={(e) => setPkgSpeed(e.target.value)}
            placeholder="স্পিড / বিবরণ (যেমন: 30 Mbps)"
            className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <input
            type="number"
            required
            min={1}
            value={pkgPrice}
            onChange={(e) => setPkgPrice(Number(e.target.value))}
            placeholder="মাসিক বিল (৳)"
            className="px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>প্যাকেজ যোগ করুন</span>
          </button>
        </form>

        <div className="space-y-4">
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-700">
              ডিফল্ট প্যাকেজ (সুপার অ্যাডমিন কর্তৃক নির্ধারিত) — {defaultPackages.length} টি
            </h4>
            {defaultPackages.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                এখনো কোনো ডিফল্ট প্যাকেজ যোগ করা হয়নি।
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {defaultPackages.map((pkg) => (
                  <div key={`def_${pkg.id}`} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-800">{pkg.name}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        স্পিড: {pkg.speed_label || pkg.mikrotik_profile}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-mono font-semibold tabular-nums text-slate-800">
                        {formatTaka(pkg.monthly_price)}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">ডিফল্ট</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-700">
              আপনার নিজস্ব প্যাকেজ (ISP) — {packages.length} টি
            </h4>
            {packages.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                এখনো কোনো নিজস্ব প্যাকেজ যোগ করা হয়নি। উপরের ফর্ম থেকে যোগ করুন।
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {packages.map((pkg) => (
                  <div key={pkg.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{pkg.name}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        স্পিড: {pkg.speed_label || pkg.mikrotik_profile}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                        {formatTaka(pkg.monthly_price)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeletePackage(pkg.id)}
                        aria-label="প্যাকেজ মুছুন"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Area / Zone List Management */}
      <div className="xl:col-span-12 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <MapPin className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <h3 className="text-base font-bold text-slate-900">এলাকা / জোন তালিকা</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              গ্রাহক যুক্ত, এডিট ও ফাইল আপলোড করার সময় সুপার অ্যাডমিনের ডিফল্ট এলাকা ও আপনার নিজস্ব এলাকাগুলো ড্রপডাউনে দেখা যাবে।
            </p>
          </div>
        </div>

        <form onSubmit={handleAddArea} className="flex flex-col sm:flex-row gap-3 pb-4 border-b border-slate-200">
          <input
            type="text"
            required
            maxLength={80}
            value={newAreaName}
            onChange={(e) => setNewAreaName(e.target.value)}
            placeholder="নতুন নিজস্ব এলাকার নাম লিখুন (যেমন: সেনবাগ বাজার, ছাতারপাইয়া)"
            className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={savingArea}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{savingArea ? 'যোগ হচ্ছে...' : 'এলাকা যোগ করুন'}</span>
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-700">
              ডিফল্ট এলাকা (সুপার অ্যাডমিন কর্তৃক নির্ধারিত) — {defaultAreas.length} টি
            </h4>
            {defaultAreas.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                এখনো কোনো ডিফল্ট এলাকা যোগ করা হয়নি।
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {defaultAreas.map((area) => (
                  <div key={area.id} className="px-3.5 py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{area.name}</span>
                    <span className="text-[11px] font-medium text-slate-500">ডিফল্ট</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-700">
              আপনার নিজস্ব এলাকা (ISP) — {workspaceAreas.length} টি
            </h4>
            {workspaceAreas.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                এখনো কোনো নিজস্ব এলাকা যোগ করা হয়নি। উপরের বক্স থেকে যোগ করুন।
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {workspaceAreas.map((area) => (
                  <div key={area.id} className="px-3.5 py-2 flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-900">{area.name}</span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteArea(area.id)}
                      aria-label="এলাকা মুছুন"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* POP (Point of Presence) List Management */}
      <div className="xl:col-span-12 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <RadioTower className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <h3 className="text-base font-bold text-slate-900">POP তালিকা (পয়েন্ট অব প্রেজেন্স)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              গ্রাহক যুক্ত, এডিট ও ফাইল ইমপোর্ট করার সময় আপনার নির্ধারিত ডিফল্ট ও নিজস্ব POP গুলো ড্রপডাউনে দেখা যাবে।
            </p>
          </div>
        </div>

        <form onSubmit={handleAddPop} className="flex flex-col sm:flex-row gap-3 pb-4 border-b border-slate-200">
          <input
            type="text"
            required
            maxLength={80}
            value={newPopName}
            onChange={(e) => setNewPopName(e.target.value)}
            placeholder="নতুন নিজস্ব POP-এর নাম লিখুন (যেমন: মেইন POP, বাজার OLT, উত্তর পাড়া POP)"
            className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={savingPop}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{savingPop ? 'যোগ হচ্ছে...' : 'POP যোগ করুন'}</span>
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-700">
              ডিফল্ট POP (সুপার অ্যাডমিন কর্তৃক নির্ধারিত) — {defaultPops.length} টি
            </h4>
            {defaultPops.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                এখনো কোনো ডিফল্ট POP যোগ করা হয়নি।
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {defaultPops.map((pop) => (
                  <div key={pop.id} className="px-3.5 py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{pop.name}</span>
                    <span className="text-[11px] font-medium text-slate-500">ডিফল্ট</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-700">
              আপনার নিজস্ব POP (ISP) — {workspacePops.length} টি
            </h4>
            {workspacePops.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                এখনো কোনো নিজস্ব POP যোগ করা হয়নি। উপরের বক্স থেকে যোগ করুন।
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {workspacePops.map((pop) => (
                  <div key={pop.id} className="px-3.5 py-2 flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-900">{pop.name}</span>
                    <button
                      type="button"
                      onClick={() => void handleDeletePop(pop.id)}
                      aria-label="POP মুছুন"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {canManageTeam && (
        <div className="xl:col-span-12 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-blue-700" />
            <div>
              <h3 className="text-base font-bold text-slate-900">ওয়ার্কস্পেস টিম, বিল কালেক্টর ও স্টাফ অনুমতি</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                আপনার ISP-র বিল কালেক্টর বা স্টাফদের Google (Gmail) ইমেইল যুক্ত করুন — তারা সেই Google অ্যাকাউন্ট দিয়ে লগইন করলেই নির্ধারিত অনুমতি অনুযায়ী কাজ করতে পারবেন।
              </p>
            </div>
          </div>

          <form onSubmit={handleAddStaff} className="space-y-4 pb-6 border-b border-slate-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                maxLength={120}
                value={staffFullName}
                onChange={(e) => setStaffFullName(e.target.value)}
                placeholder="পূর্ণ নাম *"
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="Google (Gmail) ইমেইল *"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value === 'owner' ? 'owner' : 'staff')}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="staff">বিল কালেক্টর / স্টাফ</option>
                <option value="owner">সহ-মালিক (সব অনুমতি)</option>
              </select>
              <button
                type="submit"
                disabled={addingStaff}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>{addingStaff ? 'যুক্ত হচ্ছে...' : 'Google স্টাফ যোগ করুন'}</span>
              </button>
            </div>

            {staffRole === 'staff' ? (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800">
                    স্টাফের দেখার ও এডিটের অনুমতি নির্বাচন করুন:
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setStaffPermissions({ ...preset.perms })}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {PERMISSION_GROUPS.map((group) => (
                    <div key={group.title} className="space-y-2.5">
                      <div className="text-xs font-semibold text-slate-700 border-b border-slate-200 pb-1">
                        {group.title}
                      </div>
                      <div className="space-y-2">
                        {group.items.map((item) => (
                          <label
                            key={item.key}
                            className="flex items-start gap-2.5 text-sm cursor-pointer select-none"
                          >
                            <input
                              type="checkbox"
                              checked={staffPermissions[item.key]}
                              onChange={(e) =>
                                setStaffPermissions((prev) => ({
                                  ...prev,
                                  [item.key]: e.target.checked,
                                }))
                              }
                              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                            />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                              <div className="text-[11px] text-slate-500">{item.hint}</div>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                সহ-মালিক (Owner) অ্যাকাউন্টে সকল তথ্য দেখা, এডিট করা, কোম্পানি ও SMS সেটিংস, ব্যাকআপ এবং টিম পরিচালনার পূর্ণ অনুমতি থাকবে।
              </div>
            )}
          </form>

          <div className="divide-y divide-slate-200">
            {teamUsers.map((u) => {
              const isSelf = u.id === currentUserId;
              const isSuperAdmin = u.role === 'super_admin';
              const activePermLabels =
                u.role === 'staff'
                  ? PERMISSION_SHORT_LABELS.filter((p) => u.permissions?.[p.key]).map((p) => p.short)
                  : [];

              return (
                <div
                  key={u.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-sm"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{u.full_name}</span>
                      <span className="text-xs font-medium text-slate-600">
                        ·{' '}
                        {isSuperAdmin
                          ? 'সুপার অ্যাডমিন (পূর্ণ নিয়ন্ত্রণ)'
                          : u.role === 'owner'
                          ? 'মালিক / সহ-মালিক (পূর্ণ নিয়ন্ত্রণ)'
                          : 'বিল কালেক্টর / স্টাফ'}
                      </span>
                      {u.approval_status === 'suspended' ? (
                        <span className="text-xs font-semibold text-red-700">· স্থগিত (Suspended)</span>
                      ) : u.isPendingInvite ? (
                        <span className="text-xs font-semibold text-amber-700">· প্রথম লগইনের অপেক্ষায়</span>
                      ) : (
                        <span className="text-xs font-medium text-emerald-700">· সক্রিয়</span>
                      )}
                      {isSelf && <span className="text-xs text-blue-700 font-medium">(আপনি)</span>}
                    </div>
                    <div className="text-xs font-mono text-slate-500">
                      {u.email || `@${u.username}`}
                    </div>
                    {u.role === 'staff' && (
                      <div className="text-xs text-slate-600 pt-0.5">
                        <span className="font-semibold text-slate-700">অনুমতি: </span>
                        {activePermLabels.length > 0 ? (
                          <span>{activePermLabels.join(' · ')}</span>
                        ) : (
                          <span className="text-red-700">কোনো অনুমতি দেওয়া নেই</span>
                        )}
                      </div>
                    )}
                  </div>

                  {!isSuperAdmin && !isSelf && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUser(u);
                          setEditRole(u.role === 'owner' ? 'owner' : 'staff');
                          setEditPermissions({ ...DEFAULT_STAFF_PERMISSIONS, ...u.permissions });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>পারমিশন এডিট</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleUserStatus(u)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer whitespace-nowrap ${
                          u.approval_status === 'approved'
                            ? 'text-amber-800 bg-amber-50 border-amber-200 hover:bg-amber-100'
                            : 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        {u.approval_status === 'approved' ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" />
                            <span>স্থগিত করুন</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>চালু করুন</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteStaff(u)}
                        aria-label="ইউজার মুছুন"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Edit Staff Permissions Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUserPermissions}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingUser.full_name} ({editingUser.email || `@${editingUser.username}`}) — রোল ও অনুমতি পরিবর্তন
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  পরিবর্তন সংরক্ষণের সাথে সাথেই স্টাফের অ্যাকাউন্টে কার্যকর হবে।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">অ্যাকাউন্টের ভূমিকা (Role)</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value === 'owner' ? 'owner' : 'staff')}
                  className="w-full sm:w-72 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="staff">বিল কালেক্টর / স্টাফ (নিয়ন্ত্রিত অনুমতি)</option>
                  <option value="owner">সহ-মালিক / Owner (সব অনুমতি)</option>
                </select>
              </div>

              {editRole === 'staff' ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-800">কোন কোন তথ্য দেখবে ও কাজ করবে:</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setEditPermissions({ ...preset.perms })}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {PERMISSION_GROUPS.map((group) => (
                      <div key={group.title} className="space-y-2.5">
                        <div className="text-xs font-semibold text-slate-700 border-b border-slate-200 pb-1">
                          {group.title}
                        </div>
                        <div className="space-y-2">
                          {group.items.map((item) => (
                            <label
                              key={item.key}
                              className="flex items-start gap-2.5 text-sm cursor-pointer select-none"
                            >
                              <input
                                type="checkbox"
                                checked={editPermissions[item.key]}
                                onChange={(e) =>
                                  setEditPermissions((prev) => ({
                                    ...prev,
                                    [item.key]: e.target.checked,
                                  }))
                                }
                                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                              />
                              <div>
                                <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                                <div className="text-[11px] text-slate-500">{item.hint}</div>
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                  সহ-মালিক (Owner) হিসেবে সেভ করলে এই ইউজার কোম্পানি ও SMS সেটিংস, প্যাকেজ, ব্যাকআপ এবং টিম ম্যানেজমেন্টসহ সম্পূর্ণ ওয়ার্কস্পেস ব্যবহার করতে পারবেন।
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3 bg-slate-50">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={savingPerms}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingPerms ? 'সংরক্ষণ হচ্ছে...' : 'অনুমতি সেভ করুন'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
