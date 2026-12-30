import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type User,
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface OrderRecordDoc {
  id: string;
  ownerId: string;
  paymentRef: string;
  paymentMode: 'live' | 'sandbox';
  paymentMethod: 'upi' | 'card' | 'netbanking' | 'razorpay';
  paymentStatus: 'paid' | 'test_paid';
  totalInr: number;
  itemCount: number;
  itemsSummary: string;
  shippingName: string;
  shippingCity: string;
  shippingPincode: string;
  createdAt?: Timestamp;
}

function sanitizeSafeHttpsUrl(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().slice(0, 512);
  return trimmed.startsWith('https://') ? trimmed : '';
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email.split('@')[0] || 'Customer')
    .trim()
    .slice(0, 80);
  const email = user.email.trim().slice(0, 160);
  const photoURL = sanitizeSafeHttpsUrl(user.photoURL);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          displayName,
          email,
          ...(photoURL ? { photoURL } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveOrderReceipt(
  user: User,
  payload: Omit<OrderRecordDoc, 'id' | 'ownerId' | 'createdAt'>
): Promise<string | null> {
  if (!user.emailVerified) return null;
  await ensureUserProfile(user);

  const safeOrderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const docPath = `users/${user.uid}/orders/${safeOrderId}`;
  const orderRef = doc(db, 'users', user.uid, 'orders', safeOrderId);

  try {
    await setDoc(orderRef, {
      ownerId: user.uid,
      paymentRef: payload.paymentRef.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128),
      paymentMode: payload.paymentMode,
      paymentMethod: payload.paymentMethod,
      paymentStatus: payload.paymentStatus,
      totalInr: Math.min(50000, Math.max(499, Math.round(payload.totalInr))),
      itemCount: Math.min(50, Math.max(1, Math.round(payload.itemCount))),
      itemsSummary: payload.itemsSummary.trim().slice(0, 300),
      shippingName: payload.shippingName.trim().slice(0, 100),
      shippingCity: payload.shippingCity.trim().slice(0, 80),
      shippingPincode: payload.shippingPincode.trim().slice(0, 6),
      createdAt: serverTimestamp(),
    });
    return safeOrderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function fetchUserOrders(user: User): Promise<OrderRecordDoc[]> {
  if (!user.emailVerified) return [];
  const colPath = `users/${user.uid}/orders`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'orders'),
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<OrderRecordDoc, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function recordFirestoreAuditLog(
  user: User,
  action: string,
  target: string,
  detail: string
): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  const logId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const docPath = `adminAuditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'adminAuditLogs', logId), {
      actorUid: user.uid,
      actorEmail: user.email.trim().slice(0, 160),
      action: action.trim().slice(0, 64),
      target: target.trim().slice(0, 128),
      detail: detail.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}
