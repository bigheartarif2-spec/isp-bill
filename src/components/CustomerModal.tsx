import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { AreaSelectField } from './AreaSelectField';
import { PackageSelectField } from './PackageSelectField';
import { PopSelectField } from './PopSelectField';
import { saveCustomerRecord } from '../lib/firestoreService';
import type { AreaItem, Customer, PackageItem, PopItem, UserInfo } from '../types/isp';

interface CustomerModalProps {
  workspaceId: string;
  currentUser?: UserInfo;
  defaultPackages: PackageItem[];
  packages: PackageItem[];
  onPackageAdded: (pkg: PackageItem) => void;
  defaultAreas: AreaItem[];
  workspaceAreas: AreaItem[];
  onAreaAdded: (area: AreaItem) => void;
  defaultPops: PopItem[];
  workspacePops: PopItem[];
  onPopAdded: (pop: PopItem) => void;
  today: string;
  editingCustomer: Customer | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function CustomerModal({
  workspaceId,
  currentUser,
  defaultPackages,
  packages,
  onPackageAdded,
  defaultAreas,
  workspaceAreas,
  onAreaAdded,
  defaultPops,
  workspacePops,
  onPopAdded,
  today,
  editingCustomer,
  onClose,
  onSaved,
}: CustomerModalProps) {
  const defaultPkg = defaultPackages[0] ?? packages[0];
  const [customerCode, setCustomerCode] = useState(editingCustomer?.customer_code ?? '');
  const [pppoeUsername, setPppoeUsername] = useState(editingCustomer?.pppoe_username ?? '');
  const [pppoePassword, setPppoePassword] = useState(editingCustomer?.pppoe_password ?? '123456');
  const [fullName, setFullName] = useState(editingCustomer?.full_name ?? '');
  const [mobile, setMobile] = useState(editingCustomer?.mobile ?? '');
  const [area, setArea] = useState(editingCustomer?.area ?? '');
  const [pop, setPop] = useState(editingCustomer?.pop ?? '');
  const [address, setAddress] = useState(editingCustomer?.address ?? '');
  const [packageName, setPackageName] = useState(
    editingCustomer?.package_name ?? defaultPkg?.name ?? ''
  );
  const [monthlyBill, setMonthlyBill] = useState<number>(
    editingCustomer?.monthly_bill ?? defaultPkg?.monthly_price ?? 500
  );
  const [expiryDate, setExpiryDate] = useState(editingCustomer?.expiry_date ?? today);
  const [balance, setBalance] = useState<number>(
    editingCustomer?.balance ?? -(defaultPkg?.monthly_price ?? 500)
  );
  const [status, setStatus] = useState<'active' | 'disabled'>(editingCustomer?.status ?? 'active');
  const [notes, setNotes] = useState(editingCustomer?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function handlePackageChange(pkgName: string, matched?: PackageItem) {
    setPackageName(pkgName);
    const found =
      matched ??
      defaultPackages.find((p) => p.name === pkgName) ??
      packages.find((p) => p.name === pkgName);
    if (found) {
      setMonthlyBill(found.monthly_price);
      if (!editingCustomer) {
        setBalance(-found.monthly_price);
      }
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const msg = await saveCustomerRecord(
        workspaceId,
        {
          customer_code: customerCode,
          pppoe_username: pppoeUsername,
          pppoe_password: pppoePassword,
          full_name: fullName,
          mobile,
          area,
          pop,
          address,
          package_name: packageName,
          monthly_bill: monthlyBill,
          expiry_date: expiryDate,
          balance,
          status,
          notes,
        },
        editingCustomer?.id,
        currentUser
      );
      onSaved(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ করতে সমস্যা হয়েছে।');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 className="text-lg font-bold text-slate-900">
            {editingCustomer ? 'গ্রাহকের তথ্য সম্পাদনা' : 'নতুন গ্রাহক যুক্ত করুন'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                গ্রাহক আইডি (খালি রাখলে অটো তৈরি হবে)
              </label>
              <input
                type="text"
                maxLength={40}
                value={customerCode}
                onChange={(e) => setCustomerCode(e.target.value)}
                placeholder="যেমন: ISP-1010"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                PPPoE / কানেকশন ইউজারনেম *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={pppoeUsername}
                onChange={(e) => setPppoeUsername(e.target.value)}
                placeholder="যেমন: bp@0027"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">গ্রাহকের পূর্ণ নাম *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="যেমন: মোঃ হাসান মাহমুদ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">মোবাইল নম্বর *</label>
              <input
                type="text"
                required
                maxLength={32}
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">এলাকা / জোন *</label>
              <AreaSelectField
                workspaceId={workspaceId}
                value={area}
                onChange={setArea}
                defaultAreas={defaultAreas}
                workspaceAreas={workspaceAreas}
                onAreaAdded={onAreaAdded}
                required
                emptyLabel="এলাকা নির্বাচন করুন..."
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">POP (ঐচ্ছিক)</label>
              <PopSelectField
                workspaceId={workspaceId}
                value={pop}
                onChange={setPop}
                defaultPops={defaultPops}
                workspacePops={workspacePops}
                onPopAdded={onPopAdded}
                allowEmpty
                emptyLabel="POP নির্বাচন করুন (ঐচ্ছিক)..."
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">PPPoE পাসওয়ার্ড</label>
              <input
                type="text"
                maxLength={80}
                value={pppoePassword}
                onChange={(e) => setPppoePassword(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">বিস্তারিত ঠিকানা</label>
              <input
                type="text"
                maxLength={240}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="বাসা নং, রোড নং, ফ্ল্যাট..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">প্যাকেজ *</label>
              <PackageSelectField
                workspaceId={workspaceId}
                value={packageName}
                onChange={handlePackageChange}
                defaultPackages={defaultPackages}
                workspacePackages={packages}
                onPackageAdded={onPackageAdded}
                required
                emptyLabel="প্যাকেজ নির্বাচন করুন..."
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">মাসিক বিল (৳) *</label>
              <input
                type="number"
                required
                min={0}
                value={monthlyBill}
                onChange={(e) => setMonthlyBill(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">মেয়াদ শেষের তারিখ *</label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                ব্যালেন্স / বকেয়া (বকেয়া হলে মাইনাস যেমন: -500)
              </label>
              <input
                type="number"
                required
                value={balance}
                onChange={(e) => setBalance(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">কানেকশন স্ট্যাটাস</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value === 'disabled' ? 'disabled' : 'active')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="active">চালু (Active)</option>
                <option value="disabled">বন্ধ (Disabled)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">নোট / মন্তব্য (ঐচ্ছিক)</label>
            <input
              type="text"
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="গ্রাহক সম্পর্কে কোনো অতিরিক্ত তথ্য বা মন্তব্য..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              বাতিল করুন
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {saving ? 'সংরক্ষণ হচ্ছে...' : editingCustomer ? 'আপডেট করুন' : 'গ্রাহক সেভ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
