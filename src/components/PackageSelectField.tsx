import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { addWorkspacePackage } from '../lib/firestoreService';
import type { PackageItem } from '../types/isp';

interface PackageSelectFieldProps {
  workspaceId: string;
  value: string;
  onChange: (packageName: string, matched?: PackageItem) => void;
  defaultPackages: PackageItem[];
  workspacePackages: PackageItem[];
  onPackageAdded: (pkg: PackageItem) => void;
  required?: boolean;
  disabled?: boolean;
  allowEmpty?: boolean;
  emptyLabel?: string;
  compact?: boolean;
  allowInlineAdd?: boolean;
}

export function PackageSelectField({
  workspaceId,
  value,
  onChange,
  defaultPackages,
  workspacePackages,
  onPackageAdded,
  required = false,
  disabled = false,
  allowEmpty = false,
  emptyLabel = 'প্যাকেজ নির্বাচন করুন...',
  compact = false,
  allowInlineAdd = true,
}: PackageSelectFieldProps) {
  const [addingMode, setAddingMode] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSpeed, setNewSpeed] = useState('');
  const [newPrice, setNewPrice] = useState<number>(500);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const defaultNames = new Set(defaultPackages.map((p) => p.name.toLowerCase()));
  const uniqueCustomPackages = workspacePackages.filter(
    (p) => !defaultNames.has(p.name.toLowerCase())
  );
  const allKnown = [...defaultPackages, ...uniqueCustomPackages];
  const hasUnknownCurrent =
    Boolean(value.trim()) && !allKnown.some((p) => p.name === value.trim());

  async function handleSaveNewPackage() {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('প্যাকেজের নাম লিখুন।');
      return;
    }
    const priceNum = Math.max(1, Number(newPrice) || 0);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError('সঠিক মাসিক বিল লিখুন।');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = await addWorkspacePackage(workspaceId, {
        name: trimmed,
        speed_label: newSpeed.trim() || trimmed,
        monthly_price: priceNum,
      });
      onPackageAdded(saved);
      onChange(saved.name, saved);
      setNewName('');
      setNewSpeed('');
      setNewPrice(500);
      setAddingMode(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'প্যাকেজ যোগ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  }

  const selectClass = compact
    ? 'w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:opacity-60'
    : 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <select
          required={required}
          disabled={disabled || saving}
          value={value}
          onChange={(e) => {
            const nextName = e.target.value;
            const found = allKnown.find((p) => p.name === nextName);
            onChange(nextName, found);
          }}
          className={`${selectClass} min-w-0 flex-1`}
        >
          {(allowEmpty || !value) && <option value="">{emptyLabel}</option>}
          {defaultPackages.length > 0 && (
            <optgroup label="ডিফল্ট প্যাকেজ (অ্যাডমিন)">
              {defaultPackages.map((pkg) => (
                <option key={`def_${pkg.id}`} value={pkg.name}>
                  {pkg.name} (৳{pkg.monthly_price})
                </option>
              ))}
            </optgroup>
          )}
          {uniqueCustomPackages.length > 0 && (
            <optgroup label="নিজস্ব প্যাকেজ (ISP)">
              {uniqueCustomPackages.map((pkg) => (
                <option key={`ws_${pkg.id}`} value={pkg.name}>
                  {pkg.name} (৳{pkg.monthly_price})
                </option>
              ))}
            </optgroup>
          )}
          {hasUnknownCurrent && <option value={value}>{value}</option>}
        </select>

        {allowInlineAdd && !addingMode && (
          <button
            type="button"
            disabled={disabled || saving}
            onClick={() => {
              setError('');
              setAddingMode(true);
            }}
            className={`inline-flex items-center gap-1 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
              compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-2 text-xs'
            }`}
            title="নতুন প্যাকেজ যোগ করুন"
          >
            <Plus className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
            <span>নতুন প্যাকেজ</span>
          </button>
        )}
      </div>

      {allowInlineAdd && addingMode && (
        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <input
              type="text"
              maxLength={80}
              disabled={saving}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="প্যাকেজের নাম (যেমন: 20Mbps)"
              autoFocus
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <input
              type="text"
              maxLength={80}
              disabled={saving}
              value={newSpeed}
              onChange={(e) => setNewSpeed(e.target.value)}
              placeholder="স্পিড (যেমন: 20 Mbps)"
              className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <input
              type="number"
              min={1}
              disabled={saving}
              value={newPrice}
              onChange={(e) => setNewPrice(Number(e.target.value))}
              placeholder="মাসিক বিল (৳)"
              className="px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setAddingMode(false);
                setError('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-md cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>বাতিল</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveNewPackage()}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'প্যাকেজ যোগ করুন'}
            </button>
          </div>
          {error && <p className="text-[11px] text-red-700">{error}</p>}
        </div>
      )}
    </div>
  );
}
