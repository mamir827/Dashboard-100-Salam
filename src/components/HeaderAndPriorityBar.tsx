import {
  ArrowRight,
  Cloud,
  CloudOff,
  DatabaseBackup,
  Layers,
  LogIn,
  LogOut,
  RefreshCw,
  Settings2,
  Star,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { MacroTabView, TeamRecord } from '../types/portfolio';
import { TeamLogo } from './TeamLogo';

interface HeaderAndPriorityBarProps {
  activeMacroTab: MacroTabView;
  selectedTeam: TeamRecord | null;
  starredTeams: TeamRecord[];
  isLoading: boolean;
  cloudUser: User | null;
  isAuthReady: boolean;
  isTeamPortalMode?: boolean;
  portalTeams?: TeamRecord[];
  isAutoBackupActive?: boolean;
  isBackingUpSheet?: boolean;
  onSelectMacroTab: (tab: MacroTabView) => void;
  onGoHome: () => void;
  onSelectTeam: (teamId: string) => void;
  onRefresh: () => void;
  onOpenScriptSettings: () => void;
  onOpenBackupSettings?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function HeaderAndPriorityBar({
  activeMacroTab,
  selectedTeam,
  starredTeams,
  isLoading,
  cloudUser,
  isAuthReady,
  isTeamPortalMode = false,
  portalTeams = [],
  isAutoBackupActive = false,
  isBackingUpSheet = false,
  onSelectMacroTab,
  onGoHome,
  onSelectTeam,
  onRefresh,
  onOpenScriptSettings,
  onOpenBackupSettings,
  onSignIn,
  onSignOut,
}: HeaderAndPriorityBarProps) {
  return (
    <div className="no-print">
      {/* Top Navigation Bar: Crisp 3-Zone Header */}
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200/90 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Identity */}
          <button
            type="button"
            onClick={isTeamPortalMode ? undefined : onGoHome}
            className={`inline-flex items-center gap-2.5 text-slate-900 transition-colors whitespace-nowrap shrink-0 text-right group ${
              isTeamPortalMode ? 'cursor-default' : 'hover:text-orange-600 cursor-pointer'
            }`}
          >
            <span className="w-8 h-8 rounded-xl bg-slate-900 group-hover:bg-orange-600 text-white flex items-center justify-center transition-colors shrink-0">
              <Layers className="w-4 h-4" />
            </span>
            <span className="flex items-baseline gap-1.5">
              <span className="text-base sm:text-lg font-extrabold tracking-tight">۱۰۰ سلام</span>
              <span className="hidden sm:inline text-xs font-medium text-slate-400">·</span>
              <span className="hidden sm:inline text-xs font-semibold text-slate-500">
                {isTeamPortalMode ? 'پنل اختصاصی تیم' : 'پرتفوی باسلام'}
              </span>
            </span>
          </button>

          {/* Zone 2: Navigation / Context Breadcrumb */}
          {isTeamPortalMode ? (
            <nav className="hidden md:flex items-center gap-2 text-xs font-medium text-slate-600">
              {portalTeams.length > 1 ? (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                  {portalTeams.map((t) => {
                    const isActive = selectedTeam?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectTeam(t.id)}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                </div>
              ) : selectedTeam ? (
                <span className="text-slate-900 font-bold whitespace-nowrap shrink-0">
                  داشبورد تیم {selectedTeam.name}
                </span>
              ) : null}
            </nav>
          ) : selectedTeam ? (
            <nav className="hidden md:flex items-center gap-3 text-xs font-medium text-slate-500">
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex items-center gap-1.5 text-slate-600 hover:text-orange-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                بازگشت به پرتفوی
              </button>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="text-slate-900 font-bold whitespace-nowrap shrink-0">
                {selectedTeam.name}
              </span>
            </nav>
          ) : (
            <nav className="hidden md:flex items-center gap-7 h-full text-xs sm:text-sm font-medium text-slate-500">
              {(
                [
                  { key: 'portfolio', label: 'پرتفوی ۱۰۰ سلام' },
                  { key: 'weekly', label: 'جلسه پرتفو' },
                  { key: 'teams', label: 'تیم‌ها و برد' },
                  { key: 'overview', label: 'نمای کلی و آمار' },
                  { key: 'tasks', label: 'تسک‌منیجر' },
                  { key: 'meetings', label: 'صورت‌جلسات AI' },
                ] as Array<{ key: MacroTabView; label: string }>
              ).map((item) => {
                const isActive = activeMacroTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectMacroTab(item.key)}
                    className={`relative h-full inline-flex items-center transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'text-slate-900 font-bold'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                    {isActive && (
                      <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-orange-600 rounded-t-full" />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Cloud Auth + Access Control */}
          <div className="flex items-center gap-2 shrink-0">
            {isAuthReady &&
              (cloudUser ? (
                <div className="inline-flex items-center gap-2 px-2.5 py-1.5 bg-emerald-50/80 border border-emerald-200/80 rounded-xl">
                  <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="hidden xl:inline text-[11px] font-semibold text-emerald-950 max-w-[140px] truncate">
                    {cloudUser.displayName || cloudUser.email}
                  </span>
                  <button
                    type="button"
                    onClick={onSignOut}
                    title="خروج از حساب گوگل"
                    className="p-1 text-emerald-700 hover:text-red-600 rounded-md hover:bg-white/70 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  title="ورود با اکانت گوگل برای دسترسی به پرتفوی ابری"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-orange-700 bg-orange-50/90 border border-orange-200 hover:bg-orange-100 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">ورود با گوگل</span>
                  <span className="sm:hidden">ورود</span>
                </button>
              ))}

            {!isAuthReady && (
              <span className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-slate-400">
                <CloudOff className="w-3.5 h-3.5" />
              </span>
            )}

            {!isTeamPortalMode && (
              <>
                {onOpenBackupSettings && (
                  <button
                    type="button"
                    onClick={onOpenBackupSettings}
                    title={
                      isBackingUpSheet
                        ? 'در حال ذخیره بکاپ روی گوگل شیت...'
                        : isAutoBackupActive
                        ? 'بکاپ خودکار گوگل شیت فعال است'
                        : 'تنظیمات بکاپ خودکار گوگل شیت و بازیابی'
                    }
                    className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isAutoBackupActive
                        ? 'text-emerald-800 bg-emerald-50/90 hover:bg-emerald-100 border-emerald-200'
                        : 'text-slate-700 bg-slate-100/90 hover:bg-slate-200/80 border-slate-200/60'
                    }`}
                  >
                    <DatabaseBackup
                      className={`w-3.5 h-3.5 ${
                        isBackingUpSheet
                          ? 'animate-pulse text-orange-600'
                          : isAutoBackupActive
                          ? 'text-emerald-600'
                          : 'text-slate-500'
                      }`}
                    />
                    <span>{isBackingUpSheet ? 'در حال بکاپ...' : 'بکاپ شیت'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isLoading}
                  title="بررسی اتصال و همگام‌سازی کلود"
                  className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100/90 hover:bg-slate-200/80 border border-slate-200/60 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>بروزرسانی</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenScriptSettings}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5 text-orange-400" />
                  <span className="hidden md:inline">کلود و دسترسی‌ها</span>
                  <span className="md:hidden">تنظیمات</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Mobile Secondary Navigation Strip */}
        {isTeamPortalMode ? (
          portalTeams.length > 1 ? (
            <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-2 overflow-x-auto bg-white">
              {portalTeams.map((t) => {
                const isActive = selectedTeam?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTeam(t.id)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 bg-slate-100/80 hover:text-slate-900'
                    }`}
                  >
                    {t.name}
                  </button>
                );
              })}
            </div>
          ) : null
        ) : (
          <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-2 overflow-x-auto bg-white">
            {selectedTeam ? (
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-orange-600 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                بازگشت به پرتفوی / {selectedTeam.name}
              </button>
            ) : (
              (
                [
                  { key: 'portfolio', label: 'پرتفوی ۱۰۰ سلام' },
                  { key: 'weekly', label: 'جلسه پرتفو' },
                  { key: 'teams', label: 'تیم‌ها و برد' },
                  { key: 'overview', label: 'نمای کلی و آمار' },
                  { key: 'tasks', label: 'تسک‌منیجر' },
                  { key: 'meetings', label: 'صورت‌جلسات AI' },
                ] as Array<{ key: MacroTabView; label: string }>
              ).map((item) => {
                const isActive = activeMacroTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectMacroTab(item.key)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 bg-slate-100/80 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })
            )}
          </div>
        )}
      </header>

      {/* Golden High-Priority Quick Switch Bar (Portfolio colleagues only) */}
      {!isTeamPortalMode && (
        <section
          aria-label="تیم‌های اولویت بالا"
          className="bg-gradient-to-l from-[#FFFDF7] via-amber-50/75 to-[#FFFBEB] border-b border-amber-200/80"
        >
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-3.5 overflow-x-auto">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-950 whitespace-nowrap shrink-0 pl-2 border-l border-amber-200/90">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span>اولویت بالا</span>
            </div>

            {starredTeams.length === 0 ? (
              <span className="text-xs text-amber-900/70 whitespace-nowrap">
                هنوز تیمی ستاره‌دار نشده است — برای دسترسی سریع، ستاره کنار نام تیم‌ها را فعال کنید.
              </span>
            ) : (
              <div className="flex items-center gap-2">
                {starredTeams.map((team) => {
                  const isActive = selectedTeam?.id === team.id;
                  return (
                    <button
                      key={team.id}
                      type="button"
                      onClick={() => onSelectTeam(team.id)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-white/95 text-slate-800 border-amber-200/90 hover:border-amber-400 hover:bg-white'
                      }`}
                    >
                      <TeamLogo logoUrl={team.logoUrl} name={team.name} size="sm" />
                      <span>{team.name}</span>
                      <span
                        className={`text-[11px] font-medium ${
                          isActive ? 'text-orange-400' : 'text-slate-400'
                        }`}
                      >
                        · {team.stage}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
