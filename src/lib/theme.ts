export type AppThemeId =
  | 'royal-blue'
  | 'emerald-fiber'
  | 'indigo-slate'
  | 'teal-ocean'
  | 'amber-carbon'
  | 'midnight-dark';

export interface AppThemeOption {
  id: AppThemeId;
  name: string;
  subtitle: string;
  swatchBg: string;
  swatchSidebar: string;
  swatchAccent: string;
  isDark: boolean;
}

export const APP_THEMES: AppThemeOption[] = [
  {
    id: 'royal-blue',
    name: 'রয়্যাল ব্লু (ডিফল্ট)',
    subtitle: 'পরিচ্ছন্ন সাদা ও নীল',
    swatchBg: '#f8fafc',
    swatchSidebar: '#ffffff',
    swatchAccent: '#1d4ed8',
    isDark: false,
  },
  {
    id: 'emerald-fiber',
    name: 'এমেরাল্ড ফাইবার',
    subtitle: 'সবুজ ও ফ্রেশ লুক',
    swatchBg: '#f2f9f6',
    swatchSidebar: '#ffffff',
    swatchAccent: '#047857',
    isDark: false,
  },
  {
    id: 'indigo-slate',
    name: 'ইন্ডিগো প্রো',
    subtitle: 'ডার্ক ইন্ডিগো সাইডবার',
    swatchBg: '#f5f6ff',
    swatchSidebar: '#1e1b4b',
    swatchAccent: '#4338ca',
    isDark: false,
  },
  {
    id: 'teal-ocean',
    name: 'টিল ওশান',
    subtitle: 'ডিপ টিল সাইডবার',
    swatchBg: '#f2fbfb',
    swatchSidebar: '#134e4a',
    swatchAccent: '#0f766e',
    isDark: false,
  },
  {
    id: 'amber-carbon',
    name: 'অ্যাম্বার কার্বন',
    subtitle: 'কার্বন ব্ল্যাক ও গোল্ড',
    swatchBg: '#f7f6f3',
    swatchSidebar: '#18181b',
    swatchAccent: '#b45309',
    isDark: false,
  },
  {
    id: 'midnight-dark',
    name: 'মিডনাইট ডার্ক',
    subtitle: 'চোখ-বান্ধব ডার্ক মোড',
    swatchBg: '#0b1120',
    swatchSidebar: '#0f172a',
    swatchAccent: '#2563eb',
    isDark: true,
  },
];

const STORAGE_KEY = 'netbill_app_theme';

export function isValidThemeId(value: string | null | undefined): value is AppThemeId {
  return APP_THEMES.some((t) => t.id === value);
}

export function getStoredThemeId(): AppThemeId {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (isValidThemeId(raw)) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'royal-blue';
}

export function applyTheme(themeId: AppThemeId): AppThemeId {
  const validId: AppThemeId = isValidThemeId(themeId) ? themeId : 'royal-blue';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', validId);
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, validId);
  } catch {
    // ignore storage errors
  }
  return validId;
}

export function initTheme(): AppThemeId {
  return applyTheme(getStoredThemeId());
}
