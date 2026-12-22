export interface StaffPermissions {
  view_dashboard_summary: boolean;
  view_customers: boolean;
  view_payments: boolean;
  view_reports: boolean;
  collect_bill: boolean;
  add_customer: boolean;
  edit_customer: boolean;
  delete_customer: boolean;
  toggle_mikrotik: boolean;
}

export interface UserInfo {
  sub: string;
  username: string;
  fullName: string;
  email?: string;
  role: 'super_admin' | 'owner' | 'staff';
  workspaceId: string;
  workspaceName: string;
  homeWorkspaceId?: string;
  permissions?: StaffPermissions;
}

export interface WorkspaceSummary {
  admin_id: string;
  workspace_id: string;
  workspace_name: string;
  username: string;
  full_name: string;
  email: string;
  has_google: number;
  role: 'super_admin' | 'owner' | 'staff';
  approval_status: 'pending' | 'approved' | 'rejected' | 'suspended';
  created_at: string;
  customer_count: number;
  payment_count: number;
}

export interface WorkspaceUser {
  id: string;
  username: string;
  full_name: string;
  email: string;
  role: 'super_admin' | 'owner' | 'staff';
  approval_status: 'pending' | 'approved' | 'rejected' | 'suspended';
  permissions: StaffPermissions;
  has_google: number;
  created_at: string;
  inviteId?: string;
  isPendingInvite?: boolean;
}

export interface Customer {
  id: string;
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
  mikrotik_synced: number;
  last_mikrotik_error: string;
  notes: string;
  last_billed_month?: string;
  due_recharge_active?: boolean;
  due_recharge_until?: string;
  due_recharge_note?: string;
  due_recharge_by?: string;
  due_recharge_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerCounts {
  all: number;
  active: number;
  disabled: number;
  due: number;
  expiring_today: number;
  due_recharge: number;
}

export type PaymentMethod = 'Cash' | 'bKash' | 'Nagad' | 'Pay Bill';

export interface Payment {
  id: string;
  customer_id: string;
  customer_code: string;
  pppoe_username: string;
  full_name: string;
  amount: number;
  discount?: number;
  is_partial?: boolean;
  area?: string;
  pop?: string;
  method: PaymentMethod;
  previous_balance: number;
  new_balance: number;
  previous_expiry: string;
  new_expiry: string;
  collected_by: string;
  note: string;
  paid_at: string;
}

export interface BillingRunItem {
  id: string;
  month: string;
  billed_count: number;
  skipped_count: number;
  total_amount: number;
  include_disabled: boolean;
  run_by: string;
  created_at: string;
}

export type ExpenseCategory =
  | 'bandwidth'
  | 'salary'
  | 'fiber_onu'
  | 'rent'
  | 'electricity'
  | 'other';

export interface ExpenseItem {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expense_date: string;
  month_key: string;
  note: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type InventoryCategory =
  | 'router'
  | 'onu'
  | 'fiber_cable'
  | 'patch_cord'
  | 'media_converter'
  | 'splitter'
  | 'other';

export type InventoryStatus = 'in_stock' | 'assigned' | 'faulty';

export interface InventoryItem {
  id: string;
  name: string;
  category: InventoryCategory;
  quantity: number;
  unit: string;
  unit_cost: number;
  assigned_to: string;
  pop: string;
  status: InventoryStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export type ActivityLogAction =
  | 'bill_collect'
  | 'bill_generate'
  | 'due_recharge'
  | 'payment_update'
  | 'payment_delete'
  | 'customer_create'
  | 'customer_update'
  | 'customer_delete'
  | 'expense_create'
  | 'expense_update'
  | 'expense_delete'
  | 'inventory_create'
  | 'inventory_update'
  | 'inventory_delete';

export interface ActivityLogItem {
  id: string;
  action: ActivityLogAction;
  summary: string;
  target_name: string;
  actor_name: string;
  actor_role: 'super_admin' | 'owner' | 'staff';
  actor_uid: string;
  created_at: string;
}

export interface PackageItem {
  id: string;
  name: string;
  mikrotik_profile: string;
  speed_label: string;
  monthly_price: number;
  source?: 'default' | 'workspace';
}

export interface AreaItem {
  id: string;
  name: string;
  source: 'default' | 'workspace';
}

export interface PopItem {
  id: string;
  name: string;
  source: 'default' | 'workspace';
}

export interface DashboardData {
  today: string;
  summaryHidden?: boolean;
  summary: {
    totalCustomers: number;
    activeCustomers: number;
    disabledCustomers: number;
    monthCollection: number;
    totalDue: number;
    expiringTodayCount: number;
  };
  expiringToday: Customer[];
  recentPayments: Payment[];
  areas: string[];
  pops?: string[];
  company: {
    company_name: string;
    company_address: string;
    company_phone: string;
  };
}

export interface RouterSettings {
  company_name: string;
  company_address: string;
  company_phone: string;
  mikrotik_host: string;
  mikrotik_port: number;
  mikrotik_user: string;
  has_mikrotik_password: boolean;
  auto_disable_enabled: boolean;
  sms_api_url: string;
  sms_sender_id: string;
  has_sms_api_key: boolean;
  updated_at?: string;
}
