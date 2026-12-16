import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {User} from 'firebase/auth';
import {db, handleFirestoreError, OperationType} from '../firebase';
import {
  applyRemoteCollectionsToDB,
  snapshotToServerCollections,
  type FullAppSnapshot,
} from '../db/indexedDb';
import type {CollectionName, SyncQueueItem} from '../types/erp';

export interface CloudWorkspaceInfo {
  workspaceId: string;
  name: string;
  ownerId: string;
  ownerEmail: string;
}

export interface CloudMemberInfo {
  uid: string;
  workspaceId: string;
  email: string;
  displayName: string;
  role: 'owner' | 'admin' | 'member';
  branchScopeId: string;
}

export interface CloudInviteInfo {
  emailKey: string;
  email: string;
  workspaceId: string;
  role: 'admin' | 'member';
  branchScopeId: string;
  invitedByUid: string;
}

export interface CloudInviteCodeInfo {
  codeKey: string;
  code: string;
  workspaceId: string;
  workspaceName: string;
  role: 'admin' | 'member';
  branchScopeId: string;
  active: boolean;
  maxUses: number;
  usedCount: number;
  createdByUid: string;
}

export function normalizeInviteCodeKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export function generateRandomInviteCode(prefix = 'SLM'): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${suffix}`;
}

export function isValidInviteCodeId(codeKey: string): boolean {
  return codeKey.length >= 4 && codeKey.length <= 32 && /^[a-zA-Z0-9_\-]+$/.test(codeKey);
}

export function emailToDocKey(email: string): string {
  const cleaned = email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');
  return cleaned.slice(0, 128);
}

export function isValidFirestoreId(id: string): boolean {
  return id.length >= 2 && id.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(id);
}

export function makeCloudRecordKey(col: string, recordId: string): string {
  const raw = `${col}_${recordId}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
  return raw.slice(0, 128);
}

function sanitizeValueForFirestore(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    return typeof value === 'number' && !Number.isFinite(value) ? 0 : value;
  }
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') && value.length > 95000) {
      return '';
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeValueForFirestore(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if ((k === 'photoDataUrl' || k === 'idCardPhotoDataUrl') && typeof v === 'string' && v.length > 95000) {
        continue;
      }
      out[k] = sanitizeValueForFirestore(v);
    }
    return out;
  }
  return String(value);
}

export function sanitizePayloadForFirestore(raw?: Record<string, unknown>): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const cleaned = sanitizeValueForFirestore(raw) as Record<string, unknown>;
  const entries = Object.entries(cleaned).slice(0, 80);
  return Object.fromEntries(entries);
}

async function upsertUserWorkspaceLink(user: User, workspaceId: string): Promise<void> {
  const linkPath = `userWorkspaces/${user.uid}`;
  const linkRef = doc(db, 'userWorkspaces', user.uid);
  try {
    const existingSnap = await getDoc(linkRef);
    if (existingSnap.exists()) {
      const data = existingSnap.data() as {joinedWorkspaceIds?: unknown};
      const prevList = Array.isArray(data.joinedWorkspaceIds)
        ? data.joinedWorkspaceIds.filter((x): x is string => typeof x === 'string' && isValidFirestoreId(x))
        : [];
      const nextList = Array.from(new Set([workspaceId, ...prevList])).slice(0, 10);
      await updateDoc(linkRef, {
        activeWorkspaceId: workspaceId,
        joinedWorkspaceIds: nextList,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(linkRef, {
        uid: user.uid,
        activeWorkspaceId: workspaceId,
        joinedWorkspaceIds: [workspaceId],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, linkPath);
  }
}

export async function resolveOrCreateCloudWorkspace(user: User): Promise<{
  workspace: CloudWorkspaceInfo;
  member: CloudMemberInfo;
  createdNewWorkspace: boolean;
}> {
  const email = (user.email || '').trim().toLowerCase();
  if (!email || !user.emailVerified) {
    throw new Error('يجب تسجيل الدخول بحساب Google موثّق بالبريد الإلكتروني للمزامنة');
  }
  const myEmailKey = emailToDocKey(email);

  // 1. Check user's saved active workspace pointer (works immediately for Unified Email across devices)
  const linkPath = `userWorkspaces/${user.uid}`;
  let linkedWorkspaceId: string | null = null;
  try {
    const linkSnap = await getDoc(doc(db, 'userWorkspaces', user.uid));
    if (linkSnap.exists()) {
      const data = linkSnap.data() as {activeWorkspaceId?: string};
      if (typeof data.activeWorkspaceId === 'string' && isValidFirestoreId(data.activeWorkspaceId)) {
        linkedWorkspaceId = data.activeWorkspaceId;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, linkPath);
  }

  if (linkedWorkspaceId) {
    const memberPath = `workspaces/${linkedWorkspaceId}/members/${user.uid}`;
    const wsPath = `workspaces/${linkedWorkspaceId}`;
    try {
      const memberSnap = await getDoc(doc(db, 'workspaces', linkedWorkspaceId, 'members', user.uid));
      if (memberSnap.exists()) {
        const wsSnap = await getDoc(doc(db, 'workspaces', linkedWorkspaceId));
        if (wsSnap.exists()) {
          return {
            workspace: wsSnap.data() as CloudWorkspaceInfo,
            member: memberSnap.data() as CloudMemberInfo,
            createdNewWorkspace: false,
          };
        }
      }
    } catch (err) {
      // Membership might have been revoked or workspace deleted; check invite directory below if permission denied
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (!msg.includes('permission') && !msg.includes('insufficient')) {
        handleFirestoreError(err, OperationType.GET, `${memberPath} | ${wsPath}`);
      }
    }
  }

  // 2. Check emailDirectory pointer for Independent Email automatic invitation discovery
  const dirPath = `emailDirectory/${myEmailKey}`;
  try {
    const dirSnap = await getDoc(doc(db, 'emailDirectory', myEmailKey));
    if (dirSnap.exists()) {
      const dirData = dirSnap.data() as {workspaceId?: string};
      const invitedWsId = dirData.workspaceId;
      if (invitedWsId && isValidFirestoreId(invitedWsId)) {
        const joined = await tryJoinWithInvite(user, email, myEmailKey, invitedWsId);
        if (joined) {
          return {...joined, createdNewWorkspace: false};
        }
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (!msg.includes('permission') && !msg.includes('insufficient')) {
      handleFirestoreError(err, OperationType.GET, dirPath);
    }
  }

  // 3. Fallback: Check deterministic personal/unified workspace ws_${user.uid}
  const defaultWsId = `ws_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const wsRef = doc(db, 'workspaces', defaultWsId);
  const memberRef = doc(db, 'workspaces', defaultWsId, 'members', user.uid);

  try {
    const existingMember = await getDoc(memberRef);
    if (existingMember.exists()) {
      const existingWs = await getDoc(wsRef);
      if (existingWs.exists()) {
        await upsertUserWorkspaceLink(user, defaultWsId);
        return {
          workspace: existingWs.data() as CloudWorkspaceInfo,
          member: existingMember.data() as CloudMemberInfo,
          createdNewWorkspace: false,
        };
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (!msg.includes('permission') && !msg.includes('insufficient')) {
      handleFirestoreError(err, OperationType.GET, `workspaces/${defaultWsId}`);
    }
  }

  // 4. Create brand-new atomic Workspace + Owner Member (Pillar 7 existsAfter)
  const displayName = (user.displayName || email.split('@')[0] || 'مدير النظام').slice(0, 120);
  const workspaceDoc: CloudWorkspaceInfo = {
    workspaceId: defaultWsId,
    name: 'شركة سليم للنقل — مساحة العمل المركزية',
    ownerId: user.uid,
    ownerEmail: email,
  };
  const memberDoc: CloudMemberInfo = {
    uid: user.uid,
    workspaceId: defaultWsId,
    email,
    displayName,
    role: 'owner',
    branchScopeId: 'ALL',
  };

  try {
    const batch = writeBatch(db);
    batch.set(wsRef, {
      ...workspaceDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      ...memberDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${defaultWsId}`);
  }

  await upsertUserWorkspaceLink(user, defaultWsId);

  return {
    workspace: workspaceDoc,
    member: memberDoc,
    createdNewWorkspace: true,
  };
}

async function tryJoinWithInvite(
  user: User,
  email: string,
  myEmailKey: string,
  workspaceId: string
): Promise<{workspace: CloudWorkspaceInfo; member: CloudMemberInfo} | null> {
  const inviteRef = doc(db, 'workspaces', workspaceId, 'invites', myEmailKey);
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', user.uid);
  const wsRef = doc(db, 'workspaces', workspaceId);

  let inviteData: CloudInviteInfo | null = null;
  try {
    const inviteSnap = await getDoc(inviteRef);
    if (inviteSnap.exists()) {
      inviteData = inviteSnap.data() as CloudInviteInfo;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}/invites/${myEmailKey}`);
  }

  if (!inviteData) return null;

  let existingMemberSnap;
  try {
    existingMemberSnap = await getDoc(memberRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}/members/${user.uid}`);
  }

  if (!existingMemberSnap.exists()) {
    const displayName = (user.displayName || email.split('@')[0] || 'مستخدم فرع').slice(0, 120);
    const newMember: CloudMemberInfo = {
      uid: user.uid,
      workspaceId,
      email: inviteData.email,
      displayName,
      role: inviteData.role,
      branchScopeId: inviteData.branchScopeId || 'ALL',
    };
    try {
      await setDoc(memberRef, {
        ...newMember,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `workspaces/${workspaceId}/members/${user.uid}`);
    }
  }

  let wsSnap;
  let memberSnap;
  try {
    [wsSnap, memberSnap] = await Promise.all([getDoc(wsRef), getDoc(memberRef)]);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`);
  }

  if (!wsSnap.exists() || !memberSnap.exists()) return null;

  await upsertUserWorkspaceLink(user, workspaceId);

  return {
    workspace: wsSnap.data() as CloudWorkspaceInfo,
    member: memberSnap.data() as CloudMemberInfo,
  };
}

export async function joinWorkspaceById(
  user: User,
  rawWorkspaceId: string
): Promise<{workspace: CloudWorkspaceInfo; member: CloudMemberInfo}> {
  const workspaceId = rawWorkspaceId.trim();
  if (!isValidFirestoreId(workspaceId)) {
    throw new Error('معرّف مساحة العمل غير صالح');
  }
  const email = (user.email || '').trim().toLowerCase();
  if (!email || !user.emailVerified) {
    throw new Error('يجب أن يكون حساب Google موثّقاً بالبريد الإلكتروني');
  }
  const myEmailKey = emailToDocKey(email);

  // Check if user is already a member (e.g. owner switching back to own unified workspace)
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', user.uid);
  try {
    const existingMember = await getDoc(memberRef);
    if (existingMember.exists()) {
      const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
      if (wsSnap.exists()) {
        await upsertUserWorkspaceLink(user, workspaceId);
        return {
          workspace: wsSnap.data() as CloudWorkspaceInfo,
          member: existingMember.data() as CloudMemberInfo,
        };
      }
    }
  } catch {
    // Not a member yet; continue to invite verification
  }

  const joined = await tryJoinWithInvite(user, email, myEmailKey, workspaceId);
  if (!joined) {
    throw new Error(
      `البريد (${email}) غير مضاف في قائمة الإيميلات المصرح لها في مساحة العمل (${workspaceId}). أضفه أولاً من الجهاز الرئيسي.`
    );
  }
  return joined;
}

export async function inviteAuthorizedEmail(params: {
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: 'admin' | 'member';
  branchScopeId: string;
  invitedByUid: string;
}): Promise<CloudInviteInfo> {
  const email = params.email.trim().toLowerCase();
  if (!email.includes('@') || email.length < 5 || email.length > 160) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح');
  }
  const emailKey = emailToDocKey(email);
  if (!isValidFirestoreId(emailKey)) {
    throw new Error('صيغة البريد الإلكتروني غير مدعومة');
  }

  const dirRef = doc(db, 'emailDirectory', emailKey);
  const inviteRef = doc(db, 'workspaces', params.workspaceId, 'invites', emailKey);

  let dirExists = false;
  let inviteExists = false;
  try {
    const [dSnap, iSnap] = await Promise.all([getDoc(dirRef), getDoc(inviteRef)]);
    dirExists = dSnap.exists();
    inviteExists = iSnap.exists();
  } catch {
    // Ignore if unreadable before creation
  }

  const inviteData: CloudInviteInfo = {
    emailKey,
    email,
    workspaceId: params.workspaceId,
    role: params.role,
    branchScopeId: params.branchScopeId || 'ALL',
    invitedByUid: params.invitedByUid,
  };

  try {
    const batch = writeBatch(db);
    if (dirExists) {
      batch.update(dirRef, {
        workspaceId: params.workspaceId,
        workspaceName: params.workspaceName.slice(0, 120),
        invitedByUid: params.invitedByUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(dirRef, {
        emailKey,
        email,
        workspaceId: params.workspaceId,
        workspaceName: params.workspaceName.slice(0, 120),
        invitedByUid: params.invitedByUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (inviteExists) {
      batch.update(inviteRef, {
        role: params.role,
        branchScopeId: params.branchScopeId || 'ALL',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(inviteRef, {
        ...inviteData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return inviteData;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${params.workspaceId}/invites/${emailKey}`);
  }
}

export async function revokeAuthorizedEmail(workspaceId: string, emailKey: string): Promise<void> {
  const invitePath = `workspaces/${workspaceId}/invites/${emailKey}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'invites', emailKey));
    try {
      await deleteDoc(doc(db, 'emailDirectory', emailKey));
    } catch {
      // Ignore if already removed or owned by another workspace
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, invitePath);
  }
}

export async function removeWorkspaceMember(workspaceId: string, memberUid: string): Promise<void> {
  const path = `workspaces/${workspaceId}/members/${memberUid}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'members', memberUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createWorkspaceInviteCode(params: {
  workspaceId: string;
  workspaceName: string;
  customCode?: string;
  role: 'admin' | 'member';
  branchScopeId: string;
  maxUses?: number;
  createdByUid: string;
}): Promise<CloudInviteCodeInfo> {
  const rawCode = params.customCode?.trim() ? params.customCode : generateRandomInviteCode('SLM');
  const codeKey = normalizeInviteCodeKey(rawCode);
  if (!isValidInviteCodeId(codeKey)) {
    throw new Error('كود الدعوة يجب أن يحتوي على 4 إلى 32 حرفاً أو رقماً باللغة الإنجليزية (مثل SLM-2026)');
  }

  const codeRef = doc(db, 'inviteCodes', codeKey);
  try {
    const existing = await getDoc(codeRef);
    if (existing.exists()) {
      throw new Error(`كود الدعوة (${codeKey}) مستخدم مسبقاً — يرجى اختيار كود آخر أو التوليد التلقائي`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('مستخدم مسبقاً')) {
      throw err;
    }
    // If permission denied on reading an existing code owned by another workspace, it already exists
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('insufficient')) {
      throw new Error(`كود الدعوة (${codeKey}) محجوز مسبقاً — اختر كوداً آخر`);
    }
  }

  const safeMaxUses = Math.max(1, Math.min(500, Math.round(Number(params.maxUses) || 25)));
  const info: CloudInviteCodeInfo = {
    codeKey,
    code: codeKey,
    workspaceId: params.workspaceId,
    workspaceName: (params.workspaceName || 'شركة سليم للنقل').slice(0, 120),
    role: params.role,
    branchScopeId: params.branchScopeId || 'ALL',
    active: true,
    maxUses: safeMaxUses,
    usedCount: 0,
    createdByUid: params.createdByUid,
  };

  try {
    await setDoc(codeRef, {
      ...info,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return info;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `inviteCodes/${codeKey}`);
  }
}

export async function toggleWorkspaceInviteCode(codeKey: string, active: boolean): Promise<void> {
  const path = `inviteCodes/${codeKey}`;
  try {
    await updateDoc(doc(db, 'inviteCodes', codeKey), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWorkspaceInviteCode(codeKey: string): Promise<void> {
  const path = `inviteCodes/${codeKey}`;
  try {
    await deleteDoc(doc(db, 'inviteCodes', codeKey));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function joinWorkspaceByInviteCode(
  user: User,
  rawCode: string
): Promise<{workspace: CloudWorkspaceInfo; member: CloudMemberInfo; alreadyMember: boolean}> {
  const codeKey = normalizeInviteCodeKey(rawCode);
  if (!isValidInviteCodeId(codeKey)) {
    throw new Error('يرجى إدخال كود دعوة صحيح (4 إلى 32 حرفاً/رقماً باللغة الإنجليزية مثل SLM-4829)');
  }
  const email = (user.email || '').trim().toLowerCase();
  if (!email || !user.emailVerified) {
    throw new Error('يجب تسجيل الدخول بحساب Google موثّق للانضمام بكود الدعوة');
  }

  const codeRef = doc(db, 'inviteCodes', codeKey);
  let codeSnap;
  try {
    codeSnap = await getDoc(codeRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `inviteCodes/${codeKey}`);
  }

  if (!codeSnap.exists()) {
    throw new Error(`كود الدعوة (${codeKey}) غير صحيح أو لم يعد موجوداً`);
  }

  const codeData = codeSnap.data() as CloudInviteCodeInfo;
  const workspaceId = codeData.workspaceId;
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', user.uid);
  const wsRef = doc(db, 'workspaces', workspaceId);

  try {
    const existingMember = await getDoc(memberRef);
    if (existingMember.exists()) {
      const wsSnap = await getDoc(wsRef);
      if (wsSnap.exists()) {
        await upsertUserWorkspaceLink(user, workspaceId);
        return {
          workspace: wsSnap.data() as CloudWorkspaceInfo,
          member: existingMember.data() as CloudMemberInfo,
          alreadyMember: true,
        };
      }
    }
  } catch {
    // Not yet a member; proceed to atomic redemption
  }

  if (!codeData.active) {
    throw new Error(`كود الدعوة (${codeKey}) موقوف حالياً من قِبل الإدارة`);
  }
  if (codeData.usedCount >= codeData.maxUses) {
    throw new Error(`انتهى الحد الأقصى لاستخدام كود الدعوة (${codeKey}) — اطلب كوداً جديداً من الإدارة`);
  }

  const displayName = (user.displayName || email.split('@')[0] || 'جهاز فرع').slice(0, 120);
  const newMember: CloudMemberInfo = {
    uid: user.uid,
    workspaceId,
    email,
    displayName,
    role: codeData.role,
    branchScopeId: codeData.branchScopeId || 'ALL',
  };

  try {
    const batch = writeBatch(db);
    batch.set(memberRef, {
      ...newMember,
      joinedViaCode: codeKey,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(codeRef, {
      usedCount: codeData.usedCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `inviteCodes/${codeKey}`);
  }

  let wsSnap;
  let memberSnap;
  try {
    [wsSnap, memberSnap] = await Promise.all([getDoc(wsRef), getDoc(memberRef)]);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`);
  }

  if (!wsSnap.exists() || !memberSnap.exists()) {
    throw new Error('تعذر إكمال الانضمام لمساحة العمل بعد التحقق من الكود');
  }

  await upsertUserWorkspaceLink(user, workspaceId);
  return {
    workspace: wsSnap.data() as CloudWorkspaceInfo,
    member: memberSnap.data() as CloudMemberInfo,
    alreadyMember: false,
  };
}

export async function loadWorkspaceRoster(
  workspaceId: string,
  role: 'owner' | 'admin' | 'member',
  selfMember: CloudMemberInfo
): Promise<{members: CloudMemberInfo[]; invites: CloudInviteInfo[]; inviteCodes: CloudInviteCodeInfo[]}> {
  if (role === 'member') {
    return {members: [selfMember], invites: [], inviteCodes: []};
  }
  const membersPath = `workspaces/${workspaceId}/members`;
  const invitesPath = `workspaces/${workspaceId}/invites`;
  const codesPath = `inviteCodes`;
  try {
    const [mSnap, iSnap, cSnap] = await Promise.all([
      getDocs(query(collection(db, 'workspaces', workspaceId, 'members'), limit(100))),
      getDocs(query(collection(db, 'workspaces', workspaceId, 'invites'), limit(100))),
      getDocs(query(collection(db, 'inviteCodes'), where('workspaceId', '==', workspaceId), limit(50))),
    ]);
    return {
      members: mSnap.docs.map((d) => d.data() as CloudMemberInfo),
      invites: iSnap.docs.map((d) => d.data() as CloudInviteInfo),
      inviteCodes: cSnap.docs.map((d) => d.data() as CloudInviteCodeInfo),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `${membersPath} | ${invitesPath} | ${codesPath}`);
  }
}

interface RecordWriteSpec {
  recordKey: string;
  collection: CollectionName;
  recordId: string;
  deleted: boolean;
  clientUpdatedAt: string;
  payload: Record<string, unknown>;
}

async function writeRecordsInBatches(
  workspaceId: string,
  uid: string,
  specs: RecordWriteSpec[],
  knownCloudKeys: Set<string>
): Promise<void> {
  if (specs.length === 0) return;

  // Resolve existence for keys not yet observed in knownCloudKeys
  const unknownSpecs = specs.filter((s) => !knownCloudKeys.has(s.recordKey));
  const existsMap = new Map<string, boolean>();
  for (const s of specs) {
    if (knownCloudKeys.has(s.recordKey)) existsMap.set(s.recordKey, true);
  }

  // Check unknown keys in parallel chunks of 25
  for (let i = 0; i < unknownSpecs.length; i += 25) {
    const slice = unknownSpecs.slice(i, i + 25);
    await Promise.all(
      slice.map(async (s) => {
        const ref = doc(db, 'workspaces', workspaceId, 'records', s.recordKey);
        try {
          const snap = await getDoc(ref);
          existsMap.set(s.recordKey, snap.exists());
          if (snap.exists()) knownCloudKeys.add(s.recordKey);
        } catch {
          existsMap.set(s.recordKey, false);
        }
      })
    );
  }

  // Commit in chunks of 350 writes per Firestore batch
  for (let i = 0; i < specs.length; i += 350) {
    const chunk = specs.slice(i, i + 350);
    const batch = writeBatch(db);
    for (const s of chunk) {
      const ref = doc(db, 'workspaces', workspaceId, 'records', s.recordKey);
      if (existsMap.get(s.recordKey)) {
        batch.update(ref, {
          deleted: s.deleted,
          clientUpdatedAt: s.clientUpdatedAt,
          updatedByUid: uid,
          updatedAt: serverTimestamp(),
          payload: s.payload,
        });
      } else {
        batch.set(ref, {
          recordKey: s.recordKey,
          workspaceId,
          collection: s.collection,
          recordId: s.recordId,
          deleted: s.deleted,
          clientUpdatedAt: s.clientUpdatedAt,
          ownerId: uid,
          updatedByUid: uid,
          payload: s.payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
      for (const s of chunk) knownCloudKeys.add(s.recordKey);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}/records`);
    }
  }
}

export async function pushQueueItemsToFirestore(
  workspaceId: string,
  uid: string,
  syncQueue: SyncQueueItem[],
  knownCloudKeys: Set<string>
): Promise<number> {
  if (syncQueue.length === 0) return 0;
  const deduped = new Map<string, RecordWriteSpec>();
  for (const item of syncQueue) {
    const recordKey = makeCloudRecordKey(item.collection, item.recordId);
    const clientUpdatedAt =
      (typeof item.payload?.updatedAt === 'string' && item.payload.updatedAt) ||
      item.createdAt ||
      new Date().toISOString();
    deduped.set(recordKey, {
      recordKey,
      collection: item.collection,
      recordId: item.recordId,
      deleted: item.operation === 'delete',
      clientUpdatedAt,
      payload:
        item.operation === 'delete'
          ? {id: item.recordId, deleted: true, updatedAt: clientUpdatedAt}
          : sanitizePayloadForFirestore(item.payload || {id: item.recordId}),
    });
  }
  const specs = Array.from(deduped.values());
  await writeRecordsInBatches(workspaceId, uid, specs, knownCloudKeys);
  return syncQueue.length;
}

export async function pushSnapshotToFirestore(
  workspaceId: string,
  uid: string,
  snapshot: FullAppSnapshot,
  knownCloudKeys: Set<string>,
  options?: {overwriteRemovedWithTombstones?: boolean}
): Promise<void> {
  const cols = snapshotToServerCollections(snapshot);
  const nowIso = new Date().toISOString();
  const specs: RecordWriteSpec[] = [];
  const activeKeys = new Set<string>();

  for (const [colName, items] of Object.entries(cols)) {
    for (const rec of items) {
      const recordKey = makeCloudRecordKey(colName, rec.id);
      activeKeys.add(recordKey);
      const updatedAt = typeof rec.updatedAt === 'string' && rec.updatedAt ? rec.updatedAt : nowIso;
      specs.push({
        recordKey,
        collection: colName as CollectionName,
        recordId: rec.id,
        deleted: false,
        clientUpdatedAt: updatedAt,
        payload: sanitizePayloadForFirestore({...rec, updatedAt}),
      });
    }
  }

  if (options?.overwriteRemovedWithTombstones) {
    for (const existingKey of knownCloudKeys) {
      if (activeKeys.has(existingKey)) continue;
      const firstUnderscore = existingKey.indexOf('_');
      if (firstUnderscore <= 0) continue;
      const col = existingKey.slice(0, firstUnderscore) as CollectionName;
      const recId = existingKey.slice(firstUnderscore + 1);
      specs.push({
        recordKey: existingKey,
        collection: col,
        recordId: recId,
        deleted: true,
        clientUpdatedAt: nowIso,
        payload: {id: recId, deleted: true, updatedAt: nowIso},
      });
    }
  }

  await writeRecordsInBatches(workspaceId, uid, specs, knownCloudKeys);
}

export function docsToRemoteCollections(
  docs: Array<{id: string; data: () => Record<string, unknown>}>,
  knownCloudKeys: Set<string>
): {
  remoteCollections: Record<
    string,
    Array<{id: string; deleted?: boolean; updatedAt?: string; [key: string]: unknown}>
  >;
  recordCount: number;
} {
  const remoteCollections: Record<
    string,
    Array<{id: string; deleted?: boolean; updatedAt?: string; [key: string]: unknown}>
  > = {};

  for (const d of docs) {
    knownCloudKeys.add(d.id);
    const data = d.data();
    const col = typeof data.collection === 'string' ? data.collection : '';
    const recordId = typeof data.recordId === 'string' ? data.recordId : '';
    if (!col || !recordId) continue;

    const deleted = Boolean(data.deleted);
    const updatedAt =
      typeof data.clientUpdatedAt === 'string' && data.clientUpdatedAt
        ? data.clientUpdatedAt
        : new Date().toISOString();
    const payload =
      data.payload && typeof data.payload === 'object'
        ? (data.payload as Record<string, unknown>)
        : {};

    if (!remoteCollections[col]) {
      remoteCollections[col] = [];
    }

    remoteCollections[col].push({
      ...payload,
      id: recordId,
      deleted,
      updatedAt,
    });
  }

  return {remoteCollections, recordCount: docs.length};
}

export async function pullAndMergeFromFirestore(
  workspaceId: string,
  knownCloudKeys: Set<string>
): Promise<{
  changed: boolean;
  snapshot?: FullAppSnapshot;
  recordCount: number;
  lastSyncedAt: string;
}> {
  const path = `workspaces/${workspaceId}/records`;
  try {
    const q = query(
      collection(db, 'workspaces', workspaceId, 'records'),
      where('workspaceId', '==', workspaceId),
      limit(2000)
    );
    const snap = await getDocs(q);
    const {remoteCollections, recordCount} = docsToRemoteCollections(snap.docs, knownCloudKeys);
    const res = await applyRemoteCollectionsToDB(remoteCollections, {
      remoteLastSyncedAt: new Date().toISOString(),
    });
    return {
      changed: res.changed,
      snapshot: res.snapshot,
      recordCount,
      lastSyncedAt: res.lastSyncedAt,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeWorkspaceRecords(
  workspaceId: string,
  knownCloudKeys: Set<string>,
  onMerged: (res: {changed: boolean; snapshot?: FullAppSnapshot; lastSyncedAt: string; recordCount: number}) => void,
  onSyncError: (err: Error) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/records`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'records'),
    where('workspaceId', '==', workspaceId),
    limit(2000)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const {remoteCollections, recordCount} = docsToRemoteCollections(snapshot.docs, knownCloudKeys);
      void applyRemoteCollectionsToDB(remoteCollections, {
        remoteLastSyncedAt: new Date().toISOString(),
      })
        .then((res) => {
          onMerged({
            changed: res.changed,
            snapshot: res.snapshot,
            lastSyncedAt: res.lastSyncedAt,
            recordCount,
          });
        })
        .catch((err) => {
          onSyncError(err instanceof Error ? err : new Error(String(err)));
        });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onSyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
