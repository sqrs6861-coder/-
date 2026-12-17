import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {onAuthStateChanged, type User as FirebaseUser} from 'firebase/auth';
import {
  deleteRecordWithOutbox,
  initializeAndLoadSnapshot,
  markOutboxItemsSyncedDB,
  pullAndMergeFromServer,
  pushFullSnapshotToServer,
  readCurrentSnapshotDB,
  rebuildOrgDirectoryDB,
  resetToSeedData,
  restoreFullSnapshot,
  saveExchangeRatesDB,
  saveSettingsDB,
  saveSharedSettingsOutbox,
  syncPendingWithServer,
  upsertRecordWithOutbox,
  zeroOperationalStores,
  type FullAppSnapshot,
} from '../db/indexedDb';
import {auth, signInWithGoogle, signOutGoogle} from '../firebase';
import {
  createWorkspaceInviteCode,
  deleteWorkspaceInviteCode,
  inviteAuthorizedEmail,
  joinWorkspaceById,
  joinWorkspaceByInviteCode,
  loadWorkspaceRoster,
  normalizeInviteCodeKey,
  pullAndMergeFromFirestore,
  pushQueueItemsToFirestore,
  pushSnapshotToFirestore,
  removeWorkspaceMember,
  resolveOrCreateCloudWorkspace,
  revokeAuthorizedEmail,
  subscribeWorkspaceRecords,
  toggleWorkspaceInviteCode,
  type CloudInviteCodeInfo,
  type CloudInviteInfo,
  type CloudMemberInfo,
  type CloudWorkspaceInfo,
} from '../services/firebaseSync';
import {useOnlineStatus} from '../hooks/usePWA';
import {
  getFirstNameCredential,
  getInitialFirstNamePassword,
  hashUserPassword,
  INITIAL_ONBOARDING_PASSWORD,
  normalizeArabicCredential,
  verifyUserPassword,
} from '../utils/passwordUtils';
import {authenticateWithBiometric} from '../utils/biometricAuth';
import type {
  AccountingEntry,
  ActiveTab,
  ActivityLogEntry,
  AppSettings,
  BonusRecord,
  Branch,
  CurrencyCode,
  DailySettlement,
  DriverCustody,
  EmploymentContract,
  ExchangeRates,
  Parcel,
  ParcelStatus,
  ParcelTemporaryDropoff,
  PayrollSheet,
  PermissionKey,
  PrintDocumentRequest,
  SettlementReviewStatus,
  StaffMember,
  SyncQueueItem,
  TicketBooking,
  TicketStatus,
  Trip,
  TripTransferRecord,
  UserAccount,
  ViolationCategory,
  ViolationRecord,
  ViolationReferenceModule,
  ViolationSeverity,
  ViolationStatus,
} from '../types/erp';
import {SEED_SETTINGS, SEED_USERS} from '../db/seedData';
import {
  addYearsToDateISO,
  computeCustodySummary,
  formatPaymentDetailLabel,
  generateId,
  getExchangeRateToBaseYer,
  normalizeDigits,
  normalizeExchangeRates,
  normalizePhoneForLogin,
  todayISO,
} from '../utils/formatters';

interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'warning' | 'error';
}

export interface TransferTripPayload {
  newDriverId?: string;
  newDriverName: string;
  newDriverPhone: string;
  newVehicleCode: string;
  newVehiclePlate: string;
  reason: string;
}

export interface ViolationDraftInput {
  editingId?: string;
  date?: string;
  branchId?: string;
  staffId?: string;
  staffName?: string;
  staffCategory?: 'سائق' | 'موظف';
  category?: ViolationCategory;
  severity?: ViolationSeverity;
  status?: ViolationStatus;
  title?: string;
  description?: string;
  actionTaken?: string;
  penaltyAmount?: number;
  currency?: CurrencyCode;
  referenceModule?: ViolationReferenceModule;
  referenceId?: string;
  referenceLabel?: string;
}

interface ErpContextValue {
  loading: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  branches: Branch[];
  trips: Trip[];
  bookings: TicketBooking[];
  parcels: Parcel[];
  custodies: DriverCustody[];
  settlements: DailySettlement[];
  accounting: AccountingEntry[];
  staff: StaffMember[];
  contracts: EmploymentContract[];
  violations: ViolationRecord[];
  bonuses: BonusRecord[];
  payrolls: PayrollSheet[];
  users: UserAccount[];
  activityLogs: ActivityLogEntry[];
  currentUser: UserAccount;
  hasPermission: (perm: PermissionKey) => boolean;
  exchangeRates: ExchangeRates;
  settings: AppSettings;
  enabledCurrencies: CurrencyCode[];
  syncQueue: SyncQueueItem[];
  printRequest: PrintDocumentRequest | null;
  setPrintRequest: (req: PrintDocumentRequest | null) => void;
  violationDraft: ViolationDraftInput | null;
  openViolationModal: (draft?: ViolationDraftInput) => void;
  closeViolationModal: () => void;
  whatsappDraft: {title: string; text: string; phone?: string} | null;
  setWhatsappDraft: (draft: {title: string; text: string; phone?: string} | null) => void;
  toast: ToastMessage | null;
  notify: (text: string, tone?: 'info' | 'warning' | 'error') => void;

  // Context / Auth, Branch isolation & Users
  isAuthenticated: boolean;
  loginWithCredentials: (identifier: string, password: string) => Promise<{ok: boolean; error?: string; user?: UserAccount}>;
  loginWithBiometric: (targetUserId?: string) => Promise<{ok: boolean; error?: string; user?: UserAccount}>;
  logoutUser: () => void;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<{ok: boolean; error?: string}>;
  resetUserPasswordToInitial: (userId: string) => Promise<string | null>;
  setActiveBranchId: (branchId: string) => Promise<void>;
  switchUser: (userId: string, pinCode?: string) => Promise<boolean>;
  saveUser: (user: UserAccount, silent?: boolean) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  rebuildOrgDirectory: () => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  updateExchangeRates: (
    usd: number,
    sar: number,
    extra?: {usdNew?: number; sarNew?: number; newPerOldRate?: number}
  ) => Promise<void>;

  // Branches
  saveBranch: (branch: Branch, silent?: boolean) => Promise<void>;
  toggleBranchPointClosed: (branchId: string, isClosed: boolean, reason?: string) => Promise<void>;
  deleteBranch: (id: string) => Promise<void>;

  // Trips & Bookings
  saveTrip: (trip: Trip, silent?: boolean) => Promise<void>;
  transferTripEnRoute: (tripId: string, payload: TransferTripPayload) => Promise<void>;
  deleteTrip: (id: string) => Promise<void>;
  saveBooking: (
    booking: TicketBooking,
    createReceiptVoucher?: boolean,
    silent?: boolean
  ) => Promise<{booking: TicketBooking; receiptEntry?: AccountingEntry}>;
  ensureBookingReceiptVoucher: (
    bookingId: string,
    mode?: 'auto' | 'initial' | 'remaining'
  ) => Promise<AccountingEntry | null>;
  collectBookingRemainingVoucher: (
    bookingId: string,
    confirmingBranchId?: string
  ) => Promise<AccountingEntry | null>;
  assignGeneralBookingToTrip: (bookingId: string, tripId: string, seatNumber?: number) => Promise<void>;
  confirmPassengerArrival: (bookingId: string, confirmingBranchId?: string) => Promise<AccountingEntry | undefined>;
  applyBookingDiscount: (
    bookingId: string,
    discountAmount: number,
    reason: string
  ) => Promise<{booking: TicketBooking; discountEntry?: AccountingEntry} | null>;
  updateBookingStatus: (id: string, status: TicketStatus) => Promise<void>;
  deleteBooking: (id: string) => Promise<void>;

  // Parcels
  saveParcel: (
    parcel: Parcel,
    createReceiptVoucher?: boolean,
    silent?: boolean
  ) => Promise<{parcel: Parcel; receiptEntry?: AccountingEntry}>;
  ensureParcelReceiptVoucher: (
    parcelId: string,
    mode?: 'auto' | 'send' | 'delivery'
  ) => Promise<AccountingEntry | null>;
  collectParcelRemainingVoucher: (
    parcelId: string,
    collectingBranchId?: string
  ) => Promise<AccountingEntry | null>;
  applyParcelDiscount: (
    parcelId: string,
    discountAmount: number,
    reason: string
  ) => Promise<{parcel: Parcel; discountEntry?: AccountingEntry} | null>;
  confirmParcelBranchArrival: (parcelId: string, confirmingBranchId?: string) => Promise<void>;
  recordParcelTempDropoff: (parcelId: string, dropoff: Omit<ParcelTemporaryDropoff, 'handedOverAt'>) => Promise<void>;
  updateParcelStatus: (
    id: string,
    nextStatus: ParcelStatus,
    branchName: string,
    note?: string
  ) => Promise<AccountingEntry | undefined>;
  deleteParcel: (id: string) => Promise<void>;

  // Driver Custodies
  saveCustody: (
    custody: DriverCustody,
    createAdvanceVoucher?: boolean,
    silent?: boolean
  ) => Promise<{custody: DriverCustody; disbursementEntry?: AccountingEntry}>;
  ensureCustodyDisbursementVoucher: (custodyId: string) => Promise<AccountingEntry | null>;
  closeAndPostCustody: (id: string) => Promise<void>;
  deleteCustody: (id: string) => Promise<void>;

  // Settlements
  saveSettlement: (settlement: DailySettlement, silent?: boolean) => Promise<void>;
  reviewSettlement: (id: string, status: SettlementReviewStatus, note: string) => Promise<void>;
  deleteSettlement: (id: string) => Promise<void>;

  // Accounting
  saveAccountingEntry: (entry: AccountingEntry) => Promise<void>;
  deleteAccountingEntry: (id: string) => Promise<void>;

  // HR Staff & Contracts
  saveStaff: (member: StaffMember, silent?: boolean) => Promise<void>;
  deleteStaff: (id: string) => Promise<void>;
  saveContract: (contract: EmploymentContract, silent?: boolean) => Promise<void>;
  renewContract: (contractId: string) => Promise<void>;
  deleteContract: (id: string) => Promise<void>;

  // Violations & Penalties
  saveViolation: (violation: ViolationRecord, postAccountingPenalty?: boolean, silent?: boolean) => Promise<void>;
  resolveViolationStatus: (
    id: string,
    status: ViolationStatus,
    note: string,
    postAccountingPenalty?: boolean
  ) => Promise<void>;
  deleteViolation: (id: string) => Promise<void>;

  // Bonuses & Payrolls
  saveBonus: (bonus: BonusRecord, silent?: boolean) => Promise<void>;
  approveAndDisburseBonus: (
    bonusId: string,
    mode?: 'approve_only' | 'disburse_now'
  ) => Promise<AccountingEntry | null>;
  deleteBonus: (id: string) => Promise<void>;
  savePayroll: (payroll: PayrollSheet, silent?: boolean) => Promise<void>;
  approveAndDisbursePayroll: (payrollId: string, action: 'approve' | 'disburse') => Promise<void>;
  deletePayroll: (id: string) => Promise<void>;

  // Sync & Backup
  syncNow: (options?: {silent?: boolean; forceFull?: boolean}) => Promise<void>;
  importSnapshot: (snapshot: Partial<FullAppSnapshot>) => Promise<void>;
  zeroSystemData: (options?: {resetCurrenciesToYerOnly?: boolean}) => Promise<void>;
  resetDemoData: () => Promise<void>;

  // Cloud Multi-Device Sync (Unified Email, Independent Emails & Free Invite Codes)
  cloudAuthReady: boolean;
  cloudUser: {uid: string; email: string; displayName: string; photoURL?: string | null} | null;
  cloudWorkspace: CloudWorkspaceInfo | null;
  cloudMember: CloudMemberInfo | null;
  cloudMembers: CloudMemberInfo[];
  cloudInvites: CloudInviteInfo[];
  cloudInviteCodes: CloudInviteCodeInfo[];
  pendingInviteCode: string;
  cloudConnecting: boolean;
  cloudError: string | null;
  connectCloudGoogle: (inviteCode?: string) => Promise<void>;
  disconnectCloudGoogle: () => Promise<void>;
  joinCloudWorkspaceById: (workspaceId: string) => Promise<boolean>;
  joinCloudWithInviteCode: (inviteCode: string) => Promise<boolean>;
  createCloudInviteCode: (params: {
    customCode?: string;
    role: 'admin' | 'member';
    branchScopeId: string;
    maxUses?: number;
  }) => Promise<CloudInviteCodeInfo | null>;
  toggleCloudInviteCode: (codeKey: string, active: boolean) => Promise<void>;
  deleteCloudInviteCode: (codeKey: string) => Promise<void>;
  inviteCloudEmail: (email: string, role: 'admin' | 'member', branchScopeId: string) => Promise<boolean>;
  revokeCloudInvite: (emailKey: string) => Promise<void>;
  removeCloudMember: (memberUid: string) => Promise<void>;
  pushFullLocalToCloud: () => Promise<void>;
  refreshCloudRoster: () => Promise<void>;
}

const ErpContext = createContext<ErpContextValue | null>(null);

const SESSION_STORAGE_KEY = 'salim_erp_session_v1';
const VALID_ACTIVE_TABS: ReadonlySet<ActiveTab> = new Set([
  'dashboard',
  'daily_report',
  'reports',
  'search',
  'trips',
  'parcels',
  'custody',
  'settlements',
  'accounting',
  'hr_contracts',
  'violations',
  'branches',
  'users',
  'sync',
]);

interface PersistedErpSession {
  userId: string;
  activeTab?: ActiveTab;
}

function readPersistedSession(): PersistedErpSession | null {
  try {
    const raw =
      (typeof localStorage !== 'undefined' && localStorage.getItem(SESSION_STORAGE_KEY)) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SESSION_STORAGE_KEY)) ||
      '';
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedErpSession>;
    if (typeof parsed.userId !== 'string' || !parsed.userId.trim()) return null;
    const activeTab =
      parsed.activeTab && VALID_ACTIVE_TABS.has(parsed.activeTab) ? parsed.activeTab : undefined;
    return {userId: parsed.userId, activeTab};
  } catch {
    return null;
  }
}

function writePersistedSession(session: PersistedErpSession | null): void {
  try {
    if (!session) {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(SESSION_STORAGE_KEY);
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    const serialized = JSON.stringify({userId: session.userId, activeTab: session.activeTab});
    if (typeof localStorage !== 'undefined') localStorage.setItem(SESSION_STORAGE_KEY, serialized);
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage restriction errors
  }
}

export const ErpProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const isOnline = useOnlineStatus();
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');

  const [branches, setBranches] = useState<Branch[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [bookings, setBookings] = useState<TicketBooking[]>([]);
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [custodies, setCustodies] = useState<DriverCustody[]>([]);
  const [settlements, setSettlements] = useState<DailySettlement[]>([]);
  const [accounting, setAccounting] = useState<AccountingEntry[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [contracts, setContracts] = useState<EmploymentContract[]>([]);
  const [violations, setViolations] = useState<ViolationRecord[]>([]);
  const [bonuses, setBonuses] = useState<BonusRecord[]>([]);
  const [payrolls, setPayrolls] = useState<PayrollSheet[]>([]);
  const [users, setUsers] = useState<UserAccount[]>(SEED_USERS);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [exchangeRates, setExchangeRates] = useState<ExchangeRates>(() =>
    normalizeExchangeRates({
      YER: 1,
      USD: 530,
      SAR: 140,
      usdNew: 1620,
      sarNew: 425,
      newPerOldRate: 3.05,
    })
  );
  const [settings, setSettings] = useState<AppSettings>(SEED_SETTINGS);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [printRequest, setPrintRequest] = useState<PrintDocumentRequest | null>(null);
  const [violationDraft, setViolationDraft] = useState<ViolationDraftInput | null>(null);
  const [whatsappDraft, setWhatsappDraft] = useState<{title: string; text: string; phone?: string} | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const openViolationModal = useCallback((draft: ViolationDraftInput = {}) => {
    setViolationDraft({...draft});
  }, []);

  const closeViolationModal = useCallback(() => {
    setViolationDraft(null);
  }, []);

  const notify = useCallback((text: string, tone: 'info' | 'warning' | 'error' = 'info') => {
    const id = String(Date.now());
    setToast({id, text, tone});
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  const syncInFlightRef = useRef(false);
  const initialSyncDoneRef = useRef(false);
  const localServerRetryAtRef = useRef<number>(0);
  const knownCloudKeysRef = useRef<Set<string>>(new Set());
  const syncNowRef = useRef<((options?: {silent?: boolean; forceFull?: boolean}) => Promise<void>) | null>(null);

  const [cloudAuthReady, setCloudAuthReady] = useState(false);
  const [cloudFirebaseUser, setCloudFirebaseUser] = useState<FirebaseUser | null>(null);
  const [cloudWorkspace, setCloudWorkspace] = useState<CloudWorkspaceInfo | null>(null);
  const [cloudMember, setCloudMember] = useState<CloudMemberInfo | null>(null);
  const [cloudMembers, setCloudMembers] = useState<CloudMemberInfo[]>([]);
  const [cloudInvites, setCloudInvites] = useState<CloudInviteInfo[]>([]);
  const [cloudInviteCodes, setCloudInviteCodes] = useState<CloudInviteCodeInfo[]>([]);
  const [pendingInviteCode, setPendingInviteCode] = useState<string>('');
  const pendingInviteCodeRef = useRef<string>('');
  const [cloudConnecting, setCloudConnecting] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const applySnapshot = useCallback((snap: FullAppSnapshot) => {
    setBranches(snap.branches);
    setTrips(snap.trips);
    setBookings(snap.bookings);
    setParcels(snap.parcels);
    setCustodies(snap.custodies);
    setSettlements(snap.settlements);
    setAccounting(snap.accounting);
    setStaff(snap.staff || []);
    setContracts(snap.contracts || []);
    setViolations(snap.violations || []);
    setBonuses(snap.bonuses || []);
    setPayrolls(snap.payrolls || []);
    setUsers(snap.users);
    setActivityLogs(snap.activityLogs || []);
    setExchangeRates(snap.exchangeRates);
    setSettings(snap.settings);
    setSyncQueue(snap.syncQueue);
  }, []);

  // Preserve device-local session/printer/branch selection when applying pulled updates from server
  const applyRemoteSnapshotPreservingSession = useCallback((snap: FullAppSnapshot) => {
    setBranches(snap.branches);
    setTrips(snap.trips);
    setBookings(snap.bookings);
    setParcels(snap.parcels);
    setCustodies(snap.custodies);
    setSettlements(snap.settlements);
    setAccounting(snap.accounting);
    setStaff(snap.staff || []);
    setContracts(snap.contracts || []);
    setViolations(snap.violations || []);
    setBonuses(snap.bonuses || []);
    setPayrolls(snap.payrolls || []);
    setUsers(snap.users);
    setActivityLogs(snap.activityLogs || []);
    setExchangeRates(snap.exchangeRates);
    setSyncQueue(snap.syncQueue);
    setSettings((prev) => ({
      ...snap.settings,
      activeUserId: prev.activeUserId || snap.settings.activeUserId,
      activeBranchId: prev.activeBranchId || snap.settings.activeBranchId,
      operatorName: prev.operatorName || snap.settings.operatorName,
      deviceId: prev.deviceId || snap.settings.deviceId,
      printerFormat: prev.printerFormat || snap.settings.printerFormat,
      autoPrintOnOpen: prev.autoPrintOnOpen,
      customSyncUrl: prev.customSyncUrl,
    }));
  }, []);

  const enabledCurrencies: CurrencyCode[] = useMemo(() => {
    const raw = settings.enabledCurrencies || ['YER_NEW', 'YER'];
    const set = new Set<CurrencyCode>(['YER_NEW', 'YER']);
    if (raw.includes('SAR')) set.add('SAR');
    if (raw.includes('USD')) set.add('USD');
    return (['YER_NEW', 'YER', 'SAR', 'USD'] as CurrencyCode[]).filter((c) => set.has(c));
  }, [settings.enabledCurrencies]);

  const currentUser =
    users.find((u) => u.id === settings.activeUserId) || users[0] || SEED_USERS[0];

  const hasPermission = useCallback(
    (perm: PermissionKey): boolean => {
      if (!currentUser.isActive) return false;
      return currentUser.permissions.includes(perm);
    },
    [currentUser]
  );

  const pickDefaultTabForUser = useCallback((target: UserAccount): ActiveTab => {
    if (target.permissions.includes('view_dashboard')) return 'dashboard';
    if (target.permissions.includes('manage_trips')) return 'trips';
    if (target.permissions.includes('manage_parcels')) return 'parcels';
    if (target.permissions.includes('view_daily_report') || target.permissions.includes('view_reports')) {
      return 'reports';
    }
    return 'search';
  }, []);

  useEffect(() => {
    let active = true;
    initializeAndLoadSnapshot()
      .then((snap) => {
        if (!active) return;
        applySnapshot(snap);
        const savedSession = readPersistedSession();
        if (savedSession) {
          const restoredUser = snap.users.find((u) => u.id === savedSession.userId && u.isActive);
          if (restoredUser) {
            setSettings((prev) => ({
              ...prev,
              activeUserId: restoredUser.id,
              operatorName: restoredUser.fullName,
              activeBranchId:
                restoredUser.assignedBranchId === 'ALL'
                  ? prev.activeBranchId || 'ALL'
                  : restoredUser.assignedBranchId,
            }));
            setIsAuthenticated(true);
            setActiveTab(savedSession.activeTab || pickDefaultTabForUser(restoredUser));
          } else {
            writePersistedSession(null);
          }
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setLoading(false);
          notify('تعذر تهيئة قاعدة البيانات المحلية', 'error');
        }
      });
    return () => {
      active = false;
    };
  }, [applySnapshot, notify, pickDefaultTabForUser]);

  const refreshCloudRoster = useCallback(async () => {
    if (!cloudWorkspace || !cloudMember) return;
    try {
      const roster = await loadWorkspaceRoster(cloudWorkspace.workspaceId, cloudMember.role, cloudMember);
      setCloudMembers(roster.members);
      setCloudInvites(roster.invites);
      setCloudInviteCodes(roster.inviteCodes);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'تعذر تحميل قائمة الأجهزة والإيميلات');
    }
  }, [cloudWorkspace, cloudMember]);

  // Firebase Auth Readiness Gate + Automatic Workspace Resolution (Unified, Independent Emails & Free Invite Codes)
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setCloudFirebaseUser(fbUser);
      if (!fbUser) {
        setCloudWorkspace(null);
        setCloudMember(null);
        setCloudMembers([]);
        setCloudInvites([]);
        setCloudInviteCodes([]);
        setCloudError(null);
        knownCloudKeysRef.current.clear();
        setCloudAuthReady(true);
        return;
      }

      setCloudConnecting(true);
      setCloudError(null);
      try {
        let resolvedWorkspace: CloudWorkspaceInfo;
        let resolvedMember: CloudMemberInfo;
        let createdNewWorkspace = false;
        let inviteRedeemError: string | null = null;

        const queuedCode = pendingInviteCodeRef.current;
        if (queuedCode) {
          try {
            const joined = await joinWorkspaceByInviteCode(fbUser, queuedCode);
            resolvedWorkspace = joined.workspace;
            resolvedMember = joined.member;
            pendingInviteCodeRef.current = '';
            setPendingInviteCode('');
            if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
              const url = new URL(window.location.href);
              url.searchParams.delete('invite');
              window.history.replaceState({}, '', url.toString());
            }
          } catch (codeErr) {
            inviteRedeemError = codeErr instanceof Error ? codeErr.message : 'تعذر تفعيل كود الدعوة';
            const fallback = await resolveOrCreateCloudWorkspace(fbUser);
            resolvedWorkspace = fallback.workspace;
            resolvedMember = fallback.member;
            createdNewWorkspace = fallback.createdNewWorkspace;
          }
        } else {
          const fallback = await resolveOrCreateCloudWorkspace(fbUser);
          resolvedWorkspace = fallback.workspace;
          resolvedMember = fallback.member;
          createdNewWorkspace = fallback.createdNewWorkspace;
        }

        if (!active) return;
        setCloudWorkspace(resolvedWorkspace);
        setCloudMember(resolvedMember);
        if (inviteRedeemError) {
          setCloudError(inviteRedeemError);
        }

        const localSnap = await readCurrentSnapshotDB();
        if (createdNewWorkspace) {
          await pushSnapshotToFirestore(
            resolvedWorkspace.workspaceId,
            fbUser.uid,
            localSnap,
            knownCloudKeysRef.current
          );
          if (localSnap.syncQueue.length > 0) {
            const ack = await markOutboxItemsSyncedDB(localSnap.syncQueue.map((q) => q.id));
            if (active) setSyncQueue(ack.remainingQueue);
          }
        } else {
          if (localSnap.syncQueue.length > 0) {
            await pushQueueItemsToFirestore(
              resolvedWorkspace.workspaceId,
              fbUser.uid,
              localSnap.syncQueue,
              knownCloudKeysRef.current
            );
            const ack = await markOutboxItemsSyncedDB(localSnap.syncQueue.map((q) => q.id));
            if (active) setSyncQueue(ack.remainingQueue);
          }
          const pullRes = await pullAndMergeFromFirestore(
            resolvedWorkspace.workspaceId,
            knownCloudKeysRef.current
          );
          if (!active) return;
          if (pullRes.recordCount === 0) {
            await pushSnapshotToFirestore(
              resolvedWorkspace.workspaceId,
              fbUser.uid,
              localSnap,
              knownCloudKeysRef.current
            );
          } else if (pullRes.changed && pullRes.snapshot) {
            applyRemoteSnapshotPreservingSession(pullRes.snapshot);
          }
        }

        const roster = await loadWorkspaceRoster(
          resolvedWorkspace.workspaceId,
          resolvedMember.role,
          resolvedMember
        );
        if (active) {
          setCloudMembers(roster.members);
          setCloudInvites(roster.invites);
          setCloudInviteCodes(roster.inviteCodes);
        }
      } catch (err) {
        if (active) {
          setCloudError(err instanceof Error ? err.message : 'تعذر تهيئة المزامنة السحابية');
        }
      } finally {
        if (active) {
          setCloudConnecting(false);
          setCloudAuthReady(true);
        }
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [applyRemoteSnapshotPreservingSession]);

  // Real-Time Firestore Listener (gated cleanly on authReady + authenticated user + resolved workspace)
  const cloudUid = cloudFirebaseUser?.uid;
  const cloudWorkspaceId = cloudWorkspace?.workspaceId;
  useEffect(() => {
    if (!cloudAuthReady || !cloudUid || !cloudWorkspaceId) return;
    const unsubscribe = subscribeWorkspaceRecords(
      cloudWorkspaceId,
      knownCloudKeysRef.current,
      (res) => {
        if (res.changed && res.snapshot) {
          applyRemoteSnapshotPreservingSession(res.snapshot);
        } else if (res.lastSyncedAt) {
          setSettings((prev) =>
            prev.lastSyncedAt === res.lastSyncedAt ? prev : {...prev, lastSyncedAt: res.lastSyncedAt}
          );
        }
      },
      (err) => {
        setCloudError(err.message);
      }
    );
    return unsubscribe;
  }, [cloudAuthReady, cloudUid, cloudWorkspaceId, applyRemoteSnapshotPreservingSession]);

  const joinCloudWithInviteCode = useCallback(
    async (inviteCode: string): Promise<boolean> => {
      const cleanCode = normalizeInviteCodeKey(inviteCode);
      if (!cloudFirebaseUser) {
        pendingInviteCodeRef.current = cleanCode;
        setPendingInviteCode(cleanCode);
        setCloudConnecting(true);
        setCloudError(null);
        try {
          await signInWithGoogle();
          notify('تم تسجيل الدخول وجاري الانضمام بكود الدعوة...');
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google';
          setCloudError(msg);
          notify(msg, 'error');
          return false;
        } finally {
          setCloudConnecting(false);
        }
      }

      setCloudConnecting(true);
      setCloudError(null);
      try {
        const joined = await joinWorkspaceByInviteCode(cloudFirebaseUser, cleanCode);
        knownCloudKeysRef.current.clear();
        setCloudWorkspace(joined.workspace);
        setCloudMember(joined.member);
        pendingInviteCodeRef.current = '';
        setPendingInviteCode('');
        const pullRes = await pullAndMergeFromFirestore(
          joined.workspace.workspaceId,
          knownCloudKeysRef.current
        );
        if (pullRes.changed && pullRes.snapshot) {
          applyRemoteSnapshotPreservingSession(pullRes.snapshot);
        }
        const roster = await loadWorkspaceRoster(
          joined.workspace.workspaceId,
          joined.member.role,
          joined.member
        );
        setCloudMembers(roster.members);
        setCloudInvites(roster.invites);
        setCloudInviteCodes(roster.inviteCodes);
        notify(`تم الانضمام للمزامنة المجانية عبر كود الدعوة (${cleanCode}) وتحديث كافة البيانات بنجاح`);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'تعذر الانضمام بكود الدعوة';
        setCloudError(msg);
        notify(msg, 'error');
        return false;
      } finally {
        setCloudConnecting(false);
      }
    },
    [cloudFirebaseUser, applyRemoteSnapshotPreservingSession, notify]
  );

  const connectCloudGoogle = useCallback(
    async (inviteCode?: string) => {
      const cleanCode = inviteCode ? normalizeInviteCodeKey(inviteCode) : '';
      if (cleanCode) {
        pendingInviteCodeRef.current = cleanCode;
        setPendingInviteCode(cleanCode);
      }
      setCloudConnecting(true);
      setCloudError(null);
      try {
        await signInWithGoogle();
        notify(
          cleanCode
            ? `تم ربط الحساب وجاري التفعيل بكود الدعوة (${cleanCode})`
            : 'تم ربط حساب Google للمزامنة السحابية المجانية بين الأجهزة بنجاح'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google';
        setCloudError(msg);
        notify(msg, 'error');
      } finally {
        setCloudConnecting(false);
      }
    },
    [notify]
  );

  const disconnectCloudGoogle = useCallback(async () => {
    try {
      await signOutGoogle();
      setCloudWorkspace(null);
      setCloudMember(null);
      setCloudMembers([]);
      setCloudInvites([]);
      setCloudInviteCodes([]);
      knownCloudKeysRef.current.clear();
      notify('تم فصل المزامنة السحابية عن هذا الجهاز (مع بقاء البيانات المحلية)');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر تسجيل الخروج السحابي', 'error');
    }
  }, [notify]);

  const joinCloudWorkspaceById = useCallback(
    async (workspaceId: string): Promise<boolean> => {
      if (!cloudFirebaseUser) {
        notify('يرجى ربط حساب Google أولاً', 'warning');
        return false;
      }
      setCloudConnecting(true);
      setCloudError(null);
      try {
        const joined = await joinWorkspaceById(cloudFirebaseUser, workspaceId);
        knownCloudKeysRef.current.clear();
        setCloudWorkspace(joined.workspace);
        setCloudMember(joined.member);
        const pullRes = await pullAndMergeFromFirestore(
          joined.workspace.workspaceId,
          knownCloudKeysRef.current
        );
        if (pullRes.changed && pullRes.snapshot) {
          applyRemoteSnapshotPreservingSession(pullRes.snapshot);
        }
        const roster = await loadWorkspaceRoster(
          joined.workspace.workspaceId,
          joined.member.role,
          joined.member
        );
        setCloudMembers(roster.members);
        setCloudInvites(roster.invites);
        setCloudInviteCodes(roster.inviteCodes);
        notify(`تم الانضمام لمساحة العمل المشتركة (${joined.workspace.workspaceId}) ومزامنة كافة البيانات بنجاح`);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'تعذر الانضمام لمساحة العمل';
        setCloudError(msg);
        notify(msg, 'error');
        return false;
      } finally {
        setCloudConnecting(false);
      }
    },
    [cloudFirebaseUser, applyRemoteSnapshotPreservingSession, notify]
  );

  const createCloudInviteCode = useCallback(
    async (params: {
      customCode?: string;
      role: 'admin' | 'member';
      branchScopeId: string;
      maxUses?: number;
    }): Promise<CloudInviteCodeInfo | null> => {
      if (!cloudFirebaseUser || !cloudWorkspace) {
        notify('يرجى تفعيل المزامنة السحابية أولاً', 'warning');
        return null;
      }
      try {
        const created = await createWorkspaceInviteCode({
          workspaceId: cloudWorkspace.workspaceId,
          workspaceName: cloudWorkspace.name,
          customCode: params.customCode,
          role: params.role,
          branchScopeId: params.branchScopeId,
          maxUses: params.maxUses,
          createdByUid: cloudFirebaseUser.uid,
        });
        await refreshCloudRoster();
        notify(`تم إنشاء كود الدعوة المجاني (${created.code}) بنجاح — انسخه وأرسله لأي جهاز`);
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'تعذر إنشاء كود الدعوة';
        setCloudError(msg);
        notify(msg, 'error');
        return null;
      }
    },
    [cloudFirebaseUser, cloudWorkspace, refreshCloudRoster, notify]
  );

  const toggleCloudInviteCode = useCallback(
    async (codeKey: string, active: boolean) => {
      try {
        await toggleWorkspaceInviteCode(codeKey, active);
        await refreshCloudRoster();
        notify(active ? `تم تفعيل كود الدعوة (${codeKey})` : `تم إيقاف كود الدعوة (${codeKey})`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'تعذر تحديث حالة كود الدعوة', 'error');
      }
    },
    [refreshCloudRoster, notify]
  );

  const deleteCloudInviteCode = useCallback(
    async (codeKey: string) => {
      try {
        await deleteWorkspaceInviteCode(codeKey);
        await refreshCloudRoster();
        notify(`تم حذف كود الدعوة (${codeKey})`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'تعذر حذف كود الدعوة', 'error');
      }
    },
    [refreshCloudRoster, notify]
  );

  const inviteCloudEmail = useCallback(
    async (email: string, role: 'admin' | 'member', branchScopeId: string): Promise<boolean> => {
      if (!cloudFirebaseUser || !cloudWorkspace) {
        notify('يرجى تفعيل المزامنة السحابية أولاً', 'warning');
        return false;
      }
      try {
        await inviteAuthorizedEmail({
          workspaceId: cloudWorkspace.workspaceId,
          workspaceName: cloudWorkspace.name,
          email,
          role,
          branchScopeId,
          invitedByUid: cloudFirebaseUser.uid,
        });
        await refreshCloudRoster();
        notify(`تمت إضافة البريد (${email.trim().toLowerCase()}) للمزامنة المشتركة بين الأجهزة`);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'تعذر إضافة البريد المصرح له';
        setCloudError(msg);
        notify(msg, 'error');
        return false;
      }
    },
    [cloudFirebaseUser, cloudWorkspace, refreshCloudRoster, notify]
  );

  const revokeCloudInvite = useCallback(
    async (emailKey: string) => {
      if (!cloudWorkspace) return;
      try {
        await revokeAuthorizedEmail(cloudWorkspace.workspaceId, emailKey);
        await refreshCloudRoster();
        notify('تم إلغاء دعوة البريد الإلكتروني');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'تعذر إلغاء الدعوة', 'error');
      }
    },
    [cloudWorkspace, refreshCloudRoster, notify]
  );

  const removeCloudMember = useCallback(
    async (memberUid: string) => {
      if (!cloudWorkspace) return;
      try {
        await removeWorkspaceMember(cloudWorkspace.workspaceId, memberUid);
        await refreshCloudRoster();
        notify('تم إيقاف مزامنة الجهاز/المستخدم المحدد فوراً');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'تعذر إيقاف العضو', 'error');
      }
    },
    [cloudWorkspace, refreshCloudRoster, notify]
  );

  const pushFullLocalToCloud = useCallback(async () => {
    if (!cloudFirebaseUser || !cloudWorkspace) {
      notify('يرجى ربط حساب Google للمزامنة السحابية أولاً', 'warning');
      return;
    }
    setIsSyncing(true);
    try {
      const snap = await readCurrentSnapshotDB();
      await pushSnapshotToFirestore(
        cloudWorkspace.workspaceId,
        cloudFirebaseUser.uid,
        snap,
        knownCloudKeysRef.current
      );
      if (snap.syncQueue.length > 0) {
        const ack = await markOutboxItemsSyncedDB(snap.syncQueue.map((q) => q.id));
        setSyncQueue(ack.remainingQueue);
      }
      notify('تم رفع النسخة المحلية الكاملة إلى السحابة لجميع الأجهزة المرتبطة');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر رفع النسخة السحابية';
      setCloudError(msg);
      notify(msg, 'error');
    } finally {
      setIsSyncing(false);
    }
  }, [cloudFirebaseUser, cloudWorkspace, notify]);

  const syncNow = useCallback(
    async (options?: {silent?: boolean; forceFull?: boolean}) => {
      const isSilent = Boolean(options && typeof options === 'object' && options.silent);
      const forceFull = Boolean(options && typeof options === 'object' && options.forceFull);
      if (syncInFlightRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!isSilent) {
          notify('الجهاز في وضع عدم الاتصال — تم حفظ السجلات محلياً وستُرفع عند عودة الشبكة', 'warning');
        }
        return;
      }

      syncInFlightRef.current = true;
      if (!isSilent) setIsSyncing(true);

      try {
        let pushedCount = 0;
        let lastSyncTimestamp = settings.lastSyncedAt;

        // Primary Cloud Multi-Device Sync (Firebase Firestore — Unified & Independent Emails)
        if (cloudFirebaseUser && cloudWorkspace) {
          try {
            if (syncQueue.length > 0) {
              pushedCount = await pushQueueItemsToFirestore(
                cloudWorkspace.workspaceId,
                cloudFirebaseUser.uid,
                syncQueue,
                knownCloudKeysRef.current
              );
              const ack = await markOutboxItemsSyncedDB(syncQueue.map((q) => q.id));
              setSyncQueue(ack.remainingQueue);
              lastSyncTimestamp = ack.lastSyncedAt;
            }
            const cloudPull = await pullAndMergeFromFirestore(
              cloudWorkspace.workspaceId,
              knownCloudKeysRef.current
            );
            if (cloudPull.changed && cloudPull.snapshot) {
              applyRemoteSnapshotPreservingSession(cloudPull.snapshot);
            } else {
              const finalAt = cloudPull.lastSyncedAt || lastSyncTimestamp;
              if (finalAt) {
                setSettings((prev) => (prev.lastSyncedAt === finalAt ? prev : {...prev, lastSyncedAt: finalAt}));
              }
            }
            setCloudError(null);
            if (!isSilent) {
              if (pushedCount > 0 && cloudPull.changed) {
                notify(`تمت مزامنة ${pushedCount} عملية وتحديث البيانات من السحابة بنجاح`);
              } else if (pushedCount > 0) {
                notify(`تم رفع ومزامنة ${pushedCount} عملية إلى السحابة لجميع الأجهزة`);
              } else if (cloudPull.changed) {
                notify('تم جلب أحدث التعديلات السحابية من الأجهزة الأخرى بنجاح');
              } else {
                notify('البيانات السحابية متطابقة ومحدثة عبر جميع الأجهزة');
              }
            }
            return;
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'تعذرت المزامنة السحابية';
            setCloudError(msg);
            if (!isSilent) {
              notify(msg, 'warning');
            }
            return;
          }
        }

        // Local Express / Custom Server Automatic Sync when cloud account is not signed in
        if (isSilent && Date.now() < localServerRetryAtRef.current) {
          return;
        }
        if (!isSilent) {
          localServerRetryAtRef.current = 0;
        }

        if (syncQueue.length > 0) {
          const pushRes = await syncPendingWithServer(syncQueue, settings);
          if (!pushRes.ok) {
            if (pushRes.serverUnavailable) {
              localServerRetryAtRef.current = Date.now() + 25000;
            }
            if (!isSilent) {
              notify(pushRes.error || 'تعذرت المزامنة مع الخادم', 'warning');
            }
            return;
          }
          pushedCount = pushRes.syncedCount;
          lastSyncTimestamp = pushRes.lastSyncedAt || lastSyncTimestamp;
          const pushedIds = new Set(syncQueue.map((q) => q.id));
          setSyncQueue((prev) => prev.filter((q) => !pushedIds.has(q.id)));
        }

        const pullRes = await pullAndMergeFromServer(settings.customSyncUrl, {forceFull: !isSilent || forceFull});
        if (!pullRes.ok) {
          if (pullRes.serverUnavailable) {
            localServerRetryAtRef.current = Date.now() + 25000;
          }
          if (!isSilent) {
            notify(pullRes.error || 'تعذر سحب التحديثات من الخادم', 'warning');
          }
          return;
        }
        localServerRetryAtRef.current = 0;

        if (pullRes.changed && pullRes.snapshot) {
          applyRemoteSnapshotPreservingSession(pullRes.snapshot);
        } else if (pullRes.lastSyncedAt || lastSyncTimestamp) {
          const finalSyncedAt = pullRes.lastSyncedAt || lastSyncTimestamp;
          setSettings((prev) => (prev.lastSyncedAt === finalSyncedAt ? prev : {...prev, lastSyncedAt: finalSyncedAt}));
        }

        if (!isSilent) {
          if (pushedCount > 0 && pullRes.changed) {
            notify(`تمت مزامنة ${pushedCount} عملية وتحديث البيانات من الأجهزة الأخرى بنجاح`);
          } else if (pushedCount > 0) {
            notify(`تمت مزامنة ${pushedCount} عملية بنجاح مع المركز الرئيسي`);
          } else if (pullRes.changed) {
            notify('تم سحب أحدث العمليات والتحديثات من الخادم بنجاح');
          } else {
            notify('البيانات متطابقة ومحدثة مع المركز الرئيسي والأجهزة الأخرى');
          }
        }
      } finally {
        syncInFlightRef.current = false;
        if (!isSilent) setIsSyncing(false);
      }
    },
    [syncQueue, settings, cloudFirebaseUser, cloudWorkspace, notify, applyRemoteSnapshotPreservingSession]
  );

  useEffect(() => {
    syncNowRef.current = syncNow;
  }, [syncNow]);

  useEffect(() => {
    if (!loading && isAuthenticated && currentUser?.id) {
      writePersistedSession({userId: currentUser.id, activeTab});
    }
  }, [loading, isAuthenticated, currentUser?.id, activeTab]);

  // Fast outbox push when user saves/edits offline or online changes
  useEffect(() => {
    if (isOnline && syncQueue.length > 0 && !loading) {
      const timer = setTimeout(() => {
        void syncNow({silent: true});
      }, 1200);
      return () => clearTimeout(timer);
    }
  }, [isOnline, syncQueue.length, loading, syncNow]);

  // Initial sync on load + background polling fallback when not using live Firestore listener
  useEffect(() => {
    if (loading || !isOnline) return;
    if (!initialSyncDoneRef.current) {
      initialSyncDoneRef.current = true;
      void syncNow({silent: true, forceFull: true});
    }
    const intervalId = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        if (!cloudFirebaseUser || syncQueue.length > 0) {
          void syncNow({silent: true});
        }
      }
    }, 10000);

    const handleResumeSync = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void syncNow({silent: true});
      }
    };

    window.addEventListener('focus', handleResumeSync);
    document.addEventListener('visibilitychange', handleResumeSync);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleResumeSync);
      document.removeEventListener('visibilitychange', handleResumeSync);
    };
  }, [loading, isOnline, cloudFirebaseUser, syncQueue.length, syncNow]);

  const getRateForCurrency = useCallback(
    (currency: CurrencyCode) => getExchangeRateToBaseYer(currency, exchangeRates),
    [exchangeRates]
  );

  const enqueueResult = useCallback((item: SyncQueueItem | null) => {
    if (item) {
      setSyncQueue((prev) => [...prev, item]);
    }
  }, []);

  const recordUserActivity = useCallback(
    async (
      actionType: string,
      module: string,
      recordId: string | undefined,
      summary: string,
      actor?: UserAccount,
      branchOverride?: string
    ) => {
      const who = actor || currentUser;
      if (!who) return;
      const nowIso = new Date().toISOString();
      const entry: ActivityLogEntry = {
        id: generateId('LOG'),
        userId: who.id,
        userName: who.fullName,
        userPhone: who.phone || who.username || '',
        userRole: who.role,
        branchId:
          branchOverride ||
          (settings.activeBranchId !== 'ALL' ? settings.activeBranchId : who.assignedBranchId) ||
          'ALL',
        actionType,
        module,
        recordId,
        summary,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setActivityLogs((prev) => [entry, ...prev].slice(0, 1500));
      enqueueResult(await upsertRecordWithOutbox('activityLogs', entry));
    },
    [currentUser, settings.activeBranchId, enqueueResult]
  );

  const setActiveBranchId = async (branchId: string) => {
    if (currentUser.assignedBranchId !== 'ALL' && branchId !== currentUser.assignedBranchId) {
      notify('حسابك مقيد بنطاق الفرع المعين له فقط', 'warning');
      return;
    }
    const next = {...settings, activeBranchId: branchId};
    setSettings(next);
    await saveSettingsDB(next);
  };

  const applyAuthenticatedUser = useCallback(
    async (target: UserAccount, showWelcome = true) => {
      const nowIso = new Date().toISOString();
      const updatedUser: UserAccount = {...target, lastLoginAt: nowIso, updatedAt: nowIso};
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updatedUser : u)));
      enqueueResult(await upsertRecordWithOutbox('users', updatedUser));

      const nextSettings: AppSettings = {
        ...settings,
        activeUserId: target.id,
        operatorName: target.fullName,
        activeBranchId: target.assignedBranchId,
      };
      setSettings(nextSettings);
      await saveSettingsDB(nextSettings);

      const defaultTab = pickDefaultTabForUser(target);
      setIsAuthenticated(true);
      setActiveTab(defaultTab);
      writePersistedSession({userId: target.id, activeTab: defaultTab});
      await recordUserActivity(
        'تسجيل دخول',
        'الحساب والجلسة',
        target.id,
        `تسجيل دخول ${target.fullName} (الجوال: ${target.phone || target.username})`,
        updatedUser,
        target.assignedBranchId
      );
      void syncNowRef.current?.({silent: true, forceFull: true});
      if (showWelcome) {
        notify(`مرحباً ${target.fullName} — تم تسجيل الدخول والمزامنة التلقائية بنجاح`);
      }
      return updatedUser;
    },
    [settings, enqueueResult, notify, pickDefaultTabForUser, recordUserActivity]
  );

  const loginWithCredentials = async (
    identifier: string,
    password: string
  ): Promise<{ok: boolean; error?: string; user?: UserAccount}> => {
    const cleanRaw = normalizeDigits(identifier).trim();
    const cleanId = cleanRaw.toLowerCase();
    const cleanAr = normalizeArabicCredential(cleanRaw);
    const cleanPhone = normalizePhoneForLogin(cleanRaw);
    const cleanPass = password.trim();
    const normalizedPassDigits = normalizeDigits(cleanPass);
    if (!cleanId || !cleanPass) {
      return {ok: false, error: 'يرجى إدخال الاسم الأول أو رقم الجوال المسجل وكلمة المرور'};
    }
    const target = users.find((u) => {
      if (cleanPhone.length >= 6) {
        if (normalizePhoneForLogin(u.phone) === cleanPhone) return true;
        if (u.staffId) {
          const linked = staff.find((s) => s.id === u.staffId);
          if (linked && normalizePhoneForLogin(linked.phone) === cleanPhone) return true;
        }
      }
      if (
        u.username.trim().toLowerCase() === cleanId ||
        normalizeArabicCredential(u.username) === cleanAr ||
        normalizeArabicCredential(getFirstNameCredential(u.fullName)) === cleanAr ||
        (u.employeeCode && u.employeeCode.toLowerCase() === cleanId) ||
        normalizeArabicCredential(u.fullName) === cleanAr ||
        u.id.toLowerCase() === cleanId
      ) {
        return true;
      }
      return false;
    });
    if (!target) {
      return {
        ok: false,
        error: 'بيانات الدخول غير مطابقة — تأكد من الاسم الأول للمستخدم أو رقم الجوال المسجل',
      };
    }
    if (!target.isActive) {
      return {ok: false, error: 'هذا الحساب موقوف حالياً من قِبل الإدارة — يرجى مراجعة المدير العام أو إدارة الفروع'};
    }
    const passwordMatches =
      verifyUserPassword(target, cleanPass) ||
      (normalizedPassDigits !== cleanPass && verifyUserPassword(target, normalizedPassDigits));
    if (!passwordMatches) {
      return {ok: false, error: 'كلمة المرور غير صحيحة'};
    }
    const updated = await applyAuthenticatedUser(target, true);
    return {ok: true, user: updated};
  };

  const loginWithBiometric = async (
    targetUserId?: string
  ): Promise<{ok: boolean; error?: string; user?: UserAccount}> => {
    const bioResult = await authenticateWithBiometric(targetUserId);
    if (!bioResult.ok || !bioResult.userId) {
      return {ok: false, error: bioResult.error || 'تعذر التحقق بالبصمة'};
    }
    const target = users.find((u) => u.id === bioResult.userId);
    if (!target) {
      return {ok: false, error: 'الحساب المرتبط بهذه البصمة غير موجود في قائمة المستخدمين'};
    }
    if (!target.isActive) {
      return {ok: false, error: 'هذا الحساب موقوف حالياً من قِبل الإدارة'};
    }
    const updated = await applyAuthenticatedUser(target, false);
    void recordUserActivity(
      'تسجيل دخول بالبصمة',
      'الحساب والجلسة',
      target.id,
      `تحقق بيومتري ناجح عبر البصمة للمستخدم ${target.fullName}`,
      updated,
      target.assignedBranchId
    );
    notify(`تم تسجيل الدخول بالبصمة الحيوية بنجاح — مرحباً ${target.fullName}`);
    return {ok: true, user: updated};
  };

  const logoutUser = () => {
    const actor = currentUser;
    writePersistedSession(null);
    setIsAuthenticated(false);
    void (async () => {
      if (actor) {
        await recordUserActivity(
          'تسجيل خروج',
          'الحساب والجلسة',
          actor.id,
          `خروج ${actor.fullName} من النظام ومزامنة التعديلات تلقائياً`,
          actor
        );
      }
      await syncNowRef.current?.({silent: true});
    })();
    notify('تم تسجيل الخروج ومزامنة البيانات تلقائياً');
  };

  const changeOwnPassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ok: boolean; error?: string}> => {
    const cleanCurrent = currentPassword.trim();
    const cleanNext = newPassword.trim();
    if (!verifyUserPassword(currentUser, cleanCurrent)) {
      return {ok: false, error: 'كلمة المرور الحالية غير صحيحة'};
    }
    if (cleanNext.length < 4) {
      return {ok: false, error: 'يجب أن تتكون كلمة المرور الجديدة من 4 خانات على الأقل'};
    }
    const initialFirstNamePass = getInitialFirstNamePassword(currentUser);
    if (
      normalizeArabicCredential(cleanNext) === normalizeArabicCredential(initialFirstNamePass) ||
      cleanNext === INITIAL_ONBOARDING_PASSWORD
    ) {
      return {
        ok: false,
        error: `يرجى اختيار كلمة مرور شخصية جديدة مختلفة عن الكلمة الأولية (${initialFirstNamePass})`,
      };
    }
    const nowIso = new Date().toISOString();
    const updatedUser: UserAccount = {
      ...currentUser,
      pinCode: '',
      passwordHash: hashUserPassword(currentUser.id, cleanNext),
      mustChangePassword: false,
      managedPasswordPreview: cleanNext,
      passwordUpdatedAt: nowIso,
      passwordChangedBy: currentUser.fullName,
      passwordLength: cleanNext.length,
      updatedAt: nowIso,
    };
    setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? updatedUser : u)));
    enqueueResult(await upsertRecordWithOutbox('users', updatedUser));
    await recordUserActivity(
      'تغيير كلمة المرور',
      'الحساب والجلسة',
      currentUser.id,
      `قام ${currentUser.fullName} بتعيين كلمة مرور جديدة وتحديث قائمة المستخدمين`,
      updatedUser
    );
    void syncNowRef.current?.({silent: true});
    notify('تم تحديث كلمة المرور بنجاح وتأمين الحساب');
    return {ok: true};
  };

  const resetUserPasswordToInitial = async (userId: string): Promise<string | null> => {
    if (!hasPermission('manage_users')) {
      notify('إعادة تعيين كلمات مرور المستخدمين تتطلب صلاحية إدارة الصلاحيات', 'error');
      return null;
    }
    const target = users.find((u) => u.id === userId);
    if (!target) return null;
    const nowIso = new Date().toISOString();
    const firstNameLogin = getFirstNameCredential(target.fullName) || target.username.trim();
    const updated: UserAccount = {
      ...target,
      username: firstNameLogin,
      pinCode: '',
      passwordHash: hashUserPassword(target.id, firstNameLogin),
      mustChangePassword: true,
      managedPasswordPreview: firstNameLogin,
      passwordUpdatedAt: nowIso,
      passwordChangedBy: currentUser.fullName,
      passwordLength: firstNameLogin.length,
      updatedAt: nowIso,
    };
    setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
    enqueueResult(await upsertRecordWithOutbox('users', updated));
    void recordUserActivity(
      'إعادة تعيين كلمة المرور للاسم الأول',
      'المستخدمين والصلاحيات',
      target.id,
      `أعاد ${currentUser.fullName} حساب ${target.fullName} إلى كلمة المرور الأولية (${firstNameLogin})`
    );
    void syncNowRef.current?.({silent: true});
    notify(`تمت إعادة تعيين دخول ${target.fullName} إلى الاسم الأول (${firstNameLogin}) وسيُطلب تغييره عند الدخول`);
    return firstNameLogin;
  };

  const switchUser = async (userId: string, pinCode?: string): Promise<boolean> => {
    const target = users.find((u) => u.id === userId);
    if (!target) {
      notify('المستخدم غير موجود', 'error');
      return false;
    }
    if (!target.isActive) {
      notify('هذا الحساب موقوف من قبل الإدارة', 'error');
      return false;
    }
    if (!pinCode || !verifyUserPassword(target, pinCode)) {
      notify('كلمة المرور غير صحيحة — يُمنع التبديل دون التحقق من كلمة مرور الحساب', 'error');
      return false;
    }
    await applyAuthenticatedUser(target, true);
    return true;
  };

  const saveUser = async (user: UserAccount, silent = false) => {
    if (!hasPermission('manage_users')) {
      notify('تعديل أو إنشاء حسابات المستخدمين يتطلب صلاحية إدارة الصلاحيات', 'error');
      return;
    }
    const cleanUsername = user.username.trim() || getFirstNameCredential(user.fullName);
    const cleanPhone = normalizeDigits(user.phone || '').trim();
    const cleanPhoneNorm = normalizePhoneForLogin(cleanPhone);

    const duplicateUsername = users.find(
      (u) => u.id !== user.id && normalizeArabicCredential(u.username) === normalizeArabicCredential(cleanUsername)
    );
    if (duplicateUsername) {
      notify(`اسم الدخول (${cleanUsername}) مستخدم بالفعل لموظف آخر (${duplicateUsername.fullName}) — يُمنع مشاركة الحسابات`, 'error');
      return;
    }

    if (cleanPhoneNorm.length >= 6) {
      const duplicatePhone = users.find(
        (u) => u.id !== user.id && normalizePhoneForLogin(u.phone) === cleanPhoneNorm
      );
      if (duplicatePhone) {
        notify(`رقم الجوال (${cleanPhone}) مرتبط بالفعل بحساب موظف آخر (${duplicatePhone.fullName}) — لكل موظف رقم جوال مستقل`, 'error');
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const existing = users.find((u) => u.id === user.id);
    const rawNewPass = user.pinCode ? user.pinCode.trim() : '';
    const defaultFirstPass = getFirstNameCredential(user.fullName) || cleanUsername;
    const passwordHash = rawNewPass
      ? hashUserPassword(user.id, rawNewPass)
      : user.passwordHash || existing?.passwordHash || hashUserPassword(user.id, defaultFirstPass);
    const mustChangePassword = rawNewPass
      ? typeof user.mustChangePassword === 'boolean'
        ? user.mustChangePassword
        : normalizeArabicCredential(rawNewPass) === normalizeArabicCredential(defaultFirstPass)
      : user.mustChangePassword ?? existing?.mustChangePassword ?? true;

    const managedPasswordPreview = rawNewPass
      ? rawNewPass
      : user.managedPasswordPreview ||
        existing?.managedPasswordPreview ||
        (mustChangePassword ? defaultFirstPass : undefined);

    const record: UserAccount = {
      ...user,
      username: cleanUsername,
      phone: cleanPhone,
      pinCode: '',
      passwordHash,
      mustChangePassword,
      managedPasswordPreview,
      passwordUpdatedAt: rawNewPass ? nowIso : user.passwordUpdatedAt || existing?.passwordUpdatedAt,
      passwordChangedBy: rawNewPass ? currentUser.fullName : user.passwordChangedBy || existing?.passwordChangedBy,
      passwordLength: rawNewPass ? rawNewPass.length : user.passwordLength ?? existing?.passwordLength,
      updatedAt: nowIso,
    };
    setUsers((prev) => {
      const exists = prev.some((u) => u.id === record.id);
      return exists ? prev.map((u) => (u.id === record.id ? record : u)) : [...prev, record];
    });
    enqueueResult(await upsertRecordWithOutbox('users', record));

    if (record.id === settings.activeUserId) {
      const nextActiveSettings: AppSettings = {
        ...settings,
        operatorName: record.fullName,
        activeBranchId:
          record.assignedBranchId === 'ALL'
            ? settings.activeBranchId || 'ALL'
            : record.assignedBranchId,
      };
      setSettings(nextActiveSettings);
      await saveSettingsDB(nextActiveSettings);
    }

    void recordUserActivity(
      existing ? (rawNewPass ? 'تحديث بيانات وكلمة مرور مستخدم' : 'تعديل مستخدم') : 'إنشاء مستخدم',
      'المستخدمين والصلاحيات',
      record.id,
      `${existing ? 'تحديث حساب' : 'إضافة حساب'} ${record.fullName} (الجوال: ${cleanPhone || '—'})`
    );

    if (record.staffId) {
      const linkedStaff = staff.find((s) => s.id === record.staffId);
      if (linkedStaff && (linkedStaff.linkedUserId !== record.id || (cleanPhone && linkedStaff.phone !== cleanPhone))) {
        const updatedStaff: StaffMember = {
          ...linkedStaff,
          linkedUserId: record.id,
          phone: cleanPhone || linkedStaff.phone,
          updatedAt: nowIso,
        };
        setStaff((prev) => prev.map((s) => (s.id === updatedStaff.id ? updatedStaff : s)));
        enqueueResult(await upsertRecordWithOutbox('staff', updatedStaff));
      }
    }

    void syncNowRef.current?.({silent: true});

    if (!silent) {
      notify(`تم حفظ بيانات المستخدم ${record.fullName} ومزامنتها تلقائياً`);
    }
  };

  const deleteUser = async (id: string) => {
    if (!hasPermission('manage_users')) {
      notify('حذف حسابات المستخدمين يتطلب صلاحية إدارة الصلاحيات', 'error');
      return;
    }
    if (id === currentUser.id) {
      notify('لا يمكن حذف المستخدم النشط حالياً', 'warning');
      return;
    }
    const target = users.find((u) => u.id === id);
    setUsers((prev) => prev.filter((u) => u.id !== id));
    enqueueResult(await deleteRecordWithOutbox('users', id));
    void recordUserActivity(
      'حذف مستخدم',
      'المستخدمين والصلاحيات',
      id,
      `حذف حساب المستخدم ${target?.fullName || id}`
    );
    void syncNowRef.current?.({silent: true});
    notify('تم حذف حساب المستخدم');
  };

  const updateSettings = async (partial: Partial<AppSettings>) => {
    if (partial.customSyncUrl !== undefined && partial.customSyncUrl !== settings.customSyncUrl) {
      localServerRetryAtRef.current = 0;
    }
    const merged: AppSettings = {...settings, ...partial};
    const nextEnabled: CurrencyCode[] = (['YER_NEW', 'YER', 'SAR', 'USD'] as CurrencyCode[]).filter(
      (c) => c === 'YER_NEW' || c === 'YER' || (merged.enabledCurrencies || ['YER_NEW', 'YER']).includes(c)
    );
    const safeDefault: CurrencyCode = nextEnabled.includes(merged.defaultCurrency)
      ? merged.defaultCurrency
      : 'YER_NEW';
    const next: AppSettings = {
      ...merged,
      enabledCurrencies: nextEnabled,
      defaultCurrency: safeDefault,
    };
    setSettings(next);
    const sharedKeysChanged =
      partial.companyName !== undefined ||
      partial.companySubtitle !== undefined ||
      partial.defaultCurrency !== undefined ||
      partial.enabledCurrencies !== undefined ||
      partial.approvedBanks !== undefined ||
      partial.printFooterNote !== undefined;
    if (sharedKeysChanged) {
      enqueueResult(await saveSharedSettingsOutbox(next));
    } else {
      await saveSettingsDB(next);
    }
    void recordUserActivity(
      'تحديث إعدادات النظام',
      'الإعدادات والمزامنة',
      'settings',
      `تحديث إعدادات النظام والعملات (${Object.keys(partial).join('، ')})`
    );
    notify('تم حفظ إعدادات النظام والعملات');
  };

  const updateExchangeRates = async (
    usd: number,
    sar: number,
    extra?: {usdNew?: number; sarNew?: number; newPerOldRate?: number}
  ) => {
    const next = normalizeExchangeRates({
      ...exchangeRates,
      YER: 1,
      USD: usd,
      SAR: sar,
      usdNew: extra?.usdNew ?? exchangeRates.usdNew,
      sarNew: extra?.sarNew ?? exchangeRates.sarNew,
      newPerOldRate: extra?.newPerOldRate ?? exchangeRates.newPerOldRate,
      updatedAt: new Date().toISOString(),
    });
    setExchangeRates(next);
    enqueueResult(await saveExchangeRatesDB(next));
    void recordUserActivity(
      'تحديث أسعار الصرف',
      'المحاسبة والعملات',
      'exchange_rates',
      `تحديث أسعار الصرف (دولار: ${usd} / سعودي: ${sar})`
    );
    notify('تم تحديث أسعار الصرف المرجعية (الطبعتين القديم والجديد والعملات الأجنبية) بنجاح');
  };

  const saveBranch = async (branch: Branch, silent = false) => {
    const isEdit = branches.some((b) => b.id === branch.id);
    const record = {...branch, updatedAt: new Date().toISOString()};
    setBranches((prev) => {
      const exists = prev.some((b) => b.id === record.id);
      return exists ? prev.map((b) => (b.id === record.id ? record : b)) : [...prev, record];
    });
    enqueueResult(await upsertRecordWithOutbox('branches', record));
    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تعديل فرع/نقطة' : 'إضافة فرع/نقطة',
        'الفروع ونقاط الخدمة',
        record.id,
        `${isEdit ? 'تعديل' : 'إضافة'} فرع ${record.name} (${record.code})`,
        undefined,
        record.id
      );
      notify(`تم حفظ بيانات ${record.name}`);
    }
  };

  const toggleBranchPointClosed = async (branchId: string, isClosed: boolean, reason?: string) => {
    const target = branches.find((b) => b.id === branchId);
    if (!target) return;
    const updated: Branch = {
      ...target,
      isPointClosed: isClosed,
      closedReason: isClosed ? reason?.trim() || 'نقطة الاستلام مغلقة مؤقتاً' : undefined,
      updatedAt: new Date().toISOString(),
    };
    setBranches((prev) => prev.map((b) => (b.id === branchId ? updated : b)));
    enqueueResult(await upsertRecordWithOutbox('branches', updated));
    void recordUserActivity(
      isClosed ? 'إغلاق نقطة استلام' : 'إعادة فتح نقطة استلام',
      'الفروع ونقاط الخدمة',
      branchId,
      `${isClosed ? 'إغلاق' : 'إعادة فتح'} (${target.name})${isClosed && updated.closedReason ? ` — ${updated.closedReason}` : ''}`,
      undefined,
      branchId
    );
    notify(isClosed ? `تم تعيين (${target.name}) كنقطة مغلقة` : `تم إعادة فتح (${target.name}) للاستلام`);
  };

  const deleteBranch = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف الفروع', 'error');
      return;
    }
    const target = branches.find((b) => b.id === id);
    setBranches((prev) => prev.filter((b) => b.id !== id));
    enqueueResult(await deleteRecordWithOutbox('branches', id));
    if (settings.activeBranchId === id) {
      const next = {...settings, activeBranchId: 'ALL'};
      setSettings(next);
      await saveSettingsDB(next);
    }
    void recordUserActivity('حذف فرع', 'الفروع ونقاط الخدمة', id, `حذف الفرع ${target?.name || id}`);
    notify('تم حذف الفرع/النقطة');
  };

  const saveTrip = async (trip: Trip, silent = false) => {
    const isEdit = trips.some((t) => t.id === trip.id);
    const record = {...trip, updatedAt: new Date().toISOString()};
    setTrips((prev) => {
      const exists = prev.some((t) => t.id === record.id);
      return exists ? prev.map((t) => (t.id === record.id ? record : t)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('trips', record));
    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تعديل رحلة' : 'إضافة رحلة',
        'الرحلات والركاب',
        record.id,
        `${isEdit ? 'تحديث' : 'إنشاء'} الرحلة ${record.tripNumber} (${record.routeLabel})`
      );
      notify(`تم حفظ الرحلة ${record.tripNumber}`);
    }
  };

  const transferTripEnRoute = async (tripId: string, payload: TransferTripPayload) => {
    const targetTrip = trips.find((t) => t.id === tripId);
    if (!targetTrip) return;

    const nowIso = new Date().toISOString();
    const linkedBookings = bookings.filter((b) => b.tripId === tripId && b.status !== 'ملغي');
    const linkedParcels = parcels.filter((p) => p.tripId === tripId);
    const linkedCustodies = custodies.filter((c) => c.tripId === tripId);

    const transferLog: TripTransferRecord = {
      id: generateId('TRN'),
      transferredAt: nowIso,
      transferredBy: currentUser.fullName,
      reason: payload.reason.trim() || 'نقل طارئ أثناء الطريق',
      fromDriverName: targetTrip.driverName,
      fromDriverPhone: targetTrip.driverPhone,
      fromVehicleCode: targetTrip.vehicleCode,
      fromVehiclePlate: targetTrip.vehiclePlate,
      toDriverId: payload.newDriverId,
      toDriverName: payload.newDriverName.trim(),
      toDriverPhone: payload.newDriverPhone.trim(),
      toVehicleCode: payload.newVehicleCode.trim(),
      toVehiclePlate: payload.newVehiclePlate.trim(),
      transferredPassengersCount: linkedBookings.length,
      transferredParcelsCount: linkedParcels.length,
      transferredCustodiesCount: linkedCustodies.length,
    };

    const updatedTrip: Trip = {
      ...targetTrip,
      driverId: payload.newDriverId || `drv-${Date.now().toString().slice(-4)}`,
      driverName: payload.newDriverName.trim(),
      driverPhone: payload.newDriverPhone.trim(),
      vehicleCode: payload.newVehicleCode.trim(),
      vehiclePlate: payload.newVehiclePlate.trim(),
      transferHistory: [...(targetTrip.transferHistory || []), transferLog],
      notes: `${targetTrip.notes ? `${targetTrip.notes} | ` : ''}نقل أثناء الطريق إلى ${payload.newVehicleCode.trim()} بقيادة ${payload.newDriverName.trim()} (${transferLog.reason})`,
      updatedAt: nowIso,
    };

    setTrips((prev) => prev.map((t) => (t.id === tripId ? updatedTrip : t)));
    enqueueResult(await upsertRecordWithOutbox('trips', updatedTrip));

    // Add audit history entry to all linked parcels so search & parcel timeline preserve full en-route history
    for (const p of linkedParcels) {
      const updatedParcel: Parcel = {
        ...p,
        statusHistory: [
          ...p.statusHistory,
          {
            status: p.status,
            timestamp: nowIso,
            branchName: `أثناء الطريق (${targetTrip.tripNumber})`,
            note: `نقل الرحلة والطرود من ${transferLog.fromVehicleCode} (${transferLog.fromDriverName}) إلى ${transferLog.toVehicleCode} (${transferLog.toDriverName}) — السبب: ${transferLog.reason}`,
          },
        ],
        updatedAt: nowIso,
      };
      setParcels((prev) => prev.map((x) => (x.id === p.id ? updatedParcel : x)));
      enqueueResult(await upsertRecordWithOutbox('parcels', updatedParcel));
    }

    // Annotate open custodies linked to this trip for clear driver handover accountability
    for (const c of linkedCustodies) {
      if (c.status !== 'مغلقة ومرحلة') {
        const updatedCustody: DriverCustody = {
          ...c,
          notes: `${c.notes ? `${c.notes} | ` : ''}تحويل عهدة أثناء الطريق للسائق البديل ${transferLog.toDriverName} (${transferLog.toDriverPhone})`,
          updatedAt: nowIso,
        };
        setCustodies((prev) => prev.map((x) => (x.id === c.id ? updatedCustody : x)));
        enqueueResult(await upsertRecordWithOutbox('custodies', updatedCustody));
      }
    }

    void recordUserActivity(
      'نقل رحلة أثناء الطريق',
      'الرحلات والركاب',
      tripId,
      `تحويل الرحلة ${targetTrip.tripNumber} إلى المركبة ${transferLog.toVehicleCode} بقيادة ${transferLog.toDriverName}`
    );
    notify(
      `تم نقل الرحلة ${targetTrip.tripNumber} بكامل الركاب (${linkedBookings.length}) والطرود (${linkedParcels.length}) إلى ${transferLog.toDriverName}`
    );
  };

  const deleteTrip = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف الرحلات', 'error');
      return;
    }
    const target = trips.find((t) => t.id === id);
    setTrips((prev) => prev.filter((t) => t.id !== id));
    enqueueResult(await deleteRecordWithOutbox('trips', id));
    void recordUserActivity('حذف رحلة', 'الرحلات والركاب', id, `حذف الرحلة ${target?.tripNumber || id}`);
    notify('تم حذف سجل الرحلة');
  };

  const saveAccountingEntry = async (entry: AccountingEntry) => {
    const isEdit = accounting.some((a) => a.id === entry.id);
    const record = {...entry, updatedAt: new Date().toISOString()};
    setAccounting((prev) => {
      const exists = prev.some((a) => a.id === record.id);
      return exists ? prev.map((a) => (a.id === record.id ? record : a)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('accounting', record));
    if (!record.referenceModule || record.referenceModule === 'manual') {
      void recordUserActivity(
        isEdit ? 'تعديل قيد/سند' : 'إضافة قيد/سند',
        'المحاسبة والصناديق',
        record.id,
        `${record.voucherType} رقم ${record.voucherNumber} للطرف ${record.partyName} (${record.debit || record.credit} ${record.currency})`,
        undefined,
        record.branchId
      );
    }
  };

  const deleteAccountingEntry = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف القيود أو السندات المعتمدة', 'error');
      return;
    }
    const target = accounting.find((a) => a.id === id);
    setAccounting((prev) => prev.filter((a) => a.id !== id));
    enqueueResult(await deleteRecordWithOutbox('accounting', id));
    void recordUserActivity(
      'حذف قيد/سند',
      'المحاسبة والصناديق',
      id,
      `حذف ${target?.voucherType || 'سند'} ${target?.voucherNumber || id}`
    );
    notify('تم حذف القيد/السند المحاسبي');
  };

  const saveBooking = async (
    booking: TicketBooking,
    createReceiptVoucher = true,
    silent = false
  ): Promise<{booking: TicketBooking; receiptEntry?: AccountingEntry}> => {
    const nowIso = new Date().toISOString();
    let record: TicketBooking = {...booking, updatedAt: nowIso};
    let receiptEntry: AccountingEntry | undefined;

    const paidNow =
      typeof record.paidNowAmount === 'number'
        ? record.paidNowAmount
        : record.paymentMethod === 'آجل'
        ? 0
        : record.fareAmount;

    if (createReceiptVoucher && record.paymentMethod !== 'آجل' && paidNow > 0) {
      const existingAcc = accounting.find(
        (a) =>
          a.id !== record.alightingReceiptAccountingEntryId &&
          a.voucherNumber !== record.alightingReceiptVoucherNumber &&
          a.receiptStage !== 'alighting' &&
          ((record.receiptAccountingEntryId && a.id === record.receiptAccountingEntryId) ||
            (record.receiptVoucherNumber && a.voucherNumber === record.receiptVoucherNumber))
      );
      const entryId = existingAcc?.id || record.receiptAccountingEntryId || generateId('ACC');
      const voucherNumber =
        record.receiptVoucherNumber?.trim() ||
        existingAcc?.voucherNumber ||
        `RVB-${Date.now().toString().slice(-6)}`;
      const brName = branches.find((b) => b.id === record.branchId)?.name || 'صندوق الفرع';
      const payMethodOnly = formatPaymentDetailLabel({
        paymentMethod: record.paymentMethod,
        cashPaymentMode: 'نقدي بالكامل',
        paidNowAmount: paidNow,
        remainingAmount: 0,
        currency: record.currency,
        transferDestinationType: record.transferDestinationType,
        transferTargetName: record.transferTargetName,
        transferRef: record.transferRef,
      });

      receiptEntry = {
        id: entryId,
        voucherNumber,
        date: existingAcc?.date || record.createdAt.slice(0, 10) || todayISO(),
        branchId: record.branchId,
        voucherType: 'سند قبض',
        accountPartyType: 'صندوق فرع',
        partyId: record.branchId,
        partyName: brName,
        description: `سند قبض عند الركوب — ${record.bookingType === 'general' ? 'حجز عام' : 'تذكرة راكب'} ${record.ticketNumber} — ${record.passengerName} — المبلغ المقبوض عند الركوب فقط: ${paidNow} ${record.currency} (${payMethodOnly})`,
        debit: paidNow,
        credit: 0,
        currency: record.currency,
        exchangeRateToYer: record.exchangeRateToYer || getRateForCurrency(record.currency),
        referenceModule: 'trips',
        referenceId: record.tripId || record.id,
        receiptStage: 'boarding',
        createdBy: existingAcc?.createdBy || settings.operatorName,
        createdAt: existingAcc?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await saveAccountingEntry(receiptEntry);
      record = {
        ...record,
        receiptVoucherNumber: voucherNumber,
        receiptAccountingEntryId: entryId,
      };
    }

    setBookings((prev) => {
      const exists = prev.some((b) => b.id === record.id);
      return exists ? prev.map((b) => (b.id === record.id ? record : b)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('bookings', record));

    if (!silent) {
      void recordUserActivity(
        bookings.some((b) => b.id === record.id) ? 'تعديل تذكرة/حجز' : 'إصدار تذكرة/حجز',
        'الرحلات والركاب',
        record.id,
        `${record.bookingType === 'general' ? 'حجز عام' : 'تذكرة'} ${record.ticketNumber} — ${record.passengerName} (${record.fareAmount} ${record.currency})`,
        undefined,
        record.branchId
      );
      notify(
        record.bookingType === 'general'
          ? `تم تسجيل الحجز العام ${record.ticketNumber}${receiptEntry ? ` وترحيل سند قبض ${receiptEntry.voucherNumber}` : ''}`
          : `تم إصدار التذكرة ${record.ticketNumber}${receiptEntry ? ` وسند قبض ${receiptEntry.voucherNumber}` : ''}`
      );
    }
    return {booking: record, receiptEntry};
  };

  const collectBookingRemainingVoucher = async (
    bookingId: string,
    confirmingBranchId?: string
  ): Promise<AccountingEntry | null> => {
    const found = bookings.find((b) => b.id === bookingId);
    if (!found) return null;

    const existingAlighting = accounting.find(
      (a) =>
        a.id !== found.receiptAccountingEntryId &&
        a.voucherNumber !== found.receiptVoucherNumber &&
        a.receiptStage !== 'boarding' &&
        ((found.alightingReceiptAccountingEntryId && a.id === found.alightingReceiptAccountingEntryId) ||
          (found.alightingReceiptVoucherNumber && a.voucherNumber === found.alightingReceiptVoucherNumber) ||
          (a.referenceModule === 'trips' &&
            a.voucherType === 'سند قبض' &&
            a.description.includes(found.ticketNumber) &&
            (a.receiptStage === 'alighting' || a.description.includes('تحصيل المتبقي عند النزول'))))
    );
    if (existingAlighting) {
      if (!found.alightingReceiptAccountingEntryId || !found.alightingReceiptVoucherNumber) {
        const patched: TicketBooking = {
          ...found,
          alightingReceiptAccountingEntryId: existingAlighting.id,
          alightingReceiptVoucherNumber: existingAlighting.voucherNumber,
          remainingCollectedAt: found.remainingCollectedAt || existingAlighting.createdAt,
          updatedAt: new Date().toISOString(),
        };
        setBookings((prev) => prev.map((b) => (b.id === patched.id ? patched : b)));
        enqueueResult(await upsertRecordWithOutbox('bookings', patched));
      }
      return existingAlighting;
    }

    const paidNow =
      typeof found.paidNowAmount === 'number'
        ? found.paidNowAmount
        : found.paymentMethod === 'آجل'
        ? 0
        : found.fareAmount;
    const remaining =
      typeof found.remainingAmount === 'number'
        ? found.remainingAmount
        : Math.max(0, found.fareAmount - paidNow);

    if (remaining <= 0) {
      notify('لا يوجد مبلغ متبقٍ غير مدفوع على هذه التذكرة/الحجز', 'warning');
      return null;
    }

    const nowIso = new Date().toISOString();
    const trip = found.tripId ? trips.find((t) => t.id === found.tripId) : undefined;
    const targetBranchId =
      confirmingBranchId ||
      (settings.activeBranchId !== 'ALL' ? settings.activeBranchId : undefined) ||
      found.destinationBranchId ||
      trip?.destinationBranchId ||
      found.branchId;
    const brName = branches.find((b) => b.id === targetBranchId)?.name || 'صندوق الفرع المستلم';
    const voucherNumber = found.alightingReceiptVoucherNumber || `ARV-${Date.now().toString().slice(-6)}`;
    const entryId = found.alightingReceiptAccountingEntryId || generateId('ACC');

    const arrivalEntry: AccountingEntry = {
      id: entryId,
      voucherNumber,
      date: todayISO(),
      branchId: targetBranchId,
      voucherType: 'سند قبض',
      accountPartyType: 'صندوق فرع',
      partyId: targetBranchId,
      partyName: brName,
      description: `تحصيل المتبقي عند النزول — ${found.bookingType === 'general' ? 'حجز عام' : 'تذكرة'} ${found.ticketNumber} (${found.passengerName}) — المبلغ المقبوض عند النزول فقط: ${remaining} ${found.currency}`,
      debit: remaining,
      credit: 0,
      currency: found.currency,
      exchangeRateToYer: found.exchangeRateToYer || getRateForCurrency(found.currency),
      referenceModule: 'trips',
      referenceId: found.tripId || found.id,
      receiptStage: 'alighting',
      createdBy: currentUser.fullName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveAccountingEntry(arrivalEntry);

    const updated: TicketBooking = {
      ...found,
      status: found.status === 'مؤكد' ? 'راكب' : found.status,
      alightingConfirmed: true,
      alightingConfirmedAt: found.alightingConfirmedAt || nowIso,
      alightingConfirmedBy: found.alightingConfirmedBy || currentUser.fullName,
      alightingBranchId: targetBranchId,
      alightingReceiptVoucherNumber: voucherNumber,
      alightingReceiptAccountingEntryId: entryId,
      remainingCollectedAt: nowIso,
      updatedAt: nowIso,
    };
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
    enqueueResult(await upsertRecordWithOutbox('bookings', updated));
    void recordUserActivity(
      'تحصيل متبقي تذكرة وسند قبض',
      'الرحلات والركاب',
      bookingId,
      `تحصيل المتبقي عند النزول (${remaining} ${found.currency}) وإصدار سند قبض ${voucherNumber} للراكب ${found.passengerName}`,
      undefined,
      targetBranchId
    );
    notify(`تم تحصيل المبلغ المتبقي عند النزول (${remaining} ${found.currency}) وإصدار سند قبض ${voucherNumber}`);
    return arrivalEntry;
  };

  const ensureBookingReceiptVoucher = async (
    bookingId: string,
    mode: 'auto' | 'initial' | 'remaining' = 'auto'
  ): Promise<AccountingEntry | null> => {
    const found = bookings.find((b) => b.id === bookingId);
    if (!found) return null;

    const paidNow =
      typeof found.paidNowAmount === 'number'
        ? found.paidNowAmount
        : found.paymentMethod === 'آجل'
        ? 0
        : found.fareAmount;
    const remaining =
      typeof found.remainingAmount === 'number'
        ? found.remainingAmount
        : Math.max(0, found.fareAmount - paidNow);

    if (
      mode === 'remaining' ||
      (mode === 'auto' && remaining > 0 && (Boolean(found.alightingConfirmed) || Boolean(found.remainingCollectedAt) || paidNow <= 0))
    ) {
      return await collectBookingRemainingVoucher(bookingId);
    }

    const existing = accounting.find(
      (a) =>
        a.id !== found.alightingReceiptAccountingEntryId &&
        a.voucherNumber !== found.alightingReceiptVoucherNumber &&
        a.receiptStage !== 'alighting' &&
        ((found.receiptAccountingEntryId && a.id === found.receiptAccountingEntryId) ||
          (found.receiptVoucherNumber && a.voucherNumber === found.receiptVoucherNumber) ||
          (a.referenceModule === 'trips' &&
            a.voucherType === 'سند قبض' &&
            a.description.includes(found.ticketNumber) &&
            !a.description.includes('تحصيل المتبقي عند النزول') &&
            !a.description.includes('سند قبض المتبقي عند النزول')))
    );
    if (existing) {
      if (!found.receiptAccountingEntryId || !found.receiptVoucherNumber) {
        const patched: TicketBooking = {
          ...found,
          receiptAccountingEntryId: existing.id,
          receiptVoucherNumber: existing.voucherNumber,
          updatedAt: new Date().toISOString(),
        };
        setBookings((prev) => prev.map((b) => (b.id === patched.id ? patched : b)));
        enqueueResult(await upsertRecordWithOutbox('bookings', patched));
      }
      return existing;
    }

    if (paidNow <= 0 || found.paymentMethod === 'آجل') {
      if (mode === 'initial') {
        notify('لم يُقبض أي مبلغ عند الركوب لهذه التذكرة — يمكن قطع سند المتبقي عند النزول', 'warning');
        return null;
      }
      if (remaining > 0) {
        return await collectBookingRemainingVoucher(bookingId);
      }
      notify('هذه التذكرة/الحجز آجلة ولم يُدفع منها مبلغ بعد لإصدار سند قبض', 'warning');
      return null;
    }
    const res = await saveBooking(found, true, true);
    return res.receiptEntry || null;
  };

  const assignGeneralBookingToTrip = async (bookingId: string, tripId: string, seatNumber?: number) => {
    const found = bookings.find((b) => b.id === bookingId);
    const targetTrip = trips.find((t) => t.id === tripId);
    if (!found || !targetTrip) return;

    const taken = new Set(
      bookings.filter((b) => b.tripId === tripId && b.status !== 'ملغي').map((b) => b.seatNumber)
    );
    let assignedSeat = seatNumber;
    if (!assignedSeat) {
      for (let i = 1; i <= targetTrip.totalSeats; i++) {
        if (!taken.has(i)) {
          assignedSeat = i;
          break;
        }
      }
    }

    const updated: TicketBooking = {
      ...found,
      tripId,
      bookingType: 'trip',
      seatNumber: assignedSeat || 1,
      status: found.status === 'ملغي' ? 'مؤكد' : found.status,
      updatedAt: new Date().toISOString(),
    };
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
    enqueueResult(await upsertRecordWithOutbox('bookings', updated));
    void recordUserActivity(
      'تسكين حجز عام على رحلة',
      'الرحلات والركاب',
      bookingId,
      `إلحاق الراكب ${found.passengerName} بالرحلة ${targetTrip.tripNumber} (مقعد ${updated.seatNumber})`
    );
    notify(`تم إلحاق الراكب ${found.passengerName} بالرحلة ${targetTrip.tripNumber} (مقعد ${updated.seatNumber})`);
  };

  const confirmPassengerArrival = async (
    bookingId: string,
    confirmingBranchId?: string
  ): Promise<AccountingEntry | undefined> => {
    const found = bookings.find((b) => b.id === bookingId);
    if (!found) return undefined;
    const nowIso = new Date().toISOString();
    const trip = found.tripId ? trips.find((t) => t.id === found.tripId) : undefined;
    const targetBranchId =
      confirmingBranchId ||
      (settings.activeBranchId !== 'ALL' ? settings.activeBranchId : undefined) ||
      found.destinationBranchId ||
      trip?.destinationBranchId ||
      found.branchId;

    const remaining = Number(found.remainingAmount) || 0;
    let arrivalEntry: AccountingEntry | undefined;
    if (remaining > 0 && found.paymentMethod !== 'آجل') {
      const collected = await collectBookingRemainingVoucher(bookingId, targetBranchId);
      arrivalEntry = collected || undefined;
    } else {
      const updated: TicketBooking = {
        ...found,
        status: found.status === 'مؤكد' ? 'راكب' : found.status,
        alightingConfirmed: true,
        alightingConfirmedAt: nowIso,
        alightingConfirmedBy: currentUser.fullName,
        alightingBranchId: targetBranchId,
        updatedAt: nowIso,
      };
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
      enqueueResult(await upsertRecordWithOutbox('bookings', updated));
      void recordUserActivity(
        'تأكيد نزول راكب',
        'الرحلات والركاب',
        bookingId,
        `تأكيد نزول الراكب ${found.passengerName} (تذكرة ${found.ticketNumber})`,
        undefined,
        targetBranchId
      );
      notify(`تم تأكيد نزول الراكب ${found.passengerName} من قبل مدير الفرع`);
    }
    return arrivalEntry;
  };

  const applyBookingDiscount = async (
    bookingId: string,
    discountAmount: number,
    reason: string
  ): Promise<{booking: TicketBooking; discountEntry?: AccountingEntry} | null> => {
    const found = bookings.find((b) => b.id === bookingId);
    if (!found) return null;
    if (found.status === 'ملغي') {
      notify('لا يمكن تطبيق خصم على تذكرة ملغاة', 'warning');
      return null;
    }
    const cleanDiscount = Math.max(0, Number(discountAmount) || 0);
    const origFare = found.originalFareAmount ?? found.fareAmount;
    const prevDiscount = found.discountAmount || 0;
    const newTotalDiscount = prevDiscount + cleanDiscount;
    if (cleanDiscount <= 0) {
      notify('يرجى إدخال مبلغ خصم صحيح أكبر من الصفر', 'warning');
      return null;
    }
    if (newTotalDiscount > origFare) {
      notify(`مجموع الخصم (${newTotalDiscount}) لا يمكن أن يتجاوز السعر الأصلي للتذكرة (${origFare})`, 'error');
      return null;
    }

    const nowIso = new Date().toISOString();
    const newNetFare = Math.max(0, origFare - newTotalDiscount);
    const prevPaidNow =
      typeof found.paidNowAmount === 'number'
        ? found.paidNowAmount
        : found.paymentMethod === 'آجل'
        ? 0
        : found.fareAmount;
    const prevRemaining =
      typeof found.remainingAmount === 'number'
        ? found.remainingAmount
        : found.paymentMethod === 'آجل'
        ? found.fareAmount
        : Math.max(0, found.fareAmount - prevPaidNow);

    let nextPaidNow = prevPaidNow;
    let nextRemaining = prevRemaining;
    let cashRefund = 0;

    if (found.paymentMethod === 'آجل') {
      nextPaidNow = 0;
      nextRemaining = newNetFare;
    } else if (found.alightingConfirmed) {
      const totalCollectedBefore = Math.min(found.fareAmount, prevPaidNow + prevRemaining);
      const excessOverNet = Math.max(0, totalCollectedBefore - newNetFare);
      cashRefund = excessOverNet;
      if (prevPaidNow >= excessOverNet) {
        nextPaidNow = prevPaidNow - excessOverNet;
      } else {
        const left = excessOverNet - prevPaidNow;
        nextPaidNow = 0;
        nextRemaining = Math.max(0, prevRemaining - left);
      }
    } else {
      nextPaidNow = Math.min(prevPaidNow, newNetFare);
      cashRefund = Math.max(0, prevPaidNow - nextPaidNow);
      nextRemaining = Math.max(0, newNetFare - nextPaidNow);
    }

    // Reconcile linked receipt voucher debit to reflect actual net cash in box (prevents double-deduction)
    const linkedReceipt = accounting.find(
      (a) =>
        (found.receiptAccountingEntryId && a.id === found.receiptAccountingEntryId) ||
        (found.receiptVoucherNumber && a.voucherNumber === found.receiptVoucherNumber)
    );
    if (linkedReceipt && linkedReceipt.debit !== nextPaidNow) {
      await saveAccountingEntry({
        ...linkedReceipt,
        debit: nextPaidNow,
        description: `${linkedReceipt.description.replace(/ \[تم تطبيق خصم .*?\]$/, '')} [تم تطبيق خصم إجمالي ${newTotalDiscount} ليصبح الصافي ${newNetFare}]`,
        updatedAt: nowIso,
      });
    }

    const brName = branches.find((b) => b.id === found.branchId)?.name || 'صندوق الفرع';
    const discountVoucherNumber = found.discountVoucherNumber || `DS-${Date.now().toString().slice(-6)}`;
    const discountEntryId = found.discountAccountingEntryId || generateId('ACC');
    const cleanReason = reason.trim() || 'خصم إداري بعد قطع التذكرة';
    const combinedReason =
      found.discountReason && prevDiscount > 0 ? `${found.discountReason} + ${cleanReason}` : cleanReason;

    const discountEntry: AccountingEntry = {
      id: discountEntryId,
      voucherNumber: discountVoucherNumber,
      date: todayISO(),
      branchId: found.branchId,
      voucherType: 'قيد تسوية',
      accountPartyType: 'عميل/مرسل',
      partyId: `cust-${found.passengerPhone || found.passengerName}`,
      partyName: found.passengerName,
      description: `خصم بعد قطع التذكرة ${found.ticketNumber} (أصلي ${origFare} — خصم ${newTotalDiscount} — صافي ${newNetFare}${
        cashRefund > 0 ? ` — مسترد نقداً ${cashRefund}` : ''
      }) — ${brName} — السبب: ${combinedReason}`,
      debit: 0,
      credit: 0,
      currency: found.currency,
      exchangeRateToYer: found.exchangeRateToYer || getRateForCurrency(found.currency),
      referenceModule: 'trips',
      referenceId: found.tripId || found.id,
      excludeFromExpenseSummary: true,
      createdBy: currentUser.fullName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveAccountingEntry(discountEntry);

    const updated: TicketBooking = {
      ...found,
      originalFareAmount: origFare,
      fareAmount: newNetFare,
      discountAmount: newTotalDiscount,
      discountReason: combinedReason,
      discountAppliedBy: currentUser.fullName,
      discountAppliedAt: nowIso,
      discountVoucherNumber,
      discountAccountingEntryId: discountEntryId,
      paidNowAmount: nextPaidNow,
      remainingAmount: nextRemaining,
      updatedAt: nowIso,
    };
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
    enqueueResult(await upsertRecordWithOutbox('bookings', updated));
    void recordUserActivity(
      'اعتماد خصم على تذكرة',
      'الرحلات والركاب',
      bookingId,
      `خصم ${cleanDiscount} ${found.currency} على التذكرة ${found.ticketNumber} (${found.passengerName}) — السبب: ${cleanReason}`,
      undefined,
      found.branchId
    );

    notify(
      `تم اعتماد خصم ${cleanDiscount} على التذكرة ${found.ticketNumber} (الصافي: ${newNetFare})${
        cashRefund > 0 ? ` — مسترد نقداً: ${cashRefund}` : ''
      }`
    );
    return {booking: updated, discountEntry};
  };

  const updateBookingStatus = async (id: string, status: TicketStatus) => {
    const found = bookings.find((b) => b.id === id);
    if (!found) return;
    const updated: TicketBooking = {...found, status, updatedAt: new Date().toISOString()};
    setBookings((prev) => prev.map((b) => (b.id === id ? updated : b)));
    enqueueResult(await upsertRecordWithOutbox('bookings', updated));
    void recordUserActivity(
      'تحديث حالة تذكرة',
      'الرحلات والركاب',
      id,
      `تحديث حالة التذكرة ${found.ticketNumber} (${found.passengerName}) إلى (${status})`,
      undefined,
      found.branchId
    );
    notify(`تم تحديث حالة التذكرة إلى: ${status}`);
  };

  const deleteBooking = async (id: string) => {
    const found = bookings.find((b) => b.id === id);
    setBookings((prev) => prev.filter((b) => b.id !== id));
    enqueueResult(await deleteRecordWithOutbox('bookings', id));
    void recordUserActivity(
      'حذف تذكرة',
      'الرحلات والركاب',
      id,
      `حذف التذكرة ${found?.ticketNumber || id}${found ? ` (${found.passengerName})` : ''}`,
      undefined,
      found?.branchId
    );
    notify('تم حذف التذكرة');
  };

  const saveParcel = async (
    parcel: Parcel,
    createReceiptVoucher = true,
    silent = false
  ): Promise<{parcel: Parcel; receiptEntry?: AccountingEntry}> => {
    const nowIso = new Date().toISOString();
    let record: Parcel = {...parcel, updatedAt: nowIso};
    let receiptEntry: AccountingEntry | undefined;

    const paidAtSend =
      typeof record.paidAtSendAmount === 'number'
        ? record.paidAtSendAmount
        : record.paymentType === 'مدفوع مسبقاً' && record.paymentMethod !== 'آجل'
        ? record.shippingFee
        : 0;

    if (createReceiptVoucher && record.paymentMethod !== 'آجل' && paidAtSend > 0) {
      const existingAcc = accounting.find(
        (a) =>
          a.id !== record.deliveryReceiptAccountingEntryId &&
          a.voucherNumber !== record.deliveryReceiptVoucherNumber &&
          a.receiptStage !== 'delivery' &&
          ((record.receiptAccountingEntryId && a.id === record.receiptAccountingEntryId) ||
            (record.receiptVoucherNumber && a.voucherNumber === record.receiptVoucherNumber))
      );
      const entryId = existingAcc?.id || record.receiptAccountingEntryId || generateId('ACC');
      const voucherNumber =
        record.receiptVoucherNumber?.trim() ||
        existingAcc?.voucherNumber ||
        `RVS-${Date.now().toString().slice(-6)}`;
      const sendPayMethodOnly = formatPaymentDetailLabel({
        paymentMethod: record.paymentMethod || 'نقدي',
        cashPaymentMode: 'نقدي بالكامل',
        paidNowAmount: paidAtSend,
        remainingAmount: 0,
        currency: record.currency,
        transferDestinationType: record.transferDestinationType,
        transferTargetName: record.transferTargetName,
        transferRef: record.transferRef,
      });

      receiptEntry = {
        id: entryId,
        voucherNumber,
        date: existingAcc?.date || record.createdAt.slice(0, 10) || todayISO(),
        branchId: record.senderBranchId,
        voucherType: 'سند قبض',
        accountPartyType: 'عميل/مرسل',
        partyId: `sender-${record.senderPhone}`,
        partyName: record.senderName,
        description: `سند قبض عند الإرسال — بوليصة طرد ${record.trackingNumber}${
          record.parcelVoucherNumber?.trim() ? ` — سند طرد: ${record.parcelVoucherNumber.trim()}` : ''
        } — المبلغ المقبوض عند الإرسال فقط: ${paidAtSend} ${record.currency} (${sendPayMethodOnly})`,
        debit: paidAtSend,
        credit: 0,
        currency: record.currency,
        exchangeRateToYer: record.exchangeRateToYer || getRateForCurrency(record.currency),
        referenceModule: 'parcels',
        referenceId: record.id,
        receiptStage: 'send',
        createdBy: existingAcc?.createdBy || settings.operatorName,
        createdAt: existingAcc?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await saveAccountingEntry(receiptEntry);
      record = {
        ...record,
        receiptVoucherNumber: voucherNumber,
        receiptAccountingEntryId: entryId,
      };
    }

    setParcels((prev) => {
      const exists = prev.some((p) => p.id === record.id);
      return exists ? prev.map((p) => (p.id === record.id ? record : p)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('parcels', record));

    if (!silent) {
      void recordUserActivity(
        parcels.some((p) => p.id === record.id) ? 'تعديل بوليصة طرد' : 'إصدار بوليصة طرد',
        'الطرود والشحن',
        record.id,
        `طرد ${record.trackingNumber} من ${record.senderName} إلى ${record.receiverName} (أجرة: ${record.shippingFee} ${record.currency})`,
        undefined,
        record.senderBranchId
      );
      notify(
        `تم حفظ بوليصة الطرد ${record.trackingNumber}${receiptEntry ? ` وسند قبض ${receiptEntry.voucherNumber}` : ''}`
      );
    }
    return {parcel: record, receiptEntry};
  };

  const collectParcelRemainingVoucher = async (
    parcelId: string,
    collectingBranchId?: string
  ): Promise<AccountingEntry | null> => {
    const found = parcels.find((p) => p.id === parcelId);
    if (!found) return null;

    const existingDelivery = accounting.find(
      (a) =>
        a.id !== found.receiptAccountingEntryId &&
        a.voucherNumber !== found.receiptVoucherNumber &&
        a.receiptStage !== 'send' &&
        ((found.deliveryReceiptAccountingEntryId && a.id === found.deliveryReceiptAccountingEntryId) ||
          (found.deliveryReceiptVoucherNumber && a.voucherNumber === found.deliveryReceiptVoucherNumber) ||
          (a.referenceModule === 'parcels' &&
            a.referenceId === found.id &&
            a.voucherType === 'سند قبض' &&
            (a.receiptStage === 'delivery' || a.description.includes('تحصيل المتبقي عند التسليم'))))
    );
    if (existingDelivery) {
      if (!found.deliveryReceiptAccountingEntryId || !found.deliveryReceiptVoucherNumber) {
        const patched: Parcel = {
          ...found,
          deliveryReceiptAccountingEntryId: existingDelivery.id,
          deliveryReceiptVoucherNumber: existingDelivery.voucherNumber,
          remainingCollectedAt: found.remainingCollectedAt || existingDelivery.createdAt,
          updatedAt: new Date().toISOString(),
        };
        setParcels((prev) => prev.map((p) => (p.id === patched.id ? patched : p)));
        enqueueResult(await upsertRecordWithOutbox('parcels', patched));
      }
      return existingDelivery;
    }

    const dueReceive =
      typeof found.dueAtReceiveAmount === 'number'
        ? found.dueAtReceiveAmount
        : found.paymentType === 'الدفع عند الاستلام'
        ? found.shippingFee + (found.codAmount || 0)
        : found.codAmount || 0;

    if (dueReceive <= 0) {
      notify('لا يوجد مبلغ متبقٍ غير مدفوع على هذا الطرد عند الاستلام', 'warning');
      return null;
    }

    const nowIso = new Date().toISOString();
    const branchId = collectingBranchId || found.receiverBranchId;
    const brName = branches.find((b) => b.id === branchId)?.name || 'فرع الاستلام';
    const voucherNumber = found.deliveryReceiptVoucherNumber || `DRV-${Date.now().toString().slice(-6)}`;
    const entryId = found.deliveryReceiptAccountingEntryId || generateId('ACC');

    const entry: AccountingEntry = {
      id: entryId,
      voucherNumber,
      date: todayISO(),
      branchId,
      voucherType: 'سند قبض',
      accountPartyType: 'عميل/مرسل',
      partyId: `receiver-${found.receiverPhone}`,
      partyName: found.receiverName,
      description: `تحصيل المتبقي عند الاستلام والتسليم — بوليصة طرد ${found.trackingNumber} — المبلغ المقبوض عند الاستلام فقط: ${dueReceive} ${found.currency}`,
      debit: dueReceive,
      credit: 0,
      currency: found.currency,
      exchangeRateToYer: found.exchangeRateToYer || getRateForCurrency(found.currency),
      referenceModule: 'parcels',
      referenceId: found.id,
      receiptStage: 'delivery',
      createdBy: currentUser.fullName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveAccountingEntry(entry);

    const nextHistory =
      found.status === 'تم التسليم'
        ? found.statusHistory
        : [
            ...found.statusHistory,
            {
              status: 'تم التسليم' as ParcelStatus,
              timestamp: nowIso,
              branchName: brName,
              note: `تحصيل المبلغ المتبقي عند الاستلام (${dueReceive} ${found.currency}) وإصدار سند قبض ${voucherNumber} بواسطة ${currentUser.fullName}`,
            },
          ];

    const patched: Parcel = {
      ...found,
      status: 'تم التسليم',
      statusHistory: nextHistory,
      deliveryReceiptVoucherNumber: voucherNumber,
      deliveryReceiptAccountingEntryId: entryId,
      remainingCollectedAt: nowIso,
      updatedAt: nowIso,
    };
    setParcels((prev) => prev.map((p) => (p.id === patched.id ? patched : p)));
    enqueueResult(await upsertRecordWithOutbox('parcels', patched));
    void recordUserActivity(
      'تحصيل متبقي طرد وسند قبض',
      'الطرود والشحن',
      found.id,
      `تحصيل المتبقي عند الاستلام (${dueReceive} ${found.currency}) وإصدار سند قبض ${voucherNumber} للطرد ${found.trackingNumber}`,
      undefined,
      branchId
    );
    notify(`تم تحصيل المبلغ المتبقي عند الاستلام (${dueReceive} ${found.currency}) وإصدار سند قبض ${voucherNumber}`);
    return entry;
  };

  const ensureParcelReceiptVoucher = async (
    parcelId: string,
    mode: 'auto' | 'send' | 'delivery' = 'auto'
  ): Promise<AccountingEntry | null> => {
    const found = parcels.find((p) => p.id === parcelId);
    if (!found) return null;

    const paidAtSend =
      typeof found.paidAtSendAmount === 'number'
        ? found.paidAtSendAmount
        : found.paymentType === 'مدفوع مسبقاً' && found.paymentMethod !== 'آجل'
        ? found.shippingFee
        : 0;
    const dueReceive =
      typeof found.dueAtReceiveAmount === 'number'
        ? found.dueAtReceiveAmount
        : found.paymentType === 'الدفع عند الاستلام'
        ? found.shippingFee + (found.codAmount || 0)
        : found.codAmount || 0;

    if (
      mode === 'delivery' ||
      (mode === 'auto' && dueReceive > 0 && (found.status === 'تم التسليم' || Boolean(found.deliveryReceiptAccountingEntryId) || Boolean(found.remainingCollectedAt) || paidAtSend <= 0))
    ) {
      return await collectParcelRemainingVoucher(parcelId);
    }

    const existingSend = accounting.find(
      (a) =>
        a.id !== found.deliveryReceiptAccountingEntryId &&
        a.voucherNumber !== found.deliveryReceiptVoucherNumber &&
        a.receiptStage !== 'delivery' &&
        ((found.receiptAccountingEntryId && a.id === found.receiptAccountingEntryId) ||
          (found.receiptVoucherNumber && a.voucherNumber === found.receiptVoucherNumber) ||
          (a.referenceModule === 'parcels' &&
            a.referenceId === found.id &&
            a.voucherType === 'سند قبض' &&
            !a.description.includes('تحصيل المتبقي عند التسليم') &&
            !a.description.includes('تحصيل المتبقي عند الاستلام')))
    );
    if (existingSend) {
      if (!found.receiptAccountingEntryId || !found.receiptVoucherNumber) {
        const patched: Parcel = {
          ...found,
          receiptAccountingEntryId: existingSend.id,
          receiptVoucherNumber: found.receiptVoucherNumber || existingSend.voucherNumber,
          updatedAt: new Date().toISOString(),
        };
        setParcels((prev) => prev.map((p) => (p.id === patched.id ? patched : p)));
        enqueueResult(await upsertRecordWithOutbox('parcels', patched));
      }
      return existingSend;
    }

    if (paidAtSend > 0 && found.paymentMethod !== 'آجل') {
      const res = await saveParcel(found, true, true);
      return res.receiptEntry || null;
    }

    if (mode === 'send') {
      notify('لم يُقبض أي مبلغ عند الإرسال لهذا الطرد — يمكنك تحصيل المتبقي عند الاستلام من زر التسليم', 'warning');
      return null;
    }

    if (dueReceive > 0) {
      return await collectParcelRemainingVoucher(parcelId);
    }

    notify('هذا الطرد محدد للدفع عند الاستلام أو آجل ولم يتم تحصيل مبلغه بعد', 'warning');
    return null;
  };

  const applyParcelDiscount = async (
    parcelId: string,
    discountAmount: number,
    reason: string
  ): Promise<{parcel: Parcel; discountEntry?: AccountingEntry} | null> => {
    const found = parcels.find((p) => p.id === parcelId);
    if (!found) return null;
    if (found.status === 'مرتجع/معلق') {
      notify('لا يمكن تطبيق خصم على طرد مرتجع أو معلق', 'warning');
      return null;
    }
    const cleanDiscount = Math.max(0, Number(discountAmount) || 0);
    const origShip = found.originalShippingFee ?? found.shippingFee;
    const prevDiscount = found.discountAmount || 0;
    const newTotalDiscount = prevDiscount + cleanDiscount;
    if (cleanDiscount <= 0) {
      notify('يرجى إدخال مبلغ خصم صحيح أكبر من الصفر', 'warning');
      return null;
    }
    if (newTotalDiscount > origShip) {
      notify(`مجموع الخصم (${newTotalDiscount}) لا يمكن أن يتجاوز أجرة الشحن الأصلية (${origShip})`, 'error');
      return null;
    }

    const nowIso = new Date().toISOString();
    const newNetShip = Math.max(0, origShip - newTotalDiscount);
    const cod = found.codAmount || 0;
    const prevPaidSend =
      typeof found.paidAtSendAmount === 'number'
        ? found.paidAtSendAmount
        : found.paymentType === 'مدفوع مسبقاً' && found.paymentMethod !== 'آجل'
        ? found.shippingFee
        : 0;
    const prevDueReceive =
      typeof found.dueAtReceiveAmount === 'number'
        ? found.dueAtReceiveAmount
        : found.paymentType === 'الدفع عند الاستلام'
        ? found.shippingFee + cod
        : cod;

    let nextPaidSend = prevPaidSend;
    let nextDueReceive = prevDueReceive;
    let sendCashRefund = 0;
    let deliveryCashRefund = 0;

    if (found.paymentMethod === 'آجل') {
      nextPaidSend = 0;
      nextDueReceive = found.paymentType === 'الدفع عند الاستلام' ? newNetShip + cod : cod;
    } else if (found.paymentType === 'الدفع عند الاستلام') {
      nextPaidSend = Math.min(prevPaidSend, newNetShip);
      sendCashRefund = Math.max(0, prevPaidSend - nextPaidSend);
      nextDueReceive = Math.max(0, newNetShip + cod - nextPaidSend);
      if (found.status === 'تم التسليم') {
        deliveryCashRefund = Math.max(0, prevDueReceive - nextDueReceive);
      }
    } else {
      nextPaidSend = Math.min(prevPaidSend, newNetShip);
      sendCashRefund = Math.max(0, prevPaidSend - nextPaidSend);
      nextDueReceive = cod;
    }

    // Reconcile receipt vouchers if collected amounts changed
    if (sendCashRefund > 0) {
      const sendReceipt = accounting.find(
        (a) =>
          (found.receiptAccountingEntryId && a.id === found.receiptAccountingEntryId) ||
          (found.receiptVoucherNumber && a.voucherNumber === found.receiptVoucherNumber)
      );
      if (sendReceipt && sendReceipt.debit !== nextPaidSend) {
        await saveAccountingEntry({
          ...sendReceipt,
          debit: nextPaidSend,
          description: `${sendReceipt.description.replace(/ \[تم تطبيق خصم .*?\]$/, '')} [تم تطبيق خصم إجمالي ${newTotalDiscount} ليصبح الصافي ${newNetShip}]`,
          updatedAt: nowIso,
        });
      }
    }
    if (deliveryCashRefund > 0) {
      const delReceipt = accounting.find(
        (a) =>
          (found.deliveryReceiptAccountingEntryId && a.id === found.deliveryReceiptAccountingEntryId) ||
          (found.deliveryReceiptVoucherNumber && a.voucherNumber === found.deliveryReceiptVoucherNumber)
      );
      if (delReceipt && delReceipt.debit !== nextDueReceive) {
        await saveAccountingEntry({
          ...delReceipt,
          debit: nextDueReceive,
          description: `${delReceipt.description.replace(/ \[تم تطبيق خصم .*?\]$/, '')} [تم تعديل التحصيل بعد خصم ${newTotalDiscount}]`,
          updatedAt: nowIso,
        });
      }
    }

    const totalRefunded = sendCashRefund + deliveryCashRefund;
    const brName = branches.find((b) => b.id === found.senderBranchId)?.name || 'فرع الإرسال';
    const discountVoucherNumber = found.discountVoucherNumber || `DS-${Date.now().toString().slice(-6)}`;
    const discountEntryId = found.discountAccountingEntryId || generateId('ACC');
    const cleanReason = reason.trim() || 'خصم إداري بعد إصدار البوليصة';
    const combinedReason =
      found.discountReason && prevDiscount > 0 ? `${found.discountReason} + ${cleanReason}` : cleanReason;

    const discountEntry: AccountingEntry = {
      id: discountEntryId,
      voucherNumber: discountVoucherNumber,
      date: todayISO(),
      branchId: found.senderBranchId,
      voucherType: 'قيد تسوية',
      accountPartyType: 'عميل/مرسل',
      partyId: `sender-${found.senderPhone || found.senderName}`,
      partyName: found.senderName,
      description: `خصم بعد قطع بوليصة الطرد ${found.trackingNumber} (أجرة أصلية ${origShip} — خصم ${newTotalDiscount} — صافي ${newNetShip}${
        totalRefunded > 0 ? ` — مسترد نقداً ${totalRefunded}` : ''
      }) — ${brName} — السبب: ${combinedReason}`,
      debit: 0,
      credit: 0,
      currency: found.currency,
      exchangeRateToYer: found.exchangeRateToYer || getRateForCurrency(found.currency),
      referenceModule: 'parcels',
      referenceId: found.id,
      excludeFromExpenseSummary: true,
      createdBy: currentUser.fullName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await saveAccountingEntry(discountEntry);

    const updated: Parcel = {
      ...found,
      originalShippingFee: origShip,
      shippingFee: newNetShip,
      discountAmount: newTotalDiscount,
      discountReason: combinedReason,
      discountAppliedBy: currentUser.fullName,
      discountAppliedAt: nowIso,
      discountVoucherNumber,
      discountAccountingEntryId: discountEntryId,
      paidAtSendAmount: nextPaidSend,
      dueAtReceiveAmount: nextDueReceive,
      statusHistory: [
        ...found.statusHistory,
        {
          status: found.status,
          timestamp: nowIso,
          branchName: brName,
          note: `اعتماد خصم بعد الإصدار بمبلغ ${cleanDiscount} (الإجمالي ${newTotalDiscount} — الصافي ${newNetShip}) بواسطة ${currentUser.fullName} — السبب: ${cleanReason}`,
        },
      ],
      updatedAt: nowIso,
    };
    setParcels((prev) => prev.map((p) => (p.id === parcelId ? updated : p)));
    enqueueResult(await upsertRecordWithOutbox('parcels', updated));
    void recordUserActivity(
      'اعتماد خصم على طرد',
      'الطرود والشحن',
      parcelId,
      `خصم ${cleanDiscount} ${found.currency} على الطرد ${found.trackingNumber} — السبب: ${cleanReason}`,
      undefined,
      found.senderBranchId
    );

    notify(
      `تم اعتماد خصم ${cleanDiscount} على بوليصة الطرد ${found.trackingNumber} (الصافي: ${newNetShip})${
        totalRefunded > 0 ? ` — مسترد نقداً: ${totalRefunded}` : ''
      }`
    );
    return {parcel: updated, discountEntry};
  };

  const confirmParcelBranchArrival = async (parcelId: string, confirmingBranchId?: string) => {
    const found = parcels.find((p) => p.id === parcelId);
    if (!found) return;
    const nowIso = new Date().toISOString();
    const targetBrId = confirmingBranchId || found.receiverBranchId;
    const brName =
      branches.find((b) => b.id === targetBrId)?.name ||
      'الفرع المستلم';
    const nextStatus: ParcelStatus =
      found.status === 'مستلم' || found.status === 'في الطريق' ? 'واصل للفرع' : found.status;

    const updated: Parcel = {
      ...found,
      status: nextStatus,
      branchArrivalConfirmed: true,
      branchArrivalConfirmedAt: nowIso,
      branchArrivalConfirmedBy: currentUser.fullName,
      statusHistory: [
        ...found.statusHistory,
        {
          status: nextStatus,
          timestamp: nowIso,
          branchName: brName,
          note: `تأكيد استلام الفرع عند وصول الحافلة بواسطة ${currentUser.fullName}`,
        },
      ],
      updatedAt: nowIso,
    };
    setParcels((prev) => prev.map((p) => (p.id === parcelId ? updated : p)));
    enqueueResult(await upsertRecordWithOutbox('parcels', updated));
    void recordUserActivity(
      'تأكيد وصول طرد للفرع',
      'الطرود والشحن',
      parcelId,
      `تأكيد استلام الطرد ${found.trackingNumber} في ${brName}`,
      undefined,
      targetBrId
    );
    notify(`تم تأكيد استلام الطرد ${found.trackingNumber} في ${brName}`);
  };

  const recordParcelTempDropoff = async (
    parcelId: string,
    dropoff: Omit<ParcelTemporaryDropoff, 'handedOverAt'>
  ) => {
    const found = parcels.find((p) => p.id === parcelId);
    if (!found) return;
    const nowIso = new Date().toISOString();
    const fullDropoff: ParcelTemporaryDropoff = {
      ...dropoff,
      handedOverAt: nowIso,
    };
    const updated: Parcel = {
      ...found,
      status: 'واصل لنقطة مؤقتة',
      temporaryDropoff: fullDropoff,
      statusHistory: [
        ...found.statusHistory,
        {
          status: 'واصل لنقطة مؤقتة',
          timestamp: nowIso,
          branchName: `${dropoff.pointName} (نقطة مؤقتة)`,
          note: `نقطة الاستلام مغلقة — سلّم السائق (${dropoff.handedOverByDriver}) الطرد لدى (${dropoff.pointName} — ${dropoff.contactName} / ${dropoff.contactPhone}) · السبب: ${dropoff.reason}`,
        },
      ],
      updatedAt: nowIso,
    };
    setParcels((prev) => prev.map((p) => (p.id === parcelId ? updated : p)));
    enqueueResult(await upsertRecordWithOutbox('parcels', updated));
    void recordUserActivity(
      'تسليم طرد لنقطة مؤقتة',
      'الطرود والشحن',
      parcelId,
      `تسليم الطرد ${found.trackingNumber} لنقطة مؤقتة (${dropoff.pointName}) — السبب: ${dropoff.reason}`,
      undefined,
      found.receiverBranchId
    );
    notify(`تم توثيق تسليم الطرد ${found.trackingNumber} للنقطة المؤقتة (${dropoff.pointName})`);
  };

  const updateParcelStatus = async (
    id: string,
    nextStatus: ParcelStatus,
    branchName: string,
    note?: string
  ): Promise<AccountingEntry | undefined> => {
    const found = parcels.find((p) => p.id === id);
    if (!found) return undefined;
    const nowIso = new Date().toISOString();
    let updated: Parcel = {
      ...found,
      status: nextStatus,
      statusHistory: [
        ...found.statusHistory,
        {status: nextStatus, timestamp: nowIso, branchName, note},
      ],
      updatedAt: nowIso,
    };

    let deliveryEntry: AccountingEntry | undefined;
    if (nextStatus === 'تم التسليم' && !found.deliveryReceiptAccountingEntryId) {
      const totalToCollect =
        typeof found.dueAtReceiveAmount === 'number'
          ? found.dueAtReceiveAmount
          : found.paymentType === 'الدفع عند الاستلام'
          ? found.shippingFee + found.codAmount
          : found.codAmount;
      if (totalToCollect > 0 && found.paymentMethod !== 'آجل') {
        const voucherNumber = found.deliveryReceiptVoucherNumber || `DRV-${Date.now().toString().slice(-6)}`;
        const entryId = generateId('ACC');
        deliveryEntry = {
          id: entryId,
          voucherNumber,
          date: todayISO(),
          branchId: found.receiverBranchId,
          voucherType: 'سند قبض',
          accountPartyType: 'عميل/مرسل',
          partyId: `receiver-${found.receiverPhone}`,
          partyName: found.receiverName,
          description: `تحصيل المتبقي عند التسليم — بوليصة طرد ${found.trackingNumber} — المبلغ المقبوض عند الاستلام فقط: ${totalToCollect} ${found.currency}`,
          debit: totalToCollect,
          credit: 0,
          currency: found.currency,
          exchangeRateToYer: found.exchangeRateToYer || getRateForCurrency(found.currency),
          referenceModule: 'parcels',
          referenceId: found.id,
          receiptStage: 'delivery',
          createdBy: currentUser.fullName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await saveAccountingEntry(deliveryEntry);
        updated = {
          ...updated,
          deliveryReceiptVoucherNumber: voucherNumber,
          deliveryReceiptAccountingEntryId: entryId,
          remainingCollectedAt: nowIso,
        };
      }
    }

    setParcels((prev) => prev.map((p) => (p.id === id ? updated : p)));
    enqueueResult(await upsertRecordWithOutbox('parcels', updated));
    void recordUserActivity(
      'تحديث حالة طرد',
      'الطرود والشحن',
      id,
      `تحديث حالة الطرد ${found.trackingNumber} إلى (${nextStatus})${
        deliveryEntry ? ` مع سند قبض متبقي ${deliveryEntry.voucherNumber} (${deliveryEntry.debit})` : ''
      }`
    );

    notify(
      `تم تحديث حالة الطرد ${found.trackingNumber} إلى: ${nextStatus}${
        deliveryEntry ? ` وترحيل سند قبض ${deliveryEntry.voucherNumber}` : ''
      }`
    );
    return deliveryEntry;
  };

  const deleteParcel = async (id: string) => {
    const found = parcels.find((p) => p.id === id);
    setParcels((prev) => prev.filter((p) => p.id !== id));
    enqueueResult(await deleteRecordWithOutbox('parcels', id));
    void recordUserActivity('حذف طرد', 'الطرود والشحن', id, `حذف الطرد ${found?.trackingNumber || id}`);
    notify('تم حذف بوليصة الطرد');
  };

  const saveCustody = async (
    custody: DriverCustody,
    createAdvanceVoucher = true,
    silent = false
  ): Promise<{custody: DriverCustody; disbursementEntry?: AccountingEntry}> => {
    const summary = computeCustodySummary(custody);
    const nowIso = new Date().toISOString();
    let record: DriverCustody = {
      ...custody,
      ...summary,
      updatedAt: nowIso,
    };
    let disbursementEntry: AccountingEntry | undefined;

    if (createAdvanceVoucher && record.openingAdvance > 0) {
      const existingAcc = accounting.find(
        (a) =>
          (record.disbursementAccountingEntryId && a.id === record.disbursementAccountingEntryId) ||
          (record.disbursementVoucherNumber && a.voucherNumber === record.disbursementVoucherNumber) ||
          (a.referenceModule === 'custody' && a.referenceId === record.id && a.voucherType === 'قيد عهدة')
      );
      const entryId = existingAcc?.id || record.disbursementAccountingEntryId || generateId('ACC');
      const voucherNumber =
        record.disbursementVoucherNumber ||
        existingAcc?.voucherNumber ||
        `CV-${Date.now().toString().slice(-6)}`;

      disbursementEntry = {
        id: entryId,
        voucherNumber,
        date: existingAcc?.date || record.openedAt.slice(0, 10) || todayISO(),
        branchId: record.branchId,
        voucherType: 'قيد عهدة',
        expenseCategory: 'عهد سائقين وتشغيل',
        accountPartyType: 'سائق',
        partyId: record.driverId,
        partyName: record.driverName,
        description: `سند صرف عهدة مالية رقم ${record.custodyNumber} للسائق${
          record.notes ? ` — ${record.notes}` : ''
        }`,
        debit: 0,
        credit: record.openingAdvance,
        currency: record.currency,
        exchangeRateToYer: record.exchangeRateToYer || getRateForCurrency(record.currency),
        referenceModule: 'custody',
        referenceId: record.id,
        createdBy: existingAcc?.createdBy || settings.operatorName,
        createdAt: existingAcc?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await saveAccountingEntry(disbursementEntry);
      record = {
        ...record,
        disbursementVoucherNumber: voucherNumber,
        disbursementAccountingEntryId: entryId,
      };
    }

    const isEdit = custodies.some((c) => c.id === record.id);
    setCustodies((prev) => {
      const exists = prev.some((c) => c.id === record.id);
      return exists ? prev.map((c) => (c.id === record.id ? record : c)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('custodies', record));

    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تعديل عهدة سائق' : 'فتح عهدة سائق',
        'عهد السائقين',
        record.id,
        `عهدة ${record.custodyNumber} للسائق ${record.driverName} (${record.openingAdvance} ${record.currency})`,
        undefined,
        record.branchId
      );
      notify(
        `تم حفظ عهدة السائق ${record.custodyNumber}${
          disbursementEntry ? ` وترحيل سند صرف عهدة ${disbursementEntry.voucherNumber}` : ''
        }`
      );
    }
    return {custody: record, disbursementEntry};
  };

  const ensureCustodyDisbursementVoucher = async (custodyId: string): Promise<AccountingEntry | null> => {
    const found = custodies.find((c) => c.id === custodyId);
    if (!found) return null;
    const existing = accounting.find(
      (a) =>
        (found.disbursementAccountingEntryId && a.id === found.disbursementAccountingEntryId) ||
        (found.disbursementVoucherNumber && a.voucherNumber === found.disbursementVoucherNumber) ||
        (a.referenceModule === 'custody' && a.referenceId === found.id && a.voucherType === 'قيد عهدة')
    );
    if (existing) {
      if (!found.disbursementAccountingEntryId || !found.disbursementVoucherNumber) {
        const patched: DriverCustody = {
          ...found,
          disbursementAccountingEntryId: existing.id,
          disbursementVoucherNumber: existing.voucherNumber,
          updatedAt: new Date().toISOString(),
        };
        setCustodies((prev) => prev.map((c) => (c.id === patched.id ? patched : c)));
        enqueueResult(await upsertRecordWithOutbox('custodies', patched));
      }
      return existing;
    }
    if (found.openingAdvance <= 0) {
      notify('قيمة العهدة المسلمة صفر — لا يوجد مبلغ لصرف سند عهدة', 'warning');
      return null;
    }
    const res = await saveCustody(found, true, true);
    return res.disbursementEntry || null;
  };

  const closeAndPostCustody = async (id: string) => {
    const found = custodies.find((c) => c.id === id);
    if (!found) return;
    const summary = computeCustodySummary(found);
    const nowIso = new Date().toISOString();
    const updated: DriverCustody = {
      ...found,
      ...summary,
      status: 'مغلقة ومرحلة',
      closedAt: nowIso,
      settledPostedToLedger: true,
      updatedAt: nowIso,
    };
    setCustodies((prev) => prev.map((c) => (c.id === id ? updated : c)));
    enqueueResult(await upsertRecordWithOutbox('custodies', updated));

    const absNet = Math.abs(updated.netBalance);
    if (absNet > 0) {
      await saveAccountingEntry({
        id: `CUST-CLOSE-${updated.id}`,
        voucherNumber: `JV-${Date.now().toString().slice(-6)}`,
        date: todayISO(),
        branchId: updated.branchId,
        voucherType: 'قيد تسوية',
        expenseCategory: updated.netBalance < 0 ? 'عهد سائقين وتشغيل' : undefined,
        accountPartyType: 'سائق',
        partyId: updated.driverId,
        partyName: updated.driverName,
        description:
          updated.netBalance >= 0
            ? `إغلاق عهدة ${updated.custodyNumber} — متبقي بذمة السائق يورد للصندوق`
            : `إغلاق عهدة ${updated.custodyNumber} — مستحق للسائق عن مصروفات زائدة`,
        debit: updated.netBalance >= 0 ? absNet : 0,
        credit: updated.netBalance < 0 ? absNet : 0,
        currency: updated.currency,
        exchangeRateToYer: updated.exchangeRateToYer || getRateForCurrency(updated.currency),
        referenceModule: 'custody',
        referenceId: updated.id,
        createdBy: settings.operatorName,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    void recordUserActivity(
      'إغلاق وترحيل عهدة سائق',
      'عهد السائقين',
      id,
      `إغلاق عهدة ${updated.custodyNumber} للسائق ${updated.driverName} (صافي: ${updated.netBalance} ${updated.currency})`,
      undefined,
      updated.branchId
    );
    notify(`تم إغلاق العهدة ${updated.custodyNumber} وترحيل الفروقات لكشف حساب السائق`);
  };

  const deleteCustody = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف العهد', 'error');
      return;
    }
    const found = custodies.find((c) => c.id === id);
    setCustodies((prev) => prev.filter((c) => c.id !== id));
    enqueueResult(await deleteRecordWithOutbox('custodies', id));
    void recordUserActivity(
      'حذف عهدة سائق',
      'عهد السائقين',
      id,
      `حذف العهدة ${found?.custodyNumber || id}`,
      undefined,
      found?.branchId
    );
    notify('تم حذف سجل العهدة');
  };

  const saveSettlement = async (settlement: DailySettlement, silent = false) => {
    const isEdit = settlements.some((s) => s.id === settlement.id);
    const record = {...settlement, updatedAt: new Date().toISOString()};
    setSettlements((prev) => {
      const exists = prev.some((s) => s.id === record.id);
      return exists ? prev.map((s) => (s.id === record.id ? record : s)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('settlements', record));
    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تعديل محضر تسوية' : 'إنشاء محضر تسوية يومية',
        'التسوية اليومية',
        record.id,
        `محضر تسوية ${record.settlementNumber} لتاريخ ${record.date}`,
        undefined,
        record.branchId
      );
      notify(`تم حفظ محضر التسوية اليومية ${record.settlementNumber}`);
    }
  };

  const reviewSettlement = async (id: string, status: SettlementReviewStatus, note: string) => {
    if (status === 'معتمد ومطابق' && !hasPermission('approve_settlements')) {
      notify('الاعتماد المالي النهائي مخصص لصلاحية الإدارة التنفيذية والمدير العام فقط', 'error');
      return;
    }
    const found = settlements.find((s) => s.id === id);
    if (!found) return;
    const nowIso = new Date().toISOString();
    let settlementAccountingEntryId = found.settlementAccountingEntryId;

    if (status === 'معتمد ومطابق') {
      const brName = branches.find((b) => b.id === found.branchId)?.name || found.branchId;
      for (const ct of found.currencyTotals) {
        if ((Number(ct.remittedAmount) || 0) > 0) {
          const detId = `SET-ACC-${found.id}-${ct.currency}`;
          if (!settlementAccountingEntryId) settlementAccountingEntryId = detId;
          await saveAccountingEntry({
            id: detId,
            voucherNumber: `JV-${found.settlementNumber.replace(/[^0-9A-Z]/gi, '').slice(-5)}-${ct.currency}`,
            date: found.date || todayISO(),
            branchId: found.branchId,
            voucherType: 'قيد تسوية',
            accountPartyType: 'صندوق فرع',
            partyId: found.branchId,
            partyName: brName,
            description: `قيد اعتماد تسوية فرع (${brName}) محضر ${found.settlementNumber} — توريد ${ct.currency} (مرجع: ${found.remittanceReference || 'نقدي'})`,
            debit: ct.remittedAmount,
            credit: 0,
            currency: ct.currency,
            exchangeRateToYer: getRateForCurrency(ct.currency),
            referenceModule: 'settlement',
            referenceId: found.id,
            createdBy: currentUser.fullName,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }
    }

    const updated: DailySettlement = {
      ...found,
      reviewStatus: status,
      maribReviewerName: currentUser.fullName,
      maribReviewNote: note,
      reviewedAt: nowIso,
      settlementAccountingEntryId,
      updatedAt: nowIso,
    };
    setSettlements((prev) => prev.map((s) => (s.id === id ? updated : s)));
    enqueueResult(await upsertRecordWithOutbox('settlements', updated));
    void recordUserActivity(
      'مراجعة واعتماد تسوية يومية',
      'التسوية اليومية',
      id,
      `مراجعة المحضر ${found.settlementNumber} بحالة (${status})${note ? ` — ${note}` : ''}`,
      undefined,
      found.branchId
    );
    notify(
      status === 'معتمد ومطابق' && settlementAccountingEntryId
        ? `تم اعتماد التسوية ${found.settlementNumber} وترحيل قيود التوريد محاسبياً`
        : `تم تحديث مطابقة الإدارة العامة والمركز الرئيسي: ${status}`
    );
  };

  const deleteSettlement = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف التسويات', 'error');
      return;
    }
    const found = settlements.find((s) => s.id === id);
    setSettlements((prev) => prev.filter((s) => s.id !== id));
    enqueueResult(await deleteRecordWithOutbox('settlements', id));
    void recordUserActivity(
      'حذف محضر تسوية',
      'التسوية اليومية',
      id,
      `حذف التسوية ${found?.settlementNumber || id}`,
      undefined,
      found?.branchId
    );
    notify('تم حذف سجل التسوية');
  };

  const saveStaff = async (member: StaffMember, silent = false) => {
    const isEdit = staff.some((s) => s.id === member.id);
    const nowIso = new Date().toISOString();
    const cleanPhone = normalizeDigits(member.phone || '').trim();
    const record: StaffMember = {...member, phone: cleanPhone, updatedAt: nowIso};
    setStaff((prev) => {
      const exists = prev.some((s) => s.id === record.id);
      return exists ? prev.map((s) => (s.id === record.id ? record : s)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('staff', record));

    if (record.linkedUserId && cleanPhone) {
      const linkedUser = users.find((u) => u.id === record.linkedUserId);
      const phoneNorm = normalizePhoneForLogin(cleanPhone);
      const takenByOther =
        phoneNorm.length >= 6 &&
        users.some((u) => u.id !== record.linkedUserId && normalizePhoneForLogin(u.phone) === phoneNorm);
      if (linkedUser && !takenByOther && linkedUser.phone !== cleanPhone) {
        const updatedUser: UserAccount = {...linkedUser, phone: cleanPhone, updatedAt: nowIso};
        setUsers((prev) => prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)));
        enqueueResult(await upsertRecordWithOutbox('users', updatedUser));
      }
    }

    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تعديل بيانات موظف/سائق' : 'إضافة موظف/سائق',
        'الموظفون والعقود',
        record.id,
        `${isEdit ? 'تعديل' : 'تسجيل'} ${record.category}: ${record.fullName} (${record.employeeCode})`,
        undefined,
        record.branchId
      );
      notify(`تم حفظ بيانات ${record.category === 'سائق' ? 'السائق' : 'الموظف'}: ${record.fullName}`);
    }
  };

  const deleteStaff = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف ملفات الموظفين', 'error');
      return;
    }
    const found = staff.find((s) => s.id === id);
    setStaff((prev) => prev.filter((s) => s.id !== id));
    enqueueResult(await deleteRecordWithOutbox('staff', id));
    void recordUserActivity(
      'حذف سجل موظف/سائق',
      'الموظفون والعقود',
      id,
      `حذف ملف ${found?.fullName || id}`,
      undefined,
      found?.branchId
    );
    notify('تم حذف سجل الموظف/السائق');
  };

  const saveContract = async (contract: EmploymentContract, silent = false) => {
    const isEdit = contracts.some((c) => c.id === contract.id);
    const record = {...contract, updatedAt: new Date().toISOString()};
    setContracts((prev) => {
      const exists = prev.some((c) => c.id === record.id);
      return exists ? prev.map((c) => (c.id === record.id ? record : c)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('contracts', record));
    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تعديل عقد عمل' : 'إنشاء عقد عمل',
        'الموظفون والعقود',
        record.id,
        `عقد ${record.contractNumber} — ${record.staffName} (${record.agreedSalary} ${record.currency})`,
        undefined,
        record.branchId
      );
      notify(`تم حفظ العقد رقم ${record.contractNumber}`);
    }
  };

  const renewContract = async (contractId: string) => {
    const found = contracts.find((c) => c.id === contractId);
    if (!found) return;
    const baseEnd = found.endDate || todayISO();
    const nextEnd = addYearsToDateISO(baseEnd, 1);
    const updated: EmploymentContract = {
      ...found,
      startDate: baseEnd,
      endDate: nextEnd,
      durationMonths: 12,
      renewalCount: (found.renewalCount || 0) + 1,
      status: 'مجدد',
      updatedAt: new Date().toISOString(),
    };
    setContracts((prev) => prev.map((c) => (c.id === contractId ? updated : c)));
    enqueueResult(await upsertRecordWithOutbox('contracts', updated));
    void recordUserActivity(
      'تجديد عقد عمل',
      'الموظفون والعقود',
      contractId,
      `تجديد العقد ${found.contractNumber} للموظف ${found.staffName} حتى ${nextEnd}`,
      undefined,
      found.branchId
    );
    notify(`تم تجديد العقد ${found.contractNumber} لمدة سنة إضافية حتى ${nextEnd}`);
  };

  const deleteContract = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف العقود', 'error');
      return;
    }
    const found = contracts.find((c) => c.id === id);
    setContracts((prev) => prev.filter((c) => c.id !== id));
    enqueueResult(await deleteRecordWithOutbox('contracts', id));
    void recordUserActivity(
      'حذف عقد عمل',
      'الموظفون والعقود',
      id,
      `حذف العقد ${found?.contractNumber || id}`,
      undefined,
      found?.branchId
    );
    notify('تم حذف العقد');
  };

  const saveViolation = async (violation: ViolationRecord, postAccountingPenalty = false, silent = false) => {
    const isEdit = violations.some((v) => v.id === violation.id);
    const nowIso = new Date().toISOString();
    let entryId = violation.accountingEntryId;

    if (
      postAccountingPenalty &&
      violation.status === 'معتمدة ومخصومة' &&
      violation.penaltyAmount > 0 &&
      !entryId
    ) {
      entryId = generateId('ACC');
      await saveAccountingEntry({
        id: entryId,
        voucherNumber: `JV-${Date.now().toString().slice(-6)}`,
        date: violation.date || todayISO(),
        branchId: violation.branchId,
        voucherType: 'قيد تسوية',
        accountPartyType: violation.staffCategory === 'سائق' ? 'سائق' : 'موظف',
        partyId: violation.staffId,
        partyName: violation.staffName,
        description: `خصم مخالفة رقم ${violation.violationNumber}: ${violation.title}${
          violation.referenceLabel ? ` (${violation.referenceLabel})` : ''
        }`,
        debit: violation.penaltyAmount,
        credit: 0,
        currency: violation.currency,
        exchangeRateToYer: violation.exchangeRateToYer || getRateForCurrency(violation.currency),
        referenceModule: 'violations',
        referenceId: violation.id,
        createdBy: currentUser.fullName,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    const record: ViolationRecord = {
      ...violation,
      accountingEntryId: entryId,
      updatedAt: nowIso,
    };

    setViolations((prev) => {
      const exists = prev.some((v) => v.id === record.id);
      return exists ? prev.map((v) => (v.id === record.id ? record : v)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('violations', record));
    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تحديث مخالفة' : 'رصد مخالفة',
        'المخالفات والجزاءات',
        record.id,
        `مخالفة ${record.violationNumber} ضد ${record.staffName} (${record.status})`,
        undefined,
        record.branchId
      );
      notify(
        entryId && postAccountingPenalty
          ? `تم تسجيل المخالفة ${record.violationNumber} وترحيل قيد الخصم المالي محاسبياً`
          : `تم حفظ محضر المخالفة ${record.violationNumber}`
      );
    }
  };

  const resolveViolationStatus = async (
    id: string,
    status: ViolationStatus,
    note: string,
    postAccountingPenalty = false
  ) => {
    const found = violations.find((v) => v.id === id);
    if (!found) return;
    const nowIso = new Date().toISOString();
    const updated: ViolationRecord = {
      ...found,
      status,
      resolutionNote: note.trim() || found.resolutionNote,
      reviewedBy: currentUser.fullName,
      reviewedAt: nowIso,
      updatedAt: nowIso,
    };
    await saveViolation(updated, postAccountingPenalty);
  };

  const deleteViolation = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف المخالفات', 'error');
      return;
    }
    const found = violations.find((v) => v.id === id);
    setViolations((prev) => prev.filter((v) => v.id !== id));
    enqueueResult(await deleteRecordWithOutbox('violations', id));
    void recordUserActivity(
      'حذف مخالفة',
      'المخالفات والجزاءات',
      id,
      `حذف المخالفة ${found?.violationNumber || id}`,
      undefined,
      found?.branchId
    );
    notify('تم حذف سجل المخالفة');
  };

  // --- Bonuses CRUD + Approval/Disbursement ---
  const saveBonus = async (bonus: BonusRecord, silent = false) => {
    const isEdit = bonuses.some((b) => b.id === bonus.id);
    const nowIso = new Date().toISOString();
    const record: BonusRecord = {...bonus, updatedAt: nowIso};
    setBonuses((prev) => {
      const exists = prev.some((b) => b.id === record.id);
      return exists ? prev.map((b) => (b.id === record.id ? record : b)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('bonuses', record));
    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تعديل مكافأة' : 'تسجيل مكافأة',
        'الموظفون والعقود',
        record.id,
        `مكافأة ${record.bonusNumber} للموظف ${record.staffName} (${record.amount} ${record.currency})`,
        undefined,
        record.branchId
      );
      notify(`تم حفظ المكافأة رقم ${record.bonusNumber} للموظف ${record.staffName}`);
    }
  };

  const approveAndDisburseBonus = async (
    bonusId: string,
    mode?: 'approve_only' | 'disburse_now'
  ): Promise<AccountingEntry | null> => {
    const found = bonuses.find((b) => b.id === bonusId);
    if (!found) return null;
    if (found.status === 'ملغاة') {
      notify('لا يمكن اعتماد مكافأة ملغاة', 'warning');
      return null;
    }
    const nowIso = new Date().toISOString();
    const shouldDisburse =
      mode === 'disburse_now' || (mode !== 'approve_only' && found.disbursementMode === 'صرف فوري بسند');

    let entry: AccountingEntry | null = null;
    let voucherNumber = found.voucherNumber;
    let accountingEntryId = found.accountingEntryId;

    if (shouldDisburse && found.amount > 0) {
      const existingAcc = accounting.find(
        (a) =>
          (found.accountingEntryId && a.id === found.accountingEntryId) ||
          (found.voucherNumber && a.voucherNumber === found.voucherNumber)
      );
      accountingEntryId = existingAcc?.id || found.accountingEntryId || generateId('ACC');
      voucherNumber = existingAcc?.voucherNumber || found.voucherNumber || `PV-BN-${Date.now().toString().slice(-5)}`;
      entry = {
        id: accountingEntryId,
        voucherNumber,
        date: found.date || todayISO(),
        branchId: found.branchId,
        voucherType: 'سند صرف',
        expenseCategory: 'رواتب وأجور وحوافز',
        accountPartyType: found.staffCategory === 'سائق' ? 'سائق' : 'موظف',
        partyId: found.staffId,
        partyName: found.staffName,
        description: `سند صرف ${found.bonusType} رقم ${found.bonusNumber} — ${found.reason}`,
        debit: 0,
        credit: found.amount,
        currency: found.currency,
        exchangeRateToYer: found.exchangeRateToYer || getRateForCurrency(found.currency),
        referenceModule: 'bonuses',
        referenceId: found.id,
        createdBy: existingAcc?.createdBy || currentUser.fullName,
        createdAt: existingAcc?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await saveAccountingEntry(entry);
    }

    const updated: BonusRecord = {
      ...found,
      status: shouldDisburse ? 'مصروفة ومرحلة' : 'معتمدة',
      disbursementMode: shouldDisburse ? 'صرف فوري بسند' : found.disbursementMode,
      voucherNumber,
      accountingEntryId,
      approvedBy: currentUser.fullName,
      approvedAt: nowIso,
      updatedAt: nowIso,
    };
    setBonuses((prev) => prev.map((b) => (b.id === bonusId ? updated : b)));
    enqueueResult(await upsertRecordWithOutbox('bonuses', updated));
    void recordUserActivity(
      shouldDisburse ? 'اعتماد وصرف مكافأة' : 'اعتماد مكافأة',
      'الموظفون والعقود',
      bonusId,
      `مكافأة ${found.bonusNumber} للموظف ${found.staffName} (${found.amount} ${found.currency})`,
      undefined,
      found.branchId
    );
    notify(
      shouldDisburse && entry
        ? `تم اعتماد وصرف المكافأة ${found.bonusNumber} بسند صرف ${entry.voucherNumber}`
        : `تم اعتماد المكافأة ${found.bonusNumber} للترحيل إلى كشف الراتب`
    );
    return entry;
  };

  const deleteBonus = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف المكافآت', 'error');
      return;
    }
    const found = bonuses.find((b) => b.id === id);
    setBonuses((prev) => prev.filter((b) => b.id !== id));
    enqueueResult(await deleteRecordWithOutbox('bonuses', id));
    void recordUserActivity(
      'حذف مكافأة',
      'الموظفون والعقود',
      id,
      `حذف المكافأة ${found?.bonusNumber || id}`,
      undefined,
      found?.branchId
    );
    notify('تم حذف سجل المكافأة');
  };

  // --- Payroll Sheets CRUD + Approval/Disbursement ---
  const savePayroll = async (payroll: PayrollSheet, silent = false) => {
    const isEdit = payrolls.some((p) => p.id === payroll.id);
    const nowIso = new Date().toISOString();
    const record: PayrollSheet = {...payroll, updatedAt: nowIso};
    setPayrolls((prev) => {
      const exists = prev.some((p) => p.id === record.id);
      return exists ? prev.map((p) => (p.id === record.id ? record : p)) : [record, ...prev];
    });
    enqueueResult(await upsertRecordWithOutbox('payrolls', record));
    if (!silent) {
      void recordUserActivity(
        isEdit ? 'تعديل كشف مرتبات' : 'إنشاء كشف مرتبات',
        'الموظفون والعقود',
        record.id,
        `كشف مرتبات ${record.payrollNumber} لشهر ${record.month} (${record.lines.length} مستفيد)`,
        undefined,
        record.branchScopeId !== 'ALL' ? record.branchScopeId : undefined
      );
      notify(`تم حفظ كشف المرتبات ${record.payrollNumber}`);
    }
  };

  const approveAndDisbursePayroll = async (payrollId: string, action: 'approve' | 'disburse') => {
    const found = payrolls.find((p) => p.id === payrollId);
    if (!found) return;
    if (action === 'disburse' && !hasPermission('approve_settlements') && !hasPermission('manage_accounting') && !hasPermission('manage_hr_contracts')) {
      notify('صرف وترحيل كشف المرتبات يتطلب صلاحية الإدارة أو المحاسبة', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const accountingEntryIds: string[] = [...(found.accountingEntryIds || [])];
    const voucherNumbers: string[] = [...(found.voucherNumbers || [])];

    if (action === 'disburse') {
      const totalsByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
      for (const line of found.lines) {
        if ((line.netSalary || 0) > 0) {
          totalsByCur[line.currency] += line.netSalary;
        }
      }

      const mainBranchId =
        found.branchScopeId !== 'ALL'
          ? found.branchScopeId
          : found.lines[0]?.branchId || branches[0]?.id || 'br-mrb-hq';
      const brName =
        found.branchScopeId === 'ALL'
          ? 'المركز الرئيسي وكافة الفروع'
          : branches.find((b) => b.id === mainBranchId)?.name || 'الفرع';

      for (const cur of ['YER_NEW', 'YER', 'SAR', 'USD'] as CurrencyCode[]) {
        const amt = totalsByCur[cur];
        if (amt <= 0) continue;
        const detId = `PAY-ACC-${found.id}-${cur}`;
        const vNum = `PV-SAL-${found.month.replace('-', '')}-${cur}`;
        await saveAccountingEntry({
          id: detId,
          voucherNumber: vNum,
          date: found.date || todayISO(),
          branchId: mainBranchId,
          voucherType: 'سند صرف',
          expenseCategory: 'رواتب وأجور وحوافز',
          accountPartyType: 'صندوق فرع',
          partyId: mainBranchId,
          partyName: brName,
          description: `صرف كشف مرتبات شهر ${found.month} رقم ${found.payrollNumber} (${found.lines.filter((l) => l.currency === cur).length} مستفيد) — ${brName}`,
          debit: 0,
          credit: amt,
          currency: cur,
          exchangeRateToYer: getRateForCurrency(cur),
          referenceModule: 'payrolls',
          referenceId: found.id,
          createdBy: currentUser.fullName,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        if (!accountingEntryIds.includes(detId)) accountingEntryIds.push(detId);
        if (!voucherNumbers.includes(vNum)) voucherNumbers.push(vNum);
      }

      // Mark bonuses queued for payroll in that month & matching employees as مصروفة ومرحلة
      const staffIdsSet = new Set(found.lines.map((l) => l.staffId));
      const bonusesToClose = bonuses.filter(
        (b) =>
          b.status === 'معتمدة' &&
          b.disbursementMode === 'ترحيل لكشف الراتب' &&
          b.month === found.month &&
          staffIdsSet.has(b.staffId)
      );
      for (const b of bonusesToClose) {
        const closedBonus: BonusRecord = {
          ...b,
          status: 'مصروفة ومرحلة',
          voucherNumber: voucherNumbers[0] || found.payrollNumber,
          updatedAt: nowIso,
        };
        setBonuses((prev) => prev.map((x) => (x.id === b.id ? closedBonus : x)));
        enqueueResult(await upsertRecordWithOutbox('bonuses', closedBonus));
      }
    }

    const updated: PayrollSheet = {
      ...found,
      status: action === 'disburse' ? 'مصروف ومرحل' : 'معتمد',
      approvedBy: currentUser.fullName,
      approvedAt: nowIso,
      accountingEntryIds,
      voucherNumbers,
      updatedAt: nowIso,
    };
    setPayrolls((prev) => prev.map((p) => (p.id === payrollId ? updated : p)));
    enqueueResult(await upsertRecordWithOutbox('payrolls', updated));
    void recordUserActivity(
      action === 'disburse' ? 'اعتماد وصرف كشف مرتبات' : 'اعتماد كشف مرتبات',
      'الموظفون والعقود',
      payrollId,
      `كشف المرتبات ${found.payrollNumber} لشهر ${found.month}`,
      undefined,
      found.branchScopeId !== 'ALL' ? found.branchScopeId : undefined
    );
    notify(
      action === 'disburse'
        ? `تم اعتماد وصرف كشف المرتبات ${found.payrollNumber} وترحيل سندات الصرف محاسبياً`
        : `تم اعتماد كشف المرتبات ${found.payrollNumber} وجاهز للصرف والترحيل`
    );
  };

  const deletePayroll = async (id: string) => {
    if (!hasPermission('delete_records')) {
      notify('ليس لديك صلاحية حذف كشوفات المرتبات', 'error');
      return;
    }
    const found = payrolls.find((p) => p.id === id);
    setPayrolls((prev) => prev.filter((p) => p.id !== id));
    enqueueResult(await deleteRecordWithOutbox('payrolls', id));
    void recordUserActivity(
      'حذف كشف مرتبات',
      'الموظفون والعقود',
      id,
      `حذف كشف المرتبات ${found?.payrollNumber || id}`,
      undefined,
      found && found.branchScopeId !== 'ALL' ? found.branchScopeId : undefined
    );
    notify('تم حذف كشف المرتبات');
  };

  const importSnapshot = async (snapshot: Partial<FullAppSnapshot>) => {
    if (!hasPermission('manage_settings')) {
      notify('استعادة النسخ الاحتياطية مقتصرة على صلاحية إعدادات النظام', 'error');
      return;
    }
    const restored = await restoreFullSnapshot(snapshot);
    applySnapshot(restored);
    await pushFullSnapshotToServer(restored, restored.settings.customSyncUrl);
    if (cloudFirebaseUser && cloudWorkspace) {
      await pushSnapshotToFirestore(
        cloudWorkspace.workspaceId,
        cloudFirebaseUser.uid,
        restored,
        knownCloudKeysRef.current,
        {overwriteRemovedWithTombstones: true}
      );
    }
    notify('تمت استعادة النسخة الاحتياطية ومزامنتها مع الخادم والسحابة لجميع الأجهزة بنجاح');
  };

  const zeroSystemData = async (options?: {resetCurrenciesToYerOnly?: boolean}) => {
    if (!hasPermission('manage_settings')) {
      notify('تصفير النظام مقتصر على صلاحية إعدادات النظام', 'error');
      return;
    }
    const zeroed = await zeroOperationalStores(options);
    applySnapshot(zeroed);
    await pushFullSnapshotToServer(zeroed, zeroed.settings.customSyncUrl);
    if (cloudFirebaseUser && cloudWorkspace) {
      await pushSnapshotToFirestore(
        cloudWorkspace.workspaceId,
        cloudFirebaseUser.uid,
        zeroed,
        knownCloudKeysRef.current,
        {overwriteRemovedWithTombstones: true}
      );
    }
    notify('تم تصفير النظام وحذف كافة السجلات التشغيلية بنجاح — النظام جاهز للتشغيل الفعلي النظيف');
  };

  const rebuildOrgDirectory = async () => {
    if (!hasPermission('manage_users') && !hasPermission('manage_settings')) {
      notify('تحديث الهيكل الإداري يتطلب صلاحية الإدارة العليا', 'error');
      return;
    }
    const rebuilt = await rebuildOrgDirectoryDB();
    applySnapshot(rebuilt);
    await pushFullSnapshotToServer(rebuilt, rebuilt.settings.customSyncUrl);
    if (cloudFirebaseUser && cloudWorkspace) {
      await pushSnapshotToFirestore(
        cloudWorkspace.workspaceId,
        cloudFirebaseUser.uid,
        rebuilt,
        knownCloudKeysRef.current
      );
    }
    notify('تمت مزامنة الهيكل الإداري المحدث (17 موظفاً وإدارياً و5 فروع) مع الحفاظ على البيانات والملاحظات القائمة');
  };

  const resetDemoData = async () => {
    if (!hasPermission('manage_settings')) {
      notify('تحميل البيانات التجريبية مقتصر على صلاحية إعدادات النظام', 'error');
      return;
    }
    const restored = await resetToSeedData();
    applySnapshot(restored);
    await pushFullSnapshotToServer(restored, restored.settings.customSyncUrl);
    if (cloudFirebaseUser && cloudWorkspace) {
      await pushSnapshotToFirestore(
        cloudWorkspace.workspaceId,
        cloudFirebaseUser.uid,
        restored,
        knownCloudKeysRef.current,
        {overwriteRemovedWithTombstones: true}
      );
    }
    notify('تم تحميل البيانات التجريبية الشاملة ومزامنتها للفحص');
  };

  return (
    <ErpContext.Provider
      value={{
        loading,
        isOnline,
        isSyncing,
        activeTab,
        setActiveTab,
        branches,
        trips,
        bookings,
        parcels,
        custodies,
        settlements,
        accounting,
        staff,
        contracts,
        violations,
        bonuses,
        payrolls,
        users,
        activityLogs,
        currentUser,
        hasPermission,
        exchangeRates,
        settings,
        enabledCurrencies,
        syncQueue,
        printRequest,
        setPrintRequest,
        violationDraft,
        openViolationModal,
        closeViolationModal,
        whatsappDraft,
        setWhatsappDraft,
        toast,
        notify,
        isAuthenticated,
        loginWithCredentials,
        loginWithBiometric,
        logoutUser,
        changeOwnPassword,
        resetUserPasswordToInitial,
        setActiveBranchId,
        switchUser,
        saveUser,
        deleteUser,
        rebuildOrgDirectory,
        updateSettings,
        updateExchangeRates,
        saveBranch,
        toggleBranchPointClosed,
        deleteBranch,
        saveTrip,
        transferTripEnRoute,
        deleteTrip,
        saveBooking,
        ensureBookingReceiptVoucher,
        collectBookingRemainingVoucher,
        assignGeneralBookingToTrip,
        confirmPassengerArrival,
        applyBookingDiscount,
        updateBookingStatus,
        deleteBooking,
        saveParcel,
        ensureParcelReceiptVoucher,
        collectParcelRemainingVoucher,
        applyParcelDiscount,
        confirmParcelBranchArrival,
        recordParcelTempDropoff,
        updateParcelStatus,
        deleteParcel,
        saveCustody,
        ensureCustodyDisbursementVoucher,
        closeAndPostCustody,
        deleteCustody,
        saveSettlement,
        reviewSettlement,
        deleteSettlement,
        saveAccountingEntry,
        deleteAccountingEntry,
        saveStaff,
        deleteStaff,
        saveContract,
        renewContract,
        deleteContract,
        saveViolation,
        resolveViolationStatus,
        deleteViolation,
        saveBonus,
        approveAndDisburseBonus,
        deleteBonus,
        savePayroll,
        approveAndDisbursePayroll,
        deletePayroll,
        syncNow,
        importSnapshot,
        zeroSystemData,
        resetDemoData,
        cloudAuthReady,
        cloudUser: cloudFirebaseUser
          ? {
              uid: cloudFirebaseUser.uid,
              email: cloudFirebaseUser.email || '',
              displayName: cloudFirebaseUser.displayName || cloudFirebaseUser.email || 'مستخدم Google',
              photoURL: cloudFirebaseUser.photoURL,
            }
          : null,
        cloudWorkspace,
        cloudMember,
        cloudMembers,
        cloudInvites,
        cloudInviteCodes,
        pendingInviteCode,
        cloudConnecting,
        cloudError,
        connectCloudGoogle,
        disconnectCloudGoogle,
        joinCloudWorkspaceById,
        joinCloudWithInviteCode,
        createCloudInviteCode,
        toggleCloudInviteCode,
        deleteCloudInviteCode,
        inviteCloudEmail,
        revokeCloudInvite,
        removeCloudMember,
        pushFullLocalToCloud,
        refreshCloudRoster,
      }}
    >
      {children}
    </ErpContext.Provider>
  );
};

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
