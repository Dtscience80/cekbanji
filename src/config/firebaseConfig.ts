import defaultAppletConfig from "../../firebase-applet-config.json";

/**
 * ID referensi proyek/kredensial Firebase yang diberikan pengguna.
 * Gunakan nilai ini sebagai penanda metadata laporan dan referensi integrasi.
 */
export const FIREBASE_REFERENCE_ID = "aa2fe6a8-48f0-4462-b64d-a83bd7a30ff0";

export interface CekBanjirFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
  measurementId?: string;
}

/**
 * Konfigurasi Firebase terpisah agar mudah dilengkapi atau diganti sewaktu-waktu.
 * Secara default menggunakan firebase-applet-config.json hasil provisioning AI Studio.
 * Anda dapat menimpa nilai apiKey, projectId, storageBucket, dll. melalui
 * variabel environment VITE_FIREBASE_* di Vercel / .env lokal.
 */
export const firebaseConfig: CekBanjirFirebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY?.trim() || defaultAppletConfig.apiKey,
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ||
    defaultAppletConfig.authDomain,
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    defaultAppletConfig.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ||
    defaultAppletConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ||
    defaultAppletConfig.messagingSenderId,
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID?.trim() || defaultAppletConfig.appId,
  firestoreDatabaseId:
    import.meta.env.VITE_FIREBASE_DATABASE_ID?.trim() ||
    defaultAppletConfig.firestoreDatabaseId,
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID?.trim() ||
    defaultAppletConfig.measurementId ||
    undefined,
};

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.projectId &&
      firebaseConfig.appId &&
      firebaseConfig.firestoreDatabaseId
  );
}
