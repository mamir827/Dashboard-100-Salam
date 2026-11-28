import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  connectGoogleWorkspaceAccount,
  getCachedWorkspaceAccessToken,
  subscribeToSheetsTokenChange,
} from '../firebase';
import {
  createDriveFolder,
  DRIVE_FOLDER_MIME,
  DriveFileItem,
  extractDriveFolderIdFromUrl,
  formatDriveFileSize,
  getDriveFileMetadata,
  getDriveFolderUrl,
  getPersianFileTypeLabel,
  listDriveFolderFiles,
  searchDriveFiles,
  trashDriveFile,
  uploadFileToDriveFolder,
} from '../services/googleDriveApi';
import { TeamRecord } from '../types/portfolio';
import { formatNumber } from '../utils/formatters';

interface TeamDriveDataRoomSubPageProps {
  team: TeamRecord;
  isReadOnly?: boolean;
  onUpdateTeamDriveUrl: (driveUrl: string) => Promise<void>;
}

interface BreadcrumbEntry {
  id: string;
  name: string;
}

type PendingDriveMutation =
  | { type: 'create_team_room'; folderName: string }
  | { type: 'create_subfolder'; folderName: string; parentId: string; parentName: string }
  | { type: 'upload_file'; file: File; parentId: string; parentName: string }
  | { type: 'trash_file'; file: DriveFileItem };

export function TeamDriveDataRoomSubPage({
  team,
  isReadOnly = false,
  onUpdateTeamDriveUrl,
}: TeamDriveDataRoomSubPageProps) {
  const [hasToken, setHasToken] = useState<boolean>(() =>
    Boolean(getCachedWorkspaceAccessToken())
  );
  const [isConnecting, setIsConnecting] = useState(false);

  const rootFolderId = useMemo(
    () => extractDriveFolderIdFromUrl(team.driveUrl || ''),
    [team.driveUrl]
  );

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([]);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [filterText, setFilterText] = useState('');

  // Search existing Drive folders / files
  const [driveSearchQuery, setDriveSearchQuery] = useState('');
  const [searchFoldersOnly, setSearchFoldersOnly] = useState(true);
  const [searchResults, setSearchResults] = useState<DriveFileItem[]>([]);
  const [isSearchingDrive, setIsSearchingDrive] = useState(false);
  const [showFolderPicker, setShowFolderPicker] = useState(false);

  // Create subfolder input
  const [showNewSubfolder, setShowNewSubfolder] = useState(false);
  const [newSubfolderName, setNewSubfolderName] = useState('');

  // Mandatory confirmation dialog for every mutating Drive operation
  const [pendingAction, setPendingAction] = useState<PendingDriveMutation | null>(null);
  const [isExecutingMutation, setIsExecutingMutation] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeToSheetsTokenChange((active) => setHasToken(active));
  }, []);

  const currentFolder =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1] : null;

  const loadFolderContents = useCallback(
    async (folderId: string, resetBreadcrumbName?: string) => {
      const token = getCachedWorkspaceAccessToken();
      if (!token || !folderId) return;

      setIsLoadingFiles(true);
      setErrorMsg(null);
      try {
        const [items, meta] = await Promise.all([
          listDriveFolderFiles(token, folderId),
          resetBreadcrumbName !== undefined
            ? getDriveFileMetadata(token, folderId).catch(() => null)
            : Promise.resolve(null),
        ]);
        setFiles(items);
        if (resetBreadcrumbName !== undefined) {
          setBreadcrumbs([
            {
              id: folderId,
              name: meta?.name || resetBreadcrumbName || `پوشه ${team.name}`,
            },
          ]);
        }
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error ? err.message : 'خطا در خواندن محتوای پوشه گوگل درایو'
        );
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [team.name]
  );

  // Reload whenever connected or team changes
  useEffect(() => {
    setFilterText('');
    setNoticeMsg(null);
    setErrorMsg(null);
    setPendingAction(null);
    if (hasToken && rootFolderId) {
      void loadFolderContents(rootFolderId, `اتاق داده ${team.name}`);
    } else {
      setFiles([]);
      setBreadcrumbs([]);
    }
  }, [hasToken, rootFolderId, team.id, team.name, loadFolderContents]);

  const handleConnectDrive = async () => {
    setIsConnecting(true);
    setErrorMsg(null);
    try {
      await connectGoogleWorkspaceAccount();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'خطا در اتصال به حساب Google Drive'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSearchDrive = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const token = getCachedWorkspaceAccessToken();
    if (!token) {
      setErrorMsg('ابتدا روی «اتصال به Google Drive» کلیک کنید.');
      return;
    }
    setIsSearchingDrive(true);
    setErrorMsg(null);
    try {
      const results = await searchDriveFiles(token, driveSearchQuery, {
        foldersOnly: searchFoldersOnly,
        pageSize: 20,
      });
      setSearchResults(results);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'خطا در جستجوی فایل‌ها در Google Drive'
      );
    } finally {
      setIsSearchingDrive(false);
    }
  };

  const handleOpenSubfolder = async (folder: DriveFileItem) => {
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
    await loadFolderContents(folder.id);
  };

  const handleBreadcrumbClick = async (index: number) => {
    const target = breadcrumbs[index];
    if (!target) return;
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
    await loadFolderContents(target.id);
  };

  const handleFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentFolder) return;
    setPendingAction({
      type: 'upload_file',
      file,
      parentId: currentFolder.id,
      parentName: currentFolder.name,
    });
  };

  const handleExecuteConfirmedMutation = async () => {
    if (!pendingAction) return;
    const token = getCachedWorkspaceAccessToken();
    if (!token) {
      setErrorMsg('ابتدا اتصال به Google Drive را برقرار کنید.');
      setPendingAction(null);
      return;
    }

    const action = pendingAction;
    setPendingAction(null);
    setIsExecutingMutation(true);
    setErrorMsg(null);
    setNoticeMsg(null);

    try {
      if (action.type === 'create_team_room') {
        const created = await createDriveFolder(token, action.folderName);
        const folderUrl = created.webViewLink || getDriveFolderUrl(created.id);
        await onUpdateTeamDriveUrl(folderUrl);
        setShowFolderPicker(false);
        setNoticeMsg(
          `پوشه «${created.name}» در Google Drive ساخته شد و به پروفایل تیم متصل شد.`
        );
        await loadFolderContents(created.id, created.name);
      } else if (action.type === 'create_subfolder') {
        const created = await createDriveFolder(
          token,
          action.folderName,
          action.parentId
        );
        setNewSubfolderName('');
        setShowNewSubfolder(false);
        setNoticeMsg(`زیرپوشه «${created.name}» در Google Drive ایجاد شد.`);
        await loadFolderContents(action.parentId);
      } else if (action.type === 'upload_file') {
        const uploaded = await uploadFileToDriveFolder(
          token,
          action.parentId,
          action.file
        );
        setNoticeMsg(`فایل «${uploaded.name}» با موفقیت در پوشه تیم آپلود شد.`);
        await loadFolderContents(action.parentId);
      } else if (action.type === 'trash_file') {
        await trashDriveFile(token, action.file.id);
        setNoticeMsg(`فایل «${action.file.name}» به سطل زباله Google Drive منتقل شد.`);
        if (currentFolder) {
          await loadFolderContents(currentFolder.id);
        }
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'خطا در اجرای عملیات در Google Drive'
      );
    } finally {
      setIsExecutingMutation(false);
    }
  };

  const filteredFiles = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.name.toLowerCase().includes(q));
  }, [files, filterText]);

  const renderFileIcon = (mimeType: string) => {
    if (mimeType === DRIVE_FOLDER_MIME) {
      return <Folder className="w-4 h-4 text-amber-500 shrink-0" />;
    }
    if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) {
      return <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />;
    }
    if (mimeType === 'application/pdf' || mimeType.includes('document')) {
      return <FileText className="w-4 h-4 text-orange-600 shrink-0" />;
    }
    if (mimeType.startsWith('image/')) {
      return <ImageIcon className="w-4 h-4 text-sky-600 shrink-0" />;
    }
    return <File className="w-4 h-4 text-slate-500 shrink-0" />;
  };

  const renderConfirmationBanner = () => {
    if (!pendingAction) return null;

    let title = '';
    let body = '';
    let confirmText = 'تایید و اجرا';
    let destructive = false;

    if (pendingAction.type === 'create_team_room') {
      title = 'تایید ساخت پوشه اختصاصی تیم در Google Drive';
      body = `یک پوشه جدید با نام «${pendingAction.folderName}» در Google Drive شما ساخته می‌شود و لینک آن به عنوان پوشه اسناد تیم «${team.name}» ذخیره می‌گردد.`;
      confirmText = 'تایید ساخت پوشه';
    } else if (pendingAction.type === 'create_subfolder') {
      title = 'تایید ساخت زیرپوشه در Google Drive';
      body = `زیرپوشه «${pendingAction.folderName}» داخل پوشه «${pendingAction.parentName}» در Google Drive ایجاد خواهد شد.`;
      confirmText = 'تایید و ایجاد';
    } else if (pendingAction.type === 'upload_file') {
      title = 'تایید آپلود فایل در Google Drive';
      body = `فایل «${pendingAction.file.name}» (${formatDriveFileSize(
        String(pendingAction.file.size)
      )}) داخل پوشه «${pendingAction.parentName}» در Google Drive بارگذاری می‌شود.`;
      confirmText = 'تایید و آپلود فایل';
    } else if (pendingAction.type === 'trash_file') {
      destructive = true;
      title = 'تایید انتقال فایل به سطل زباله Google Drive';
      body = `آیا مطمئن هستید که می‌خواهید «${pendingAction.file.name}» را به سطل زباله (Trash) گوگل درایو منتقل کنید؟`;
      confirmText = 'تایید انتقال به سطل زباله';
    }

    return (
      <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                destructive ? 'text-red-600' : 'text-amber-700'
              }`}
            />
            <div>
              <h4 className="text-xs font-extrabold text-slate-900">{title}</h4>
              <p className="text-[11px] text-slate-700 mt-1 leading-5">{body}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPendingAction(null)}
            className="p-1 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setPendingAction(null)}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={() => void handleExecuteConfirmedMutation()}
            className={`px-4 py-2 text-xs font-bold text-white rounded-xl cursor-pointer ${
              destructive
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="exec-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-orange-400 flex items-center justify-center shrink-0">
            <FolderOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
              اتاق داده و فایل‌های Google Drive — {team.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-5">
              مشاهده مستقیم اسناد، قراردادها، پیچ‌دک و فایل‌های P&L تیم در گوگل درایو، آپلود فایل جدید و سازماندهی پوشه‌ها بدون خروج از سامانه.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {team.driveUrl && (
            <a
              href={team.driveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5 text-orange-600" />
              باز کردن در Google Drive
            </a>
          )}

          <button
            type="button"
            disabled={isConnecting}
            onClick={() => void handleConnectDrive()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl shadow-2xs transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {isConnecting ? (
              <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
            )}
            <span>
              {hasToken ? 'Google Drive متصل است (تمدید)' : 'اتصال به Google Drive با Google'}
            </span>
          </button>
        </div>
      </div>

      {/* Confirmation Dialog & Feedback */}
      {renderConfirmationBanner()}

      {errorMsg && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-1 hover:bg-red-100 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* Not Connected Prompt */}
      {!hasToken ? (
        <div className="exec-card rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
            <FolderOpen className="w-6 h-6 text-orange-600" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-sm font-extrabold text-slate-900">
              برای مرور و مدیریت فایل‌های تیم، به Google Drive متصل شوید
            </h3>
            <p className="text-xs text-slate-500 leading-6">
              پس از اتصال امن با حساب گوگل، محتوای پوشه درایو «{team.name}» مستقیماً اینجا نمایش داده می‌شود و می‌توانید اسناد جدید آپلود یا جستجو کنید.
            </p>
          </div>
          <button
            type="button"
            disabled={isConnecting}
            onClick={() => void handleConnectDrive()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl shadow-xs cursor-pointer"
          >
            {isConnecting ? (
              <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
            )}
            اتصال به Google Drive با حساب گوگل
          </button>
        </div>
      ) : (
        <>
          {/* Linked Folder Browser */}
          {rootFolderId ? (
            <div className="exec-card rounded-2xl overflow-hidden">
              {/* Folder Toolbar */}
              <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                {/* Breadcrumbs */}
                <div className="flex flex-wrap items-center gap-1 text-xs font-bold text-slate-700">
                  {breadcrumbs.map((bc, idx) => (
                    <div key={bc.id} className="flex items-center gap-1">
                      {idx > 0 && <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />}
                      <button
                        type="button"
                        onClick={() => void handleBreadcrumbClick(idx)}
                        className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                          idx === breadcrumbs.length - 1
                            ? 'text-slate-900 bg-white border border-slate-200'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/60'
                        }`}
                      >
                        {bc.name}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={filterText}
                      onChange={(e) => setFilterText(e.target.value)}
                      placeholder="فیلتر در این پوشه..."
                      className="pr-8 pl-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl w-44 focus:outline-none focus:border-orange-600"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isLoadingFiles}
                    onClick={() => currentFolder && void loadFolderContents(currentFolder.id)}
                    className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-xl cursor-pointer"
                    title="بروزرسانی لیست فایل‌ها"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`}
                    />
                  </button>

                  {!isReadOnly && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        onChange={handleFileChosen}
                      />
                      <button
                        type="button"
                        disabled={isExecutingMutation || !currentFolder}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        آپلود فایل
                      </button>

                      <button
                        type="button"
                        disabled={isExecutingMutation || !currentFolder}
                        onClick={() => setShowNewSubfolder((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FolderPlus className="w-3.5 h-3.5 text-orange-600" />
                        پوشه جدید
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowFolderPicker((prev) => !prev)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        تغییر پوشه
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Inline Create Subfolder Row */}
              {showNewSubfolder && currentFolder && !isReadOnly && (
                <div className="px-5 py-3 bg-orange-50/40 border-b border-orange-200/70 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newSubfolderName}
                    onChange={(e) => setNewSubfolderName(e.target.value)}
                    placeholder="نام زیرپوشه جدید (مثلاً: قراردادها یا گزارش P&L)..."
                    className="flex-1 min-w-[200px] text-xs px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newSubfolderName.trim();
                      if (!clean) return;
                      setPendingAction({
                        type: 'create_subfolder',
                        folderName: clean,
                        parentId: currentFolder.id,
                        parentName: currentFolder.name,
                      });
                    }}
                    className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
                  >
                    ایجاد زیرپوشه
                  </button>
                </div>
              )}

              {/* File List */}
              {isLoadingFiles || isExecutingMutation ? (
                <div className="py-14 flex flex-col items-center justify-center gap-2.5 text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
                  <span className="text-xs font-semibold">
                    {isExecutingMutation
                      ? 'در حال انجام عملیات در Google Drive...'
                      : 'در حال دریافت فایل‌ها از Google Drive...'}
                  </span>
                </div>
              ) : filteredFiles.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <p className="text-xs font-bold text-slate-700">
                    {files.length === 0
                      ? 'این پوشه در Google Drive فعلاً خالی است.'
                      : 'فایلی مطابق جستجوی شما در این پوشه پیدا نشد.'}
                  </p>
                  {!isReadOnly && files.length === 0 && (
                    <p className="text-[11px] text-slate-500">
                      با دکمه «آپلود فایل» یا «پوشه جدید» در بالا می‌توانید اسناد تیم را مستقیم همینجا بارگذاری کنید.
                    </p>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredFiles.map((file) => {
                    const isFolder = file.mimeType === DRIVE_FOLDER_MIME;
                    const modDate = file.modifiedTime
                      ? new Date(file.modifiedTime).toLocaleDateString('fa-IR')
                      : '—';
                    return (
                      <div
                        key={file.id}
                        className="px-5 py-3 hover:bg-slate-50/80 transition-colors flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {renderFileIcon(file.mimeType)}
                          <div className="min-w-0">
                            {isFolder ? (
                              <button
                                type="button"
                                onClick={() => void handleOpenSubfolder(file)}
                                className="text-xs font-extrabold text-slate-900 hover:text-orange-600 truncate block text-right cursor-pointer"
                              >
                                {file.name}
                              </button>
                            ) : (
                              <a
                                href={file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-bold text-slate-900 hover:text-orange-600 truncate block"
                              >
                                {file.name}
                              </a>
                            )}
                            <div className="text-[11px] text-slate-500 flex items-center gap-2.5 mt-0.5 tabular-nums">
                              <span>{getPersianFileTypeLabel(file.mimeType)}</span>
                              <span className="text-slate-300">·</span>
                              <span>آخرین تغییر: {modDate}</span>
                              {!isFolder && file.size && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span>{formatDriveFileSize(file.size)}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isFolder ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenSubfolder(file)}
                              className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                            >
                              ورود به پوشه
                            </button>
                          ) : (
                            <a
                              href={file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                            >
                              <ExternalLink className="w-3 h-3" />
                              مشاهده
                            </a>
                          )}

                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ type: 'trash_file', file })}
                              title="انتقال به سطل زباله گوگل درایو"
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="px-5 py-2.5 bg-slate-50/70 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between tabular-nums">
                <span>
                  مجموع نمایش‌داده‌شده: {formatNumber(filteredFiles.length, 0)} مورد
                </span>
                <span>همگام‌سازی زنده با Google Drive</span>
              </div>
            </div>
          ) : null}

          {/* Link / Create Team Folder Picker (always shown if no folder linked yet, or when toggled) */}
          {(!rootFolderId || showFolderPicker) && (
            <div className="exec-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                    {rootFolderId
                      ? 'تغییر یا انتخاب پوشه دیگر از Google Drive'
                      : `هنوز پوشه Google Drive برای «${team.name}» متصل نشده است`}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    می‌توانید با یک کلیک پوشه اتاق داده تیم را در درایو بسازید یا در Google Drive جستجو و پوشه موجود را متصل کنید.
                  </p>
                </div>

                {!isReadOnly && (
                  <button
                    type="button"
                    disabled={isExecutingMutation}
                    onClick={() =>
                      setPendingAction({
                        type: 'create_team_room',
                        folderName: `۱۰۰ سلام — اتاق داده ${team.name}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4" />
                    ساخت پوشه اتاق داده برای «{team.name}»
                  </button>
                )}
              </div>

              {/* Search across Google Drive */}
              <form onSubmit={handleSearchDrive} className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={driveSearchQuery}
                    onChange={(e) => setDriveSearchQuery(e.target.value)}
                    placeholder={`جستجو در Google Drive (مثلاً نام «${team.name}»)...`}
                    className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={searchFoldersOnly}
                    onChange={(e) => setSearchFoldersOnly(e.target.checked)}
                    className="accent-orange-600 rounded"
                  />
                  <span>فقط پوشه‌ها</span>
                </label>

                <button
                  type="submit"
                  disabled={isSearchingDrive}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-50 cursor-pointer"
                >
                  {isSearchingDrive ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5 text-orange-400" />
                  )}
                  جستجو در درایو
                </button>
              </form>

              {searchResults.length > 0 && (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-64 overflow-y-auto">
                  {searchResults.map((item) => {
                    const isFolder = item.mimeType === DRIVE_FOLDER_MIME;
                    return (
                      <div
                        key={item.id}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {renderFileIcon(item.mimeType)}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {item.name}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {getPersianFileTypeLabel(item.mimeType)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <a
                            href={item.webViewLink || getDriveFolderUrl(item.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-slate-600 hover:text-orange-600"
                          >
                            مشاهده
                          </a>
                          {isFolder && !isReadOnly && (
                            <button
                              type="button"
                              onClick={async () => {
                                const url = item.webViewLink || getDriveFolderUrl(item.id);
                                await onUpdateTeamDriveUrl(url);
                                setShowFolderPicker(false);
                                setNoticeMsg(`پوشه «${item.name}» به تیم متصل شد.`);
                              }}
                              className="px-3 py-1 text-[11px] font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
                            >
                              اتصال به این تیم
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
