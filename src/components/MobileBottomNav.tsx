import { Banknote, BarChart3, LayoutDashboard, Users } from 'lucide-react';

export type MobileNavTab = 'dashboard' | 'customers' | 'payments' | 'collection_report' | 'reports';

interface MobileBottomNavProps {
  activeTab: string;
  showDashboard: boolean;
  showCustomers: boolean;
  showPayments: boolean;
  showReport: boolean;
  reportTabId: 'collection_report' | 'reports';
  onSelect: (tab: MobileNavTab) => void;
}

export function MobileBottomNav({
  activeTab,
  showDashboard,
  showCustomers,
  showPayments,
  showReport,
  reportTabId,
  onSelect,
}: MobileBottomNavProps) {
  const items: Array<{ id: MobileNavTab; label: string; icon: typeof LayoutDashboard }> = [
    ...(showDashboard
      ? [{ id: 'dashboard' as MobileNavTab, label: 'ড্যাশবোর্ড', icon: LayoutDashboard }]
      : []),
    ...(showCustomers ? [{ id: 'customers' as MobileNavTab, label: 'গ্রাহক', icon: Users }] : []),
    ...(showPayments
      ? [{ id: 'payments' as MobileNavTab, label: 'বিল ও আদায়', icon: Banknote }]
      : []),
    ...(showReport
      ? [{ id: reportTabId as MobileNavTab, label: 'রিপোর্ট', icon: BarChart3 }]
      : []),
  ];

  if (items.length === 0) return null;

  return (
    <nav
      aria-label="মোবাইল দ্রুত মেনু"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 pt-1.5 pb-[calc(env(safe-area-inset-bottom)+6px)] no-print"
    >
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab === item.id ||
            (item.id === reportTabId && (activeTab === 'collection_report' || activeTab === 'reports'));
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer min-h-[44px] ${
                isActive
                  ? 'text-blue-700 bg-blue-50/80'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4.5 h-4.5 shrink-0" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
