import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { formatTaka } from '../lib/api';
import {
  deleteWorkspaceInventoryItem,
  fetchWorkspaceInventory,
  saveWorkspaceInventoryItem,
} from '../lib/firestoreService';
import type { InventoryCategory, InventoryItem, InventoryStatus, UserInfo } from '../types/isp';

interface InventoryViewProps {
  workspaceId: string;
  currentUser: UserInfo;
  canEdit: boolean;
  pops: string[];
  onNotify: (msg: string, isError?: boolean) => void;
}

const INV_CATEGORIES: Array<{ value: InventoryCategory; label: string }> = [
  { value: 'router', label: 'রাউটার' },
  { value: 'onu', label: 'ONU' },
  { value: 'fiber_cable', label: 'ফাইবার কেবল' },
  { value: 'patch_cord', label: 'প্যাচ কর্ড' },
  { value: 'media_converter', label: 'মিডিয়া কনভার্টার' },
  { value: 'splitter', label: 'স্প্লিটার' },
  { value: 'other', label: 'অন্যান্য' },
];

const INV_STATUSES: Array<{ value: InventoryStatus; label: string }> = [
  { value: 'in_stock', label: 'স্টকে আছে' },
  { value: 'assigned', label: 'ব্যবহৃত / হস্তান্তরিত' },
  { value: 'faulty', label: 'নষ্ট / সার্ভিসিং' },
];

const CAT_LABEL = new Map(INV_CATEGORIES.map((c) => [c.value, c.label]));
const STATUS_LABEL = new Map(INV_STATUSES.map((s) => [s.value, s.label]));

export function InventoryView({
  workspaceId,
  currentUser,
  canEdit,
  pops,
  onNotify,
}: InventoryViewProps) {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InventoryCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | InventoryStatus>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('onu');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('পিস');
  const [unitCost, setUnitCost] = useState('0');
  const [assignedTo, setAssignedTo] = useState('');
  const [pop, setPop] = useState('');
  const [status, setStatus] = useState<InventoryStatus>('in_stock');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWorkspaceInventory(workspaceId);
      setItems(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'স্টক তালিকা লোড হয়নি।', true);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, onNotify]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.pop} ${item.assigned_to} ${item.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, categoryFilter, statusFilter]);

  const kpis = useMemo(() => {
    let totalUnits = 0;
    let totalValue = 0;
    let faultyItems = 0;
    for (const i of items) {
      totalUnits += i.quantity;
      totalValue += i.quantity * i.unit_cost;
      if (i.status === 'faulty') faultyItems += i.quantity;
    }
    return {
      rows: items.length,
      totalUnits,
      totalValue,
      faultyItems,
    };
  }, [items]);

  function resetForm() {
    setEditingId(null);
    setName('');
    setCategory('onu');
    setQuantity('1');
    setUnit('পিস');
    setUnitCost('0');
    setAssignedTo('');
    setPop('');
    setStatus('in_stock');
    setNotes('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const msg = await saveWorkspaceInventoryItem(
        workspaceId,
        {
          name,
          category,
          quantity: Number(quantity) || 0,
          unit,
          unit_cost: Number(unitCost) || 0,
          assigned_to: assignedTo,
          pop,
          status,
          notes,
        },
        currentUser,
        editingId || undefined
      );
      onNotify(msg);
      resetForm();
      await loadItems();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'স্টক সংরক্ষণ করা যায়নি।', true);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(item: InventoryItem) {
    setEditingId(item.id);
    setName(item.name);
    setCategory(item.category);
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setUnitCost(String(item.unit_cost));
    setAssignedTo(item.assigned_to);
    setPop(item.pop);
    setStatus(item.status);
    setNotes(item.notes);
  }

  async function handleDelete(item: InventoryItem) {
    try {
      const msg = await deleteWorkspaceInventoryItem(workspaceId, item.id, item.name, currentUser);
      onNotify(msg);
      if (editingId === item.id) resetForm();
      await loadItems();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'আইটেম মুছতে সমস্যা হয়েছে।', true);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">মোট আইটেম ধরন</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {kpis.rows}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">মোট পরিমাণ</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {kpis.totalUnits}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">মোট স্টক মূল্য</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatTaka(kpis.totalValue)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">নষ্ট / সার্ভিসিং</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1">
            {kpis.faultyItems}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {canEdit && (
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-700" />
              <span>{editingId ? 'স্টক সম্পাদনা করুন' : 'নতুন মালামাল যোগ করুন'}</span>
            </h3>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">মালামালের নাম *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="যেমন: TP-Link AX12 বা Huawei ONU"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ক্যাটাগরি</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as InventoryCategory)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {INV_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">অবস্থা</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as InventoryStatus)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {INV_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">পরিমাণ</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">একক</label>
                <input
                  type="text"
                  maxLength={30}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="পিস/মিটার"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">একক দাম (৳)</label>
                <input
                  type="number"
                  min={0}
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">POP / অবস্থান</label>
                <input
                  list="inv-pop-list"
                  type="text"
                  maxLength={80}
                  value={pop}
                  onChange={(e) => setPop(e.target.value)}
                  placeholder="যেমন: মেইন POP"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <datalist id="inv-pop-list">
                  {pops.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">কার কাছে আছে</label>
                <input
                  type="text"
                  maxLength={120}
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="স্টাফ বা গ্রাহক"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">মন্তব্য</label>
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="সিরিয়াল নম্বর বা বিবরণ"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{saving ? 'সেভ হচ্ছে...' : editingId ? 'আপডেট করুন' : 'স্টকে যুক্ত করুন'}</span>
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  বাতিল
                </button>
              )}
            </div>
          </form>
        )}

        <div
          className={`${
            canEdit ? 'lg:col-span-8' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl overflow-hidden`}
        >
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="নাম, POP বা দায়িত্বপ্রাপ্ত ব্যক্তির নাম খুঁজুন..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | InventoryCategory)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">সব ক্যাটাগরি</option>
              {INV_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | InventoryStatus)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">সব অবস্থা</option>
              {INV_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">মালামাল</th>
                  <th className="py-2.5 px-4 font-semibold">POP / কার কাছে</th>
                  <th className="py-2.5 px-4 font-semibold text-right">পরিমাণ</th>
                  <th className="py-2.5 px-4 font-semibold text-right">মোট মূল্য</th>
                  <th className="py-2.5 px-4 font-semibold">অবস্থা</th>
                  {canEdit && <th className="py-2.5 px-4 font-semibold text-right">অ্যাকশন</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr>
                    <td colSpan={canEdit ? 6 : 5} className="py-8 text-center text-xs text-slate-500">
                      স্টক তালিকা লোড হচ্ছে...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 6 : 5} className="py-10 text-center text-xs text-slate-500">
                      কোনো মালামাল পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 text-xs">{item.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {CAT_LABEL.get(item.category) || item.category}
                          {item.notes ? ` · ${item.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">
                        <div>{item.pop || '-'}</div>
                        {item.assigned_to && (
                          <div className="text-[11px] text-slate-500">{item.assigned_to}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {item.unit_cost > 0 ? formatTaka(item.quantity * item.unit_cost) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            item.status === 'in_stock'
                              ? 'text-emerald-700'
                              : item.status === 'faulty'
                              ? 'text-red-600'
                              : 'text-blue-700'
                          }`}
                        >
                          {STATUS_LABEL.get(item.status)}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            aria-label="সম্পাদনা"
                            className="p-1.5 text-slate-500 hover:text-blue-700 rounded hover:bg-blue-50 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            aria-label="মুছুন"
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer ml-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
