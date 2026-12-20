import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { addWorkspaceArea } from '../lib/firestoreService';
import type { AreaItem } from '../types/isp';

interface AreaSelectFieldProps {
  workspaceId: string;
  value: string;
  onChange: (value: string) => void;
  defaultAreas: AreaItem[];
  workspaceAreas: AreaItem[];
  onAreaAdded: (area: AreaItem) => void;
  required?: boolean;
  disabled?: boolean;
  allowEmpty?: boolean;
  emptyLabel?: string;
  placeholder?: string;
  compact?: boolean;
  allowInlineAdd?: boolean;
}

export function AreaSelectField({
  workspaceId,
  value,
  onChange,
  defaultAreas,
  workspaceAreas,
  onAreaAdded,
  required = false,
  disabled = false,
  allowEmpty = false,
  emptyLabel = 'এলাকা নির্বাচন করুন...',
  placeholder = 'নতুন এলাকার নাম লিখুন',
  compact = false,
  allowInlineAdd = true,
}: AreaSelectFieldProps) {
  const [addingMode, setAddingMode] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const defaultNames = new Set(defaultAreas.map((a) => a.name.toLowerCase()));
  const uniqueCustomAreas = workspaceAreas.filter(
    (a) => !defaultNames.has(a.name.toLowerCase())
  );

  const knownNames = new Set([
    ...defaultAreas.map((a) => a.name),
    ...uniqueCustomAreas.map((a) => a.name),
  ]);
  const hasUnknownCurrent = Boolean(value.trim()) && !knownNames.has(value.trim());

  async function handleSaveNewArea() {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('এলাকার নাম লিখুন।');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = await addWorkspaceArea(workspaceId, trimmed);
      onAreaAdded(saved);
      onChange(saved.name);
      setNewName('');
      setAddingMode(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'এলাকা যোগ করা যায়নি।');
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
          onChange={(e) => onChange(e.target.value)}
          className={`${selectClass} min-w-0 flex-1`}
        >
          {(allowEmpty || !value) && (
            <option value="">{emptyLabel}</option>
          )}
          {defaultAreas.length > 0 && (
            <optgroup label="ডিফল্ট এলাকা (অ্যাডমিন)">
              {defaultAreas.map((area) => (
                <option key={`def_${area.id}`} value={area.name}>
                  {area.name}
                </option>
              ))}
            </optgroup>
          )}
          {uniqueCustomAreas.length > 0 && (
            <optgroup label="নিজস্ব এলাকা (ISP)">
              {uniqueCustomAreas.map((area) => (
                <option key={`ws_${area.id}`} value={area.name}>
                  {area.name}
                </option>
              ))}
            </optgroup>
          )}
          {hasUnknownCurrent && (
            <option value={value}>{value}</option>
          )}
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
            title="নতুন এলাকা যোগ করুন"
          >
            <Plus className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
            <span>নতুন এলাকা</span>
          </button>
        )}
      </div>

      {allowInlineAdd && addingMode && (
        <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={80}
              disabled={saving}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveNewArea();
                } else if (e.key === 'Escape') {
                  setAddingMode(false);
                  setError('');
                }
              }}
              placeholder={placeholder}
              autoFocus
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveNewArea()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'যোগ করুন'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setAddingMode(false);
                setError('');
              }}
              aria-label="বাতিল করুন"
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded-md hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {error && <p className="text-[11px] text-red-700">{error}</p>}
        </div>
      )}
    </div>
  );
}
