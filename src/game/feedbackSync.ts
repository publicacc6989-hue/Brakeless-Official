import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  db,
  isFirestoreCircuitOpen,
  tripFirestoreCircuitBreaker,
  type CloudUser,
} from '../firebase';
import {
  FEEDBACK_LIMITS,
  isValidFeedbackId,
  normalizeFeedbackReport,
  normalizeFeedbackStatus,
  sanitizeFeedbackText,
  validateAndNormalizeFeedbackInput,
  type FeedbackReport,
  type FeedbackReportInput,
  type FeedbackStatus,
} from './feedbackTypes';

function toIsoTimestamp(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof value === 'string' && value) return value;
  return new Date().toISOString();
}

export async function submitFeedbackToFirestore(
  user: CloudUser,
  reportId: string,
  rawInput: FeedbackReportInput
): Promise<boolean> {
  if (!db || isFirestoreCircuitOpen() || !user?.uid || user.emailVerified === false) {
    return false;
  }
  if (!isValidFeedbackId(reportId)) return false;
  const validated = validateAndNormalizeFeedbackInput(rawInput);
  if (!validated.ok) return false;

  try {
    await setDoc(doc(db, 'feedback', reportId), {
      ownerUid: user.uid,
      type: validated.input.type,
      status: 'open',
      title: validated.input.title,
      description: validated.input.description,
      reporterName: validated.input.reporterName,
      mapId: validated.input.mapId,
      appVersion: validated.input.appVersion,
      deviceInfo: validated.input.deviceInfo,
      devNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    tripFirestoreCircuitBreaker(error);
    return false;
  }
}

export async function loadFeedbackFromFirestore(maxItems = 100): Promise<FeedbackReport[]> {
  if (!db || isFirestoreCircuitOpen()) return [];
  try {
    const q = query(
      collection(db, 'feedback'),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(200, Math.round(maxItems))))
    );
    const snap = await getDocs(q);
    const out: FeedbackReport[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      const normalized = normalizeFeedbackReport(
        {
          id: d.id,
          ...data,
          createdAt: toIsoTimestamp(data.createdAt),
          updatedAt: toIsoTimestamp(data.updatedAt),
        },
        'cloud'
      );
      if (normalized) out.push(normalized);
    }
    return out;
  } catch (error) {
    tripFirestoreCircuitBreaker(error);
    return [];
  }
}

export async function updateFeedbackInFirestore(
  reportId: string,
  patch: { status: FeedbackStatus; devNote: string }
): Promise<boolean> {
  if (!db || isFirestoreCircuitOpen() || !isValidFeedbackId(reportId)) return false;
  try {
    await updateDoc(doc(db, 'feedback', reportId), {
      status: normalizeFeedbackStatus(patch.status),
      devNote: sanitizeFeedbackText(patch.devNote, FEEDBACK_LIMITS.maxDevNoteLen),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    tripFirestoreCircuitBreaker(error);
    return false;
  }
}

export async function deleteFeedbackInFirestore(reportId: string): Promise<boolean> {
  if (!db || isFirestoreCircuitOpen() || !isValidFeedbackId(reportId)) return false;
  try {
    await deleteDoc(doc(db, 'feedback', reportId));
    return true;
  } catch (error) {
    tripFirestoreCircuitBreaker(error);
    return false;
  }
}
