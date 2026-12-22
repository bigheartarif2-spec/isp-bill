import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  ActivityLogAction,
  ActivityLogItem,
  AreaItem,
  BillingRunItem,
  Customer,
  CustomerCounts,
  DashboardData,
  ExpenseCategory,
  ExpenseItem,
  InventoryCategory,
  InventoryItem,
  InventoryStatus,
  PackageItem,
  Payment,
  PopItem,
  RouterSettings,
  StaffPermissions,
  UserInfo,
  WorkspaceSummary,
  WorkspaceUser,
} from '../types/isp';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export const SUPER_ADMIN_EMAIL = 'bigheart.arif2@gmail.com';
export const HOME_WORKSPACE_ID = 'ws_1';
const DEFAULT_COMPANY_NAME = 'শাহাদাৎ ফাইবার নেটওয়ার্ক';
const DEFAULT_COMPANY_ADDRESS = 'সেনবাগ, নোয়াখালী';
const DEFAULT_COMPANY_PHONE = '01800-000000';

export interface FirestorePermissions {
  view_dashboard_summary: boolean;
  view_customers: boolean;
  view_payments: boolean;
  view_reports: boolean;
  collect_bill: boolean;
  add_customer: boolean;
  edit_customer: boolean;
  delete_customer: boolean;
}

export function toFirestorePermissions(p?: Partial<StaffPermissions> | null): FirestorePermissions {
  return {
    view_dashboard_summary: Boolean(p?.view_dashboard_summary),
    view_customers: Boolean(p?.view_customers),
    view_payments: Boolean(p?.view_payments),
    view_reports: Boolean(p?.view_reports),
    collect_bill: Boolean(p?.collect_bill),
    add_customer: Boolean(p?.add_customer),
    edit_customer: Boolean(p?.edit_customer),
    delete_customer: Boolean(p?.delete_customer),
  };
}

export function toUiPermissions(p?: Partial<FirestorePermissions> | null): StaffPermissions {
  return {
    view_dashboard_summary: Boolean(p?.view_dashboard_summary),
    view_customers: Boolean(p?.view_customers),
    view_payments: Boolean(p?.view_payments),
    view_reports: Boolean(p?.view_reports),
    collect_bill: Boolean(p?.collect_bill),
    add_customer: Boolean(p?.add_customer),
    edit_customer: Boolean(p?.edit_customer),
    delete_customer: Boolean(p?.delete_customer),
    toggle_mikrotik: false,
  };
}

export const ALL_TRUE_PERMISSIONS: StaffPermissions = {
  view_dashboard_summary: true,
  view_customers: true,
  view_payments: true,
  view_reports: true,
  collect_bill: true,
  add_customer: true,
  edit_customer: true,
  delete_customer: true,
  toggle_mikrotik: false,
};

function sanitizeDocId(raw: string, prefix = 'id'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || `${prefix}_${Date.now().toString(36)}`;
}

function makeDocId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function truncateStr(val: unknown, maxLen: number, fallback = ''): string {
  const str = typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();
  const resolved = str || fallback;
  return resolved.slice(0, maxLen);
}

export function getTodayDhakaYmd(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatDhakaNowDateTime(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const map: Record<string, string> = {};
    for (const part of parts) {
      map[part.type] = part.value;
    }
    const hour = map.hour === '24' ? '00' : map.hour || '00';
    return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second}`.slice(0, 25);
  } catch {
    return new Date().toISOString().replace('T', ' ').slice(0, 19);
  }
}

function normalizeYmd(val: unknown, fallback: string): string {
  const str = typeof val === 'string' ? val.trim().slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(str) ? str : fallback;
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val) {
    return val;
  }
  return new Date().toISOString();
}

function mapCustomerDoc(id: string, data: Record<string, unknown>): Customer {
  return {
    id,
    customer_code: String(data.customerCode ?? ''),
    pppoe_username: String(data.pppoeUsername ?? ''),
    pppoe_password: String(data.pppoePassword ?? ''),
    full_name: String(data.fullName ?? ''),
    mobile: String(data.mobile ?? ''),
    area: String(data.area ?? ''),
    pop: String(data.pop ?? '').trim(),
    address: String(data.address ?? ''),
    package_name: String(data.packageName ?? ''),
    monthly_bill: Number(data.monthlyBill ?? 0),
    expiry_date: String(data.expiryDate ?? getTodayDhakaYmd()),
    balance: Number(data.balance ?? 0),
    status: data.status === 'disabled' ? 'disabled' : 'active',
    mikrotik_synced: 1,
    last_mikrotik_error: '',
    notes: String(data.notes ?? ''),
    last_billed_month: String(data.lastBilledMonth ?? ''),
    due_recharge_active: Boolean(data.dueRechargeActive ?? false),
    due_recharge_until: String(data.dueRechargeUntil ?? ''),
    due_recharge_note: String(data.dueRechargeNote ?? ''),
    due_recharge_by: String(data.dueRechargeBy ?? ''),
    due_recharge_at: String(data.dueRechargeAt ?? ''),
    created_at: timestampToIso(data.createdAt),
    updated_at: timestampToIso(data.updatedAt),
  };
}

function mapPackageDoc(
  id: string,
  data: Record<string, unknown>,
  source: 'default' | 'workspace' = 'workspace'
): PackageItem {
  const speed = String(data.speedLabel ?? '');
  return {
    id,
    name: String(data.name ?? ''),
    mikrotik_profile: speed || String(data.name ?? ''),
    speed_label: speed,
    monthly_price: Number(data.monthlyPrice ?? 0),
    source,
  };
}

function normalizePaymentMethod(raw: unknown): Payment['method'] {
  const s = String(raw ?? 'Cash');
  if (s === 'bKash') return 'bKash';
  if (s === 'Nagad') return 'Nagad';
  if (s === 'Pay Bill') return 'Pay Bill';
  return 'Cash';
}

function mapPaymentDoc(id: string, data: Record<string, unknown>): Payment {
  const method = normalizePaymentMethod(data.method);
  return {
    id,
    customer_id: String(data.customerId ?? ''),
    customer_code: String(data.customerCode ?? ''),
    pppoe_username: String(data.pppoeUsername ?? ''),
    full_name: String(data.fullName ?? ''),
    amount: Number(data.amount ?? 0),
    discount: Number(data.discount ?? 0),
    is_partial: Boolean(data.isPartial ?? false),
    area: String(data.area ?? '').trim(),
    pop: String(data.pop ?? '').trim(),
    method,
    previous_balance: Number(data.previousBalance ?? 0),
    new_balance: Number(data.newBalance ?? 0),
    previous_expiry: String(data.previousExpiry ?? ''),
    new_expiry: String(data.newExpiry ?? ''),
    collected_by: String(data.collectedBy ?? ''),
    note: String(data.note ?? ''),
    paid_at: String(data.paidAt ?? timestampToIso(data.createdAt).slice(0, 19).replace('T', ' ')),
  };
}

export type AuthBootstrapResult =
  | {
      status: 'authenticated';
      user: UserInfo;
    }
  | {
      status: 'needs_workspace';
      autoApproveWorkspaces: boolean;
      email: string;
      suggestedName: string;
    }
  | {
      status: 'blocked';
      approvalStatus: 'pending' | 'rejected' | 'suspended';
      workspaceName?: string;
      email?: string;
      message: string;
    };

async function readAutoApproveConfig(): Promise<boolean> {
  const path = 'appConfig/global';
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'global'));
    if (!snap.exists()) return true;
    return snap.data().autoApproveWorkspaces !== false;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function seedDefaultPackagesForWorkspace(wsId: string): Promise<void> {
  const pkgPath = `workspaces/${wsId}/packages`;
  try {
    const existing = await getDocs(query(collection(db, 'workspaces', wsId, 'packages'), limit(1)));
    if (!existing.empty) return;
    const batch = writeBatch(db);
    const starterPackages = [
      { id: 'pkg_30mbps', name: '30Mbps-Mac', speedLabel: '30 Mbps', monthlyPrice: 500 },
      { id: 'pkg_35mbps', name: '35Mbps-Mac', speedLabel: '35 Mbps', monthlyPrice: 525 },
      { id: 'pkg_20mbps', name: '20Mbps-Plus', speedLabel: '20 Mbps', monthlyPrice: 800 },
    ];
    for (const pkg of starterPackages) {
      batch.set(doc(db, 'workspaces', wsId, 'packages', pkg.id), {
        name: pkg.name,
        speedLabel: pkg.speedLabel,
        monthlyPrice: pkg.monthlyPrice,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pkgPath);
  }
}

export async function bootstrapSignedInUser(firebaseUser: User): Promise<AuthBootstrapResult> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const displayName = truncateStr(firebaseUser.displayName || email.split('@')[0] || 'User', 120, 'User');
  const usernameHandle = email.split('@')[0] || uid.slice(0, 8);

  if (!email) {
    return {
      status: 'blocked',
      approvalStatus: 'rejected',
      message: 'এই Google অ্যাকাউন্টে যাচাইকৃত ইমেইল পাওয়া যায়নি।',
    };
  }

  const isSuperAdminAccount = email === SUPER_ADMIN_EMAIL && firebaseUser.emailVerified;

  // Read user's profile doc if present
  let userProfileData: Record<string, unknown> | null = null;
  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (profileSnap.exists()) {
      userProfileData = profileSnap.data();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  // SUPER ADMIN PATH
  if (isSuperAdminAccount) {
    // Ensure appConfig/global exists
    try {
      const cfgRef = doc(db, 'appConfig', 'global');
      const cfgSnap = await getDoc(cfgRef);
      if (!cfgSnap.exists()) {
        await setDoc(cfgRef, {
          autoApproveWorkspaces: true,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'appConfig/global');
    }

    // Ensure home workspace ws_1 exists
    try {
      const homeWsRef = doc(db, 'workspaces', HOME_WORKSPACE_ID);
      const homeWsSnap = await getDoc(homeWsRef);
      if (!homeWsSnap.exists()) {
        const batch = writeBatch(db);
        batch.set(homeWsRef, {
          name: DEFAULT_COMPANY_NAME,
          ownerUid: uid,
          ownerEmail: email,
          ownerName: displayName,
          approvalStatus: 'approved',
          companyName: DEFAULT_COMPANY_NAME,
          companyAddress: DEFAULT_COMPANY_ADDRESS,
          companyPhone: DEFAULT_COMPANY_PHONE,
          customerCount: 0,
          paymentCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'workspaces', HOME_WORKSPACE_ID, 'members', uid), {
          uid,
          workspaceId: HOME_WORKSPACE_ID,
          inviteId: '',
          email,
          fullName: displayName,
          role: 'owner',
          approvalStatus: 'approved',
          permissions: toFirestorePermissions(ALL_TRUE_PERMISSIONS),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'workspaces', HOME_WORKSPACE_ID, 'private', 'settings'), {
          smsApiUrl: '',
          smsSenderId: '',
          smsApiKey: '',
          updatedAt: serverTimestamp(),
        });
        if (!userProfileData) {
          batch.set(doc(db, 'users', uid), {
            uid,
            email,
            fullName: displayName,
            activeWorkspaceId: HOME_WORKSPACE_ID,
            roleHint: 'super_admin',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        await seedDefaultPackagesForWorkspace(HOME_WORKSPACE_ID);
      } else if (!userProfileData) {
        await setDoc(doc(db, 'users', uid), {
          uid,
          email,
          fullName: displayName,
          activeWorkspaceId: HOME_WORKSPACE_ID,
          roleHint: 'super_admin',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `workspaces/${HOME_WORKSPACE_ID}`);
    }

    let activeWsId =
      typeof userProfileData?.activeWorkspaceId === 'string' && userProfileData.activeWorkspaceId
        ? userProfileData.activeWorkspaceId
        : HOME_WORKSPACE_ID;

    let activeWsName = DEFAULT_COMPANY_NAME;
    try {
      const wsSnap = await getDoc(doc(db, 'workspaces', activeWsId));
      if (!wsSnap.exists() || wsSnap.data().approvalStatus !== 'approved') {
        activeWsId = HOME_WORKSPACE_ID;
        const fallbackSnap = await getDoc(doc(db, 'workspaces', HOME_WORKSPACE_ID));
        if (fallbackSnap.exists()) {
          activeWsName = String(fallbackSnap.data().companyName || fallbackSnap.data().name || DEFAULT_COMPANY_NAME);
        }
        if (userProfileData) {
          await updateDoc(doc(db, 'users', uid), {
            activeWorkspaceId: HOME_WORKSPACE_ID,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        activeWsName = String(wsSnap.data().companyName || wsSnap.data().name || DEFAULT_COMPANY_NAME);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `workspaces/${activeWsId}`);
    }

    return {
      status: 'authenticated',
      user: {
        sub: uid,
        username: usernameHandle,
        fullName: truncateStr(userProfileData?.fullName, 120, displayName),
        email,
        role: 'super_admin',
        workspaceId: activeWsId,
        workspaceName: activeWsName,
        homeWorkspaceId: HOME_WORKSPACE_ID,
        permissions: { ...ALL_TRUE_PERMISSIONS },
      },
    };
  }

  // NON-SUPER-ADMIN: Check staffInvites first, then owned workspaces
  let inviteDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  try {
    const invSnap = await getDocs(
      query(collection(db, 'staffInvites'), where('email', '==', email), limit(10))
    );
    inviteDocs = invSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staffInvites');
  }

  let ownedWorkspaces: Array<{ id: string; data: Record<string, unknown> }> = [];
  try {
    const wsSnap = await getDocs(
      query(collection(db, 'workspaces'), where('ownerUid', '==', uid), limit(10))
    );
    ownedWorkspaces = wsSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'workspaces');
  }

  // Prefer approved invite if user has one (or if user profile points to it)
  const approvedInvite =
    inviteDocs.find(
      (i) =>
        i.data.approvalStatus === 'approved' &&
        (!userProfileData?.activeWorkspaceId || i.data.workspaceId === userProfileData.activeWorkspaceId)
    ) || inviteDocs.find((i) => i.data.approvalStatus === 'approved');

  if (approvedInvite) {
    const wsId = String(approvedInvite.data.workspaceId);
    const invRole = approvedInvite.data.role === 'owner' ? 'owner' : 'staff';
    const memberRef = doc(db, 'workspaces', wsId, 'members', uid);

    let memberSnapData: Record<string, unknown> | null = null;
    try {
      const mSnap = await getDoc(memberRef);
      if (mSnap.exists()) {
        memberSnapData = mSnap.data();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `workspaces/${wsId}/members/${uid}`);
    }

    if (!memberSnapData) {
      try {
        const batch = writeBatch(db);
        const invPerms = toFirestorePermissions(approvedInvite.data.permissions as Partial<StaffPermissions>);
        batch.set(memberRef, {
          uid,
          workspaceId: wsId,
          inviteId: approvedInvite.id,
          email,
          fullName: truncateStr(approvedInvite.data.fullName, 120, displayName),
          role: invRole,
          approvalStatus: 'approved',
          permissions: invPerms,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (String(approvedInvite.data.acceptedUid || '') === '') {
          batch.update(doc(db, 'staffInvites', approvedInvite.id), {
            acceptedUid: uid,
            updatedAt: serverTimestamp(),
          });
        }

        if (!userProfileData) {
          batch.set(doc(db, 'users', uid), {
            uid,
            email,
            fullName: truncateStr(approvedInvite.data.fullName, 120, displayName),
            activeWorkspaceId: wsId,
            roleHint: invRole,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(doc(db, 'users', uid), {
            activeWorkspaceId: wsId,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();

        memberSnapData = {
          fullName: truncateStr(approvedInvite.data.fullName, 120, displayName),
          role: invRole,
          approvalStatus: 'approved',
          permissions: invPerms,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}/members/${uid}`);
      }
    }

    if (memberSnapData.approvalStatus !== 'approved') {
      return {
        status: 'blocked',
        approvalStatus: 'suspended',
        workspaceName: String(approvedInvite.data.workspaceName || ''),
        email,
        message: 'আপনার স্টাফ অ্যাকাউন্টটি সাময়িকভাবে স্থগিত করা হয়েছে। ISP মালিকের সাথে যোগাযোগ করুন।',
      };
    }

    let wsData: Record<string, unknown> | null = null;
    try {
      const wsSnap = await getDoc(doc(db, 'workspaces', wsId));
      if (!wsSnap.exists()) {
        return {
          status: 'blocked',
          approvalStatus: 'rejected',
          email,
          message: 'এই ওয়ার্কস্পেসটি আর বিদ্যমান নেই।',
        };
      }
      wsData = wsSnap.data();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `workspaces/${wsId}`);
    }

    const wsStatus = wsData.approvalStatus as 'pending' | 'approved' | 'rejected' | 'suspended';
    if (wsStatus !== 'approved') {
      return {
        status: 'blocked',
        approvalStatus: wsStatus,
        workspaceName: String(wsData.companyName || wsData.name || ''),
        email,
        message:
          wsStatus === 'pending'
            ? 'এই ISP ওয়ার্কস্পেসটি এখনো সুপার অ্যাডমিনের অনুমোদনের অপেক্ষায় রয়েছে।'
            : wsStatus === 'suspended'
            ? 'এই ISP ওয়ার্কস্পেসটি সাময়িকভাবে স্থগিত করা হয়েছে।'
            : 'এই ISP ওয়ার্কস্পেসটির অনুমোদন বাতিল করা হয়েছে।',
      };
    }

    const liveRole = memberSnapData.role === 'owner' ? 'owner' : 'staff';
    return {
      status: 'authenticated',
      user: {
        sub: uid,
        username: usernameHandle,
        fullName: truncateStr(memberSnapData.fullName, 120, displayName),
        email,
        role: liveRole,
        workspaceId: wsId,
        workspaceName: String(wsData.companyName || wsData.name || ''),
        permissions:
          liveRole === 'owner'
            ? { ...ALL_TRUE_PERMISSIONS }
            : toUiPermissions(memberSnapData.permissions as Partial<FirestorePermissions>),
      },
    };
  }

  // If they had a suspended invite and don't own any workspace
  if (inviteDocs.length > 0 && ownedWorkspaces.length === 0) {
    const blockedInv = inviteDocs[0];
    return {
      status: 'blocked',
      approvalStatus: 'suspended',
      workspaceName: String(blockedInv.data.workspaceName || ''),
      email,
      message: 'আপনার স্টাফ অ্যাকাউন্টটি স্থগিত করা হয়েছে। আপনার ISP মালিকের সাথে যোগাযোগ করুন।',
    };
  }

  // Owned workspaces
  if (ownedWorkspaces.length > 0) {
    const preferred =
      ownedWorkspaces.find((w) => w.id === userProfileData?.activeWorkspaceId) || ownedWorkspaces[0];
    const wsStatus = preferred.data.approvalStatus as 'pending' | 'approved' | 'rejected' | 'suspended';
    const wsName = String(preferred.data.companyName || preferred.data.name || '');

    if (wsStatus !== 'approved') {
      return {
        status: 'blocked',
        approvalStatus: wsStatus,
        workspaceName: wsName,
        email,
        message:
          wsStatus === 'pending'
            ? 'আপনার ISP ওয়ার্কস্পেস আবেদন সুপার অ্যাডমিনের অনুমোদনের অপেক্ষায় রয়েছে।'
            : wsStatus === 'suspended'
            ? 'আপনার ISP ওয়ার্কস্পেসটি সাময়িকভাবে স্থগিত করা হয়েছে।'
            : 'আপনার ISP ওয়ার্কস্পেস আবেদনটি অনুমোদিত হয়নি।',
      };
    }

    if (!userProfileData) {
      try {
        await setDoc(doc(db, 'users', uid), {
          uid,
          email,
          fullName: truncateStr(preferred.data.ownerName, 120, displayName),
          activeWorkspaceId: preferred.id,
          roleHint: 'owner',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
      }
    }

    return {
      status: 'authenticated',
      user: {
        sub: uid,
        username: usernameHandle,
        fullName: truncateStr(userProfileData?.fullName || preferred.data.ownerName, 120, displayName),
        email,
        role: 'owner',
        workspaceId: preferred.id,
        workspaceName: wsName,
        permissions: { ...ALL_TRUE_PERMISSIONS },
      },
    };
  }

  // Brand new user -> needs workspace onboarding
  const autoApproveWorkspaces = await readAutoApproveConfig();
  return {
    status: 'needs_workspace',
    autoApproveWorkspaces,
    email,
    suggestedName: displayName,
  };
}

export async function createNewWorkspaceForCurrentUser(params: {
  firebaseUser: User;
  companyName: string;
  fullName: string;
}): Promise<{
  approved: boolean;
  approvalStatus: 'approved' | 'pending';
  workspaceId: string;
  workspaceName: string;
  user?: UserInfo;
}> {
  const { firebaseUser } = params;
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const cleanCompanyName = truncateStr(params.companyName, 120);
  const cleanFullName = truncateStr(params.fullName, 120, email.split('@')[0] || 'Owner');
  if (!cleanCompanyName) {
    throw new Error('আপনার ISP প্রতিষ্ঠানের নাম লিখুন।');
  }

  const autoApprove = await readAutoApproveConfig();
  const isSuper = email === SUPER_ADMIN_EMAIL && firebaseUser.emailVerified;
  const approvalStatus: 'approved' | 'pending' = isSuper || autoApprove ? 'approved' : 'pending';
  const wsId = makeDocId('ws');

  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', wsId), {
      name: cleanCompanyName,
      ownerUid: uid,
      ownerEmail: email,
      ownerName: cleanFullName,
      approvalStatus,
      companyName: truncateStr(cleanCompanyName, 140),
      companyAddress: 'বাংলাদেশ',
      companyPhone: '01700-000000',
      customerCount: 0,
      paymentCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', wsId, 'members', uid), {
      uid,
      workspaceId: wsId,
      inviteId: '',
      email,
      fullName: cleanFullName,
      role: 'owner',
      approvalStatus: 'approved',
      permissions: toFirestorePermissions(ALL_TRUE_PERMISSIONS),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', wsId, 'private', 'settings'), {
      smsApiUrl: '',
      smsSenderId: '',
      smsApiKey: '',
      updatedAt: serverTimestamp(),
    });

    if (profileSnap.exists()) {
      batch.update(doc(db, 'users', uid), {
        activeWorkspaceId: wsId,
        fullName: cleanFullName,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'users', uid), {
        uid,
        email,
        fullName: cleanFullName,
        activeWorkspaceId: wsId,
        roleHint: 'owner',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}`);
  }

  if (approvalStatus === 'approved') {
    await seedDefaultPackagesForWorkspace(wsId);
    return {
      approved: true,
      approvalStatus,
      workspaceId: wsId,
      workspaceName: cleanCompanyName,
      user: {
        sub: uid,
        username: email.split('@')[0] || uid.slice(0, 8),
        fullName: cleanFullName,
        email,
        role: 'owner',
        workspaceId: wsId,
        workspaceName: cleanCompanyName,
        permissions: { ...ALL_TRUE_PERMISSIONS },
      },
    };
  }

  return {
    approved: false,
    approvalStatus,
    workspaceId: wsId,
    workspaceName: cleanCompanyName,
  };
}

export function computeCustomerCounts(allCustomers: Customer[], today: string): CustomerCounts {
  const tomorrow = addDaysToYmd(today, 1);
  let active = 0;
  let disabled = 0;
  let due = 0;
  let expiring_today = 0;
  let due_recharge = 0;
  for (const c of allCustomers) {
    if (c.status === 'active') active += 1;
    else disabled += 1;
    if (c.balance < 0) due += 1;
    if (c.expiry_date <= tomorrow) expiring_today += 1;
    if (c.due_recharge_active) due_recharge += 1;
  }
  return {
    all: allCustomers.length,
    active,
    disabled,
    due,
    expiring_today,
    due_recharge,
  };
}

export function addDaysToYmd(ymd: string, days: number): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return ymd;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export type CustomerSortOption =
  | 'newest'
  | 'oldest'
  | 'name_asc'
  | 'due_desc'
  | 'expiry_asc'
  | 'expiry_desc'
  | 'bill_desc';

export interface CustomerListExtraFilters {
  packageFilter?: string;
  balanceFilter?: string;
  expiryFilter?: string;
  sortBy?: CustomerSortOption;
}

export function filterCustomerList(
  allCustomers: Customer[],
  today: string,
  searchQuery: string,
  areaFilter: string,
  statusFilter: string,
  popFilter = 'all',
  extra?: CustomerListExtraFilters
): Customer[] {
  const q = searchQuery.trim().toLowerCase();
  const packageFilter = extra?.packageFilter ?? 'all';
  const balanceFilter = extra?.balanceFilter ?? 'all';
  const expiryFilter = extra?.expiryFilter ?? 'all';
  const sortBy = extra?.sortBy ?? 'newest';

  const tomorrow = addDaysToYmd(today, 1);
  const plus3 = expiryFilter === 'expiring_3d' ? addDaysToYmd(today, 3) : '';
  const plus7 = expiryFilter === 'expiring_7d' ? addDaysToYmd(today, 7) : '';

  const filtered = allCustomers.filter((c) => {
    if (packageFilter !== 'all' && c.package_name !== packageFilter) return false;
    if (areaFilter !== 'all' && c.area !== areaFilter) return false;
    if (popFilter !== 'all' && (c.pop || '').trim() !== popFilter) return false;

    if (statusFilter === 'active' && c.status !== 'active') return false;
    if (statusFilter === 'disabled' && c.status !== 'disabled') return false;
    if (statusFilter === 'due' && c.balance >= 0) return false;
    if (statusFilter === 'expiring_today' && c.expiry_date > tomorrow) return false;
    if (statusFilter === 'due_recharge' && !c.due_recharge_active) return false;

    if (balanceFilter === 'due' && c.balance >= 0) return false;
    if (balanceFilter === 'paid' && c.balance !== 0) return false;
    if (balanceFilter === 'advance' && c.balance <= 0) return false;

    if (expiryFilter === 'expired' && c.expiry_date >= today) return false;
    if (expiryFilter === 'expiring_today' && c.expiry_date !== today) return false;
    if (expiryFilter === 'expiring_tomorrow' && c.expiry_date !== tomorrow) return false;
    if (expiryFilter === 'expiring_3d' && (c.expiry_date < today || c.expiry_date > plus3)) return false;
    if (expiryFilter === 'expiring_7d' && (c.expiry_date < today || c.expiry_date > plus7)) return false;
    if (expiryFilter === 'valid' && c.expiry_date <= today) return false;

    if (q) {
      const hay = `${c.customer_code} ${c.pppoe_username} ${c.full_name} ${c.mobile} ${c.area} ${
        c.pop || ''
      } ${c.address} ${c.package_name} ${c.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sortBy === 'oldest') {
    return [...filtered].sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  if (sortBy === 'name_asc') {
    return [...filtered].sort((a, b) => a.full_name.localeCompare(b.full_name, 'bn'));
  }
  if (sortBy === 'due_desc') {
    return [...filtered].sort((a, b) => a.balance - b.balance);
  }
  if (sortBy === 'expiry_asc') {
    return [...filtered].sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  }
  if (sortBy === 'expiry_desc') {
    return [...filtered].sort((a, b) => b.expiry_date.localeCompare(a.expiry_date));
  }
  if (sortBy === 'bill_desc') {
    return [...filtered].sort((a, b) => b.monthly_bill - a.monthly_bill);
  }
  return [...filtered].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export interface WorkspaceSnapshotData {
  dashboard: DashboardData;
  allCustomers: Customer[];
  counts: CustomerCounts;
  defaultPackages: PackageItem[];
  packages: PackageItem[];
  defaultAreas: AreaItem[];
  workspaceAreas: AreaItem[];
  defaultPops: PopItem[];
  workspacePops: PopItem[];
  allPayments: Payment[];
}

export async function fetchWorkspaceSnapshot(
  workspaceId: string,
  user: UserInfo
): Promise<WorkspaceSnapshotData> {
  const today = getTodayDhakaYmd();
  const isManager = user.role === 'super_admin' || user.role === 'owner';
  const can = (perm: keyof StaffPermissions) => isManager || Boolean(user.permissions?.[perm]);

  let wsData: Record<string, unknown> = {};
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (!wsSnap.exists()) {
      throw new Error('ওয়ার্কস্পেসটি পাওয়া যায়নি।');
    }
    wsData = wsSnap.data();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `workspaces/${workspaceId}`);
  }

  let allCustomers: Customer[] = [];
  if (can('view_customers') || can('view_reports')) {
    const custPath = `workspaces/${workspaceId}/customers`;
    try {
      const snap = await getDocs(query(collection(db, 'workspaces', workspaceId, 'customers'), limit(2000)));
      allCustomers = snap.docs
        .map((d) => mapCustomerDoc(d.id, d.data()))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, custPath);
    }
  }

  let packages: PackageItem[] = [];
  if (can('view_customers') || can('add_customer') || can('edit_customer') || can('view_reports')) {
    const pkgPath = `workspaces/${workspaceId}/packages`;
    try {
      const snap = await getDocs(query(collection(db, 'workspaces', workspaceId, 'packages'), limit(200)));
      packages = snap.docs
        .map((d) => mapPackageDoc(d.id, d.data()))
        .sort((a, b) => a.monthly_price - b.monthly_price);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, pkgPath);
    }
  }

  const [defaultPackages, defaultAreas, workspaceAreas, defaultPops, workspacePops] = await Promise.all([
    fetchDefaultPackages(),
    fetchDefaultAreas(),
    fetchWorkspaceAreas(workspaceId),
    fetchDefaultPops(),
    fetchWorkspacePops(workspaceId),
  ]);

  let allPayments: Payment[] = [];
  if (can('view_payments')) {
    const payPath = `workspaces/${workspaceId}/payments`;
    try {
      const snap = await getDocs(
        query(collection(db, 'workspaces', workspaceId, 'payments'), orderBy('createdAt', 'desc'), limit(1500))
      );
      allPayments = snap.docs.map((d) => mapPaymentDoc(d.id, d.data()));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, payPath);
    }
  }

  const counts = computeCustomerCounts(allCustomers, today);
  const currentMonthPrefix = today.slice(0, 7);
  const monthCollection = allPayments
    .filter((p) => p.paid_at.startsWith(currentMonthPrefix))
    .reduce((sum, p) => sum + p.amount, 0);
  const totalDue = allCustomers.reduce((sum, c) => sum + (c.balance < 0 ? Math.abs(c.balance) : 0), 0);

  const tomorrow = addDaysToYmd(today, 1);
  const expiringToday = allCustomers
    .filter((c) => c.expiry_date <= tomorrow)
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))
    .slice(0, 15);

  const areasSet = new Set<string>();
  for (const a of defaultAreas) {
    if (a.name.trim()) areasSet.add(a.name.trim());
  }
  for (const a of workspaceAreas) {
    if (a.name.trim()) areasSet.add(a.name.trim());
  }
  for (const c of allCustomers) {
    if (c.area.trim()) areasSet.add(c.area.trim());
  }
  const areas = Array.from(areasSet).sort((a, b) => a.localeCompare(b, 'bn'));

  const popsSet = new Set<string>();
  for (const p of defaultPops) {
    if (p.name.trim()) popsSet.add(p.name.trim());
  }
  for (const p of workspacePops) {
    if (p.name.trim()) popsSet.add(p.name.trim());
  }
  for (const c of allCustomers) {
    if ((c.pop || '').trim()) popsSet.add((c.pop || '').trim());
  }
  const pops = Array.from(popsSet).sort((a, b) => a.localeCompare(b, 'bn'));

  const summaryHidden = !can('view_dashboard_summary');

  return {
    dashboard: {
      today,
      summaryHidden,
      summary: {
        totalCustomers: counts.all,
        activeCustomers: counts.active,
        disabledCustomers: counts.disabled,
        monthCollection,
        totalDue,
        expiringTodayCount: counts.expiring_today,
      },
      expiringToday,
      recentPayments: allPayments.slice(0, 8),
      areas,
      pops,
      company: {
        company_name: String(wsData.companyName || wsData.name || DEFAULT_COMPANY_NAME),
        company_address: String(wsData.companyAddress || DEFAULT_COMPANY_ADDRESS),
        company_phone: String(wsData.companyPhone || DEFAULT_COMPANY_PHONE),
      },
    },
    allCustomers,
    counts,
    defaultPackages,
    packages,
    defaultAreas,
    workspaceAreas,
    defaultPops,
    workspacePops,
    allPayments,
  };
}

export async function fetchCustomersForModal(workspaceId: string): Promise<Customer[]> {
  const custPath = `workspaces/${workspaceId}/customers`;
  try {
    const snap = await getDocs(query(collection(db, 'workspaces', workspaceId, 'customers'), limit(2000)));
    return snap.docs
      .map((d) => mapCustomerDoc(d.id, d.data()))
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, custPath);
  }
}

export async function fetchPaymentsForModal(
  workspaceId: string,
  customerId?: string
): Promise<Payment[]> {
  const payPath = `workspaces/${workspaceId}/payments`;
  try {
    if (customerId) {
      const snap = await getDocs(
        query(
          collection(db, 'workspaces', workspaceId, 'payments'),
          where('customerId', '==', customerId),
          limit(100)
        )
      );
      return snap.docs
        .map((d) => mapPaymentDoc(d.id, d.data()))
        .sort((a, b) => b.paid_at.localeCompare(a.paid_at));
    }
    const snap = await getDocs(
      query(collection(db, 'workspaces', workspaceId, 'payments'), orderBy('createdAt', 'desc'), limit(1500))
    );
    return snap.docs.map((d) => mapPaymentDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, payPath);
  }
}

export interface CustomerMutationInput {
  customer_code: string;
  pppoe_username: string;
  pppoe_password: string;
  full_name: string;
  mobile: string;
  area: string;
  pop?: string;
  address: string;
  package_name: string;
  monthly_bill: number;
  expiry_date: string;
  balance: number;
  status: 'active' | 'disabled';
  notes: string;
}

export async function saveCustomerRecord(
  workspaceId: string,
  input: CustomerMutationInput,
  editingId?: string,
  actorUser?: UserInfo
): Promise<string> {
  const today = getTodayDhakaYmd();
  const autoCode = `ISP-${Date.now().toString().slice(-6)}`;
  const payload = {
    customerCode: truncateStr(input.customer_code, 40, autoCode),
    pppoeUsername: truncateStr(input.pppoe_username, 80),
    pppoePassword: truncateStr(input.pppoe_password, 80, '123456'),
    fullName: truncateStr(input.full_name, 120),
    mobile: truncateStr(input.mobile, 32),
    area: truncateStr(input.area, 80, 'সাধারণ'),
    pop: truncateStr(input.pop, 80, ''),
    address: truncateStr(input.address, 240, ''),
    packageName: truncateStr(input.package_name, 80, '30Mbps-Mac'),
    monthlyBill: Math.max(0, Number(input.monthly_bill) || 0),
    expiryDate: normalizeYmd(input.expiry_date, today),
    balance: Number(input.balance) || 0,
    status: input.status === 'disabled' ? 'disabled' : 'active',
    notes: truncateStr(input.notes, 400, ''),
  };

  if (!payload.pppoeUsername || !payload.fullName || !payload.mobile) {
    throw new Error('গ্রাহকের নাম, মোবাইল এবং PPPoE ইউজারনেম আবশ্যক।');
  }

  if (editingId) {
    const docPath = `workspaces/${workspaceId}/customers/${editingId}`;
    try {
      await updateDoc(doc(db, 'workspaces', workspaceId, 'customers', editingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      void logWorkspaceActivity({
        workspaceId,
        action: 'customer_update',
        targetName: payload.fullName,
        summary: `${payload.fullName} (${payload.pppoeUsername}) এর তথ্য আপডেট করেছেন`,
        actorUser,
      });
      return 'গ্রাহকের তথ্য সফলভাবে আপডেট হয়েছে।';
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    const newId = makeDocId('cust');
    const docPath = `workspaces/${workspaceId}/customers/${newId}`;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'workspaces', workspaceId, 'customers', newId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'workspaces', workspaceId), {
        customerCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      void logWorkspaceActivity({
        workspaceId,
        action: 'customer_create',
        targetName: payload.fullName,
        summary: `নতুন গ্রাহক ${payload.fullName} (${payload.pppoeUsername}) যুক্ত করেছেন`,
        actorUser,
      });
      return 'নতুন গ্রাহক সফলভাবে যুক্ত হয়েছে।';
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }
}

export async function deleteCustomerRecord(
  workspaceId: string,
  customerId: string,
  customerName?: string,
  actorUser?: UserInfo
): Promise<string> {
  const docPath = `workspaces/${workspaceId}/customers/${customerId}`;
  try {
    await runTransaction(db, async (tx) => {
      const wsRef = doc(db, 'workspaces', workspaceId);
      const custRef = doc(db, 'workspaces', workspaceId, 'customers', customerId);
      const wsSnap = await tx.get(wsRef);
      const currentCount = wsSnap.exists() ? Number(wsSnap.data().customerCount ?? 0) : 0;
      tx.delete(custRef);
      tx.update(wsRef, {
        customerCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
    });
    void logWorkspaceActivity({
      workspaceId,
      action: 'customer_delete',
      targetName: customerName || customerId,
      summary: `গ্রাহক ${customerName || customerId} মুছে ফেলেছেন`,
      actorUser,
    });
    return 'গ্রাহক তালিকা থেকে মুছে ফেলা হয়েছে।';
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function deleteCustomersBulkBySuperAdmin(params: {
  workspaceId: string;
  customerIds: string[];
  totalWorkspaceCustomers?: number;
  onProgress?: (deletedCount: number, totalCount: number) => void;
}): Promise<string> {
  const currentEmail = (auth.currentUser?.email || '').trim().toLowerCase();
  if (!auth.currentUser?.emailVerified || currentEmail !== SUPER_ADMIN_EMAIL) {
    throw new Error('শুধুমাত্র সুপার অ্যাডমিন একসাথে একাধিক গ্রাহক মুছতে পারবেন।');
  }

  const uniqueIds = Array.from(
    new Set(params.customerIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    throw new Error('মুছে ফেলার জন্য অন্তত একজন গ্রাহক নির্বাচন করুন।');
  }

  const { workspaceId, totalWorkspaceCustomers, onProgress } = params;
  const basePath = `workspaces/${workspaceId}/customers`;

  try {
    const CHUNK_SIZE = 350;
    let deletedCount = 0;

    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const customerId of chunk) {
        batch.delete(doc(db, 'workspaces', workspaceId, 'customers', customerId));
      }
      await batch.commit();
      deletedCount += chunk.length;
      onProgress?.(deletedCount, uniqueIds.length);
    }

    const wsRef = doc(db, 'workspaces', workspaceId);
    const wsSnap = await getDoc(wsRef);
    const prevCount = wsSnap.exists() ? Number(wsSnap.data().customerCount ?? 0) : 0;
    const isFullClear =
      typeof totalWorkspaceCustomers === 'number' &&
      totalWorkspaceCustomers > 0 &&
      uniqueIds.length >= totalWorkspaceCustomers;
    const nextCount = isFullClear ? 0 : Math.max(0, prevCount - uniqueIds.length);

    await updateDoc(wsRef, {
      customerCount: nextCount,
      updatedAt: serverTimestamp(),
    });

    return `${uniqueIds.length} জন গ্রাহক সফলভাবে তালিকা থেকে মুছে ফেলা হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, basePath);
  }
}

export async function collectBillRecord(
  workspaceId: string,
  customer: Customer,
  payload: {
    amount: number;
    discount?: number;
    isPartial?: boolean;
    method: Payment['method'];
    extendMonth: boolean;
    customNewExpiry: string;
    reEnableStatus: boolean;
    note: string;
  },
  collectorUser: UserInfo
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('অ্যাকাউন্ট সেশন পাওয়া যায়নি।');
  }

  const amount = Math.max(0, Number(payload.amount) || 0);
  const discount = Math.max(0, Number(payload.discount) || 0);
  const totalSettled = amount + discount;
  if (totalSettled <= 0) {
    throw new Error('জমা বা ছাড়ের পরিমাণ অবশ্যই ১ টাকা বা তার বেশি হতে হবে।');
  }

  const today = getTodayDhakaYmd();
  const previousBalance = Number(customer.balance) || 0;
  const newBalance = previousBalance + totalSettled;
  const previousExpiry = normalizeYmd(customer.expiry_date, today);
  const newExpiry = payload.extendMonth
    ? normalizeYmd(payload.customNewExpiry, previousExpiry)
    : previousExpiry;
  const nextStatus: 'active' | 'disabled' =
    customer.status === 'disabled' && payload.reEnableStatus ? 'active' : customer.status;
  const isPartial = Boolean(payload.isPartial);

  const payId = makeDocId('pay');
  const payPath = `workspaces/${workspaceId}/payments/${payId}`;

  try {
    const batch = writeBatch(db);
    // Collector-safe subset of fields on customer doc: balance, expiryDate, status, updatedAt
    const customerUpdatePayload: Record<string, unknown> = {
      balance: newBalance,
      expiryDate: newExpiry,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (customer.due_recharge_active && (!isPartial || newBalance >= 0)) {
      customerUpdatePayload.dueRechargeActive = false;
    }
    batch.update(doc(db, 'workspaces', workspaceId, 'customers', customer.id), customerUpdatePayload);
    batch.set(doc(db, 'workspaces', workspaceId, 'payments', payId), {
      customerId: sanitizeDocId(customer.id, 'cust'),
      customerCode: truncateStr(customer.customer_code, 40),
      pppoeUsername: truncateStr(customer.pppoe_username, 80),
      fullName: truncateStr(customer.full_name, 120),
      amount,
      discount,
      isPartial,
      area: truncateStr(customer.area, 80, ''),
      pop: truncateStr(customer.pop, 80, ''),
      method: payload.method,
      previousBalance,
      newBalance,
      previousExpiry,
      newExpiry,
      collectedBy: truncateStr(collectorUser.fullName || collectorUser.email || 'Staff', 120, 'Staff'),
      collectedByUid: uid,
      note: truncateStr(payload.note, 240, ''),
      paidAt: formatDhakaNowDateTime(),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'workspaces', workspaceId), {
      paymentCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const parts: string[] = [`৳${amount.toLocaleString('en-US')}`];
    if (discount > 0) parts.push(`ছাড় ৳${discount.toLocaleString('en-US')}`);
    if (isPartial) parts.push('আংশিক');
    void logWorkspaceActivity({
      workspaceId,
      action: 'bill_collect',
      targetName: customer.full_name,
      summary: `${customer.full_name}-এর বিল আদায় (${parts.join(', ')})`,
      actorUser: collectorUser,
    });

    const discountText = discount > 0 ? ` (ছাড় ৳${discount.toLocaleString('en-US')})` : '';
    const partialText = isPartial ? ' [আংশিক]' : '';
    return `${customer.full_name}-এর ৳${amount.toLocaleString('en-US')} বিল আদায় সফল হয়েছে${discountText}${partialText}।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, payPath);
  }
}

export async function grantDueRecharge(
  workspaceId: string,
  customer: Customer,
  payload: {
    newExpiry: string;
    note: string;
  },
  actorUser: UserInfo
): Promise<string> {
  if (!auth.currentUser?.uid) {
    throw new Error('অ্যাকাউন্ট সেশন পাওয়া যায়নি।');
  }
  if (actorUser.role !== 'super_admin' && actorUser.role !== 'owner') {
    throw new Error('শুধুমাত্র ISP অ্যাডমিন DUE রিচার্জ দিতে পারবেন।');
  }

  const today = getTodayDhakaYmd();
  const safeNewExpiry = normalizeYmd(payload.newExpiry, today);
  const safeNote = truncateStr(payload.note, 200, '');
  const actorName = truncateStr(actorUser.fullName || actorUser.email || 'Admin', 120, 'Admin');
  const custRef = doc(db, 'workspaces', workspaceId, 'customers', customer.id);
  const custPath = `workspaces/${workspaceId}/customers/${customer.id}`;

  try {
    await updateDoc(custRef, {
      expiryDate: safeNewExpiry,
      status: 'active',
      dueRechargeActive: true,
      dueRechargeUntil: safeNewExpiry,
      dueRechargeNote: safeNote,
      dueRechargeBy: actorName,
      dueRechargeAt: formatDhakaNowDateTime(),
      updatedAt: serverTimestamp(),
    });

    const summaryParts = [
      `${customer.full_name}-কে DUE রিচার্জ দেওয়া হয়েছে (মেয়াদ: ${customer.expiry_date} → ${safeNewExpiry})`,
    ];
    if (safeNote) summaryParts.push(`মন্তব্য: ${safeNote}`);
    void logWorkspaceActivity({
      workspaceId,
      action: 'due_recharge',
      targetName: customer.full_name,
      summary: summaryParts.join(' · '),
      actorUser,
    });

    return `${customer.full_name}-কে DUE রিচার্জ দেওয়া হয়েছে (নতুন মেয়াদ: ${safeNewExpiry})। বকেয়া ব্যালেন্স অপরিবর্তিত রয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, custPath);
  }
}

export async function clearDueRecharge(
  workspaceId: string,
  customer: Customer,
  actorUser: UserInfo
): Promise<string> {
  if (!auth.currentUser?.uid) {
    throw new Error('অ্যাকাউন্ট সেশন পাওয়া যায়নি।');
  }
  if (actorUser.role !== 'super_admin' && actorUser.role !== 'owner') {
    throw new Error('শুধুমাত্র ISP অ্যাডমিন DUE রিচার্জ চিহ্ন সরাতে পারবেন।');
  }

  const custRef = doc(db, 'workspaces', workspaceId, 'customers', customer.id);
  const custPath = `workspaces/${workspaceId}/customers/${customer.id}`;

  try {
    await updateDoc(custRef, {
      dueRechargeActive: false,
      updatedAt: serverTimestamp(),
    });

    void logWorkspaceActivity({
      workspaceId,
      action: 'due_recharge',
      targetName: customer.full_name,
      summary: `${customer.full_name}-এর DUE রিচার্জ চিহ্ন সরানো হয়েছে`,
      actorUser,
    });

    return `${customer.full_name}-এর DUE রিচার্জ চিহ্ন সরানো হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, custPath);
  }
}

export async function updatePaymentRecord(
  workspaceId: string,
  payment: Payment,
  payload: {
    amount: number;
    discount: number;
    isPartial: boolean;
    method: Payment['method'];
    newExpiry: string;
    paidAt: string;
    note: string;
    syncCustomerBalance: boolean;
    syncCustomerExpiry: boolean;
  },
  actorUser: UserInfo
): Promise<string> {
  if (!auth.currentUser?.uid) {
    throw new Error('অ্যাকাউন্ট সেশন পাওয়া যায়নি।');
  }
  if (actorUser.role !== 'super_admin' && actorUser.role !== 'owner') {
    throw new Error('শুধুমাত্র ISP অ্যাডমিন পেমেন্ট তথ্য এডিট করতে পারবেন।');
  }

  const amount = Math.max(0, Number(payload.amount) || 0);
  const discount = Math.max(0, Number(payload.discount) || 0);
  const newTotalSettled = amount + discount;
  if (newTotalSettled <= 0) {
    throw new Error('জমা বা ছাড়ের পরিমাণ অবশ্যই ১ টাকা বা তার বেশি হতে হবে।');
  }

  const payRef = doc(db, 'workspaces', workspaceId, 'payments', payment.id);
  const custRef = doc(db, 'workspaces', workspaceId, 'customers', payment.customer_id);
  const payPath = `workspaces/${workspaceId}/payments/${payment.id}`;

  try {
    let customerAdjusted = false;
    let delta = 0;

    await runTransaction(db, async (tx) => {
      const paySnap = await tx.get(payRef);
      if (!paySnap.exists()) {
        throw new Error('পেমেন্ট রেকর্ডটি পাওয়া যায়নি।');
      }
      const custSnap = payment.customer_id ? await tx.get(custRef) : null;
      const payData = paySnap.data();

      const oldAmount = Number(payData.amount ?? payment.amount) || 0;
      const oldDiscount = Number(payData.discount ?? payment.discount ?? 0) || 0;
      const oldTotalSettled = oldAmount + oldDiscount;
      delta = newTotalSettled - oldTotalSettled;

      const previousBalance = Number(payData.previousBalance ?? payment.previous_balance) || 0;
      const newBalanceOnPayment = previousBalance + newTotalSettled;
      const safeNewExpiry = normalizeYmd(
        payload.newExpiry,
        String(payData.newExpiry ?? payment.new_expiry)
      );
      const safePaidAt = truncateStr(payload.paidAt, 25, String(payData.paidAt ?? payment.paid_at));

      tx.update(payRef, {
        amount,
        discount,
        isPartial: Boolean(payload.isPartial),
        method: payload.method,
        newBalance: newBalanceOnPayment,
        newExpiry: safeNewExpiry,
        note: truncateStr(payload.note, 240, ''),
        paidAt: safePaidAt,
      });

      if (custSnap && custSnap.exists()) {
        const custUpdates: Record<string, unknown> = {};
        if (payload.syncCustomerBalance && delta !== 0) {
          const liveBalance = Number(custSnap.data().balance ?? 0) || 0;
          custUpdates.balance = liveBalance + delta;
        }
        if (payload.syncCustomerExpiry) {
          custUpdates.expiryDate = safeNewExpiry;
        }
        if (Object.keys(custUpdates).length > 0) {
          custUpdates.updatedAt = serverTimestamp();
          tx.update(custRef, custUpdates);
          customerAdjusted = true;
        }
      }
    });

    const summaryParts: string[] = [
      `${payment.full_name}-এর পেমেন্ট এডিট (৳${(Number(payment.amount) || 0).toLocaleString('en-US')} → ৳${amount.toLocaleString('en-US')})`,
    ];
    if (discount > 0) summaryParts.push(`ছাড় ৳${discount.toLocaleString('en-US')}`);
    if (customerAdjusted && delta !== 0) {
      summaryParts.push(`ব্যালেন্স ${delta > 0 ? '+' : '-'}৳${Math.abs(delta).toLocaleString('en-US')}`);
    }

    void logWorkspaceActivity({
      workspaceId,
      action: 'payment_update',
      targetName: payment.full_name,
      summary: summaryParts.join(', '),
      actorUser,
    });

    return `${payment.full_name}-এর পেমেন্ট তথ্য সফলভাবে আপডেট হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, payPath);
  }
}

export async function deletePaymentRecord(
  workspaceId: string,
  payment: Payment,
  options: {
    revertBalance: boolean;
    revertExpiry: boolean;
    reason?: string;
  },
  actorUser: UserInfo
): Promise<string> {
  if (!auth.currentUser?.uid) {
    throw new Error('অ্যাকাউন্ট সেশন পাওয়া যায়নি।');
  }
  if (actorUser.role !== 'super_admin' && actorUser.role !== 'owner') {
    throw new Error('শুধুমাত্র ISP অ্যাডমিন পেমেন্ট তথ্য ডিলেট করতে পারবেন।');
  }

  const payRef = doc(db, 'workspaces', workspaceId, 'payments', payment.id);
  const custRef = doc(db, 'workspaces', workspaceId, 'customers', payment.customer_id);
  const wsRef = doc(db, 'workspaces', workspaceId);
  const payPath = `workspaces/${workspaceId}/payments/${payment.id}`;

  try {
    let revertedBalance = false;
    let revertedExpiry = false;
    let deletedAmount = Number(payment.amount) || 0;
    let deletedDiscount = Number(payment.discount ?? 0) || 0;

    await runTransaction(db, async (tx) => {
      const paySnap = await tx.get(payRef);
      if (!paySnap.exists()) {
        throw new Error('পেমেন্ট রেকর্ডটি ইতিমধ্যেই মুছে ফেলা হয়েছে।');
      }
      const custSnap = payment.customer_id ? await tx.get(custRef) : null;
      const wsSnap = await tx.get(wsRef);

      const payData = paySnap.data();
      deletedAmount = Number(payData.amount ?? payment.amount) || 0;
      deletedDiscount = Number(payData.discount ?? payment.discount ?? 0) || 0;
      const totalSettled = deletedAmount + deletedDiscount;

      tx.delete(payRef);

      if (custSnap && custSnap.exists()) {
        const custUpdates: Record<string, unknown> = {};
        if (options.revertBalance && totalSettled > 0) {
          const liveBalance = Number(custSnap.data().balance ?? 0) || 0;
          custUpdates.balance = liveBalance - totalSettled;
          revertedBalance = true;
        }
        if (options.revertExpiry && payData.previousExpiry) {
          const safePrevExpiry = normalizeYmd(
            payData.previousExpiry,
            String(custSnap.data().expiryDate ?? '')
          );
          custUpdates.expiryDate = safePrevExpiry;
          revertedExpiry = true;
        }
        if (Object.keys(custUpdates).length > 0) {
          custUpdates.updatedAt = serverTimestamp();
          tx.update(custRef, custUpdates);
        }
      }

      if (wsSnap.exists()) {
        const currentCount = Number(wsSnap.data().paymentCount ?? 0) || 0;
        tx.update(wsRef, {
          paymentCount: Math.max(0, currentCount - 1),
          updatedAt: serverTimestamp(),
        });
      }
    });

    const summaryParts: string[] = [
      `${payment.full_name}-এর ৳${deletedAmount.toLocaleString('en-US')} পেমেন্ট মোছা হয়েছে`,
    ];
    if (deletedDiscount > 0) {
      summaryParts.push(`ছাড় ৳${deletedDiscount.toLocaleString('en-US')}`);
    }
    if (revertedBalance) summaryParts.push('ব্যালেন্স সমন্বয়কৃত');
    if (revertedExpiry) summaryParts.push('মেয়াদ পূর্বাবস্থায়');
    if (options.reason) summaryParts.push(`কারণ: ${options.reason}`);

    void logWorkspaceActivity({
      workspaceId,
      action: 'payment_delete',
      targetName: payment.full_name,
      summary: summaryParts.join(' · '),
      actorUser,
    });

    return `${payment.full_name}-এর ৳${deletedAmount.toLocaleString('en-US')} পেমেন্ট রেকর্ডটি মুছে ফেলা হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, payPath);
  }
}

export async function fetchWorkspaceSettings(workspaceId: string): Promise<RouterSettings> {
  const wsPath = `workspaces/${workspaceId}`;
  const privPath = `workspaces/${workspaceId}/private/settings`;
  try {
    const [wsSnap, privSnap] = await Promise.all([
      getDoc(doc(db, 'workspaces', workspaceId)),
      getDoc(doc(db, 'workspaces', workspaceId, 'private', 'settings')),
    ]);
    const ws = wsSnap.exists() ? wsSnap.data() : {};
    const priv = privSnap.exists() ? privSnap.data() : {};
    return {
      company_name: String(ws.companyName || ws.name || DEFAULT_COMPANY_NAME),
      company_address: String(ws.companyAddress || DEFAULT_COMPANY_ADDRESS),
      company_phone: String(ws.companyPhone || DEFAULT_COMPANY_PHONE),
      mikrotik_host: '',
      mikrotik_port: 8728,
      mikrotik_user: '',
      has_mikrotik_password: false,
      auto_disable_enabled: false,
      sms_api_url: String(priv.smsApiUrl || ''),
      sms_sender_id: String(priv.smsSenderId || ''),
      has_sms_api_key: Boolean(priv.smsApiKey),
      updated_at: ws.updatedAt ? timestampToIso(ws.updatedAt) : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${wsPath} | ${privPath}`);
  }
}

export async function saveWorkspaceSettings(
  workspaceId: string,
  data: {
    company_name: string;
    company_address: string;
    company_phone: string;
    sms_api_url: string;
    sms_sender_id: string;
    sms_api_key: string;
  }
): Promise<string> {
  const wsRef = doc(db, 'workspaces', workspaceId);
  const privRef = doc(db, 'workspaces', workspaceId, 'private', 'settings');
  try {
    const privSnap = await getDoc(privRef);
    const existingApiKey = privSnap.exists() ? String(privSnap.data().smsApiKey || '') : '';
    const nextCompanyName = truncateStr(data.company_name, 140, DEFAULT_COMPANY_NAME);

    const batch = writeBatch(db);
    batch.update(wsRef, {
      name: truncateStr(nextCompanyName, 120, DEFAULT_COMPANY_NAME),
      companyName: nextCompanyName,
      companyAddress: truncateStr(data.company_address, 240, ''),
      companyPhone: truncateStr(data.company_phone, 40, ''),
      updatedAt: serverTimestamp(),
    });
    batch.set(privRef, {
      smsApiUrl: truncateStr(data.sms_api_url, 300, ''),
      smsSenderId: truncateStr(data.sms_sender_id, 60, ''),
      smsApiKey: data.sms_api_key.trim() ? truncateStr(data.sms_api_key, 160) : existingApiKey,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return 'সেটিংস সফলভাবে সংরক্ষণ করা হয়েছে।';
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/private/settings`);
  }
}

export async function fetchDefaultPackages(): Promise<PackageItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'defaultPackages'), limit(200)));
    return snap.docs
      .map((d) => mapPackageDoc(d.id, d.data(), 'default'))
      .filter((p) => p.name.trim().length > 0)
      .sort((a, b) => a.monthly_price - b.monthly_price || a.name.localeCompare(b.name, 'bn'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'defaultPackages');
  }
}

export async function addDefaultPackageBySuperAdmin(pkg: {
  name: string;
  speed_label: string;
  monthly_price: number;
}): Promise<PackageItem> {
  const cleanName = truncateStr(pkg.name, 80);
  if (!cleanName) {
    throw new Error('অনুগ্রহ করে প্যাকেজের নাম লিখুন।');
  }
  const existing = await fetchDefaultPackages();
  const duplicate = existing.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (duplicate) {
    return duplicate;
  }
  const pkgId = makeDocId('pkg');
  const speedLabel = truncateStr(pkg.speed_label, 80, '');
  const monthlyPrice = Math.max(1, Number(pkg.monthly_price) || 1);
  const pkgPath = `defaultPackages/${pkgId}`;
  try {
    await setDoc(doc(db, 'defaultPackages', pkgId), {
      name: cleanName,
      speedLabel,
      monthlyPrice,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: pkgId,
      name: cleanName,
      mikrotik_profile: speedLabel || cleanName,
      speed_label: speedLabel,
      monthly_price: monthlyPrice,
      source: 'default',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, pkgPath);
  }
}

export async function deleteDefaultPackageBySuperAdmin(pkgId: string): Promise<void> {
  const pkgPath = `defaultPackages/${pkgId}`;
  try {
    await deleteDoc(doc(db, 'defaultPackages', pkgId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pkgPath);
  }
}

export async function fetchWorkspacePackages(workspaceId: string): Promise<PackageItem[]> {
  const pkgPath = `workspaces/${workspaceId}/packages`;
  try {
    const snap = await getDocs(query(collection(db, 'workspaces', workspaceId, 'packages'), limit(200)));
    return snap.docs
      .map((d) => mapPackageDoc(d.id, d.data(), 'workspace'))
      .filter((p) => p.name.trim().length > 0)
      .sort((a, b) => a.monthly_price - b.monthly_price || a.name.localeCompare(b.name, 'bn'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, pkgPath);
  }
}

export async function addWorkspacePackage(
  workspaceId: string,
  pkg: { name: string; speed_label: string; monthly_price: number }
): Promise<PackageItem> {
  const cleanName = truncateStr(pkg.name, 80);
  if (!cleanName) {
    throw new Error('অনুগ্রহ করে প্যাকেজের নাম লিখুন।');
  }
  const [defaultPackages, workspacePackages] = await Promise.all([
    fetchDefaultPackages(),
    fetchWorkspacePackages(workspaceId),
  ]);
  const existingDefault = defaultPackages.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (existingDefault) {
    return existingDefault;
  }
  const existingCustom = workspacePackages.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (existingCustom) {
    return existingCustom;
  }

  const pkgId = makeDocId('pkg');
  const speedLabel = truncateStr(pkg.speed_label, 80, '');
  const monthlyPrice = Math.max(1, Number(pkg.monthly_price) || 1);
  const pkgPath = `workspaces/${workspaceId}/packages/${pkgId}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'packages', pkgId), {
      name: cleanName,
      speedLabel,
      monthlyPrice,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: pkgId,
      name: cleanName,
      mikrotik_profile: speedLabel || cleanName,
      speed_label: speedLabel,
      monthly_price: monthlyPrice,
      source: 'workspace',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, pkgPath);
  }
}

export async function deleteWorkspacePackage(workspaceId: string, pkgId: string): Promise<void> {
  const pkgPath = `workspaces/${workspaceId}/packages/${pkgId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'packages', pkgId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pkgPath);
  }
}

function mapAreaDoc(
  id: string,
  data: Record<string, unknown>,
  source: 'default' | 'workspace'
): AreaItem {
  return {
    id,
    name: String(data.name ?? '').trim(),
    source,
  };
}

export async function fetchDefaultAreas(): Promise<AreaItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'defaultAreas'), limit(200)));
    return snap.docs
      .map((d) => mapAreaDoc(d.id, d.data(), 'default'))
      .filter((a) => a.name.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'bn'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'defaultAreas');
  }
}

export async function fetchWorkspaceAreas(workspaceId: string): Promise<AreaItem[]> {
  const areasPath = `workspaces/${workspaceId}/areas`;
  try {
    const snap = await getDocs(query(collection(db, 'workspaces', workspaceId, 'areas'), limit(200)));
    return snap.docs
      .map((d) => mapAreaDoc(d.id, d.data(), 'workspace'))
      .filter((a) => a.name.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'bn'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, areasPath);
  }
}

export async function addDefaultAreaBySuperAdmin(name: string): Promise<AreaItem> {
  const cleanName = truncateStr(name, 80);
  if (!cleanName) {
    throw new Error('অনুগ্রহ করে এলাকার নাম লিখুন।');
  }
  const existing = await fetchDefaultAreas();
  const duplicate = existing.find((a) => a.name.toLowerCase() === cleanName.toLowerCase());
  if (duplicate) {
    return duplicate;
  }
  const areaId = makeDocId('area');
  const areaPath = `defaultAreas/${areaId}`;
  try {
    await setDoc(doc(db, 'defaultAreas', areaId), {
      name: cleanName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: areaId, name: cleanName, source: 'default' };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, areaPath);
  }
}

export async function deleteDefaultAreaBySuperAdmin(areaId: string): Promise<void> {
  const areaPath = `defaultAreas/${areaId}`;
  try {
    await deleteDoc(doc(db, 'defaultAreas', areaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, areaPath);
  }
}

export async function addWorkspaceArea(workspaceId: string, name: string): Promise<AreaItem> {
  const cleanName = truncateStr(name, 80);
  if (!cleanName) {
    throw new Error('অনুগ্রহ করে এলাকার নাম লিখুন।');
  }
  const [defaultAreas, workspaceAreas] = await Promise.all([
    fetchDefaultAreas(),
    fetchWorkspaceAreas(workspaceId),
  ]);
  const existingDefault = defaultAreas.find((a) => a.name.toLowerCase() === cleanName.toLowerCase());
  if (existingDefault) {
    return existingDefault;
  }
  const existingCustom = workspaceAreas.find((a) => a.name.toLowerCase() === cleanName.toLowerCase());
  if (existingCustom) {
    return existingCustom;
  }
  const areaId = makeDocId('area');
  const areaPath = `workspaces/${workspaceId}/areas/${areaId}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'areas', areaId), {
      name: cleanName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: areaId, name: cleanName, source: 'workspace' };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, areaPath);
  }
}

export async function deleteWorkspaceArea(workspaceId: string, areaId: string): Promise<void> {
  const areaPath = `workspaces/${workspaceId}/areas/${areaId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'areas', areaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, areaPath);
  }
}

function mapPopDoc(
  id: string,
  data: Record<string, unknown>,
  source: 'default' | 'workspace'
): PopItem {
  return {
    id,
    name: String(data.name ?? '').trim(),
    source,
  };
}

export async function fetchDefaultPops(): Promise<PopItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'defaultPops'), limit(200)));
    return snap.docs
      .map((d) => mapPopDoc(d.id, d.data(), 'default'))
      .filter((p) => p.name.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'bn'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'defaultPops');
  }
}

export async function fetchWorkspacePops(workspaceId: string): Promise<PopItem[]> {
  const popsPath = `workspaces/${workspaceId}/pops`;
  try {
    const snap = await getDocs(query(collection(db, 'workspaces', workspaceId, 'pops'), limit(200)));
    return snap.docs
      .map((d) => mapPopDoc(d.id, d.data(), 'workspace'))
      .filter((p) => p.name.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'bn'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, popsPath);
  }
}

export async function addDefaultPopBySuperAdmin(name: string): Promise<PopItem> {
  const cleanName = truncateStr(name, 80);
  if (!cleanName) {
    throw new Error('অনুগ্রহ করে POP-এর নাম লিখুন।');
  }
  const existing = await fetchDefaultPops();
  const duplicate = existing.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (duplicate) {
    return duplicate;
  }
  const popId = makeDocId('pop');
  const popPath = `defaultPops/${popId}`;
  try {
    await setDoc(doc(db, 'defaultPops', popId), {
      name: cleanName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: popId, name: cleanName, source: 'default' };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, popPath);
  }
}

export async function deleteDefaultPopBySuperAdmin(popId: string): Promise<void> {
  const popPath = `defaultPops/${popId}`;
  try {
    await deleteDoc(doc(db, 'defaultPops', popId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, popPath);
  }
}

export async function addWorkspacePop(workspaceId: string, name: string): Promise<PopItem> {
  const cleanName = truncateStr(name, 80);
  if (!cleanName) {
    throw new Error('অনুগ্রহ করে POP-এর নাম লিখুন।');
  }
  const [defaultPops, workspacePops] = await Promise.all([
    fetchDefaultPops(),
    fetchWorkspacePops(workspaceId),
  ]);
  const existingDefault = defaultPops.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (existingDefault) {
    return existingDefault;
  }
  const existingCustom = workspacePops.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (existingCustom) {
    return existingCustom;
  }
  const popId = makeDocId('pop');
  const popPath = `workspaces/${workspaceId}/pops/${popId}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'pops', popId), {
      name: cleanName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: popId, name: cleanName, source: 'workspace' };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, popPath);
  }
}

export async function deleteWorkspacePop(workspaceId: string, popId: string): Promise<void> {
  const popPath = `workspaces/${workspaceId}/pops/${popId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'pops', popId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, popPath);
  }
}

// TEAM & GRANULAR STAFF RBAC (Google Email Invites + Members)
export async function fetchWorkspaceTeam(workspaceId: string): Promise<WorkspaceUser[]> {
  const currentUid = auth.currentUser?.uid || '';
  const currentEmail = (auth.currentUser?.email || '').trim().toLowerCase();
  const isSuper = currentEmail === SUPER_ADMIN_EMAIL && Boolean(auth.currentUser?.emailVerified);

  let membersSnap;
  try {
    membersSnap = await getDocs(query(collection(db, 'workspaces', workspaceId, 'members'), limit(100)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${workspaceId}/members`);
  }

  let wsInvitesSnap;
  try {
    wsInvitesSnap = await getDocs(query(collection(db, 'workspaces', workspaceId, 'invites'), limit(100)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${workspaceId}/invites`);
  }

  let legacyInvitesDocs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    const wsOwnerUid = wsSnap.exists() ? String(wsSnap.data().ownerUid || '') : '';
    if (isSuper) {
      const legacySnap = await getDocs(
        query(collection(db, 'staffInvites'), where('workspaceId', '==', workspaceId), limit(100))
      );
      legacyInvitesDocs = legacySnap.docs;
    } else if (currentUid && wsOwnerUid === currentUid) {
      const legacySnap = await getDocs(
        query(
          collection(db, 'staffInvites'),
          where('workspaceId', '==', workspaceId),
          where('ownerUid', '==', currentUid),
          limit(100)
        )
      );
      legacyInvitesDocs = legacySnap.docs;
    }
  } catch {
    // Legacy top-level invites fallback is optional when workspace-scoped invites exist
  }

  const result: WorkspaceUser[] = [];
  const acceptedInviteIds = new Set<string>();

  for (const d of membersSnap.docs) {
    const m = d.data();
    const inviteId = String(m.inviteId || '');
    if (inviteId) acceptedInviteIds.add(inviteId);
    const email = String(m.email || '');
    result.push({
      id: d.id,
      username: email.split('@')[0] || d.id.slice(0, 8),
      full_name: String(m.fullName || email),
      email,
      role: email.toLowerCase() === SUPER_ADMIN_EMAIL ? 'super_admin' : m.role === 'owner' ? 'owner' : 'staff',
      approval_status: m.approvalStatus === 'suspended' ? 'suspended' : 'approved',
      permissions:
        m.role === 'owner'
          ? { ...ALL_TRUE_PERMISSIONS }
          : toUiPermissions(m.permissions as Partial<FirestorePermissions>),
      has_google: 1,
      created_at: timestampToIso(m.createdAt),
      inviteId: inviteId || undefined,
      isPendingInvite: false,
    });
  }

  const mergedInvites = new Map<string, Record<string, unknown>>();
  for (const d of legacyInvitesDocs) {
    mergedInvites.set(d.id, d.data());
  }
  for (const d of wsInvitesSnap.docs) {
    mergedInvites.set(d.id, d.data());
  }

  for (const [invId, inv] of mergedInvites.entries()) {
    if (inv.acceptedUid || acceptedInviteIds.has(invId)) continue;
    const email = String(inv.email || '');
    result.push({
      id: `inv_${invId}`,
      username: email.split('@')[0] || 'invited',
      full_name: String(inv.fullName || email),
      email,
      role: inv.role === 'owner' ? 'owner' : 'staff',
      approval_status: inv.approvalStatus === 'suspended' ? 'suspended' : 'approved',
      permissions:
        inv.role === 'owner'
          ? { ...ALL_TRUE_PERMISSIONS }
          : toUiPermissions(inv.permissions as Partial<FirestorePermissions>),
      has_google: 1,
      created_at: timestampToIso(inv.createdAt),
      inviteId: invId,
      isPendingInvite: true,
    });
  }

  return result.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function inviteWorkspaceStaff(params: {
  workspaceId: string;
  fullName: string;
  email: string;
  role: 'staff' | 'owner';
  permissions: StaffPermissions;
}): Promise<string> {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('স্টাফের সঠিক Google (Gmail) ইমেইল লিখুন।');
  }

  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', params.workspaceId));
    if (!wsSnap.exists()) {
      throw new Error('ওয়ার্কস্পেস পাওয়া যায়নি।');
    }
    const wsData = wsSnap.data();
    const ownerUid = String(wsData.ownerUid || auth.currentUser?.uid || '');
    const workspaceName = truncateStr(wsData.companyName || wsData.name, 140, DEFAULT_COMPANY_NAME);

    const [membersSnap, wsInvitesSnap] = await Promise.all([
      getDocs(query(collection(db, 'workspaces', params.workspaceId, 'members'), limit(100))),
      getDocs(query(collection(db, 'workspaces', params.workspaceId, 'invites'), limit(100))),
    ]);

    const duplicateMember = membersSnap.docs.find(
      (d) => String(d.data().email || '').toLowerCase() === cleanEmail
    );
    const duplicateInvite = wsInvitesSnap.docs.find(
      (d) => String(d.data().email || '').toLowerCase() === cleanEmail
    );
    if (duplicateMember || duplicateInvite) {
      throw new Error('এই Google ইমেইলটি ইতিমধ্যে এই ওয়ার্কস্পেসে আমন্ত্রিত বা যুক্ত আছে।');
    }

    const inviteId = makeDocId('inv');
    const perms =
      params.role === 'owner'
        ? toFirestorePermissions(ALL_TRUE_PERMISSIONS)
        : toFirestorePermissions(params.permissions);

    const invitePayload = {
      workspaceId: params.workspaceId,
      workspaceName,
      ownerUid,
      email: truncateStr(cleanEmail, 160),
      fullName: truncateStr(params.fullName, 120, cleanEmail.split('@')[0]),
      role: params.role,
      approvalStatus: 'approved',
      permissions: perms,
      acceptedUid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'staffInvites', inviteId), invitePayload);
    batch.set(doc(db, 'workspaces', params.workspaceId, 'invites', inviteId), invitePayload);
    await batch.commit();

    return `${params.fullName} (${cleanEmail}) কে আমন্ত্রণ যুক্ত করা হয়েছে। তিনি Google দিয়ে লগইন করলেই এই অনুমতিসহ প্রবেশ করতে পারবেন।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `workspaces/${params.workspaceId}/invites`);
  }
}

export async function updateWorkspaceMemberPermissions(
  workspaceId: string,
  targetUser: WorkspaceUser,
  role: 'staff' | 'owner',
  permissions: StaffPermissions
): Promise<string> {
  const nextPerms =
    role === 'owner'
      ? toFirestorePermissions(ALL_TRUE_PERMISSIONS)
      : toFirestorePermissions(permissions);

  try {
    const batch = writeBatch(db);
    if (!targetUser.isPendingInvite) {
      batch.update(doc(db, 'workspaces', workspaceId, 'members', targetUser.id), {
        role,
        permissions: nextPerms,
        updatedAt: serverTimestamp(),
      });
    }
    if (targetUser.inviteId) {
      const staffInvRef = doc(db, 'staffInvites', targetUser.inviteId);
      const wsInvRef = doc(db, 'workspaces', workspaceId, 'invites', targetUser.inviteId);
      const [staffInvSnap, wsInvSnap] = await Promise.all([getDoc(staffInvRef), getDoc(wsInvRef)]);
      if (staffInvSnap.exists()) {
        batch.update(staffInvRef, {
          role,
          permissions: nextPerms,
          updatedAt: serverTimestamp(),
        });
      }
      if (wsInvSnap.exists()) {
        batch.update(wsInvRef, {
          role,
          permissions: nextPerms,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    return `${targetUser.full_name}-এর রোল ও অনুমতি আপডেট করা হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspaceId}/members/${targetUser.id}`);
  }
}

export async function toggleWorkspaceMemberStatus(
  workspaceId: string,
  targetUser: WorkspaceUser,
  nextStatus: 'approved' | 'suspended'
): Promise<string> {
  try {
    const batch = writeBatch(db);
    if (!targetUser.isPendingInvite) {
      batch.update(doc(db, 'workspaces', workspaceId, 'members', targetUser.id), {
        approvalStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
    }
    if (targetUser.inviteId) {
      const staffInvRef = doc(db, 'staffInvites', targetUser.inviteId);
      const wsInvRef = doc(db, 'workspaces', workspaceId, 'invites', targetUser.inviteId);
      const [staffInvSnap, wsInvSnap] = await Promise.all([getDoc(staffInvRef), getDoc(wsInvRef)]);
      if (staffInvSnap.exists()) {
        batch.update(staffInvRef, {
          approvalStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      if (wsInvSnap.exists()) {
        batch.update(wsInvRef, {
          approvalStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    return nextStatus === 'approved'
      ? `${targetUser.full_name} পুনরায় চালু করা হয়েছে।`
      : `${targetUser.full_name} সাময়িকভাবে স্থগিত করা হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspaceId}/members/${targetUser.id}`);
  }
}

export async function removeWorkspaceMember(
  workspaceId: string,
  targetUser: WorkspaceUser
): Promise<string> {
  try {
    const batch = writeBatch(db);
    if (!targetUser.isPendingInvite) {
      batch.delete(doc(db, 'workspaces', workspaceId, 'members', targetUser.id));
    }
    if (targetUser.inviteId) {
      batch.delete(doc(db, 'staffInvites', targetUser.inviteId));
      batch.delete(doc(db, 'workspaces', workspaceId, 'invites', targetUser.inviteId));
    }
    await batch.commit();
    return `${targetUser.full_name} কে টিম থেকে সরানো হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${workspaceId}/members/${targetUser.id}`);
  }
}

// SUPER ADMIN OPERATIONS
export async function fetchSuperAdminWorkspaces(): Promise<{
  workspaces: WorkspaceSummary[];
  pendingCount: number;
  autoApproveWorkspaces: boolean;
}> {
  try {
    const [wsSnap, autoApproveWorkspaces] = await Promise.all([
      getDocs(query(collection(db, 'workspaces'), limit(200))),
      readAutoApproveConfig(),
    ]);

    const workspaces: WorkspaceSummary[] = wsSnap.docs
      .map((d) => {
        const w = d.data();
        const ownerEmail = String(w.ownerEmail || '');
        const isSuperRow = d.id === HOME_WORKSPACE_ID && ownerEmail.toLowerCase() === SUPER_ADMIN_EMAIL;
        return {
          admin_id: String(w.ownerUid || ''),
          workspace_id: d.id,
          workspace_name: String(w.companyName || w.name || d.id),
          username: ownerEmail.split('@')[0] || 'owner',
          full_name: String(w.ownerName || ''),
          email: ownerEmail,
          has_google: 1,
          role: (isSuperRow ? 'super_admin' : 'owner') as 'super_admin' | 'owner',
          approval_status: (w.approvalStatus || 'pending') as WorkspaceSummary['approval_status'],
          created_at: timestampToIso(w.createdAt),
          customer_count: Number(w.customerCount ?? 0),
          payment_count: Number(w.paymentCount ?? 0),
        };
      })
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    const pendingCount = workspaces.filter((w) => w.approval_status === 'pending').length;
    return { workspaces, pendingCount, autoApproveWorkspaces };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'workspaces');
  }
}

export async function updateWorkspaceApprovalStatus(
  workspaceId: string,
  status: 'approved' | 'rejected' | 'suspended'
): Promise<string> {
  const path = `workspaces/${workspaceId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      approvalStatus: status,
      updatedAt: serverTimestamp(),
    });
    if (status === 'approved') {
      await seedDefaultPackagesForWorkspace(workspaceId);
    }
    return status === 'approved'
      ? 'ওয়ার্কস্পেস অনুমোদন করা হয়েছে।'
      : status === 'suspended'
      ? 'ওয়ার্কস্পেস স্থগিত করা হয়েছে।'
      : 'ওয়ার্কস্পেস বাতিল করা হয়েছে।';
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setAutoApproveWorkspacesConfig(enabled: boolean): Promise<{
  autoApproveWorkspaces: boolean;
  message: string;
}> {
  try {
    await setDoc(doc(db, 'appConfig', 'global'), {
      autoApproveWorkspaces: enabled,
      updatedAt: serverTimestamp(),
    });
    return {
      autoApproveWorkspaces: enabled,
      message: enabled
        ? 'নতুন ISP স্বয়ংক্রিয় অনুমোদন (Auto-Approve) চালু করা হয়েছে।'
        : 'নতুন ISP স্বয়ংক্রিয় অনুমোদন বন্ধ করা হয়েছে — এখন সুপার অ্যাডমিনের অনুমোদন লাগবে।',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'appConfig/global');
  }
}

export async function createWorkspaceBySuperAdmin(params: {
  companyName: string;
  ownerName: string;
  ownerGoogleEmail: string;
}): Promise<string> {
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('সুপার অ্যাডমিন সেশন পাওয়া যায়নি।');
  }

  const wsId = makeDocId('ws');
  const cleanCompany = truncateStr(params.companyName, 120);
  const cleanOwnerName = truncateStr(params.ownerName, 120, 'ISP Owner');
  const cleanInviteEmail = params.ownerGoogleEmail.trim().toLowerCase();

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', wsId), {
      name: cleanCompany,
      ownerUid: current.uid,
      ownerEmail: current.email.toLowerCase(),
      ownerName: cleanOwnerName,
      approvalStatus: 'approved',
      companyName: truncateStr(cleanCompany, 140),
      companyAddress: 'বাংলাদেশ',
      companyPhone: '01700-000000',
      customerCount: 0,
      paymentCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', wsId, 'members', current.uid), {
      uid: current.uid,
      workspaceId: wsId,
      inviteId: '',
      email: current.email.toLowerCase(),
      fullName: current.displayName || 'Super Admin',
      role: 'owner',
      approvalStatus: 'approved',
      permissions: toFirestorePermissions(ALL_TRUE_PERMISSIONS),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', wsId, 'private', 'settings'), {
      smsApiUrl: '',
      smsSenderId: '',
      smsApiKey: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await seedDefaultPackagesForWorkspace(wsId);

    if (cleanInviteEmail && cleanInviteEmail !== current.email.toLowerCase()) {
      const invId = makeDocId('inv');
      const invitePayload = {
        workspaceId: wsId,
        workspaceName: truncateStr(cleanCompany, 140),
        ownerUid: current.uid,
        email: truncateStr(cleanInviteEmail, 160),
        fullName: cleanOwnerName,
        role: 'owner',
        approvalStatus: 'approved',
        permissions: toFirestorePermissions(ALL_TRUE_PERMISSIONS),
        acceptedUid: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const invBatch = writeBatch(db);
      invBatch.set(doc(db, 'staffInvites', invId), invitePayload);
      invBatch.set(doc(db, 'workspaces', wsId, 'invites', invId), invitePayload);
      await invBatch.commit();
    }

    return cleanInviteEmail
      ? `নতুন ওয়ার্কস্পেস "${cleanCompany}" তৈরি হয়েছে এবং ${cleanInviteEmail} কে মালিক হিসেবে যুক্ত করা হয়েছে।`
      : `নতুন ওয়ার্কস্পেস "${cleanCompany}" সফলভাবে তৈরি হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}`);
  }
}

export async function switchSuperAdminActiveWorkspace(
  currentUser: UserInfo,
  targetWorkspaceId: string
): Promise<{ user: UserInfo; message: string }> {
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', targetWorkspaceId));
    if (!wsSnap.exists()) {
      throw new Error('টার্গেট ওয়ার্কস্পেস পাওয়া যায়নি।');
    }
    const ws = wsSnap.data();
    if (ws.approvalStatus !== 'approved') {
      throw new Error('অঅনুমোদিত ওয়ার্কস্পেসে প্রবেশ করা যাবে না।');
    }
    await updateDoc(doc(db, 'users', currentUser.sub), {
      activeWorkspaceId: targetWorkspaceId,
      updatedAt: serverTimestamp(),
    });

    const wsName = String(ws.companyName || ws.name || targetWorkspaceId);
    return {
      user: {
        ...currentUser,
        workspaceId: targetWorkspaceId,
        workspaceName: wsName,
      },
      message: `${wsName} (WS #${targetWorkspaceId}) ওয়ার্কস্পেসে প্রবেশ করা হয়েছে।`,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${currentUser.sub}`);
  }
}

export async function deleteWorkspaceBySuperAdmin(workspaceId: string): Promise<string> {
  if (workspaceId === HOME_WORKSPACE_ID) {
    throw new Error('মূল সুপার অ্যাডমিন ওয়ার্কস্পেস মুছে ফেলা যাবে না।');
  }
  try {
    const subcollections = ['customers', 'payments', 'packages', 'areas', 'members', 'invites', 'private'];
    const refsToDelete = [];

    for (const sub of subcollections) {
      const snap = await getDocs(collection(db, 'workspaces', workspaceId, sub));
      for (const d of snap.docs) {
        refsToDelete.push(d.ref);
      }
    }

    const invSnap = await getDocs(
      query(collection(db, 'staffInvites'), where('workspaceId', '==', workspaceId))
    );
    for (const d of invSnap.docs) {
      refsToDelete.push(d.ref);
    }

    refsToDelete.push(doc(db, 'workspaces', workspaceId));

    // Commit in chunks of 400
    for (let i = 0; i < refsToDelete.length; i += 400) {
      const chunk = refsToDelete.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    return `ওয়ার্কস্পেস (${workspaceId}) ও এর সকল ডেটা স্থায়ীভাবে মুছে ফেলা হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${workspaceId}`);
  }
}

// BACKUP, RESTORE & DYNAMIC PDF CUSTOMER IMPORT
export interface BackupSnapshot {
  version?: string;
  exported_at?: string;
  company?: {
    company_name?: string;
    company_address?: string;
    company_phone?: string;
  };
  packages: unknown[];
  areas?: unknown[];
  pops?: unknown[];
  customers: unknown[];
  payments: unknown[];
}

export async function exportWorkspaceBackup(workspaceId: string): Promise<BackupSnapshot> {
  try {
    const [wsSnap, pkgSnap, areaSnap, popSnap, custSnap, paySnap] = await Promise.all([
      getDoc(doc(db, 'workspaces', workspaceId)),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'packages'), limit(200))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'areas'), limit(200))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'pops'), limit(200))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'customers'), limit(2000))),
      getDocs(
        query(collection(db, 'workspaces', workspaceId, 'payments'), orderBy('createdAt', 'desc'), limit(2000))
      ),
    ]);

    const ws = wsSnap.exists() ? wsSnap.data() : {};
    return {
      version: '2.2-firebase',
      exported_at: new Date().toISOString(),
      company: {
        company_name: String(ws.companyName || ws.name || DEFAULT_COMPANY_NAME),
        company_address: String(ws.companyAddress || DEFAULT_COMPANY_ADDRESS),
        company_phone: String(ws.companyPhone || DEFAULT_COMPANY_PHONE),
      },
      packages: pkgSnap.docs.map((d) => mapPackageDoc(d.id, d.data())),
      areas: areaSnap.docs.map((d) => mapAreaDoc(d.id, d.data(), 'workspace')),
      pops: popSnap.docs.map((d) => mapPopDoc(d.id, d.data(), 'workspace')),
      customers: custSnap.docs.map((d) => mapCustomerDoc(d.id, d.data())),
      payments: paySnap.docs.map((d) => mapPaymentDoc(d.id, d.data())),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${workspaceId}`);
  }
}

export async function restoreWorkspaceBackup(
  workspaceId: string,
  snapshot: BackupSnapshot
): Promise<string> {
  if (!snapshot || !Array.isArray(snapshot.customers) || !Array.isArray(snapshot.packages) || !Array.isArray(snapshot.payments)) {
    throw new Error('অবৈধ ব্যাকআপ ফাইল।');
  }

  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('অ্যাকাউন্ট সেশন পাওয়া যায়নি।');

  const today = getTodayDhakaYmd();
  const hasAreas = Array.isArray(snapshot.areas);
  const hasPops = Array.isArray(snapshot.pops);

  try {
    // 1. Delete existing collections in chunks (only wipe areas/pops if backup includes them)
    const subcollectionsToReset = ['packages'];
    if (hasAreas) subcollectionsToReset.push('areas');
    if (hasPops) subcollectionsToReset.push('pops');
    subcollectionsToReset.push('customers', 'payments');
    const deleteRefs = [];
    for (const sub of subcollectionsToReset) {
      const snap = await getDocs(collection(db, 'workspaces', workspaceId, sub));
      for (const d of snap.docs) {
        deleteRefs.push(d.ref);
      }
    }
    for (let i = 0; i < deleteRefs.length; i += 400) {
      const batch = writeBatch(db);
      for (const r of deleteRefs.slice(i, i + 400)) {
        batch.delete(r);
      }
      await batch.commit();
    }

    // 2. Prepare Phase 1 writes (packages, areas, customers) so all customers exist before payments
    const oldToNewCustomerId = new Map<string, string>();
    const primaryWrites: Array<() => { ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
    const paymentWrites: Array<() => { ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];

    snapshot.packages.forEach((raw, idx) => {
      const p = raw as Record<string, unknown>;
      const pkgId = sanitizeDocId(String(p.id ?? `pkg_${idx + 1}`), `pkg_${idx + 1}`);
      const name = truncateStr(p.name, 80, `Package-${idx + 1}`);
      const speedLabel = truncateStr(p.speed_label ?? p.speedLabel ?? p.mikrotik_profile, 80, '');
      const monthlyPrice = Math.max(1, Number(p.monthly_price ?? p.monthlyPrice ?? 500) || 500);
      primaryWrites.push(() => ({
        ref: doc(db, 'workspaces', workspaceId, 'packages', pkgId),
        data: {
          name,
          speedLabel,
          monthlyPrice,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
    });

    if (hasAreas) {
      (snapshot.areas || []).forEach((raw, idx) => {
        const a = raw as Record<string, unknown>;
        const areaId = sanitizeDocId(String(a.id ?? `area_${idx + 1}`), `area_${idx + 1}`);
        const name = truncateStr(a.name, 80, `Area-${idx + 1}`);
        primaryWrites.push(() => ({
          ref: doc(db, 'workspaces', workspaceId, 'areas', areaId),
          data: {
            name,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        }));
      });
    }

    if (hasPops) {
      (snapshot.pops || []).forEach((raw, idx) => {
        const pop = raw as Record<string, unknown>;
        const popId = sanitizeDocId(String(pop.id ?? `pop_${idx + 1}`), `pop_${idx + 1}`);
        const name = truncateStr(pop.name, 80, `POP-${idx + 1}`);
        primaryWrites.push(() => ({
          ref: doc(db, 'workspaces', workspaceId, 'pops', popId),
          data: {
            name,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        }));
      });
    }

    snapshot.customers.forEach((raw, idx) => {
      const c = raw as Record<string, unknown>;
      const oldIdStr = String(c.id ?? c.customer_code ?? idx + 1);
      const newCustId = sanitizeDocId(`cust_${oldIdStr}`, `cust_${idx + 1}`);
      oldToNewCustomerId.set(oldIdStr, newCustId);

      const code = truncateStr(c.customer_code ?? c.customerCode, 40, `ISP-${idx + 1}`);
      primaryWrites.push(() => ({
        ref: doc(db, 'workspaces', workspaceId, 'customers', newCustId),
        data: {
          customerCode: code,
          pppoeUsername: truncateStr(c.pppoe_username ?? c.pppoeUsername, 80, code),
          pppoePassword: truncateStr(c.pppoe_password ?? c.pppoePassword, 80, '123456'),
          fullName: truncateStr(c.full_name ?? c.fullName, 120, 'Customer'),
          mobile: truncateStr(c.mobile, 32, '01700000000'),
          area: truncateStr(c.area, 80, 'সাধারণ'),
          pop: truncateStr(c.pop, 80, ''),
          address: truncateStr(c.address, 240, ''),
          packageName: truncateStr(c.package_name ?? c.packageName, 80, '30Mbps-Mac'),
          monthlyBill: Math.max(0, Number(c.monthly_bill ?? c.monthlyBill ?? 500) || 0),
          expiryDate: normalizeYmd(c.expiry_date ?? c.expiryDate, today),
          balance: Number(c.balance ?? 0) || 0,
          status: c.status === 'disabled' ? 'disabled' : 'active',
          notes: truncateStr(c.notes, 400, ''),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
    });

    let validPaymentsCount = 0;
    snapshot.payments.forEach((raw, idx) => {
      const p = raw as Record<string, unknown>;
      const oldCustId = String(p.customer_id ?? p.customerId ?? '');
      const mappedCustId = oldToNewCustomerId.get(oldCustId);
      if (!mappedCustId) return; // payment rule requires customer doc to exist!

      validPaymentsCount += 1;
      const payId = sanitizeDocId(`pay_${String(p.id ?? idx + 1)}`, `pay_${idx + 1}`);
      const method = normalizePaymentMethod(p.method);
      paymentWrites.push(() => ({
        ref: doc(db, 'workspaces', workspaceId, 'payments', payId),
        data: {
          customerId: mappedCustId,
          customerCode: truncateStr(p.customer_code ?? p.customerCode, 40, ''),
          pppoeUsername: truncateStr(p.pppoe_username ?? p.pppoeUsername, 80, ''),
          fullName: truncateStr(p.full_name ?? p.fullName, 120, ''),
          amount: Math.max(1, Number(p.amount ?? 1) || 1),
          method,
          previousBalance: Number(p.previous_balance ?? p.previousBalance ?? 0) || 0,
          newBalance: Number(p.new_balance ?? p.newBalance ?? 0) || 0,
          previousExpiry: normalizeYmd(p.previous_expiry ?? p.previousExpiry, today),
          newExpiry: normalizeYmd(p.new_expiry ?? p.newExpiry, today),
          collectedBy: truncateStr(p.collected_by ?? p.collectedBy, 120, 'Admin'),
          collectedByUid: uid,
          note: truncateStr(p.note, 240, ''),
          paidAt: truncateStr(p.paid_at ?? p.paidAt, 25, formatDhakaNowDateTime()),
          createdAt: serverTimestamp(),
        },
      }));
    });

    // Phase 1: commit packages, areas, and all customers first
    for (let i = 0; i < primaryWrites.length; i += 400) {
      const batch = writeBatch(db);
      for (const mk of primaryWrites.slice(i, i + 400)) {
        const { ref, data } = mk();
        batch.set(ref, data);
      }
      await batch.commit();
    }

    // Phase 2: commit payments only after every customer document exists in Firestore
    for (let i = 0; i < paymentWrites.length; i += 400) {
      const batch = writeBatch(db);
      for (const mk of paymentWrites.slice(i, i + 400)) {
        const { ref, data } = mk();
        batch.set(ref, data);
      }
      await batch.commit();
    }

    const companyPatch: Record<string, unknown> = {
      customerCount: snapshot.customers.length,
      paymentCount: validPaymentsCount,
      updatedAt: serverTimestamp(),
    };
    if (snapshot.company?.company_name) {
      companyPatch.name = truncateStr(snapshot.company.company_name, 120, DEFAULT_COMPANY_NAME);
      companyPatch.companyName = truncateStr(snapshot.company.company_name, 140, DEFAULT_COMPANY_NAME);
    }
    if (snapshot.company?.company_address !== undefined) {
      companyPatch.companyAddress = truncateStr(snapshot.company.company_address, 240, '');
    }
    if (snapshot.company?.company_phone !== undefined) {
      companyPatch.companyPhone = truncateStr(snapshot.company.company_phone, 40, '');
    }
    await updateDoc(doc(db, 'workspaces', workspaceId), companyPatch);

    const areaSuffix = hasAreas ? `, ${snapshot.areas?.length || 0} টি এলাকা` : '';
    const popSuffix = hasPops ? `, ${snapshot.pops?.length || 0} টি POP` : '';
    return `ব্যাকআপ থেকে ${snapshot.customers.length} জন গ্রাহক, ${snapshot.packages.length} টি প্যাকেজ${areaSuffix}${popSuffix} ও ${validPaymentsCount} টি পেমেন্ট সফলভাবে রিস্টোর হয়েছে।`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}`);
  }
}

export interface ImportedPdfCustomerInput {
  customer_code: string;
  pppoe_username: string;
  pppoe_password?: string;
  full_name: string;
  mobile: string;
  area?: string;
  pop?: string;
  address?: string;
  package_name?: string;
  monthly_bill: number;
  expiry_date: string;
  balance: number;
  status?: 'active' | 'disabled';
  notes?: string;
}

export async function importCustomersBatchToWorkspace(params: {
  workspaceId: string;
  customers: ImportedPdfCustomerInput[];
  mode: 'merge' | 'replace';
  clearPaymentsOnReplace?: boolean;
  defaultArea?: string;
  forceDefaultArea?: boolean;
  defaultPop?: string;
  forceDefaultPop?: boolean;
  defaultPackageName?: string;
  forceDefaultPackage?: boolean;
  onProgress?: (completedOps: number, totalOps: number) => void;
}): Promise<{ importedCount: number; createdPackagesCount: number; message: string }> {
  const {
    workspaceId,
    customers,
    mode,
    clearPaymentsOnReplace,
    defaultArea,
    forceDefaultArea,
    defaultPop,
    forceDefaultPop,
    defaultPackageName,
    forceDefaultPackage,
    onProgress,
  } = params;
  if (!Array.isArray(customers) || customers.length === 0) {
    throw new Error('ফাইল থেকে কোনো গ্রাহকের তথ্য পাওয়া যায়নি।');
  }

  const today = getTodayDhakaYmd();
  const codeOccurrence = new Map<string, number>();
  const fallbackArea = (defaultArea || '').trim();
  const fallbackPop = (defaultPop || '').trim();
  const fallbackPkgName = (defaultPackageName || '').trim();

  try {
    const [defaultPkgList, existingPkgSnap, existingCustSnap] = await Promise.all([
      fetchDefaultPackages(),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'packages'), limit(200))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'customers'), limit(2000))),
    ]);

    // Build canonical package lookup (default + workspace)
    const canonicalPkgMap = new Map<string, PackageItem>();
    for (const p of defaultPkgList) {
      canonicalPkgMap.set(p.name.trim().toLowerCase(), p);
    }
    const workspacePkgList: PackageItem[] = existingPkgSnap.docs.map((d) =>
      mapPackageDoc(d.id, d.data(), 'workspace')
    );
    for (const p of workspacePkgList) {
      const key = p.name.trim().toLowerCase();
      if (!canonicalPkgMap.has(key)) {
        canonicalPkgMap.set(key, p);
      }
    }

    const firstConfiguredPkg = defaultPkgList[0]?.name || workspacePkgList[0]?.name || 'সাধারণ';

    const normalizedCustomers = customers.map((item, idx) => {
      const customerCode = truncateStr(item.customer_code, 40, `PDF-${idx + 1}`);
      const pppoeUsername = truncateStr(item.pppoe_username, 80, customerCode);
      const pppoePassword = truncateStr(item.pppoe_password, 80, '123456');
      const fullName = truncateStr(item.full_name, 120, pppoeUsername || `Customer ${idx + 1}`);
      const mobile = truncateStr(item.mobile, 32, '01700000000');
      const address = truncateStr(item.address, 240, '');
      const explicitArea = (item.area || '').trim();
      const resolvedArea =
        forceDefaultArea && fallbackArea ? fallbackArea : explicitArea || fallbackArea || 'সাধারণ';
      const area = truncateStr(resolvedArea, 80, 'সাধারণ');

      const explicitPop = (item.pop || '').trim();
      const resolvedPop =
        forceDefaultPop && fallbackPop ? fallbackPop : explicitPop || fallbackPop || '';
      const pop = truncateStr(resolvedPop, 80, '');

      const explicitPkg = (item.package_name || '').trim();
      const matchedExplicit = explicitPkg ? canonicalPkgMap.get(explicitPkg.toLowerCase()) : undefined;
      const matchedFallback = fallbackPkgName
        ? canonicalPkgMap.get(fallbackPkgName.toLowerCase())
        : undefined;
      const resolvedPkgName =
        forceDefaultPackage && fallbackPkgName
          ? matchedFallback?.name || fallbackPkgName
          : matchedExplicit?.name || explicitPkg || matchedFallback?.name || fallbackPkgName || firstConfiguredPkg;
      const packageName = truncateStr(resolvedPkgName, 80, firstConfiguredPkg);

      const monthlyBillRaw = Math.max(0, Number(item.monthly_bill) || 0);
      const resolvedPkgObj = canonicalPkgMap.get(packageName.toLowerCase());
      const monthlyBill =
        monthlyBillRaw > 0
          ? monthlyBillRaw
          : resolvedPkgObj?.monthly_price && resolvedPkgObj.monthly_price > 0
          ? resolvedPkgObj.monthly_price
          : 0;

      const expiryDate = normalizeYmd(item.expiry_date, today);
      const balanceNum = Number(item.balance);
      const balance = Number.isFinite(balanceNum) ? balanceNum : 0;
      const status: 'active' | 'disabled' = item.status === 'disabled' ? 'disabled' : 'active';
      const notes = truncateStr(item.notes, 400, '');

      const baseId = sanitizeDocId(`cust_${customerCode}`, `cust_${idx + 1}`).slice(0, 110);
      const count = (codeOccurrence.get(baseId) || 0) + 1;
      codeOccurrence.set(baseId, count);
      const docId = count === 1 ? baseId : `${baseId}_${count}`;

      return {
        docId,
        payload: {
          customerCode,
          pppoeUsername,
          pppoePassword,
          fullName,
          mobile,
          area,
          pop,
          address,
          packageName,
          monthlyBill,
          expiryDate,
          balance,
          status,
          notes,
        },
      };
    });

    let clearedPaymentsCount = 0;
    if (mode === 'replace' && existingCustSnap.docs.length > 0) {
      const deleteDocs = existingCustSnap.docs;
      for (let i = 0; i < deleteDocs.length; i += 350) {
        const batch = writeBatch(db);
        for (const d of deleteDocs.slice(i, i + 350)) {
          batch.delete(d.ref);
        }
        await batch.commit();
      }
    }

    if (mode === 'replace' && clearPaymentsOnReplace) {
      const existingPaySnap = await getDocs(collection(db, 'workspaces', workspaceId, 'payments'));
      const payDocs = existingPaySnap.docs;
      for (let i = 0; i < payDocs.length; i += 350) {
        const batch = writeBatch(db);
        for (const d of payDocs.slice(i, i + 350)) {
          batch.delete(d.ref);
        }
        await batch.commit();
      }
      clearedPaymentsCount = payDocs.length;
    }

    const existingCustIds =
      mode === 'replace' ? new Set<string>() : new Set(existingCustSnap.docs.map((d) => d.id));

    type BatchOp =
      | { kind: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
      | { kind: 'update'; ref: ReturnType<typeof doc>; data: Record<string, unknown> };

    const ops: BatchOp[] = [];
    let finalTotalCustomers = existingCustIds.size;
    for (const item of normalizedCustomers) {
      const custRef = doc(db, 'workspaces', workspaceId, 'customers', item.docId);
      if (existingCustIds.has(item.docId)) {
        ops.push({
          kind: 'update',
          ref: custRef,
          data: {
            ...item.payload,
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        finalTotalCustomers += 1;
        existingCustIds.add(item.docId);
        ops.push({
          kind: 'set',
          ref: custRef,
          data: {
            ...item.payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    const totalOps = ops.length + 1;
    let doneOps = 0;
    const CHUNK_SIZE = 350;

    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.kind === 'set') {
          batch.set(op.ref, op.data);
        } else {
          batch.update(op.ref, op.data);
        }
      }
      await batch.commit();
      doneOps += chunk.length;
      onProgress?.(doneOps, totalOps);
    }

    const workspaceStatsPatch: Record<string, unknown> = {
      customerCount: mode === 'replace' ? normalizedCustomers.length : finalTotalCustomers,
      updatedAt: serverTimestamp(),
    };
    if (mode === 'replace' && clearPaymentsOnReplace) {
      workspaceStatsPatch.paymentCount = 0;
    }
    await updateDoc(doc(db, 'workspaces', workspaceId), workspaceStatsPatch);
    onProgress?.(totalOps, totalOps);

    return {
      importedCount: normalizedCustomers.length,
      createdPackagesCount: 0,
      message:
        mode === 'replace' && clearPaymentsOnReplace
          ? `ফাইল থেকে ${normalizedCustomers.length} জন গ্রাহক সংরক্ষণ ও ${clearedPaymentsCount} টি পুরনো পেমেন্ট রেকর্ড মুছে ফেলা হয়েছে।`
          : `ফাইল থেকে ${normalizedCustomers.length} জন গ্রাহক সফলভাবে Firebase-এ সংরক্ষণ করা হয়েছে।`,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/customers`);
  }
}

// ============================================================
// Activity Logs (best-effort append-only audit trail)
// ============================================================
export async function logWorkspaceActivity(params: {
  workspaceId: string;
  action: ActivityLogAction;
  summary: string;
  targetName?: string;
  actorUser?: UserInfo;
}): Promise<void> {
  try {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const logId = makeDocId('log');
    const actorName = truncateStr(
      params.actorUser?.fullName || auth.currentUser?.displayName || params.actorUser?.email || auth.currentUser?.email || 'User',
      120,
      'User'
    );
    const actorRole: ActivityLogItem['actor_role'] =
      params.actorUser?.role === 'super_admin' || params.actorUser?.role === 'owner'
        ? params.actorUser.role
        : 'staff';
    await setDoc(doc(db, 'workspaces', params.workspaceId, 'activityLogs', logId), {
      action: params.action,
      summary: truncateStr(params.summary, 300, params.action),
      targetName: truncateStr(params.targetName, 120, ''),
      actorName,
      actorRole,
      actorUid: sanitizeDocId(uid, 'uid'),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log write
  }
}

export async function fetchWorkspaceActivityLogs(workspaceId: string): Promise<ActivityLogItem[]> {
  const path = `workspaces/${workspaceId}/activityLogs`;
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', workspaceId, 'activityLogs'), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      const roleRaw = String(data.actorRole ?? 'staff');
      const actor_role: ActivityLogItem['actor_role'] =
        roleRaw === 'super_admin' ? 'super_admin' : roleRaw === 'owner' ? 'owner' : 'staff';
      return {
        id: d.id,
        action: String(data.action ?? 'customer_update') as ActivityLogAction,
        summary: String(data.summary ?? ''),
        target_name: String(data.targetName ?? ''),
        actor_name: String(data.actorName ?? ''),
        actor_role,
        actor_uid: String(data.actorUid ?? ''),
        created_at: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================
// Monthly Auto-Bill Generator
// ============================================================
export async function fetchBillingRuns(workspaceId: string): Promise<BillingRunItem[]> {
  const path = `workspaces/${workspaceId}/billingRuns`;
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', workspaceId, 'billingRuns'), orderBy('createdAt', 'desc'), limit(36))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        month: String(data.month ?? ''),
        billed_count: Number(data.billedCount ?? 0),
        skipped_count: Number(data.skippedCount ?? 0),
        total_amount: Number(data.totalAmount ?? 0),
        include_disabled: Boolean(data.includeDisabled ?? false),
        run_by: String(data.runBy ?? ''),
        created_at: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function generateMonthlyBillsForWorkspace(params: {
  workspaceId: string;
  month: string;
  customers: Customer[];
  includeDisabled: boolean;
  actorUser: UserInfo;
  onProgress?: (completed: number, total: number) => void;
}): Promise<{ billedCount: number; skippedCount: number; totalAmount: number; message: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('অ্যাকাউন্ট সেশন পাওয়া যায়নি।');
  }
  const month = params.month.trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) {
    throw new Error('সঠিক মাস নির্বাচন করুন (YYYY-MM)।');
  }

  const eligible: Customer[] = [];
  let skippedCount = 0;

  for (const c of params.customers) {
    if (!params.includeDisabled && c.status !== 'active') {
      skippedCount += 1;
      continue;
    }
    if (c.monthly_bill <= 0) {
      skippedCount += 1;
      continue;
    }
    if (c.last_billed_month === month) {
      skippedCount += 1;
      continue;
    }
    eligible.push(c);
  }

  if (eligible.length === 0) {
    return {
      billedCount: 0,
      skippedCount,
      totalAmount: 0,
      message: `${month} মাসের জন্য নতুন বিল জেনারেট করার মতো কোনো গ্রাহক পাওয়া যায়নি।`,
    };
  }

  let totalAmount = 0;
  const CHUNK_SIZE = 350;
  let done = 0;

  try {
    for (let i = 0; i < eligible.length; i += CHUNK_SIZE) {
      const chunk = eligible.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const c of chunk) {
        const nextBalance = Number(c.balance || 0) - Number(c.monthly_bill || 0);
        totalAmount += Number(c.monthly_bill || 0);
        batch.update(doc(db, 'workspaces', params.workspaceId, 'customers', c.id), {
          balance: nextBalance,
          lastBilledMonth: month,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      done += chunk.length;
      params.onProgress?.(done, eligible.length);
    }

    const runId = makeDocId(`bill_${month.replace('-', '')}`);
    await setDoc(doc(db, 'workspaces', params.workspaceId, 'billingRuns', runId), {
      month,
      billedCount: eligible.length,
      skippedCount,
      totalAmount,
      includeDisabled: params.includeDisabled,
      runBy: truncateStr(params.actorUser.fullName || params.actorUser.email || 'Owner', 120, 'Owner'),
      runByUid: sanitizeDocId(uid, 'uid'),
      createdAt: serverTimestamp(),
    });

    void logWorkspaceActivity({
      workspaceId: params.workspaceId,
      action: 'bill_generate',
      targetName: month,
      summary: `${month} মাসের বিল জেনারেট: ${eligible.length} জন গ্রাহক, মোট ৳${totalAmount.toLocaleString('en-US')}`,
      actorUser: params.actorUser,
    });

    return {
      billedCount: eligible.length,
      skippedCount,
      totalAmount,
      message: `${month} মাসের জন্য ${eligible.length} জন গ্রাহকের মোট ৳${totalAmount.toLocaleString('en-US')} বিল বকেয়ায় যুক্ত হয়েছে।`,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${params.workspaceId}/customers`);
  }
}

// ============================================================
// Expenses & Profit/Loss Tracking
// ============================================================
export async function fetchWorkspaceExpenses(workspaceId: string): Promise<ExpenseItem[]> {
  const path = `workspaces/${workspaceId}/expenses`;
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', workspaceId, 'expenses'), orderBy('expenseDate', 'desc'), limit(1000))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        category: (String(data.category ?? 'other') as ExpenseCategory),
        amount: Number(data.amount ?? 0),
        expense_date: String(data.expenseDate ?? getTodayDhakaYmd()),
        month_key: String(data.monthKey ?? getTodayDhakaYmd().slice(0, 7)),
        note: String(data.note ?? ''),
        created_by: String(data.createdBy ?? ''),
        created_at: timestampToIso(data.createdAt),
        updated_at: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface ExpenseMutationInput {
  title: string;
  category: ExpenseCategory;
  amount: number;
  expense_date: string;
  note: string;
}

export async function saveWorkspaceExpense(
  workspaceId: string,
  input: ExpenseMutationInput,
  actorUser: UserInfo,
  editingId?: string
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('অ্যাকাউন্ট সেশন পাওয়া যায়নি।');
  const title = truncateStr(input.title, 140);
  const amount = Number(input.amount);
  const expenseDate = normalizeYmd(input.expense_date, getTodayDhakaYmd());
  const monthKey = expenseDate.slice(0, 7);
  if (!title) throw new Error('খরচের বিবরণ লিখুন।');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('সঠিক টাকার পরিমাণ লিখুন।');

  const payload = {
    title,
    category: input.category,
    amount,
    expenseDate,
    monthKey,
    note: truncateStr(input.note, 240, ''),
  };

  if (editingId) {
    const path = `workspaces/${workspaceId}/expenses/${editingId}`;
    try {
      await updateDoc(doc(db, 'workspaces', workspaceId, 'expenses', editingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      void logWorkspaceActivity({
        workspaceId,
        action: 'expense_update',
        targetName: title,
        summary: `খরচ আপডেট: ${title} (৳${amount.toLocaleString('en-US')})`,
        actorUser,
      });
      return 'খরচের তথ্য আপডেট হয়েছে।';
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const id = makeDocId('exp');
    const path = `workspaces/${workspaceId}/expenses/${id}`;
    try {
      await setDoc(doc(db, 'workspaces', workspaceId, 'expenses', id), {
        ...payload,
        createdBy: truncateStr(actorUser.fullName || actorUser.email || 'Owner', 120, 'Owner'),
        createdByUid: sanitizeDocId(uid, 'uid'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      void logWorkspaceActivity({
        workspaceId,
        action: 'expense_create',
        targetName: title,
        summary: `নতুন খরচ যুক্ত: ${title} (৳${amount.toLocaleString('en-US')})`,
        actorUser,
      });
      return 'নতুন খরচ সফলভাবে যুক্ত হয়েছে।';
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteWorkspaceExpense(
  workspaceId: string,
  expenseId: string,
  title: string,
  actorUser: UserInfo
): Promise<string> {
  const path = `workspaces/${workspaceId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'expenses', expenseId));
    void logWorkspaceActivity({
      workspaceId,
      action: 'expense_delete',
      targetName: title,
      summary: `খরচ মুছে ফেলেছেন: ${title}`,
      actorUser,
    });
    return 'খরচটি মুছে ফেলা হয়েছে।';
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================
// Inventory / Stock Tracker
// ============================================================
export async function fetchWorkspaceInventory(workspaceId: string): Promise<InventoryItem[]> {
  const path = `workspaces/${workspaceId}/inventory`;
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', workspaceId, 'inventory'), orderBy('updatedAt', 'desc'), limit(500))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        category: String(data.category ?? 'other') as InventoryCategory,
        quantity: Number(data.quantity ?? 0),
        unit: String(data.unit ?? 'পিস'),
        unit_cost: Number(data.unitCost ?? 0),
        assigned_to: String(data.assignedTo ?? ''),
        pop: String(data.pop ?? ''),
        status: (data.status === 'assigned' || data.status === 'faulty' ? data.status : 'in_stock') as InventoryStatus,
        notes: String(data.notes ?? ''),
        created_at: timestampToIso(data.createdAt),
        updated_at: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface InventoryMutationInput {
  name: string;
  category: InventoryCategory;
  quantity: number;
  unit: string;
  unit_cost: number;
  assigned_to: string;
  pop: string;
  status: InventoryStatus;
  notes: string;
}

export async function saveWorkspaceInventoryItem(
  workspaceId: string,
  input: InventoryMutationInput,
  actorUser: UserInfo,
  editingId?: string
): Promise<string> {
  const name = truncateStr(input.name, 120);
  if (!name) throw new Error('মালামালের নাম লিখুন।');
  const payload = {
    name,
    category: input.category,
    quantity: Math.max(0, Number(input.quantity) || 0),
    unit: truncateStr(input.unit, 30, 'পিস'),
    unitCost: Math.max(0, Number(input.unit_cost) || 0),
    assignedTo: truncateStr(input.assigned_to, 120, ''),
    pop: truncateStr(input.pop, 80, ''),
    status: input.status,
    notes: truncateStr(input.notes, 300, ''),
  };

  if (editingId) {
    const path = `workspaces/${workspaceId}/inventory/${editingId}`;
    try {
      await updateDoc(doc(db, 'workspaces', workspaceId, 'inventory', editingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      void logWorkspaceActivity({
        workspaceId,
        action: 'inventory_update',
        targetName: name,
        summary: `স্টক আপডেট: ${name} (${payload.quantity} ${payload.unit})`,
        actorUser,
      });
      return 'স্টক তথ্য আপডেট হয়েছে।';
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const id = makeDocId('inv');
    const path = `workspaces/${workspaceId}/inventory/${id}`;
    try {
      await setDoc(doc(db, 'workspaces', workspaceId, 'inventory', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      void logWorkspaceActivity({
        workspaceId,
        action: 'inventory_create',
        targetName: name,
        summary: `নতুন স্টক যুক্ত: ${name} (${payload.quantity} ${payload.unit})`,
        actorUser,
      });
      return 'নতুন মালামাল স্টকে যুক্ত হয়েছে।';
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteWorkspaceInventoryItem(
  workspaceId: string,
  itemId: string,
  name: string,
  actorUser: UserInfo
): Promise<string> {
  const path = `workspaces/${workspaceId}/inventory/${itemId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'inventory', itemId));
    void logWorkspaceActivity({
      workspaceId,
      action: 'inventory_delete',
      targetName: name,
      summary: `স্টক আইটেম মুছে ফেলেছেন: ${name}`,
      actorUser,
    });
    return 'স্টক আইটেম মুছে ফেলা হয়েছে।';
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
