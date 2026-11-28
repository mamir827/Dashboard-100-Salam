import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
] as const;

export const GOOGLE_SHEETS_SCOPES = GOOGLE_WORKSPACE_SCOPES;

const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-9a70aebe-031a-4380-acd1-3624ff84a6ed';
const resolvedFirestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  DEFAULT_FIRESTORE_DATABASE_ID;

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  resolvedFirestoreDatabaseId
);
export const auth = getAuth(app);

// Standard lightweight Google provider for normal sign-in (including startup team portals)
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Dedicated Google Workspace provider (Sheets + Drive) for backup, restore & team Data Rooms
export const sheetsGoogleProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_WORKSPACE_SCOPES) {
  sheetsGoogleProvider.addScope(scope);
}
sheetsGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
const tokenListeners = new Set<(hasToken: boolean) => void>();

function notifyWorkspaceTokenListeners() {
  const active = Boolean(cachedWorkspaceAccessToken);
  for (const listener of tokenListeners) {
    listener(active);
  }
}

onAuthStateChanged(auth, (user) => {
  if (!user && cachedWorkspaceAccessToken) {
    cachedWorkspaceAccessToken = null;
    notifyWorkspaceTokenListeners();
  }
});

export function getCachedSheetsAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function getCachedWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearCachedSheetsAccessToken(): void {
  if (cachedWorkspaceAccessToken !== null) {
    cachedWorkspaceAccessToken = null;
    notifyWorkspaceTokenListeners();
  }
}

export function subscribeToSheetsTokenChange(
  listener: (hasToken: boolean) => void
): () => void {
  tokenListeners.add(listener);
  listener(Boolean(cachedWorkspaceAccessToken));
  return () => {
    tokenListeners.delete(listener);
  };
}

// Must be triggered from a direct user click
export async function connectGoogleSheetsAccount(): Promise<{
  user: User;
  accessToken: string;
}> {
  const result = await signInWithPopup(auth, sheetsGoogleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('توکن دسترسی به Google Drive و Sheets دریافت نشد. لطفاً مجدداً تلاش کنید.');
  }
  cachedWorkspaceAccessToken = credential.accessToken;
  notifyWorkspaceTokenListeners();
  return { user: result.user, accessToken: credential.accessToken };
}

export const connectGoogleWorkspaceAccount = connectGoogleSheetsAccount;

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
