import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, Printer, Save, X} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {
  CurrencyCode,
  StaffCategory,
  ViolationCategory,
  ViolationRecord,
  ViolationSeverity,
  ViolationStatus,
} from '../types/erp';
import {CURRENCY_LABELS, generateId, getExchangeRateToBaseYer, todayISO} from '../utils/formatters';
import {NumericInput} from './NumericInput';
import {StepHelpButton} from './StepHelp';

const CATEGORIES: ViolationCategory[] = [
  'مخالفة رحلة وتشغيل',
  'مخالفة طرود وتسليم',
  'مخالفة عهدة مالية',
  'مخالفة تسوية وعجز فرع',
  'مخالفة إدارية وانضباط',
];

const SEVERITIES: ViolationSeverity[] = [
  'تنبيه إداري',
  'إنذار كتابي',
  'خصم مالي',
  'إيقاف مؤقت',
  'إحالة للتحقيق',
];

const STATUSES: ViolationStatus[] = [
  'مرصودة',
  'قيد المراجعة',
  'معتمدة ومخصومة',
  'مقبولة العذر / ملغاة',
];

export const QuickViolationModal: React.FC = () => {
  const {
    violationDraft,
    closeViolationModal,
    violations,
    staff,
    branches,
    settings,
    enabledCurrencies,
    currentUser,
    hasPermission,
    exchangeRates,
    saveViolation,
    setPrintRequest,
  } = useErp();

  const existingRecord = useMemo(
    () => (violationDraft?.editingId ? violations.find((v) => v.id === violationDraft.editingId) : undefined),
    [violationDraft, violations]
  );

  const [date, setDate] = useState(todayISO());
  const [branchId, setBranchId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffCategory, setStaffCategory] = useState<StaffCategory>('سائق');
  const [category, setCategory] = useState<ViolationCategory>('مخالفة رحلة وتشغيل');
  const [severity, setSeverity] = useState<ViolationSeverity>('خصم مالي');
  const [status, setStatus] = useState<ViolationStatus>('قيد المراجعة');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [penaltyAmount, setPenaltyAmount] = useState<number>(0);
  const [currency, setCurrency] = useState<CurrencyCode>(settings.defaultCurrency || 'YER_NEW');
  const [referenceLabel, setReferenceLabel] = useState('');
  const [postAccountingPenalty, setPostAccountingPenalty] = useState(true);
  const [saving, setSaving] = useState(false);

  const canApprovePenalty = hasPermission('manage_accounting') || hasPermission('manage_violations');

  useEffect(() => {
    if (!violationDraft) return;
    if (existingRecord) {
      setDate(existingRecord.date);
      setBranchId(existingRecord.branchId);
      setStaffId(existingRecord.staffId);
      setStaffName(existingRecord.staffName);
      setStaffCategory(existingRecord.staffCategory);
      setCategory(existingRecord.category);
      setSeverity(existingRecord.severity);
      setStatus(existingRecord.status);
      setTitle(existingRecord.title);
      setDescription(existingRecord.description);
      setActionTaken(existingRecord.actionTaken);
      setPenaltyAmount(existingRecord.penaltyAmount || 0);
      setCurrency(existingRecord.currency);
      setReferenceLabel(existingRecord.referenceLabel || '');
      setPostAccountingPenalty(!existingRecord.accountingEntryId && existingRecord.penaltyAmount > 0);
      return;
    }

    const fallbackBranch =
      violationDraft.branchId ||
      (settings.activeBranchId !== 'ALL' ? settings.activeBranchId : branches[0]?.id || 'br-marib');
    const matchedStaff =
      (violationDraft.staffId ? staff.find((s) => s.id === violationDraft.staffId) : undefined) ||
      (violationDraft.staffName
        ? staff.find((s) => s.fullName.trim() === violationDraft.staffName?.trim())
        : undefined);

    setDate(violationDraft.date || todayISO());
    setBranchId(matchedStaff?.branchId || fallbackBranch);
    setStaffId(matchedStaff?.id || violationDraft.staffId || '');
    setStaffName(matchedStaff?.fullName || violationDraft.staffName || '');
    setStaffCategory(matchedStaff?.category || violationDraft.staffCategory || 'سائق');
    setCategory(violationDraft.category || 'مخالفة رحلة وتشغيل');
    setSeverity(violationDraft.severity || ((violationDraft.penaltyAmount || 0) > 0 ? 'خصم مالي' : 'تنبيه إداري'));
    setStatus(violationDraft.status || 'قيد المراجعة');
    setTitle(violationDraft.title || '');
    setDescription(violationDraft.description || '');
    setActionTaken(violationDraft.actionTaken || '');
    setPenaltyAmount(violationDraft.penaltyAmount || 0);
    setCurrency(violationDraft.currency || settings.defaultCurrency || 'YER_NEW');
    setReferenceLabel(violationDraft.referenceLabel || '');
    setPostAccountingPenalty(true);
  }, [violationDraft, existingRecord, staff, branches, settings]);

  if (!violationDraft) return null;

  const handleSelectStaff = (selectedId: string) => {
    setStaffId(selectedId);
    if (!selectedId) return;
    const found = staff.find((s) => s.id === selectedId);
    if (found) {
      setStaffName(found.fullName);
      setStaffCategory(found.category);
      if (found.branchId) setBranchId(found.branchId);
    }
  };

  const buildRecord = (): ViolationRecord => {
    const nowIso = new Date().toISOString();
    const rate = getExchangeRateToBaseYer(currency, exchangeRates);

    return {
      id: existingRecord?.id || generateId('vio'),
      violationNumber: existingRecord?.violationNumber || `VIO-${Date.now().toString().slice(-6)}`,
      date,
      branchId: branchId || branches[0]?.id || 'br-marib',
      staffId: staffId || existingRecord?.staffId || 'manual-staff',
      staffName: staffName.trim() || 'موظف/سائق غير مسجل',
      staffCategory,
      category,
      severity,
      status,
      title: title.trim(),
      description: description.trim(),
      actionTaken: actionTaken.trim() || severity,
      penaltyAmount: Math.max(0, Number(penaltyAmount) || 0),
      currency,
      exchangeRateToYer: rate,
      referenceModule: existingRecord?.referenceModule || violationDraft.referenceModule || 'manual',
      referenceId: existingRecord?.referenceId || violationDraft.referenceId,
      referenceLabel: referenceLabel.trim() || undefined,
      accountingEntryId: existingRecord?.accountingEntryId,
      recordedBy: existingRecord?.recordedBy || currentUser.fullName,
      reviewedBy:
        status === 'معتمدة ومخصومة' || status === 'مقبولة العذر / ملغاة'
          ? currentUser.fullName
          : existingRecord?.reviewedBy,
      reviewedAt:
        status === 'معتمدة ومخصومة' || status === 'مقبولة العذر / ملغاة'
          ? nowIso
          : existingRecord?.reviewedAt,
      resolutionNote: existingRecord?.resolutionNote,
      createdAt: existingRecord?.createdAt || nowIso,
      updatedAt: nowIso,
    };
  };

  const handleSubmit = async (e: React.FormEvent, printAfter = false) => {
    e.preventDefault();
    if (!title.trim() || !staffName.trim()) return;
    setSaving(true);
    try {
      const record = buildRecord();
      const shouldPost =
        canApprovePenalty &&
        postAccountingPenalty &&
        record.status === 'معتمدة ومخصومة' &&
        record.penaltyAmount > 0 &&
        !record.accountingEntryId;
      await saveViolation(record, shouldPost);
      closeViolationModal();
      if (printAfter) {
        setPrintRequest({
          kind: 'violation_notice',
          title: `محضر وقرار مخالفة رقم ${record.violationNumber}`,
          recordId: record.id,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <form
        onSubmit={(e) => void handleSubmit(e, false)}
        className="bg-white border border-slate-300 rounded-lg max-w-2xl w-full p-5 space-y-4 my-auto shadow-xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-5 h-5 text-red-700 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base text-[#0F2744] truncate">
                {existingRecord
                  ? `تعديل محضر المخالفة ${existingRecord.violationNumber}`
                  : 'رصد وتسجيل مخالفة إدارية / تشغيلية'}
              </h3>
              {referenceLabel && (
                <div className="text-[11px] text-[#1D4ED8] font-semibold truncate">
                  مرتبطة بالمرجع: {referenceLabel}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StepHelpButton guideKey="violation_modal" variant="compact" />
            <button
              type="button"
              onClick={closeViolationModal}
              className="p-1.5 rounded hover:bg-slate-100 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">اختيار من كوادر وسائقي المؤسسة</label>
            <select
              value={staffId}
              onChange={(e) => handleSelectStaff(e.target.value)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 bg-white"
            >
              <option value="">-- إدخال يدوي / اختيار موظف أو سائق --</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.category} · {s.employeeCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">اسم المخالف (السائق / الموظف) *</label>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="الاسم الكامل للسائق أو الموظف"
              className="w-full h-9 rounded border border-slate-300 px-2.5 font-semibold"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">الصفة الوظيفية</label>
            <select
              value={staffCategory}
              onChange={(e) => setStaffCategory(e.target.value as StaffCategory)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 bg-white"
            >
              <option value="سائق">سائق</option>
              <option value="موظف">موظف</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">الفرع / موقع الواقعة</label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 bg-white"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">تاريخ المخالفة</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">تصنيف المخالفة</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ViolationCategory)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">نوع الجزاء / العقوبة</label>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as ViolationSeverity)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 bg-white"
            >
              {SEVERITIES.map((sv) => (
                <option key={sv} value={sv}>
                  {sv}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">حالة الاعتماد</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ViolationStatus)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 bg-white font-semibold"
            >
              {STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">عنوان المخالفة الموجز *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: تأخر في موعد انطلاق الرحلة / عدم إرفاق فاتورة ديزل / عجز توريد..."
              className="w-full h-9 rounded border border-slate-300 px-2.5 font-semibold"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">الوقائع والتفاصيل الموثقة</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="وصف الواقعة بدقة وما نتج عنها..."
              className="w-full rounded border border-slate-300 p-2 text-xs"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">مبلغ الغرامة / الخصم المالي</label>
            <NumericInput
              min={0}
              step="any"
              value={penaltyAmount}
              onValueChange={setPenaltyAmount}
              className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-red-700 text-right"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">عملة الجزاء المالي</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 bg-white font-semibold"
            >
              {enabledCurrencies.map((cur) => (
                <option key={cur} value={cur}>
                  {CURRENCY_LABELS[cur].name} ({cur})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">الإجراء الإداري المتخذ</label>
            <input
              type="text"
              value={actionTaken}
              onChange={(e) => setActionTaken(e.target.value)}
              placeholder="مثال: لفت نظر كتابي / خصم من العهدة أو الراتب"
              className="w-full h-9 rounded border border-slate-300 px-2.5"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">المرجع التشغيلي (رحلة / بوليصة / عهدة)</label>
            <input
              type="text"
              value={referenceLabel}
              onChange={(e) => setReferenceLabel(e.target.value)}
              placeholder="مثال: رحلة SLM-TRP-101 أو بوليصة ..."
              className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
            />
          </div>
        </div>

        {canApprovePenalty && status === 'معتمدة ومخصومة' && penaltyAmount > 0 && (
          <label className="flex items-center gap-2 bg-amber-50 border border-amber-300 rounded-md p-2.5 text-xs text-amber-950 cursor-pointer">
            <input
              type="checkbox"
              checked={postAccountingPenalty}
              disabled={Boolean(existingRecord?.accountingEntryId)}
              onChange={(e) => setPostAccountingPenalty(e.target.checked)}
              className="rounded"
            />
            <span>
              {existingRecord?.accountingEntryId
                ? 'تم ترحيل قيد الخصم المالي مسبقاً في السجل المحاسبي.'
                : 'ترحيل قيد تسوية وخصم مالي آلي على حساب الموظف/السائق في الدفتر المحاسبي'}
            </span>
          </label>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={closeViolationModal}
            className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={(e) => void handleSubmit(e, true)}
            className="px-4 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>حفظ وطباعة المحضر</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ المخالفة'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
