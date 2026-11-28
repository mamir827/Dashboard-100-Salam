import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BackupSheetConfig } from '../services/firestoreSync';
import { extractSpreadsheetIdFromInput } from '../services/googleSheetsBackup';
import { formatNumber } from '../utils/formatters';

export type PendingSheetAction =
  | { type: 'create_and_backup'; title: string }
  | { type: 'link_and_backup'; spreadsheetId: string }
  | { type: 'manual_backup' }
  | { type: 'enable_auto_backup' }
  | { type: 'restore_from_sheet' };

interface GoogleSheetsBackupPanelProps {
  isReadOnly: boolean;
  teamsCount: number;
  momentsCount: number;
  hasSheetsToken: boolean;
  isConnectingSheets: boolean;
  isBackingUp: boolean;
  isRestoring: boolean;
  backupSheetConfig: BackupSheetConfig | null;
  lastAutoBackupError: string | null;
  onConnectSheets: () => Promise<void>;
  onCreateAndBackupSheet: (title: string) => Promise<void>;
  onLinkExistingBackupSheet: (spreadsheetId: string) => Promise<void>;
  onRunManualBackup: () => Promise<void>;
  onToggleAutoBackup: (enabled: boolean) => Promise<void>;
  onToggleLegacyGasMirror: (enabled: boolean) => Promise<void>;
  onRestoreFromBackupSheet: () => Promise<void>;
}

export function GoogleSheetsBackupPanel({
  isReadOnly,
  teamsCount,
  momentsCount,
  hasSheetsToken,
  isConnectingSheets,
  isBackingUp,
  isRestoring,
  backupSheetConfig,
  lastAutoBackupError,
  onConnectSheets,
  onCreateAndBackupSheet,
  onLinkExistingBackupSheet,
  onRunManualBackup,
  onToggleAutoBackup,
  onToggleLegacyGasMirror,
  onRestoreFromBackupSheet,
}: GoogleSheetsBackupPanelProps) {
  const [newSheetTitle, setNewSheetTitle] = useState(
    'بکاپ خودکار پرتفوی ۱۰۰ سلام و باسلام'
  );
  const [existingSheetInput, setExistingSheetInput] = useState('');
  const [showChangeSheet, setShowChangeSheet] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingSheetAction | null>(null);

  const hasLinkedSheet = Boolean(backupSheetConfig?.spreadsheetId);

  const handleConfirmExecute = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setLocalError(null);
    setLocalNotice(null);

    try {
      if (action.type === 'create_and_backup') {
        await onCreateAndBackupSheet(action.title);
        setShowChangeSheet(false);
        setLocalNotice(
          'شیت بکاپ اختصاصی ساخته شد و کل اطلاعات پرتفوی با موفقیت در ۸ تب ذخیره شد.'
        );
      } else if (action.type === 'link_and_backup') {
        await onLinkExistingBackupSheet(action.spreadsheetId);
        setExistingSheetInput('');
        setShowChangeSheet(false);
        setLocalNotice(
          'شیت موردنظر متصل شد، تب‌های بکاپ ساخته شدند و کل داده‌های فعلی ذخیره شد.'
        );
      } else if (action.type === 'manual_backup') {
        await onRunManualBackup();
        setLocalNotice('بکاپ کامل تمام اطلاعات در گوگل شیت با موفقیت به‌روزرسانی شد.');
      } else if (action.type === 'enable_auto_backup') {
        await onToggleAutoBackup(true);
        setLocalNotice('بکاپ خودکار روی گوگل شیت فعال شد.');
      } else if (action.type === 'restore_from_sheet') {
        await onRestoreFromBackupSheet();
        setLocalNotice('بازیابی کامل اطلاعات از شیت بکاپ به دیتابیس ابری انجام شد.');
      }
    } catch (err: unknown) {
      setLocalError(
        err instanceof Error ? err.message : 'خطا در اجرای عملیات گوگل شیت'
      );
    }
  };

  const renderConfirmationDialog = () => {
    if (!pendingConfirm) return null;

    let heading = '';
    let description = '';
    let confirmLabel = 'تایید و اجرا';
    let isWarning = false;

    if (pendingConfirm.type === 'create_and_backup') {
      heading = 'تایید ساخت شیت بکاپ اختصاصی در گوگل شیت';
      description = `یک فایل Google Sheets جدید با نام «${pendingConfirm.title}» در حساب گوگل شما ساخته می‌شود و کل داده‌های فعلی (${formatNumber(
        teamsCount,
        0
      )} تیم و ${formatNumber(
        momentsCount,
        0
      )} گزارش) در ۸ تب ساختاریافته (از جمله P&L، کپ‌تیبل، غیرنقدی، تسک‌ها و Full_Backup_JSON) ذخیره خواهد شد.`;
      confirmLabel = 'تایید ساخت و ذخیره بکاپ';
    } else if (pendingConfirm.type === 'link_and_backup') {
      heading = 'تایید اتصال و نوشتن بکاپ روی شیت انتخابی';
      description = `۸ تب اختصاصی بکاپ به این گوگل شیت اضافه و با ${formatNumber(
        teamsCount,
        0
      )} تیم و ${formatNumber(
        momentsCount,
        0
      )} گزارش پر می‌شود. تب‌های قبلی خودتان دست‌نخورده باقی می‌مانند اما محتوای قبلیِ ۸ تب بکاپ جایگزین خواهد شد.`;
      confirmLabel = 'تایید اتصال و بکاپ';
    } else if (pendingConfirm.type === 'manual_backup') {
      heading = 'تایید به‌روزرسانی شیت بکاپ';
      description = `محتوای ۸ تب بکاپ در شیت «${
        backupSheetConfig?.spreadsheetTitle || 'شیت بکاپ پرتفوی'
      }» با آخرین اطلاعات کلود (${formatNumber(teamsCount, 0)} تیم و ${formatNumber(
        momentsCount,
        0
      )} گزارش) به‌روزرسانی و جایگزین می‌شود.`;
      confirmLabel = 'تایید و ذخیره در گوگل شیت';
    } else if (pendingConfirm.type === 'enable_auto_backup') {
      heading = 'تایید فعال‌سازی بکاپ خودکار گوگل شیت';
      description = `با تایید این گزینه، هر بار تغییری در داده‌های سامانه ثبت شود (از جمله تکمیل P&L یا وضعیت توسط تیم‌ها و همکاران)، ۸ تب بکاپ در شیت «${
        backupSheetConfig?.spreadsheetTitle || 'شیت بکاپ پرتفوی'
      }» به‌صورت خودکار به‌روزرسانی خواهد شد.`;
      confirmLabel = 'تایید و فعال‌سازی بکاپ خودکار';
    } else if (pendingConfirm.type === 'restore_from_sheet') {
      isWarning = true;
      heading = 'تایید بازیابی کامل داده‌ها از گوگل شیت به کلود';
      description = `تمام تیم‌ها، P&L، کپ‌تیبل، خدمات غیرنقدی، قراردادها، تسک‌ها، طرح‌های توجیهی و گزارش‌های موجود در تب Full_Backup_JSON شیت «${
        backupSheetConfig?.spreadsheetTitle || 'شیت بکاپ'
      }» خوانده شده و در دیتابیس کلود Firestore بازنویسی/بازیابی می‌شوند.`;
      confirmLabel = 'تایید و شروع بازیابی کامل';
    }

    return (
      <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isWarning ? 'text-red-600' : 'text-amber-700'
              }`}
            />
            <div className="space-y-1">
              <h4 className="text-xs font-extrabold text-slate-900">{heading}</h4>
              <p className="text-[11px] text-slate-700 leading-5">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPendingConfirm(null)}
            className="p-1 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setPendingConfirm(null)}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmExecute()}
            className={`px-4 py-2 text-xs font-bold text-white rounded-xl cursor-pointer transition-colors ${
              isWarning
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Main Google Sheets Backup Card */}
      <div className="p-4 sm:p-5 bg-emerald-50/45 border border-emerald-200/90 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <DatabaseBackup className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                شیت بکاپ خودکار گوگل شیت و بازیابی ۱۰۰٪ (Zero-Loss Backup)
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-5">
                تمام داده‌های دیتابیس ابری (تیم‌ها، P&L، کپ‌تیبل، غیرنقدی، تسک‌ها، گزارش‌ها و طرح توجیهی) در ۸ تب ساختاریافته در گوگل شیت شما ذخیره می‌شود تا در صورت ریست، با یک کلیک کامل بازیابی شود.
              </p>
            </div>
          </div>

          {/* Official Google-styled Connect / Reconnect Button */}
          {!isReadOnly && (
            <button
              type="button"
              disabled={isConnectingSheets}
              onClick={() => {
                setLocalError(null);
                void onConnectSheets().catch((err: unknown) => {
                  setLocalError(
                    err instanceof Error ? err.message : 'خطا در اتصال به گوگل شیت'
                  );
                });
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl shadow-2xs transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {isConnectingSheets ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              ) : (
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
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
                {hasSheetsToken
                  ? 'گوگل شیت و درایو متصل است (تمدید)'
                  : 'اتصال به Google Sheets و Drive'}
              </span>
            </button>
          )}
        </div>

        {/* Inline Confirmation Dialog */}
        {renderConfirmationDialog()}

        {/* Status / Errors */}
        {localError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
            {localError}
          </div>
        )}
        {lastAutoBackupError && !localError && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
            {lastAutoBackupError}
          </div>
        )}
        {localNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{localNotice}</span>
          </div>
        )}

        {/* Linked Sheet Summary */}
        {hasLinkedSheet && backupSheetConfig && (
          <div className="p-4 bg-white border border-emerald-200/80 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">
                    {backupSheetConfig.spreadsheetTitle || 'شیت بکاپ پرتفوی ۱۰۰ سلام'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span>
                    آخرین بکاپ:{' '}
                    <strong className="text-slate-700">
                      {backupSheetConfig.lastBackupAt || 'هنوز ثبت نشده'}
                    </strong>
                  </span>
                  {backupSheetConfig.lastBackupTeamsCount !== undefined && (
                    <span>
                      ({formatNumber(backupSheetConfig.lastBackupTeamsCount, 0)} تیم و{' '}
                      {formatNumber(backupSheetConfig.lastBackupMomentsCount ?? 0, 0)} گزارش)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={backupSheetConfig.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  باز کردن شیت بکاپ
                </a>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => setShowChangeSheet((prev) => !prev)}
                    className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                  >
                    تغییر شیت
                  </button>
                )}
              </div>
            </div>

            {!isReadOnly && (
              <>
                {/* Auto-Backup Toggle */}
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      بکاپ خودکار روی این شیت پس از هر تغییر
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      هر زمان تغییری در پرتفوی ثبت شود (توسط شما، همکاران یا اعضای تیم‌ها) و حساب گوگل شیت متصل باشد، خودکار ذخیره می‌شود.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalError(null);
                      if (backupSheetConfig.autoBackupEnabled) {
                        void onToggleAutoBackup(false);
                      } else {
                        if (!hasSheetsToken) {
                          setLocalError(
                            'ابتدا روی «اتصال به گوگل شیت با Google» کلیک کنید تا مجوز نوشتن فعال شود.'
                          );
                          return;
                        }
                        setPendingConfirm({ type: 'enable_auto_backup' });
                      }
                    }}
                    className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      backupSheetConfig.autoBackupEnabled
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    }`}
                  >
                    {backupSheetConfig.autoBackupEnabled ? 'بکاپ خودکار فعال است' : 'فعال‌سازی بکاپ خودکار'}
                  </button>
                </div>

                {/* Action Buttons: Backup Now + Restore */}
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBackingUp || isRestoring}
                    onClick={() => {
                      setLocalError(null);
                      if (!hasSheetsToken) {
                        setLocalError(
                          'برای اجرای بکاپ، ابتدا روی «اتصال به گوگل شیت با Google» کلیک کنید.'
                        );
                        return;
                      }
                      setPendingConfirm({ type: 'manual_backup' });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-50 cursor-pointer"
                  >
                    {isBackingUp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-orange-400" />
                    )}
                    {isBackingUp ? 'در حال نوشتن بکاپ...' : 'بکاپ فوری الان'}
                  </button>

                  <button
                    type="button"
                    disabled={isBackingUp || isRestoring}
                    onClick={() => {
                      setLocalError(null);
                      if (!hasSheetsToken) {
                        setLocalError(
                          'برای بازیابی از شیت، ابتدا روی «اتصال به گوگل شیت با Google» کلیک کنید.'
                        );
                        return;
                      }
                      setPendingConfirm({ type: 'restore_from_sheet' });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl disabled:opacity-50 cursor-pointer"
                  >
                    {isRestoring ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    {isRestoring ? 'در حال بازیابی...' : 'بازیابی کامل کلود از این شیت'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Create New or Link Existing Backup Sheet */}
        {!isReadOnly && (!hasLinkedSheet || showChangeSheet) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Option A: Create Dedicated Backup Sheet */}
            <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-emerald-600" />
                  روش ۱: ساخت شیت بکاپ جدید (پیشنهادی)
                </div>
                <p className="text-[11px] text-slate-500 leading-5">
                  یک گوگل شیت تمیز و اختصاصی در گوگل درایو شما ساخته می‌شود و بلافاصله تمام اطلاعات فعلی در آن ذخیره می‌شود.
                </p>
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="نام فایل گوگل شیت بکاپ"
                  className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600"
                />
              </div>
              <button
                type="button"
                disabled={isBackingUp}
                onClick={() => {
                  setLocalError(null);
                  if (!hasSheetsToken) {
                    setLocalError(
                      'ابتدا روی دکمه «اتصال به گوگل شیت با Google» در بالا کلیک کنید.'
                    );
                    return;
                  }
                  setPendingConfirm({
                    type: 'create_and_backup',
                    title:
                      newSheetTitle.trim() || 'بکاپ خودکار پرتفوی ۱۰۰ سلام و باسلام',
                  });
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50 cursor-pointer"
              >
                {isBackingUp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                )}
                ساخت شیت بکاپ و ذخیره کل داده‌ها
              </button>
            </div>

            {/* Option B: Attach Existing Spreadsheet */}
            <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-orange-600" />
                  روش ۲: اتصال به شیت اصلی فعلی شما
                </div>
                <p className="text-[11px] text-slate-500 leading-5">
                  لینک شیت فعلی خودتان را بگذارید؛ ۸ تب بکاپ به همان فایل اضافه می‌شود بدون اینکه تب‌های قبلی شما تغییر کند.
                </p>
                <input
                  type="text"
                  dir="ltr"
                  value={existingSheetInput}
                  onChange={(e) => setExistingSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full font-mono-ltr text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                />
              </div>
              <button
                type="button"
                disabled={isBackingUp}
                onClick={() => {
                  setLocalError(null);
                  if (!hasSheetsToken) {
                    setLocalError(
                      'ابتدا روی دکمه «اتصال به گوگل شیت با Google» در بالا کلیک کنید.'
                    );
                    return;
                  }
                  const id = extractSpreadsheetIdFromInput(existingSheetInput);
                  if (!id) {
                    setLocalError(
                      'لینک یا شناسه گوگل شیت معتبر نیست. لینک کامل شیت را از نوار آدرس کپی کنید.'
                    );
                    return;
                  }
                  setPendingConfirm({ type: 'link_and_backup', spreadsheetId: id });
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl disabled:opacity-50 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-orange-600" />
                اتصال به این شیت و بکاپ
              </button>
            </div>
          </div>
        )}

        {/* Optional Legacy Apps Script Main Sheet Auto-Mirror Toggle */}
        {!isReadOnly && (
          <div className="p-3.5 bg-white/80 border border-slate-200/80 rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900">
                ارسال خودکار تغییرات به شیت اصلی قدیمی (Apps Script Mirror)
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-5">
                اگر می‌خواهید علاوه بر شیت بکاپ بالا، هر تغییری در پروفایل تیم‌ها، قراردادها یا گزارش‌ها به وب‌اپ Apps Script قبلی هم ارسال شود، این گزینه را روشن کنید.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void onToggleLegacyGasMirror(
                  !Boolean(backupSheetConfig?.mirrorLegacyGasEnabled)
                )
              }
              className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                backupSheetConfig?.mirrorLegacyGasEnabled
                  ? 'bg-orange-600 text-white hover:bg-orange-700'
                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
              }`}
            >
              {backupSheetConfig?.mirrorLegacyGasEnabled ? 'روشن است' : 'خاموش'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
