import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Cloud,
  CloudCheck,
  CloudUpload,
  Database,
  Download,
  FileText,
  HardDriveDownload,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  exportWorkspaceBackup,
  restoreWorkspaceBackup,
  type BackupSnapshot,
} from '../lib/firestoreService';
import type { UserInfo } from '../types/isp';
import { SpreadsheetImportModal } from './SpreadsheetImportModal';
import {
  autoSyncDailyBackupToDriveIfNeeded,
  deleteBackupFromDrive,
  disconnectGoogleDrive,
  downloadBackupFromDrive,
  getCachedGoogleToken,
  googleDriveSignIn,
  initGoogleDriveAuth,
  listBackupFilesFromDrive,
  uploadBackupToDrive,
  type DriveBackupFile,
} from '../lib/googleDrive';

interface BackupViewProps {
  today: string;
  workspaceId: string;
  workspaceName: string;
  customerCount?: number;
  userRole: UserInfo['role'];
  onRestored: () => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function BackupView({
  today,
  workspaceId,
  workspaceName,
  customerCount = 0,
  userRole,
  onRestored,
  onNotify,
}: BackupViewProps) {
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(() => getCachedGoogleToken());
  const [signingIn, setSigningIn] = useState(false);

  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [downloadingLocal, setDownloadingLocal] = useState(false);
  const [preparingRestore, setPreparingRestore] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [deletingFile, setDeletingFile] = useState(false);
  const [pdfImportOpen, setPdfImportOpen] = useState(false);

  const [pendingRestore, setPendingRestore] = useState<{
    sourceName: string;
    snapshot: BackupSnapshot;
  } | null>(null);
  const [pendingDeleteDriveFile, setPendingDeleteDriveFile] = useState<DriveBackupFile | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDriveBackups = useCallback(
    async (activeToken: string) => {
      setLoadingFiles(true);
      try {
        const files = await listBackupFilesFromDrive(activeToken);
        setDriveFiles(files);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Drive তালিকা লোড হয়নি।';
        if (msg.includes('401')) {
          disconnectGoogleDrive();
          setDriveToken(null);
          onNotify('Google Drive সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে পুনরায় সংযুক্ত করুন।', true);
        } else {
          onNotify(msg, true);
        }
      } finally {
        setLoadingFiles(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (user, accessToken) => {
        setGoogleUser(user);
        setDriveToken(accessToken);
        void fetchDriveBackups(accessToken);
      },
      (user) => {
        setGoogleUser(user);
        setDriveToken(null);
        setDriveFiles([]);
      }
    );
    return () => unsub();
  }, [fetchDriveBackups]);

  async function handleGoogleSignIn() {
    setSigningIn(true);
    try {
      const { user, accessToken } = await googleDriveSignIn();
      setGoogleUser(user);
      setDriveToken(accessToken);

      const autoRes = await autoSyncDailyBackupToDriveIfNeeded(
        () => exportWorkspaceBackup(workspaceId),
        today,
        workspaceId
      );
      if (autoRes.uploaded) {
        onNotify(
          `Google Drive সংযুক্ত হয়েছে এবং আজকের অটো-ব্যাকআপ (${autoRes.filename}) Drive-এ আপলোড হয়েছে।`
        );
      } else {
        onNotify(`Google Drive সংযুক্ত হয়েছে (${user.email || user.displayName})।`);
      }

      if (accessToken) {
        await fetchDriveBackups(accessToken);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Google Drive সংযুক্ত করা যায়নি।', true);
    } finally {
      setSigningIn(false);
    }
  }

  function handleDisconnectDrive() {
    disconnectGoogleDrive();
    setDriveToken(null);
    setDriveFiles([]);
    onNotify('Google Drive সংযোগ বিচ্ছিন্ন করা হয়েছে (আপনার অ্যাপ লগইন সচল আছে)।');
  }

  async function handleBackupToDrive() {
    if (!driveToken) {
      onNotify('প্রথমে "Google Drive সংযুক্ত করুন" বাটনে ক্লিক করুন।', true);
      return;
    }
    setUploadingDrive(true);
    try {
      const snapshot = await exportWorkspaceBackup(workspaceId);
      const timeStamp = new Date().toISOString().slice(11, 19).replace(/:/g, '-');
      const filename = `netbill-backup-${today}_${timeStamp}.json`;
      await uploadBackupToDrive(driveToken, filename, snapshot);
      onNotify(`Google Drive-এ ব্যাকআপ সফল হয়েছে (${filename})।`);
      await fetchDriveBackups(driveToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive ব্যাকআপ ব্যর্থ হয়েছে।';
      if (msg.includes('401')) {
        disconnectGoogleDrive();
        setDriveToken(null);
      }
      onNotify(msg, true);
    } finally {
      setUploadingDrive(false);
    }
  }

  async function handleDownloadLocalJson() {
    setDownloadingLocal(true);
    try {
      const snapshot = await exportWorkspaceBackup(workspaceId);
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `netbill-backup-${today}.json`;
      link.click();
      URL.revokeObjectURL(url);
      onNotify(`কম্পিউটারে ব্যাকআপ সেভ হয়েছে (netbill-backup-${today}.json)।`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে।', true);
    } finally {
      setDownloadingLocal(false);
    }
  }

  async function handlePrepareDriveRestore(file: DriveBackupFile) {
    if (!driveToken) return;
    setPreparingRestore(true);
    try {
      const data = (await downloadBackupFromDrive(driveToken, file.id)) as BackupSnapshot;
      if (!data || !Array.isArray(data.customers) || !Array.isArray(data.packages) || !Array.isArray(data.payments)) {
        throw new Error('নির্বাচিত ফাইলটি সঠিক NetBill Pro ব্যাকআপ নয়।');
      }
      setPendingRestore({ sourceName: file.name, snapshot: data });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ব্যাকআপ ফাইল পড়া যায়নি।', true);
    } finally {
      setPreparingRestore(false);
    }
  }

  async function handleDownloadDriveFileToPc(file: DriveBackupFile) {
    if (!driveToken) return;
    try {
      const data = await downloadBackupFromDrive(driveToken, file.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ফাইল ডাউনলোড ব্যর্থ হয়েছে।', true);
    }
  }

  function handleLocalFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as BackupSnapshot;
        if (!parsed || !Array.isArray(parsed.customers) || !Array.isArray(parsed.packages) || !Array.isArray(parsed.payments)) {
          throw new Error('অবৈধ ব্যাকআপ ফাইল।');
        }
        setPendingRestore({ sourceName: file.name, snapshot: parsed });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'JSON ফাইল পড়া যায়নি।', true);
      }
    };
    reader.readAsText(file);
  }

  async function handleConfirmRestore() {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      const message = await restoreWorkspaceBackup(workspaceId, pendingRestore.snapshot);
      setPendingRestore(null);
      onNotify(message);
      await onRestored();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'রিস্টোর ব্যর্থ হয়েছে।', true);
    } finally {
      setRestoring(false);
    }
  }

  async function handleConfirmDeleteDriveFile() {
    if (!pendingDeleteDriveFile || !driveToken) return;
    setDeletingFile(true);
    try {
      await deleteBackupFromDrive(driveToken, pendingDeleteDriveFile.id);
      onNotify(`Google Drive থেকে "${pendingDeleteDriveFile.name}" মুছে ফেলা হয়েছে।`);
      setPendingDeleteDriveFile(null);
      await fetchDriveBackups(driveToken);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ফাইল মুছতে সমস্যা হয়েছে।', true);
    } finally {
      setDeletingFile(false);
    }
  }

  const isSuperAdmin = userRole === 'super_admin';

  return (
    <div className="space-y-6">
      {/* Super Admin only: Firebase Cloud Status + Excel/CSV Import */}
      {isSuperAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <CloudCheck className="w-5 h-5 text-emerald-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Firebase লাইভ ক্লাউড ডেটাবেস সক্রিয় রয়েছে
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                আপনার সকল গ্রাহক, প্যাকেজ ও পেমেন্ট হিসাব সরাসরি Google Firebase Cloud Firestore-এ স্থায়ীভাবে সংরক্ষিত হচ্ছে (ওয়ার্কস্পেস: <span className="font-mono font-semibold">{workspaceId}</span>)। যেকোনো ডিভাইস থেকে লগইন করলেই সর্বশেষ তথ্য পাবেন। পাশাপাশি Google Drive সংযুক্ত করলে দৈনিক JSON ব্যাকআপও Drive-এ সিঙ্ক হবে।
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-blue-700" />
                <h3 className="text-base font-bold text-slate-900">এক্সেল / CSV তালিকা ইমপোর্ট</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                যেকোনো <span className="font-mono font-semibold">.xlsx, .xls, .csv, .ods</span> ফাইল আপলোড বা কপি-পেস্ট করে কলাম মিলিয়ে Firebase-এ সংরক্ষণ করুন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPdfImportOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              <span>এক্সেল / CSV ইমপোর্ট করুন</span>
            </button>
          </div>
        </div>
      )}

      {/* Google Drive + Local JSON */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cloud className="w-5 h-5 text-blue-700" />
              <h3 className="text-base font-bold text-slate-900">Google Drive ক্লাউড ব্যাকআপ ও রিস্টোর</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              আপনার Google অ্যাকাউন্ট দিয়ে Drive অনুমতি দিলে আজকের ব্যাকআপ স্বয়ংক্রিয়ভাবে Google Drive-এর{' '}
              <span className="font-mono">NetBill-Pro-ISP-Backups</span> ফোল্ডারে সংরক্ষিত হবে।
            </p>
          </div>

          {!driveToken ? (
            <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-xs text-slate-600 space-y-1">
                <div className="font-semibold text-slate-900 text-sm">
                  {googleUser
                    ? `Google Drive ব্যাকআপের জন্য অনুমোদন দিন (${googleUser.email})`
                    : 'Google Drive সংযুক্ত করা নেই'}
                </div>
                <div>অটো-ব্যাকআপ ও রিস্টোর সুবিধা পেতে নিচের বাটনে ক্লিক করে অনুমতি দিন।</div>
              </div>

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="gsi-material-button shrink-0"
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
                    {signingIn ? 'সংযুক্ত হচ্ছে...' : 'Google Drive সংযুক্ত করুন'}
                  </span>
                </div>
              </button>
            </div>
          ) : (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {googleUser?.photoURL && (
                  <img
                    src={googleUser.photoURL}
                    alt={googleUser.displayName || 'Google User'}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full border border-emerald-200 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-emerald-950 truncate">
                    {googleUser?.displayName || 'Google Drive সংযুক্ত'}
                  </div>
                  <div className="text-xs font-mono text-emerald-800 truncate">{googleUser?.email}</div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={uploadingDrive}
                  onClick={() => void handleBackupToDrive()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <CloudUpload className="w-4 h-4" />
                  <span>{uploadingDrive ? 'আপলোড হচ্ছে...' : 'এখনই Drive-এ ব্যাকআপ নিন'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectDrive}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Drive বিচ্ছিন্ন</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">লোকাল ফাইল ব্যাকআপ ও রিস্টোর</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              অফলাইন বা পেনড্রাইভে সংরক্ষণের জন্য কম্পিউটারে JSON ফাইল ডাউনলোড এবং আপলোড করে রিস্টোর করুন।
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={downloadingLocal}
              onClick={() => void handleDownloadLocalJson()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <HardDriveDownload className="w-4 h-4" />
              <span>{downloadingLocal ? 'প্রস্তুত হচ্ছে...' : 'JSON ব্যাকআপ ডাউনলোড'}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>ফাইল থেকে রিস্টোর</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleLocalFileSelect}
              className="hidden"
            />
          </div>
          <p className="text-[11px] text-slate-500">
            নিরাপত্তার জন্য ব্যাকআপ ফাইলে আপনার SMS গেটওয়ের পাসওয়ার্ড বা API Key রাখা হয় না।
          </p>
        </div>
      </div>

      {/* Google Drive Backups Table */}
      {driveToken && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Google Drive-এ সংরক্ষিত ব্যাকআপ তালিকা</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                ফোল্ডার: <span className="font-mono">NetBill-Pro-ISP-Backups</span>
              </p>
            </div>
            <button
              type="button"
              disabled={loadingFiles}
              onClick={() => void fetchDriveBackups(driveToken)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
              <span>রিফ্রেশ</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">ফাইলের নাম</th>
                  <th className="py-2.5 px-4 font-semibold">ব্যাকআপের সময়</th>
                  <th className="py-2.5 px-4 font-semibold text-right">সাইজ</th>
                  <th className="py-2.5 px-4 font-semibold text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loadingFiles ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500 text-xs">
                      Google Drive থেকে তালিকা লোড হচ্ছে...
                    </td>
                  </tr>
                ) : driveFiles.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500 text-xs">
                      Google Drive-এ এখনো কোনো ব্যাকআপ ফাইল নেই। উপরের "এখনই Drive-এ ব্যাকআপ নিন" বাটনে ক্লিক করুন।
                    </td>
                  </tr>
                ) : (
                  driveFiles.map((file) => {
                    const sizeKb = file.size ? `${Math.max(1, Math.round(Number(file.size) / 1024))} KB` : '-';
                    return (
                      <tr key={file.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900">
                          {file.name}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600">
                          {file.createdTime ? file.createdTime.replace('T', ' ').slice(0, 19) : '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                          {sizeKb}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={preparingRestore}
                              onClick={() => void handlePrepareDriveRestore(file)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>রিস্টোর</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadDriveFileToPc(file)}
                              aria-label="ডাউনলোড"
                              className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteDriveFile(file)}
                              aria-label="মুছুন"
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Mandatory Restore Confirmation Dialog */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">ব্যাকআপ রিস্টোর নিশ্চিত করুন</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  রিস্টোর করলে বর্তমান গ্রাহক, প্যাকেজ এবং পেমেন্ট তালিকা মুছে গিয়ে ব্যাকআপ ফাইলের ডেটা প্রতিস্থাপিত হবে।
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div>
                ফাইল: <span className="font-mono font-semibold text-slate-900">{pendingRestore.sourceName}</span>
              </div>
              <div>
                তথ্য: <span className="font-mono">{pendingRestore.snapshot.customers.length}</span> জন গ্রাহক ·{' '}
                <span className="font-mono">{pendingRestore.snapshot.packages.length}</span> টি প্যাকেজ ·{' '}
                <span className="font-mono">{pendingRestore.snapshot.payments.length}</span> টি পেমেন্ট
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingRestore(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmRestore()}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {restoring ? 'রিস্টোর হচ্ছে...' : 'রিস্টোর নিশ্চিত করুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Google Drive Delete Confirmation Dialog */}
      {pendingDeleteDriveFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Google Drive থেকে ফাইল মুছুন</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  আপনি কি নিশ্চিত যে আপনার Google Drive থেকে{' '}
                  <span className="font-mono font-semibold text-slate-900">"{pendingDeleteDriveFile.name}"</span> ব্যাকআপ ফাইলটি স্থায়ীভাবে মুছে ফেলতে চান?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingFile}
                onClick={() => setPendingDeleteDriveFile(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={deletingFile}
                onClick={() => void handleConfirmDeleteDriveFile()}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {deletingFile ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isSuperAdmin && pdfImportOpen && (
        <SpreadsheetImportModal
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          existingCustomerCount={customerCount}
          today={today}
          onClose={() => setPdfImportOpen(false)}
          onImported={async () => {
            await onRestored();
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
