import {
  collection, doc, getDocFromServer, serverTimestamp, setDoc,
  updateDoc, writeBatch, type DocumentReference, type Timestamp,
} from 'firebase/firestore';

export type AdminInvitation = {
  schoolName: string;
  kind: 'join' | 'transfer';
  invitedBy: string;
  email: string;
  targetUid: string;
  status: 'pending' | 'accepted' | 'revoked';
  createdAt: Timestamp;
  resolvedBy?: string;
  resolvedAt?: Timestamp;
};

export function inviteLink(schoolId: string, inviteId: string) {
  const url = new URL('/admin', window.location.origin);
  url.searchParams.set('school', schoolId);
  url.hash = 'admin-invite=' + inviteId;
  return url.href;
}

export function invitationFromUrl() {
  if (typeof window === 'undefined') return undefined;
  return /^#admin-invite=([A-Za-z0-9]{20})$/.exec(window.location.hash)?.[1];
}

export async function inviteAdministrator(
  school: DocumentReference, uid: string, email: string, targetUid = '',
) {
  const ref = doc(collection(school, 'adminInvites'));
  const schoolName: unknown = (await getDocFromServer(school)).data()?.name;
  if (typeof schoolName !== 'string') throw new Error('School unavailable.');
  await setDoc(ref, {
    schoolName, invitedBy: uid, email: email.trim().toLowerCase(), targetUid,
    kind: targetUid ? 'transfer' : 'join',
    createdAt: serverTimestamp(), status: 'pending',
  });
  return ref;
}

export function revokeInvitation(invite: DocumentReference, uid: string) {
  return updateDoc(invite, {status:'revoked',resolvedAt:serverTimestamp(),resolvedBy:uid});
}

export function disableAdministrator(school: DocumentReference, uid: string, targetUid: string) {
  return updateDoc(doc(school, 'members', targetUid), {
    active:false, disabledBy:uid, disabledAt:serverTimestamp(),
  });
}

export async function readInvitation(school: DocumentReference, id: string) {
  const snapshot = await getDocFromServer(doc(school, 'adminInvites', id));
  if (!snapshot.exists()) throw new Error('Invitation unavailable.');
  return snapshot.data() as AdminInvitation;
}

/** The rules require both the one-time decision and the matching change.
 * Refuse to queue authority changes when the server cannot be reached.
 */
export async function acceptInvitation(school: DocumentReference, id: string, uid: string) {
  const {kind, email} = await readInvitation(school,id);
  const db=school.firestore;
  const batch=writeBatch(db);
  batch.update(doc(school,'adminInvites',id), {
    status:'accepted',resolvedBy:uid,resolvedAt:serverTimestamp(),
  });
  if(kind==='transfer'){
    batch.update(school,{ownerUid:uid,ownerSince:serverTimestamp(),handoverId:id});
  }else{
    batch.set(doc(school,'members',uid), {
      role:'ADMIN',active:true,adminEmail:email,inviteId:id,joinedAt:serverTimestamp(),
    }, {merge:true});
  }
  const index=doc(db,'users',uid,'adminSchools',school.id);
  if(!(await getDocFromServer(index)).exists())batch.set(index,{});
  await batch.commit();
}
