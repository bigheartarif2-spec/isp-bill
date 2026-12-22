import { useEffect, useMemo, useRef, useState } from 'react';
import { Banknote, Receipt, Search, X } from 'lucide-react';
import { formatTaka } from '../lib/api';
import type { Customer } from '../types/isp';

interface SidebarCustomerSearchProps {
  customers: Customer[];
  canCollectBill: boolean;
  canPrintMemo: boolean;
  onSelectCustomer: (customer: Customer) => void;
  onViewAllMatches: (query: string) => void;
  onCollectBill: (customer: Customer) => void;
  onOpenMemo: (customer: Customer) => void;
}

const MAX_RESULTS = 8;

export function SidebarCustomerSearch({
  customers,
  canCollectBill,
  canPrintMemo,
  onSelectCustomer,
  onViewAllMatches,
  onCollectBill,
  onOpenMemo,
}: SidebarCustomerSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = query.trim();
  const normalized = trimmed.toLowerCase();

  const matches = useMemo(() => {
    if (!normalized) return [];
    return customers.filter((c) => {
      return (
        c.full_name.toLowerCase().includes(normalized) ||
        c.customer_code.toLowerCase().includes(normalized) ||
        c.pppoe_username.toLowerCase().includes(normalized) ||
        c.mobile.toLowerCase().includes(normalized) ||
        (c.area || '').toLowerCase().includes(normalized) ||
        (c.pop || '').toLowerCase().includes(normalized) ||
        (c.address || '').toLowerCase().includes(normalized) ||
        (c.package_name || '').toLowerCase().includes(normalized) ||
        (c.notes || '').toLowerCase().includes(normalized)
      );
    });
  }, [customers, normalized]);

  const visibleMatches = useMemo(() => matches.slice(0, MAX_RESULTS), [matches]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [normalized]);

  // Global "/" shortcut to focus the customer search box
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
      setOpen(true);
    }

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Close popover on outside click
  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  function handleSelect(customer: Customer) {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    onSelectCustomer(customer);
  }

  function handleViewAll() {
    if (!trimmed) return;
    setOpen(false);
    inputRef.current?.blur();
    onViewAllMatches(trimmed);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (query) {
        setQuery('');
      } else {
        setOpen(false);
        inputRef.current?.blur();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      if (visibleMatches.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setHighlightIndex((prev) => (prev + 1) % visibleMatches.length);
      return;
    }

    if (e.key === 'ArrowUp') {
      if (visibleMatches.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setHighlightIndex((prev) => (prev - 1 + visibleMatches.length) % visibleMatches.length);
      return;
    }

    if (e.key === 'Enter' && trimmed) {
      e.preventDefault();
      if (visibleMatches.length > 0 && visibleMatches[highlightIndex]) {
        handleSelect(visibleMatches[highlightIndex]);
      } else {
        handleViewAll();
      }
    }
  }

  return (
    <div ref={containerRef} className="relative px-3 pt-3 pb-1 shrink-0 z-30">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 app-sidebar-muted absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="গ্রাহক খুঁজুন..."
          aria-label="গ্রাহক খুঁজুন"
          autoComplete="off"
          className="app-sidebar-search w-full pl-9 pr-9 py-2 text-sm rounded-xl border transition-colors"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="সার্চ মুছুন"
            className="absolute right-2.5 p-0.5 app-sidebar-muted hover:opacity-100 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd className="app-sidebar-search-kbd absolute right-2.5 inline-flex items-center justify-center w-5 h-5 text-[11px] font-mono rounded-md border pointer-events-none select-none">
            /
          </kbd>
        )}
      </div>

      {open && trimmed.length > 0 && (
        <div className="absolute left-3 right-3 lg:right-auto lg:w-[330px] mt-2 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-50 text-slate-900">
          {visibleMatches.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              “<span className="font-semibold text-slate-700">{trimmed}</span>” দিয়ে কোনো গ্রাহক পাওয়া যায়নি।
            </div>
          ) : (
            <>
              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                <span>মিল পাওয়া গ্রাহক</span>
                <span className="font-mono font-semibold tabular-nums">{matches.length} জন</span>
              </div>
              <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {visibleMatches.map((c, idx) => {
                  const isDue = c.balance < 0;
                  const isAdvance = c.balance > 0;
                  const isHighlighted = idx === highlightIndex;
                  return (
                    <li
                      key={c.id}
                      onMouseEnter={() => setHighlightIndex(idx)}
                      className={`px-3 py-2.5 transition-colors cursor-pointer ${
                        isHighlighted ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelect(c)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                c.status === 'active' ? 'bg-emerald-500' : 'bg-red-500'
                              }`}
                            />
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {c.full_name}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5 tabular-nums">
                            {c.customer_code} · {c.pppoe_username} · {c.mobile}
                          </div>
                          <div className="text-[10.5px] text-slate-500 truncate mt-0.5">
                            {c.area}
                            {c.pop ? ` · ${c.pop}` : ''} · {c.package_name}
                          </div>
                        </button>

                        <div className="shrink-0 flex flex-col items-end gap-1">
                          <span
                            className={`text-[11px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded ${
                              isDue
                                ? 'bg-red-50 text-red-700'
                                : isAdvance
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {isDue
                              ? `বকেয়া ${formatTaka(Math.abs(c.balance))}`
                              : isAdvance
                              ? `অগ্রিম ${formatTaka(c.balance)}`
                              : formatTaka(c.monthly_bill)}
                          </span>

                          {(canCollectBill || canPrintMemo) && (
                            <div className="flex items-center gap-1">
                              {canCollectBill && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpen(false);
                                    setQuery('');
                                    onCollectBill(c);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded cursor-pointer"
                                  title="দ্রুত বিল আদায়"
                                >
                                  <Banknote className="w-3 h-3" />
                                  <span>বিল</span>
                                </button>
                              )}
                              {canPrintMemo && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpen(false);
                                    setQuery('');
                                    onOpenMemo(c);
                                  }}
                                  className="inline-flex items-center p-0.5 text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded cursor-pointer"
                                  title="মেমো / POS প্রিন্ট"
                                  aria-label="মেমো প্রিন্ট"
                                >
                                  <Receipt className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {matches.length > MAX_RESULTS && (
                <button
                  type="button"
                  onClick={handleViewAll}
                  className="w-full px-3 py-2 text-center text-xs font-semibold text-blue-700 bg-slate-50 border-t border-slate-200 hover:bg-blue-50 cursor-pointer"
                >
                  সব {matches.length} জন গ্রাহক তালিকায় দেখুন →
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
