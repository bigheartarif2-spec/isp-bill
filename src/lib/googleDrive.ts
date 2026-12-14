import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider, googleDriveProvider } from './firebase';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

let isSigningIn = false;
// Cache OAuth access token strictly in JS memory (never localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let lastSyncedKeyInMemory: string | null = null;
let autoSyncRunning = false;

export function initGoogleDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      lastSyncedKeyInMemory = null;
      onAuthFailure?.(null);
    }
  });
}

function formatGoogleAuthError(err: unknown): Error {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'এই ডোমেইন';
    return new Error(
      `ডোমেইনটি (${host}) Firebase-এ অনুমোদিত নয়। Firebase Console > Authentication > Settings > Authorized domains-এ "${host}" যোগ করুন।`
    );
  }
  if (code === 'auth/user-mismatch' || msg.includes('user-mismatch')) {
    return new Error('অনুগ্রহ করে আপনার বর্তমান লগইন করা Google অ্যাকাউন্টটিই নির্বাচন করুন।');
  }
  return err instanceof Error ? err : new Error('Google লগইন ব্যর্থ হয়েছে।');
}

export async function signInWithGoogleApp(): Promise<{
  user: User;
  idToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await result.user.getIdToken();
    return { user: result.user, idToken };
  } catch (err) {
    throw formatGoogleAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export async function googleDriveSignIn(): Promise<{
  user: User;
  accessToken: string;
  idToken: string;
}> {
  try {
    isSigningIn = true;
    const result = auth.currentUser
      ? await reauthenticateWithPopup(auth.currentUser, googleDriveProvider)
      : await signInWithPopup(auth, googleDriveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const idToken = await result.user.getIdToken();
    const accessToken = credential?.accessToken || '';
    if (accessToken) {
      cachedAccessToken = accessToken;
    }
    return { user: result.user, accessToken, idToken };
  } catch (err) {
    throw formatGoogleAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export function disconnectGoogleDrive(): void {
  cachedAccessToken = null;
  lastSyncedKeyInMemory = null;
}

export async function googleDriveSignOut(): Promise<void> {
  cachedAccessToken = null;
  lastSyncedKeyInMemory = null;
  await auth.signOut();
}

export function getCachedGoogleToken(): string | null {
  return cachedAccessToken;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
  webViewLink?: string;
}

const BACKUP_FOLDER_NAME = 'NetBill-Pro-ISP-Backups';

async function findOrCreateBackupFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(
    `name = '${BACKUP_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!searchRes.ok) {
    throw new Error(`Google Drive ফোল্ডার খুঁজতে ব্যর্থ (${searchRes.status})`);
  }
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Google Drive ফোল্ডার তৈরি করতে ব্যর্থ (${createRes.status})`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadBackupToDrive(
  accessToken: string,
  filename: string,
  payload: unknown
): Promise<DriveBackupFile> {
  const folderId = await findOrCreateBackupFolder(accessToken);

  const metadata = {
    name: filename,
    mimeType: 'application/json',
    parents: [folderId],
    appProperties: {
      app: 'netbill-pro',
    },
  };

  const boundary = 'netbill_pro_backup_boundary_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json\r\n\r\n' +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime,size,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive আপলোড ব্যর্থ (${res.status}): ${errText.slice(0, 120)}`);
  }

  return (await res.json()) as DriveBackupFile;
}

export async function listBackupFilesFromDrive(accessToken: string): Promise<DriveBackupFile[]> {
  const q = encodeURIComponent(
    "mimeType = 'application/json' and trashed = false and name contains 'netbill-backup'"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=30&fields=files(id,name,createdTime,size,webViewLink)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Google Drive তালিকা লোড ব্যর্থ (${res.status})`);
  }
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files || [];
}

export async function downloadBackupFromDrive(accessToken: string, fileId: string): Promise<unknown> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Google Drive থেকে ব্যাকআপ ডাউনলোড ব্যর্থ (${res.status})`);
  }
  return res.json();
}

export async function deleteBackupFromDrive(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Google Drive ফাইল মুছতে ব্যর্থ (${res.status})`);
  }
}

export async function autoSyncDailyBackupToDriveIfNeeded(
  getSnapshotFn: () => Promise<unknown>,
  today: string,
  workspaceId: string
): Promise<{ uploaded: boolean; filename?: string }> {
  const syncKey = `${workspaceId}:${today}`;
  if (!cachedAccessToken || autoSyncRunning || lastSyncedKeyInMemory === syncKey) {
    return { uploaded: false };
  }

  autoSyncRunning = true;
  try {
    const existingFiles = await listBackupFilesFromDrive(cachedAccessToken);
    const alreadyBackedUpToday = existingFiles.some(
      (f) => f.name.startsWith(`netbill-auto-${today}`) || f.name.startsWith(`netbill-backup-${today}`)
    );

    if (alreadyBackedUpToday) {
      lastSyncedKeyInMemory = syncKey;
      return { uploaded: false };
    }

    const snapshot = await getSnapshotFn();
    const filename = `netbill-auto-${today}.json`;
    await uploadBackupToDrive(cachedAccessToken, filename, snapshot);
    lastSyncedKeyInMemory = syncKey;
    return { uploaded: true, filename };
  } finally {
    autoSyncRunning = false;
  }
}
