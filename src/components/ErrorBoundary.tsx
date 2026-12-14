import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    detail: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = 'অ্যাপ্লিকেশন চালানোর সময় একটি অপ্রত্যাশিত ত্রুটি হয়েছে।';
    let detail = error.message || '';

    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.toLowerCase().includes('permission')) {
          readable = 'আপনার অ্যাকাউন্টে এই তথ্য দেখার বা পরিবর্তন করার অনুমতি নেই।';
        } else if (parsed.error.toLowerCase().includes('quota')) {
          readable = 'আজকের ফ্রি ডাটাবেস কোটা পূর্ণ হয়েছে। আগামীকাল আবার চেষ্টা করুন।';
        } else {
          readable = parsed.error;
        }
        detail = [parsed.operationType, parsed.path].filter(Boolean).join(' · ');
      }
    } catch {
      if (error.message) {
        readable = error.message;
      }
    }

    return {
      hasError: true,
      message: readable,
      detail,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught UI Error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">সিস্টেমে সমস্যা হয়েছে</h2>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed break-words">
                  {this.state.message}
                </p>
                {this.state.detail && (
                  <p className="text-[11px] font-mono text-slate-400 mt-2 break-all">
                    {this.state.detail}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>পেইজ রিলোড করুন</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
