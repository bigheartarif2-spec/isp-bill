import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Building2, Clock, LogOut, Receipt, User as UserIcon } from 'lucide-react';
import { createNewWorkspaceForCurrentUser } from '../lib/firestoreService';
import { googleDriveSignOut, signInWithGoogleApp } from '../lib/googleDrive';
import type { UserInfo } from '../types/isp';

interface AuthScreenProps {
  pendingFirebaseUser: User | null;
  needsWorkspaceInfo: {
    autoApproveWorkspaces: boolean;
    email: string;
    suggestedName: string;
  } | null;
  blockedNotice: {
    status: 'pending' | 'rejected' | 'suspended';
    message: string;
    workspaceName?: string;
    identity?: string;
  } | null;
  onAuthenticated: (user: UserInfo) => void;
  onWorkspaceSubmittedPending: (notice: {
    status: 'pending' | 'rejected' | 'suspended';
    message: string;
    workspaceName?: string;
    identity?: string;
  }) => void;
  onSignedOutReset: () => void;
}

export function AuthScreen({
  pendingFirebaseUser,
  needsWorkspaceInfo,
  blockedNotice,
  onAuthenticated,
  onWorkspaceSubmittedPending,
  onSignedOutReset,
}: AuthScreenProps) {
  const [companyName, setCompanyName] = useState('');
  const [fullName, setFullName] = useState(() => needsWorkspaceInfo?.suggestedName || '');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [error, setError] = useState('');

  async function handleGoogleLogin() {
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithGoogleApp();
      // onAuthStateChanged in App.tsx automatically runs bootstrapSignedInUser
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google লগইন ব্যর্থ হয়েছে।');
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleCreateWorkspace(e: FormEvent) {
    e.preventDefault();
    if (!pendingFirebaseUser) return;
    setError('');
    setCreatingWorkspace(true);
    try {
      const res = await createNewWorkspaceForCurrentUser({
        firebaseUser: pendingFirebaseUser,
        companyName: companyName.trim(),
        fullName: fullName.trim() || needsWorkspaceInfo?.suggestedName || 'ISP Owner',
      });
      if (res.approved && res.user) {
        onAuthenticated(res.user);
      } else {
        onWorkspaceSubmittedPending({
          status: 'pending',
          message:
            'আপনার ISP ওয়ার্কস্পেস আবেদন জমা হয়েছে। সুপার অ্যাডমিন অনুমোদন দিলে লগইন করতে পারবেন।',
          workspaceName: res.workspaceName,
          identity: pendingFirebaseUser.email || undefined,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ওয়ার্কস্পেস তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setCreatingWorkspace(false);
    }
  }

  async function handleSwitchGoogleAccount() {
    setError('');
    await googleDriveSignOut();
    onSignedOutReset();
  }

  const showOnboardingForm = Boolean(pendingFirebaseUser && needsWorkspaceInfo && !blockedNotice);

  return (
    <div className="min-h-screen app-shell flex items-center justify-center p-4 lg:p-8">
      <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 auth-hero-panel text-slate-100 p-10 lg:p-12 flex items-center justify-center min-h-[260px] lg:min-h-[540px]">
          <div className="w-full max-w-xs text-center lg:text-left space-y-5">
            <div className="inline-flex w-14 h-14 rounded-2xl bg-blue-600/20 border border-white/15 items-center justify-center auth-hero-accent">
              <Receipt className="w-7 h-7" />
            </div>

            <div className="space-y-2.5">
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08]">
                NetBill Pro
              </h1>
              <div className="flex items-center justify-center lg:justify-start gap-2.5">
                <span className="h-0.5 w-7 bg-blue-400 rounded-full shrink-0" />
                <p className="font-display text-lg sm:text-xl font-semibold tracking-wide auth-hero-accent whitespace-nowrap">
                  isp billing <span className="text-white/90 font-bold tracking-wider">BY ARIF</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 p-8 lg:p-12 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto space-y-5">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">
                {showOnboardingForm ? 'নতুন ISP ওয়ার্কস্পেস তৈরি করুন' : 'ISP ওয়ার্কস্পেস লগইন'}
              </h2>
              <p className="text-sm text-slate-600">
                {showOnboardingForm
                  ? needsWorkspaceInfo?.autoApproveWorkspaces
                    ? 'আপনার নিজস্ব ISP প্রতিষ্ঠানের নাম দিয়ে সম্পূর্ণ আলাদা ক্লাউড ওয়ার্কস্পেস শুরু করুন।'
                    : 'আপনার ISP প্রতিষ্ঠানের জন্য আবেদন করুন। সুপার অ্যাডমিন অনুমোদন দিলে ড্যাশবোর্ডে প্রবেশ করতে পারবেন।'
                  : 'আপনার ISP মালিক অথবা বিল কালেক্টর Google অ্যাকাউন্ট দিয়ে নিরাপদে ওয়ার্কস্পেসে প্রবেশ করুন।'}
              </p>
            </div>

            {blockedNotice && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-2 ${
                  blockedNotice.status === 'pending'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    {blockedNotice.status === 'pending'
                      ? 'সুপার অ্যাডমিনের অনুমোদনের অপেক্ষায়'
                      : 'অ্যাক্সেস অনুমোদিত নয়'}
                  </span>
                </div>
                <p className="leading-relaxed">{blockedNotice.message}</p>
                {(blockedNotice.workspaceName || blockedNotice.identity) && (
                  <div className="pt-1 font-mono text-[11px] opacity-85">
                    {blockedNotice.workspaceName && <span>প্রতিষ্ঠান: {blockedNotice.workspaceName}</span>}
                    {blockedNotice.workspaceName && blockedNotice.identity && <span> · </span>}
                    {blockedNotice.identity && <span>অ্যাকাউন্ট: {blockedNotice.identity}</span>}
                  </div>
                )}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSwitchGoogleAccount()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>অন্য Google অ্যাকাউন্ট ব্যবহার করুন</span>
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}

            {showOnboardingForm && needsWorkspaceInfo ? (
              <form onSubmit={handleCreateWorkspace} className="space-y-4">
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center justify-between gap-2">
                  <span className="font-mono truncate">{needsWorkspaceInfo.email}</span>
                  <button
                    type="button"
                    onClick={() => void handleSwitchGoogleAccount()}
                    className="text-blue-700 hover:underline font-semibold shrink-0 cursor-pointer"
                  >
                    পরিবর্তন
                  </button>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    ISP প্রতিষ্ঠানের নাম *
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="যেমন: পদ্মা ফাইবার নেটওয়ার্ক"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">আপনার পূর্ণ নাম *</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="যেমন: মোঃ আরিফুর রহমান"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={creatingWorkspace}
                  className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {creatingWorkspace
                    ? 'তৈরি হচ্ছে...'
                    : needsWorkspaceInfo.autoApproveWorkspaces
                    ? 'ISP ওয়ার্কস্পেস তৈরি ও প্রবেশ করুন'
                    : 'অনুমোদনের জন্য আবেদন পাঠান'}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <button
                  type="button"
                  disabled={googleLoading}
                  onClick={() => void handleGoogleLogin()}
                  className="gsi-material-button w-full"
                >
                  <div className="gsi-material-button-state" />
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {googleLoading ? 'Google যাচাই হচ্ছে...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

                <p className="text-xs text-slate-500 leading-relaxed">
                  সব গ্রাহক, বিল ও পেমেন্ট তথ্য নিরাপদ Firebase ক্লাউড ডেটাবেসে সংরক্ষিত থাকে। আপনার ISP-র বিল কালেক্টর বা স্টাফরা তাদের নির্ধারিত Google ইমেইল দিয়ে লগইন করতে পারবেন।
                </p>
              </div>
            )}

            <div className="pt-4 mt-2 border-t border-slate-200 text-center text-[11px] text-slate-500">
              Software by <span className="font-semibold text-slate-700">AR enterprise</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
