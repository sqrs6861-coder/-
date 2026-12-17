import React, {useMemo, useState} from 'react';
import {Building2, ChevronDown, ChevronUp, Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserCheck} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import {REGULATORY_CONTROLS, ROLE_LABELS} from '../db/seedData';
import {normalizeDigits, normalizePhoneForLogin} from '../utils/formatters';
import {SalimBrandEmblem} from './BrandEmblem';
import {PWAInstallButton} from './PWAInstallControl';

export const LoginScreen: React.FC = () => {
  const {users, staff, branches, settings, loginWithCredentials} = useErp();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [dirSearch, setDirSearch] = useState('');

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
        setErrorMsg(res.error || 'تعذر تسجيل الدخول — تحقق من رقم الجوال وكلمة المرور');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const getBranchLabel = (branchId: string) => {
    if (branchId === 'ALL') return 'الإدارة العامة والمركز الرئيسي (كافة الفروع)';
    return branches.find((b) => b.id === branchId)?.name || branchId;
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col justify-center py-4 sm:py-8 px-3 sm:px-6">
      <div className="max-w-4xl w-full mx-auto space-y-5">
        {/* Main Login Card */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Right / Brand & Policy Panel (RTL) */}
          <div className="lg:col-span-5 bg-[#0F2744] text-white p-5 sm:p-6 flex flex-col justify-between space-y-4 sm:space-y-5">
            <div className="space-y-4">
              <div className="bg-white rounded-lg overflow-hidden border border-white/20 shadow-sm">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-12-13_at_1.59.44_AM_1398433b.jpeg"
                  alt={settings.companyName}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="w-full h-28 sm:h-32 object-contain bg-white"
                />
              </div>
              <div className="flex items-center gap-3">
                <div className="bg-white p-2 rounded-lg shrink-0">
                  <SalimBrandEmblem size={42} />
                </div>
                <div>
                  <h1 className="font-display font-bold text-lg text-white leading-snug">
                    {settings.companyName}
                  </h1>
                  <p className="text-[11px] text-blue-200 mt-0.5 leading-relaxed">
                    {settings.companySubtitle}
                  </p>
                </div>
              </div>

              <div className="border-t border-[#1E3A5F] pt-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-200">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>ضوابط الدخول والأمان المعتمدة</span>
                </div>
                <ul className="space-y-2 text-[11px] text-slate-200 leading-relaxed">
                  <li>• الدخول المعتمد للموظفين والإدارة يتم برقم الجوال المسجل في النظام وكلمة المرور.</li>
                  <li>• عند أول دخول بكلمة المرور الأولية (<strong className="font-mono-num text-amber-300">12345</strong>)، يُلزم النظام بتعيين كلمة مرور شخصية جديدة فوراً.</li>
                  <li>• تتم المزامنة وتوثيق كافة العمليات تلقائياً لدى مالك النظام.</li>
                </ul>
              </div>
            </div>

            <div className="bg-[#16365D] border border-blue-400/25 rounded-lg p-3 space-y-1.5 text-[11px]">
              <div className="font-bold text-blue-100">الضوابط الرقابية بالنظام:</div>
              {REGULATORY_CONTROLS.slice(0, 2).map((ctrl) => (
                <div key={ctrl.title} className="text-slate-300 leading-snug">
                  <span className="font-semibold text-white">{ctrl.title}:</span> {ctrl.description}
                </div>
              ))}
            </div>
          </div>

          {/* Left / Login Form */}
          <div className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-center space-y-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8] mb-1">
                <Lock className="w-3.5 h-3.5" />
                <span>بوابة الدخول الموحدة للموظفين والإدارة</span>
              </div>
              <h2 className="font-display font-bold text-xl text-[#0F2744]">تسجيل الدخول برقم الجوال</h2>
              <p className="text-xs text-slate-600 mt-1">
                أدخل رقم الجوال المسجل في بيانات المستخدمين وكلمة المرور الخاصة بك للدخول المباشر.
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
                  رقم الجوال المسجل في النظام
                </label>
                <div className="relative">
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="أدخل رقم الجوال (مثال: 777410001)"
                    className="w-full h-11 rounded-lg border border-slate-300 px-3.5 text-sm font-mono-num font-semibold text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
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
                    placeholder="أدخل كلمة المرور"
                    className="w-full h-11 rounded-lg border border-slate-300 pl-10 pr-3.5 text-sm font-mono-num text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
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

            <PWAInstallButton variant="login" />

            {/* Expandable Employee Usernames Directory (without displaying passwords) */}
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
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display font-bold text-sm text-[#0F2744]">
                  دليل حسابات الموظفين والإدارة حسب الهيكل المعتمد
                </h3>
                <p className="text-[11px] text-slate-500">
                  اضغط على «اختيار» لتعبئة رقم الجوال أو اسم المستخدم تلقائياً ثم أدخل كلمة المرور الخاصة بالموظف.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder="بحث برقم الجوال أو الاسم..."
                  className="h-8 w-44 rounded border border-slate-300 bg-white px-2.5 text-xs"
                />
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800"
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
                    <th>الاسم</th>
                    <th>رقم الجوال</th>
                    <th>اسم المستخدم</th>
                    <th>المسمى / الدور</th>
                    <th>الفرع</th>
                    <th>الحالة</th>
                    <th>اختيار</th>
                  </tr>
                </thead>
                <tbody>
                  {groupedUsers.map((u) => {
                    const userPhone = resolveUserPhone(u);
                    return (
                    <tr key={u.id}>
                      <td className="font-mono-num font-bold text-[#0F2744]">{u.employeeCode || '—'}</td>
                      <td className="font-bold text-slate-900">{u.fullName}</td>
                      <td className="font-mono-num text-[#0F2744] font-semibold">{userPhone || '—'}</td>
                      <td className="font-mono-num text-[#1D4ED8] font-semibold">{u.username}</td>
                      <td className="text-xs">{u.jobTitle || ROLE_LABELS[u.role]}</td>
                      <td className="text-xs">{getBranchLabel(u.assignedBranchId)}</td>
                      <td>
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                            u.isActive ? 'bg-blue-50 text-[#1D4ED8] border border-blue-200' : 'bg-red-50 text-red-700 border border-red-200'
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
                            setIdentifier(userPhone || u.username);
                            setErrorMsg('');
                          }}
                          className="px-2.5 py-1 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40"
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
