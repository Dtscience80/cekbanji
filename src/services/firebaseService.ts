import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  where,
  type Firestore,
  type Timestamp,
} from "firebase/firestore";
import {
  FIREBASE_REFERENCE_ID,
  firebaseConfig,
  isFirebaseConfigured,
} from "../config/firebaseConfig";
import type {
  CameraReportRecord,
  IspuCategory,
  RiskLevel,
} from "../types/flood";

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;
let cachedAuth: Auth | null = null;

function ensureFirebase(): { app: FirebaseApp; db: Firestore; auth: Auth } | null {
  if (!isFirebaseConfigured()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  if (!cachedDb) {
    // Wajib menyertakan firestoreDatabaseId eksplisit untuk database Enterprise Edition
    cachedDb = getFirestore(cachedApp, firebaseConfig.firestoreDatabaseId);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  return { app: cachedApp, db: cachedDb, auth: cachedAuth };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const auth = cachedAuth;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isSafePhotoSrc(rawUrl: string | undefined | null): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawUrl)) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export async function testConnection(): Promise<void> {
  const instance = ensureFirebase();
  if (!instance) return;
  try {
    await getDocFromServer(doc(instance.db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
    // Abaikan permission-denied pada dokumen test/connection karena default-deny aktif
  }
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  const instance = ensureFirebase();
  if (!instance) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(instance.auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const instance = ensureFirebase();
  if (!instance) {
    throw new Error("Konfigurasi Firebase belum lengkap.");
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(instance.auth, provider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  const instance = ensureFirebase();
  if (!instance) return;
  await signOut(instance.auth);
}

export interface SaveCameraReportInput {
  locationName: string;
  lat: number;
  lon: number;
  inaRiskLabel: string;
  inaRiskLevel: RiskLevel;
  inaRiskRaw?: string;
  ispuValue: number;
  ispuCategory: IspuCategory;
  pm25: number;
  photoUrl: string;
  note?: string;
  capturedAt: string;
}

const VALID_RISK_LEVELS = new Set<RiskLevel>([
  "safe",
  "low",
  "medium",
  "high",
  "unavailable",
]);

const VALID_ISPU_CATEGORIES = new Set<IspuCategory>([
  "Baik",
  "Sedang",
  "Tidak Sehat",
  "Sangat Tidak Sehat",
  "Berbahaya",
  "Tidak Tersedia",
]);

export async function saveCameraReport(
  input: SaveCameraReportInput
): Promise<CameraReportRecord> {
  const instance = ensureFirebase();
  if (!instance) {
    throw new Error("Konfigurasi Firebase belum tersedia.");
  }
  const user = instance.auth.currentUser;
  if (!user) {
    throw new Error("Silakan masuk dengan akun Google terlebih dahulu untuk menyimpan laporan.");
  }
  if (!user.emailVerified) {
    throw new Error("Akun Google Anda belum terverifikasi email.");
  }

  if (!isSafePhotoSrc(input.photoUrl) || input.photoUrl.length > 240000) {
    throw new Error("Ukuran atau format foto laporan tidak valid (maks. 240 KB terkompresi).");
  }

  const locationName = (input.locationName || "Lokasi Tanpa Nama").trim().slice(0, 240);
  const inaRiskLabel = (input.inaRiskLabel || "Tidak Tersedia").trim().slice(0, 120);
  const inaRiskLevel: RiskLevel = VALID_RISK_LEVELS.has(input.inaRiskLevel)
    ? input.inaRiskLevel
    : "unavailable";
  const ispuCategory: IspuCategory = VALID_ISPU_CATEGORIES.has(input.ispuCategory)
    ? input.ispuCategory
    : "Tidak Tersedia";
  const lat = Math.min(90, Math.max(-90, Number(input.lat) || 0));
  const lon = Math.min(180, Math.max(-180, Number(input.lon) || 0));
  const ispuValue = Math.min(1000, Math.max(0, Math.round(Number(input.ispuValue) || 0)));
  const pm25 = Math.min(5000, Math.max(0, Number((Number(input.pm25) || 0).toFixed(1))));
  const capturedAt = (input.capturedAt || new Date().toISOString()).slice(0, 40);

  const payload: Record<string, unknown> = {
    ownerId: user.uid,
    referenceId: FIREBASE_REFERENCE_ID,
    locationName,
    lat,
    lon,
    inaRiskLabel,
    inaRiskLevel,
    ispuValue,
    ispuCategory,
    pm25,
    photoUrl: input.photoUrl,
    capturedAt,
    createdAt: serverTimestamp(),
  };

  if (input.inaRiskRaw && input.inaRiskRaw.trim()) {
    payload.inaRiskRaw = input.inaRiskRaw.trim().slice(0, 40);
  }
  if (input.note && input.note.trim()) {
    payload.note = input.note.trim().slice(0, 400);
  }

  try {
    const colRef = collection(instance.db, "cameraReports");
    const createdRef = await addDoc(colRef, payload);
    return {
      id: createdRef.id,
      ownerId: user.uid,
      referenceId: FIREBASE_REFERENCE_ID,
      locationName,
      lat,
      lon,
      inaRiskLabel,
      inaRiskLevel,
      inaRiskRaw: payload.inaRiskRaw as string | undefined,
      ispuValue,
      ispuCategory,
      pm25,
      photoUrl: input.photoUrl,
      note: payload.note as string | undefined,
      capturedAt,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, "cameraReports");
  }
}

export async function listMyCameraReports(): Promise<CameraReportRecord[]> {
  const instance = ensureFirebase();
  if (!instance || !instance.auth.currentUser) {
    return [];
  }
  const uid = instance.auth.currentUser.uid;
  try {
    const q = query(
      collection(instance.db, "cameraReports"),
      where("ownerId", "==", uid),
      limit(30)
    );
    const snapshot = await getDocs(q);
    const records: CameraReportRecord[] = [];
    snapshot.forEach((snap) => {
      const data = snap.data() as Record<string, unknown>;
      const rawCreatedAt = data.createdAt as Timestamp | string | undefined;
      let createdAtIso: string | undefined;
      if (rawCreatedAt && typeof rawCreatedAt === "object" && "toDate" in rawCreatedAt) {
        try {
          createdAtIso = rawCreatedAt.toDate().toISOString();
        } catch {
          createdAtIso = undefined;
        }
      } else if (typeof rawCreatedAt === "string") {
        createdAtIso = rawCreatedAt;
      }

      const photoUrl = typeof data.photoUrl === "string" ? data.photoUrl : "";
      if (!isSafePhotoSrc(photoUrl)) return;

      records.push({
        id: snap.id,
        ownerId: String(data.ownerId ?? ""),
        referenceId: String(data.referenceId ?? FIREBASE_REFERENCE_ID),
        locationName: String(data.locationName ?? "Lokasi"),
        lat: Number(data.lat ?? 0),
        lon: Number(data.lon ?? 0),
        inaRiskLabel: String(data.inaRiskLabel ?? "Tidak Tersedia"),
        inaRiskLevel: VALID_RISK_LEVELS.has(data.inaRiskLevel as RiskLevel)
          ? (data.inaRiskLevel as RiskLevel)
          : "unavailable",
        inaRiskRaw: typeof data.inaRiskRaw === "string" ? data.inaRiskRaw : undefined,
        ispuValue: Number(data.ispuValue ?? 0),
        ispuCategory: VALID_ISPU_CATEGORIES.has(data.ispuCategory as IspuCategory)
          ? (data.ispuCategory as IspuCategory)
          : "Tidak Tersedia",
        pm25: Number(data.pm25 ?? 0),
        photoUrl,
        note: typeof data.note === "string" ? data.note : undefined,
        capturedAt: String(data.capturedAt ?? createdAtIso ?? new Date().toISOString()),
        createdAt: createdAtIso,
      });
    });

    // Urutkan terbaru di atas di sisi klien untuk menghindari keharusan membuat composite index
    records.sort((a, b) => {
      const ta = Date.parse(a.capturedAt || a.createdAt || "") || 0;
      const tb = Date.parse(b.capturedAt || b.createdAt || "") || 0;
      return tb - ta;
    });

    return records;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "cameraReports");
  }
}

export async function deleteCameraReport(reportId: string): Promise<void> {
  const instance = ensureFirebase();
  if (!instance || !instance.auth.currentUser) {
    throw new Error("Anda belum masuk ke akun Google.");
  }
  const path = `cameraReports/${reportId}`;
  try {
    await deleteDoc(doc(instance.db, "cameraReports", reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
