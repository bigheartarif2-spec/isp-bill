import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { fetchWorkspaceActivityLogs } from '../lib/firestoreService';
import type { ActivityLogAction, ActivityLogItem } from '../types/isp';

interface ActivityLogViewProps {
  workspaceId: string;
  onNotify: (msg: string, isError?: boolean) => void;
}

const ACTION_LABELS: Record<ActivityLogAction, string> = {
  bill_collect: 'বিল আদায়',
  bill_generate: 'মাসিক বিল জেনারেট',
  due_recharge: 'DUE রিচার্জ',
  payment_update: 'পেমেন্ট এডিট',
  payment_delete: 'পেমেন্ট মোছা',
  customer_create: 'নতুন গ্রাহক',
  customer_update: 'গ্রাহক আপডেট',
  customer_delete: 'গ্রাহক মোছা',
  expense_create: 'খরচ যোগ',
  expense_update: 'খরচ আপডেট',
  expense_delete: 'খরচ মোছা',
  inventory_create: 'স্টক যোগ',
  inventory_update: 'স্টক আপডেট',
  inventory_delete: 'স্টক মোছা',
};

const ROLE_LABELS: Record<ActivityLogItem['actor_role'], string> = {
  super_admin: 'সুপার অ্যাডমিন',
  owner: 'মালিক',
  staff: 'স্টাফ',
};

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function ActivityLogView({ workspaceId, onNotify }: ActivityLogViewProps) {
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | ActivityLogAction>('all');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWorkspaceActivityLogs(workspaceId);
      setLogs(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'অ্যাক্টিভিটি লগ লোড হয়নি।', true);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, onNotify]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (q) {
        const hay = `${log.summary} ${log.actor_name} ${log.target_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, search, actionFilter]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ব্যবহারকারী, গ্রাহক বা বিবরণ খুঁজুন..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as 'all' | ActivityLogAction)}
          className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">সব কাজ</option>
          {(Object.keys(ACTION_LABELS) as ActivityLogAction[]).map((k) => (
            <option key={k} value={k}>
              {ACTION_LABELS[k]}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadLogs()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>রিফ্রেশ</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <th className="py-2.5 px-4 font-semibold">সময়</th>
              <th className="py-2.5 px-4 font-semibold">কাজ</th>
              <th className="py-2.5 px-4 font-semibold">বিস্তারিত</th>
              <th className="py-2.5 px-4 font-semibold">করেছেন</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading ? (
              <tr>
                <td colSpan={4} className="py-10 text-center text-xs text-slate-500">
                  ইতিহাস লোড হচ্ছে...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-12 text-center text-xs text-slate-500">
                  এখনো কোনো কার্যক্রমের ইতিহাস পাওয়া যায়নি।
                </td>
              </tr>
            ) : (
              filtered.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {formatDateTime(log.created_at)}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-semibold text-slate-800 whitespace-nowrap">
                    {ACTION_LABELS[log.action] || log.action}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{log.summary}</td>
                  <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                    <div className="font-medium text-slate-900">{log.actor_name}</div>
                    <div className="text-[11px] text-slate-500">{ROLE_LABELS[log.actor_role]}</div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
