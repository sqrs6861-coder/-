import React, {useEffect, useMemo, useState} from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import {REGULATORY_CONTROLS, ROLE_LABELS} from '../db/seedData';
import {
  getEnrolledBiometrics,
  isPlatformBiometricAvailable,
  type EnrolledBiometricCredential,
} from '../utils/biometricAuth';
import {normalizeDigits, normalizePhoneForLogin} from '../utils/formatters';
import {getFirstNameCredential} from '../utils/passwordUtils';
import {SalimBrandEmblem} from './BrandEmblem';
import {PWAInstallButton} from './PWAInstallControl';

export const LoginScreen: React.FC = () => {
  const {users, staff, branches, settings, loginWithCredentials, loginWithBiometric} = useErp();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bioSubmitting, setBioSubmitting] = useState(false);
  const [bioSupported, setBioSupported] = useState(false);
  const [selectedBioUserId, setSelectedBioUserId] = useState('');
  const [showDirectory, setShowDirectory] = useState(false);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [dirSearch, setDirSearch] = useState('');

  useEffect(() => {
    let active = true;
    void isPlatformBiometricAvailable().then((ok) => {
      if (active) setBioSupported(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const enrolledBiometrics: EnrolledBiometricCredential[] = useMemo(() => {
    const activeIds = new Set(users.filter((u) => u.isActive).map((u) => u.id));
    return getEnrolledBiometrics().filter((b) => activeIds.has(b.userId));
  }, [users]);

  const resolveUserPhone = (u: (typeof users)[number]) =>
    u.phone?.trim() || (u.staffId ? staff.find((s) => s.id === u.staffId)?.phone?.trim() : '') || '';

  const groupedUsers = useMemo(() => {
    const q = normalizeDigits(dirSearch.trim()).toLowerCase();
    const qPhone = normalizePhoneForLogin(dirSearch);
    return users.filter((u) => {
      if (branchFilter !== 'ALL' && u.assignedBranchId !== branchFilter) return false;
      if (!q) return true;
      const uPhone = resolveUserPhone(u);
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.employeeCode || '').toLowerCase().includes(q) ||
        (qPhone.length >= 3 && normalizePhoneForLogin(uPhone).includes(qPhone))
      );
    });
  }, [users, staff, branchFilter, dirSearch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await loginWithCredentials(identifier, password);
      if (!res.ok) {
        setErrorMsg(res.error || 'تعذر تسجيل الدخول — تحقق من الاسم الأول أو رقم الجوال وكلمة المرور');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBiometricSubmit = async () => {
    setErrorMsg('');
    setBioSubmitting(true);
    try {
      const targetId =
        selectedBioUserId || (enrolledBiometrics.length === 1 ? enrolledBiometrics[0].userId : undefined);
      const res = await loginWithBiometric(targetId);
      if (!res.ok) {
        setErrorMsg(res.error || 'تعذر التحقق عبر البصمة الحيوية');
      }
    } finally {
      setBioSubmitting(false);
    }
  };

  const getBranchLabel = (branchId: string) => {
    if (branchId === 'ALL') return 'الإدارة العامة والمركز الرئيسي (كافة الفروع)';
    return branches.find((b) => b.id === branchId)?.name || branchId;
  };

  return (
    <div className="min-h-screen w-full bg-[#F4F6F9] flex flex-col justify-center py-4 sm:py-6 md:py-10 px-3 sm:px-6">
      <div className="max-w-5xl w-full mx-auto space-y-5">
        {/* Main Responsive Login Card (1 col on Mobile, Balanced 5/7 Grid on iPad Landscape & Desktop) */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Right / Brand & Policy Panel (RTL) */}
          <div className="md:col-span-5 bg-[#0F2744] text-white p-5 sm:p-6 md:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              {/* Crisp Institutional Brand Identity */}
              <div className="flex flex-col sm:flex-row md:flex-col items-center sm:items-center md:items-start gap-4 text-center sm:text-right">
                <div className="bg-white rounded-2xl p-2 shadow-md border border-blue-200/30 shrink-0">
                  <SalimBrandEmblem size={72} />
                </div>
                <div className="min-w-0">
                  <div className="inline-block px-2.5 py-0.5 rounded bg-red-600/90 text-white text-[10px] font-bold tracking-wide mb-1.5">
                    منظومة الإدارة والنقل الموحدة
                  </div>
                  <h1 className="font-display font-bold text-xl text-white leading-snug">
                    {settings.companyName}
                  </h1>
                  <p className="text-xs text-blue-200 mt-1 leading-relaxed">
                    {settings.companySubtitle}
                  </p>
                </div>
              </div>

              <div className="border-t border-[#1E3A5F] pt-4 space-y-2.5 text-right">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-200">
                  <ShieldCheck className="w-4 h-4 shrink-0 text-amber-300" />
                  <span>سياسة الدخول بالاسم الأول والمزامنة التلقائية</span>
                </div>
                <ul className="space-y-2 text-[11px] text-slate-200 leading-relaxed">
                  <li>
                    • <strong className="text-white">اسم المستخدم وكلمة المرور الأولية:</strong> هي{' '}
                    <span className="text-amber-300 font-bold">الاسم الأول للموظف</span> (مثل: سليم، طلال، زياد) أو رقم الجوال المسجل.
                  </li>
                  <li>
                    • <strong className="text-white">التغيير عند أول دخول:</strong> يطلب النظام تعيين كلمة مرور شخصية جديدة فور الدخول وتُحدث حالتها مباشرة لدى الإدارة.
                  </li>
                  <li>
                    • <strong className="text-white">مزامنة فورية بدون روابط دعوة:</strong> كل عملية وتعديل يُسجل باسم الموظف ويُزامن تلقائياً مع مالك النظام وجميع الفروع.
                  </li>
                </ul>
              </div>
            </div>

            <div className="bg-[#16365D] border border-blue-400/20 rounded-xl p-3.5 space-y-2 text-[11px] text-right">
              <div className="font-bold text-blue-100">الضوابط الرقابية المعتمدة:</div>
              {REGULATORY_CONTROLS.slice(0, 2).map((ctrl) => (
                <div key={ctrl.title} className="text-slate-200 leading-relaxed">
                  <span className="font-semibold text-white">{ctrl.title}:</span> {ctrl.description}
                </div>
              ))}
            </div>
          </div>

          {/* Left / Login Form */}
          <div className="md:col-span-7 p-5 sm:p-7 md:p-8 flex flex-col justify-center space-y-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8]">
                <Lock className="w-3.5 h-3.5" />
                <span>بوابة الدخول الموحدة للموظفين والإدارة</span>
              </div>
              <h2 className="font-display font-bold text-xl sm:text-2xl text-[#0F2744]">
                تسجيل الدخول إلى النظام
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                أدخل <strong className="text-slate-800">الاسم الأول</strong> (أو رقم الجوال) مع كلمة المرور للدخول والمزامنة التلقائية.
              </p>
            </div>

            {errorMsg && (
              <div className="bg-red-50 border border-red-300 rounded-lg px-3.5 py-2.5 text-xs font-semibold text-red-800">
                {errorMsg}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  الاسم الأول أو رقم الجوال المسجل
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="مثال: طلال أو 777410101"
                  className="w-full h-11 rounded-lg border border-slate-300 px-3.5 text-sm font-semibold text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">كلمة المرور</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="في أول دخول: أدخل الاسم الأول نفسه"
                    className="w-full h-11 rounded-lg border border-slate-300 pl-10 pr-3.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    title={showPassword ? 'إخفاء' : 'إظهار'}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-lg bg-[#0F2744] hover:bg-[#16365D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                <span>{submitting ? 'جاري التحقق من الصلاحيات...' : 'دخول إلى النظام'}</span>
              </button>
            </form>

            {/* Fingerprint / Biometric Login Block */}
            {enrolledBiometrics.length > 0 ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0F2744]">
                  <span className="inline-flex items-center gap-1.5">
                    <Fingerprint className="w-4 h-4 text-[#1D4ED8]" />
                    <span>الدخول السريع بالبصمة الحيوية المفعّلة على هذا الجهاز</span>
                  </span>
                </div>
                {enrolledBiometrics.length > 1 && (
                  <select
                    value={selectedBioUserId}
                    onChange={(e) => setSelectedBioUserId(e.target.value)}
                    className="w-full h-9 rounded-lg border border-blue-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                  >
                    <option value="">اختيار تلقائي لحساب البصمة ({enrolledBiometrics.length} حساب)</option>
                    {enrolledBiometrics.map((b) => (
                      <option key={b.credentialIdB64} value={b.userId}>
                        {b.fullName} ({b.username})
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={bioSubmitting}
                  onClick={() => void handleBiometricSubmit()}
                  className="w-full h-10 rounded-lg bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Fingerprint className="w-4 h-4" />
                  <span>
                    {bioSubmitting
                      ? 'جاري قراءة البصمة...'
                      : enrolledBiometrics.length === 1
                      ? `دخول مباشر بالبصمة (${enrolledBiometrics[0].fullName})`
                      : 'تحقق الآن بالبصمة / FaceID'}
                  </span>
                </button>
              </div>
            ) : bioSupported ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center gap-2 text-[11px] text-slate-600">
                <Fingerprint className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                <span>
                  يدعم جهازك البصمة الحيوية: بعد تسجيل الدخول، يمكنك ربط بصمتك من زر الحساب العلوي للدخول بلمسة واحدة مستقبلاً.
                </span>
              </div>
            ) : null}

            <PWAInstallButton variant="login" />

            {/* Expandable Employee Usernames Directory (without displaying personal passwords) */}
            <div className="border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setShowDirectory((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-semibold text-[#1D4ED8] hover:text-[#0F2744] py-1"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>عرض دليل أسماء المستخدمين والهيكل الوظيفي ({users.length} حساباً)</span>
                </span>
                {showDirectory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Directory Reference Card */}
        {showDirectory && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display font-bold text-sm text-[#0F2744]">
                  دليل حسابات الموظفين والإدارة حسب الهيكل المعتمد
                </h3>
                <p className="text-[11px] text-slate-500">
                  اضغط «اختيار» لتعبئة الاسم الأول في خانة الدخول (كلمة المرور الأولية في أول دخول هي الاسم الأول نفسه).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder="بحث بالاسم أو رقم الجوال..."
                  className="h-9 flex-1 sm:w-44 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                />
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="h-9 flex-1 sm:flex-none rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800"
                >
                  <option value="ALL">جميع الفروع والإدارات ({users.length})</option>
                  {branches.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>الرقم الوظيفي</th>
                    <th>الاسم الكامل</th>
                    <th>الاسم الأول (الدخول)</th>
                    <th>رقم الجوال</th>
                    <th>المسمى / الدور</th>
                    <th>الفرع</th>
                    <th>الحالة</th>
                    <th>اختيار</th>
                  </tr>
                </thead>
                <tbody>
                  {groupedUsers.map((u) => {
                    const userPhone = resolveUserPhone(u);
                    const firstNameLogin = getFirstNameCredential(u.fullName) || u.username;
                    return (
                      <tr key={u.id}>
                        <td className="font-mono-num font-bold text-[#0F2744]">{u.employeeCode || '—'}</td>
                        <td className="font-bold text-slate-900">{u.fullName}</td>
                        <td className="text-[#1D4ED8] font-bold">{firstNameLogin}</td>
                        <td className="font-mono-num text-[#0F2744] font-semibold">{userPhone || '—'}</td>
                        <td className="text-xs">{u.jobTitle || ROLE_LABELS[u.role]}</td>
                        <td className="text-xs">{getBranchLabel(u.assignedBranchId)}</td>
                        <td>
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                              u.isActive
                                ? 'bg-blue-50 text-[#1D4ED8] border border-blue-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                            }`}
                          >
                            {u.isActive ? 'نشط' : 'موقوف'}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            disabled={!u.isActive}
                            onClick={() => {
                              setIdentifier(firstNameLogin);
                              setErrorMsg('');
                            }}
                            className="px-2.5 py-1.5 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>اختيار</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
