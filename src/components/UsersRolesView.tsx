import React, {useMemo, useState} from 'react';
import {
  Activity,
  BookOpen,
  Building2,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileDown,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import {
  PERMISSION_LABELS,
  REGULATORY_CONTROLS,
  ROLE_DEFAULT_PERMISSIONS,
  ROLE_LABELS,
} from '../db/seedData';
import type {PermissionKey, UserAccount, UserRole} from '../types/erp';
import {
  normalizeExcelString,
  resolveBranchByInput,
  type ExcelColumnDef,
} from '../utils/excelImporter';
import {exportReportToWordRTL, exportTableToCsvRTL, exportTableToExcelRTL} from '../utils/exporters';
import {formatDateTimeAr, generateId, normalizeDigits, normalizePhoneForLogin, todayISO} from '../utils/formatters';
import {getFirstNameCredential, getInitialFirstNamePassword} from '../utils/passwordUtils';
import {downloadTrainingProjectHtml, exportTrainingProjectWordRTL} from '../utils/trainingGuide';
import {ExcelImportModal} from './ExcelImportModal';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

const ALL_ROLES: UserRole[] = [
  'hq_admin',
  'exec_management',
  'transport_manager',
  'cargo_supervisor',
  'branch_cashier',
  'dispatch_clerk',
  'inbound_clerk',
  'data_entry',
  'accountant',
  'branch_manager',
  'parcel_officer',
  'clerk',
  'auditor',
];

const ALL_PERMISSIONS = Object.keys(PERMISSION_LABELS) as PermissionKey[];

function isCentralRole(role: UserRole): boolean {
  return role === 'hq_admin' || role === 'exec_management' || role === 'accountant' || role === 'auditor';
}

function parseUserRoleInput(raw: string): UserRole {
  const txt = raw.trim().toLowerCase();
  if (txt.includes('hq_admin') || txt.includes('المدير العام') || txt.includes('المالك')) return 'hq_admin';
  if (txt.includes('exec_management') || txt.includes('إدارة المركز') || txt.includes('كافة الفروع'))
    return 'exec_management';
  if (txt.includes('transport_manager') || txt.includes('حركة النقل')) return 'transport_manager';
  if (txt.includes('cargo_supervisor') || txt.includes('حمولة') || txt.includes('تربيط')) return 'cargo_supervisor';
  if (txt.includes('branch_cashier') || txt.includes('صندوق')) return 'branch_cashier';
  if (txt.includes('dispatch_clerk') || txt.includes('رسائل صادر')) return 'dispatch_clerk';
  if (txt.includes('inbound_clerk') || txt === 'وارد' || txt.includes('موظف الوارد')) return 'inbound_clerk';
  if (txt.includes('data_entry') || txt.includes('إدخال بيانات')) return 'data_entry';
  if (txt.includes('accountant') || txt.includes('محاسب')) return 'accountant';
  if (txt.includes('parcel_officer') || txt.includes('صادر + وارد') || txt.includes('صادر ووارد'))
    return 'parcel_officer';
  if (txt.includes('branch_manager') || txt.includes('مكتب الفرع') || txt.includes('مسؤول') || txt.includes('مدير فرع'))
    return 'branch_manager';
  if (txt.includes('auditor') || txt.includes('مراقب') || txt.includes('مراجع')) return 'auditor';
  return 'clerk';
}

export const UsersRolesView: React.FC = () => {
  const {
    users,
    branches,
    staff,
    settings,
    activityLogs,
    currentUser,
    hasPermission,
    saveUser,
    resetUserPasswordToInitial,
    deleteUser,
    rebuildOrgDirectory,
    notify,
  } = useErp();

  const canManageUsers = hasPermission('manage_users');
  const isOwnerAdmin = currentUser.role === 'hq_admin';
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [branchFilter, setBranchFilter] = useState<string>('ALL_FILTER');
  const [searchTerm, setSearchTerm] = useState('');
  const [revealedPwIds, setRevealedPwIds] = useState<Record<string, boolean>>({});
  const [assignedPasswordNotice, setAssignedPasswordNotice] = useState<{
    fullName: string;
    username: string;
    phone: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedNoticePw, setCopiedNoticePw] = useState(false);

  // Owner-only audit log filters
  const [logUserFilter, setLogUserFilter] = useState<string>('ALL');
  const [logModuleFilter, setLogModuleFilter] = useState<string>('ALL');
  const [logBranchFilter, setLogBranchFilter] = useState<string>('ALL');
  const [logSearch, setLogSearch] = useState('');

  const [form, setForm] = useState({
    username: '',
    employeeCode: '',
    fullName: '',
    jobTitle: '',
    department: '',
    responsibilities: '',
    phone: '',
    password: '',
    role: 'parcel_officer' as UserRole,
    assignedBranchId: branches[0]?.id || 'ALL',
    permissions: ROLE_DEFAULT_PERMISSIONS.parcel_officer,
    isActive: true,
  });

  const filteredUsers = useMemo(() => {
    const q = normalizeDigits(searchTerm.trim()).toLowerCase();
    const qPhone = normalizePhoneForLogin(searchTerm);
    return users.filter((u) => {
      if (branchFilter !== 'ALL_FILTER' && u.assignedBranchId !== branchFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.employeeCode || '').toLowerCase().includes(q) ||
        (u.jobTitle || '').toLowerCase().includes(q) ||
        ROLE_LABELS[u.role].toLowerCase().includes(q) ||
        (qPhone.length >= 3 && normalizePhoneForLogin(u.phone).includes(qPhone))
      );
    });
  }, [users, branchFilter, searchTerm]);

  const openNewUser = () => {
    setEditingId(null);
    setForm({
      username: '',
      employeeCode: `EMP-${Math.floor(600 + Math.random() * 399)}`,
      fullName: '',
      jobTitle: '',
      department: '',
      responsibilities: '',
      phone: '',
      password: '',
      role: 'parcel_officer',
      assignedBranchId: branches[1]?.id || branches[0]?.id || 'ALL',
      permissions: [...ROLE_DEFAULT_PERMISSIONS.parcel_officer],
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEditUser = (u: UserAccount) => {
    setEditingId(u.id);
    setForm({
      username: u.username,
      employeeCode: u.employeeCode || '',
      fullName: u.fullName,
      jobTitle: u.jobTitle || '',
      department: u.department || '',
      responsibilities: u.responsibilities || '',
      phone: u.phone,
      password: '',
      role: u.role,
      assignedBranchId: u.assignedBranchId,
      permissions: [...u.permissions],
      isActive: u.isActive,
    });
    setModalOpen(true);
  };

  const handleRoleChange = (role: UserRole) => {
    setForm({
      ...form,
      role,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[role]],
      assignedBranchId: isCentralRole(role) ? 'ALL' : form.assignedBranchId === 'ALL' ? branches[0]?.id || 'br-mrb-hq' : form.assignedBranchId,
    });
  };

  const togglePermission = (perm: PermissionKey) => {
    setForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.phone.trim()) {
      notify('يرجى إدخال الاسم الكامل ورقم الجوال المعتمد للدخول', 'warning');
      return;
    }
    const existing = editingId ? users.find((u) => u.id === editingId) : undefined;
    const firstNameCred = getFirstNameCredential(form.fullName.trim());
    const resolvedUsername =
      form.username.trim() ||
      existing?.username ||
      firstNameCred ||
      `موظف_${normalizePhoneForLogin(form.phone).slice(-4) || '01'}`;
    const typedPassword = form.password.trim();
    const effectivePassword = typedPassword || (!editingId ? firstNameCred || resolvedUsername : '');
    if (!editingId && !effectivePassword) {
      notify('يرجى إدخال الاسم الكامل أو كلمة المرور الأولية للحساب الجديد', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    const isInitialFirstName =
      Boolean(effectivePassword) &&
      (effectivePassword === firstNameCred || effectivePassword === resolvedUsername);

    const record: UserAccount = {
      id: existing?.id || generateId('USR'),
      staffId: existing?.staffId,
      username: resolvedUsername,
      employeeCode: form.employeeCode.trim() || existing?.employeeCode,
      fullName: form.fullName.trim(),
      jobTitle: form.jobTitle.trim() || ROLE_LABELS[form.role],
      department: form.department.trim() || existing?.department,
      responsibilities: form.responsibilities.trim() || existing?.responsibilities,
      phone: form.phone.trim(),
      pinCode: effectivePassword,
      passwordHash: existing?.passwordHash,
      managedPasswordPreview: effectivePassword || existing?.managedPasswordPreview,
      mustChangePassword: effectivePassword
        ? isInitialFirstName
        : existing?.mustChangePassword,
      passwordUpdatedAt: effectivePassword ? nowIso : existing?.passwordUpdatedAt,
      passwordChangedBy: effectivePassword ? currentUser.fullName : existing?.passwordChangedBy,
      passwordLength: effectivePassword ? effectivePassword.length : existing?.passwordLength,
      role: form.role,
      assignedBranchId: form.assignedBranchId,
      permissions: form.permissions,
      isActive: form.isActive,
      lastLoginAt: existing?.lastLoginAt,
      updatedAt: nowIso,
    };
    await saveUser(record);
    setModalOpen(false);
    if (effectivePassword) {
      setCopiedNoticePw(false);
      setAssignedPasswordNotice({
        fullName: record.fullName,
        username: record.username,
        phone: record.phone,
        temporaryPassword: effectivePassword,
      });
    }
  };

  const handleResetPasswordToDefault = async (u: UserAccount) => {
    const firstNamePw = await resetUserPasswordToInitial(u.id);
    if (!firstNamePw) return;
    setCopiedNoticePw(false);
    setAssignedPasswordNotice({
      fullName: u.fullName,
      username: u.username || firstNamePw,
      phone: u.phone,
      temporaryPassword: firstNamePw,
    });
  };

  const auditModules = useMemo(() => {
    const set = new Set<string>();
    activityLogs.forEach((l) => {
      if (l.module) set.add(l.module);
    });
    return Array.from(set);
  }, [activityLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = normalizeDigits(logSearch.trim()).toLowerCase();
    return activityLogs.filter((log) => {
      if (logUserFilter !== 'ALL' && log.userId !== logUserFilter) return false;
      if (logModuleFilter !== 'ALL' && log.module !== logModuleFilter) return false;
      if (logBranchFilter !== 'ALL' && log.branchId !== logBranchFilter) return false;
      if (!q) return true;
      return (
        log.userName.toLowerCase().includes(q) ||
        log.actionType.toLowerCase().includes(q) ||
        log.module.toLowerCase().includes(q) ||
        (log.recordId || '').toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        (log.userPhone || '').includes(q)
      );
    });
  }, [activityLogs, logUserFilter, logModuleFilter, logBranchFilter, logSearch]);

  const handleExportAuditExcel = async () => {
    await exportTableToExcelRTL(
      `سجل-رقابة-المالك-حركات-المستخدمين-${todayISO()}.xlsx`,
      'سجل الرقابة والتدقيق',
      ['التاريخ والوقت', 'الموظف', 'رقم الجوال', 'الفرع', 'القسم', 'الإجراء', 'المرجع', 'التفاصيل'],
      filteredAuditLogs.map((l) => [
        formatDateTimeAr(l.createdAt),
        l.userName,
        l.userPhone || '—',
        l.branchId === 'ALL'
          ? 'الإدارة العامة'
          : branches.find((b) => b.id === l.branchId)?.name || l.branchId,
        l.module,
        l.actionType,
        l.recordId || '—',
        l.summary,
      ]),
      {
        totalRows: [
          ['الإجمالي', `${filteredAuditLogs.length} حركة مسجلة`, '', '', '', '', '', ''],
        ],
      }
    );
    notify('تم تصدير سجل رقابة المالك إلى Excel');
  };

  const handleExportAuditWord = async () => {
    await exportReportToWordRTL(
      `تقرير-رقابة-المالك-${todayISO()}.docx`,
      'تقرير رقابة مالك النظام لجميع حركات وتعديلات المستخدمين',
      `عدد الحركات المطابقة: ${filteredAuditLogs.length}`,
      ['الوقت', 'المستخدم', 'الفرع', 'القسم', 'العملية', 'التفاصيل'],
      filteredAuditLogs.slice(0, 250).map((l) => [
        formatDateTimeAr(l.createdAt),
        `${l.userName}${l.userPhone ? ` (${l.userPhone})` : ''}`,
        l.branchId === 'ALL'
          ? 'الإدارة العامة'
          : branches.find((b) => b.id === l.branchId)?.name || l.branchId,
        l.module,
        l.actionType,
        l.summary,
      ]),
      [`إجمالي السجلات: ${filteredAuditLogs.length}`]
    );
    notify('تم تصدير تقرير الرقابة إلى Word');
  };

  const handleToggleActive = async (u: UserAccount) => {
    if (u.id === currentUser.id) {
      notify('لا يمكن إيقاف الحساب النشط حالياً', 'warning');
      return;
    }
    await saveUser(
      {
        ...u,
        isActive: !u.isActive,
      },
      true
    );
    notify(!u.isActive ? `تم تنشيط حساب ${u.fullName}` : `تم إيقاف حساب ${u.fullName}`);
  };

  const handleExportExcel = async () => {
    await exportTableToExcelRTL(
      `حسابات-الموظفين-والصلاحيات-سليم-${todayISO()}.xlsx`,
      'المستخدمون والصلاحيات',
      ['الرقم الوظيفي', 'اسم الدخول', 'الاسم الكامل', 'المسمى الوظيفي', 'الدور المعتمد', 'الفرع', 'عدد الصلاحيات', 'حالة كلمة المرور', 'الحالة'],
      filteredUsers.map((u) => [
        u.employeeCode || '—',
        u.username,
        u.fullName,
        u.jobTitle || ROLE_LABELS[u.role],
        ROLE_LABELS[u.role],
        u.assignedBranchId === 'ALL'
          ? 'الإدارة العامة والمركز الرئيسي (كافة الفروع)'
          : branches.find((b) => b.id === u.assignedBranchId)?.name || u.assignedBranchId,
        u.permissions.length,
        u.mustChangePassword ? `أولية (${getInitialFirstNamePassword(u)})` : 'مغيّرة ومؤمّنة',
        u.isActive ? 'نشط' : 'موقوف',
      ]),
      {
        totalRows: [
          [
            'الإجمالي',
            `${filteredUsers.length} حساب`,
            '',
            '',
            `نشط: ${filteredUsers.filter((u) => u.isActive).length}`,
            `موقوف: ${filteredUsers.filter((u) => !u.isActive).length}`,
            filteredUsers.reduce((s, u) => s + u.permissions.length, 0),
            `أولية: ${filteredUsers.filter((u) => u.mustChangePassword).length}`,
            '',
          ],
        ],
      }
    );
    notify('تم تصدير جدول المستخدمين والصلاحيات إلى Excel');
  };

  const handleExportCsv = () => {
    exportTableToCsvRTL(
      `حسابات-الموظفين-والصلاحيات-سليم-${todayISO()}.csv`,
      ['الرقم الوظيفي', 'اسم الدخول', 'الاسم الكامل', 'المسمى الوظيفي', 'الدور المعتمد', 'الفرع', 'عدد الصلاحيات', 'حالة كلمة المرور', 'الحالة'],
      filteredUsers.map((u) => [
        u.employeeCode || '—',
        u.username,
        u.fullName,
        u.jobTitle || ROLE_LABELS[u.role],
        ROLE_LABELS[u.role],
        u.assignedBranchId === 'ALL'
          ? 'الإدارة العامة والمركز الرئيسي (كافة الفروع)'
          : branches.find((b) => b.id === u.assignedBranchId)?.name || u.assignedBranchId,
        u.permissions.length,
        u.mustChangePassword ? `أولية (${getInitialFirstNamePassword(u)})` : 'مغيّرة ومؤمّنة',
        u.isActive ? 'نشط' : 'موقوف',
      ]),
      [
        [
          'الإجمالي',
          `${filteredUsers.length} حساب`,
          '',
          '',
          `نشط: ${filteredUsers.filter((u) => u.isActive).length}`,
          `موقوف: ${filteredUsers.filter((u) => !u.isActive).length}`,
          filteredUsers.reduce((s, u) => s + u.permissions.length, 0),
          `أولية: ${filteredUsers.filter((u) => u.mustChangePassword).length}`,
          '',
        ],
      ]
    );
    notify('تم تصدير جدول المستخدمين والصلاحيات إلى CSV');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            إدارة الهيكل الإداري وحسابات الدخول والصلاحيات
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            اعتماد الاسم الأول كاسم دخول وكلمة مرور أولية مع تغيير إلزامي عند أول دخول، وإظهار الكلمة وتعديل الجوال والصلاحيات للمخولين.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="users" label="تعليمات الخطوات" />
          <button
            type="button"
            onClick={() => {
              void exportTrainingProjectWordRTL({
                companyName: settings.companyName,
                companySubtitle: settings.companySubtitle,
                branches,
                users,
                staff,
              });
              notify('تم تنزيل ملف مشروع التدريب الشامل بصيغة Word (.docx)');
            }}
            className="px-3 py-2 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-900 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
            <span>ملف التدريب (Word)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadTrainingProjectHtml({
                companyName: settings.companyName,
                companySubtitle: settings.companySubtitle,
                branches,
                users,
                staff,
              });
              notify('تم تنزيل الدليل التدريبي التفاعلي (HTML)');
            }}
            className="px-3 py-2 rounded-md border border-blue-300 bg-blue-50 hover:bg-blue-100 text-xs font-bold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>دليل التدريب (HTML)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F2744]" />
            <span>تصدير Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>تصدير CSV</span>
          </button>
          {canManageUsers && (
            <>
              <button
                type="button"
                onClick={() => void rebuildOrgDirectory()}
                className="px-3 py-2 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>تحديث الهيكل المعتمد (17 موظفاً)</span>
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="px-3.5 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 text-[#1D4ED8]" />
                <span>استيراد من Excel</span>
              </button>
              <button
                onClick={openNewUser}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة مستخدم جديد</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Binding Regulatory Controls Banner */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex items-center gap-2 font-display font-bold text-sm text-[#0F2744]">
          <ShieldCheck className="w-4 h-4 text-[#1D4ED8]" />
          <span>الضوابط النظامية والرقابية الملزمة المطبقة في النظام</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {REGULATORY_CONTROLS.map((ctrl) => (
            <div key={ctrl.title} className="bg-white border border-slate-200 rounded-md p-3 space-y-1">
              <div className="font-bold text-xs text-[#0F2744]">{ctrl.title}</div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{ctrl.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Branch & Search Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Building2 className="w-4 h-4 text-[#1D4ED8]" />
          <span className="font-semibold text-slate-700">تصفية حسب النطاق / الفرع:</span>
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="h-9 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800"
          >
            <option value="ALL_FILTER">كل الحسابات ({users.length})</option>
            <option value="ALL">القيادة والإدارة المركزية (كافة الفروع)</option>
            {branches.map((br) => (
              <option key={br.id} value={br.id}>
                {br.name}
              </option>
            ))}
          </select>
        </div>
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="ابحث بالاسم، الجوال، اسم الدخول، أو الرقم الوظيفي..."
          className="h-9 w-full sm:w-72 rounded border border-slate-300 px-3 text-xs"
        />
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>الرقم الوظيفي / الدخول</th>
                <th>الاسم والمسمى والمهام</th>
                <th>الدور الوظيفي</th>
                <th>نطاق الفرع</th>
                <th>الصلاحيات</th>
                <th>أمان كلمة المرور</th>
                <th>آخر دخول</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-slate-500">
                    لا توجد حسابات مطابقة للبحث أو التصفية.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const branchLabel =
                    u.assignedBranchId === 'ALL'
                      ? 'الإدارة العامة والمركز الرئيسي (كافة الفروع)'
                      : branches.find((b) => b.id === u.assignedBranchId)?.name || u.assignedBranchId;
                  const isMe = u.id === currentUser.id;
                  return (
                    <tr key={u.id} className={isMe ? '!bg-blue-50/80' : ''}>
                      <td>
                        <div className="font-mono-num font-bold text-[#0F2744]">{u.employeeCode || '—'}</div>
                        <div className="font-mono-num text-[11px] text-[#1D4ED8] font-semibold">{u.username}</div>
                        <div className="font-mono-num text-[10px] text-slate-600">
                          {u.phone ? `جوال: ${u.phone}` : 'بدون رقم جوال'}
                        </div>
                      </td>
                      <td className="max-w-xs">
                        <div className="font-bold text-slate-900">
                          {u.fullName} {isMe && <span className="text-[10px] text-[#1D4ED8]">(أنت)</span>}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-700">
                          {u.jobTitle || ROLE_LABELS[u.role]}
                        </div>
                        {u.responsibilities && (
                          <div className="text-[10px] text-slate-500 line-clamp-2 mt-0.5">{u.responsibilities}</div>
                        )}
                      </td>
                      <td>
                        <StatusTag
                          label={ROLE_LABELS[u.role]}
                          tone={
                            u.role === 'hq_admin' || u.role === 'exec_management'
                              ? 'navy'
                              : u.role === 'accountant' || u.role === 'branch_manager'
                              ? 'blue'
                              : 'slate'
                          }
                        />
                      </td>
                      <td className="text-xs font-semibold">{branchLabel}</td>
                      <td className="font-mono-num font-bold">
                        {u.permissions.length} / {ALL_PERMISSIONS.length}
                      </td>
                      <td className="text-xs">
                        {(() => {
                          const isRevealed = Boolean(revealedPwIds[u.id]);
                          const displayPassword =
                            u.managedPasswordPreview ||
                            (u.mustChangePassword ? getInitialFirstNamePassword(u) : 'كلمة مرور شخصية');
                          return (
                            <>
                              <div className="inline-flex items-center gap-1.5 font-mono-num text-slate-800">
                                <KeyRound className="w-3 h-3 shrink-0 text-[#1D4ED8]" />
                                <span className={isRevealed ? 'font-bold text-[#0F2744] bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200' : ''}>
                                  {isRevealed
                                    ? displayPassword
                                    : '•'.repeat(Math.min(12, Math.max(5, u.passwordLength || displayPassword.length || 5)))}
                                </span>
                                {canManageUsers && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedPwIds((prev) => ({...prev, [u.id]: !prev[u.id]}))
                                    }
                                    title={isRevealed ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور الحالية'}
                                    className="p-0.5 rounded hover:bg-slate-100 text-slate-600"
                                  >
                                    {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                )}
                              </div>
                              <div className="mt-1">
                                {u.mustChangePassword ? (
                                  <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded inline-block">
                                    أولية ({getInitialFirstNamePassword(u)}) — يلزم التغيير عند الدخول
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold text-[#1D4ED8] bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded inline-block">
                                    مغيّرة ومؤمّنة
                                  </span>
                                )}
                              </div>
                              {u.passwordUpdatedAt && (
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  تحديث: <span className="font-mono-num">{formatDateTimeAr(u.passwordUpdatedAt)}</span>
                                  {u.passwordChangedBy ? ` · بواسطة ${u.passwordChangedBy}` : ''}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </td>
                      <td className="font-mono-num text-xs">
                        {u.lastLoginAt ? formatDateTimeAr(u.lastLoginAt) : '—'}
                      </td>
                      <td>
                        <StatusTag
                          label={u.isActive ? 'نشط' : 'موقوف'}
                          tone={u.isActive ? 'blue' : 'crimson'}
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-1">
                          {canManageUsers && (
                            <>
                              <button
                                onClick={() => openEditUser(u)}
                                title="تعديل الجوال والصلاحيات وكلمة المرور"
                                className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => void handleResetPasswordToDefault(u)}
                                title={`إعادة كلمة المرور إلى الاسم الأول (${getInitialFirstNamePassword(u)})`}
                                className="px-2 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold whitespace-nowrap"
                              >
                                إعادة للاسم الأول
                              </button>
                              {!isMe && (
                                <>
                                  <button
                                    onClick={() => void handleToggleActive(u)}
                                    className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[11px] font-semibold whitespace-nowrap"
                                  >
                                    {u.isActive ? 'إيقاف' : 'تفعيل'}
                                  </button>
                                  <button
                                    onClick={() => void deleteUser(u.id)}
                                    title="حذف المستخدم"
                                    className="p-1.5 rounded border border-slate-200 hover:bg-red-50 text-red-700"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredUsers.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4}>إجمالي حسابات النظام المعروضة ({filteredUsers.length} موظف)</td>
                  <td className="font-mono-num">
                    نشط: {filteredUsers.filter((u) => u.isActive).length} · موقوف: {filteredUsers.filter((u) => !u.isActive).length}
                  </td>
                  <td colSpan={4} className="font-mono-num">
                    بكلمة المرور الأولية: {filteredUsers.filter((u) => u.mustChangePassword).length} · مغيّرة:{' '}
                    {filteredUsers.filter((u) => !u.mustChangePassword).length}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Add / Edit User & Permissions Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="bg-white border border-slate-300 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="bg-[#0F2744] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
              <h3 className="font-display font-bold text-base">
                {editingId ? 'تعديل حساب الموظف وصلاحياته وكلمة المرور' : 'إنشاء حساب موظف وصلاحيات جديدة'}
              </h3>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="user_modal" variant="dark" />
                <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-white/10">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الاسم الكامل *</label>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({...form, fullName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">اسم الدخول (الاسم الأول تلقائياً)</label>
                  <input
                    type="text"
                    value={form.username}
                    onChange={(e) => setForm({...form, username: e.target.value})}
                    placeholder={getFirstNameCredential(form.fullName) || 'يؤخذ تلقائياً من الاسم الأول'}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الرقم الوظيفي</label>
                  <input
                    type="text"
                    value={form.employeeCode}
                    onChange={(e) => setForm({...form, employeeCode: e.target.value})}
                    placeholder="مثال: EMP-101"
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    رقم الجوال للدخول والمزامنة *
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({...form, phone: e.target.value})}
                    placeholder="مثال: 777410001"
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">المسمى الوظيفي الرسمي</label>
                  <input
                    type="text"
                    value={form.jobTitle}
                    onChange={(e) => setForm({...form, jobTitle: e.target.value})}
                    placeholder="مثال: رسائل صادر / مكتب الفرع"
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {editingId ? 'كلمة مرور جديدة (اتركه فارغاً للإبقاء)' : 'كلمة المرور الأولية (تلقائياً: الاسم الأول)'}
                  </label>
                  <input
                    type="text"
                    value={form.password}
                    onChange={(e) => setForm({...form, password: e.target.value})}
                    placeholder={
                      editingId
                        ? 'اتركه فارغاً للإبقاء أو أدخل كلمة جديدة'
                        : getFirstNameCredential(form.fullName)
                        ? `الافتراضي: ${getFirstNameCredential(form.fullName)}`
                        : 'تُضبط تلقائياً كالاسم الأول'
                    }
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الدور والصلاحية</label>
                  <select
                    value={form.role}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الفرع المخصص</label>
                  <select
                    value={form.assignedBranchId}
                    onChange={(e) => setForm({...form, assignedBranchId: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    <option value="ALL">كافة الفروع (صلاحية مركزية)</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">المهام والصلاحيات المعتمدة</label>
                  <textarea
                    rows={2}
                    value={form.responsibilities}
                    onChange={(e) => setForm({...form, responsibilities: e.target.value})}
                    className="w-full rounded border border-slate-300 p-2 text-xs"
                  />
                </div>
              </div>

              {/* Granular Permissions Checklist */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2">
                <div className="font-display font-bold text-xs text-[#0F2744]">
                  مصفوفة الصلاحيات التفصيلية ({form.permissions.length} محددة)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {ALL_PERMISSIONS.map((perm) => (
                    <label
                      key={perm}
                      className="flex items-center gap-2 bg-white border border-slate-200 rounded px-2.5 py-2 cursor-pointer hover:border-blue-300"
                    >
                      <input
                        type="checkbox"
                        checked={form.permissions.includes(perm)}
                        onChange={() => togglePermission(perm)}
                      />
                      <span className="font-medium text-slate-800">{PERMISSION_LABELS[perm]}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({...form, isActive: e.target.checked})}
                  />
                  <span>الحساب نشط ومسموح له بالدخول</span>
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-md bg-[#0F2744] text-white text-xs font-semibold"
                  >
                    حفظ الحساب والصلاحيات
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Excel Import Modal */}
      <ExcelImportModal<UserAccount>
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        title="استيراد حسابات الموظفين والصلاحيات من Excel"
        subtitle="ارفع قائمة الموظفين لإنشاء حساباتهم باعتماد الاسم الأول كاسم دخول وكلمة مرور أولية وتحديد الدور والفرع تلقائياً"
        templateFilename="نموذج-استيراد-الموظفين-والحسابات.xlsx"
        templateSheetName="المستخدمون"
        columns={[
          {key: 'employeeCode', label: 'الرقم الوظيفي', aliases: ['code', 'الكود'], example: 'EMP-601'},
          {key: 'username', label: 'اسم الدخول', aliases: ['username', 'المستخدم'], example: 'سالم'},
          {key: 'fullName', label: 'الاسم الكامل', aliases: ['الاسم', 'full name'], required: true, example: 'سالم محمد العولقي'},
          {key: 'jobTitle', label: 'المسمى الوظيفي', aliases: ['الوظيفة', 'job'], example: 'صادر + وارد'},
          {key: 'phone', label: 'رقم الهاتف', aliases: ['الهاتف', 'phone'], example: '777888999'},
          {key: 'pinCode', label: 'كلمة المرور', aliases: ['رمز pin', 'pin'], example: 'سالم'},
          {key: 'role', label: 'الدور الوظيفي', aliases: ['الدور', 'role'], example: 'صادر + وارد'},
          {key: 'branch', label: 'الفرع', aliases: ['نطاق الفرع', 'branch'], example: branches[1]?.name || 'فرع عدن'},
        ] satisfies ExcelColumnDef[]}
        previewHeaders={['الرقم الوظيفي', 'اسم الدخول', 'الاسم الكامل', 'الدور الوظيفي', 'الفرع', 'الصلاحيات']}
        renderPreviewCells={(u) => [
          u.employeeCode || '—',
          u.username,
          u.fullName,
          ROLE_LABELS[u.role],
          u.assignedBranchId === 'ALL'
            ? 'كافة الفروع'
            : branches.find((b) => b.id === u.assignedBranchId)?.name || u.assignedBranchId,
          `${u.permissions.length} صلاحية`,
        ]}
        parseRow={(cells, rowIndex) => {
          const fullName = normalizeExcelString(cells.fullName);
          const firstName = getFirstNameCredential(fullName);
          const username = normalizeExcelString(cells.username) || firstName;
          if (!username || !fullName) {
            return {errors: ['الاسم الكامل مطلوب']};
          }
          const role = parseUserRoleInput(normalizeExcelString(cells.role));
          const rawBr = normalizeExcelString(cells.branch);
          const br =
            !rawBr || rawBr.includes('كافه') || rawBr.toUpperCase() === 'ALL'
              ? null
              : resolveBranchByInput(rawBr, branches);
          const assignedBranchId = isCentralRole(role)
            ? br?.id || 'ALL'
            : br?.id || branches[0]?.id || 'ALL';
          const rawPass = normalizeExcelString(cells.pinCode) || firstName || username;
          const jobTitle = normalizeExcelString(cells.jobTitle) || ROLE_LABELS[role];

          return {
            errors: [],
            record: {
              id: generateId('USR'),
              username,
              employeeCode: normalizeExcelString(cells.employeeCode) || `EMP-${600 + rowIndex}`,
              fullName,
              jobTitle,
              phone: normalizeExcelString(cells.phone) || '',
              pinCode: rawPass,
              managedPasswordPreview: rawPass,
              mustChangePassword: rawPass === firstName || rawPass === username,
              role,
              assignedBranchId,
              permissions: [...ROLE_DEFAULT_PERMISSIONS[role]],
              isActive: true,
              updatedAt: new Date().toISOString(),
            },
          };
        }}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveUser(rec, true);
          }
          notify(`تم استيراد ${records.length} حساب موظف بنجاح من ملف Excel`);
        }}
      />

      {/* Owner-Only Comprehensive Audit Log of All User Actions */}
      {isOwnerAdmin && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-[#0F2744] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display font-bold text-base text-[#0F2744]">
                  سجل رقابة المالك لجميع حركات وتعديلات المستخدمين ({filteredAuditLogs.length})
                </h2>
                <p className="text-xs text-slate-600">
                  يسجل النظام تلقائياً كل عملية دخول، خروج، تغيير كلمة مرور، إضافة، تعديل، أو حذف من أي مستخدم عبر الفروع مع التوقيت الفعلي.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportAuditExcel()}
                className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>تصدير Excel</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportAuditWord()}
                className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[#0F2744]" />
                <span>تصدير Word</span>
              </button>
            </div>
          </div>

          <div className="p-3.5 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs bg-white">
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="بحث في الحركات، الموظف، العملية، أو التفاصيل..."
              className="h-9 rounded border border-slate-300 px-2.5"
            />
            <select
              value={logUserFilter}
              onChange={(e) => setLogUserFilter(e.target.value)}
              className="h-9 rounded border border-slate-300 bg-slate-50 px-2.5 font-semibold"
            >
              <option value="ALL">كل المستخدمين</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.phone || u.username})
                </option>
              ))}
            </select>
            <select
              value={logBranchFilter}
              onChange={(e) => setLogBranchFilter(e.target.value)}
              className="h-9 rounded border border-slate-300 bg-slate-50 px-2.5 font-semibold"
            >
              <option value="ALL">كل الفروع</option>
              {branches.map((br) => (
                <option key={br.id} value={br.id}>
                  {br.name}
                </option>
              ))}
            </select>
            <select
              value={logModuleFilter}
              onChange={(e) => setLogModuleFilter(e.target.value)}
              className="h-9 rounded border border-slate-300 bg-slate-50 px-2.5 font-semibold"
            >
              <option value="ALL">كل الأقسام ({auditModules.length})</option>
              {auditModules.map((mod) => (
                <option key={mod} value={mod}>
                  {mod}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>التاريخ والوقت</th>
                  <th>الموظف / الجوال</th>
                  <th>الفرع</th>
                  <th>القسم</th>
                  <th>الإجراء المنفذ</th>
                  <th>التفاصيل والمرجع</th>
                </tr>
              </thead>
              <tbody>
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-500">
                      لا توجد حركات مسجلة ضمن نطاق التصفية الحالي.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.slice(0, 200).map((log) => (
                    <tr key={log.id}>
                      <td className="font-mono-num text-xs whitespace-nowrap">
                        {formatDateTimeAr(log.createdAt)}
                      </td>
                      <td className="text-xs">
                        <div className="font-bold text-[#0F2744]">{log.userName}</div>
                        <div className="font-mono-num text-[11px] text-slate-500">
                          {log.userPhone || '—'}
                        </div>
                      </td>
                      <td className="text-xs">
                        {log.branchId === 'ALL'
                          ? 'الإدارة العامة'
                          : branches.find((b) => b.id === log.branchId)?.name || log.branchId}
                      </td>
                      <td>
                        <StatusTag label={log.module} tone="navy" />
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1D4ED8]">
                          <Activity className="w-3 h-3 shrink-0" />
                          <span>{log.actionType}</span>
                        </span>
                      </td>
                      <td className="text-xs text-slate-700 max-w-md">
                        <div>{log.summary}</div>
                        {log.recordId && (
                          <div className="font-mono-num text-[10px] text-slate-500 mt-0.5">
                            المرجع: {log.recordId}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* One-Time Temporary Password Confirmation Modal (Never stored in plaintext in DB) */}
      {assignedPasswordNotice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
                <h3 className="font-display font-bold text-base text-[#0F2744]">
                  كلمة المرور المؤقتة لتسليم الموظف
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAssignedPasswordNotice(null)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-slate-700">
              <p>
                تم حفظ وتشفير كلمة المرور لحساب <strong>{assignedPasswordNotice.fullName}</strong> (اسم الدخول:{' '}
                <span className="font-bold text-[#1D4ED8]">{assignedPasswordNotice.username}</span> · جوال:{' '}
                <span className="font-mono-num font-bold text-[#0F2744]">{assignedPasswordNotice.phone || '—'}</span>).
              </p>
              <div className="bg-slate-50 border border-slate-300 rounded-lg p-3 text-center space-y-1">
                <div className="text-[11px] text-slate-500">كلمة المرور المعتمدة:</div>
                <div className="font-mono-num font-bold text-xl text-[#0F2744] tracking-wide select-all">
                  {assignedPasswordNotice.temporaryPassword}
                </div>
              </div>
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                إذا كانت كلمة المرور هي الاسم الأول، سيُطلب من الموظف تغييرها عند دخوله الأول، وتظهر كلمة المرور في قائمة المستخدمين للمخولين.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `بيانات الدخول — سليم للنقل\nاسم الدخول: ${assignedPasswordNotice.username}\nالجوال: ${assignedPasswordNotice.phone}\nكلمة المرور: ${assignedPasswordNotice.temporaryPassword}`
                    );
                    setCopiedNoticePw(true);
                  } catch {
                    setCopiedNoticePw(false);
                  }
                }}
                className="px-3.5 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 text-[#0F2744] text-xs font-bold inline-flex items-center gap-1.5"
              >
                {copiedNoticePw ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedNoticePw ? 'تم النسخ' : 'نسخ بيانات الدخول'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAssignedPasswordNotice(null)}
                className="px-4 py-2 rounded-md bg-[#0F2744] text-white text-xs font-semibold"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
