import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { isValidFirebaseConfig, resolveCloudAdminEmail } from './game/firebaseConfigMath';

export interface CloudUserProviderInfo {
  providerId: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export interface CloudUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  isAnonymous?: boolean;
  tenantId?: string | null;
  providerData?: CloudUserProviderInfo[];
}

export type Unsubscribe = () => void;

const configValid = isValidFirebaseConfig(firebaseConfig);

// Hybrid Dual-Cloud mode:
// - Cloud SQL PostgreSQL (/api/cloud/*) + Express RAM LRU cache handle high-volume 3D meshes, chunks, saves, and leaderboards.
// - Firebase Auth + Firestore (protected by quota circuit breaker) provide identity and secondary cloud mirrors/recovery.
export const FIRESTORE_ENABLED = configValid;
export const CLOUD_BACKEND_ENABLED = configValid;

const DEFAULT_ADMIN_EMAIL = 'legresojoemarie11@gmail.com';
export const CLOUD_ADMIN_EMAIL =
  resolveCloudAdminEmail(
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_CLOUD_ADMIN_EMAIL,
    firebaseConfig?.projectId
  ) || DEFAULT_ADMIN_EMAIL;

export function getCloudAdminEmail(): string {
  return CLOUD_ADMIN_EMAIL;
}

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
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

if (configValid) {
  appInstance = initializeApp(firebaseConfig);
  dbInstance = firebaseConfig.firestoreDatabaseId
    ? getFirestore(appInstance, firebaseConfig.firestoreDatabaseId)
    : getFirestore(appInstance);
  authInstance = getAuth(appInstance);
  googleProviderInstance = new GoogleAuthProvider();
  googleProviderInstance.setCustomParameters({ prompt: 'select_account' });
}

export const app = appInstance;
export const db = dbInstance;
export const auth = authInstance;
export const googleProvider = googleProviderInstance;

export function isFirebaseConfigured(): boolean {
  return Boolean(configValid && app && auth);
}

const DEFAULT_FIRESTORE_CIRCUIT_COOLDOWN_MS = 5 * 60 * 1000;
let firestoreCircuitOpenUntilMs = 0;

export function isFirestoreCircuitOpen(nowMs = Date.now()): boolean {
  return !db || !FIRESTORE_ENABLED || nowMs < firestoreCircuitOpenUntilMs;
}

export function getFirestoreCircuitRemainingMs(nowMs = Date.now()): number {
  return Math.max(0, firestoreCircuitOpenUntilMs - nowMs);
}

export function resetFirestoreCircuitBreaker(): void {
  firestoreCircuitOpenUntilMs = 0;
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (auth) {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }
  }
  return fetch(input, { ...init, headers });
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Cloud Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${(error as { code?: string }).code ?? ''} ${error.message}`.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('exceeded quota') ||
    msg.includes('too many requests') ||
    /\b429\b/.test(msg)
  );
}

export function tripFirestoreCircuitBreaker(
  error?: unknown,
  cooldownMs = DEFAULT_FIRESTORE_CIRCUIT_COOLDOWN_MS,
  nowMs = Date.now()
): boolean {
  if (error !== undefined && !isFirestoreQuotaError(error)) {
    return false;
  }
  firestoreCircuitOpenUntilMs = Math.max(
    firestoreCircuitOpenUntilMs,
    nowMs + Math.max(1000, cooldownMs)
  );
  return true;
}

export function getFirebaseQuotaConsoleUrl(): string {
  return 'https://console.cloud.google.com/';
}

export function formatCloudSyncError(
  error: unknown,
  fallback = 'Cloud sync unavailable — saved locally.'
): string {
  if (!error) return fallback;
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  let rawMessage = error instanceof Error ? error.message : String(error);
  let pathNote = '';
  if (rawMessage.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: unknown; path?: unknown };
      if (typeof parsed.error === 'string' && parsed.error) {
        rawMessage = parsed.error;
      }
      if (typeof parsed.path === 'string' && parsed.path) {
        pathNote = ` (${parsed.path})`;
      }
    } catch {
      // ignore non-JSON message
    }
  }
  const combined = `${rawCode} ${rawMessage}`.toLowerCase();
  if (combined.includes('resource-exhausted') || combined.includes('quota') || combined.includes('429')) {
    return 'Cloud rate limit reached — progress saved locally.';
  }
  if (combined.includes('permission-denied') || combined.includes('insufficient permissions') || combined.includes('403')) {
    return `Cloud permission check failed${pathNote} — progress saved locally.`;
  }
  if (combined.includes('offline') || combined.includes('network') || combined.includes('failed to fetch')) {
    return 'Cloud network unavailable — saved locally.';
  }
  if (combined.includes('popup-closed-by-user') || combined.includes('cancelled-popup-request')) {
    return 'Google Sign-In was closed before completing.';
  }
  return rawMessage ? `${rawMessage}${pathNote}`.slice(0, 180) : fallback;
}

const adminUidCache = new Map<string, boolean>();

function toCloudUser(user: User): CloudUser {
  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    isAnonymous: user.isAnonymous,
    tenantId: user.tenantId,
    providerData: user.providerData.map((p) => ({
      providerId: p.providerId,
      displayName: p.displayName,
      email: p.email,
      photoURL: p.photoURL,
    })),
  };
}

function isBootstrapAdminCandidate(user: CloudUser | null | undefined): boolean {
  if (!user || !user.emailVerified || !user.email || !CLOUD_ADMIN_EMAIL) return false;
  return user.email.trim().toLowerCase() === CLOUD_ADMIN_EMAIL.trim().toLowerCase();
}

export async function ensureAdminRecord(user: CloudUser): Promise<boolean> {
  return refreshCloudAdminStatus(user);
}

export async function refreshCloudAdminStatus(user: CloudUser | null | undefined): Promise<boolean> {
  if (!user?.uid || !isFirebaseConfigured()) return false;
  try {
    const res = await authFetch('/api/cloud/admin/status');
    if (!res.ok) {
      const fallback = isBootstrapAdminCandidate(user);
      adminUidCache.set(user.uid, fallback);
      return fallback;
    }
    const data = (await res.json().catch(() => ({}))) as { isAdmin?: boolean };
    const isAdmin = Boolean(data.isAdmin) || isBootstrapAdminCandidate(user);
    adminUidCache.set(user.uid, isAdmin);
    return isAdmin;
  } catch {
    const fallback = isBootstrapAdminCandidate(user);
    adminUidCache.set(user.uid, fallback);
    return fallback;
  }
}

export function isCloudAdminUser(user: CloudUser | null | undefined): boolean {
  if (!user?.uid) return false;
  if (adminUidCache.get(user.uid) === true) return true;
  return isBootstrapAdminCandidate(user);
}

export async function signInWithGooglePopup(): Promise<CloudUser> {
  if (!auth || !googleProvider) {
    throw new Error('Google Sign-In is not configured.');
  }
  const cred = await signInWithPopup(auth, googleProvider);
  const cloudUser = toCloudUser(cred.user);
  await refreshCloudAdminStatus(cloudUser).catch(() => false);
  return cloudUser;
}

export async function signOutCloud(): Promise<void> {
  adminUidCache.clear();
  if (!auth) return;
  await signOut(auth);
}

export function subscribeCloudAuth(callback: (user: CloudUser | null) => void): Unsubscribe {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    callback(user ? toCloudUser(user) : null);
  });
}
