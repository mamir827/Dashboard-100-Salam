import { clearCachedSheetsAccessToken } from '../firebase';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  iconLink?: string;
  shared?: boolean;
  owners?: Array<{ displayName?: string; emailAddress?: string }>;
}

export class DriveAuthExpiredError extends Error {
  constructor() {
    super(
      'نشست اتصال به Google Drive منقضی شده است. لطفاً مجدداً روی «اتصال به Google Drive» کلیک کنید.'
    );
    this.name = 'DriveAuthExpiredError';
  }
}

export function extractDriveFolderIdFromUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{18,}$/.test(trimmed)) return trimmed;
  return '';
}

export function getDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

export function getPersianFileTypeLabel(mimeType: string): string {
  if (mimeType === DRIVE_FOLDER_MIME) return 'پوشه';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'گوگل شیت';
  if (mimeType === 'application/vnd.google-apps.document') return 'گوگل داکس';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'گوگل اسلاید';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return 'تصویر';
  if (mimeType.startsWith('video/')) return 'ویدیو';
  if (
    mimeType.includes('spreadsheet') ||
    mimeType.includes('excel') ||
    mimeType === 'text/csv'
  ) {
    return 'اکسل / CSV';
  }
  if (mimeType.includes('word') || mimeType.includes('document')) return 'ورد / متن';
  if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) {
    return 'پاورپوینت';
  }
  return 'فایل';
}

export function formatDriveFileSize(sizeStr?: string): string {
  if (!sizeStr) return '—';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function driveFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {}),
    },
  });

  if (response.status === 401) {
    clearCachedSheetsAccessToken();
    throw new DriveAuthExpiredError();
  }

  if (!response.ok) {
    let errMsg = `خطای Google Drive (${response.status})`;
    try {
      const body = (await response.json()) as {
        error?: { message?: string };
      };
      if (body.error?.message) {
        errMsg = `خطای Google Drive: ${body.error.message}`;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(errMsg);
  }

  return (await response.json()) as T;
}

const DRIVE_FIELDS =
  'files(id,name,mimeType,modifiedTime,size,webViewLink,iconLink,shared,owners(displayName,emailAddress))';

export async function getDriveFileMetadata(
  accessToken: string,
  fileId: string
): Promise<DriveFileItem> {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,modifiedTime,size,webViewLink,iconLink,shared',
    supportsAllDrives: 'true',
  });
  return driveFetch<DriveFileItem>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    accessToken
  );
}

export async function listDriveFolderFiles(
  accessToken: string,
  folderId: string,
  pageSize = 60
): Promise<DriveFileItem[]> {
  const safeId = folderId.replace(/'/g, "\\'");
  const q = `'${safeId}' in parents and trashed = false`;
  const params = new URLSearchParams({
    q,
    pageSize: String(pageSize),
    orderBy: 'folder,modifiedTime desc',
    fields: DRIVE_FIELDS,
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return data.files ?? [];
}

export async function searchDriveFiles(
  accessToken: string,
  searchTerm: string,
  options?: { foldersOnly?: boolean; pageSize?: number }
): Promise<DriveFileItem[]> {
  const cleanTerm = searchTerm.trim().replace(/'/g, "\\'");
  const clauses = ['trashed = false'];
  if (options?.foldersOnly) {
    clauses.push(`mimeType = '${DRIVE_FOLDER_MIME}'`);
  }
  if (cleanTerm) {
    clauses.push(`name contains '${cleanTerm}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(options?.pageSize ?? 25),
    orderBy: 'modifiedTime desc',
    fields: DRIVE_FIELDS,
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return data.files ?? [];
}

export async function createDriveFolder(
  accessToken: string,
  folderName: string,
  parentFolderId?: string
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: folderName.trim(),
    mimeType: DRIVE_FOLDER_MIME,
  };
  if (parentFolderId) {
    metadata.parents = [parentFolderId];
  }

  const params = new URLSearchParams({
    fields: 'id,name,mimeType,modifiedTime,webViewLink',
    supportsAllDrives: 'true',
  });

  return driveFetch<DriveFileItem>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    }
  );
}

export async function uploadFileToDriveFolder(
  accessToken: string,
  folderId: string,
  file: File
): Promise<DriveFileItem> {
  const metadata = {
    name: file.name,
    parents: [folderId],
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', file);

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields: 'id,name,mimeType,modifiedTime,size,webViewLink',
    supportsAllDrives: 'true',
  });

  return driveFetch<DriveFileItem>(
    `https://www.googleapis.com/upload/drive/v3/files?${params.toString()}`,
    accessToken,
    {
      method: 'POST',
      body: form,
    }
  );
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const params = new URLSearchParams({
    supportsAllDrives: 'true',
  });

  await driveFetch<DriveFileItem>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}
