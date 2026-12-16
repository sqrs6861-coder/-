import {readFileSync} from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {collection, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch} from 'firebase/firestore';
import {afterAll, beforeAll, beforeEach, describe, it} from 'vitest';

let testEnv: RulesTestEnvironment;

const WS_ID = 'ws_salim_main';
const OWNER_UID = 'owner_uid_1';
const OWNER_EMAIL = 'sqrs6861@gmail.com';
const MEMBER_UID = 'branch_uid_2';
const MEMBER_EMAIL = 'branch.aden@gmail.com';
const MEMBER_EMAIL_KEY = 'branch_aden_gmail_com';
const OUTSIDER_UID = 'outsider_uid_9';

describe('Salim Transport Firestore Security Rules — Dirty Dozen', () => {
  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: 'salim-transport-rules-test',
      firestore: {
        rules: readFileSync('firestore.rules', 'utf8'),
      },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'workspaces', WS_ID), {
        workspaceId: WS_ID,
        name: 'سليم للنقل — مأرب',
        ownerId: OWNER_UID,
        ownerEmail: OWNER_EMAIL,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'workspaces', WS_ID, 'members', OWNER_UID), {
        uid: OWNER_UID,
        workspaceId: WS_ID,
        email: OWNER_EMAIL,
        displayName: 'الإدارة العامة',
        role: 'owner',
        branchScopeId: 'ALL',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'workspaces', WS_ID, 'members', MEMBER_UID), {
        uid: MEMBER_UID,
        workspaceId: WS_ID,
        email: MEMBER_EMAIL,
        displayName: 'فرع عدن',
        role: 'member',
        branchScopeId: 'BR-ADN',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'workspaces', WS_ID, 'invites', MEMBER_EMAIL_KEY), {
        emailKey: MEMBER_EMAIL_KEY,
        email: MEMBER_EMAIL,
        workspaceId: WS_ID,
        role: 'member',
        branchScopeId: 'BR-ADN',
        invitedByUid: OWNER_UID,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'workspaces', WS_ID, 'records', 'trips_trp_1'), {
        recordKey: 'trips_trp_1',
        workspaceId: WS_ID,
        collection: 'trips',
        recordId: 'trp_1',
        deleted: false,
        clientUpdatedAt: '2026-12-16T00:00:00Z',
        ownerId: OWNER_UID,
        updatedByUid: OWNER_UID,
        payload: {id: 'trp_1', tripNumber: 'TRP-001'},
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });
  });

  it('1. Rejects unverified email claiming admin email', async () => {
    const db = testEnv.authenticatedContext('spoof_uid', {email: OWNER_EMAIL, email_verified: false}).firestore();
    await assertFails(getDoc(doc(db, 'workspaces', WS_ID)));
  });

  it('2. Rejects orphan workspace creation without atomic member doc', async () => {
    const db = testEnv.authenticatedContext(OUTSIDER_UID, {email: 'o@test.com', email_verified: true}).firestore();
    await assertFails(
      setDoc(doc(db, 'workspaces', 'ws_orphan'), {
        workspaceId: 'ws_orphan',
        name: 'Orphan',
        ownerId: OUTSIDER_UID,
        ownerEmail: 'o@test.com',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('3. Rejects invited member self-escalating to owner on join', async () => {
    const db = testEnv.authenticatedContext('new_member_uid', {email: MEMBER_EMAIL, email_verified: true}).firestore();
    await assertFails(
      setDoc(doc(db, 'workspaces', WS_ID, 'members', 'new_member_uid'), {
        uid: 'new_member_uid',
        workspaceId: WS_ID,
        email: MEMBER_EMAIL,
        displayName: 'Escalator',
        role: 'owner',
        branchScopeId: 'ALL',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('4. Rejects shadow ghost field on workspace record creation', async () => {
    const db = testEnv.authenticatedContext(MEMBER_UID, {email: MEMBER_EMAIL, email_verified: true}).firestore();
    await assertFails(
      setDoc(doc(db, 'workspaces', WS_ID, 'records', 'trips_shadow'), {
        recordKey: 'trips_shadow',
        workspaceId: WS_ID,
        collection: 'trips',
        recordId: 'shadow',
        deleted: false,
        clientUpdatedAt: '2026-12-16T00:00:00Z',
        ownerId: MEMBER_UID,
        updatedByUid: MEMBER_UID,
        payload: {id: 'shadow'},
        ghostField: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('5. Rejects oversized or invalid characters in document ID', async () => {
    const db = testEnv.authenticatedContext(MEMBER_UID, {email: MEMBER_EMAIL, email_verified: true}).firestore();
    const badId = 'bad@id!'.repeat(30);
    await assertFails(
      setDoc(doc(db, 'workspaces', WS_ID, 'records', badId), {
        recordKey: badId,
        workspaceId: WS_ID,
        collection: 'trips',
        recordId: 'x',
        deleted: false,
        clientUpdatedAt: '2026-12-16T00:00:00Z',
        ownerId: MEMBER_UID,
        updatedByUid: MEMBER_UID,
        payload: {id: 'x'},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('6. Rejects client-forged timestamp instead of serverTimestamp', async () => {
    const db = testEnv.authenticatedContext(MEMBER_UID, {email: MEMBER_EMAIL, email_verified: true}).firestore();
    await assertFails(
      setDoc(doc(db, 'workspaces', WS_ID, 'records', 'trips_forged_time'), {
        recordKey: 'trips_forged_time',
        workspaceId: WS_ID,
        collection: 'trips',
        recordId: 'forged',
        deleted: false,
        clientUpdatedAt: '2026-12-16T00:00:00Z',
        ownerId: MEMBER_UID,
        updatedByUid: MEMBER_UID,
        payload: {id: 'forged'},
        createdAt: new Date('2020-01-01T00:00:00Z'),
        updatedAt: new Date('2020-01-01T00:00:00Z'),
      })
    );
  });

  it('7. Rejects identity spoofing via mismatched ownerId on create', async () => {
    const db = testEnv.authenticatedContext(MEMBER_UID, {email: MEMBER_EMAIL, email_verified: true}).firestore();
    await assertFails(
      setDoc(doc(db, 'workspaces', WS_ID, 'records', 'trips_spoof_owner'), {
        recordKey: 'trips_spoof_owner',
        workspaceId: WS_ID,
        collection: 'trips',
        recordId: 'spoof',
        deleted: false,
        clientUpdatedAt: '2026-12-16T00:00:00Z',
        ownerId: OWNER_UID,
        updatedByUid: MEMBER_UID,
        payload: {id: 'spoof'},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('8. Rejects modifying immutable ownerId on record update', async () => {
    const db = testEnv.authenticatedContext(MEMBER_UID, {email: MEMBER_EMAIL, email_verified: true}).firestore();
    await assertFails(
      updateDoc(doc(db, 'workspaces', WS_ID, 'records', 'trips_trp_1'), {
        ownerId: MEMBER_UID,
        updatedByUid: MEMBER_UID,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('9. Rejects regular member elevating own role on update', async () => {
    const db = testEnv.authenticatedContext(MEMBER_UID, {email: MEMBER_EMAIL, email_verified: true}).firestore();
    await assertFails(
      updateDoc(doc(db, 'workspaces', WS_ID, 'members', MEMBER_UID), {
        role: 'owner',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('10. Rejects listing emailDirectory PII collection', async () => {
    const db = testEnv.authenticatedContext(OWNER_UID, {email: OWNER_EMAIL, email_verified: true}).firestore();
    await assertFails(getDocs(collection(db, 'emailDirectory')));
  });

  it('11. Rejects non-member listing workspace records', async () => {
    const db = testEnv.authenticatedContext(OUTSIDER_UID, {email: 'outsider@test.com', email_verified: true}).firestore();
    await assertFails(getDocs(collection(db, 'workspaces', WS_ID, 'records')));
  });

  it('12. Rejects oversized or invalid joinedWorkspaceIds array on userWorkspaces', async () => {
    const db = testEnv.authenticatedContext(OUTSIDER_UID, {email: 'outsider@test.com', email_verified: true}).firestore();
    await assertFails(
      setDoc(doc(db, 'userWorkspaces', OUTSIDER_UID), {
        uid: OUTSIDER_UID,
        activeWorkspaceId: WS_ID,
        joinedWorkspaceIds: Array.from({length: 12}, (_, i) => `ws_${i}`),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Allows valid atomic workspace creation & authorized member sync write', async () => {
    const db = testEnv.authenticatedContext(OUTSIDER_UID, {email: 'valid@test.com', email_verified: true}).firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', 'ws_valid_2'), {
      workspaceId: 'ws_valid_2',
      name: 'Valid Workspace',
      ownerId: OUTSIDER_UID,
      ownerEmail: 'valid@test.com',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', 'ws_valid_2', 'members', OUTSIDER_UID), {
      uid: OUTSIDER_UID,
      workspaceId: 'ws_valid_2',
      email: 'valid@test.com',
      displayName: 'Admin',
      role: 'owner',
      branchScopeId: 'ALL',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('13. Rejects invite code listing by outsider & allows valid atomic invite code redemption', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, 'inviteCodes', 'SLM-4829'), {
        codeKey: 'SLM-4829',
        code: 'SLM-4829',
        workspaceId: WS_ID,
        workspaceName: 'سليم للنقل',
        role: 'member',
        branchScopeId: 'BR-ADN',
        active: true,
        maxUses: 5,
        usedCount: 0,
        createdByUid: OWNER_UID,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });

    const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID, {email: 'branch2@test.com', email_verified: true}).firestore();
    await assertFails(getDocs(collection(outsiderDb, 'inviteCodes')));

    // Reject role escalation when redeeming member invite code
    const badBatch = writeBatch(outsiderDb);
    badBatch.set(doc(outsiderDb, 'workspaces', WS_ID, 'members', OUTSIDER_UID), {
      uid: OUTSIDER_UID,
      workspaceId: WS_ID,
      email: 'branch2@test.com',
      displayName: 'Branch 2',
      role: 'admin',
      branchScopeId: 'BR-ADN',
      joinedViaCode: 'SLM-4829',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    badBatch.update(doc(outsiderDb, 'inviteCodes', 'SLM-4829'), {
      usedCount: 1,
      updatedAt: serverTimestamp(),
    });
    await assertFails(badBatch.commit());

    // Succeed on valid atomic member creation + invite code increment
    const okBatch = writeBatch(outsiderDb);
    okBatch.set(doc(outsiderDb, 'workspaces', WS_ID, 'members', OUTSIDER_UID), {
      uid: OUTSIDER_UID,
      workspaceId: WS_ID,
      email: 'branch2@test.com',
      displayName: 'Branch 2',
      role: 'member',
      branchScopeId: 'BR-ADN',
      joinedViaCode: 'SLM-4829',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    okBatch.update(doc(outsiderDb, 'inviteCodes', 'SLM-4829'), {
      usedCount: 1,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(okBatch.commit());
  });
});
