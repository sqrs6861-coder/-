import type {
  AccountingEntry,
  ActivityLogEntry,
  AppSettings,
  BonusRecord,
  Branch,
  CollectionName,
  DailySettlement,
  DriverCustody,
  EmploymentContract,
  ExchangeRates,
  Parcel,
  PayrollSheet,
  StaffMember,
  SyncQueueItem,
  TicketBooking,
  Trip,
  UserAccount,
  ViolationRecord,
} from '../types/erp';
import {
  OBSOLETE_SEED_STAFF_IDS,
  OBSOLETE_SEED_USER_IDS,
  SEED_ACCOUNTING,
  SEED_BOOKINGS,
  SEED_BRANCHES,
  SEED_CONTRACTS,
  SEED_CUSTODIES,
  SEED_DEMO_DRIVERS,
  SEED_EXCHANGE_RATES,
  SEED_PARCELS,
  SEED_SETTINGS,
  SEED_SETTLEMENTS,
  SEED_STAFF,
  SEED_TRIPS,
  SEED_USERS,
  SEED_VIOLATIONS,
} from './seedData';
import {normalizeExchangeRates} from '../utils/formatters';
import {
  getFirstNameCredential,
  hashUserPassword,
  INITIAL_ONBOARDING_PASSWORD,
} from '../utils/passwordUtils';

const DB_NAME = 'salim_transport_erp_v1';
const DB_VERSION = 14;

const STORES: Array<CollectionName | 'syncQueue'> = [
  'branches',
  'trips',
  'bookings',
  'parcels',
  'custodies',
  'settlements',
  'accounting',
  'staff',
  'contracts',
  'violations',
  'bonuses',
  'payrolls',
  'users',
  'activityLogs',
  'exchangeRates',
  'settings',
  'syncQueue',
];

export interface FullAppSnapshot {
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
  exchangeRates: ExchangeRates;
  settings: AppSettings;
  syncQueue: SyncQueueItem[];
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store)) {
          const keyPath = store === 'exchangeRates' ? 'key' : 'id';
          db.createObjectStore(store, {keyPath});
        }
      }
      // Clean system zeroing & YER-only default when upgrading from v1/v2 only
      if (event.oldVersion > 0 && event.oldVersion < 3 && req.transaction) {
        const opStores: Array<CollectionName | 'syncQueue'> = [
          'trips',
          'bookings',
          'parcels',
          'custodies',
          'settlements',
          'accounting',
          'syncQueue',
        ];
        for (const s of opStores) {
          if (db.objectStoreNames.contains(s)) {
            req.transaction.objectStore(s).clear();
          }
        }
        if (db.objectStoreNames.contains('settings')) {
          const settingsStore = req.transaction.objectStore('settings');
          const getReq = settingsStore.get('app_settings');
          getReq.onsuccess = () => {
            const cur = getReq.result as AppSettings | undefined;
            if (cur) {
              settingsStore.put({
                ...cur,
                defaultCurrency: 'YER',
                enabledCurrencies: ['YER'],
                approvedBanks: cur.approvedBanks || SEED_SETTINGS.approvedBanks,
                lastSyncedAt: undefined,
              });
            }
          };
        }
      }
      // Non-destructive org structure sync on upgrade to v9 (preserves existing user notes, photos, passwords, and custom records)
      if (event.oldVersion > 0 && event.oldVersion < 9 && req.transaction) {
        if (db.objectStoreNames.contains('branches')) {
          const brStore = req.transaction.objectStore('branches');
          const getBrReq = brStore.getAll();
          getBrReq.onsuccess = () => {
            const existing = (getBrReq.result as Branch[]) || [];
            const map = new Map(existing.map((b) => [b.id, b]));
            for (const seedBr of SEED_BRANCHES) {
              const prev = map.get(seedBr.id);
              brStore.put(
                prev
                  ? {
                      ...seedBr,
                      isPointClosed: prev.isPointClosed ?? seedBr.isPointClosed,
                      closedReason: prev.closedReason ?? seedBr.closedReason,
                    }
                  : seedBr
              );
            }
          };
        }
        if (db.objectStoreNames.contains('users')) {
          const usersStore = req.transaction.objectStore('users');
          const getUsersReq = usersStore.getAll();
          getUsersReq.onsuccess = () => {
            const existing = (getUsersReq.result as UserAccount[]) || [];
            const map = new Map(existing.map((u) => [u.id, u]));
            for (const obsoleteId of OBSOLETE_SEED_USER_IDS) {
              usersStore.delete(obsoleteId);
            }
            for (const seedUser of SEED_USERS) {
              const prev = map.get(seedUser.id);
              usersStore.put(
                prev
                  ? {
                      ...seedUser,
                      pinCode: '',
                      passwordHash: prev.passwordHash || seedUser.passwordHash,
                      mustChangePassword:
                        typeof prev.mustChangePassword === 'boolean'
                          ? prev.mustChangePassword
                          : seedUser.mustChangePassword,
                      isActive: typeof prev.isActive === 'boolean' ? prev.isActive : seedUser.isActive,
                      lastLoginAt: prev.lastLoginAt || seedUser.lastLoginAt,
                    }
                  : seedUser
              );
            }
          };
        }
        if (db.objectStoreNames.contains('staff')) {
          const staffStore = req.transaction.objectStore('staff');
          const getStaffReq = staffStore.getAll();
          getStaffReq.onsuccess = () => {
            const existing = (getStaffReq.result as StaffMember[]) || [];
            const map = new Map(existing.map((s) => [s.id, s]));
            for (const obsoleteId of OBSOLETE_SEED_STAFF_IDS) {
              staffStore.delete(obsoleteId);
            }
            for (const seedMember of SEED_STAFF) {
              const prev = map.get(seedMember.id);
              staffStore.put(
                prev
                  ? {
                      ...seedMember,
                      phone: prev.phone || seedMember.phone,
                      nationalIdNumber: prev.nationalIdNumber || seedMember.nationalIdNumber,
                      monthlySalary:
                        typeof prev.monthlySalary === 'number' && prev.monthlySalary !== 200000
                          ? prev.monthlySalary
                          : seedMember.monthlySalary,
                      photoDataUrl: prev.photoDataUrl || seedMember.photoDataUrl,
                      idCardPhotoDataUrl: prev.idCardPhotoDataUrl || seedMember.idCardPhotoDataUrl,
                      notes:
                        prev.notes && !prev.notes.includes(seedMember.jobTitle)
                          ? `${seedMember.notes}\nملاحظة سابقة: ${prev.notes}`
                          : prev.notes || seedMember.notes,
                    }
                  : seedMember
              );
            }
          };
        }
        if (db.objectStoreNames.contains('settings')) {
          const settingsStore = req.transaction.objectStore('settings');
          const getReq = settingsStore.get('app_settings');
          getReq.onsuccess = () => {
            const cur = getReq.result as AppSettings | undefined;
            settingsStore.put({
              ...(cur || SEED_SETTINGS),
              companySubtitle: SEED_SETTINGS.companySubtitle,
            });
          };
        }
      }
      // Non-destructive dual Yemeni currency migration (v10): enables YER_NEW alongside YER & preserves all records
      if (event.oldVersion > 0 && event.oldVersion < 10 && req.transaction) {
        if (db.objectStoreNames.contains('settings')) {
          const settingsStore = req.transaction.objectStore('settings');
          const getReq = settingsStore.get('app_settings');
          getReq.onsuccess = () => {
            const cur = getReq.result as AppSettings | undefined;
            if (cur) {
              const curEnabled = Array.isArray(cur.enabledCurrencies) ? cur.enabledCurrencies : ['YER'];
              const nextEnabled = Array.from(new Set(['YER', 'YER_NEW', ...curEnabled])) as AppSettings['enabledCurrencies'];
              settingsStore.put({
                ...cur,
                enabledCurrencies: nextEnabled,
              });
            }
          };
        }
        if (db.objectStoreNames.contains('exchangeRates')) {
          const rateStore = req.transaction.objectStore('exchangeRates');
          const getRateReq = rateStore.get('rates');
          getRateReq.onsuccess = () => {
            const cur = getRateReq.result as (ExchangeRates & {key?: string}) | undefined;
            const normalized = normalizeExchangeRates(cur);
            rateStore.put({key: 'rates', ...normalized});
          };
        }
        if (db.objectStoreNames.contains('branches')) {
          const brStore = req.transaction.objectStore('branches');
          const getBrReq = brStore.getAll();
          getBrReq.onsuccess = () => {
            const existing = (getBrReq.result as Branch[]) || [];
            const seedDefaults = new Map(SEED_BRANCHES.map((b) => [b.id, b.defaultCurrency]));
            for (const b of existing) {
              if (!b.defaultCurrency && seedDefaults.has(b.id)) {
                brStore.put({...b, defaultCurrency: seedDefaults.get(b.id)});
              }
            }
          };
        }
      }
      // Non-destructive New Yemeni Riyal default migration (v11): sets YER_NEW as default while keeping YER/old operational records intact
      if (event.oldVersion > 0 && event.oldVersion < 11 && req.transaction) {
        if (db.objectStoreNames.contains('settings')) {
          const settingsStore = req.transaction.objectStore('settings');
          const getReq = settingsStore.get('app_settings');
          getReq.onsuccess = () => {
            const cur = getReq.result as AppSettings | undefined;
            if (cur) {
              const curEnabled = Array.isArray(cur.enabledCurrencies) ? cur.enabledCurrencies : ['YER_NEW', 'YER'];
              const nextEnabled = Array.from(new Set(['YER_NEW', 'YER', ...curEnabled])) as AppSettings['enabledCurrencies'];
              settingsStore.put({
                ...cur,
                defaultCurrency: 'YER_NEW',
                enabledCurrencies: nextEnabled,
              });
            }
          };
        }
        if (db.objectStoreNames.contains('branches')) {
          const brStore = req.transaction.objectStore('branches');
          const getBrReq = brStore.getAll();
          getBrReq.onsuccess = () => {
            const existing = (getBrReq.result as Branch[]) || [];
            for (const b of existing) {
              if (!b.defaultCurrency || b.defaultCurrency === 'YER') {
                brStore.put({...b, defaultCurrency: 'YER_NEW'});
              }
            }
          };
        }
      }
      // Non-destructive first-name login & initial password migration (v14)
      if (event.oldVersion > 0 && event.oldVersion < 14 && req.transaction) {
        if (db.objectStoreNames.contains('users')) {
          const usersStore = req.transaction.objectStore('users');
          const getUsersReq = usersStore.getAll();
          getUsersReq.onsuccess = () => {
            const existing = (getUsersReq.result as UserAccount[]) || [];
            for (const u of existing) {
              usersStore.put(normalizeUserFirstNameCredential(u));
            }
          };
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function normalizeUserFirstNameCredential(u: UserAccount): UserAccount {
  const firstNameLogin = getFirstNameCredential(u.fullName) || (u.username || '').trim();
  const isLegacyOnboarding =
    !u.passwordHash || u.passwordHash === hashUserPassword(u.id, INITIAL_ONBOARDING_PASSWORD);
  const firstNameHash = firstNameLogin ? hashUserPassword(u.id, firstNameLogin) : u.passwordHash;
  const isInitialFirstName =
    Boolean(firstNameLogin) && (isLegacyOnboarding || u.passwordHash === firstNameHash);

  if (u.mustChangePassword !== false && isInitialFirstName && firstNameLogin) {
    return {
      ...u,
      username: firstNameLogin,
      pinCode: '',
      passwordHash: firstNameHash,
      mustChangePassword: true,
      managedPasswordPreview: firstNameLogin,
    };
  }

  return {
    ...u,
    pinCode: '',
    managedPasswordPreview:
      u.managedPasswordPreview || (isInitialFirstName && firstNameLogin ? firstNameLogin : undefined),
  };
}

async function getAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore(db: IDBDatabase, storeName: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(db: IDBDatabase, storeName: string, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearAndSeedStore(db: IDBDatabase, storeName: string, items: unknown[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getSeedFallbackSnapshot(): FullAppSnapshot {
  return {
    branches: SEED_BRANCHES,
    trips: [],
    bookings: [],
    parcels: [],
    custodies: [],
    settlements: [],
    accounting: [],
    staff: SEED_STAFF,
    contracts: [],
    violations: [],
    bonuses: [],
    payrolls: [],
    users: SEED_USERS,
    activityLogs: [],
    exchangeRates: SEED_EXCHANGE_RATES,
    settings: SEED_SETTINGS,
    syncQueue: [],
  };
}

export async function initializeAndLoadSnapshot(): Promise<FullAppSnapshot> {
  if (typeof indexedDB === 'undefined') {
    return getSeedFallbackSnapshot();
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openDB();
    const existingBranches = await getAllFromStore<Branch>(db, 'branches');
    const existingSettings = await getAllFromStore<AppSettings>(db, 'settings');
    const existingUsers = await getAllFromStore<UserAccount>(db, 'users');
    const existingStaff = await getAllFromStore<StaffMember>(db, 'staff');

    if (existingBranches.length === 0 && existingSettings.length === 0) {
      await clearAndSeedStore(db, 'branches', SEED_BRANCHES);
      await clearAndSeedStore(db, 'trips', []);
      await clearAndSeedStore(db, 'bookings', []);
      await clearAndSeedStore(db, 'parcels', []);
      await clearAndSeedStore(db, 'custodies', []);
      await clearAndSeedStore(db, 'settlements', []);
      await clearAndSeedStore(db, 'accounting', []);
      await clearAndSeedStore(db, 'staff', SEED_STAFF);
      await clearAndSeedStore(db, 'contracts', []);
      await clearAndSeedStore(db, 'violations', []);
      await clearAndSeedStore(db, 'bonuses', []);
      await clearAndSeedStore(db, 'payrolls', []);
      await clearAndSeedStore(db, 'users', SEED_USERS);
      await clearAndSeedStore(db, 'activityLogs', []);
      await clearAndSeedStore(db, 'exchangeRates', [{key: 'rates', ...SEED_EXCHANGE_RATES}]);
      await clearAndSeedStore(db, 'settings', [SEED_SETTINGS]);
      await clearAndSeedStore(db, 'syncQueue', []);
    } else {
      if (existingUsers.length === 0) {
        await clearAndSeedStore(db, 'users', SEED_USERS);
      }
      if (existingStaff.length === 0) {
        await clearAndSeedStore(db, 'staff', SEED_STAFF);
      }
    }

    return await readSnapshotFromDB(db);
  } catch {
    return getSeedFallbackSnapshot();
  } finally {
    db?.close();
  }
}

async function readSnapshotFromDB(db: IDBDatabase): Promise<FullAppSnapshot> {
  const [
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
    ratesList,
    settingsList,
    syncQueue,
  ] = await Promise.all([
    getAllFromStore<Branch>(db, 'branches'),
    getAllFromStore<Trip>(db, 'trips'),
    getAllFromStore<TicketBooking>(db, 'bookings'),
    getAllFromStore<Parcel>(db, 'parcels'),
    getAllFromStore<DriverCustody>(db, 'custodies'),
    getAllFromStore<DailySettlement>(db, 'settlements'),
    getAllFromStore<AccountingEntry>(db, 'accounting'),
    getAllFromStore<StaffMember>(db, 'staff'),
    getAllFromStore<EmploymentContract>(db, 'contracts'),
    getAllFromStore<ViolationRecord>(db, 'violations'),
    getAllFromStore<BonusRecord>(db, 'bonuses'),
    getAllFromStore<PayrollSheet>(db, 'payrolls'),
    getAllFromStore<UserAccount>(db, 'users'),
    getAllFromStore<ActivityLogEntry>(db, 'activityLogs'),
    getAllFromStore<ExchangeRates & {key: string}>(db, 'exchangeRates'),
    getAllFromStore<AppSettings>(db, 'settings'),
    getAllFromStore<SyncQueueItem>(db, 'syncQueue'),
  ]);

  const exchangeRates: ExchangeRates = ratesList[0]
    ? normalizeExchangeRates(ratesList[0])
    : SEED_EXCHANGE_RATES;

  const rawSettings = settingsList[0] as (AppSettings & {parentOrgName?: string}) | undefined;
  const normalizedCurrencies = Array.isArray(rawSettings?.enabledCurrencies)
    ? (Array.from(new Set(['YER_NEW', 'YER', ...rawSettings.enabledCurrencies])) as AppSettings['enabledCurrencies'])
    : SEED_SETTINGS.enabledCurrencies;
  const settings: AppSettings = rawSettings
    ? {
        ...SEED_SETTINGS,
        ...rawSettings,
        enabledCurrencies: normalizedCurrencies,
        approvedBanks:
          Array.isArray(rawSettings.approvedBanks) && rawSettings.approvedBanks.length > 0
            ? rawSettings.approvedBanks
            : SEED_SETTINGS.approvedBanks,
        defaultCurrency: normalizedCurrencies.includes(rawSettings.defaultCurrency)
          ? rawSettings.defaultCurrency
          : 'YER_NEW',
        companySubtitle: rawSettings.companySubtitle || SEED_SETTINGS.companySubtitle,
        activeUserId: rawSettings.activeUserId || SEED_SETTINGS.activeUserId,
      }
    : SEED_SETTINGS;

  const normalizedUsers = (users.length > 0 ? users : SEED_USERS).map(normalizeUserFirstNameCredential);

  return {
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
    users: normalizedUsers,
    activityLogs,
    exchangeRates,
    settings,
    syncQueue,
  };
}

export async function upsertRecordWithOutbox<T extends {id: string}>(
  collection: CollectionName,
  record: T,
  enqueueSync = true
): Promise<SyncQueueItem | null> {
  const db = await openDB();
  try {
    await putInStore(db, collection, record);
    if (!enqueueSync) return null;
    const queueItem: SyncQueueItem = {
      id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      collection,
      operation: 'upsert',
      recordId: record.id,
      payload: record as unknown as Record<string, unknown>,
      createdAt: new Date().toISOString(),
    };
    await putInStore(db, 'syncQueue', queueItem);
    return queueItem;
  } finally {
    db.close();
  }
}

export async function deleteRecordWithOutbox(
  collection: CollectionName,
  recordId: string,
  enqueueSync = true
): Promise<SyncQueueItem | null> {
  const db = await openDB();
  try {
    await deleteFromStore(db, collection, recordId);
    if (!enqueueSync) return null;
    const queueItem: SyncQueueItem = {
      id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      collection,
      operation: 'delete',
      recordId,
      createdAt: new Date().toISOString(),
    };
    await putInStore(db, 'syncQueue', queueItem);
    return queueItem;
  } finally {
    db.close();
  }
}

export async function saveExchangeRatesDB(rates: ExchangeRates): Promise<SyncQueueItem | null> {
  const db = await openDB();
  try {
    await putInStore(db, 'exchangeRates', {key: 'rates', ...rates});
    const queueItem: SyncQueueItem = {
      id: `sync-${Date.now()}-rates`,
      collection: 'exchangeRates',
      operation: 'upsert',
      recordId: 'rates',
      payload: {...rates, id: 'rates'},
      createdAt: rates.updatedAt || new Date().toISOString(),
    };
    await putInStore(db, 'syncQueue', queueItem);
    return queueItem;
  } finally {
    db.close();
  }
}

export async function saveSharedSettingsOutbox(settings: AppSettings): Promise<SyncQueueItem | null> {
  const db = await openDB();
  try {
    await putInStore(db, 'settings', settings);
    const nowIso = new Date().toISOString();
    const queueItem: SyncQueueItem = {
      id: `sync-${Date.now()}-settings`,
      collection: 'settings',
      operation: 'upsert',
      recordId: 'company_shared_settings',
      payload: {
        id: 'company_shared_settings',
        companyName: settings.companyName,
        companySubtitle: settings.companySubtitle,
        defaultCurrency: settings.defaultCurrency,
        enabledCurrencies: settings.enabledCurrencies,
        approvedBanks: settings.approvedBanks,
        printFooterNote: settings.printFooterNote,
        updatedAt: nowIso,
      },
      createdAt: nowIso,
    };
    await putInStore(db, 'syncQueue', queueItem);
    return queueItem;
  } finally {
    db.close();
  }
}

export async function saveSettingsDB(settings: AppSettings): Promise<void> {
  const db = await openDB();
  try {
    await putInStore(db, 'settings', settings);
  } finally {
    db.close();
  }
}

const SYNC_VERSION_KEY = 'salim_sync_server_version';
const SYNC_RESET_EPOCH_KEY = 'salim_sync_reset_epoch';

function readLocalSyncMeta(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeLocalSyncMeta(key: string, value: string | null | undefined): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (value) {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function normalizeSyncBaseUrl(customSyncUrl?: string): string {
  const raw = customSyncUrl?.trim();
  if (!raw) return '';
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withProto);
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (pathname.toLowerCase().endsWith('/index.html')) {
      pathname = pathname.slice(0, -'/index.html'.length);
    }
    if (pathname.toLowerCase().endsWith('/api')) {
      pathname = pathname.slice(0, -'/api'.length);
    }
    pathname = pathname.replace(/\/+$/, '');
    return `${parsed.origin}${pathname}`;
  } catch {
    return raw
      .split('#')[0]
      .split('?')[0]
      .replace(/\/index\.html$/i, '')
      .replace(/\/api\/?$/i, '')
      .replace(/\/+$/, '');
  }
}

async function parseSyncJsonResponse<T>(response: Response): Promise<{
  ok: boolean;
  data?: T;
  serverUnavailable?: boolean;
  error?: string;
}> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (response.status === 404) {
    return {
      ok: false,
      serverUnavailable: true,
      error: 'خادم المزامنة المحلي غير متاح مؤقتاً على هذا المسار — تستمر المزامنة التلقائية عند توفر الاتصال أو عبر النسخ الاحتياطي السحابي',
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      serverUnavailable: response.status >= 500,
      error: `تعذرت المزامنة مع الخادم (رمز الحالة ${response.status})`,
    };
  }
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      serverUnavailable: true,
      error: 'الرابط يستضيف واجهة ثابتة بدون خادم مزامنة محلي — يعمل التطبيق محلياً وتتم المزامنة التلقائية مع السحابة عند الربط',
    };
  }
  try {
    const data = (await response.json()) as T;
    return {ok: true, data};
  } catch {
    return {
      ok: false,
      serverUnavailable: true,
      error: 'تعذر قراءة استجابة المزامنة من الخادم',
    };
  }
}

function parseTimestampMs(val: unknown): number {
  if (typeof val !== 'string' || !val.trim()) return 0;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

const SYNCED_ENTITY_COLLECTIONS = [
  'branches',
  'trips',
  'bookings',
  'parcels',
  'custodies',
  'settlements',
  'accounting',
  'staff',
  'contracts',
  'violations',
  'bonuses',
  'payrolls',
  'users',
  'activityLogs',
] as const;

type SyncedEntityCollection = (typeof SYNCED_ENTITY_COLLECTIONS)[number];

export function snapshotToServerCollections(
  snapshot: FullAppSnapshot
): Record<string, Array<{id: string; [key: string]: unknown}>> {
  const nowIso = new Date().toISOString();
  return {
    branches: snapshot.branches.map((r) => ({...r})),
    trips: snapshot.trips.map((r) => ({...r})),
    bookings: snapshot.bookings.map((r) => ({...r})),
    parcels: snapshot.parcels.map((r) => ({...r})),
    custodies: snapshot.custodies.map((r) => ({...r})),
    settlements: snapshot.settlements.map((r) => ({...r})),
    accounting: snapshot.accounting.map((r) => ({...r})),
    staff: snapshot.staff.map((r) => ({...r})),
    contracts: snapshot.contracts.map((r) => ({...r})),
    violations: snapshot.violations.map((r) => ({...r})),
    bonuses: (snapshot.bonuses || []).map((r) => ({...r})),
    payrolls: (snapshot.payrolls || []).map((r) => ({...r})),
    users: snapshot.users.map((r) => ({...r})),
    activityLogs: (snapshot.activityLogs || []).map((r) => ({...r})),
    exchangeRates: [{id: 'rates', ...snapshot.exchangeRates}],
    settings: [
      {
        id: 'company_shared_settings',
        companyName: snapshot.settings.companyName,
        companySubtitle: snapshot.settings.companySubtitle,
        defaultCurrency: snapshot.settings.defaultCurrency,
        enabledCurrencies: snapshot.settings.enabledCurrencies,
        approvedBanks: snapshot.settings.approvedBanks,
        printFooterNote: snapshot.settings.printFooterNote,
        updatedAt: nowIso,
      },
    ],
  };
}

export async function pushFullSnapshotToServer(
  snapshot: FullAppSnapshot,
  customSyncUrl?: string
): Promise<{ok: boolean; version?: number; lastSyncedAt?: string; serverUnavailable?: boolean; error?: string}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {ok: false, error: 'الجهاز غير متصل بالإنترنت'};
  }
  const base = normalizeSyncBaseUrl(customSyncUrl);
  try {
    const response = await fetch(`${base}/api/restore`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({collections: snapshotToServerCollections(snapshot)}),
    });
    const parsed = await parseSyncJsonResponse<{
      ok: boolean;
      version?: number;
      resetEpoch?: string | null;
      lastSyncedAt?: string;
      error?: string;
    }>(response);
    if (!parsed.ok || !parsed.data) {
      return {ok: false, serverUnavailable: parsed.serverUnavailable, error: parsed.error};
    }
    const result = parsed.data;
    if (!result.ok) {
      return {ok: false, error: result.error || 'تعذر تحديث الخادم المركزي'};
    }
    if (typeof result.version === 'number') {
      writeLocalSyncMeta(SYNC_VERSION_KEY, String(result.version));
    }
    if (result.resetEpoch) {
      writeLocalSyncMeta(SYNC_RESET_EPOCH_KEY, result.resetEpoch);
    }
    return {ok: true, version: result.version, lastSyncedAt: result.lastSyncedAt};
  } catch (err) {
    return {
      ok: false,
      serverUnavailable: true,
      error: err instanceof Error ? err.message : 'تعذر الوصول للخادم',
    };
  }
}

export async function syncPendingWithServer(
  syncQueue: SyncQueueItem[],
  settings: AppSettings
): Promise<{
  ok: boolean;
  syncedCount: number;
  lastSyncedAt?: string;
  version?: number;
  serverUnavailable?: boolean;
  error?: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {ok: false, syncedCount: 0, error: 'الجهاز غير متصل بالإنترنت حالياً'};
  }

  const base = normalizeSyncBaseUrl(settings.customSyncUrl);
  const endpoint = `${base}/api/sync/push`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        deviceId: settings.deviceId,
        branchId: settings.activeBranchId,
        mutations: syncQueue.map((item) => ({
          collection: item.collection,
          operation: item.operation,
          recordId: item.recordId,
          payload: item.payload,
          updatedAt: item.createdAt,
        })),
      }),
    });

    const parsed = await parseSyncJsonResponse<{
      ok: boolean;
      version?: number;
      resetEpoch?: string | null;
      lastSyncedAt?: string;
    }>(response);
    if (!parsed.ok || !parsed.data) {
      return {
        ok: false,
        syncedCount: 0,
        serverUnavailable: parsed.serverUnavailable,
        error: parsed.error,
      };
    }

    const result = parsed.data;
    if (!result.ok) {
      return {ok: false, syncedCount: 0, error: 'رفض الخادم عملية المزامنة'};
    }

    const db = await openDB();
    try {
      const currentQueue = await getAllFromStore<SyncQueueItem>(db, 'syncQueue');
      const pushedIds = new Set(syncQueue.map((q) => q.id));
      const remainingQueue = currentQueue.filter((q) => !pushedIds.has(q.id));
      await clearAndSeedStore(db, 'syncQueue', remainingQueue);

      const currentSettingsList = await getAllFromStore<AppSettings>(db, 'settings');
      const currentSettings = currentSettingsList[0] || settings;
      const nextSettings: AppSettings = {
        ...currentSettings,
        lastSyncedAt: result.lastSyncedAt || new Date().toISOString(),
      };
      await putInStore(db, 'settings', nextSettings);
    } finally {
      db.close();
    }

    return {
      ok: true,
      syncedCount: syncQueue.length,
      version: result.version,
      lastSyncedAt: result.lastSyncedAt || new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      syncedCount: 0,
      error: err instanceof Error ? err.message : 'تعذر الوصول لخادم المزامنة',
    };
  }
}

interface ServerPullResponse {
  ok: boolean;
  unchanged?: boolean;
  seeded?: boolean;
  version?: number;
  resetEpoch?: string | null;
  lastSyncedAt?: string;
  collections?: Record<string, Array<{id: string; deleted?: boolean; updatedAt?: string; syncedAt?: string; [key: string]: unknown}>>;
  error?: string;
}

function cleanRemoteRecord<T extends {id: string}>(
  raw: {id: string; deleted?: boolean; syncedAt?: string; [key: string]: unknown}
): T {
  const copy = {...raw};
  delete copy.deleted;
  delete copy.syncedAt;
  return copy as unknown as T;
}

export async function readCurrentSnapshotDB(): Promise<FullAppSnapshot> {
  const db = await openDB();
  try {
    return await readSnapshotFromDB(db);
  } finally {
    db.close();
  }
}

export async function markOutboxItemsSyncedDB(
  syncedIdsList: string[],
  lastSyncedAt?: string
): Promise<{remainingQueue: SyncQueueItem[]; lastSyncedAt: string}> {
  const finalSyncedAt = lastSyncedAt || new Date().toISOString();
  const db = await openDB();
  try {
    const currentQueue = await getAllFromStore<SyncQueueItem>(db, 'syncQueue');
    const pushedIds = new Set(syncedIdsList);
    const remainingQueue = currentQueue.filter((q) => !pushedIds.has(q.id));
    await clearAndSeedStore(db, 'syncQueue', remainingQueue);

    const currentSettingsList = await getAllFromStore<AppSettings>(db, 'settings');
    const currentSettings = currentSettingsList[0] || SEED_SETTINGS;
    await putInStore(db, 'settings', {
      ...currentSettings,
      lastSyncedAt: finalSyncedAt,
    });
    return {remainingQueue, lastSyncedAt: finalSyncedAt};
  } finally {
    db.close();
  }
}

export async function applyRemoteCollectionsToDB(
  remoteCollections: Record<string, Array<{id: string; deleted?: boolean; updatedAt?: string; syncedAt?: string; [key: string]: unknown}>>,
  options?: {
    remoteLastSyncedAt?: string;
    isResetEpochChanged?: boolean;
  }
): Promise<{
  changed: boolean;
  snapshot?: FullAppSnapshot;
  lastSyncedAt: string;
}> {
  const db = await openDB();
  try {
    const localSnapshot = await readSnapshotFromDB(db);
    const isResetEpochChanged = Boolean(options?.isResetEpochChanged);

    const pendingByCollection = new Map<string, Set<string>>();
    for (const q of localSnapshot.syncQueue) {
      if (!pendingByCollection.has(q.collection)) {
        pendingByCollection.set(q.collection, new Set());
      }
      pendingByCollection.get(q.collection)!.add(q.recordId);
    }

    let anyCollectionChanged = false;
    const changedStores: SyncedEntityCollection[] = [];
    const nextCollections: Partial<Record<SyncedEntityCollection, Array<{id: string}>>> = {};

    for (const col of SYNCED_ENTITY_COLLECTIONS) {
      const remoteList = Array.isArray(remoteCollections[col]) ? remoteCollections[col] : null;
      if (!remoteList) continue;

      const localList = localSnapshot[col] as Array<{id: string; updatedAt?: string}>;
      const pendingIds = pendingByCollection.get(col) || new Set<string>();

      if (isResetEpochChanged) {
        const replacedMap = new Map<string, {id: string; updatedAt?: string}>();
        for (const rec of remoteList) {
          if (!rec?.id || rec.deleted) continue;
          replacedMap.set(rec.id, cleanRemoteRecord(rec));
        }
        for (const localItem of localList) {
          if (pendingIds.has(localItem.id)) {
            replacedMap.set(localItem.id, localItem);
          }
        }
        if (col === 'users' && replacedMap.size === 0) {
          for (const u of SEED_USERS) replacedMap.set(u.id, u);
        }
        if (col === 'branches' && replacedMap.size === 0) {
          for (const b of SEED_BRANCHES) replacedMap.set(b.id, b);
        }
        const nextArr = Array.from(replacedMap.values());
        nextCollections[col] = nextArr;
        changedStores.push(col);
        anyCollectionChanged = true;
        continue;
      }

      const mergedMap = new Map<string, {id: string; updatedAt?: string}>(
        localList.map((item) => [item.id, item])
      );
      let colChanged = false;

      for (const remoteRec of remoteList) {
        if (!remoteRec || typeof remoteRec.id !== 'string') continue;
        if (pendingIds.has(remoteRec.id)) continue;

        const existingLocal = mergedMap.get(remoteRec.id);
        const remoteTs = parseTimestampMs(remoteRec.updatedAt);
        const localTs = parseTimestampMs(existingLocal?.updatedAt);

        if (remoteRec.deleted) {
          if (existingLocal && remoteTs >= localTs) {
            mergedMap.delete(remoteRec.id);
            colChanged = true;
          }
        } else {
          if (!existingLocal) {
            mergedMap.set(remoteRec.id, cleanRemoteRecord(remoteRec));
            colChanged = true;
          } else if (remoteTs > localTs) {
            mergedMap.set(remoteRec.id, cleanRemoteRecord(remoteRec));
            colChanged = true;
          }
        }
      }

      if (colChanged) {
        nextCollections[col] = Array.from(mergedMap.values());
        changedStores.push(col);
        anyCollectionChanged = true;
      }
    }

    for (const col of changedStores) {
      const items = nextCollections[col];
      if (items) {
        const finalItems =
          col === 'users'
            ? (items as UserAccount[]).map(normalizeUserFirstNameCredential)
            : items;
        await clearAndSeedStore(db, col, finalItems);
      }
    }

    const remoteRatesList = Array.isArray(remoteCollections.exchangeRates) ? remoteCollections.exchangeRates : [];
    const remoteRatesRec = remoteRatesList.find((r) => r && r.id === 'rates' && !r.deleted);
    if (remoteRatesRec && !(pendingByCollection.get('exchangeRates')?.has('rates'))) {
      const remoteRatesTs = parseTimestampMs(remoteRatesRec.updatedAt);
      const localRatesTs = parseTimestampMs(localSnapshot.exchangeRates.updatedAt);
      if (isResetEpochChanged || remoteRatesTs > localRatesTs) {
        const nextRates: ExchangeRates = normalizeExchangeRates({
          USD:
            typeof remoteRatesRec.USD === 'number' && remoteRatesRec.USD > 0
              ? remoteRatesRec.USD
              : localSnapshot.exchangeRates.USD,
          SAR:
            typeof remoteRatesRec.SAR === 'number' && remoteRatesRec.SAR > 0
              ? remoteRatesRec.SAR
              : localSnapshot.exchangeRates.SAR,
          usdNew:
            typeof remoteRatesRec.usdNew === 'number' && remoteRatesRec.usdNew > 0
              ? remoteRatesRec.usdNew
              : localSnapshot.exchangeRates.usdNew,
          sarNew:
            typeof remoteRatesRec.sarNew === 'number' && remoteRatesRec.sarNew > 0
              ? remoteRatesRec.sarNew
              : localSnapshot.exchangeRates.sarNew,
          newPerOldRate:
            typeof remoteRatesRec.newPerOldRate === 'number' && remoteRatesRec.newPerOldRate > 0
              ? remoteRatesRec.newPerOldRate
              : localSnapshot.exchangeRates.newPerOldRate,
          updatedAt: remoteRatesRec.updatedAt || new Date().toISOString(),
        });
        await putInStore(db, 'exchangeRates', {key: 'rates', ...nextRates});
        anyCollectionChanged = true;
      }
    }

    const remoteSettingsList = Array.isArray(remoteCollections.settings) ? remoteCollections.settings : [];
    const remoteSharedSettings = remoteSettingsList.find(
      (s) => s && s.id === 'company_shared_settings' && !s.deleted
    );
    const finalLastSyncedAt = options?.remoteLastSyncedAt || new Date().toISOString();
    let nextSettings: AppSettings = {
      ...localSnapshot.settings,
      lastSyncedAt: finalLastSyncedAt,
    };
    if (remoteSharedSettings && !(pendingByCollection.get('settings')?.has('company_shared_settings'))) {
      const remoteEnabled = Array.isArray(remoteSharedSettings.enabledCurrencies)
        ? (Array.from(
            new Set(['YER_NEW', 'YER', ...(remoteSharedSettings.enabledCurrencies as AppSettings['enabledCurrencies'])])
          ) as AppSettings['enabledCurrencies'])
        : nextSettings.enabledCurrencies;
      const remoteBanks = Array.isArray(remoteSharedSettings.approvedBanks)
        ? (remoteSharedSettings.approvedBanks as string[])
        : nextSettings.approvedBanks;
      const remoteDefaultCur =
        typeof remoteSharedSettings.defaultCurrency === 'string' &&
        remoteEnabled.includes(remoteSharedSettings.defaultCurrency as AppSettings['defaultCurrency'])
          ? (remoteSharedSettings.defaultCurrency as AppSettings['defaultCurrency'])
          : nextSettings.defaultCurrency;

      const sharedChanged =
        (typeof remoteSharedSettings.companyName === 'string' && remoteSharedSettings.companyName !== nextSettings.companyName) ||
        (typeof remoteSharedSettings.companySubtitle === 'string' && remoteSharedSettings.companySubtitle !== nextSettings.companySubtitle) ||
        (typeof remoteSharedSettings.printFooterNote === 'string' && remoteSharedSettings.printFooterNote !== nextSettings.printFooterNote) ||
        remoteDefaultCur !== nextSettings.defaultCurrency ||
        JSON.stringify(remoteEnabled) !== JSON.stringify(nextSettings.enabledCurrencies) ||
        JSON.stringify(remoteBanks) !== JSON.stringify(nextSettings.approvedBanks);

      if (sharedChanged) {
        nextSettings = {
          ...nextSettings,
          companyName:
            typeof remoteSharedSettings.companyName === 'string'
              ? remoteSharedSettings.companyName
              : nextSettings.companyName,
          companySubtitle:
            typeof remoteSharedSettings.companySubtitle === 'string'
              ? remoteSharedSettings.companySubtitle
              : nextSettings.companySubtitle,
          printFooterNote:
            typeof remoteSharedSettings.printFooterNote === 'string'
              ? remoteSharedSettings.printFooterNote
              : nextSettings.printFooterNote,
          enabledCurrencies: remoteEnabled,
          defaultCurrency: remoteDefaultCur,
          approvedBanks: remoteBanks,
        };
        anyCollectionChanged = true;
      }
    }

    await putInStore(db, 'settings', nextSettings);
    const updatedSnapshot = anyCollectionChanged ? await readSnapshotFromDB(db) : undefined;
    return {
      changed: anyCollectionChanged,
      snapshot: updatedSnapshot,
      lastSyncedAt: finalLastSyncedAt,
    };
  } finally {
    db.close();
  }
}

export async function pullAndMergeFromServer(
  customSyncUrl?: string,
  options?: {forceFull?: boolean}
): Promise<{
  ok: boolean;
  changed: boolean;
  snapshot?: FullAppSnapshot;
  version?: number;
  lastSyncedAt?: string;
  serverUnavailable?: boolean;
  error?: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {ok: false, changed: false, error: 'الجهاز غير متصل بالإنترنت حالياً'};
  }

  const base = normalizeSyncBaseUrl(customSyncUrl);
  const lastKnownVersion = !options?.forceFull ? readLocalSyncMeta(SYNC_VERSION_KEY) : null;
  const query = lastKnownVersion ? `?sinceVersion=${encodeURIComponent(lastKnownVersion)}` : '';

  try {
    const response = await fetch(`${base}/api/sync/pull${query}`, {
      method: 'GET',
      cache: 'no-store',
    });
    const parsedPull = await parseSyncJsonResponse<ServerPullResponse>(response);
    if (!parsedPull.ok || !parsedPull.data) {
      return {
        ok: false,
        changed: false,
        serverUnavailable: parsedPull.serverUnavailable,
        error: parsedPull.error,
      };
    }
    const pullData = parsedPull.data;
    if (!pullData.ok) {
      return {ok: false, changed: false, error: pullData.error || 'تعذر سحب التحديثات'};
    }

    if (pullData.unchanged) {
      return {
        ok: true,
        changed: false,
        version: pullData.version,
        lastSyncedAt: pullData.lastSyncedAt,
      };
    }

    let remoteCollections = pullData.collections || {};
    let remoteVersion = pullData.version;
    let remoteResetEpoch = pullData.resetEpoch || null;
    let remoteLastSyncedAt = pullData.lastSyncedAt;

    if (Object.keys(remoteCollections).length === 0) {
      const localSnapshot = await readCurrentSnapshotDB();
      const bootRes = await fetch(`${base}/api/sync/bootstrap`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({collections: snapshotToServerCollections(localSnapshot)}),
      });
      const parsedBoot = await parseSyncJsonResponse<ServerPullResponse>(bootRes);
      if (parsedBoot.ok && parsedBoot.data?.ok) {
        const bootJson = parsedBoot.data;
        remoteVersion = bootJson.version;
        remoteResetEpoch = bootJson.resetEpoch || null;
        remoteLastSyncedAt = bootJson.lastSyncedAt;
        if (bootJson.seeded) {
          if (typeof remoteVersion === 'number') {
            writeLocalSyncMeta(SYNC_VERSION_KEY, String(remoteVersion));
          }
          if (remoteResetEpoch) {
            writeLocalSyncMeta(SYNC_RESET_EPOCH_KEY, remoteResetEpoch);
          }
          await markOutboxItemsSyncedDB([], remoteLastSyncedAt);
          return {
            ok: true,
            changed: false,
            version: remoteVersion,
            lastSyncedAt: remoteLastSyncedAt,
          };
        }
        remoteCollections = bootJson.collections || {};
      }
    }

    const localResetEpoch = readLocalSyncMeta(SYNC_RESET_EPOCH_KEY);
    const isResetEpochChanged = Boolean(remoteResetEpoch && remoteResetEpoch !== localResetEpoch);

    const mergeResult = await applyRemoteCollectionsToDB(remoteCollections, {
      remoteLastSyncedAt,
      isResetEpochChanged,
    });

    if (typeof remoteVersion === 'number') {
      writeLocalSyncMeta(SYNC_VERSION_KEY, String(remoteVersion));
    }
    if (remoteResetEpoch) {
      writeLocalSyncMeta(SYNC_RESET_EPOCH_KEY, remoteResetEpoch);
    }

    return {
      ok: true,
      changed: mergeResult.changed,
      snapshot: mergeResult.snapshot,
      version: remoteVersion,
      lastSyncedAt: mergeResult.lastSyncedAt,
    };
  } catch (err) {
    return {
      ok: false,
      changed: false,
      serverUnavailable: true,
      error: err instanceof Error ? err.message : 'تعذر الوصول لخادم المزامنة',
    };
  }
}

export async function restoreFullSnapshot(snapshot: Partial<FullAppSnapshot>): Promise<FullAppSnapshot> {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('صيغة ملف النسخة الاحتياطية غير صالحة');
  }
  const db = await openDB();
  try {
    if (Array.isArray(snapshot.branches)) await clearAndSeedStore(db, 'branches', snapshot.branches);
    if (Array.isArray(snapshot.trips)) await clearAndSeedStore(db, 'trips', snapshot.trips);
    if (Array.isArray(snapshot.bookings)) await clearAndSeedStore(db, 'bookings', snapshot.bookings);
    if (Array.isArray(snapshot.parcels)) await clearAndSeedStore(db, 'parcels', snapshot.parcels);
    if (Array.isArray(snapshot.custodies)) await clearAndSeedStore(db, 'custodies', snapshot.custodies);
    if (Array.isArray(snapshot.settlements)) await clearAndSeedStore(db, 'settlements', snapshot.settlements);
    if (Array.isArray(snapshot.accounting)) await clearAndSeedStore(db, 'accounting', snapshot.accounting);
    if (Array.isArray(snapshot.staff)) await clearAndSeedStore(db, 'staff', snapshot.staff);
    if (Array.isArray(snapshot.contracts)) await clearAndSeedStore(db, 'contracts', snapshot.contracts);
    if (Array.isArray(snapshot.violations)) await clearAndSeedStore(db, 'violations', snapshot.violations);
    if (Array.isArray(snapshot.bonuses)) await clearAndSeedStore(db, 'bonuses', snapshot.bonuses);
    if (Array.isArray(snapshot.payrolls)) await clearAndSeedStore(db, 'payrolls', snapshot.payrolls);
    if (Array.isArray(snapshot.users)) {
      const sanitizedUsers: UserAccount[] = snapshot.users.map((u) => {
        const firstNameLogin = getFirstNameCredential(u.fullName) || (u.username || '').trim() || INITIAL_ONBOARDING_PASSWORD;
        const rawPass = typeof u.pinCode === 'string' && u.pinCode.trim() ? u.pinCode.trim() : firstNameLogin;
        return normalizeUserFirstNameCredential({
          ...u,
          pinCode: '',
          passwordHash: u.passwordHash || hashUserPassword(u.id, rawPass),
          mustChangePassword: typeof u.mustChangePassword === 'boolean' ? u.mustChangePassword : !u.passwordHash,
        });
      });
      await clearAndSeedStore(db, 'users', sanitizedUsers);
    }
    if (Array.isArray(snapshot.activityLogs)) {
      await clearAndSeedStore(db, 'activityLogs', snapshot.activityLogs);
    }
    if (snapshot.exchangeRates && typeof snapshot.exchangeRates === 'object') {
      await clearAndSeedStore(db, 'exchangeRates', [{key: 'rates', ...snapshot.exchangeRates}]);
    }
    if (snapshot.settings && typeof snapshot.settings === 'object') {
      await clearAndSeedStore(db, 'settings', [snapshot.settings]);
    }
    await clearAndSeedStore(db, 'syncQueue', []);
    return await readSnapshotFromDB(db);
  } finally {
    db.close();
  }
}

export async function zeroOperationalStores(options?: {
  resetCurrenciesToYerOnly?: boolean;
}): Promise<FullAppSnapshot> {
  const db = await openDB();
  try {
    await Promise.all([
      clearAndSeedStore(db, 'trips', []),
      clearAndSeedStore(db, 'bookings', []),
      clearAndSeedStore(db, 'parcels', []),
      clearAndSeedStore(db, 'custodies', []),
      clearAndSeedStore(db, 'settlements', []),
      clearAndSeedStore(db, 'accounting', []),
      clearAndSeedStore(db, 'contracts', []),
      clearAndSeedStore(db, 'violations', []),
      clearAndSeedStore(db, 'bonuses', []),
      clearAndSeedStore(db, 'payrolls', []),
      clearAndSeedStore(db, 'activityLogs', []),
      clearAndSeedStore(db, 'syncQueue', []),
    ]);

    const currentSettingsList = await getAllFromStore<AppSettings>(db, 'settings');
    const currentSettings = currentSettingsList[0] || SEED_SETTINGS;
    const resetCurrencies = options?.resetCurrenciesToYerOnly !== false;
    const nextSettings: AppSettings = {
      ...currentSettings,
      activeBranchId: 'ALL',
      defaultCurrency: resetCurrencies ? 'YER_NEW' : currentSettings.defaultCurrency,
      enabledCurrencies: resetCurrencies ? ['YER_NEW', 'YER'] : currentSettings.enabledCurrencies || ['YER_NEW', 'YER'],
      lastSyncedAt: undefined,
    };
    await clearAndSeedStore(db, 'settings', [nextSettings]);

    return await readSnapshotFromDB(db);
  } finally {
    db.close();
  }
}

export async function rebuildOrgDirectoryDB(): Promise<FullAppSnapshot> {
  const db = await openDB();
  try {
    const [existingBranches, existingStaff, existingUsers, currentSettingsList] = await Promise.all([
      getAllFromStore<Branch>(db, 'branches'),
      getAllFromStore<StaffMember>(db, 'staff'),
      getAllFromStore<UserAccount>(db, 'users'),
      getAllFromStore<AppSettings>(db, 'settings'),
    ]);

    const branchMap = new Map(existingBranches.map((b) => [b.id, b]));
    for (const seedBr of SEED_BRANCHES) {
      const prev = branchMap.get(seedBr.id);
      branchMap.set(
        seedBr.id,
        prev
          ? {
              ...seedBr,
              isPointClosed: prev.isPointClosed ?? seedBr.isPointClosed,
              closedReason: prev.closedReason ?? seedBr.closedReason,
            }
          : seedBr
      );
    }

    const staffMap = new Map(
      existingStaff.filter((s) => !OBSOLETE_SEED_STAFF_IDS.includes(s.id)).map((s) => [s.id, s])
    );
    for (const seedMember of SEED_STAFF) {
      const prev = staffMap.get(seedMember.id);
      staffMap.set(
        seedMember.id,
        prev
          ? {
              ...seedMember,
              phone: prev.phone || seedMember.phone,
              nationalIdNumber: prev.nationalIdNumber || seedMember.nationalIdNumber,
              monthlySalary: typeof prev.monthlySalary === 'number' ? prev.monthlySalary : seedMember.monthlySalary,
              photoDataUrl: prev.photoDataUrl || seedMember.photoDataUrl,
              idCardPhotoDataUrl: prev.idCardPhotoDataUrl || seedMember.idCardPhotoDataUrl,
              notes:
                prev.notes && !prev.notes.includes(seedMember.jobTitle)
                  ? `${seedMember.notes}\nملاحظة سابقة: ${prev.notes}`
                  : prev.notes || seedMember.notes,
            }
          : seedMember
      );
    }

    const userMap = new Map(
      existingUsers.filter((u) => !OBSOLETE_SEED_USER_IDS.includes(u.id)).map((u) => [u.id, u])
    );
    for (const seedUser of SEED_USERS) {
      const prev = userMap.get(seedUser.id);
      userMap.set(
        seedUser.id,
        normalizeUserFirstNameCredential(
          prev
            ? {
                ...seedUser,
                phone: prev.phone || seedUser.phone,
                pinCode: '',
                passwordHash: prev.passwordHash || seedUser.passwordHash,
                mustChangePassword:
                  typeof prev.mustChangePassword === 'boolean' ? prev.mustChangePassword : seedUser.mustChangePassword,
                managedPasswordPreview: prev.managedPasswordPreview || seedUser.managedPasswordPreview,
                isActive: typeof prev.isActive === 'boolean' ? prev.isActive : seedUser.isActive,
                lastLoginAt: prev.lastLoginAt || seedUser.lastLoginAt,
              }
            : seedUser
        )
      );
    }

    await Promise.all([
      clearAndSeedStore(db, 'branches', Array.from(branchMap.values())),
      clearAndSeedStore(db, 'staff', Array.from(staffMap.values())),
      clearAndSeedStore(db, 'users', Array.from(userMap.values())),
    ]);

    const currentSettings = currentSettingsList[0] || SEED_SETTINGS;
    await clearAndSeedStore(db, 'settings', [
      {
        ...currentSettings,
        companySubtitle: SEED_SETTINGS.companySubtitle,
      },
    ]);
    return await readSnapshotFromDB(db);
  } finally {
    db.close();
  }
}

export async function resetToSeedData(): Promise<FullAppSnapshot> {
  return restoreFullSnapshot({
    branches: SEED_BRANCHES,
    trips: SEED_TRIPS,
    bookings: SEED_BOOKINGS,
    parcels: SEED_PARCELS,
    custodies: SEED_CUSTODIES,
    settlements: SEED_SETTLEMENTS,
    accounting: SEED_ACCOUNTING,
    staff: SEED_DEMO_DRIVERS,
    contracts: SEED_CONTRACTS,
    violations: SEED_VIOLATIONS,
    bonuses: [],
    payrolls: [],
    users: SEED_USERS,
    activityLogs: [],
    exchangeRates: SEED_EXCHANGE_RATES,
    settings: {
      ...SEED_SETTINGS,
      enabledCurrencies: ['YER_NEW', 'YER', 'SAR', 'USD'],
    },
  });
}
