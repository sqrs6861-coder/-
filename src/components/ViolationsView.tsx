import React, {useMemo, useState} from 'react';
import {
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  FileText,
  MessageSquare,
  Plus,
  Printer,
  ShieldAlert,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {
  CurrencyCode,
  ViolationCategory,
  ViolationRecord,
  ViolationSeverity,
  ViolationStatus,
} from '../types/erp';
import {CURRENCIES} from '../utils/closingCalculations';
import {
  normalizeExcelString,
  parseCurrencyCode,
  parseExcelDateISO,
  parseExcelNumber,
  resolveBranchByInput,
  type ExcelColumnDef,
} from '../utils/excelImporter';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {CURRENCY_LABELS, formatDayAndDateAr, formatMoney, generateId, getExchangeRateToBaseYer, todayISO} from '../utils/formatters';
import {convertToYer} from '../utils/reportsCalculations';
import {ExcelImportModal} from './ExcelImportModal';
import {StepHelpButton} from './StepHelp';

const CATEGORIES: Array<ViolationCategory | 'ALL'> = [
  'ALL',
  'مخالفة رحلة وتشغيل',
  'مخالفة طرود وتسليم',
  'مخالفة عهدة مالية',
  'مخالفة تسوية وعجز فرع',
  'مخالفة إدارية وانضباط',
];

const STATUSES: Array<ViolationStatus | 'ALL'> = [
  'ALL',
  'مرصودة',
  'قيد المراجعة',
  'معتمدة ومخصومة',
  'مقبولة العذر / ملغاة',
];

export const ViolationsView: React.FC = () => {
  const {
    violations,
    staff,
    branches,
    exchangeRates,
    settings,
    enabledCurrencies,
    hasPermission,
    saveViolation,
    openViolationModal,
    resolveViolationStatus,
    deleteViolation,
    setPrintRequest,
    setWhatsappDraft,
    notify,
  } = useErp();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ViolationCategory | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<ViolationStatus | 'ALL'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  const canManage = hasPermission('manage_violations');
  const canDelete = hasPermission('delete_records');
  const canExport = hasPermission('export_print');

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return violations
      .filter((v) => {
        if (settings.activeBranchId !== 'ALL' && v.branchId !== settings.activeBranchId) return false;
        if (categoryFilter !== 'ALL' && v.category !== categoryFilter) return false;
        if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
        if (dateFrom && v.date < dateFrom) return false;
        if (dateTo && v.date > dateTo) return false;
        if (q) {
          const hay = [
            v.violationNumber,
            v.staffName,
            v.title,
            v.category,
            v.referenceLabel || '',
            branchName(v.branchId),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  }, [violations, settings.activeBranchId, categoryFilter, statusFilter, dateFrom, dateTo, search, branches]);

  const kpi = useMemo(() => {
    const openCount = filtered.filter((v) => v.status === 'مرصودة' || v.status === 'قيد المراجعة').length;
    const approvedCount = filtered.filter((v) => v.status === 'معتمدة ومخصومة').length;
    const cancelledCount = filtered.filter((v) => v.status === 'مقبولة العذر / ملغاة').length;
    const penaltyByCur: Record<CurrencyCode, {total: number; approved: number}> = {
      YER: {total: 0, approved: 0},
      YER_NEW: {total: 0, approved: 0},
      SAR: {total: 0, approved: 0},
      USD: {total: 0, approved: 0},
    };
    for (const v of filtered) {
      if (v.status === 'مقبولة العذر / ملغاة') continue;
      penaltyByCur[v.currency].total += v.penaltyAmount || 0;
      if (v.status === 'معتمدة ومخصومة') {
        penaltyByCur[v.currency].approved += v.penaltyAmount || 0;
      }
    }
    return {openCount, approvedCount, cancelledCount, penaltyByCur};
  }, [filtered]);

  const handleExportExcel = async () => {
    const headers = [
      'رقم المخالفة',
      'التاريخ',
      'الموظف / السائق',
      'الفئة',
      'الفرع',
      'التصنيف',
      'العنوان',
      'المرجع',
      'الجزاء',
      'قيمة الغرامة',
      'العملة',
      'الحالة',
    ];
    const rows = filtered.map((v) => [
      v.violationNumber,
      v.date,
      v.staffName,
      v.staffCategory,
      branchName(v.branchId),
      v.category,
      v.title,
      v.referenceLabel || '—',
      v.severity,
      v.penaltyAmount || 0,
      v.currency,
      v.status,
    ]);
    const totalRows: Array<Array<string | number>> = enabledCurrencies
      .filter((cur) => cur === 'YER_NEW' || cur === 'YER' || kpi.penaltyByCur[cur].total > 0)
      .map((cur) => [
        `الإجمالي (${cur})`,
        `عدد السجلات: ${filtered.filter((v) => v.currency === cur).length}`,
        '',
        '',
        '',
        '',
        '',
        '',
        `معتمد: ${kpi.penaltyByCur[cur].approved}`,
        kpi.penaltyByCur[cur].total,
        cur,
        '',
      ]);

    const totalYer = enabledCurrencies.reduce(
      (s, cur) => s + convertToYer(kpi.penaltyByCur[cur].total, cur, exchangeRates),
      0
    );
    const approvedYer = enabledCurrencies.reduce(
      (s, cur) => s + convertToYer(kpi.penaltyByCur[cur].approved, cur, exchangeRates),
      0
    );
    totalRows.push([
      'الإجمالي الموحد (YER)',
      `إجمالي ${filtered.length} مخالفة`,
      '',
      '',
      '',
      '',
      '',
      '',
      `المخصوم المعادل: ${approvedYer}`,
      totalYer,
      'YER',
      '',
    ]);

    await exportTableToExcelRTL(`salim-violations-${todayISO()}`, 'سجل المخالفات', headers, rows, {
      totalRows,
      title: 'سجل المخالفات الإدارية والتشغيلية والجزاءات المالية',
      subtitle: `تاريخ الإصدار: ${todayISO()} — عدد السجلات: ${filtered.length}`,
      footerNote: settings.printFooterNote,
    });
    notify('تم تصدير سجل المخالفات إلى Excel بنجاح');
  };

  const handleExportWord = async () => {
    const headers = ['الرقم', 'التاريخ', 'الاسم', 'الفرع', 'العنوان', 'الجزاء', 'الغرامة', 'الحالة'];
    const rows = filtered.map((v) => [
      v.violationNumber,
      v.date,
      v.staffName,
      branchName(v.branchId),
      v.title,
      v.severity,
      formatMoney(v.penaltyAmount, v.currency),
      v.status,
    ]);
    const summaryLines = CURRENCIES.filter((c) => enabledCurrencies.includes(c)).map(
      (c) =>
        `${CURRENCY_LABELS[c].name}: إجمالي الجزاءات المرصودة ${formatMoney(kpi.penaltyByCur[c].total, c)} | المعتمدة المخصومة ${formatMoney(kpi.penaltyByCur[c].approved, c)}`
    );
    const totalYer = enabledCurrencies.reduce(
      (s, cur) => s + convertToYer(kpi.penaltyByCur[cur].total, cur, exchangeRates),
      0
    );
    await exportReportToWordRTL(
      `salim-violations-${todayISO()}`,
      'تقرير المخالفات الإدارية والتشغيلية والجزاءات المالية',
      `عدد السجلات: ${filtered.length} | تاريخ الاستخراج: ${todayISO()}`,
      headers,
      rows,
      summaryLines,
      {
        totalRows: [
          [
            'الإجمالي الموحد (YER)',
            `عدد السجلات: ${filtered.length}`,
            '',
            '',
            '',
            `معتمدة: ${kpi.approvedCount}`,
            formatMoney(totalYer, 'YER'),
            '',
          ],
        ],
        footerNote: settings.printFooterNote,
      }
    );
    notify('تم تصدير تقرير المخالفات إلى Word الرسمي');
  };

  const handleShareWhatsappViolation = (v: ViolationRecord) => {
    setWhatsappDraft({
      title: `إشعار مخالفة — ${v.violationNumber}`,
      text: [
        `*${settings.companyName}*`,
        `إشعار محضر مخالفة رقم: ${v.violationNumber}`,
        `التاريخ: ${formatDayAndDateAr(v.date)}`,
        `المعني: ${v.staffName} (${v.staffCategory})`,
        `التصنيف: ${v.category}`,
        `الموضوع: ${v.title}`,
        `الجزاء: ${v.severity}${v.penaltyAmount > 0 ? ` — ${formatMoney(v.penaltyAmount, v.currency)}` : ''}`,
        `الحالة: ${v.status}`,
      ].join('\n'),
    });
  };

  const handlePrintPeriodReport = () => {
    const startDate = dateFrom || `${todayISO().slice(0, 7)}-01`;
    const endDate = dateTo || todayISO();
    setPrintRequest({
      kind: 'period_report',
      title: 'تقرير المخالفات والجزاءات الإدارية والمالية',
      reportCategory: 'violations',
      periodMode: 'range',
      startDate,
      endDate,
      branchScopeId: settings.activeBranchId,
      currencyScope: 'ALL',
    });
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-red-700" />
            <h1 className="font-display font-bold text-lg text-[#0F2744]">
              نظام المخالفات والجزاءات الإدارية والمالية
            </h1>
            <StepHelpButton guideKey="violations" label="تعليمات المخالفات" />
          </div>
          <p className="text-xs text-slate-600 mt-1">
            رصد مخالفات الرحلات والطرود والعهد وتسويات الفروع واعتماد خصمها المالي آلياً بشعار سليم للنقل
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                type="button"
                onClick={() => void handleExportExcel()}
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F2744]" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportWord()}
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>Word</span>
              </button>
              <button
                type="button"
                onClick={handlePrintPeriodReport}
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كشف المخالفات</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'violation_notice',
                    title: 'نموذج محضر مخالفة وجزاء فارغ',
                  })
                }
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>نموذج مخالفة فارغ</span>
              </button>
              <button
                type="button"
                disabled={filtered.length === 0}
                onClick={() =>
                  setPrintRequest({
                    kind: 'batch_print',
                    batchPrintType: 'violations',
                    title: `طباعة كافة محاضر المخالفات (${filtered.length})`,
                    recordIds: filtered.map((v) => v.id),
                  })
                }
                className="px-3 py-2 rounded-md border border-[#0F2744] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كل المخالفات</span>
              </button>
            </>
          )}
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="px-3.5 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 text-[#1D4ED8]" />
                <span>استيراد من Excel</span>
              </button>
              <button
                type="button"
                onClick={() => openViolationModal()}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>تسجيل مخالفة جديدة</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">إجمالي المخالفات المعروضة</div>
          <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">{filtered.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            قيد المراجعة: {kpi.openCount} · ملغاة: {kpi.cancelledCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">مخالفات معتمدة ومخصومة</div>
          <div className="font-mono-num font-bold text-xl text-red-700 mt-1">{kpi.approvedCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">تم اعتماد جزائها رسمياً</div>
        </div>
        {enabledCurrencies.slice(0, 2).map((cur) => (
          <div key={cur} className="bg-white border border-slate-200 rounded-lg p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">
              صافي الخصومات المعتمدة ({CURRENCY_LABELS[cur].name})
            </div>
            <div className="font-mono-num font-bold text-lg text-red-700 mt-1">
              {formatMoney(kpi.penaltyByCur[cur].approved, cur)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
              إجمالي المرصود: {formatMoney(kpi.penaltyByCur[cur].total, cur)}
            </div>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث برقم المخالفة، الاسم، الرحلة، أو العنوان..."
          className="h-9 rounded border border-slate-300 px-3"
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as ViolationCategory | 'ALL')}
          className="h-9 rounded border border-slate-300 px-2.5 bg-white"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c === 'ALL' ? 'كافة التصنيفات' : c}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ViolationStatus | 'ALL')}
          className="h-9 rounded border border-slate-300 px-2.5 bg-white"
        >
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {st === 'ALL' ? 'كافة الحالات' : st}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          title="من تاريخ"
          className="h-9 rounded border border-slate-300 px-2.5 font-mono-num"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          title="إلى تاريخ"
          className="h-9 rounded border border-slate-300 px-2.5 font-mono-num"
        />
      </div>

      {/* Main Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>الرقم والتاريخ</th>
                <th>المخالف / الصفة</th>
                <th>الفرع والمرجع</th>
                <th>التصنيف والعنوان</th>
                <th>نوع الجزاء</th>
                <th>الغرامة</th>
                <th>الحالة والقيد</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-slate-500">
                    لا توجد مخالفات مسجلة تطابق معايير البحث الحالية.
                  </td>
                </tr>
              ) : (
                filtered.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <div className="font-mono-num font-bold text-[#0F2744]">{v.violationNumber}</div>
                      <div className="font-mono-num text-[11px] text-slate-500">{v.date}</div>
                    </td>
                    <td>
                      <div className="font-bold text-slate-900">{v.staffName}</div>
                      <div className="text-[11px] text-slate-500">{v.staffCategory}</div>
                    </td>
                    <td>
                      <div className="text-xs font-medium">{branchName(v.branchId)}</div>
                      {v.referenceLabel && (
                        <div className="font-mono-num text-[11px] text-[#1D4ED8]">{v.referenceLabel}</div>
                      )}
                    </td>
                    <td>
                      <div className="font-semibold text-[#0F2744]">{v.title}</div>
                      <div className="text-[11px] text-slate-500">{v.category}</div>
                    </td>
                    <td className="text-xs font-semibold">{v.severity}</td>
                    <td className="font-mono-num font-bold text-red-700">
                      {v.penaltyAmount > 0 ? formatMoney(v.penaltyAmount, v.currency) : '—'}
                    </td>
                    <td>
                      <div
                        className={`text-xs font-bold ${
                          v.status === 'معتمدة ومخصومة'
                            ? 'text-red-700'
                            : v.status === 'مقبولة العذر / ملغاة'
                            ? 'text-slate-500'
                            : 'text-amber-800'
                        }`}
                      >
                        {v.status}
                      </div>
                      {v.accountingEntryId && (
                        <div className="text-[10px] text-[#1D4ED8] font-semibold">مرحلة محاسبياً</div>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1">
                        {canManage && v.status !== 'معتمدة ومخصومة' && v.status !== 'مقبولة العذر / ملغاة' && (
                          <>
                            <button
                              type="button"
                              title="اعتماد المخالفة وترحيل الخصم"
                              onClick={() =>
                                void resolveViolationStatus(
                                  v.id,
                                  'معتمدة ومخصومة',
                                  'تم اعتماد الجزاء رسمياً من الإدارة',
                                  v.penaltyAmount > 0
                                )
                              }
                              className="p-1.5 rounded border border-slate-300 bg-white hover:bg-blue-50 text-[#1D4ED8]"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="قبول العذر / إلغاء المخالفة"
                              onClick={() =>
                                void resolveViolationStatus(
                                  v.id,
                                  'مقبولة العذر / ملغاة',
                                  'قُبل العذر وأُلغي الجزاء',
                                  false
                                )
                              }
                              className="p-1.5 rounded border border-slate-300 bg-white hover:bg-amber-50 text-amber-800"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          title="طباعة قرار المخالفة"
                          onClick={() =>
                            setPrintRequest({
                              kind: 'violation_notice',
                              title: `محضر وقرار مخالفة رقم ${v.violationNumber}`,
                              recordId: v.id,
                            })
                          }
                          className="p-1.5 rounded border border-slate-300 bg-white hover:bg-blue-50 text-[#0F2744]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="إشعار واتساب"
                          onClick={() => handleShareWhatsappViolation(v)}
                          className="p-1.5 rounded border border-slate-300 bg-white hover:bg-blue-50 text-[#1D4ED8]"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            title="تعديل"
                            onClick={() => openViolationModal({editingId: v.id})}
                            className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            title="حذف"
                            onClick={() => void deleteViolation(v.id)}
                            className="p-1.5 rounded border border-red-200 bg-white hover:bg-red-50 text-red-700"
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
            <tfoot>
              <tr>
                <td colSpan={5}>إجمالي الجزاءات المالية الفعّالة حسب العملة (عدد السجلات: {filtered.length})</td>
                <td colSpan={3} className="font-mono-num text-red-700">
                  {enabledCurrencies
                    .map((cur) => `${CURRENCY_LABELS[cur].short}: ${formatMoney(kpi.penaltyByCur[cur].total, cur)}`)
                    .join(' | ')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Excel Import Modal */}
      <ExcelImportModal<ViolationRecord>
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        title="استيراد سجل المخالفات والجزاءات من Excel"
        subtitle="ارفع جدول المخالفات والغرامات من جهاز الكمبيوتر لاعتماده في نظام الرقابة والمحاسبة"
        templateFilename="نموذج-استيراد-المخالفات.xlsx"
        templateSheetName="المخالفات"
        columns={[
          {key: 'violationNumber', label: 'رقم المخالفة', aliases: ['violation number'], example: 'VIO-2026-301'},
          {key: 'date', label: 'التاريخ', aliases: ['تاريخ المخالفة', 'date'], example: todayISO()},
          {key: 'staffName', label: 'الموظف / السائق', aliases: ['الاسم', 'المخالف', 'staff'], required: true, example: staff[0]?.fullName || 'علي صالح الحميري'},
          {key: 'branch', label: 'الفرع', aliases: ['اسم الفرع', 'branch'], example: branches[0]?.name || 'مأرب'},
          {key: 'category', label: 'التصنيف', aliases: ['نوع المخالفة', 'category'], example: 'مخالفة رحلة وتشغيل'},
          {key: 'title', label: 'موضوع المخالفة', aliases: ['العنوان', 'title'], required: true, example: 'تأخر عن موعد الانطلاق الرسمي'},
          {key: 'description', label: 'التفاصيل', aliases: ['الوصف', 'description'], example: 'تأخر بمقدار 45 دقيقة عن الجدول'},
          {key: 'severity', label: 'نوع الجزاء', aliases: ['الجزاء', 'severity'], example: 'خصم مالي'},
          {key: 'penaltyAmount', label: 'قيمة الغرامة', aliases: ['الغرامة', 'المبلغ', 'penalty'], example: 5000},
          {key: 'currency', label: 'العملة', aliases: ['currency'], example: settings.defaultCurrency || 'YER_NEW'},
          {key: 'status', label: 'الحالة', aliases: ['status'], example: 'مرصودة'},
        ] satisfies ExcelColumnDef[]}
        previewHeaders={['الرقم', 'التاريخ', 'المخالف', 'العنوان', 'الجزاء', 'الغرامة', 'الحالة']}
        renderPreviewCells={(v) => [
          v.violationNumber,
          v.date,
          v.staffName,
          v.title,
          v.severity,
          formatMoney(v.penaltyAmount, v.currency),
          v.status,
        ]}
        parseRow={(cells, rowIndex) => {
          const errors: string[] = [];
          const staffNameRaw = normalizeExcelString(cells.staffName);
          const title = normalizeExcelString(cells.title);
          if (!staffNameRaw) errors.push('اسم الموظف أو السائق مطلوب');
          if (!title) errors.push('موضوع/عنوان المخالفة مطلوب');
          if (errors.length > 0) return {errors};

          const member = staff.find(
            (s) => s.fullName.trim() === staffNameRaw || s.employeeCode.trim() === staffNameRaw
          );
          const br = resolveBranchByInput(cells.branch, branches, member?.branchId || settings.activeBranchId);
          const cur = parseCurrencyCode(
            cells.currency,
            member?.currency || settings.defaultCurrency || 'YER_NEW',
            enabledCurrencies
          );
          const allowedCats: ViolationCategory[] = [
            'مخالفة رحلة وتشغيل',
            'مخالفة طرود وتسليم',
            'مخالفة عهدة مالية',
            'مخالفة تسوية وعجز فرع',
            'مخالفة إدارية وانضباط',
          ];
          const rawCat = normalizeExcelString(cells.category) as ViolationCategory;
          const category: ViolationCategory = allowedCats.includes(rawCat)
            ? rawCat
            : 'مخالفة إدارية وانضباط';

          const allowedSevs: ViolationSeverity[] = [
            'تنبيه إداري',
            'إنذار كتابي',
            'خصم مالي',
            'إيقاف مؤقت',
            'إحالة للتحقيق',
          ];
          const rawSev = normalizeExcelString(cells.severity) as ViolationSeverity;
          const penaltyAmount = Math.max(0, parseExcelNumber(cells.penaltyAmount, 0));
          const severity: ViolationSeverity = allowedSevs.includes(rawSev)
            ? rawSev
            : penaltyAmount > 0
            ? 'خصم مالي'
            : 'تنبيه إداري';

          const allowedStatuses: ViolationStatus[] = [
            'مرصودة',
            'قيد المراجعة',
            'معتمدة ومخصومة',
            'مقبولة العذر / ملغاة',
          ];
          const rawStatus = normalizeExcelString(cells.status) as ViolationStatus;
          const status: ViolationStatus = allowedStatuses.includes(rawStatus) ? rawStatus : 'مرصودة';
          const rate = getExchangeRateToBaseYer(cur, exchangeRates);
          const nowIso = new Date().toISOString();

          return {
            errors: [],
            record: {
              id: generateId('VIO'),
              violationNumber:
                normalizeExcelString(cells.violationNumber) ||
                `VIO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}-${rowIndex}`,
              date: parseExcelDateISO(cells.date),
              branchId: br?.id || branches[0]?.id || 'br-mrb-hq',
              staffId: member?.id || `staff-imp-${rowIndex}`,
              staffName: member?.fullName || staffNameRaw,
              staffCategory: member?.category || 'سائق',
              category,
              severity,
              status,
              title,
              description: normalizeExcelString(cells.description) || title,
              actionTaken: severity === 'خصم مالي' ? 'تطبيق الخصم المالي المقرر' : 'إشعار وتنبيه رسمي',
              penaltyAmount,
              currency: cur,
              exchangeRateToYer: rate,
              referenceModule: 'manual',
              recordedBy: settings.operatorName,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          };
        }}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveViolation(rec, rec.status === 'معتمدة ومخصومة' && rec.penaltyAmount > 0, true);
          }
          notify(`تم استيراد ${records.length} محضر مخالفة بنجاح من ملف Excel`);
        }}
      />
    </div>
  );
};
