import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  BellRing,
  Building2,
  Bus,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Copy,
  FileSignature,
  FileSpreadsheet,
  Fingerprint,
  Info,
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
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import {ROLE_LABELS} from '../db/seedData';
import {usePWAInstall, usePWAUpdate} from '../hooks/usePWA';
import type {ActiveTab, PermissionKey} from '../types/erp';
import {
  enrollUserBiometric,
  getEnrolledBiometrics,
  isPlatformBiometricAvailable,
  removeUserBiometric,
} from '../utils/biometricAuth';
import {getInitialFirstNamePassword} from '../utils/passwordUtils';
import {computeUserAlerts, type UserAlertItem} from '../utils/userAlerts';
import {SalimBrandEmblem} from './BrandEmblem';
import {PWAInstallButton} from './PWAInstallControl';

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
    trips,
    bookings,
    parcels,
    custodies,
    settlements,
    contracts,
    violations,
    bonuses,
    payrolls,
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

  const {isInstalled} = usePWAInstall();
  const {
    appVersion,
    needRefresh,
    checkingUpdate,
    checkForUpdates,
    applyUpdate,
  } = usePWAUpdate();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [alertsDrawerOpen, setAlertsDrawerOpen] = useState(false);
  const [alertSummaryDismissed, setAlertSummaryDismissed] = useState(false);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const lastAlertUserRef = useRef<string>('');
  const notifiedBrowserSessionRef = useRef<string>('');

  const allUserAlerts = useMemo(
    () =>
      computeUserAlerts({
        currentUser,
        activeBranchId: settings.activeBranchId,
        branches,
        trips,
        bookings,
        parcels,
        custodies,
        settlements,
        contracts,
        violations,
        bonuses,
        payrolls,
        syncQueueCount: syncQueue.length,
      }),
    [
      currentUser,
      settings.activeBranchId,
      branches,
      trips,
      bookings,
      parcels,
      custodies,
      settlements,
      contracts,
      violations,
      bonuses,
      payrolls,
      syncQueue.length,
    ]
  );

  const visibleAlerts = useMemo(
    () => allUserAlerts.filter((a) => !dismissedAlertIds.includes(a.id)),
    [allUserAlerts, dismissedAlertIds]
  );

  const criticalAlertsCount = useMemo(
    () => visibleAlerts.filter((a) => a.severity === 'critical').length,
    [visibleAlerts]
  );

  // Auto-open alert summary bar whenever user logs in or switches account
  useEffect(() => {
    if (lastAlertUserRef.current !== currentUser.id) {
      lastAlertUserRef.current = currentUser.id;
      setAlertSummaryDismissed(false);
      setDismissedAlertIds([]);
      setAlertsDrawerOpen(false);
    }
  }, [currentUser.id]);

  // If browser notifications are already granted, deliver one concise desktop/mobile notification on open per user session
  useEffect(() => {
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      visibleAlerts.length > 0 &&
      notifiedBrowserSessionRef.current !== currentUser.id
    ) {
      notifiedBrowserSessionRef.current = currentUser.id;
      try {
        new Notification(`تنبيهات ${currentUser.fullName} — سليم للنقل`, {
          body: `لديك ${visibleAlerts.length} تنبيهات نشطة: ${visibleAlerts[0].title}`,
          tag: `salim-erp-alerts-${currentUser.id}`,
        });
      } catch {
        // Ignore browsers blocking background Notification constructor
      }
    }
  }, [currentUser.id, currentUser.fullName, visibleAlerts]);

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
  const [changePwModalOpen, setChangePwModalOpen] = useState(false);
  const [currentPwInput, setCurrentPwInput] = useState('');
  const [newPwInput, setNewPwInput] = useState('');
  const [confirmPwInput, setConfirmPwInput] = useState('');
  const [pwError, setPwError] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioListVersion, setBioListVersion] = useState(0);

  const initialFirstPass = useMemo(
    () => getInitialFirstNamePassword(currentUser),
    [currentUser]
  );

  useEffect(() => {
    let active = true;
    void isPlatformBiometricAvailable().then((ok) => {
      if (active) setBioAvailable(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const currentUserBiometric = useMemo(() => {
    void bioListVersion;
    return getEnrolledBiometrics().find((b) => b.userId === currentUser.id) || null;
  }, [currentUser.id, bioListVersion]);

  const isMandatoryPwChange = Boolean(currentUser.mustChangePassword);
  const effectiveChangePwModalOpen = changePwModalOpen || isMandatoryPwChange;

  useEffect(() => {
    if (currentUser.mustChangePassword) {
      setCurrentPwInput(initialFirstPass);
      setNewPwInput('');
      setConfirmPwInput('');
      setPwError('');
    }
  }, [currentUser.id, currentUser.mustChangePassword, initialFirstPass]);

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

  const handleAlertAction = (alert: UserAlertItem) => {
    setAlertsDrawerOpen(false);
    if (alert.actionType === 'change_password') {
      setPwError('');
      setCurrentPwInput(currentUser.mustChangePassword ? initialFirstPass : '');
      setNewPwInput('');
      setConfirmPwInput('');
      setChangePwModalOpen(true);
      return;
    }
    setActiveTab(alert.targetTab);
  };

  const handleEnrollBiometric = async () => {
    setBioBusy(true);
    try {
      const res = await enrollUserBiometric(currentUser);
      if (res.ok) {
        setBioListVersion((v) => v + 1);
        notify(`تم ربط البصمة الحيوية بنجاح لحساب ${currentUser.fullName} على هذا الجهاز`);
      } else {
        notify(res.error || 'تعذر تفعيل البصمة الحيوية', 'warning');
      }
    } finally {
      setBioBusy(false);
    }
  };

  const handleRemoveBiometric = () => {
    removeUserBiometric(currentUser.id);
    setBioListVersion((v) => v + 1);
    notify('تم إلغاء ربط البصمة الحيوية من هذا الجهاز');
  };

  const handleDismissAlert = (alertId: string) => {
    setDismissedAlertIds((prev) => (prev.includes(alertId) ? prev : [...prev, alertId]));
  };

  const handleEnableBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      notify('المتصفح الحالي لا يدعم إشعارات الجهاز المنبثقة — ستظهر جميع التنبيهات داخل التطبيق دائماً', 'warning');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        notify('تم تفعيل إشعارات الجهاز لتنبيهاتك التشغيلية بنجاح');
        if (visibleAlerts.length > 0) {
          new Notification(`سليم للنقل — ${currentUser.fullName}`, {
            body: `توجد ${visibleAlerts.length} تنبيهات تخص حسابك: ${visibleAlerts[0].title}`,
          });
        }
      } else {
        notify('لم يتم السماح بإشعارات المتصفح — تبقى التنبيهات ظاهرة دائماً داخل التطبيق', 'warning');
      }
    } catch {
      notify('تعذر طلب إذن الإشعارات من المتصفح', 'warning');
    }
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
          <PWAInstallButton variant="sidebar" />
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
        {/* Top Bar (Clean Single-Row Alignment Across Mobile, iPad & Desktop) */}
        <header className="sticky top-0 z-30 min-h-14 bg-white border-b border-slate-200 px-2.5 sm:px-4 md:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="فتح القائمة الجانبية"
              className="lg:hidden h-9 w-9 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-[#0F2744] shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="lg:hidden shrink-0">
              <SalimBrandEmblem size={32} variant="inverse" />
            </div>
            <span className="hidden sm:inline lg:hidden font-display font-bold text-sm text-[#0F2744] whitespace-nowrap shrink-0">
              سليم للنقل
            </span>
            <div className="hidden md:flex items-center gap-2 text-sm text-slate-600 min-w-0">
              <FileSpreadsheet className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              <span className="font-semibold text-slate-900 truncate">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label ||
                  (activeTab === 'daily_report' ? 'التقرير اليومي الشامل' : '')}
              </span>
              <span className="text-slate-300">/</span>
              <span className="text-xs text-slate-500 truncate">{activeBranchName}</span>
            </div>
          </div>

          {/* Right Controls: User Alerts Bell + User Identity + Logout + Branch Context Switcher + Sync */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setAlertsDrawerOpen(true)}
              title={`تنبيهات ${currentUser.fullName} (${visibleAlerts.length})`}
              className={`relative h-9 px-2 sm:px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                criticalAlertsCount > 0
                  ? 'border-red-300 bg-red-50 text-red-900 hover:bg-red-100'
                  : visibleAlerts.length > 0
                  ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {visibleAlerts.length > 0 ? (
                <BellRing className="w-4 h-4 shrink-0" />
              ) : (
                <Bell className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden md:inline">التنبيهات</span>
              {visibleAlerts.length > 0 && (
                <span
                  className={`font-mono-num px-1.5 py-0.2 rounded text-[11px] font-bold ${
                    criticalAlertsCount > 0
                      ? 'bg-red-600 text-white'
                      : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  {visibleAlerts.length}
                </span>
              )}
            </button>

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
              <PWAInstallButton variant="header" />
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
                تنبيه الأمان: حسابك ({currentUser.fullName}) يستخدم كلمة المرور الأولية (<strong>{initialFirstPass}</strong>). يرجى تغييرها الآن وتظهر حالتها في قائمة المستخدمين.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPwError('');
                setCurrentPwInput(initialFirstPass);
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

        {/* Per-User Operational Alerts Summary Bar (Active Across All Views on App Open) */}
        {visibleAlerts.length > 0 && !alertSummaryDismissed && (
          <div
            className={`border-b px-3 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs ${
              criticalAlertsCount > 0
                ? 'bg-red-50/95 border-red-300 text-red-950'
                : 'bg-blue-50/95 border-blue-200 text-[#0F2744]'
            }`}
          >
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <BellRing
                className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                  criticalAlertsCount > 0 ? 'text-red-700' : 'text-[#1D4ED8]'
                }`}
              />
              <div className="min-w-0 space-y-0.5">
                <div className="font-bold flex flex-wrap items-center gap-1.5">
                  <span>تنبيهات مخصصة لحسابك ({currentUser.fullName}):</span>
                  <span className="font-mono-num px-1.5 py-0.5 rounded bg-white border border-slate-300 text-[11px]">
                    {visibleAlerts.length} تنبيه
                  </span>
                  {criticalAlertsCount > 0 && (
                    <span className="font-mono-num px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px]">
                      {criticalAlertsCount} عاجل
                    </span>
                  )}
                </div>
                <div className="text-[11px] opacity-90 truncate">
                  الأولوية الآن: <span className="font-semibold">{visibleAlerts[0].title}</span> — {visibleAlerts[0].description}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleAlertAction(visibleAlerts[0])}
                className="px-2.5 py-1 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <span>معالجة الأول</span>
                <ArrowLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setAlertsDrawerOpen(true)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2744] text-[11px] font-semibold"
              >
                عرض الكل ({visibleAlerts.length})
              </button>
              <button
                type="button"
                onClick={() => setAlertSummaryDismissed(true)}
                className="px-2 py-1 rounded text-[11px] text-slate-600 hover:bg-white/80"
                title="إخفاء الشريط مع إبقاء التنبيهات في الجرس العلوي"
              >
                إخفاء الآن
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-2.5 sm:p-4 md:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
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
            {!isInstalled && (
              <div className="pt-2 border-t border-slate-200">
                <PWAInstallButton
                  variant="sidebar"
                  onAfterClick={() => setMobileDrawerOpen(false)}
                />
              </div>
            )}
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

      {/* Change Password Modal (Mandatory on first login) */}
      {effectiveChangePwModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={(e) => void handleChangePasswordSubmit(e)}
            className="bg-white border border-slate-300 rounded-xl max-w-md w-full p-4 sm:p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0F2744]" />
                <h3 className="font-display font-bold text-base text-[#0F2744]">
                  {isMandatoryPwChange
                    ? `تغيير كلمة المرور الإلزامي — ${currentUser.fullName}`
                    : `تغيير كلمة المرور — ${currentUser.fullName}`}
                </h3>
              </div>
              {!isMandatoryPwChange && (
                <button
                  type="button"
                  onClick={() => setChangePwModalOpen(false)}
                  className="p-1 rounded hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {isMandatoryPwChange && (
              <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 text-xs text-amber-950 leading-relaxed font-semibold">
                تنبيه أمني (الدخول لأول مرة): لحماية حسابك وتوثيق عملياتك، يلزم استبدال كلمة المرور الأولية بكلمة مرور شخصية جديدة قبل متابعة استخدام النظام.
              </div>
            )}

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
                  placeholder={`أدخل كلمة المرور الحالية (${initialFirstPass} عند أول دخول)`}
                  className="w-full h-10 rounded border border-slate-300 px-2.5"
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
                  placeholder={`4 خانات أو أكثر (مختلفة عن ${initialFirstPass})`}
                  className="w-full h-10 rounded border border-slate-300 px-2.5"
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
                  className="w-full h-10 rounded border border-slate-300 px-2.5"
                />
              </div>
            </div>

            {!isMandatoryPwChange && bioAvailable && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 font-bold text-[#0F2744]">
                  <span className="inline-flex items-center gap-1.5">
                    <Fingerprint className="w-4 h-4 text-[#1D4ED8]" />
                    <span>البصمة الحيوية السريعة (Fingerprint / FaceID)</span>
                  </span>
                  {currentUserBiometric && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                      مفعّلة على هذا الجهاز
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  اربط بصمة جهازك بحساب <strong>{currentUser.fullName}</strong> لتسجيل الدخول لاحقاً بلمسة واحدة دون كتابة كلمة المرور.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={() => void handleEnrollBiometric()}
                    className="px-3 py-1.5 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Fingerprint className="w-3.5 h-3.5" />
                    <span>
                      {bioBusy
                        ? 'جاري تسجيل البصمة...'
                        : currentUserBiometric
                        ? 'تحديث البصمة على الجهاز'
                        : 'تفعيل الدخول بالبصمة الآن'}
                    </span>
                  </button>
                  {currentUserBiometric && (
                    <button
                      type="button"
                      onClick={handleRemoveBiometric}
                      className="px-2.5 py-1.5 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>إلغاء ربط البصمة</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2 border-t border-slate-200">
              {isMandatoryPwChange ? (
                <button
                  type="button"
                  onClick={logoutUser}
                  className="px-3 py-2 rounded-md border border-red-200 bg-red-50 text-red-800 text-xs font-semibold"
                >
                  تسجيل الخروج
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setChangePwModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold"
                >
                  إلغاء
                </button>
              )}
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
              >
                حفظ كلمة المرور الجديدة وتفعيل الحساب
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

      {/* Per-User Operational Alerts Drawer */}
      {alertsDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end"
          onClick={() => setAlertsDrawerOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md h-full shadow-xl border-r border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-200 bg-[#0F2744] text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-amber-300 shrink-0" />
                  <h3 className="font-display font-bold text-sm truncate">
                    مركز التنبيهات — {currentUser.fullName}
                  </h3>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                  {currentUser.jobTitle || ROLE_LABELS[currentUser.role]} · {activeBranchName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAlertsDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-700">
                {visibleAlerts.length > 0
                  ? `${visibleAlerts.length} تنبيه نشط يخص صلاحياتك ونطاق عملك`
                  : 'لا توجد تنبيهات معلقة حالياً'}
              </span>
              <div className="flex items-center gap-2">
                {dismissedAlertIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDismissedAlertIds([])}
                    className="text-blue-700 hover:underline font-semibold"
                  >
                    إظهار المخفية ({dismissedAlertIds.length})
                  </button>
                )}
                {typeof Notification !== 'undefined' && notifPerm !== 'granted' && (
                  <button
                    type="button"
                    onClick={() => void handleEnableBrowserNotifications()}
                    className="px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold"
                  >
                    تفعيل إشعارات الجهاز
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {visibleAlerts.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-slate-500 text-xs">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <div className="font-bold text-slate-800 text-sm">كل المهام المرتبطة بحسابك محدّثة</div>
                  <p>ستظهر هنا أي تذاكر حجز عام، طرود، عهد، تسويات، عقود أو مخالفات تخص صلاحياتك فوراً.</p>
                </div>
              ) : (
                visibleAlerts.map((alert) => {
                  const isCritical = alert.severity === 'critical';
                  const isWarning = alert.severity === 'warning';
                  return (
                    <div
                      key={alert.id}
                      className={`rounded-lg border p-3 space-y-2 ${
                        isCritical
                          ? 'bg-red-50/70 border-red-200'
                          : isWarning
                          ? 'bg-amber-50/70 border-amber-200'
                          : 'bg-blue-50/60 border-blue-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {isCritical ? (
                            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                          ) : isWarning ? (
                            <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
                          ) : (
                            <Info className="w-4 h-4 text-blue-700 shrink-0" />
                          )}
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              isCritical
                                ? 'bg-red-600 text-white'
                                : isWarning
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-blue-600 text-white'
                            }`}
                          >
                            {isCritical ? 'عاجل' : isWarning ? 'تنبيه' : 'متابعة'}
                          </span>
                          <span className="text-[11px] font-bold text-slate-700">{alert.category}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDismissAlert(alert.id)}
                          className="text-[10px] text-slate-500 hover:text-slate-800 px-1.5 py-0.5 rounded hover:bg-white"
                          title="إخفاء هذا التنبيه مؤقتاً"
                        >
                          تمت المراجعة
                        </button>
                      </div>

                      <div>
                        <div className="font-bold text-xs text-slate-900">{alert.title}</div>
                        <p className="text-[11px] text-slate-700 mt-0.5 leading-relaxed">{alert.description}</p>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleAlertAction(alert)}
                          className="px-3 py-1.5 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <span>
                            {alert.actionType === 'change_password' ? 'تغيير كلمة المرور' : 'الانتقال للمعالجة'}
                          </span>
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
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
