import React, {useMemo, useState} from 'react';
import {AlertCircle, CheckCircle2, ClipboardCheck, Edit3, Plus, Printer, ShieldAlert, Trash2, Upload, X} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {CurrencyBreakdown, CurrencyCode, DailySettlement, SettlementReviewStatus} from '../types/erp';
import {buildBranchDailyClosing, CURRENCIES} from '../utils/closingCalculations';
import {
  normalizeExcelString,
  parseCurrencyCode,
  parseExcelDateISO,
  parseExcelNumber,
  resolveBranchByInput,
  type ExcelColumnDef,
} from '../utils/excelImporter';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {CURRENCY_LABELS, formatMoney, generateId, todayISO} from '../utils/formatters';
import {convertToYer} from '../utils/reportsCalculations';
import {ExcelImportModal} from './ExcelImportModal';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

export const SettlementsView: React.FC = () => {
  const {
    branches,
    bookings,
    parcels,
    custodies,
    accounting,
    settlements,
    violations,
    exchangeRates,
    settings,
    currentUser,
    enabledCurrencies,
    hasPermission,
    saveSettlement,
    reviewSettlement,
    deleteSettlement,
    openViolationModal,
    setPrintRequest,
    notify,
  } = useErp();

  const canManageSettlements = hasPermission('manage_settlements');
  const canApproveSettlements = hasPermission('approve_settlements');
  const isAccountantReviewer = currentUser.role === 'accountant';
  const canManageViolations = hasPermission('manage_violations');
  const canDelete = hasPermission('delete_records');
  const canPrint = hasPermission('export_print');

  const scope = settings.activeBranchId;
  const [selectedId, setSelectedId] = useState<string>(settlements[0]?.id || '');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSettlementId, setEditingSettlementId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [reviewNote, setReviewNote] = useState('');

  const [formBranchId, setFormBranchId] = useState(
    scope !== 'ALL' ? scope : branches[1]?.id || branches[0]?.id || 'br-adn-01'
  );
  const [formDate, setFormDate] = useState(todayISO());
  const [formPreparedBy, setFormPreparedBy] = useState('');
  const [formRemittanceRef, setFormRemittanceRef] = useState('');
  const [formRows, setFormRows] = useState<CurrencyBreakdown[]>([]);

  const filteredSettlements = useMemo(
    () => (scope === 'ALL' ? settlements : settlements.filter((s) => s.branchId === scope)),
    [settlements, scope]
  );

  const selectedSettlement = useMemo(
    () => settlements.find((s) => s.id === selectedId) || filteredSettlements[0] || null,
    [settlements, selectedId, filteredSettlements]
  );

  const computeBranchRevenuesForDate = (branchId: string, date: string): CurrencyBreakdown[] => {
    const br = branches.find((b) => b.id === branchId) || branches[0];
    if (!br) {
      return enabledCurrencies.map((cur) => ({
        currency: cur,
        ticketRevenue: 0,
        parcelRevenue: 0,
        branchExpenses: 0,
        expectedNet: 0,
        remittedAmount: 0,
        variance: 0,
      }));
    }
    const closing = buildBranchDailyClosing(br, date, {
      bookings,
      parcels,
      accounting,
      custodies,
      settlements: [], // force live operational calculation for new closing form
    });
    return CURRENCIES.filter((cur) => {
      const d = closing.currencies[cur];
      const hasActivity =
        d.ticketRevenue !== 0 ||
        d.parcelRevenue !== 0 ||
        d.otherReceipts !== 0 ||
        d.parcelCodGoodsCollected !== 0 ||
        d.branchExpenses !== 0 ||
        d.expectedNet !== 0;
      return enabledCurrencies.includes(cur) || hasActivity;
    }).map((cur) => {
      const d = closing.currencies[cur];
      const expectedNet = d.expectedNet;
      return {
        currency: cur,
        ticketRevenue: d.ticketRevenue,
        parcelRevenue: d.parcelRevenue + d.otherReceipts + d.parcelCodGoodsCollected,
        branchExpenses: d.branchExpenses,
        expectedNet,
        remittedAmount: expectedNet,
        variance: 0,
      };
    });
  };

  const selectedClosingDetail = useMemo(() => {
    if (!selectedSettlement) return null;
    const br = branches.find((b) => b.id === selectedSettlement.branchId);
    if (!br) return null;
    return buildBranchDailyClosing(br, selectedSettlement.date, {
      bookings,
      parcels,
      accounting,
      custodies,
      settlements,
    });
  }, [selectedSettlement, branches, bookings, parcels, accounting, custodies, settlements]);

  const openNewSettlementModal = () => {
    setEditingSettlementId(null);
    const brId = scope !== 'ALL' ? scope : branches[1]?.id || branches[0]?.id || 'br-adn-01';
    const br = branches.find((b) => b.id === brId);
    const date = todayISO();
    setFormBranchId(brId);
    setFormDate(date);
    setFormPreparedBy(br?.managerName || '');
    setFormRemittanceRef(`TRN-${Date.now().toString().slice(-5)}`);
    setFormRows(computeBranchRevenuesForDate(brId, date));
    setModalOpen(true);
  };

  const openEditSettlementModal = (s: DailySettlement) => {
    setEditingSettlementId(s.id);
    setFormBranchId(s.branchId);
    setFormDate(s.date);
    setFormPreparedBy(s.preparedBy);
    setFormRemittanceRef(s.remittanceReference || '');
    setFormRows(s.currencyTotals.map((ct) => ({...ct})));
    setModalOpen(true);
  };

  const handleBranchOrDateChange = (nextBrId: string, nextDate: string) => {
    setFormBranchId(nextBrId);
    setFormDate(nextDate);
    const br = branches.find((b) => b.id === nextBrId);
    if (br) setFormPreparedBy(br.managerName);
    setFormRows(computeBranchRevenuesForDate(nextBrId, nextDate));
  };

  const updateFormRow = (
    cur: CurrencyCode,
    field: 'ticketRevenue' | 'parcelRevenue' | 'branchExpenses' | 'remittedAmount',
    value: number
  ) => {
    setFormRows((prev) =>
      prev.map((row) => {
        if (row.currency !== cur) return row;
        const updated = {...row, [field]: value};
        updated.expectedNet = updated.ticketRevenue + updated.parcelRevenue - updated.branchExpenses;
        updated.variance = updated.remittedAmount - updated.expectedNet;
        return updated;
      })
    );
  };

  const handleSaveSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    const br = branches.find((b) => b.id === formBranchId);
    const prefix = br?.code.split('-')[0] || 'BR';
    const nowIso = new Date().toISOString();

    const existing = editingSettlementId ? settlements.find((s) => s.id === editingSettlementId) : undefined;
    const record: DailySettlement = {
      ...(existing || {}),
      id: existing?.id || generateId('STL'),
      settlementNumber:
        existing?.settlementNumber ||
        `STL-${prefix}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`,
      branchId: formBranchId,
      date: formDate,
      preparedBy: formPreparedBy.trim() || br?.managerName || 'مسؤول الفرع',
      remittanceReference: formRemittanceRef.trim(),
      currencyTotals: formRows,
      reviewStatus: existing?.reviewStatus || 'قيد المراجعة',
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    await saveSettlement(record);
    setSelectedId(record.id);
    setEditingSettlementId(null);
    setModalOpen(false);
  };

  const handleMaribReview = async (status: SettlementReviewStatus) => {
    if (!selectedSettlement) return;
    await reviewSettlement(selectedSettlement.id, status, reviewNote.trim());
    setReviewNote('');
  };

  const handleExportExcel = async () => {
    try {
      const rows: Array<Array<string | number>> = [];
      const totalsByCur: Record<
        CurrencyCode,
        {tickets: number; parcels: number; expenses: number; expected: number; remitted: number; variance: number}
      > = {
        YER: {tickets: 0, parcels: 0, expenses: 0, expected: 0, remitted: 0, variance: 0},
        YER_NEW: {tickets: 0, parcels: 0, expenses: 0, expected: 0, remitted: 0, variance: 0},
        SAR: {tickets: 0, parcels: 0, expenses: 0, expected: 0, remitted: 0, variance: 0},
        USD: {tickets: 0, parcels: 0, expenses: 0, expected: 0, remitted: 0, variance: 0},
      };

      for (const s of filteredSettlements) {
        const brName = branches.find((b) => b.id === s.branchId)?.name || s.branchId;
        for (const ct of s.currencyTotals) {
          rows.push([
            s.settlementNumber,
            s.date,
            brName,
            ct.currency,
            ct.ticketRevenue,
            ct.parcelRevenue,
            ct.branchExpenses,
            ct.expectedNet,
            ct.remittedAmount,
            ct.variance,
            s.reviewStatus,
          ]);
          const acc = totalsByCur[ct.currency];
          acc.tickets += ct.ticketRevenue;
          acc.parcels += ct.parcelRevenue;
          acc.expenses += ct.branchExpenses;
          acc.expected += ct.expectedNet;
          acc.remitted += ct.remittedAmount;
          acc.variance += ct.variance;
        }
      }

      const totalRows: Array<Array<string | number>> = enabledCurrencies
        .filter((cur) => {
          const t = totalsByCur[cur];
          return cur === 'YER' || cur === 'YER_NEW' || t.tickets !== 0 || t.parcels !== 0 || t.expenses !== 0 || t.remitted !== 0;
        })
        .map((cur) => {
          const t = totalsByCur[cur];
          return [
            `الإجمالي (${cur})`,
            `${filteredSettlements.length} تسوية`,
            '',
            cur,
            t.tickets,
            t.parcels,
            t.expenses,
            t.expected,
            t.remitted,
            t.variance,
            '',
          ];
        });

      const yerEq = enabledCurrencies.reduce(
        (acc, cur) => {
          const t = totalsByCur[cur];
          return {
            tickets: acc.tickets + convertToYer(t.tickets, cur, exchangeRates),
            parcels: acc.parcels + convertToYer(t.parcels, cur, exchangeRates),
            expenses: acc.expenses + convertToYer(t.expenses, cur, exchangeRates),
            expected: acc.expected + convertToYer(t.expected, cur, exchangeRates),
            remitted: acc.remitted + convertToYer(t.remitted, cur, exchangeRates),
            variance: acc.variance + convertToYer(t.variance, cur, exchangeRates),
          };
        },
        {tickets: 0, parcels: 0, expenses: 0, expected: 0, remitted: 0, variance: 0}
      );

      totalRows.push([
        'الإجمالي الموحد (YER)',
        'معادل باليمني',
        '',
        'YER',
        yerEq.tickets,
        yerEq.parcels,
        yerEq.expenses,
        yerEq.expected,
        yerEq.remitted,
        yerEq.variance,
        'معتمد',
      ]);

      await exportTableToExcelRTL(
        'التسويات-اليومية-للفروع-سليم-للنقل.xlsx',
        'التسويات اليومية',
        ['رقم التسوية', 'التاريخ', 'الفرع', 'العملة', 'التذاكر', 'الطرود', 'المصروفات', 'الصافي المفترض', 'المورد فعلياً', 'الفرق', 'حالة المطابقة'],
        rows,
        {totalRows}
      );
      notify('تم تصدير سجل التسويات اليومية إلى Excel');
    } catch {
      notify('تعذر تصدير ملف Excel', 'error');
    }
  };

  const handleExportWord = async () => {
    if (!selectedSettlement) return;
    try {
      const brName = branches.find((b) => b.id === selectedSettlement.branchId)?.name || '';
      const totalYer = selectedSettlement.currencyTotals.reduce(
        (acc, c) => ({
          tickets: acc.tickets + convertToYer(c.ticketRevenue, c.currency, exchangeRates),
          parcels: acc.parcels + convertToYer(c.parcelRevenue, c.currency, exchangeRates),
          expenses: acc.expenses + convertToYer(c.branchExpenses, c.currency, exchangeRates),
          expected: acc.expected + convertToYer(c.expectedNet, c.currency, exchangeRates),
          remitted: acc.remitted + convertToYer(c.remittedAmount, c.currency, exchangeRates),
          variance: acc.variance + convertToYer(c.variance, c.currency, exchangeRates),
        }),
        {tickets: 0, parcels: 0, expenses: 0, expected: 0, remitted: 0, variance: 0}
      );

      await exportReportToWordRTL(
        `محضر-تسوية-${selectedSettlement.settlementNumber}.docx`,
        `محضر التسوية اليومية للفرع رقم ${selectedSettlement.settlementNumber}`,
        `الفرع: ${brName} | التاريخ: ${selectedSettlement.date} | المعد: ${selectedSettlement.preparedBy} | مرجع التوريد: ${selectedSettlement.remittanceReference}`,
        ['العملة', 'إيراد التذاكر', 'إيراد الطرود', 'مصروفات الفرع', 'الصافي المفترض', 'المورد فعلياً', 'الفائض / العجز'],
        selectedSettlement.currencyTotals.map((c) => [
          CURRENCY_LABELS[c.currency].name,
          formatMoney(c.ticketRevenue, c.currency),
          formatMoney(c.parcelRevenue, c.currency),
          formatMoney(c.branchExpenses, c.currency),
          formatMoney(c.expectedNet, c.currency),
          formatMoney(c.remittedAmount, c.currency),
          formatMoney(c.variance, c.currency),
        ]),
        [
          `حالة مطابقة الإدارة العامة والمركز الرئيسي: ${selectedSettlement.reviewStatus}`,
          selectedSettlement.maribReviewNote ? `ملاحظة المراجع: ${selectedSettlement.maribReviewNote}` : '',
        ].filter(Boolean),
        {
          totalRows: [
            [
              'الإجمالي الموحد باليمني',
              formatMoney(totalYer.tickets, 'YER'),
              formatMoney(totalYer.parcels, 'YER'),
              formatMoney(totalYer.expenses, 'YER'),
              formatMoney(totalYer.expected, 'YER'),
              formatMoney(totalYer.remitted, 'YER'),
              formatMoney(totalYer.variance, 'YER'),
            ],
          ],
        }
      );
      notify('تم تصدير محضر التسوية بصيغة Word');
    } catch {
      notify('تعذر تصدير ملف Word', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            التسوية اليومية للفروع والمطابقة المالية المركزية
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            إقفال يومي مستقل للعملات المعتمدة ({enabledCurrencies.join(' / ')}) مع آلية الاعتماد والمطابقة من الإدارة العامة والمركز الرئيسي.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="settlements" label="تعليمات الخطوات" />
          {canPrint && (
            <>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'settlement_report',
                    title: 'نموذج تسوية يومية لفرع (فارغ)',
                  })
                }
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>نموذج تسوية فارغ</span>
              </button>
              <button
                type="button"
                disabled={filteredSettlements.length === 0}
                onClick={() =>
                  setPrintRequest({
                    kind: 'batch_print',
                    batchPrintType: 'settlements',
                    recordIds: filteredSettlements.map((s) => s.id),
                    title: `طباعة جميع التسويات اليومية (${filteredSettlements.length})`,
                  })
                }
                className="px-3 py-2 rounded-md border border-[#0F2744] bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كل التسويات ({filteredSettlements.length})</span>
              </button>
              <button
                onClick={() => void handleExportExcel()}
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                تصدير Excel
              </button>
            </>
          )}
          {canManageSettlements && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="px-3.5 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 text-[#1D4ED8]" />
                <span>استيراد تسويات (Excel)</span>
              </button>
              <button
                onClick={openNewSettlementModal}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>إقفال تسوية يومية لفرع</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Settlements Master Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>رقم التسوية</th>
                <th>الفرع / النقطة</th>
                <th>التاريخ</th>
                <th>المُعِد</th>
                <th>سند التوريد / الحوالة</th>
                <th>صافي {enabledCurrencies.join(' / ')}</th>
                <th>الفروقات حسب العملة</th>
                <th>حالة اعتماد مأرب</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredSettlements.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-slate-500">
                    لا توجد تسويات يومية مسجلة.
                  </td>
                </tr>
              ) : (
                filteredSettlements.map((s) => {
                  const brName = branches.find((b) => b.id === s.branchId)?.name || s.branchId;
                  const nonZeroVariances = s.currencyTotals.filter((c) => c.variance !== 0);
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedId(s.id)}
                      className={`cursor-pointer ${selectedSettlement?.id === s.id ? '!bg-blue-50/80' : ''}`}
                    >
                      <td className="font-mono-num font-bold text-[#0F2744]">{s.settlementNumber}</td>
                      <td className="font-semibold">{brName}</td>
                      <td className="font-mono-num">{s.date}</td>
                      <td>{s.preparedBy}</td>
                      <td className="font-mono-num">{s.remittanceReference}</td>
                      <td className="font-mono-num text-xs space-y-0.5">
                        {s.currencyTotals.map((ct) => (
                          <div key={ct.currency} className="font-semibold">
                            {formatMoney(ct.remittedAmount, ct.currency)}
                          </div>
                        ))}
                      </td>
                      <td className="font-mono-num text-xs">
                        {nonZeroVariances.length === 0 ? (
                          <span className="font-bold text-slate-700">مطابق لجميع العملات (0)</span>
                        ) : (
                          <div className="space-y-0.5">
                            {nonZeroVariances.map((ct) => (
                              <div
                                key={ct.currency}
                                className={`font-bold ${
                                  ct.variance < 0 ? 'text-red-700' : 'text-[#1D4ED8]'
                                }`}
                              >
                                {ct.variance < 0 ? 'عجز: ' : 'فائض: '}
                                {formatMoney(ct.variance, ct.currency)}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusTag label={s.reviewStatus} />
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          {canPrint && (
                            <button
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'settlement_report',
                                  title: `محضر التسوية اليومية ${s.settlementNumber}`,
                                  recordId: s.id,
                                })
                              }
                              title="طباعة المحضر"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#0F2744]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManageSettlements && s.reviewStatus === 'قيد المراجعة' && (
                            <button
                              type="button"
                              onClick={() => openEditSettlementModal(s)}
                              title="تعديل بيانات التسوية"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => void deleteSettlement(s.id)}
                              title="حذف التسوية"
                              className="p-1.5 rounded border border-slate-200 hover:bg-red-50 text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredSettlements.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={5}>إجمالي التسويات المعروضة ({filteredSettlements.length} تسوية)</td>
                  <td className="font-mono-num">
                    {enabledCurrencies
                      .map((cur) => {
                        const remitted = filteredSettlements.reduce(
                          (s, stl) => s + (stl.currencyTotals.find((c) => c.currency === cur)?.remittedAmount || 0),
                          0
                        );
                        return remitted !== 0 ? formatMoney(remitted, cur) : null;
                      })
                      .filter(Boolean)
                      .join(' | ') || '0'}
                  </td>
                  <td colSpan={3} className="font-mono-num">
                    {enabledCurrencies
                      .map((cur) => {
                        const variance = filteredSettlements.reduce(
                          (s, stl) => s + (stl.currencyTotals.find((c) => c.currency === cur)?.variance || 0),
                          0
                        );
                        return variance !== 0 ? `${cur}: ${formatMoney(variance, cur)}` : null;
                      })
                      .filter(Boolean)
                      .join(' | ') || 'مطابق (0)'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Selected Settlement Detail & Marib HQ Review Panel */}
      {selectedSettlement && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0F2744]" />
              <h2 className="font-display font-bold text-base text-[#0F2744]">
                تفصيل العملات ومطابقة المركز الرئيسي —{' '}
                <span className="font-mono-num">{selectedSettlement.settlementNumber}</span>
              </h2>
              {selectedSettlement.settlementAccountingEntryId && (
                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-bold">
                  قيد تسوية مرحل للمحاسبة
                </span>
              )}
              {violations.filter(
                (v) => v.referenceModule === 'settlements' && v.referenceId === selectedSettlement.id
              ).length > 0 && (
                <span className="px-2 py-0.5 rounded bg-red-100 border border-red-300 text-red-900 text-[11px] font-bold">
                  مخالفات: {violations.filter((v) => v.referenceModule === 'settlements' && v.referenceId === selectedSettlement.id).length}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(canManageViolations || canApproveSettlements || canManageSettlements) && (
                <button
                  type="button"
                  onClick={() => {
                    const negCt = selectedSettlement.currencyTotals.find((c) => c.variance < 0);
                    openViolationModal({
                      branchId: selectedSettlement.branchId,
                      staffName: selectedSettlement.preparedBy,
                      staffCategory: 'موظف',
                      category: 'مخالفة تسوية وعجز فرع',
                      severity: negCt ? 'خصم مالي' : 'إنذار كتابي',
                      title: negCt
                        ? `عجز تسوية يومية ${selectedSettlement.settlementNumber}`
                        : `ملاحظة تسوية يومية ${selectedSettlement.settlementNumber}`,
                      penaltyAmount: negCt ? Math.abs(negCt.variance) : 0,
                      currency: negCt?.currency || settings.defaultCurrency || 'YER_NEW',
                      referenceModule: 'settlements',
                      referenceId: selectedSettlement.id,
                      referenceLabel: `تسوية ${selectedSettlement.settlementNumber}`,
                    });
                  }}
                  className="px-3 py-1.5 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-red-900 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>رصد مخالفة عجز/تسوية</span>
                </button>
              )}
              {canPrint && (
                <>
                  <button
                    onClick={() => void handleExportWord()}
                    className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    تصدير Word
                  </button>
                  {selectedSettlement.settlementAccountingEntryId && (
                    <button
                      type="button"
                      onClick={() =>
                        setPrintRequest({
                          kind: 'voucher',
                          title: `قيد تسوية فرع ${selectedSettlement.settlementNumber}`,
                          recordId: selectedSettlement.settlementAccountingEntryId!,
                        })
                      }
                      className="px-3 py-1.5 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-[#1D4ED8] inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>طباعة قيد التسوية</span>
                    </button>
                  )}
                  <button
                    onClick={() =>
                      setPrintRequest({
                        kind: 'settlement_report',
                        title: `محضر التسوية اليومية ${selectedSettlement.settlementNumber}`,
                        recordId: selectedSettlement.id,
                      })
                    }
                    className="px-3 py-1.5 rounded bg-[#0F2744] text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة المحضر</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 3-Currency Bordered Breakdown Table */}
          <div className="overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>العملة</th>
                  <th>إيرادات التذاكر</th>
                  <th>إيرادات الطرود</th>
                  <th>مصروفات الفرع (−)</th>
                  <th>الصافي المستحق توريده</th>
                  <th>المورد فعلياً للصندوق/الحوالة</th>
                  <th>الفائض / العجز</th>
                </tr>
              </thead>
              <tbody>
                {selectedSettlement.currencyTotals.map((ct) => (
                  <tr key={ct.currency}>
                    <td className="font-bold text-[#0F2744]">
                      {CURRENCY_LABELS[ct.currency].name} ({ct.currency})
                    </td>
                    <td className="font-mono-num">{formatMoney(ct.ticketRevenue, ct.currency)}</td>
                    <td className="font-mono-num">{formatMoney(ct.parcelRevenue, ct.currency)}</td>
                    <td className="font-mono-num text-amber-800">
                      {formatMoney(ct.branchExpenses, ct.currency)}
                    </td>
                    <td className="font-mono-num font-bold">
                      {formatMoney(ct.expectedNet, ct.currency)}
                    </td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">
                      {formatMoney(ct.remittedAmount, ct.currency)}
                    </td>
                    <td
                      className={`font-mono-num font-bold ${
                        ct.variance < 0
                          ? 'text-red-700 bg-red-50'
                          : ct.variance > 0
                          ? 'text-[#1D4ED8] bg-blue-50'
                          : 'text-slate-700'
                      }`}
                    >
                      {ct.variance === 0
                        ? 'مطابق (0)'
                        : `${ct.variance < 0 ? 'عجز: ' : 'فائض: '}${formatMoney(ct.variance, ct.currency)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>إجمالي عملات محضر التسوية ({selectedSettlement.currencyTotals.length} عملات)</td>
                  <td className="font-mono-num">
                    {selectedSettlement.currencyTotals
                      .map((ct) => `${formatMoney(ct.expectedNet, ct.currency)}`)
                      .join(' · ')}
                  </td>
                  <td className="font-mono-num text-[#1D4ED8]">
                    {selectedSettlement.currencyTotals
                      .map((ct) => `${formatMoney(ct.remittedAmount, ct.currency)}`)
                      .join(' · ')}
                  </td>
                  <td className="font-mono-num">
                    {selectedSettlement.currencyTotals.every((ct) => ct.variance === 0)
                      ? 'مطابق لجميع العملات'
                      : selectedSettlement.currencyTotals
                          .filter((ct) => ct.variance !== 0)
                          .map((ct) => `${ct.variance < 0 ? 'عجز ' : 'فائض '}${formatMoney(ct.variance, ct.currency)}`)
                          .join(' · ')}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Itemized Operational Revenues & Expenses Supporting Audit Trail */}
          {selectedClosingDetail && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-display font-bold text-[#0F2744]">
                  تفاصيل الإيرادات والمصروفات المسجلة بالفرع في {selectedSettlement.date} ({selectedClosingDetail.lineItems.length} بند)
                </span>
                <span className="text-slate-500">
                  تذاكر · طرود مسبقة ومستلمة · سندات صرف وعهد
                </span>
              </div>
              {selectedClosingDetail.lineItems.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">
                  تم إدخال أرقام الإقفال يدوياً في محضر التسوية أعلاه ولا توجد حركات إلكترونية إضافية مسجلة في النظام لهذا اليوم.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>المصدر</th>
                        <th>المرجع</th>
                        <th>التصنيف</th>
                        <th>الطرف</th>
                        <th>البيان</th>
                        <th>إيراد (+)</th>
                        <th>مصروف / عهدة (−)</th>
                        <th>العملة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedClosingDetail.lineItems.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <StatusTag label={item.source} tone={item.direction === 'revenue' ? 'blue' : 'amber'} />
                          </td>
                          <td className="font-mono-num font-bold">{item.reference}</td>
                          <td className="text-xs">{item.category}</td>
                          <td className="font-semibold">{item.party}</td>
                          <td className="text-xs">{item.description}</td>
                          <td className="font-mono-num font-bold text-[#1D4ED8]">
                            {item.direction === 'revenue' ? formatMoney(item.amount, item.currency) : '—'}
                          </td>
                          <td className="font-mono-num font-bold text-red-700">
                            {item.direction === 'expense' ? formatMoney(item.amount, item.currency) : '—'}
                          </td>
                          <td className="font-mono-num font-bold">{item.currency}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      {enabledCurrencies
                        .filter((cur) => selectedClosingDetail.lineItems.some((i) => i.currency === cur))
                        .map((cur) => {
                          const rev = selectedClosingDetail.lineItems
                            .filter((i) => i.currency === cur && i.direction === 'revenue')
                            .reduce((s, i) => s + i.amount, 0);
                          const exp = selectedClosingDetail.lineItems
                            .filter((i) => i.currency === cur && i.direction === 'expense')
                            .reduce((s, i) => s + i.amount, 0);
                          return (
                            <tr key={`stl-li-tot-${cur}`}>
                              <td colSpan={5}>إجمالي حركات اليوم ({cur})</td>
                              <td className="font-mono-num text-[#1D4ED8]">{formatMoney(rev, cur)}</td>
                              <td className="font-mono-num text-red-700">{formatMoney(exp, cur)}</td>
                              <td className="font-mono-num">{formatMoney(rev - exp, cur)}</td>
                            </tr>
                          );
                        })}
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Marib HQ Approval Action Bar */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-bold text-[#0F2744]">حالة مراجعة مأرب: </span>
                <StatusTag label={selectedSettlement.reviewStatus} />
                {selectedSettlement.maribReviewNote && (
                  <span className="mr-2 text-slate-700">({selectedSettlement.maribReviewNote})</span>
                )}
              </div>
            </div>
            {canApproveSettlements ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="ملاحظة الإدارة العامة والمركز الرئيسي (اختياري عند الاعتماد، ومطلوب عند وجود فرق)..."
                  className="flex-1 h-9 rounded border border-slate-300 bg-white px-3 text-xs"
                />
                <button
                  onClick={() => void handleMaribReview('معتمد ومطابق')}
                  className="px-4 h-9 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>اعتماد ومطابقة المركز الرئيسي</span>
                </button>
                <button
                  onClick={() => void handleMaribReview('يوجد فرق للتسوية')}
                  className="px-4 h-9 rounded bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <AlertCircle className="w-4 h-4" />
                  <span>تسجيل فرق للمتابعة</span>
                </button>
              </div>
            ) : isAccountantReviewer ? (
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="ملاحظة المحاسب العام بعد مطابقة الصندوق والدفاتر (للعرض على الإدارة العليا)..."
                    className="flex-1 h-9 rounded border border-slate-300 bg-white px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleMaribReview('قيد المراجعة')}
                    className="px-4 h-9 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>توثيق فحص المحاسب ورفعها للاعتماد</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMaribReview('يوجد فرق للتسوية')}
                    className="px-4 h-9 rounded bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <AlertCircle className="w-4 h-4" />
                    <span>تصعيد فرق مالي للإدارة</span>
                  </button>
                </div>
                <div className="text-[11px] text-slate-600">
                  يفحص المحاسب العام المطابقة ويرفع التوصية أو الفروقات؛ بينما الاعتماد المالي الأعلى («معتمد ومطابق») محفوظ للإدارة العامة والمدير العام التزاماً بضوابط الفصل بين المهام.
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500">
                المراجعة المحاسبية والاعتماد المالي النهائي مخصصان للمحاسبة والإدارة العامة والمركز الرئيسي التزاماً بضوابط الفصل بين المهام.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Daily Settlement Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSettlement}
            className="bg-white border border-slate-300 rounded-xl max-w-3xl w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5 shrink-0">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  {editingSettlementId ? 'تعديل محضر التسوية اليومية' : 'إقفال التسوية اليومية للفرع / نقطة الاستلام'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="settlement_modal" variant="dark" />
                <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الفرع / النقطة</label>
                <select
                  value={formBranchId}
                  onChange={(e) => handleBranchOrDateChange(e.target.value, formDate)}
                  className="w-full h-9 rounded border border-slate-300 px-2"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تاريخ الإقفال</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => handleBranchOrDateChange(formBranchId, e.target.value)}
                  className="w-full h-9 rounded border border-slate-300 px-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">المُعِد</label>
                <input
                  type="text"
                  required
                  value={formPreparedBy}
                  onChange={(e) => setFormPreparedBy(e.target.value)}
                  className="w-full h-9 rounded border border-slate-300 px-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">رقم سند التوريد / الحوالة</label>
                <input
                  type="text"
                  required
                  value={formRemittanceRef}
                  onChange={(e) => setFormRemittanceRef(e.target.value)}
                  className="w-full h-9 rounded border border-slate-300 px-2 font-mono-num"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>إيراد التذاكر</th>
                    <th>إيراد الطرود</th>
                    <th>مصروفات الفرع</th>
                    <th>الصافي المفترض</th>
                    <th>المورد فعلياً</th>
                    <th>الفرق</th>
                  </tr>
                </thead>
                <tbody>
                  {formRows.map((row) => (
                    <tr key={row.currency}>
                      <td className="font-bold">{row.currency}</td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          value={row.ticketRevenue}
                          onChange={(e) =>
                            updateFormRow(row.currency, 'ticketRevenue', Number(e.target.value))
                          }
                          className="w-24 h-8 rounded border border-slate-300 px-1.5 font-mono-num"
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          value={row.parcelRevenue}
                          onChange={(e) =>
                            updateFormRow(row.currency, 'parcelRevenue', Number(e.target.value))
                          }
                          className="w-24 h-8 rounded border border-slate-300 px-1.5 font-mono-num"
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          value={row.branchExpenses}
                          onChange={(e) =>
                            updateFormRow(row.currency, 'branchExpenses', Number(e.target.value))
                          }
                          className="w-24 h-8 rounded border border-slate-300 px-1.5 font-mono-num"
                        />
                      </td>
                      <td className="font-mono-num font-bold">
                        {formatMoney(row.expectedNet, row.currency)}
                      </td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          value={row.remittedAmount}
                          onChange={(e) =>
                            updateFormRow(row.currency, 'remittedAmount', Number(e.target.value))
                          }
                          className="w-24 h-8 rounded border border-blue-400 bg-blue-50/40 px-1.5 font-mono-num font-bold"
                        />
                      </td>
                      <td
                        className={`font-mono-num font-bold ${
                          row.variance < 0 ? 'text-red-700' : row.variance > 0 ? 'text-[#1D4ED8]' : ''
                        }`}
                      >
                        {formatMoney(row.variance, row.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
              >
                حفظ وإرسال للمطابقة في مأرب
              </button>
            </div>
            </div>
          </form>
        </div>
      )}

      {/* Excel Import Modal */}
      <ExcelImportModal<DailySettlement>
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        title="استيراد التسويات اليومية للفروع من Excel"
        subtitle="ارفع كشف الإقفال اليومي للفرع من جهاز الكمبيوتر لحساب الصافي والفرق تلقائياً"
        templateFilename="نموذج-استيراد-التسويات-اليومية.xlsx"
        templateSheetName="التسويات اليومية"
        columns={[
          {key: 'settlementNumber', label: 'رقم التسوية', aliases: ['settlement'], example: 'STL-ADN-2026-301'},
          {key: 'branch', label: 'الفرع', aliases: ['الفرع / النقطة', 'اسم الفرع', 'branch'], required: true, example: branches[1]?.name || 'فرع عدن'},
          {key: 'date', label: 'التاريخ', aliases: ['تاريخ التسوية', 'date'], example: todayISO()},
          {key: 'preparedBy', label: 'المُعِد', aliases: ['اسم المسؤول', 'المسؤول', 'prepared by'], example: 'أحمد العولقي'},
          {key: 'remittanceReference', label: 'مرجع التوريد', aliases: ['سند التوريد', 'رقم الحوالة', 'reference'], example: 'TRN-8841'},
          {key: 'currency', label: 'العملة', aliases: ['currency'], example: settings.defaultCurrency || 'YER_NEW'},
          {key: 'ticketRevenue', label: 'إيراد التذاكر', aliases: ['التذاكر', 'tickets'], example: 250000},
          {key: 'parcelRevenue', label: 'إيراد الطرود', aliases: ['الطرود', 'parcels'], example: 85000},
          {key: 'branchExpenses', label: 'مصروفات الفرع', aliases: ['المصروفات', 'expenses'], example: 35000},
          {key: 'remittedAmount', label: 'المورد فعلياً', aliases: ['المورد', 'remitted'], required: true, example: 300000},
          {key: 'reviewStatus', label: 'حالة المطابقة', aliases: ['الحالة', 'status'], example: 'قيد المراجعة'},
        ] satisfies ExcelColumnDef[]}
        previewHeaders={['رقم التسوية', 'التاريخ', 'الفرع', 'العملة', 'الصافي المفترض', 'المورد', 'الفرق']}
        renderPreviewCells={(s) => {
          const row = s.currencyTotals[0];
          return [
            s.settlementNumber,
            s.date,
            branches.find((b) => b.id === s.branchId)?.name || s.branchId,
            row?.currency || 'YER_NEW',
            formatMoney(row?.expectedNet || 0, row?.currency || 'YER_NEW'),
            formatMoney(row?.remittedAmount || 0, row?.currency || 'YER_NEW'),
            formatMoney(row?.variance || 0, row?.currency || 'YER_NEW'),
          ];
        }}
        parseRow={(cells, rowIndex) => {
          const br = resolveBranchByInput(cells.branch, branches, scope);
          if (!br) return {errors: ['الفرع غير محدد أو غير معروف']};

          const cur = parseCurrencyCode(cells.currency, settings.defaultCurrency || 'YER_NEW', enabledCurrencies);
          const ticketRevenue = Math.max(0, parseExcelNumber(cells.ticketRevenue, 0));
          const parcelRevenue = Math.max(0, parseExcelNumber(cells.parcelRevenue, 0));
          const branchExpenses = Math.max(0, parseExcelNumber(cells.branchExpenses, 0));
          const expectedNet = ticketRevenue + parcelRevenue - branchExpenses;
          const remittedAmount =
            cells.remittedAmount !== '' && cells.remittedAmount !== undefined
              ? parseExcelNumber(cells.remittedAmount, expectedNet)
              : expectedNet;
          const variance = remittedAmount - expectedNet;

          const rawStatus = normalizeExcelString(cells.reviewStatus) as SettlementReviewStatus;
          const reviewStatus: SettlementReviewStatus = (
            ['قيد المراجعة', 'معتمد ومطابق', 'يوجد فرق للتسوية'] as SettlementReviewStatus[]
          ).includes(rawStatus)
            ? rawStatus
            : variance !== 0
            ? 'يوجد فرق للتسوية'
            : 'قيد المراجعة';

          const nowIso = new Date().toISOString();
          const prefix = br.code.split('-')[0] || 'BR';
          return {
            errors: [],
            record: {
              id: generateId('STL'),
              settlementNumber:
                normalizeExcelString(cells.settlementNumber) ||
                `STL-${prefix}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}-${rowIndex}`,
              branchId: br.id,
              date: parseExcelDateISO(cells.date),
              preparedBy: normalizeExcelString(cells.preparedBy) || br.managerName || 'مسؤول الفرع',
              remittanceReference: normalizeExcelString(cells.remittanceReference) || `TRN-${Date.now().toString().slice(-4)}`,
              currencyTotals: [
                {
                  currency: cur,
                  ticketRevenue,
                  parcelRevenue,
                  branchExpenses,
                  expectedNet,
                  remittedAmount,
                  variance,
                },
              ],
              reviewStatus,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          };
        }}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveSettlement(rec, true);
          }
          if (records[0]) setSelectedId(records[0].id);
          notify(`تم استيراد ${records.length} تسوية يومية بنجاح من ملف Excel`);
        }}
      />
    </div>
  );
};
