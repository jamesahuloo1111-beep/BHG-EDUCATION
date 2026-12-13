import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, toFirestoreSafeId } from '../firebase';
import type {
  ClassroomChatMessage,
  ClassroomMaterial,
  PublicUser,
  VirtualClassroom,
} from '../types/lms';

export async function ensureFirestoreUserProfile(bhgUser: PublicUser | null): Promise<void> {
  if (!auth || !db) return;
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !bhgUser) return;
  const uid = fbUser.uid;
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (bhgUser.name || fbUser.displayName || 'BHG Member').slice(0, 120),
        email: (fbUser.email || bhgUser.email || 'user@bhgeducationconsult.online').slice(0, 160),
        role: 'student',
        bhgUserId: toFirestoreSafeId(bhgUser.id),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: (bhgUser.name || fbUser.displayName || 'BHG Member').slice(0, 120),
        bhgUserId: toFirestoreSafeId(bhgUser.id),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function syncClassroomToFirestore(
  classroom: VirtualClassroom,
  bhgUser: PublicUser | null
): Promise<boolean> {
  if (!auth || !db) return false;
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !bhgUser) return false;
  const isStaffHost =
    bhgUser.role === 'admin' ||
    bhgUser.role === 'instructor' ||
    classroom.createdByUserId === bhgUser.id ||
    (Array.isArray(classroom.assignedTeacherIds) && classroom.assignedTeacherIds.includes(bhgUser.id));
  if (!isStaffHost) return false;

  const cid = toFirestoreSafeId(classroom.id);
  const classroomRef = doc(db, 'classrooms', cid);

  try {
    const snap = await getDoc(classroomRef);
    const safeTitle = String(classroom.topic || classroom.subjectName || 'Live Lesson').slice(0, 180);
    const safeSubject = String(classroom.subjectName || 'General').slice(0, 100);
    const safeScheduledAt = String(classroom.startTimeIso || '').slice(0, 64);
    if (!snap.exists()) {
      await setDoc(classroomRef, {
        classroomId: cid,
        title: safeTitle,
        subjectName: safeSubject,
        level: classroom.level,
        hostUid: fbUser.uid,
        hostName: (bhgUser.name || fbUser.displayName || 'BHG Faculty').slice(0, 120),
        status: 'scheduled',
        maxParticipants: Math.min(100, Math.max(2, classroom.maxParticipants || 100)),
        scheduledAt: safeScheduledAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (classroom.status !== 'scheduled') {
        await updateDoc(classroomRef, {
          status: classroom.status,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const existingData = snap.data();
      if (existingData?.status !== 'ended' && (existingData?.hostUid === fbUser.uid || bhgUser.role === 'admin')) {
        await updateDoc(classroomRef, {
          status: classroom.status,
          title: safeTitle,
          scheduledAt: safeScheduledAt,
          updatedAt: serverTimestamp(),
        });
      }
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classrooms/${cid}`);
  }
}

export async function ensureFirestoreClassroomRosterMember(
  classroom: VirtualClassroom,
  bhgUser: PublicUser | null
): Promise<boolean> {
  if (!auth || !db) return false;
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !bhgUser) return false;
  if (classroom.status === 'ended') return false;

  const cid = toFirestoreSafeId(classroom.id);
  const uid = fbUser.uid;
  const classroomRef = doc(db, 'classrooms', cid);
  const rosterRef = doc(db, 'classrooms', cid, 'roster', uid);

  try {
    await ensureFirestoreUserProfile(bhgUser);
    const classroomSnap = await getDoc(classroomRef);
    if (!classroomSnap.exists()) {
      return false;
    }

    const rosterSnap = await getDoc(rosterRef);
    const isHost =
      bhgUser.role === 'admin' ||
      bhgUser.role === 'instructor' ||
      classroom.createdByUserId === bhgUser.id ||
      (Array.isArray(classroom.assignedTeacherIds) && classroom.assignedTeacherIds.includes(bhgUser.id));
    const displayName = (bhgUser.name || fbUser.displayName || 'BHG Participant').slice(0, 120);

    if (!rosterSnap.exists()) {
      await setDoc(rosterRef, {
        uid,
        classroomId: cid,
        displayName,
        role: isHost ? (bhgUser.role === 'admin' ? 'admin' : 'instructor') : 'student',
        handRaised: false,
        canSpeak: true,
        mutedByHost: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = rosterSnap.data();
      if (existingData?.displayName !== displayName) {
        await updateDoc(rosterRef, {
          displayName,
          updatedAt: serverTimestamp(),
        });
      }
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classrooms/${cid}/roster/${uid}`);
  }
}

export async function syncMaterialToFirestore(
  classroomId: string,
  material: ClassroomMaterial,
  bhgUser: PublicUser | null
): Promise<void> {
  if (!auth || !db) return;
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !bhgUser) return;
  const cid = toFirestoreSafeId(classroomId);
  const mid = toFirestoreSafeId(material.id);
  const matRef = doc(db, 'classrooms', cid, 'materials', mid);
  try {
    const snap = await getDoc(matRef);
    if (!snap.exists()) {
      await setDoc(matRef, {
        materialId: mid,
        classroomId: cid,
        title: material.title.slice(0, 180),
        kind: material.kind,
        summary: (material.description || material.fileName || material.title).slice(0, 2000),
        authorUid: fbUser.uid,
        authorName: (material.uploadedByName || bhgUser.name).slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classrooms/${cid}/materials/${mid}`);
  }
}

export async function syncMessageToFirestore(
  classroomId: string,
  message: ClassroomChatMessage,
  bhgUser: PublicUser | null
): Promise<void> {
  if (!auth || !db) return;
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !bhgUser) return;
  const cid = toFirestoreSafeId(classroomId);
  const msgId = toFirestoreSafeId(message.id);
  const msgRef = doc(db, 'classrooms', cid, 'messages', msgId);
  const allowedKind: ClassroomChatMessage['kind'] =
    message.kind === 'question' || message.kind === 'hand_raise' || message.kind === 'announcement'
      ? message.kind
      : 'message';
  try {
    const snap = await getDoc(msgRef);
    if (!snap.exists()) {
      await setDoc(msgRef, {
        messageId: msgId,
        classroomId: cid,
        senderUid: fbUser.uid,
        senderName: (message.userName || bhgUser.name).slice(0, 120),
        senderRole: message.userRole,
        kind: allowedKind,
        text: message.text.slice(0, 1000),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classrooms/${cid}/messages/${msgId}`);
  }
}

export function subscribeFirestoreClassroomMessages(
  classroomId: string,
  onMessages: (items: Array<{ id: string; senderName: string; senderRole: string; kind: string; text: string }>) => void
): Unsubscribe | null {
  if (!auth || !db) return null;
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return null;
  const cid = toFirestoreSafeId(classroomId);
  const q = query(collection(db, 'classrooms', cid, 'messages'), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.messageId || d.id),
          senderName: String(data.senderName || 'Participant'),
          senderRole: String(data.senderRole || 'student'),
          kind: String(data.kind || 'message'),
          text: String(data.text || ''),
        };
      });
      onMessages(items);
    },
    (error) => {
      // Classroom member check may prevent Firestore direct read if host hasn't synced roster yet; log quietly
      console.warn('Firestore classroom messages listener notice:', error.message);
    }
  );
}
