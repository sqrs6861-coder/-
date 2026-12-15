import React, {useState} from 'react';
import {
  BarChart3,
  Building2,
  Bus,
  Calculator,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Copy,
  Download,
  FileSignature,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import {ROLE_LABELS} from '../db/seedData';
import {usePWAInstall, usePWAUpdate} from '../hooks/usePWA';
import type {ActiveTab, PermissionKey} from '../types/erp';
import {SalimBrandEmblem} from './BrandEmblem';

interface NavItem {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  requiredPerm: PermissionKey;
  icon: React.FC<{className?: string}>;
}

const NAV_ITEMS: NavItem[] = [
  {id: 'dashboard', label: 'لوحة المتابعة المركزية', shortLabel: 'الرئيسية', requiredPerm: 'view_dashboard', icon: LayoutDashboard},
  {id: 'reports', label: 'التقارير المتنوعة والمحاسبة', shortLabel: 'التقارير', requiredPerm: 'view_reports', icon: BarChart3},
  {id: 'search', label: 'البحث الشامل والسجل', shortLabel: 'بحث', requiredPerm: 'view_search', icon: Search},
  {id: 'trips', label: 'إدارة الرحلات والركاب', shortLabel: 'الرحلات', requiredPerm: 'manage_trips', icon: Bus},
  {id: 'parcels', label: 'الطرود ونقاط الاستلام', shortLabel: 'الطرود', requiredPerm: 'manage_parcels', icon: Package},
  {id: 'custody', label: 'عهد السائقين', shortLabel: 'العهد', requiredPerm: 'manage_custody', icon: Wallet},
  {id: 'settlements', label: 'التسوية اليومية للفروع', shortLabel: 'التسويات', requiredPerm: 'manage_settlements', icon: ClipboardCheck},
  {id: 'accounting', label: 'المحاسبة وتعدد العملات', shortLabel: 'المحاسبة', requiredPerm: 'manage_accounting', icon: Calculator},
  {id: 'hr_contracts', label: 'الموظفون والسائقون والعقود', shortLabel: 'العقود', requiredPerm: 'manage_hr_contracts', icon: FileSignature},
  {id: 'violations', label: 'المخالفات والجزاءات', shortLabel: 'المخالفات', requiredPerm: 'manage_violations', icon: ShieldAlert},
  {id: 'branches', label: 'الفروع ونقاط الخدمة', shortLabel: 'الفروع', requiredPerm: 'manage_branches', icon: Building2},
  {id: 'users', label: 'المستخدمون والصلاحيات', shortLabel: 'الصلاحيات', requiredPerm: 'manage_users', icon: Shield},
  {id: 'sync', label: 'إعدادات النظام والمزامنة', shortLabel: 'الإعدادات', requiredPerm: 'manage_settings', icon: Settings},
];

export const LayoutShell: React.FC<{children: React.ReactNode}> = ({children}) => {
  const {
    activeTab,
    setActiveTab,
    branches,
    currentUser,
    hasPermission,
    logoutUser,
    changeOwnPassword,
    settings,
    setActiveBranchId,
    isOnline,
    isSyncing,
    syncQueue,
    syncNow,
    whatsappDraft,
    setWhatsappDraft,
    toast,
    notify,
  } = useErp();

  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const {
    appVersion,
    needRefresh,
    checkingUpdate,
    checkForUpdates,
    applyUpdate,
  } = usePWAUpdate();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const handleManualUpdateCheck = async () => {
    const res = await checkForUpdates();
    if (res === 'updated') {
      notify('يتوفر تحديث جديد للتطبيق — اضغط «تطبيق التحديث الآن» لتفعيله');
    } else if (res === 'up_to_date') {
      notify('التطبيق يعمل حالياً بأحدث نسخة متاحة');
    } else if (res === 'offline') {
      notify('تعذر فحص التحديثات أثناء العمل بدون إنترنت', 'warning');
    } else {
      notify('النسخة الحالية جاهزة ومحدثة');
    }
  };
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [changePwModalOpen, setChangePwModalOpen] = useState(false);
  const [currentPwInput, setCurrentPwInput] = useState('');
  const [newPwInput, setNewPwInput] = useState('');
  const [confirmPwInput, setConfirmPwInput] = useState('');
  const [pwError, setPwError] = useState('');

  const visibleNavItems = NAV_ITEMS.filter(
    (item) =>
      hasPermission(item.requiredPerm) ||
      (item.id === 'reports' && hasPermission('view_daily_report')) ||
      (currentUser.role === 'auditor' && ['dashboard', 'reports', 'search', 'violations'].includes(item.id))
  );

  const activeBranchName =
    settings.activeBranchId === 'ALL'
      ? 'الإدارة العامة والمركز الرئيسي — كافة الفروع'
      : branches.find((b) => b.id === settings.activeBranchId)?.name || 'الإدارة العامة';

  const copyWhatsApp = async () => {
    if (!whatsappDraft) return;
    try {
      await navigator.clipboard.writeText(whatsappDraft.text);
      notify('تم نسخ نص رسالة واتساب بنجاح');
    } catch {
      notify('تعذر النسخ التلقائي — يمكنك التحديد والنسخ يدوياً', 'warning');
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (newPwInput.trim() !== confirmPwInput.trim()) {
      setPwError('كلمة المرور الجديدة وتأكيدها غير متطابقتين');
      return;
    }
    const res = await changeOwnPassword(currentPwInput, newPwInput);
    if (!res.ok) {
      setPwError(res.error || 'تعذر تغيير كلمة المرور');
      return;
    }
    setCurrentPwInput('');
    setNewPwInput('');
    setConfirmPwInput('');
    setChangePwModalOpen(false);
  };

  return (
    <div className="no-print min-h-screen w-full overflow-x-hidden flex flex-col lg:flex-row bg-[#F4F6F9] text-slate-900">
      {/* Desktop Right Sidebar (RTL) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#0F2744] text-slate-100 border-l border-[#1E3A5F] sticky top-0 h-screen">
        {/* Brand Block */}
        <div className="px-4 py-3.5 border-b border-[#1E3A5F]">
          <div className="flex items-center gap-3">
            <SalimBrandEmblem size={44} />
            <div className="min-w-0">
              <div className="font-display font-bold text-lg text-white leading-tight truncate">
                سليم للنقل
              </div>
              <div className="text-[11px] text-slate-300 truncate mt-0.5">
                لخدمات النقل والطرود الداخلية
              </div>
            </div>
          </div>
        </div>

        {/* Active User Identity Banner */}
        <div className="mx-3 mt-3 px-3 py-2.5 rounded-lg bg-[#16365D] border border-blue-400/25 text-right space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-blue-200">
            <span className="font-mono-num">{currentUser.employeeCode || currentUser.username}</span>
            <button
              type="button"
              onClick={() => {
                setPwError('');
                setCurrentPwInput('');
                setNewPwInput('');
                setConfirmPwInput('');
                setChangePwModalOpen(true);
              }}
              className="text-[10px] text-amber-200 hover:text-white underline"
            >
              تغيير كلمة المرور
            </button>
          </div>
          <div className="text-xs font-bold text-white truncate">{currentUser.fullName}</div>
          <div className="text-[10px] text-slate-300 truncate">
            {currentUser.jobTitle || ROLE_LABELS[currentUser.role]}
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-right ${
                  active
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-slate-300 hover:bg-[#16365D] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'sync' && syncQueue.length > 0 && (
                  <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-bold">
                    {syncQueue.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Offline / Sync Summary Footer */}
        <div className="p-4 border-t border-[#1E3A5F] bg-[#0B1D33] text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-slate-300">حالة الاتصال:</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              {isOnline ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-blue-300" />
                  <span>متصل بالشبكة</span>
                </>
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5 text-red-400" />
                  <span className="text-red-300">عمل محلي دون إنترنت</span>
                </>
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-300">السجلات المعلقة:</span>
            <span className="font-mono-num font-semibold text-amber-300">
              {syncQueue.length} عملية
            </span>
          </div>
          <button
            onClick={() => void syncNow()}
            disabled={isSyncing}
            className="w-full mt-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#16365D] hover:bg-[#1E487A] text-white text-xs font-semibold border border-blue-400/30 transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'جاري المزامنة...' : 'مزامنة المركز الآن'}</span>
          </button>
          <div className="pt-1 border-t border-[#1E3A5F] flex items-center justify-between gap-2 text-[10px] text-slate-300">
            <span className="font-mono-num truncate" title={`إصدار التطبيق ${appVersion}`}>
              إصدار: {appVersion}
            </span>
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => (needRefresh ? void applyUpdate() : void handleManualUpdateCheck())}
              className={`px-2 py-1 rounded text-[10px] font-bold whitespace-nowrap transition-colors ${
                needRefresh
                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'bg-[#16365D] text-blue-200 hover:text-white border border-blue-400/20'
              }`}
            >
              {needRefresh ? 'تطبيق التحديث' : checkingUpdate ? 'فحص...' : 'فحص التحديث'}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 lg:pb-0">
        {/* Top Bar (Single Row) */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden shrink-0">
              <SalimBrandEmblem size={32} variant="inverse" />
            </div>
            <span className="hidden sm:inline lg:hidden font-display font-bold text-base text-[#0F2744] whitespace-nowrap shrink-0">
              سليم للنقل
            </span>
            <div className="hidden sm:flex items-center gap-2 text-sm text-slate-600 min-w-0">
              <FileSpreadsheet className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              <span className="font-semibold text-slate-900 truncate">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label ||
                  (activeTab === 'daily_report' ? 'التقرير اليومي الشامل' : '')}
              </span>
              <span className="text-slate-300">/</span>
              <span className="text-xs text-slate-500 truncate">{activeBranchName}</span>
            </div>
          </div>

          {/* Right Controls: User Identity + Password Change + Logout + Branch Context Switcher + Sync */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => {
                setPwError('');
                setCurrentPwInput('');
                setNewPwInput('');
                setConfirmPwInput('');
                setChangePwModalOpen(true);
              }}
              title="حساب الموظف وتغيير كلمة المرور"
              className="h-9 px-2 sm:px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span className="hidden md:inline max-w-[130px] truncate">{currentUser.fullName}</span>
              <span className="hidden sm:inline md:hidden">الحساب</span>
            </button>

            <button
              type="button"
              onClick={logoutUser}
              title="تسجيل الخروج والدخول بحساب موظف آخر"
              className="h-9 px-2 sm:px-2.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">خروج</span>
            </button>

            <label htmlFor="branch-scope-select" className="sr-only">
              نطاق الفرع العامل
            </label>
            <select
              id="branch-scope-select"
              value={settings.activeBranchId}
              disabled={currentUser.assignedBranchId !== 'ALL'}
              onChange={(e) => void setActiveBranchId(e.target.value)}
              className="h-9 max-w-[105px] sm:max-w-[205px] rounded-md border border-slate-300 bg-slate-50 px-2 sm:px-2.5 text-xs font-semibold text-slate-800 focus:border-[#1D4ED8] focus:outline-none disabled:opacity-75"
            >
              {currentUser.assignedBranchId === 'ALL' && (
                <option value="ALL">الإدارة العامة والمركز الرئيسي — كافة الفروع</option>
              )}
              {branches
                .filter((br) => currentUser.assignedBranchId === 'ALL' || br.id === currentUser.assignedBranchId)
                .map((br) => (
                  <option key={br.id} value={br.id}>
                    {br.name}
                  </option>
                ))}
            </select>

            <button
              onClick={() => void syncNow()}
              disabled={isSyncing}
              title="مزامنة السجلات المعلقة"
              className={`h-9 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                isOnline
                  ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  : 'border-red-300 bg-red-50 text-red-800'
              }`}
            >
              {isOnline ? (
                <Cloud className="w-4 h-4 text-[#1D4ED8]" />
              ) : (
                <CloudOff className="w-4 h-4 text-red-700" />
              )}
              <span className="hidden xl:inline">
                {isSyncing ? 'مزامنة...' : isOnline ? 'متصل' : 'غير متصل'}
              </span>
              {syncQueue.length > 0 && (
                <span className="font-mono-num px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[11px]">
                  {syncQueue.length}
                </span>
              )}
            </button>

            {!isInstalled ? (
              <button
                type="button"
                onClick={() => {
                  if (isInstallable) {
                    void install();
                  } else {
                    setShowIOSGuide(true);
                  }
                }}
                title="تثبيت النظام كتطبيق على الجهاز أو الهاتف"
                className="h-9 px-2.5 sm:px-3 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">تثبيت كتطبيق</span>
                <span className="sm:hidden">تثبيت</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => (needRefresh ? void applyUpdate() : void handleManualUpdateCheck())}
                title="التحقق من تحديثات التطبيق المثبت وتطبيق التعديلات"
                className={`h-9 px-2.5 sm:px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  needRefresh
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-[#0F2744] hover:bg-[#16365D] text-white'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{needRefresh ? 'تحديث متاح' : 'تحديث النسخة'}</span>
                <span className="sm:hidden">{needRefresh ? 'تحديث' : 'تحديث'}</span>
              </button>
            )}
          </div>
        </header>

        {/* Live PWA Update Available Banner */}
        {needRefresh && (
          <div className="bg-blue-50 border-b border-blue-300 px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0F2744]">
            <div className="flex items-center gap-2 font-semibold">
              <RefreshCw className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              <span>
                يتوفر تحديث وتعديلات جديدة لتطبيق «سليم للنقل» — يُحفظ كامل عملك وسجلاتك دون أي فقد عند التحديث.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void applyUpdate()}
              className="px-3.5 py-1.5 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-[11px] font-bold whitespace-nowrap shrink-0"
            >
              تطبيق التحديث الآن
            </button>
          </div>
        )}

        {/* Explicit Offline Banner */}
        {!isOnline && (
          <div className="bg-amber-100 border-b border-amber-300 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-center gap-2 font-semibold">
              <CloudOff className="w-4 h-4 text-red-700 shrink-0" />
              <span>
                وضع العمل المحلي بدون إنترنت — يتم حفظ جميع السندات والتذاكر والطرود والقيود محلياً وستُزامن تلقائياً فور عودة الاتصال.
              </span>
            </div>
            {syncQueue.length > 0 && (
              <span className="font-mono-num px-2 py-0.5 rounded bg-white border border-amber-300 font-bold text-[11px]">
                {syncQueue.length} عملية بانتظار المزامنة
              </span>
            )}
          </div>
        )}

        {/* Default Password Reminder Banner */}
        {currentUser.mustChangePassword && (
          <div className="bg-amber-50 border-b border-amber-300 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-950 font-semibold">
              <KeyRound className="w-4 h-4 text-amber-800 shrink-0" />
              <span>
                تنبيه الأمان: حسابك ({currentUser.username}) يستخدم كلمة المرور الافتراضية (<span className="font-mono-num">12345</span>). يرجى تغييرها لحفظ خصوصية عملياتك.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPwError('');
                setCurrentPwInput('12345');
                setNewPwInput('');
                setConfirmPwInput('');
                setChangePwModalOpen(true);
              }}
              className="px-3 py-1 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
            >
              تغيير كلمة المرور الآن
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-3 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Android / Mobile Fixed Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 grid grid-cols-5 h-16">
        {visibleNavItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id);
                setMobileDrawerOpen(false);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                active ? 'text-[#1D4ED8] bg-blue-50/70' : 'text-slate-600'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          onClick={() => setMobileDrawerOpen(true)}
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-slate-600"
        >
          <Menu className="w-5 h-5" />
          <span>القائمة</span>
        </button>
      </nav>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/50 flex items-end">
          <div className="w-full bg-white rounded-t-2xl p-4 border-t border-slate-200 space-y-2 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div>
                <div className="font-display font-bold text-base text-[#0F2744]">القائمة التشغيلية</div>
                <div className="text-[11px] text-slate-500">
                  {currentUser.fullName} — {ROLE_LABELS[currentUser.role]}
                </div>
              </div>
              <button
                onClick={() => setMobileDrawerOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-semibold ${
                      active ? 'bg-[#0F2744] text-white' : 'bg-slate-50 text-slate-800 border border-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono-num text-slate-500">نسخة التطبيق: {appVersion}</span>
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => {
                  setMobileDrawerOpen(false);
                  if (needRefresh) {
                    void applyUpdate();
                  } else {
                    void handleManualUpdateCheck();
                  }
                }}
                className="px-3 py-2 rounded-lg bg-[#0F2744] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                <span>{needRefresh ? 'تطبيق التحديث الآن' : 'فحص التحديثات'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {changePwModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleChangePasswordSubmit(e)}
            className="bg-white border border-slate-300 rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0F2744]" />
                <h3 className="font-display font-bold text-base text-[#0F2744]">
                  تغيير كلمة المرور — {currentUser.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChangePwModalOpen(false)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pwError && (
              <div className="bg-red-50 border border-red-300 rounded p-2.5 text-xs font-semibold text-red-800">
                {pwError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">كلمة المرور الحالية</label>
                <input
                  type="password"
                  required
                  value={currentPwInput}
                  onChange={(e) => setCurrentPwInput(e.target.value)}
                  placeholder="أدخل كلمة المرور الحالية (12345 عند أول دخول)"
                  className="w-full h-10 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">كلمة المرور الجديدة</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPwInput}
                  onChange={(e) => setNewPwInput(e.target.value)}
                  placeholder="4 خانات أو أكثر (غير 12345)"
                  className="w-full h-10 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تأكيد كلمة المرور الجديدة</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={confirmPwInput}
                  onChange={(e) => setConfirmPwInput(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور الجديدة"
                  className="w-full h-10 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setChangePwModalOpen(false)}
                className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#0F2744] text-white text-xs font-semibold"
              >
                حفظ كلمة المرور الجديدة
              </button>
            </div>
          </form>
        </div>
      )}

      {/* WhatsApp Message Preview Modal */}
      {whatsappDraft && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 rounded-lg max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#1D4ED8]" />
                <h3 className="font-display font-bold text-base text-[#0F2744]">
                  {whatsappDraft.title}
                </h3>
              </div>
              <button
                onClick={() => setWhatsappDraft(null)}
                className="p-1.5 rounded hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              readOnly
              value={whatsappDraft.text}
              rows={9}
              className="w-full rounded-md border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 leading-relaxed focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                {whatsappDraft.phone ? `رقم المستهدف: ${whatsappDraft.phone}` : 'نص منسق جاهز للإرسال'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setWhatsappDraft(null)}
                  className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  إغلاق
                </button>
                <button
                  onClick={() => void copyWhatsApp()}
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ الرسالة</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PWA Install Guide Modal (iOS / Android / Desktop) */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-300 max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
              <SalimBrandEmblem size={44} variant="inverse" />
              <div>
                <h3 className="font-display font-bold text-base text-[#0F2744]">
                  تثبيت تطبيق «سليم للنقل»
                </h3>
                <p className="text-[11px] text-slate-500">
                  يعمل كتطبيق مستقل مع حفظ البيانات والعمل بدون إنترنت
                </p>
              </div>
            </div>
            {isIOS ? (
              <p className="text-xs text-slate-700 leading-relaxed">
                1. اضغط على زر <strong>المشاركة (Share)</strong> في شريط متصفح Safari.
                <br />
                2. اختر <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong> ثم اضغط «إضافة».
              </p>
            ) : (
              <div className="text-xs text-slate-700 leading-relaxed space-y-2">
                <p>لتثبيت النظام كتطبيق على الكمبيوتر أو الهاتف:</p>
                <p>
                  • <strong>على الكمبيوتر (Chrome / Edge):</strong> اضغط على أيقونة التثبيت في يمين شريط العنوان، أو افتح قائمة المتصفح (⋮) واختر <strong>«تثبيت سليم للنقل» (Install app)</strong>.
                </p>
                <p>
                  • <strong>على الأندرويد (Chrome):</strong> افتح قائمة المتصفح (⋮) واختر <strong>«تثبيت التطبيق»</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.
                </p>
              </div>
            )}
            <button
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
            >
              فهمت
            </button>
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`fixed bottom-20 lg:bottom-5 left-4 z-50 px-4 py-2.5 rounded-md border text-xs font-semibold shadow-sm ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-300 text-red-900'
              : toast.tone === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-[#0F2744] border-[#1E3A5F] text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};
