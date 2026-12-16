import React, {useMemo, useState} from 'react';
import {
  Camera,
  CheckCircle2,
  Edit3,
  FileBarChart2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  IdCard,
  KeyRound,
  Plus,
  Printer,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserSquare2,
  Users,
  X,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import {PERMISSION_LABELS, ROLE_DEFAULT_PERMISSIONS, ROLE_LABELS} from '../db/seedData';
import type {
  ContractStatus,
  CurrencyCode,
  EmploymentContract,
  PermissionKey,
  StaffCategory,
  StaffMember,
  UserAccount,
  UserRole,
} from '../types/erp';
import {
  buildDynamicContractForMember,
  exportSingleContractToWordRTL,
  getPermissionRoleAccessSummary,
} from '../utils/contractTemplates';
import {exportReportToWordRTL, exportTableToCsvRTL, exportTableToExcelRTL} from '../utils/exporters';
import {
  normalizeExcelString,
  parseCurrencyCode,
  parseExcelDateISO,
  parseExcelNumber,
  resolveBranchByInput,
  type ExcelColumnDef,
} from '../utils/excelImporter';
import {
  addYearsToDateISO,
  CURRENCY_LABELS,
  formatDayAndDateAr,
  formatMoney,
  generateId,
  todayISO,
} from '../utils/formatters';
import {INITIAL_ONBOARDING_PASSWORD} from '../utils/passwordUtils';
import {convertToYer} from '../utils/reportsCalculations';
import {ExcelImportModal} from './ExcelImportModal';
import {NumericInput} from './NumericInput';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

const ALL_ROLES: UserRole[] = [
  'hq_admin',
  'exec_management',
  'transport_manager',
  'branch_cashier',
  'dispatch_clerk',
  'inbound_clerk',
  'data_entry',
  'accountant',
  'branch_manager',
  'parcel_officer',
  'cargo_supervisor',
  'clerk',
  'auditor',
];

const ALL_PERMISSIONS = Object.keys(PERMISSION_LABELS) as PermissionKey[];

function isCentralRole(role: UserRole): boolean {
  return role === 'hq_admin' || role === 'exec_management' || role === 'accountant' || role === 'auditor';
}

const DEFAULT_CONTRACT_TERMS = [
  '1. يلتزم الطرف الثاني بأداء المهام الموكلة إليه بأمانة وانضباط والالتزام بمواعيد الرحلات وتعليمات السلامة المهنية.',
  '2. مدة هذا العقد سنة ميلادية واحدة محددة المدة، ويتجدد سنوياً لمدة مماثلة بموافقة الطرفين.',
  '3. يستحق الطرف الثاني الراتب الشهري المتفق عليه في نهاية كل شهر ميلادي وفق أنظمة الصرف المعتمدة بالشركة.',
  '4. يلتزم الطرف الثاني بالمحافظة على المركبات والعهد المالية والطرود والأوراق الرسمية الخاصة بعملاء سليم للنقل.',
].join('\n');

async function readAndCompressImageFile(file: File, maxWidth = 720): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('صيغة الصورة غير مدعومة'));
    i.src = dataUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

export const HrContractsView: React.FC = () => {
  const {
    staff,
    contracts,
    violations,
    branches,
    users,
    currentUser,
    exchangeRates,
    settings,
    enabledCurrencies,
    hasPermission,
    saveStaff,
    deleteStaff,
    saveUser,
    saveContract,
    renewContract,
    deleteContract,
    openViolationModal,
    setPrintRequest,
    notify,
  } = useErp();

  const canManageHr = hasPermission('manage_hr_contracts');
  const canManageUsers = hasPermission('manage_users');
  const canManageViolations = hasPermission('manage_violations');
  const canDelete = hasPermission('delete_records');
  const canPrint = hasPermission('export_print');

  const [subTab, setSubTab] = useState<'staff' | 'contracts'>('staff');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'الكل' | StaffCategory>('الكل');
  const [staffImportOpen, setStaffImportOpen] = useState(false);
  const [contractImportOpen, setContractImportOpen] = useState(false);

  // Staff Modal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [staffForm, setStaffForm] = useState({
    employeeCode: '',
    fullName: '',
    category: 'سائق' as StaffCategory,
    jobTitle: 'سائق خط رئيسي',
    phone: '',
    branchId: branches[0]?.id || 'br-mrb-hq',
    nationalIdNumber: '',
    licenseNumber: '',
    hireDate: todayISO(),
    monthlySalary: 150000,
    currency: (settings.defaultCurrency || 'YER_NEW') as CurrencyCode,
    photoDataUrl: '' as string,
    idCardPhotoDataUrl: '' as string,
    isActive: true,
    notes: '',
    // Optional inline login account creation when adding a new staff member
    createLoginAccount: false,
    accountUsername: '',
    accountPassword: INITIAL_ONBOARDING_PASSWORD,
    accountRole: 'parcel_officer' as UserRole,
  });

  // Linked User Account Modal (inside Staff Page)
  const [accountModalStaff, setAccountModalStaff] = useState<StaffMember | null>(null);
  const [accountForm, setAccountForm] = useState<{
    existingUserId: string | null;
    username: string;
    password: string;
    role: UserRole;
    assignedBranchId: string;
    permissions: PermissionKey[];
    isActive: boolean;
    responsibilities: string;
  }>({
    existingUserId: null,
    username: '',
    password: INITIAL_ONBOARDING_PASSWORD,
    role: 'parcel_officer',
    assignedBranchId: branches[0]?.id || 'br-mrb-hq',
    permissions: [...ROLE_DEFAULT_PERMISSIONS.parcel_officer],
    isActive: true,
    responsibilities: '',
  });

  // Dynamic Contract Preview Modal
  const [dynamicPreviewContract, setDynamicPreviewContract] = useState<EmploymentContract | null>(null);
  const [batchDatesModalOpen, setBatchDatesModalOpen] = useState(false);
  const [batchStartDate, setBatchStartDate] = useState('');
  const [batchEndDate, setBatchEndDate] = useState('');

  // Image Inspection Modal
  const [previewImage, setPreviewImage] = useState<{title: string; src: string} | null>(null);

  // Contract Modal
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [editingContractId, setEditingContractId] = useState<string | null>(null);
  const [contractForm, setContractForm] = useState({
    contractNumber: '',
    staffId: '',
    contractTitle: 'عقد عمل محدد المدة (سائق / موظف)',
    startDate: '',
    endDate: '',
    durationMonths: 12,
    autoRenewAnnual: true,
    agreedSalary: 150000,
    currency: (settings.defaultCurrency || 'YER_NEW') as CurrencyCode,
    jobTitle: '',
    department: '',
    responsibilities: '',
    permissionsSummary: '',
    regulatoryClauses: '',
    confidentialityClause: '',
    terms: DEFAULT_CONTRACT_TERMS,
    status: 'ساري' as ContractStatus,
  });

  const getBranchName = (id?: string) => {
    if (id === 'ALL') return 'الإدارة العامة والمركز الرئيسي (كافة الفروع)';
    return branches.find((b) => b.id === id)?.name || id || '—';
  };

  const findLinkedUser = (member: StaffMember): UserAccount | undefined => {
    return (
      (member.linkedUserId ? users.find((u) => u.id === member.linkedUserId) : undefined) ||
      users.find((u) => u.staffId === member.id) ||
      users.find(
        (u) =>
          (member.employeeCode && u.employeeCode?.trim().toLowerCase() === member.employeeCode.trim().toLowerCase()) ||
          u.fullName.trim() === member.fullName.trim()
      )
    );
  };

  const visibleStaff = useMemo(() => {
    const scope = settings.activeBranchId;
    const q = searchTerm.trim().toLowerCase();
    return staff.filter((s) => {
      if (scope !== 'ALL' && s.branchId !== scope) return false;
      if (categoryFilter !== 'الكل' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.employeeCode.toLowerCase().includes(q) ||
        s.phone.includes(q) ||
        s.nationalIdNumber.includes(q) ||
        (s.licenseNumber || '').includes(q)
      );
    });
  }, [staff, settings.activeBranchId, categoryFilter, searchTerm]);

  const visibleContracts = useMemo(() => {
    const scope = settings.activeBranchId;
    const q = searchTerm.trim().toLowerCase();
    return contracts.filter((c) => {
      if (scope !== 'ALL' && c.branchId !== scope) return false;
      if (!q) return true;
      return (
        c.contractNumber.toLowerCase().includes(q) ||
        c.staffName.toLowerCase().includes(q) ||
        c.contractTitle.toLowerCase().includes(q)
      );
    });
  }, [contracts, settings.activeBranchId, searchTerm]);

  const openNewStaffModal = () => {
    setEditingStaffId(null);
    const nextNum = 100 + staff.length + 1;
    const defaultBranch = settings.activeBranchId === 'ALL' ? branches[0]?.id || 'br-mrb-hq' : settings.activeBranchId;
    setStaffForm({
      employeeCode: `EMP-${nextNum}`,
      fullName: '',
      category: 'سائق',
      jobTitle: 'سائق حافلة',
      phone: '',
      branchId: defaultBranch,
      nationalIdNumber: '',
      licenseNumber: '',
      hireDate: todayISO(),
      monthlySalary: 150000,
      currency: settings.defaultCurrency || 'YER_NEW',
      photoDataUrl: '',
      idCardPhotoDataUrl: '',
      isActive: true,
      notes: '',
      createLoginAccount: false,
      accountUsername: '',
      accountPassword: INITIAL_ONBOARDING_PASSWORD,
      accountRole: 'parcel_officer',
    });
    setStaffModalOpen(true);
  };

  const openEditStaffModal = (s: StaffMember) => {
    const linked = findLinkedUser(s);
    setEditingStaffId(s.id);
    setStaffForm({
      employeeCode: s.employeeCode,
      fullName: s.fullName,
      category: s.category,
      jobTitle: s.jobTitle,
      phone: s.phone,
      branchId: s.branchId,
      nationalIdNumber: s.nationalIdNumber,
      licenseNumber: s.licenseNumber || '',
      hireDate: s.hireDate,
      monthlySalary: s.monthlySalary,
      currency: s.currency,
      photoDataUrl: s.photoDataUrl || '',
      idCardPhotoDataUrl: s.idCardPhotoDataUrl || '',
      isActive: s.isActive,
      notes: s.notes || '',
      createLoginAccount: false,
      accountUsername: linked?.username || '',
      accountPassword: '',
      accountRole: linked?.role || 'parcel_officer',
    });
    setStaffModalOpen(true);
  };

  const openLinkedAccountModal = (member: StaffMember) => {
    const existingUser = findLinkedUser(member);
    const suggestedUsername =
      existingUser?.username ||
      `emp.${member.employeeCode.toLowerCase().replace(/[^a-z0-9]/g, '') || member.id.slice(-4)}`;
    setAccountModalStaff(member);
    setAccountForm({
      existingUserId: existingUser?.id || null,
      username: suggestedUsername,
      password: existingUser ? '' : INITIAL_ONBOARDING_PASSWORD,
      role: existingUser?.role || 'parcel_officer',
      assignedBranchId: existingUser?.assignedBranchId || member.branchId || 'br-mrb-hq',
      permissions: existingUser ? [...existingUser.permissions] : [...ROLE_DEFAULT_PERMISSIONS.parcel_officer],
      isActive: existingUser ? existingUser.isActive : member.isActive,
      responsibilities: existingUser?.responsibilities || member.notes || '',
    });
  };

  const handleSaveLinkedAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountModalStaff) return;
    if (!accountForm.username.trim()) {
      notify('يرجى إدخال اسم المستخدم للحساب', 'warning');
      return;
    }
    if (!accountForm.existingUserId && !accountForm.password.trim()) {
      notify('يرجى إدخال كلمة المرور الأولية للحساب الجديد', 'warning');
      return;
    }
    const existing = accountForm.existingUserId
      ? users.find((u) => u.id === accountForm.existingUserId)
      : undefined;
    const userId = existing?.id || generateId('USR');
    const userRecord: UserAccount = {
      id: userId,
      username: accountForm.username.trim(),
      employeeCode: accountModalStaff.employeeCode,
      staffId: accountModalStaff.id,
      fullName: accountModalStaff.fullName,
      jobTitle: accountModalStaff.jobTitle,
      department: getBranchName(accountForm.assignedBranchId),
      responsibilities: accountForm.responsibilities.trim() || existing?.responsibilities,
      phone: accountModalStaff.phone,
      pinCode: accountForm.password.trim(),
      passwordHash: existing?.passwordHash,
      mustChangePassword: existing?.mustChangePassword,
      role: accountForm.role,
      assignedBranchId: accountForm.assignedBranchId,
      permissions: accountForm.permissions,
      isActive: accountForm.isActive,
      lastLoginAt: existing?.lastLoginAt,
      updatedAt: new Date().toISOString(),
    };
    await saveUser(userRecord);
    if (accountModalStaff.linkedUserId !== userId) {
      await saveStaff({...accountModalStaff, linkedUserId: userId}, true);
    }
    setAccountModalStaff(null);
  };

  const handlePhotoUpload = async (field: 'photoDataUrl' | 'idCardPhotoDataUrl', file?: File) => {
    if (!file) return;
    try {
      const compressed = await readAndCompressImageFile(file);
      setStaffForm((prev) => ({...prev, [field]: compressed}));
    } catch {
      notify('تعذر معالجة الصورة المختارة — يرجى اختيار ملف صورة صالح', 'error');
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm.fullName.trim() || !staffForm.phone.trim() || !staffForm.nationalIdNumber.trim()) {
      notify('يرجى إدخال الاسم الكامل ورقم الهاتف ورقم البطاقة الشخصية', 'warning');
      return;
    }
    const existing = editingStaffId ? staff.find((s) => s.id === editingStaffId) : undefined;
    const nowIso = new Date().toISOString();
    const staffId = editingStaffId || generateId('STF');
    let linkedUserId = existing?.linkedUserId;

    if (!editingStaffId && canManageUsers && staffForm.createLoginAccount) {
      if (!staffForm.accountUsername.trim()) {
        notify('يرجى إدخال اسم المستخدم أو إلغاء خيار إنشاء حساب دخول الآن', 'warning');
        return;
      }
      const dup = users.find(
        (u) => u.username.trim().toLowerCase() === staffForm.accountUsername.trim().toLowerCase()
      );
      if (dup) {
        notify(`اسم المستخدم (${staffForm.accountUsername.trim()}) مستخدم لموظف آخر`, 'error');
        return;
      }
      linkedUserId = generateId('USR');
    }

    const record: StaffMember = {
      id: staffId,
      employeeCode: staffForm.employeeCode.trim().toUpperCase(),
      fullName: staffForm.fullName.trim(),
      category: staffForm.category,
      jobTitle: staffForm.jobTitle.trim() || staffForm.category,
      phone: staffForm.phone.trim(),
      branchId: staffForm.branchId,
      nationalIdNumber: staffForm.nationalIdNumber.trim(),
      licenseNumber: staffForm.licenseNumber.trim() || undefined,
      hireDate: staffForm.hireDate,
      monthlySalary: Number(staffForm.monthlySalary) || 0,
      currency: staffForm.currency,
      photoDataUrl: staffForm.photoDataUrl || undefined,
      idCardPhotoDataUrl: staffForm.idCardPhotoDataUrl || undefined,
      linkedUserId,
      isActive: staffForm.isActive,
      notes: staffForm.notes.trim() || undefined,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    await saveStaff(record);

    if (!editingStaffId && canManageUsers && staffForm.createLoginAccount && linkedUserId) {
      const assignedScope = isCentralRole(staffForm.accountRole) ? 'ALL' : staffForm.branchId;
      await saveUser(
        {
          id: linkedUserId,
          username: staffForm.accountUsername.trim(),
          employeeCode: record.employeeCode,
          staffId: record.id,
          fullName: record.fullName,
          jobTitle: record.jobTitle,
          department: getBranchName(assignedScope),
          responsibilities: record.notes,
          phone: record.phone,
          pinCode: staffForm.accountPassword.trim() || INITIAL_ONBOARDING_PASSWORD,
          role: staffForm.accountRole,
          assignedBranchId: assignedScope,
          permissions: [...ROLE_DEFAULT_PERMISSIONS[staffForm.accountRole]],
          isActive: record.isActive,
          updatedAt: nowIso,
        },
        true
      );
      notify(`تم إنشاء ملف (${record.fullName}) وربط حساب الدخول (${staffForm.accountUsername.trim()}) بنجاح`);
    }

    setStaffModalOpen(false);
  };

  const openDynamicContractPreview = (member: StaffMember) => {
    const linkedUser = findLinkedUser(member);
    const branch = branches.find((b) => b.id === member.branchId);
    const existingContract = contracts.find((c) => c.staffId === member.id);
    const dynamicDraft = buildDynamicContractForMember(
      member,
      linkedUser,
      branch,
      contracts.length,
      existingContract
        ? {
            contractId: existingContract.id,
            contractNumber: existingContract.contractNumber,
            startDate: existingContract.startDate,
            endDate: existingContract.endDate,
          }
        : {startDate: '', endDate: ''}
    );
    if (existingContract) {
      dynamicDraft.renewalCount = existingContract.renewalCount;
      dynamicDraft.status = existingContract.status;
      dynamicDraft.createdAt = existingContract.createdAt;
    }
    setDynamicPreviewContract(dynamicDraft);
  };

  const handleSaveAndPrintDynamicContract = async (printAfter: boolean) => {
    if (!dynamicPreviewContract) return;
    if (!dynamicPreviewContract.startDate || !dynamicPreviewContract.endDate) {
      notify('التاريخ لا يُضاف تلقائياً — يرجى إدخال تاريخ بداية العقد وتاريخ الانتهاء يدوياً قبل الحفظ', 'warning');
      return;
    }
    await saveContract(dynamicPreviewContract);
    const savedId = dynamicPreviewContract.id;
    const savedNum = dynamicPreviewContract.contractNumber;
    if (printAfter) {
      setDynamicPreviewContract(null);
      setPrintRequest({
        kind: 'employment_contract',
        title: `عقد عمل رسمي — ${savedNum}`,
        recordId: savedId,
      });
    } else {
      setDynamicPreviewContract(null);
    }
  };

  const handleOpenBatchContractsModal = () => {
    const missingMembers = visibleStaff.filter((s) => s.isActive && !contracts.some((c) => c.staffId === s.id));
    if (missingMembers.length === 0) {
      notify('جميع الموظفين النشطين يمتلكون عقود عمل مسجلة مسبقاً — يمكنك معاينة أو تحديث أي عقد فردياً', 'info');
      return;
    }
    setBatchStartDate('');
    setBatchEndDate('');
    setBatchDatesModalOpen(true);
  };

  const handleConfirmBatchGenerateDynamicContracts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchStartDate || !batchEndDate) {
      notify('يرجى إدخال تاريخ البداية وتاريخ الانتهاء يدوياً لتوليد العقود', 'warning');
      return;
    }
    const activeMembers = visibleStaff.filter((s) => s.isActive);
    let createdCount = 0;
    let runningTotal = contracts.length;
    for (const member of activeMembers) {
      const hasExisting = contracts.some((c) => c.staffId === member.id);
      if (hasExisting) continue;
      const linkedUser = findLinkedUser(member);
      const branch = branches.find((b) => b.id === member.branchId);
      const draft = buildDynamicContractForMember(member, linkedUser, branch, runningTotal, {
        startDate: batchStartDate,
        endDate: batchEndDate,
      });
      await saveContract(draft, true);
      runningTotal += 1;
      createdCount += 1;
    }
    setBatchDatesModalOpen(false);
    if (createdCount === 0) {
      notify('جميع الموظفين النشطين يمتلكون عقود عمل مسجلة مسبقاً', 'info');
    } else {
      notify(`تم توليد وحفظ ${createdCount} عقد عمل ديناميكي بالتواريخ المحددة (${batchStartDate} ← ${batchEndDate})`);
    }
  };

  const openNewContractModal = (preselectedStaff?: StaffMember) => {
    const targetStaff = preselectedStaff || visibleStaff[0] || staff[0];
    const linkedUser = targetStaff ? findLinkedUser(targetStaff) : undefined;
    const branch = targetStaff ? branches.find((b) => b.id === targetStaff.branchId) : undefined;
    const generated = targetStaff
      ? buildDynamicContractForMember(targetStaff, linkedUser, branch, contracts.length, {
          startDate: '',
          endDate: '',
        })
      : null;

    setEditingContractId(null);
    setContractForm({
      contractNumber:
        generated?.contractNumber ||
        `CNT-${new Date().getFullYear()}-${String(contracts.length + 1).padStart(3, '0')}`,
      staffId: targetStaff?.id || '',
      contractTitle: generated?.contractTitle || 'عقد عمل إداري وتشغيلي (محدد المدة)',
      startDate: '',
      endDate: '',
      durationMonths: 12,
      autoRenewAnnual: true,
      agreedSalary: targetStaff?.monthlySalary || 150000,
      currency: targetStaff?.currency || settings.defaultCurrency || 'YER_NEW',
      jobTitle: generated?.jobTitle || targetStaff?.jobTitle || '',
      department: generated?.department || getBranchName(targetStaff?.branchId),
      responsibilities: generated?.responsibilities || '',
      permissionsSummary: generated?.permissionsSummary || '',
      regulatoryClauses: generated?.regulatoryClauses || '',
      confidentialityClause: generated?.confidentialityClause || '',
      terms: generated?.terms || DEFAULT_CONTRACT_TERMS,
      status: 'ساري',
    });
    setContractModalOpen(true);
  };

  const openEditContractModal = (c: EmploymentContract) => {
    const member = staff.find((s) => s.id === c.staffId);
    const linkedUser = member ? findLinkedUser(member) : undefined;
    const branch = member ? branches.find((b) => b.id === member.branchId) : undefined;
    const fallbackDyn = member
      ? buildDynamicContractForMember(member, linkedUser, branch, contracts.length, {
          contractId: c.id,
          contractNumber: c.contractNumber,
        })
      : null;

    setEditingContractId(c.id);
    setContractForm({
      contractNumber: c.contractNumber,
      staffId: c.staffId,
      contractTitle: c.contractTitle,
      startDate: c.startDate,
      endDate: c.endDate,
      durationMonths: c.durationMonths,
      autoRenewAnnual: c.autoRenewAnnual,
      agreedSalary: c.agreedSalary,
      currency: c.currency,
      jobTitle: c.jobTitle || fallbackDyn?.jobTitle || '',
      department: c.department || fallbackDyn?.department || '',
      responsibilities: c.responsibilities || fallbackDyn?.responsibilities || '',
      permissionsSummary: c.permissionsSummary || fallbackDyn?.permissionsSummary || '',
      regulatoryClauses: c.regulatoryClauses || fallbackDyn?.regulatoryClauses || '',
      confidentialityClause: c.confidentialityClause || fallbackDyn?.confidentialityClause || '',
      terms: c.terms,
      status: c.status,
    });
    setContractModalOpen(true);
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = staff.find((s) => s.id === contractForm.staffId);
    if (!member) {
      notify('يرجى اختيار الموظف أو السائق المرتبط بالعقد', 'warning');
      return;
    }
    if (!contractForm.startDate || !contractForm.endDate) {
      notify('يرجى إدخال تاريخ بداية العقد وتاريخ انتهاء المدة يدوياً (لا يُعبأ تلقائياً)', 'warning');
      return;
    }
    const existing = editingContractId ? contracts.find((c) => c.id === editingContractId) : undefined;
    const nowIso = new Date().toISOString();
    const record: EmploymentContract = {
      id: editingContractId || generateId('CNT'),
      contractNumber: contractForm.contractNumber.trim().toUpperCase(),
      staffId: member.id,
      staffName: member.fullName,
      branchId: member.branchId,
      contractTitle: contractForm.contractTitle.trim(),
      startDate: contractForm.startDate,
      endDate: contractForm.endDate,
      durationMonths: Number(contractForm.durationMonths) || 12,
      autoRenewAnnual: contractForm.autoRenewAnnual,
      renewalCount: existing?.renewalCount || 0,
      agreedSalary: Number(contractForm.agreedSalary) || 0,
      currency: contractForm.currency,
      jobTitle: contractForm.jobTitle.trim() || member.jobTitle,
      department: contractForm.department.trim() || getBranchName(member.branchId),
      responsibilities: contractForm.responsibilities.trim() || undefined,
      permissionsSummary: contractForm.permissionsSummary.trim() || undefined,
      regulatoryClauses: contractForm.regulatoryClauses.trim() || undefined,
      confidentialityClause: contractForm.confidentialityClause.trim() || undefined,
      terms: contractForm.terms.trim(),
      status: contractForm.status,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    await saveContract(record);
    setContractModalOpen(false);
  };

  const handleExportExcel = async () => {
    if (subTab === 'staff') {
      const totalRows: Array<Array<string | number>> = enabledCurrencies
        .filter((cur) => cur === 'YER_NEW' || cur === 'YER' || visibleStaff.some((s) => s.currency === cur))
        .map((cur) => {
          const list = visibleStaff.filter((s) => s.currency === cur);
          const salarySum = list.reduce((sum, s) => sum + s.monthlySalary, 0);
          return [
            `الإجمالي (${cur})`,
            `عدد الكوادر: ${list.length}`,
            '',
            '',
            '',
            '',
            '',
            '',
            formatMoney(salarySum, cur),
            '',
            '',
            '',
          ];
        });
      const totalYer = visibleStaff.reduce(
        (sum, s) => sum + convertToYer(s.monthlySalary, s.currency, exchangeRates),
        0
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `إجمالي ${visibleStaff.length} موظف/سائق`,
        '',
        '',
        '',
        '',
        '',
        '',
        formatMoney(totalYer, 'YER'),
        '',
        '',
        '',
      ]);

      await exportTableToExcelRTL(
        `salim-staff-${todayISO()}.xlsx`,
        'الموظفون والسائقون',
        ['الكود', 'الاسم الكامل', 'الفئة', 'المسمى الوظيفي', 'الفرع', 'الهاتف', 'البطاقة الشخصية', 'رخصة القيادة', 'الراتب', 'تاريخ التعيين', 'الصورة الشخصية', 'صورة البطاقة'],
        visibleStaff.map((s) => [
          s.employeeCode,
          s.fullName,
          s.category,
          s.jobTitle,
          getBranchName(s.branchId),
          s.phone,
          s.nationalIdNumber,
          s.licenseNumber || '—',
          formatMoney(s.monthlySalary, s.currency),
          s.hireDate,
          s.photoDataUrl ? 'مرفقة' : 'غير مرفقة',
          s.idCardPhotoDataUrl ? 'مرفقة' : 'غير مرفقة',
        ]),
        {
          totalRows,
          title: 'كشف بيانات الموظفين والسائقين وحسابات الدخول',
          subtitle: `تاريخ الإصدار: ${todayISO()} — إجمالي الكوادر: ${visibleStaff.length}`,
          footerNote: settings.printFooterNote,
        }
      );
      notify('تم تصدير سجل الموظفين والسائقين إلى Excel');
    } else {
      const totalRows: Array<Array<string | number>> = enabledCurrencies
        .filter((cur) => cur === 'YER_NEW' || cur === 'YER' || visibleContracts.some((c) => c.currency === cur))
        .map((cur) => {
          const list = visibleContracts.filter((c) => c.currency === cur);
          const salarySum = list.reduce((sum, c) => sum + c.agreedSalary, 0);
          return [
            `الإجمالي (${cur})`,
            `عدد العقود: ${list.length}`,
            '',
            '',
            '',
            '',
            '',
            list.reduce((sum, c) => sum + c.renewalCount, 0),
            formatMoney(salarySum, cur),
            '',
          ];
        });
      const totalYer = visibleContracts.reduce(
        (sum, c) => sum + convertToYer(c.agreedSalary, c.currency, exchangeRates),
        0
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `إجمالي ${visibleContracts.length} عقد`,
        '',
        '',
        '',
        '',
        '',
        visibleContracts.reduce((sum, c) => sum + c.renewalCount, 0),
        formatMoney(totalYer, 'YER'),
        '',
      ]);

      await exportTableToExcelRTL(
        `salim-contracts-${todayISO()}.xlsx`,
        'العقود محددة المدة',
        ['رقم العقد', 'الموظف/السائق', 'الفرع', 'العنوان', 'بداية العقد', 'نهاية العقد', 'المدة (شهور)', 'التجديدات', 'الراتب', 'الحالة'],
        visibleContracts.map((c) => [
          c.contractNumber,
          c.staffName,
          getBranchName(c.branchId),
          c.contractTitle,
          c.startDate,
          c.endDate,
          c.durationMonths,
          c.renewalCount,
          formatMoney(c.agreedSalary, c.currency),
          c.status,
        ]),
        {
          totalRows,
          title: 'كشف العقود محددة المدة والتجديد السنوي',
          subtitle: `تاريخ الإصدار: ${todayISO()} — إجمالي العقود: ${visibleContracts.length}`,
          footerNote: settings.printFooterNote,
        }
      );
      notify('تم تصدير سجل العقود إلى Excel');
    }
  };

  const handleExportWord = async () => {
    if (subTab === 'staff') {
      const totalYer = visibleStaff.reduce(
        (sum, s) => sum + convertToYer(s.monthlySalary, s.currency, exchangeRates),
        0
      );
      await exportReportToWordRTL(
        `salim-staff-${todayISO()}.docx`,
        'كشف بيانات الموظفين والسائقين',
        `التاريخ: ${todayISO()} | عدد الكوادر: ${visibleStaff.length}`,
        ['الكود', 'الاسم', 'الفئة', 'الفرع', 'الهاتف', 'البطاقة الشخصية', 'الراتب'],
        visibleStaff.map((s) => [
          s.employeeCode,
          s.fullName,
          s.category,
          getBranchName(s.branchId),
          s.phone,
          s.nationalIdNumber,
          formatMoney(s.monthlySalary, s.currency),
        ]),
        undefined,
        {
          totalRows: [
            ['الإجمالي الموحد', `عدد الكوادر: ${visibleStaff.length}`, '', '', '', '', formatMoney(totalYer, 'YER')],
          ],
          footerNote: settings.printFooterNote,
        }
      );
    } else {
      const totalYer = visibleContracts.reduce(
        (sum, c) => sum + convertToYer(c.agreedSalary, c.currency, exchangeRates),
        0
      );
      await exportReportToWordRTL(
        `salim-contracts-${todayISO()}.docx`,
        'كشف العقود محددة المدة والتجديد السنوي',
        `التاريخ: ${todayISO()} | إجمالي العقود: ${visibleContracts.length}`,
        ['رقم العقد', 'الاسم', 'البداية', 'النهاية', 'التجديدات', 'الراتب', 'الحالة'],
        visibleContracts.map((c) => [
          c.contractNumber,
          c.staffName,
          c.startDate,
          c.endDate,
          c.renewalCount,
          formatMoney(c.agreedSalary, c.currency),
          c.status,
        ]),
        undefined,
        {
          totalRows: [
            [
              'الإجمالي الموحد',
              `عدد العقود: ${visibleContracts.length}`,
              '',
              '',
              visibleContracts.reduce((sum, c) => sum + c.renewalCount, 0),
              formatMoney(totalYer, 'YER'),
              '',
            ],
          ],
          footerNote: settings.printFooterNote,
        }
      );
    }
    notify('تم تصدير التقرير إلى Word');
  };

  const handleExportCsv = () => {
    if (subTab === 'staff') {
      exportTableToCsvRTL(
        `salim-staff-${todayISO()}.csv`,
        ['الكود', 'الاسم الكامل', 'الفئة', 'المسمى الوظيفي', 'الفرع', 'حساب الدخول', 'حالة الحساب', 'الهاتف', 'البطاقة الشخصية', 'الراتب', 'العملة'],
        visibleStaff.map((s) => {
          const u = findLinkedUser(s);
          return [
            s.employeeCode,
            s.fullName,
            s.category,
            s.jobTitle,
            getBranchName(s.branchId),
            u ? u.username : 'غير مربوط',
            u ? (u.isActive ? 'نشط' : 'موقوف') : '—',
            s.phone,
            s.nationalIdNumber,
            s.monthlySalary,
            s.currency,
          ];
        })
      );
      notify('تم تصدير سجل الموظفين وحساباتهم إلى CSV (UTF-8)');
    } else {
      exportTableToCsvRTL(
        `salim-contracts-${todayISO()}.csv`,
        ['رقم العقد', 'الموظف/السائق', 'الفرع', 'عنوان العقد', 'بداية العقد', 'نهاية العقد', 'التجديدات', 'الراتب', 'العملة', 'الحالة'],
        visibleContracts.map((c) => [
          c.contractNumber,
          c.staffName,
          getBranchName(c.branchId),
          c.contractTitle,
          c.startDate,
          c.endDate,
          c.renewalCount,
          c.agreedSalary,
          c.currency,
          c.status,
        ])
      );
      notify('تم تصدير سجل العقود إلى CSV (UTF-8)');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            بيانات الموظفين والسائقين وحسابات الدخول والعقود محددة المدة
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            ملفات الموظفين والسائقين شاملة الصورة الشخصية وصورة البطاقة الشخصية، ربط حسابات الدخول والصلاحيات، وتوليد نماذج العقود الديناميكية.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="hr_contracts" label="تعليمات الصفحة" />
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-slate-700" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportWord()}
            className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-[#0F2744]" />
            <span>Word</span>
          </button>
          {canPrint && (
            <>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'employment_contract',
                    title: 'نموذج عقد عمل فارغ للطباعة',
                  })
                }
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>نموذج عقد فارغ</span>
              </button>
              <button
                type="button"
                disabled={(subTab === 'staff' ? visibleStaff.length : visibleContracts.length) === 0}
                onClick={() =>
                  subTab === 'staff'
                    ? setPrintRequest({
                        kind: 'batch_print',
                        batchPrintType: 'staff',
                        title: `طباعة كشوف الموظفين والسائقين (${visibleStaff.length})`,
                        recordIds: visibleStaff.map((s) => s.id),
                      })
                    : setPrintRequest({
                        kind: 'batch_print',
                        batchPrintType: 'contracts',
                        title: `طباعة كافة عقود العمل (${visibleContracts.length})`,
                        recordIds: visibleContracts.map((c) => c.id),
                      })
                }
                className="px-3 py-2 rounded-md border border-[#0F2744] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{subTab === 'staff' ? 'طباعة كل الكوادر' : 'طباعة كل العقود'}</span>
              </button>
            </>
          )}
          {canManageHr && (
            <>
              <button
                type="button"
                onClick={() =>
                  subTab === 'staff' ? setStaffImportOpen(true) : setContractImportOpen(true)
                }
                className="px-3.5 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 text-[#1D4ED8]" />
                <span>{subTab === 'staff' ? 'استيراد موظفين (Excel)' : 'استيراد عقود (Excel)'}</span>
              </button>
              <button
                type="button"
                onClick={openNewStaffModal}
                className="px-3.5 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة موظف / سائق</span>
              </button>
              <button
                type="button"
                onClick={() => openNewContractModal()}
                className="px-3.5 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FileSignature className="w-4 h-4" />
                <span>إصدار عقد جديد</span>
              </button>
              {subTab === 'contracts' && (
                <button
                  type="button"
                  onClick={handleOpenBatchContractsModal}
                  className="px-3.5 py-2 rounded-md border border-[#0F2744] bg-slate-50 hover:bg-slate-100 text-[#0F2744] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#1D4ED8]" />
                  <span>توليد عقود الهيكل للموظفين</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Security & Access Separation Banner */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0F2744]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#1D4ED8] shrink-0" />
          <span>
            <strong>ضوابط الحسابات والصلاحيات:</strong> يرتبط كل موظف بحساب دخول شخصي وصلاحيات محددة (قراءة، إدخال، تعديل، مراجعة، اعتماد) وفق فرعه وموقعه التنظيمي، مع منع مشاركة الحسابات أو تجاوز الصلاحيات دون تفويض.
          </span>
        </div>
        <span className="font-mono-num text-[11px] font-bold text-[#1D4ED8]">
          المرتبطون بحساب دخول: {staff.filter((s) => Boolean(findLinkedUser(s))).length} / {staff.length}
        </span>
      </div>

      {/* Sub-Tabs & Search */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('staff')}
            className={`px-4 py-2 rounded-md text-xs font-bold inline-flex items-center gap-1.5 ${
              subTab === 'staff' ? 'bg-[#0F2744] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>الموظفون والسائقون ({visibleStaff.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('contracts')}
            className={`px-4 py-2 rounded-md text-xs font-bold inline-flex items-center gap-1.5 ${
              subTab === 'contracts' ? 'bg-[#0F2744] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileSignature className="w-4 h-4" />
            <span>العقود محددة المدة والتجديد ({visibleContracts.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'staff' && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'الكل' | StaffCategory)}
              className="h-9 rounded border border-slate-300 px-2.5 text-xs font-semibold"
            >
              <option value="الكل">كافة الفئات</option>
              <option value="سائق">السائقون فقط</option>
              <option value="موظف">الموظفون فقط</option>
            </select>
          )}
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث بالاسم، الكود، الهاتف، رقم الهوية، رقم العقد..."
            className="h-9 w-64 rounded border border-slate-300 px-3 text-xs"
          />
        </div>
      </div>

      {/* Staff Tab */}
      {subTab === 'staff' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleStaff.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
              لا توجد ملفات موظفين أو سائقين مطابقة للبحث.
            </div>
          ) : (
            visibleStaff.map((s) => (
              <div key={s.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                <div className="p-4 flex items-start gap-3 border-b border-slate-100">
                  {/* Personal Photo */}
                  <button
                    type="button"
                    onClick={() =>
                      s.photoDataUrl && setPreviewImage({title: `الصورة الشخصية — ${s.fullName}`, src: s.photoDataUrl})
                    }
                    className="w-16 h-16 rounded-lg border border-slate-300 bg-slate-100 flex items-center justify-center overflow-hidden shrink-0"
                    title={s.photoDataUrl ? 'اضغط لتكبير الصورة الشخصية' : 'لا توجد صورة شخصية'}
                  >
                    {s.photoDataUrl ? (
                      <img src={s.photoDataUrl} alt={s.fullName} className="w-full h-full object-cover" />
                    ) : (
                      <UserSquare2 className="w-7 h-7 text-slate-400" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[11px] font-bold text-[#1D4ED8]">{s.employeeCode}</span>
                      <StatusTag label={s.category} tone={s.category === 'سائق' ? 'navy' : 'blue'} />
                    </div>
                    <h3 className="font-display font-bold text-sm text-[#0F2744] truncate mt-0.5">{s.fullName}</h3>
                    <div className="text-xs text-slate-600 truncate">{s.jobTitle}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{getBranchName(s.branchId)}</div>
                  </div>
                </div>

                <div className="p-4 space-y-2 text-xs flex-1">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-slate-500 block text-[11px]">الهاتف</span>
                      <span className="font-mono-num font-semibold">{s.phone}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">الراتب الشهري</span>
                      <span className="font-mono-num font-bold text-[#0F2744]">
                        {formatMoney(s.monthlySalary, s.currency)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">البطاقة الشخصية</span>
                      <span className="font-mono-num font-semibold">{s.nationalIdNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">تاريخ التعيين</span>
                      <span className="font-mono-num">{formatDayAndDateAr(s.hireDate)}</span>
                    </div>
                    {s.licenseNumber && (
                      <div className="col-span-2">
                        <span className="text-slate-500 block text-[11px]">رخصة القيادة</span>
                        <span className="font-mono-num font-semibold">{s.licenseNumber}</span>
                      </div>
                    )}
                  </div>

                  {/* ID Card Photo Thumbnail */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <IdCard className="w-4 h-4 text-slate-500" />
                      <span className="text-[11px] font-semibold text-slate-700">صورة البطاقة الشخصية:</span>
                    </div>
                    {s.idCardPhotoDataUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewImage({
                            title: `صورة البطاقة الشخصية — ${s.fullName}`,
                            src: s.idCardPhotoDataUrl!,
                          })
                        }
                        className="px-2 py-1 rounded border border-blue-300 bg-blue-50 text-[#1D4ED8] text-[11px] font-semibold"
                      >
                        عرض الصورة
                      </button>
                    ) : (
                      <span className="text-[11px] text-amber-800">غير مرفقة</span>
                    )}
                  </div>

                  {/* Linked Login Account & Access Scope */}
                  {(() => {
                    const linkedUser = findLinkedUser(s);
                    const accessItems = linkedUser ? getPermissionRoleAccessSummary(linkedUser.permissions) : [];
                    return (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#0F2744] inline-flex items-center gap-1">
                            <KeyRound className="w-3.5 h-3.5 text-[#1D4ED8]" />
                            <span>حساب الدخول:</span>
                          </span>
                          {linkedUser ? (
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono-num text-[11px] font-bold text-[#1D4ED8]">
                                {linkedUser.username}
                              </span>
                              <StatusTag
                                label={linkedUser.isActive ? 'نشط' : 'موقوف'}
                                tone={linkedUser.isActive ? 'blue' : 'crimson'}
                              />
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-800 font-semibold">غير مربوط بحساب</span>
                          )}
                        </div>
                        {linkedUser && (
                          <div className="bg-slate-50 border border-slate-200 rounded px-2 py-1.5 space-y-1">
                            <div className="text-[10px] text-slate-600 flex items-center justify-between gap-1">
                              <span className="truncate">{ROLE_LABELS[linkedUser.role]}</span>
                              <span className="font-mono-num text-[#0F2744] font-semibold shrink-0">
                                {linkedUser.assignedBranchId === 'ALL' ? 'كافة الفروع' : getBranchName(linkedUser.assignedBranchId)}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {accessItems.map((acc) => (
                                <span
                                  key={acc.label}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                    acc.active
                                      ? 'bg-blue-50 border-blue-200 text-[#0F2744]'
                                      : 'bg-white border-slate-200 text-slate-400 line-through'
                                  }`}
                                >
                                  {acc.label}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Staff Violations Summary */}
                  {(() => {
                    const staffVios = violations.filter((v) => v.staffId === s.id);
                    const pen = staffVios
                      .filter((v) => v.status === 'معتمدة ومخصومة')
                      .reduce((sum, v) => sum + v.penaltyAmount, 0);
                    return (
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-600">سجل المخالفات والجزاءات:</span>
                        {staffVios.length === 0 ? (
                          <span className="text-[11px] font-semibold text-slate-500">سجل نظيف (0)</span>
                        ) : (
                          <span className="text-[11px] font-bold text-red-700 font-mono-num">
                            {staffVios.length} مخالفة{pen > 0 ? ` · خصم ${formatMoney(pen, s.currency)}` : ''}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {canPrint && (
                      <button
                        type="button"
                        onClick={() =>
                          setPrintRequest({
                            kind: 'staff_driver_report',
                            title: `التقرير الشامل — ${s.fullName}`,
                            selectedStaffId: s.id,
                          })
                        }
                        className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-blue-50 text-[#0F2744] text-[11px] font-semibold inline-flex items-center gap-1"
                        title="طباعة التقرير الشامل للموظف / السائق"
                      >
                        <FileBarChart2 className="w-3 h-3 text-[#1D4ED8]" />
                        <span>تقرير</span>
                      </button>
                    )}
                    {canManageUsers && (
                      <button
                        type="button"
                        onClick={() => openLinkedAccountModal(s)}
                        className="px-2 py-1 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-[11px] font-semibold inline-flex items-center gap-1"
                        title="ربط أو تعديل حساب الدخول وكلمة المرور والصلاحيات"
                      >
                        <Shield className="w-3 h-3 text-[#1D4ED8]" />
                        <span>حساب الدخول</span>
                      </button>
                    )}
                    {canManageHr && (
                      <button
                        type="button"
                        onClick={() => openDynamicContractPreview(s)}
                        className="px-2 py-1 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        title="توليد ومعاينة نموذج عقد عمل ديناميكي جاهز للطباعة والتصدير"
                      >
                        <FileSignature className="w-3 h-3" />
                        <span>عقد ديناميكي</span>
                      </button>
                    )}
                    {(canManageViolations || canManageHr) && (
                      <button
                        type="button"
                        onClick={() =>
                          openViolationModal({
                            staffId: s.id,
                            staffName: s.fullName,
                            staffCategory: s.category,
                            branchId: s.branchId,
                            category: 'مخالفة إدارية وانضباط',
                            referenceModule: 'hr',
                            referenceId: s.id,
                            referenceLabel: `ملف ${s.employeeCode}`,
                            currency: s.currency,
                          })
                        }
                        className="px-2 py-1 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-red-900 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <ShieldAlert className="w-3 h-3" />
                        <span>مخالفة</span>
                      </button>
                    )}
                  </div>
                  {canManageHr && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditStaffModal(s)}
                        className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                        title="تعديل البيانات والصور"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void deleteStaff(s.id)}
                          className="p-1.5 rounded border border-slate-300 bg-white hover:bg-red-50 text-red-700"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {visibleStaff.length > 0 && (
            <div className="md:col-span-2 xl:col-span-3 bg-slate-100 border border-slate-300 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#0F2744]">
              <span>
                إجمالي الكوادر المعروضة: <span className="font-mono-num">{visibleStaff.length}</span> (سائقون:{' '}
                <span className="font-mono-num">{visibleStaff.filter((s) => s.category === 'سائق').length}</span> | موظفون:{' '}
                <span className="font-mono-num">{visibleStaff.filter((s) => s.category === 'موظف').length}</span>)
              </span>
              <span className="font-mono-num text-[#1D4ED8]">
                إجمالي الرواتب الشهرية:{' '}
                {enabledCurrencies
                  .map((cur) => {
                    const sum = visibleStaff
                      .filter((s) => s.currency === cur)
                      .reduce((acc, s) => acc + s.monthlySalary, 0);
                    return sum > 0 ? formatMoney(sum, cur) : null;
                  })
                  .filter(Boolean)
                  .join(' | ') || '0'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Contracts Tab */}
      {subTab === 'contracts' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>رقم العقد</th>
                  <th>الموظف / السائق</th>
                  <th>الفرع</th>
                  <th>عنوان العقد</th>
                  <th>بداية المدة</th>
                  <th>انتهاء المدة</th>
                  <th>التجديد السنوي</th>
                  <th>الراتب المتفق عليه</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {visibleContracts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-8 text-slate-500">
                      لا توجد عقود مسجلة حالياً.
                    </td>
                  </tr>
                ) : (
                  visibleContracts.map((c) => (
                    <tr key={c.id}>
                      <td className="font-mono-num font-bold text-[#0F2744]">{c.contractNumber}</td>
                      <td className="font-semibold">{c.staffName}</td>
                      <td>{getBranchName(c.branchId)}</td>
                      <td className="text-xs">{c.contractTitle}</td>
                      <td className="font-mono-num text-xs">
                        {c.startDate ? formatDayAndDateAr(c.startDate) : 'غير محدد'}
                      </td>
                      <td className="font-mono-num text-xs font-bold text-[#1D4ED8]">
                        {c.endDate ? formatDayAndDateAr(c.endDate) : 'غير محدد'}
                      </td>
                      <td className="text-xs">
                        <div>{c.autoRenewAnnual ? 'يتجدد سنوياً' : 'محدد بدون تجديد'}</div>
                        <div className="font-mono-num text-[10px] text-slate-500">مرات التجديد: {c.renewalCount}</div>
                      </td>
                      <td className="font-mono-num font-bold">{formatMoney(c.agreedSalary, c.currency)}</td>
                      <td>
                        <StatusTag
                          label={c.status}
                          tone={
                            c.status === 'مجدد'
                              ? 'blue'
                              : c.status === 'ساري'
                              ? 'navy'
                              : c.status === 'منتهي'
                              ? 'amber'
                              : 'crimson'
                          }
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-1">
                          {canManageHr && (
                            <button
                              type="button"
                              onClick={() => void renewContract(c.id)}
                              title="تجديد العقد لمدة سنة إضافية"
                              className="px-2 py-1 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>تجديد سنة</span>
                            </button>
                          )}
                          {canPrint && (
                            <button
                              type="button"
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'employment_contract',
                                  title: `عقد عمل رسمي — ${c.contractNumber}`,
                                  recordId: c.id,
                                })
                              }
                              className="p-1.5 rounded border border-slate-200 hover:bg-blue-50 text-[#0F2744]"
                              title="طباعة / PDF العقد"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManageHr && (
                            <button
                              type="button"
                              onClick={() => openEditContractModal(c)}
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                              title="تعديل العقد"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void deleteContract(c.id)}
                              className="p-1.5 rounded border border-slate-200 hover:bg-red-50 text-red-700"
                              title="حذف العقد"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {visibleContracts.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={7}>
                      إجمالي العقود المعروضة ({visibleContracts.length} عقد · ساري/مجدد:{' '}
                      {visibleContracts.filter((c) => c.status === 'ساري' || c.status === 'مجدد').length})
                    </td>
                    <td colSpan={3} className="font-mono-num">
                      {enabledCurrencies
                        .map((cur) => {
                          const sum = visibleContracts
                            .filter((c) => c.currency === cur)
                            .reduce((s, c) => s + c.agreedSalary, 0);
                          return sum > 0 ? formatMoney(sum, cur) : null;
                        })
                        .filter(Boolean)
                        .join(' | ') || '0'}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Staff Add/Edit Modal */}
      {staffModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveStaff}
            className="bg-white border border-slate-300 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  {editingStaffId ? 'تعديل بيانات الموظف / السائق' : 'إضافة موظف أو سائق جديد'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="staff_modal" label="تعليمات" variant="dark" />
                <button
                  type="button"
                  onClick={() => setStaffModalOpen(false)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الكود الوظيفي</label>
                  <input
                    type="text"
                    required
                    value={staffForm.employeeCode}
                    onChange={(e) => setStaffForm({...staffForm, employeeCode: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الفئة</label>
                  <select
                    value={staffForm.category}
                    onChange={(e) => {
                      const cat = e.target.value as StaffCategory;
                      setStaffForm({
                        ...staffForm,
                        category: cat,
                        jobTitle: cat === 'سائق' ? 'سائق حافلة' : 'موظف مكتب / طرود',
                      });
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-semibold"
                  >
                    <option value="سائق">سائق</option>
                    <option value="موظف">موظف</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الفرع التابع له</label>
                  <select
                    value={staffForm.branchId}
                    onChange={(e) => setStaffForm({...staffForm, branchId: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {branches.map((br) => (
                      <option key={br.id} value={br.id}>
                        {br.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">الاسم الرباعي الكامل</label>
                  <input
                    type="text"
                    required
                    value={staffForm.fullName}
                    onChange={(e) => setStaffForm({...staffForm, fullName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">المسمى الوظيفي</label>
                  <input
                    type="text"
                    required
                    value={staffForm.jobTitle}
                    onChange={(e) => setStaffForm({...staffForm, jobTitle: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    required
                    value={staffForm.phone}
                    onChange={(e) => setStaffForm({...staffForm, phone: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم البطاقة الشخصية</label>
                  <input
                    type="text"
                    required
                    value={staffForm.nationalIdNumber}
                    onChange={(e) => setStaffForm({...staffForm, nationalIdNumber: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم رخصة القيادة (للسائقين)</label>
                  <input
                    type="text"
                    value={staffForm.licenseNumber}
                    onChange={(e) => setStaffForm({...staffForm, licenseNumber: e.target.value})}
                    placeholder="اختياري للموظف الإداري"
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">تاريخ التعيين</label>
                  <input
                    type="date"
                    required
                    value={staffForm.hireDate}
                    onChange={(e) => setStaffForm({...staffForm, hireDate: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الراتب الشهري</label>
                  <NumericInput
                    min={0}
                    step="any"
                    required
                    value={staffForm.monthlySalary}
                    onValueChange={(val) => setStaffForm({...staffForm, monthlySalary: val})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-right"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">العملة</label>
                  <select
                    value={staffForm.currency}
                    onChange={(e) => setStaffForm({...staffForm, currency: e.target.value as CurrencyCode})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {enabledCurrencies.map((c) => (
                      <option key={c} value={c}>
                        {CURRENCY_LABELS[c].short}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Personal Photo + National ID Card Photo Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="border border-slate-200 bg-slate-50 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0F2744] inline-flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-[#1D4ED8]" />
                      <span>الصورة الشخصية</span>
                    </span>
                    {staffForm.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setStaffForm({...staffForm, photoDataUrl: ''})}
                        className="text-red-700 text-[11px] font-semibold"
                      >
                        حذف الصورة
                      </button>
                    )}
                  </div>
                  {staffForm.photoDataUrl && (
                    <img
                      src={staffForm.photoDataUrl}
                      alt="معاينة الصورة الشخصية"
                      className="w-24 h-24 object-cover rounded border border-slate-300"
                    />
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePhotoUpload('photoDataUrl', e.target.files?.[0])}
                    className="block w-full text-[11px] text-slate-600"
                  />
                </div>

                <div className="border border-slate-200 bg-slate-50 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0F2744] inline-flex items-center gap-1.5">
                      <IdCard className="w-4 h-4 text-[#1D4ED8]" />
                      <span>صورة البطاقة الشخصية</span>
                    </span>
                    {staffForm.idCardPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setStaffForm({...staffForm, idCardPhotoDataUrl: ''})}
                        className="text-red-700 text-[11px] font-semibold"
                      >
                        حذف الصورة
                      </button>
                    )}
                  </div>
                  {staffForm.idCardPhotoDataUrl && (
                    <img
                      src={staffForm.idCardPhotoDataUrl}
                      alt="معاينة صورة البطاقة الشخصية"
                      className="w-full h-24 object-cover rounded border border-slate-300"
                    />
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePhotoUpload('idCardPhotoDataUrl', e.target.files?.[0])}
                    className="block w-full text-[11px] text-slate-600"
                  />
                </div>
              </div>

              {/* Optional Inline Login Account Creation for New Staff */}
              {!editingStaffId && canManageUsers && (
                <div className="border border-blue-200 bg-blue-50/60 rounded-lg p-3 space-y-3">
                  <label className="flex items-center gap-2 font-bold text-[#0F2744] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffForm.createLoginAccount}
                      onChange={(e) => setStaffForm({...staffForm, createLoginAccount: e.target.checked})}
                    />
                    <span>إنشاء وربط حساب دخول للنظام لهذا الموظف مباشرة</span>
                  </label>
                  {staffForm.createLoginAccount && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">اسم الدخول (بالإنجليزية)</label>
                        <input
                          type="text"
                          value={staffForm.accountUsername}
                          onChange={(e) => setStaffForm({...staffForm, accountUsername: e.target.value})}
                          placeholder="مثال: shafiq"
                          className="w-full h-8 rounded border border-slate-300 bg-white px-2.5 font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">كلمة المرور الأولية</label>
                        <input
                          type="text"
                          value={staffForm.accountPassword}
                          onChange={(e) => setStaffForm({...staffForm, accountPassword: e.target.value})}
                          className="w-full h-8 rounded border border-slate-300 bg-white px-2.5 font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">الدور والصلاحية</label>
                        <select
                          value={staffForm.accountRole}
                          onChange={(e) => setStaffForm({...staffForm, accountRole: e.target.value as UserRole})}
                          className="w-full h-8 rounded border border-slate-300 bg-white px-2 font-semibold"
                        >
                          {ALL_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ملاحظات ومهام الموظف</label>
                <textarea
                  rows={2}
                  value={staffForm.notes}
                  onChange={(e) => setStaffForm({...staffForm, notes: e.target.value})}
                  placeholder="توثيق المهام أو أي ملاحظات إدارية قائمة دون حذفها..."
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={staffForm.isActive}
                    onChange={(e) => setStaffForm({...staffForm, isActive: e.target.checked})}
                  />
                  <span>على رأس العمل (نشط في النظام)</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStaffModalOpen(false)}
                    className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold"
                  >
                    حفظ البيانات والصور
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Linked Login Account Modal (Directly inside Employees Page) */}
      {accountModalStaff && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveLinkedAccount}
            className="bg-white border border-slate-300 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl my-auto max-h-[92vh] flex flex-col"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5 shrink-0">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  ربط وإدارة حساب الدخول — {accountModalStaff.fullName} ({accountModalStaff.employeeCode})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAccountModalStaff(null)}
                className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">اسم المستخدم للدخول (فريد للموظف)</label>
                  <input
                    type="text"
                    required
                    value={accountForm.username}
                    onChange={(e) => setAccountForm({...accountForm, username: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {accountForm.existingUserId ? 'كلمة المرور (اتركها فارغة للإبقاء على الحالية)' : 'كلمة المرور الأولية'}
                  </label>
                  <input
                    type="password"
                    required={!accountForm.existingUserId}
                    value={accountForm.password}
                    onChange={(e) => setAccountForm({...accountForm, password: e.target.value})}
                    placeholder={accountForm.existingUserId ? '•••••••• (اختياري للتحديث)' : INITIAL_ONBOARDING_PASSWORD}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الدور الوظيفي المعتمد</label>
                  <select
                    value={accountForm.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setAccountForm({
                        ...accountForm,
                        role: nextRole,
                        permissions: [...ROLE_DEFAULT_PERMISSIONS[nextRole]],
                        assignedBranchId: isCentralRole(nextRole)
                          ? 'ALL'
                          : accountForm.assignedBranchId === 'ALL'
                          ? accountModalStaff.branchId || branches[0]?.id || 'br-mrb-hq'
                          : accountForm.assignedBranchId,
                      });
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-semibold"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">نطاق الفرع المسموح</label>
                  <select
                    value={accountForm.assignedBranchId}
                    onChange={(e) => setAccountForm({...accountForm, assignedBranchId: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-semibold"
                  >
                    <option value="ALL">كافة الفروع (المركز الرئيسي والإدارة)</option>
                    {branches.map((br) => (
                      <option key={br.id} value={br.id}>
                        {br.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">المسؤوليات والمهام المرتبطة بالحساب</label>
                  <textarea
                    rows={2}
                    value={accountForm.responsibilities}
                    onChange={(e) => setAccountForm({...accountForm, responsibilities: e.target.value})}
                    className="w-full rounded border border-slate-300 p-2 text-xs"
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="font-bold text-[#0F2744]">
                  مصفوفة الصلاحيات الممنوحة (قراءة · إدخال · تعديل · مراجعة · اعتماد):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                  {ALL_PERMISSIONS.map((perm) => (
                    <label
                      key={perm}
                      className="flex items-center gap-2 bg-white border border-slate-200 rounded px-2.5 py-1.5 cursor-pointer hover:border-blue-300"
                    >
                      <input
                        type="checkbox"
                        checked={accountForm.permissions.includes(perm)}
                        onChange={() =>
                          setAccountForm((prev) => ({
                            ...prev,
                            permissions: prev.permissions.includes(perm)
                              ? prev.permissions.filter((p) => p !== perm)
                              : [...prev.permissions, perm],
                          }))
                        }
                      />
                      <span>{PERMISSION_LABELS[perm]}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={accountForm.isActive}
                    onChange={(e) => setAccountForm({...accountForm, isActive: e.target.checked})}
                  />
                  <span>الحساب نشط ويسمح بتسجيل الدخول (غير موقوف)</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAccountModalStaff(null)}
                    className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold"
                  >
                    حفظ وربط حساب الدخول
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Dynamic Employee Contract Preview Modal */}
      {dynamicPreviewContract && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-300 rounded-xl max-w-3xl w-full overflow-hidden shadow-2xl my-auto max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5 shrink-0">
              <div className="flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-blue-300" />
                <div>
                  <h3 className="font-display font-bold text-base">
                    نموذج عقد العمل الديناميكي — {dynamicPreviewContract.staffName}
                  </h3>
                  <p className="text-[11px] text-blue-200">
                    معبأ تلقائياً من الهيكل الوظيفي المحدث والصلاحيات والضوابط الرقابية للمؤسسة
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDynamicPreviewContract(null)}
                className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div>
                  <span className="text-slate-500 block text-[11px]">الموظف / الطرف الثاني</span>
                  <span className="font-bold text-sm text-[#0F2744]">{dynamicPreviewContract.staffName}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">رقم العقد والمسمى الوظيفي</span>
                  <span className="font-mono-num font-bold text-[#1D4ED8]">{dynamicPreviewContract.contractNumber}</span>{' '}
                  — <span className="font-semibold">{dynamicPreviewContract.jobTitle}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">الفرع / الموقع الإداري</span>
                  <span className="font-semibold text-slate-800">{dynamicPreviewContract.department}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">الراتب الشهري المتفق عليه</span>
                  <span className="font-mono-num font-bold text-[#1D4ED8]">
                    {formatMoney(dynamicPreviewContract.agreedSalary, dynamicPreviewContract.currency)}
                  </span>
                </div>
                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      تاريخ بداية العقد <span className="text-red-600">* (إدخال يدوي)</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={dynamicPreviewContract.startDate}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        const nextEnd = nextStart ? addYearsToDateISO(nextStart, 1) : '';
                        const linkedUser = staff.find((s) => s.id === dynamicPreviewContract.staffId)
                          ? findLinkedUser(staff.find((s) => s.id === dynamicPreviewContract.staffId)!)
                          : undefined;
                        const member = staff.find((s) => s.id === dynamicPreviewContract.staffId);
                        const branch = member ? branches.find((b) => b.id === member.branchId) : undefined;
                        const refreshed = member
                          ? buildDynamicContractForMember(member, linkedUser, branch, contracts.length, {
                              contractId: dynamicPreviewContract.id,
                              contractNumber: dynamicPreviewContract.contractNumber,
                              startDate: nextStart,
                              endDate: nextEnd,
                            })
                          : null;
                        setDynamicPreviewContract({
                          ...dynamicPreviewContract,
                          startDate: nextStart,
                          endDate: nextEnd,
                          terms: refreshed?.terms || dynamicPreviewContract.terms,
                        });
                      }}
                      className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-mono-num font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      تاريخ انتهاء المدة <span className="text-red-600">* (إدخال يدوي)</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={dynamicPreviewContract.endDate}
                      onChange={(e) => {
                        const nextEnd = e.target.value;
                        const member = staff.find((s) => s.id === dynamicPreviewContract.staffId);
                        const linkedUser = member ? findLinkedUser(member) : undefined;
                        const branch = member ? branches.find((b) => b.id === member.branchId) : undefined;
                        const refreshed = member
                          ? buildDynamicContractForMember(member, linkedUser, branch, contracts.length, {
                              contractId: dynamicPreviewContract.id,
                              contractNumber: dynamicPreviewContract.contractNumber,
                              startDate: dynamicPreviewContract.startDate,
                              endDate: nextEnd,
                            })
                          : null;
                        setDynamicPreviewContract({
                          ...dynamicPreviewContract,
                          endDate: nextEnd,
                          terms: refreshed?.terms || dynamicPreviewContract.terms,
                        });
                      }}
                      className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-mono-num font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-[#0F2744]">1. المسؤوليات والمهام الوظيفية المعتمدة:</div>
                <textarea
                  rows={3}
                  value={dynamicPreviewContract.responsibilities || ''}
                  onChange={(e) =>
                    setDynamicPreviewContract({...dynamicPreviewContract, responsibilities: e.target.value})
                  }
                  className="w-full rounded border border-slate-300 p-2 text-xs leading-relaxed"
                />
              </div>

              <div className="border border-slate-200 rounded-lg p-3 space-y-1.5 bg-blue-50/40">
                <div className="font-bold text-[#0F2744]">2. الصلاحيات المعتمدة في النظام:</div>
                <textarea
                  rows={4}
                  value={dynamicPreviewContract.permissionsSummary || ''}
                  onChange={(e) =>
                    setDynamicPreviewContract({...dynamicPreviewContract, permissionsSummary: e.target.value})
                  }
                  className="w-full rounded border border-slate-300 bg-white p-2 text-xs leading-relaxed"
                />
              </div>

              <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-[#0F2744]">3. الضوابط والالتزامات النظامية والرقابية:</div>
                <textarea
                  rows={4}
                  value={dynamicPreviewContract.regulatoryClauses || ''}
                  onChange={(e) =>
                    setDynamicPreviewContract({...dynamicPreviewContract, regulatoryClauses: e.target.value})
                  }
                  className="w-full rounded border border-slate-300 p-2 text-xs leading-relaxed"
                />
              </div>

              <div className="border border-amber-200 bg-amber-50/50 rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-[#0F2744]">4. التزام سرية البيانات وحماية الحساب الشخصي:</div>
                <textarea
                  rows={2}
                  value={dynamicPreviewContract.confidentialityClause || ''}
                  onChange={(e) =>
                    setDynamicPreviewContract({...dynamicPreviewContract, confidentialityClause: e.target.value})
                  }
                  className="w-full rounded border border-amber-300 bg-white p-2 text-xs leading-relaxed"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (!dynamicPreviewContract.startDate || !dynamicPreviewContract.endDate) {
                    notify('يرجى تحديد تاريخ بداية ونهاية العقد يدوياً قبل التصدير إلى Word', 'warning');
                    return;
                  }
                  const m = staff.find((s) => s.id === dynamicPreviewContract.staffId);
                  const br = branches.find((b) => b.id === dynamicPreviewContract.branchId);
                  void exportSingleContractToWordRTL(dynamicPreviewContract, m, br, settings.companyName);
                  notify('تم تصدير نموذج العقد الديناميكي إلى ملف Word (.docx)');
                }}
                className="px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <FileText className="w-4 h-4" />
                <span>تصدير Word (.docx)</span>
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDynamicPreviewContract(null)}
                  className="px-4 py-2 rounded-md border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-50"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveAndPrintDynamicContract(false)}
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
                >
                  حفظ في سجل العقود
                </button>
                {canPrint && (
                  <button
                    type="button"
                    onClick={() => void handleSaveAndPrintDynamicContract(true)}
                    className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-4 h-4" />
                    <span>حفظ ومعاينة الطباعة / PDF</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Generate Contracts Manual Date Prompt Modal */}
      {batchDatesModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmBatchGenerateDynamicContracts}
            className="bg-white border border-slate-300 rounded-xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <div className="flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-sm">
                  تحديد تواريخ عقود الهيكل (إدخال يدوي)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBatchDatesModalOpen(false)}
                className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                بناءً على الضوابط المعتمدة لا يتم تعبئة تاريخ العقود افتراضياً. يرجى تحديد تاريخ البداية وتاريخ الانتهاء يدوياً لتوليد العقود الناقصة:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">تاريخ بداية العقود</label>
                  <input
                    type="date"
                    required
                    value={batchStartDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBatchStartDate(val);
                      setBatchEndDate(val ? addYearsToDateISO(val, 1) : '');
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">تاريخ انتهاء العقود</label>
                  <input
                    type="date"
                    required
                    value={batchEndDate}
                    onChange={(e) => setBatchEndDate(e.target.value)}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setBatchDatesModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold"
                >
                  اعتماد التواريخ وتوليد العقود
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Contract Add/Edit Modal */}
      {contractModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveContract}
            className="bg-white border border-slate-300 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <div className="flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  {editingContractId ? 'تعديل عقد عمل محدد المدة' : 'إصدار عقد عمل محدد المدة (سنوي)'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="contract_modal" label="تعليمات" variant="dark" />
                <button
                  type="button"
                  onClick={() => setContractModalOpen(false)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم العقد المرجعي</label>
                  <input
                    type="text"
                    required
                    value={contractForm.contractNumber}
                    onChange={(e) => setContractForm({...contractForm, contractNumber: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الموظف / السائق</label>
                  <select
                    required
                    value={contractForm.staffId}
                    onChange={(e) => {
                      const chosen = staff.find((s) => s.id === e.target.value);
                      const linkedUser = chosen ? findLinkedUser(chosen) : undefined;
                      const br = chosen ? branches.find((b) => b.id === chosen.branchId) : undefined;
                      const dyn = chosen
                        ? buildDynamicContractForMember(chosen, linkedUser, br, contracts.length, {
                            startDate: contractForm.startDate,
                            endDate: contractForm.endDate,
                          })
                        : null;
                      setContractForm({
                        ...contractForm,
                        staffId: e.target.value,
                        contractTitle: dyn?.contractTitle || contractForm.contractTitle,
                        agreedSalary: chosen?.monthlySalary ?? contractForm.agreedSalary,
                        currency: chosen?.currency ?? contractForm.currency,
                        jobTitle: dyn?.jobTitle || chosen?.jobTitle || '',
                        department: dyn?.department || getBranchName(chosen?.branchId),
                        responsibilities: dyn?.responsibilities || '',
                        permissionsSummary: dyn?.permissionsSummary || '',
                        regulatoryClauses: dyn?.regulatoryClauses || '',
                        confidentialityClause: dyn?.confidentialityClause || '',
                        terms: dyn?.terms || contractForm.terms,
                      });
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-semibold"
                  >
                    <option value="">— اختر الموظف أو السائق —</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.category} — {getBranchName(s.branchId)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">عنوان / موضوع العقد</label>
                  <input
                    type="text"
                    required
                    value={contractForm.contractTitle}
                    onChange={(e) => setContractForm({...contractForm, contractTitle: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    تاريخ بداية العقد <span className="text-red-600">* (إدخال يدوي)</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={contractForm.startDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setContractForm({
                        ...contractForm,
                        startDate: nextStart,
                        endDate: nextStart ? addYearsToDateISO(nextStart, 1) : '',
                      });
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">تاريخ انتهاء المدة (سنة)</label>
                  <input
                    type="date"
                    required
                    value={contractForm.endDate}
                    onChange={(e) => setContractForm({...contractForm, endDate: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الراتب الشهري المتفق عليه</label>
                  <NumericInput
                    min={0}
                    step="any"
                    required
                    value={contractForm.agreedSalary}
                    onValueChange={(val) => setContractForm({...contractForm, agreedSalary: val})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-right"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">العملة والحالة</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={contractForm.currency}
                      onChange={(e) => setContractForm({...contractForm, currency: e.target.value as CurrencyCode})}
                      className="h-9 rounded border border-slate-300 px-2"
                    >
                      {enabledCurrencies.map((c) => (
                        <option key={c} value={c}>
                          {CURRENCY_LABELS[c].short}
                        </option>
                      ))}
                    </select>
                    <select
                      value={contractForm.status}
                      onChange={(e) => setContractForm({...contractForm, status: e.target.value as ContractStatus})}
                      className="h-9 rounded border border-slate-300 px-2 font-semibold"
                    >
                      <option value="ساري">ساري</option>
                      <option value="مجدد">مجدد</option>
                      <option value="منتهي">منتهي</option>
                      <option value="منهي">منهي</option>
                    </select>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded p-2.5 cursor-pointer font-semibold text-[#0F2744]">
                    <input
                      type="checkbox"
                      checked={contractForm.autoRenewAnnual}
                      onChange={(e) => setContractForm({...contractForm, autoRenewAnnual: e.target.checked})}
                    />
                    <span>عقد محدد المدة يتجدد سنوياً بموافقة الطرفين</span>
                  </label>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">بنود وشروط العقد</label>
                  <textarea
                    rows={5}
                    value={contractForm.terms}
                    onChange={(e) => setContractForm({...contractForm, terms: e.target.value})}
                    className="w-full rounded border border-slate-300 p-2.5 text-xs leading-relaxed"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setContractModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold"
                >
                  حفظ واعتماد العقد
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Photo Inspection Lightbox Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-300 rounded-xl max-w-xl w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-4 py-3">
              <span className="font-display font-bold text-sm">{previewImage.title}</span>
              <button type="button" onClick={() => setPreviewImage(null)} className="p-1 rounded hover:bg-[#1E3A5F]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex justify-center bg-slate-100">
              <img
                src={previewImage.src}
                alt={previewImage.title}
                className="max-h-[70vh] object-contain rounded border border-slate-300"
              />
            </div>
          </div>
        </div>
      )}

      {/* Excel Import Modal: Staff */}
      <ExcelImportModal<StaffMember>
        isOpen={staffImportOpen}
        onClose={() => setStaffImportOpen(false)}
        title="استيراد بيانات الموظفين والسائقين من Excel"
        subtitle="ارفع ملف بيانات السائقين والموظفين من جهاز الكمبيوتر لحفظهم في السجل الموحد"
        templateFilename="نموذج-استيراد-الموظفين-والسائقين.xlsx"
        templateSheetName="الموظفون والسائقون"
        columns={[
          {key: 'employeeCode', label: 'الكود الوظيفي', aliases: ['الكود', 'code'], example: 'EMP-204'},
          {key: 'fullName', label: 'الاسم الكامل', aliases: ['الاسم', 'full name'], required: true, example: 'ناصر سعيد المرادي'},
          {key: 'category', label: 'الفئة', aliases: ['الصفة', 'سائق/موظف', 'category'], example: 'سائق'},
          {key: 'jobTitle', label: 'المسمى الوظيفي', aliases: ['الوظيفة', 'job title'], example: 'سائق خط رئيسي'},
          {key: 'branch', label: 'الفرع', aliases: ['اسم الفرع', 'branch'], required: true, example: branches[0]?.name || 'مأرب'},
          {key: 'phone', label: 'الهاتف', aliases: ['الجوال', 'رقم الهاتف', 'phone'], required: true, example: '777456123'},
          {key: 'nationalIdNumber', label: 'رقم البطاقة الشخصية', aliases: ['الهوية', 'البطاقة', 'national id'], example: '01010998877'},
          {key: 'licenseNumber', label: 'رخصة القيادة', aliases: ['الرخصة', 'license'], example: 'LIC-8812'},
          {key: 'hireDate', label: 'تاريخ التعيين', aliases: ['التعيين', 'hire date'], example: todayISO()},
          {key: 'monthlySalary', label: 'الراتب الشهري', aliases: ['الراتب', 'salary'], example: 150000},
          {key: 'currency', label: 'العملة', aliases: ['currency'], example: settings.defaultCurrency || 'YER_NEW'},
          {key: 'notes', label: 'ملاحظات', aliases: ['notes'], example: ''},
        ] satisfies ExcelColumnDef[]}
        previewHeaders={['الكود', 'الاسم', 'الفئة', 'الفرع', 'الهاتف', 'الراتب']}
        renderPreviewCells={(s) => [
          s.employeeCode,
          s.fullName,
          s.category,
          getBranchName(s.branchId),
          s.phone,
          formatMoney(s.monthlySalary, s.currency),
        ]}
        parseRow={(cells, rowIndex) => {
          const errors: string[] = [];
          const fullName = normalizeExcelString(cells.fullName);
          const phone = normalizeExcelString(cells.phone);
          if (!fullName) errors.push('الاسم الكامل مطلوب');
          if (!phone) errors.push('رقم الهاتف مطلوب');
          if (errors.length > 0) return {errors};

          const br = resolveBranchByInput(cells.branch, branches);
          const catRaw = normalizeExcelString(cells.category);
          const category: StaffCategory = catRaw.includes('موظف') ? 'موظف' : 'سائق';
          const cur = parseCurrencyCode(cells.currency, settings.defaultCurrency || 'YER_NEW', enabledCurrencies);
          const nowIso = new Date().toISOString();

          return {
            errors: [],
            record: {
              id: generateId('STF'),
              employeeCode:
                normalizeExcelString(cells.employeeCode) ||
                `${category === 'سائق' ? 'DRV' : 'EMP'}-${100 + Math.floor(Math.random() * 899)}-${rowIndex}`,
              fullName,
              category,
              jobTitle: normalizeExcelString(cells.jobTitle) || (category === 'سائق' ? 'سائق حافلة' : 'موظف فرع'),
              phone,
              branchId: br?.id || branches[0]?.id || 'br-mrb-hq',
              nationalIdNumber: normalizeExcelString(cells.nationalIdNumber) || '—',
              licenseNumber: normalizeExcelString(cells.licenseNumber) || undefined,
              hireDate: parseExcelDateISO(cells.hireDate),
              monthlySalary: Math.max(0, parseExcelNumber(cells.monthlySalary, 0)),
              currency: cur,
              isActive: true,
              notes: normalizeExcelString(cells.notes) || undefined,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          };
        }}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveStaff(rec, true);
          }
          notify(`تم استيراد ${records.length} موظف / سائق بنجاح من ملف Excel`);
        }}
      />

      {/* Excel Import Modal: Contracts */}
      <ExcelImportModal<EmploymentContract>
        isOpen={contractImportOpen}
        onClose={() => setContractImportOpen(false)}
        title="استيراد العقود محددة المدة من Excel"
        subtitle="ارفع جدول العقود من جهاز الكمبيوتر لربطها بالموظفين والسائقين تلقائياً"
        templateFilename="نموذج-استيراد-العقود.xlsx"
        templateSheetName="العقود"
        columns={[
          {key: 'contractNumber', label: 'رقم العقد', aliases: ['contract number'], example: 'CNT-2026-205'},
          {key: 'staffName', label: 'اسم الموظف / السائق', aliases: ['الموظف', 'السائق', 'الاسم', 'staff'], required: true, example: staff[0]?.fullName || 'علي صالح الحميري'},
          {key: 'branch', label: 'الفرع', aliases: ['اسم الفرع', 'branch'], example: branches[0]?.name || 'مأرب'},
          {key: 'contractTitle', label: 'عنوان العقد', aliases: ['العنوان', 'title'], example: 'عقد عمل سنوي محدد المدة'},
          {key: 'startDate', label: 'بداية العقد', aliases: ['تاريخ البداية', 'start date'], required: true, example: '2026-01-01'},
          {key: 'endDate', label: 'نهاية العقد', aliases: ['تاريخ الانتهاء', 'end date'], required: true, example: '2027-01-01'},
          {key: 'durationMonths', label: 'المدة (شهور)', aliases: ['المدة', 'months'], example: 12},
          {key: 'agreedSalary', label: 'الراتب المتفق عليه', aliases: ['الراتب', 'salary'], example: 150000},
          {key: 'currency', label: 'العملة', aliases: ['currency'], example: settings.defaultCurrency || 'YER_NEW'},
          {key: 'status', label: 'الحالة', aliases: ['status'], example: 'ساري'},
        ] satisfies ExcelColumnDef[]}
        previewHeaders={['رقم العقد', 'الموظف/السائق', 'البداية', 'النهاية', 'الراتب', 'الحالة']}
        renderPreviewCells={(c) => [
          c.contractNumber,
          c.staffName,
          c.startDate,
          c.endDate,
          formatMoney(c.agreedSalary, c.currency),
          c.status,
        ]}
        parseRow={(cells, rowIndex) => {
          const staffNameRaw = normalizeExcelString(cells.staffName);
          const rawStart = normalizeExcelString(cells.startDate);
          const rawEnd = normalizeExcelString(cells.endDate);
          const rowErrors: string[] = [];
          if (!staffNameRaw) rowErrors.push('اسم الموظف أو السائق مطلوب');
          if (!rawStart) rowErrors.push('تاريخ بداية العقد مطلوب (لا يُعبأ تلقائياً)');
          if (!rawEnd) rowErrors.push('تاريخ نهاية العقد مطلوب (لا يُعبأ تلقائياً)');
          if (rowErrors.length > 0) return {errors: rowErrors};

          const member = staff.find(
            (s) => s.fullName.trim() === staffNameRaw || s.employeeCode.trim() === staffNameRaw
          );
          const br = resolveBranchByInput(cells.branch, branches, member?.branchId);
          const startDate = parseExcelDateISO(rawStart);
          const endDate = parseExcelDateISO(rawEnd);
          const cur = parseCurrencyCode(
            cells.currency,
            member?.currency || settings.defaultCurrency || 'YER_NEW',
            enabledCurrencies
          );
          const rawStatus = normalizeExcelString(cells.status);
          const status: ContractStatus =
            rawStatus === 'ملغي' || rawStatus === 'منهي'
              ? 'منهي'
              : (['ساري', 'مجدد', 'منتهي', 'منهي'] as ContractStatus[]).includes(rawStatus as ContractStatus)
              ? (rawStatus as ContractStatus)
              : 'ساري';
          const nowIso = new Date().toISOString();

          return {
            errors: [],
            record: {
              id: generateId('CNT'),
              contractNumber:
                normalizeExcelString(cells.contractNumber) ||
                `CNT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}-${rowIndex}`,
              staffId: member?.id || `staff-imp-${rowIndex}`,
              staffName: member?.fullName || staffNameRaw,
              staffCategory: member?.category || 'موظف',
              branchId: member?.branchId || br?.id || branches[0]?.id || 'br-mrb-hq',
              contractTitle: normalizeExcelString(cells.contractTitle) || 'عقد عمل محدد المدة (سنوي)',
              startDate,
              endDate,
              durationMonths: Math.max(1, Math.round(parseExcelNumber(cells.durationMonths, 12))),
              autoRenewAnnual: true,
              renewalCount: status === 'مجدد' ? 1 : 0,
              agreedSalary: Math.max(0, parseExcelNumber(cells.agreedSalary, member?.monthlySalary || 0)),
              currency: cur,
              terms: DEFAULT_CONTRACT_TERMS,
              status,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          };
        }}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveContract(rec, true);
          }
          notify(`تم استيراد ${records.length} عقد عمل محدد المدة بنجاح من ملف Excel`);
        }}
      />
    </div>
  );
};
