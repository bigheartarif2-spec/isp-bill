import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Printer, Trash2, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { formatTaka } from '../lib/api';
import {
  deleteWorkspaceExpense,
  fetchWorkspaceExpenses,
  saveWorkspaceExpense,
} from '../lib/firestoreService';
import type { ExpenseCategory, ExpenseItem, Payment, UserInfo } from '../types/isp';

interface ExpensesViewProps {
  workspaceId: string;
  currentUser: UserInfo;
  allPayments: Payment[];
  today: string;
  onNotify: (msg: string, isError?: boolean) => void;
}

const EXPENSE_CATEGORIES: Array<{ value: ExpenseCategory; label: string }> = [
  { value: 'bandwidth', label: 'আপস্ট্রিম ব্যান্ডউইথ বিল' },
  { value: 'salary', label: 'স্টাফ বেতন' },
  { value: 'fiber_onu', label: 'ফাইবার / ONU খরচ' },
  { value: 'rent', label: 'অফিস / POP ভাড়া' },
  { value: 'electricity', label: 'বিদ্যুৎ বিল' },
  { value: 'other', label: 'অন্যান্য খরচ' },
];

const CATEGORY_LABEL = new Map(EXPENSE_CATEGORIES.map((c) => [c.value, c.label]));

export function ExpensesView({
  workspaceId,
  currentUser,
  allPayments,
  today,
  onNotify,
}: ExpensesViewProps) {
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('bandwidth');
  const [amount, setAmount] = useState<string>('');
  const [expenseDate, setExpenseDate] = useState(today);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWorkspaceExpenses(workspaceId);
      setExpenses(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'খরচের তালিকা লোড হয়নি।', true);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, onNotify]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const monthExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (selectedMonth && e.month_key !== selectedMonth) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      return true;
    });
  }, [expenses, selectedMonth, categoryFilter]);

  const monthTotalExpense = useMemo(
    () =>
      expenses
        .filter((e) => !selectedMonth || e.month_key === selectedMonth)
        .reduce((sum, e) => sum + e.amount, 0),
    [expenses, selectedMonth]
  );

  const monthIncome = useMemo(
    () =>
      allPayments
        .filter((p) => !selectedMonth || p.paid_at.startsWith(selectedMonth))
        .reduce((sum, p) => sum + p.amount, 0),
    [allPayments, selectedMonth]
  );

  const netProfit = monthIncome - monthTotalExpense;

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setCategory('bandwidth');
    setAmount('');
    setExpenseDate(today);
    setNote('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const msg = await saveWorkspaceExpense(
        workspaceId,
        {
          title,
          category,
          amount: Number(amount),
          expense_date: expenseDate,
          note,
        },
        currentUser,
        editingId || undefined
      );
      onNotify(msg);
      resetForm();
      await loadExpenses();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'খরচ সংরক্ষণ করা যায়নি।', true);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(item: ExpenseItem) {
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setAmount(String(item.amount));
    setExpenseDate(item.expense_date);
    setNote(item.note);
  }

  async function handleDelete(item: ExpenseItem) {
    try {
      const msg = await deleteWorkspaceExpense(workspaceId, item.id, item.title, currentUser);
      onNotify(msg);
      if (editingId === item.id) resetForm();
      await loadExpenses();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'খরচ মুছতে সমস্যা হয়েছে।', true);
    }
  }

  return (
    <div className="space-y-6">
      {/* Month selector + Profit/Loss KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-700">মাস:</label>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">সব খরচের খাত</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>প্রিন্ট হিসাব</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between">
          <div>
            <div className="text-xs text-slate-500">মাসিক বিল আদায় (আয়)</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatTaka(monthIncome)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{selectedMonth}</div>
          </div>
          <TrendingUp className="w-5 h-5 text-emerald-600" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between">
          <div>
            <div className="text-xs text-slate-500">মোট খরচ</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1">
              {formatTaka(monthTotalExpense)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{selectedMonth}</div>
          </div>
          <TrendingDown className="w-5 h-5 text-red-500" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between">
          <div>
            <div className="text-xs text-slate-500">নিট লাভ / ক্ষতি</div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                netProfit >= 0 ? 'text-blue-700' : 'text-red-700'
              }`}
            >
              {netProfit >= 0 ? formatTaka(netProfit) : `-${formatTaka(Math.abs(netProfit))}`}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {netProfit >= 0 ? 'লাভজনক মাস' : 'লোকসান হয়েছে'}
            </div>
          </div>
          <Wallet className="w-5 h-5 text-blue-600" />
        </div>
      </div>

      {/* Add / Edit Form + List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 print:hidden"
        >
          <h3 className="text-sm font-bold text-slate-900">
            {editingId ? 'খরচ সম্পাদনা করুন' : 'নতুন খরচ যোগ করুন'}
          </h3>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">খরচের বিবরণ *</label>
            <input
              type="text"
              required
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="যেমন: মেইন আপস্ট্রিম ব্যান্ডউইথ"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">খাত *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">পরিমাণ (৳) *</label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">তারিখ *</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">মন্তব্য (ঐচ্ছিক)</label>
            <input
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ভাউচার বা অতিরিক্ত নোট"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'সেভ হচ্ছে...' : editingId ? 'আপডেট করুন' : 'খরচ যুক্ত করুন'}</span>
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

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">খরচের তালিকা ({selectedMonth})</h3>
            <span className="text-xs font-mono text-slate-500">{monthExpenses.length} টি এন্ট্রি</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">তারিখ</th>
                  <th className="py-2.5 px-4 font-semibold">বিবরণ</th>
                  <th className="py-2.5 px-4 font-semibold">খাত</th>
                  <th className="py-2.5 px-4 font-semibold text-right">পরিমাণ</th>
                  <th className="py-2.5 px-4 font-semibold text-right print:hidden">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                      লোড হচ্ছে...
                    </td>
                  </tr>
                ) : monthExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                      এই মাসে এখনো কোনো খরচ যুক্ত করা হয়নি।
                    </td>
                  </tr>
                ) : (
                  monthExpenses.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {item.expense_date}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 text-xs">{item.title}</div>
                        {item.note && <div className="text-[11px] text-slate-500">{item.note}</div>}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {CATEGORY_LABEL.get(item.category) || item.category}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-red-600 whitespace-nowrap">
                        {formatTaka(item.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap print:hidden">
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
