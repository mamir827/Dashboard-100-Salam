import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  ClipboardCopy,
  CloudUpload,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  BackupSheetConfig,
  getCanonicalTeamDocId,
  TeamMemberRecord,
  TeamMemberRole,
} from '../services/firestoreSync';
import {
  DEFAULT_SCRIPT_URL,
  ScriptTestResult,
  testScriptConnection,
} from '../services/sheetsApi';
import { MomentRecord, TeamRecord } from '../types/portfolio';
import { formatNumber } from '../utils/formatters';
import { GoogleSheetsBackupPanel } from './GoogleSheetsBackupPanel';

export type CloudModalTab = 'access' | 'migration';

interface CloudAndAccessModalProps {
  isOpen: boolean;
  isAdmin: boolean;
  isReadOnly?: boolean;
  initialTab?: CloudModalTab;
  currentUrl: string;
  members: TeamMemberRecord[];
  teams: TeamRecord[];
  moments: MomentRecord[];
  isImportingFromSheet: boolean;
  preselectedTeamId?: string | null;
  hasSheetsToken: boolean;
  isConnectingSheets: boolean;
  isBackingUpSheet: boolean;
  isRestoringSheet: boolean;
  backupSheetConfig: BackupSheetConfig | null;
  lastAutoBackupError: string | null;
  onConnectSheets: () => Promise<void>;
  onCreateAndBackupSheet: (title: string) => Promise<void>;
  onLinkExistingBackupSheet: (spreadsheetId: string) => Promise<void>;
  onRunManualBackup: () => Promise<void>;
  onToggleAutoBackup: (enabled: boolean) => Promise<void>;
  onToggleLegacyGasMirror: (enabled: boolean) => Promise<void>;
  onRestoreFromBackupSheet: () => Promise<void>;
  onClose: () => void;
  onSaveUrl: (newUrl: string) => void;
  onImportFromSheetToCloud: (sheetUrl: string) => Promise<void>;
  onAddOrUpdateMember: (
    email: string,
    name: string,
    role: TeamMemberRole,
    allowedTeamIds: string[]
  ) => Promise<void>;
  onRemoveMember: (email: string) => Promise<void>;
}

type ModalTab = CloudModalTab;

const ROLE_LABELS: Record<TeamMemberRole, string> = {
  editor: 'همکار باسلام — ویرایشگر کل پرتفوی',
  viewer: 'همکار باسلام — مشاهده‌گر کل پرتفوی',
  team_editor: 'عضو تیم — تکمیل اطلاعات و P&L تیم خود',
  team_viewer: 'عضو تیم — فقط مشاهده داشبورد تیم خود',
};

const ROLE_SHORT_LABELS: Record<TeamMemberRole, string> = {
  editor: 'ویرایشگر کل پرتفوی',
  viewer: 'مشاهده‌گر کل پرتفوی',
  team_editor: 'ویرایشگر تیم اختصاصی',
  team_viewer: 'مشاهده‌گر تیم اختصاصی',
};

function isTeamScopedRole(role: TeamMemberRole): boolean {
  return role === 'team_editor' || role === 'team_viewer';
}

export function CloudAndAccessModal({
  isOpen,
  isAdmin,
  isReadOnly = false,
  initialTab = 'access',
  currentUrl,
  members,
  teams,
  moments,
  isImportingFromSheet,
  preselectedTeamId = null,
  hasSheetsToken,
  isConnectingSheets,
  isBackingUpSheet,
  isRestoringSheet,
  backupSheetConfig,
  lastAutoBackupError,
  onConnectSheets,
  onCreateAndBackupSheet,
  onLinkExistingBackupSheet,
  onRunManualBackup,
  onToggleAutoBackup,
  onToggleLegacyGasMirror,
  onRestoreFromBackupSheet,
  onClose,
  onSaveUrl,
  onImportFromSheetToCloud,
  onAddOrUpdateMember,
  onRemoveMember,
}: CloudAndAccessModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);
  const [draftUrl, setDraftUrl] = useState(currentUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ScriptTestResult | null>(null);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);

  // Invite / Edit member form
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<TeamMemberRole>('team_editor');
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [teamPickerSearch, setTeamPickerSearch] = useState('');
  const [isSubmittingMember, setIsSubmittingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [memberNotice, setMemberNotice] = useState<string | null>(null);

  // Inline editing of an existing member's teams
  const [editingMemberEmail, setEditingMemberEmail] = useState<string | null>(null);
  const [editingMemberTeamIds, setEditingMemberTeamIds] = useState<string[]>([]);

  const teamOptions = useMemo(
    () =>
      teams
        .map((t) => ({
          id: getCanonicalTeamDocId(t),
          rawId: t.id,
          name: t.name,
          stage: t.stage,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fa')),
    [teams]
  );

  const teamNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of teamOptions) {
      map.set(t.id, t.name);
      map.set(t.rawId, t.name);
    }
    return map;
  }, [teamOptions]);

  const filteredTeamOptions = useMemo(() => {
    const q = teamPickerSearch.trim().toLowerCase();
    if (!q) return teamOptions;
    return teamOptions.filter(
      (t) =>
        t.name.toLowerCase().includes(q) || t.stage.toLowerCase().includes(q)
    );
  }, [teamOptions, teamPickerSearch]);

  useEffect(() => {
    if (isOpen) {
      setDraftUrl(currentUrl);
      setTestResult(null);
      setMemberError(null);
      setMemberNotice(null);
      setActiveTab(preselectedTeamId ? 'access' : initialTab);
      setEditingMemberEmail(null);
      setTeamPickerSearch('');
      if (preselectedTeamId) {
        const matched = teams.find(
          (t) => t.id === preselectedTeamId || getCanonicalTeamDocId(t) === preselectedTeamId
        );
        const canonical = matched ? getCanonicalTeamDocId(matched) : preselectedTeamId;
        setNewRole('team_editor');
        setSelectedTeamIds([canonical]);
      } else {
        setNewRole('editor');
        setSelectedTeamIds([]);
      }
    }
  }, [isOpen, currentUrl, preselectedTeamId, initialTab, teams]);

  if (!isOpen) return null;

  const toggleTeamSelection = (teamDocId: string) => {
    setSelectedTeamIds((prev) =>
      prev.includes(teamDocId)
        ? prev.filter((id) => id !== teamDocId)
        : [...prev, teamDocId]
    );
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberError(null);
    setMemberNotice(null);
    const cleanEmail = newEmail.trim().toLowerCase();
    if (!cleanEmail) return;

    if (isTeamScopedRole(newRole) && selectedTeamIds.length === 0) {
      setMemberError('لطفاً حداقل یک تیم را برای این عضو انتخاب کنید.');
      return;
    }

    setIsSubmittingMember(true);
    try {
      await onAddOrUpdateMember(
        cleanEmail,
        newName.trim(),
        newRole,
        isTeamScopedRole(newRole) ? selectedTeamIds : []
      );
      setMemberNotice(
        isTeamScopedRole(newRole)
          ? `دسترسی اختصاصی تیم برای «${cleanEmail}» فعال شد. کافی است با همین حساب گوگل وارد لینک برنامه شود.`
          : `دسترسی کل پرتفوی برای «${cleanEmail}» با موفقیت فعال شد.`
      );
      setNewEmail('');
      setNewName('');
      if (!preselectedTeamId) {
        setSelectedTeamIds([]);
      }
    } catch (err: unknown) {
      setMemberError(
        err instanceof Error ? err.message : 'خطا در افزودن کاربر جدید'
      );
    } finally {
      setIsSubmittingMember(false);
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      const link = window.location.origin;
      await navigator.clipboard.writeText(link);
      setCopiedInviteLink(true);
      setTimeout(() => setCopiedInviteLink(false), 2500);
    } catch {
      setMemberError('امکان کپی خودکار لینک در مرورگر وجود نداشت.');
    }
  };

  const handleDownloadBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      teams,
      moments,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `100salam-portfolio-backup-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testScriptConnection(draftUrl.trim());
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const portfolioColleagues = members.filter((m) => !isTeamScopedRole(m.role));
  const startupMembers = members.filter((m) => isTeamScopedRole(m.role));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-access-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-orange-400 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="cloud-access-title"
                className="text-sm sm:text-base font-extrabold text-slate-900"
              >
                مدیریت دسترسی همکاران و پنل اختصاصی تیم‌ها
              </h2>
              <p className="text-[11px] text-slate-500">
                اعطای دسترسی کل پرتفوی به همکاران باسلام، یا دسترسی ایزوله هر استارتاپ فقط به داشبورد تیم خودش
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200/60 transition-colors cursor-pointer"
            aria-label="بستن پنجره"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab('access')}
              className={`pb-3 text-xs font-extrabold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'access'
                  ? 'border-orange-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              مدیریت دسترسی‌ها ({formatNumber(members.length + 1, 0)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('migration')}
              className={`pb-3 text-xs font-extrabold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'migration'
                  ? 'border-orange-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              بکاپ خودکار گوگل شیت و بازیابی
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyInviteLink}
            className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedInviteLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <ClipboardCopy className="w-3.5 h-3.5 text-orange-600" />
            )}
            {copiedInviteLink ? 'لینک ورود کپی شد' : 'کپی لینک ورود برای تیم‌ها'}
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {activeTab === 'access' ? (
            <div className="space-y-5">
              {isAdmin ? (
                <form
                  onSubmit={handleAddMember}
                  className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl space-y-3.5"
                >
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                    <UserPlus className="w-4 h-4 text-orange-600" />
                    اعطای دسترسی جدید با ایمیل گوگل (Gmail / Google Workspace)
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="email"
                      dir="ltr"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="founder@startup.ir یا colleague@basalam.com"
                      className="font-mono-ltr text-xs px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                    />
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="نام شخص (مثلاً مدیرعامل زودکس)"
                      className="text-xs px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-slate-700">
                      سطح دسترسی
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => {
                        const nextRole = e.target.value as TeamMemberRole;
                        setNewRole(nextRole);
                        if (!isTeamScopedRole(nextRole)) {
                          setSelectedTeamIds([]);
                        }
                      }}
                      className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                    >
                      <option value="team_editor">{ROLE_LABELS.team_editor}</option>
                      <option value="team_viewer">{ROLE_LABELS.team_viewer}</option>
                      <option value="editor">{ROLE_LABELS.editor}</option>
                      <option value="viewer">{ROLE_LABELS.viewer}</option>
                    </select>
                  </div>

                  {/* Team Selector when role is team-scoped */}
                  {isTeamScopedRole(newRole) && (
                    <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-slate-900 flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-orange-600" />
                          انتخاب تیم(های) مجاز برای این کاربر ({formatNumber(selectedTeamIds.length, 0)} انتخاب‌شده)
                        </span>
                        {teamOptions.length > 6 && (
                          <div className="relative">
                            <Search className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={teamPickerSearch}
                              onChange={(e) => setTeamPickerSearch(e.target.value)}
                              placeholder="جستجوی تیم..."
                              className="text-[11px] pr-7 pl-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600 w-40"
                            />
                          </div>
                        )}
                      </div>

                      {teamOptions.length === 0 ? (
                        <div className="text-[11px] text-slate-500 py-2">
                          هنوز تیمی در کلود ثبت نشده است.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pl-1">
                          {filteredTeamOptions.map((t) => {
                            const checked = selectedTeamIds.includes(t.id);
                            return (
                              <label
                                key={t.id}
                                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                  checked
                                    ? 'bg-orange-50/80 border-orange-300 text-slate-900 font-bold'
                                    : 'bg-slate-50/50 border-slate-200/80 text-slate-700 hover:bg-slate-100/70'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleTeamSelection(t.id)}
                                    className="accent-orange-600 rounded"
                                  />
                                  <span className="truncate">{t.name}</span>
                                </span>
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {t.stage}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      <p className="text-[11px] text-slate-500 leading-5">
                        اعضای تیم <strong>فقط</strong> صفحه تیم انتخاب‌شده را می‌بینند (سایر تیم‌ها و میز سرمایه‌گذاری داخلی باسلام کاملاً مخفی و مسدود است) و تغییرات P&amp;L و وضعیت آن‌ها زنده روی داشبورد می‌نشیند.
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">
                      پس از ثبت ایمیل، لینک برنامه را برای او بفرستید تا با همان اکانت گوگل وارد شود.
                    </span>
                    <button
                      type="submit"
                      disabled={isSubmittingMember}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                    >
                      {isSubmittingMember ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="w-3.5 h-3.5" />
                      )}
                      اعطای دسترسی
                    </button>
                  </div>
                </form>
              ) : (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                  فقط مدیر اصلی پرتفوی (<code className="font-mono-ltr">{ADMIN_BOOTSTRAP_EMAIL}</code>) می‌تواند اعضای جدید اضافه یا حذف کند.
                </div>
              )}

              {memberError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
                  {memberError}
                </div>
              )}
              {memberNotice && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800">
                  {memberNotice}
                </div>
              )}

              {/* Section A: Startup Team Members (Per-Team Scoped) */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold text-slate-700 flex items-center justify-between">
                  <span>اعضای تیم‌های استارتاپی (دسترسی اختصاصی به داشبورد تیم خود)</span>
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                    {formatNumber(startupMembers.length, 0)} نفر
                  </span>
                </h3>

                {startupMembers.length === 0 ? (
                  <div className="p-4 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                    هنوز به هیچ عضوی از تیم‌ها دسترسی اختصاصی داده نشده است. از فرم بالا نقش «عضو تیم» را انتخاب و ایمیل بنیانگذار را ثبت کنید.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {startupMembers.map((m) => {
                      const isEditingThis = editingMemberEmail === m.email;
                      const assignedNames = m.allowedTeamIds
                        .map((id) => teamNameById.get(id) || id)
                        .join('، ');
                      return (
                        <div key={m.email} className="p-3.5 bg-white space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-xs font-extrabold text-slate-900 truncate">
                                {m.name || m.email}
                              </div>
                              <div className="text-[11px] font-mono-ltr text-slate-500 truncate">
                                {m.email}
                              </div>
                              <div className="text-[11px] text-orange-700 font-semibold">
                                تیم مجاز: {assignedNames || 'تنظیم نشده'}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {isAdmin ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isEditingThis) {
                                        setEditingMemberEmail(null);
                                      } else {
                                        setEditingMemberEmail(m.email);
                                        setEditingMemberTeamIds(m.allowedTeamIds);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    {isEditingThis ? 'انصراف' : 'تغییر تیم‌ها'}
                                  </button>
                                  <select
                                    value={m.role}
                                    onChange={(e) => {
                                      const nextRole = e.target.value as TeamMemberRole;
                                      void onAddOrUpdateMember(
                                        m.email,
                                        m.name,
                                        nextRole,
                                        isTeamScopedRole(nextRole) ? m.allowedTeamIds : []
                                      );
                                    }}
                                    className="text-[11px] font-bold px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                                  >
                                    <option value="team_editor">ویرایشگر تیم</option>
                                    <option value="team_viewer">مشاهده‌گر تیم</option>
                                    <option value="editor">ویرایشگر کل پرتفوی</option>
                                    <option value="viewer">مشاهده‌گر کل پرتفوی</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => onRemoveMember(m.email)}
                                    title="لغو دسترسی"
                                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11px] font-bold text-slate-600">
                                  {ROLE_SHORT_LABELS[m.role]}
                                </span>
                              )}
                            </div>
                          </div>

                          {isEditingThis && isAdmin && (
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                                {teamOptions.map((t) => {
                                  const checked = editingMemberTeamIds.includes(t.id);
                                  return (
                                    <label
                                      key={t.id}
                                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          setEditingMemberTeamIds((prev) =>
                                            prev.includes(t.id)
                                              ? prev.filter((id) => id !== t.id)
                                              : [...prev, t.id]
                                          )
                                        }
                                        className="accent-orange-600 rounded"
                                      />
                                      <span className="truncate">{t.name}</span>
                                    </label>
                                  );
                                })}
                              </div>
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (editingMemberTeamIds.length === 0) {
                                      setMemberError('حداقل یک تیم باید انتخاب شود.');
                                      return;
                                    }
                                    await onAddOrUpdateMember(
                                      m.email,
                                      m.name,
                                      m.role,
                                      editingMemberTeamIds
                                    );
                                    setEditingMemberEmail(null);
                                    setMemberNotice(`تیم‌های مجاز برای «${m.email}» بروزرسانی شد.`);
                                  }}
                                  className="px-3 py-1.5 text-[11px] font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                                >
                                  ذخیره تیم‌های مجاز
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section B: Portfolio-wide Basalam Colleagues */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold text-slate-700 flex items-center justify-between">
                  <span>همکاران باسلام / ۱۰۰ سلام (دسترسی کل پرتفوی)</span>
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                    {formatNumber(portfolioColleagues.length + 1, 0)} نفر
                  </span>
                </h3>

                {/* Bootstrap Admin Row */}
                <div className="p-3.5 bg-orange-50/60 border border-orange-200/80 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-orange-600" />
                      مدیر اصلی سیستم
                    </div>
                    <div className="text-[11px] font-mono-ltr text-slate-600 mt-0.5">
                      {ADMIN_BOOTSTRAP_EMAIL}
                    </div>
                  </div>
                  <span className="text-[11px] font-extrabold text-orange-700">
                    مدیر کل (Admin)
                  </span>
                </div>

                {portfolioColleagues.length > 0 && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {portfolioColleagues.map((m) => (
                      <div
                        key={m.email}
                        className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 truncate">
                            {m.name || m.email}
                          </div>
                          <div className="text-[11px] font-mono-ltr text-slate-500 truncate">
                            {m.email}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {isAdmin ? (
                            <>
                              <select
                                value={m.role}
                                onChange={(e) => {
                                  const nextRole = e.target.value as TeamMemberRole;
                                  if (isTeamScopedRole(nextRole)) {
                                    const fallbackTeamId = teamOptions[0]?.id;
                                    if (!fallbackTeamId) return;
                                    void onAddOrUpdateMember(m.email, m.name, nextRole, [
                                      fallbackTeamId,
                                    ]);
                                    setEditingMemberEmail(m.email);
                                    setEditingMemberTeamIds([fallbackTeamId]);
                                  } else {
                                    void onAddOrUpdateMember(m.email, m.name, nextRole, []);
                                  }
                                }}
                                className="text-[11px] font-bold px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                              >
                                <option value="editor">ویرایشگر کل پرتفوی</option>
                                <option value="viewer">مشاهده‌گر کل پرتفوی</option>
                                <option value="team_editor">تبدیل به ویرایشگر تیم</option>
                                <option value="team_viewer">تبدیل به مشاهده‌گر تیم</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => onRemoveMember(m.email)}
                                title="لغو دسترسی"
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] font-bold text-slate-600">
                              {ROLE_SHORT_LABELS[m.role]}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Dedicated Automatic Google Sheets Backup & 1-Click Restore */}
              <GoogleSheetsBackupPanel
                isReadOnly={isReadOnly}
                teamsCount={teams.length}
                momentsCount={moments.length}
                hasSheetsToken={hasSheetsToken}
                isConnectingSheets={isConnectingSheets}
                isBackingUp={isBackingUpSheet}
                isRestoring={isRestoringSheet}
                backupSheetConfig={backupSheetConfig}
                lastAutoBackupError={lastAutoBackupError}
                onConnectSheets={onConnectSheets}
                onCreateAndBackupSheet={onCreateAndBackupSheet}
                onLinkExistingBackupSheet={onLinkExistingBackupSheet}
                onRunManualBackup={onRunManualBackup}
                onToggleAutoBackup={onToggleAutoBackup}
                onToggleLegacyGasMirror={onToggleLegacyGasMirror}
                onRestoreFromBackupSheet={onRestoreFromBackupSheet}
              />

              {/* JSON Export Backup */}
              <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900">
                    دریافت فایل بکاپ کامل دیتابیس کلود (JSON)
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    شامل {formatNumber(teams.length, 0)} تیم و{' '}
                    {formatNumber(moments.length, 0)} گزارش ثبت‌شده در Firestore
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-orange-600" />
                  دانلود بکاپ JSON
                </button>
              </div>

              {/* Optional Legacy Sheet Import Tool */}
              <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl space-y-4">
                <div className="flex items-start gap-2.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-xs font-extrabold text-slate-900">
                      ایمپورت یک‌باره یا همگام‌سازی دستی از Google Sheets (اختیاری)
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-5">
                      برنامه در حالت عادی اصلاً منتظر گوگل شیت نمی‌ماند؛ اما اگر دیتای قدیمی در شیت دارید، با دکمه زیر می‌توانید آن را یک‌بار وارد Firestore کنید.
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="gas-url-input"
                    className="block text-[11px] font-bold text-slate-700 mb-1.5"
                  >
                    آدرس Web App URL گوگل شیت
                  </label>
                  <input
                    id="gas-url-input"
                    type="url"
                    dir="ltr"
                    value={draftUrl}
                    onChange={(e) => {
                      setDraftUrl(e.target.value);
                      setTestResult(null);
                    }}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full font-mono-ltr text-xs px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-orange-600"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={testing}
                      onClick={handleTest}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {testing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wifi className="w-3.5 h-3.5 text-orange-600" />
                      )}
                      تست اتصال شیت
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDraftUrl(DEFAULT_SCRIPT_URL);
                        setTestResult(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      آدرس پیش‌فرض
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={isImportingFromSheet}
                    onClick={async () => {
                      const clean = draftUrl.trim() || DEFAULT_SCRIPT_URL;
                      onSaveUrl(clean);
                      await onImportFromSheetToCloud(clean);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    {isImportingFromSheet ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    انتقال داده‌های شیت به کلود (Firestore)
                  </button>
                </div>

                {testResult && (
                  <div
                    className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                      testResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <span>{testResult.message}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
