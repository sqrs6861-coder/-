import React, {useMemo, useState} from 'react';
import {CheckSquare, Edit3, Plus, Printer, ShieldAlert, Trash2, Upload, Wallet, X} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {CurrencyCode, CustodyItem, CustodyItemType, DriverCustody} from '../types/erp';
import {CURRENCIES} from '../utils/closingCalculations';
import {
  normalizeExcelString,
  normalizeHeaderText,
  parseCurrencyCode,
  parseExcelDateISO,
  parseExcelNumber,
  resolveBranchByInput,
} from '../utils/excelImporter';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {computeCustodySummary, CURRENCY_LABELS, formatDateAr, formatMoney, generateId, getExchangeRateToBaseYer, todayISO} from '../utils/formatters';
import {convertToYer} from '../utils/reportsCalculations';
import {ExcelImportModal} from './ExcelImportModal';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

export const CustodyView: React.FC = () => {
  const {
    branches,
    trips,
    custodies,
    violations,
    exchangeRates,
    settings,
    enabledCurrencies,
    hasPermission,
    saveCustody,
    ensureCustodyDisbursementVoucher,
    closeAndPostCustody,
    deleteCustody,
    openViolationModal,
    setPrintRequest,
    notify,
  } = useErp();

  const canManageCustody = hasPermission('manage_custody');
  const canManageViolations = hasPermission('manage_violations');
  const canCloseCustody = hasPermission('close_custody');
  const canDelete = hasPermission('delete_records');
  const canPrint = hasPermission('export_print');

  const scope = settings.activeBranchId;
  const [selectedId, setSelectedId] = useState<string>(custodies[0]?.id || '');
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [editingCustodyId, setEditingCustodyId] = useState<string | null>(null);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [custodyImportOpen, setCustodyImportOpen] = useState(false);
  const [itemsImportOpen, setItemsImportOpen] = useState(false);

  const [newForm, setNewForm] = useState({
    tripId: trips[0]?.id || '',
    branchId: scope !== 'ALL' ? scope : branches[0]?.id || 'br-mrb-hq',
    driverName: '',
    driverPhone: '',
    openingAdvance: 50000,
    currency: (settings.defaultCurrency || 'YER_NEW') as CurrencyCode,
    notes: '',
    autoVoucher: true,
  });

  const [itemForm, setItemForm] = useState({
    type: 'مصروف_طريق' as CustodyItemType,
    category: 'وقود / ديزل',
    description: '',
    amount: 0,
    receiptRef: '',
    date: todayISO(),
  });

  const filteredCustodies = useMemo(
    () => (scope === 'ALL' ? custodies : custodies.filter((c) => c.branchId === scope)),
    [custodies, scope]
  );

  const selectedCustody = useMemo(
    () => custodies.find((c) => c.id === selectedId) || filteredCustodies[0] || null,
    [custodies, selectedId, filteredCustodies]
  );

  const openNewCustody = () => {
    setEditingCustodyId(null);
    const trip = trips[0];
    const brId = scope !== 'ALL' ? scope : branches[0]?.id || 'br-mrb-hq';
    setNewForm({
      tripId: trip?.id || '',
      branchId: brId,
      driverName: trip?.driverName || '',
      driverPhone: trip?.driverPhone || '',
      openingAdvance: 50000,
      currency: trip?.currency || settings.defaultCurrency || 'YER_NEW',
      notes: '',
      autoVoucher: true,
    });
    setNewModalOpen(true);
  };

  const openEditCustody = (c: DriverCustody) => {
    setEditingCustodyId(c.id);
    setNewForm({
      tripId: c.tripId || '',
      branchId: c.branchId,
      driverName: c.driverName,
      driverPhone: c.driverPhone || '',
      openingAdvance: c.openingAdvance,
      currency: c.currency,
      notes: c.notes || '',
      autoVoucher: Boolean(c.disbursementAccountingEntryId || c.disbursementVoucherNumber || c.openingAdvance > 0),
    });
    setNewModalOpen(true);
  };

  const submitNewCustody = async (printVoucherAfter: boolean) => {
    if (!newForm.driverName.trim()) {
      notify('يرجى إدخال اسم السائق', 'warning');
      return;
    }
    const rate = getExchangeRateToBaseYer(newForm.currency, exchangeRates);
    const nowIso = new Date().toISOString();
    const existing = editingCustodyId ? custodies.find((c) => c.id === editingCustodyId) : undefined;
    const items = existing?.items || [];
    const openingAdv = Number(newForm.openingAdvance) || 0;
    const summary = computeCustodySummary({openingAdvance: openingAdv, items});

    const record: DriverCustody = {
      ...(existing || {}),
      id: existing?.id || generateId('CST'),
      custodyNumber:
        existing?.custodyNumber || `CST-${new Date().getFullYear()}-${Math.floor(300 + Math.random() * 699)}`,
      tripId: newForm.tripId || undefined,
      branchId: newForm.branchId,
      driverId: existing?.driverId || `drv-${Date.now().toString().slice(-4)}`,
      driverName: newForm.driverName.trim(),
      driverPhone: newForm.driverPhone.trim(),
      currency: newForm.currency,
      exchangeRateToYer: rate,
      openingAdvance: openingAdv,
      collectedAmount: summary.collectedAmount,
      approvedExpenses: summary.approvedExpenses,
      netBalance: summary.netBalance,
      status: existing?.status || 'مفتوحة',
      items,
      openedAt: existing?.openedAt || nowIso,
      settledPostedToLedger: existing?.settledPostedToLedger ?? false,
      notes: newForm.notes,
      updatedAt: nowIso,
    };

    const res = await saveCustody(record, newForm.autoVoucher || printVoucherAfter);
    setSelectedId(res.custody.id);
    setEditingCustodyId(null);
    setNewModalOpen(false);
    if (printVoucherAfter && canPrint) {
      const entry =
        res.disbursementEntry || (await ensureCustodyDisbursementVoucher(res.custody.id));
      if (entry) {
        setPrintRequest({
          kind: 'voucher',
          title: `سند صرف عهدة ${entry.voucherNumber}`,
          recordId: entry.id,
        });
      }
    }
  };

  const handleCreateCustody = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitNewCustody(false);
  };

  const handlePrintCustodyDisbursementVoucher = async (custody: DriverCustody) => {
    const entry = await ensureCustodyDisbursementVoucher(custody.id);
    if (entry) {
      setPrintRequest({
        kind: 'voucher',
        title: `سند صرف عهدة ${entry.voucherNumber}`,
        recordId: entry.id,
      });
    } else {
      notify('قيمة العهدة الافتتاحية تساوي صفراً — لا يوجد مبلغ لصرف سند', 'warning');
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustody) return;
    if (Number(itemForm.amount) <= 0 || !itemForm.description.trim()) {
      notify('يرجى إدخال البيان والمبلغ بشكل صحيح', 'warning');
      return;
    }
    const newItem: CustodyItem = {
      id: generateId('CI'),
      type: itemForm.type,
      category: itemForm.category,
      description: itemForm.description.trim(),
      amount: Number(itemForm.amount),
      currency: selectedCustody.currency,
      receiptRef: itemForm.receiptRef.trim(),
      date: itemForm.date,
    };
    const nextItems = [...selectedCustody.items, newItem];
    const summary = computeCustodySummary({
      openingAdvance: selectedCustody.openingAdvance,
      items: nextItems,
    });
    await saveCustody({
      ...selectedCustody,
      items: nextItems,
      ...summary,
      status: selectedCustody.status === 'مفتوحة' ? 'قيد التسوية' : selectedCustody.status,
    });
    setItemModalOpen(false);
    setItemForm({
      type: 'مصروف_طريق',
      category: 'وقود / ديزل',
      description: '',
      amount: 0,
      receiptRef: '',
      date: todayISO(),
    });
  };

  const handleRemoveItem = async (custody: DriverCustody, itemId: string) => {
    if (custody.settledPostedToLedger) return;
    const nextItems = custody.items.filter((i) => i.id !== itemId);
    const summary = computeCustodySummary({openingAdvance: custody.openingAdvance, items: nextItems});
    await saveCustody({...custody, items: nextItems, ...summary});
  };

  const handleExportExcel = async () => {
    try {
      const totalRows: Array<Array<string | number>> = CURRENCIES.filter((cur) =>
        filteredCustodies.some((c) => c.currency === cur)
      ).map((cur) => {
        const list = filteredCustodies.filter((c) => c.currency === cur);
        return [
          `الإجمالي (${cur})`,
          `${list.length} عهدة`,
          '',
          cur,
          list.reduce((s, c) => s + c.openingAdvance, 0),
          list.reduce((s, c) => s + c.collectedAmount, 0),
          list.reduce((s, c) => s + c.approvedExpenses, 0),
          list.reduce((s, c) => s + c.netBalance, 0),
          '',
        ];
      });
      if (totalRows.length > 1) {
        totalRows.push([
          'الإجمالي الموحد (YER)',
          `${filteredCustodies.length} عهدة`,
          '',
          'YER',
          filteredCustodies.reduce((s, c) => s + convertToYer(c.openingAdvance, c.currency, exchangeRates), 0),
          filteredCustodies.reduce((s, c) => s + convertToYer(c.collectedAmount, c.currency, exchangeRates), 0),
          filteredCustodies.reduce((s, c) => s + convertToYer(c.approvedExpenses, c.currency, exchangeRates), 0),
          filteredCustodies.reduce((s, c) => s + convertToYer(c.netBalance, c.currency, exchangeRates), 0),
          '',
        ]);
      }

      await exportTableToExcelRTL(
        'كشف-عهد-السائقين-سليم-للنقل.xlsx',
        'عهد السائقين',
        ['رقم العهدة', 'السائق', 'الفرع', 'العملة', 'العهدة الافتتاحية', 'المحصلات', 'المصروفات المعتمدة', 'صافي الذمة/المتبقي', 'الحالة'],
        filteredCustodies.map((c) => [
          c.custodyNumber,
          c.driverName,
          branches.find((b) => b.id === c.branchId)?.name || '',
          c.currency,
          c.openingAdvance,
          c.collectedAmount,
          c.approvedExpenses,
          c.netBalance,
          c.status,
        ]),
        {totalRows}
      );
      notify('تم تصدير جدول عهد السائقين إلى Excel');
    } catch {
      notify('تعذر تصدير ملف Excel', 'error');
    }
  };

  const handleExportWord = async () => {
    if (!selectedCustody) return;
    try {
      const colSum = selectedCustody.items
        .filter((i) => i.type === 'تحصيل_نقدي')
        .reduce((s, i) => s + i.amount, 0);
      const expSum = selectedCustody.items
        .filter((i) => i.type !== 'تحصيل_نقدي')
        .reduce((s, i) => s + i.amount, 0);
      await exportReportToWordRTL(
        `كشف-عهدة-${selectedCustody.custodyNumber}.docx`,
        `كشف تصفية عهدة السائق رقم ${selectedCustody.custodyNumber}`,
        `السائق: ${selectedCustody.driverName} | العملة: ${selectedCustody.currency} | الحالة: ${selectedCustody.status}`,
        ['التاريخ', 'النوع', 'البند', 'البيان', 'رقم المستند', 'المبلغ'],
        selectedCustody.items.map((i) => [
          i.date,
          i.type === 'تحصيل_نقدي' ? 'تحصيل' : 'مصروف طريق',
          i.category,
          i.description,
          i.receiptRef || '—',
          formatMoney(i.amount, i.currency),
        ]),
        [
          `العهدة الافتتاحية: ${formatMoney(selectedCustody.openingAdvance, selectedCustody.currency)}`,
          `إجمالي المحصلات: ${formatMoney(selectedCustody.collectedAmount, selectedCustody.currency)}`,
          `إجمالي المصروفات المعتمدة: ${formatMoney(selectedCustody.approvedExpenses, selectedCustody.currency)}`,
          `صافي الذمة / المتبقي = (العهدة + المحصلات) - المصروفات = ${formatMoney(selectedCustody.netBalance, selectedCustody.currency)}`,
        ],
        {
          totalRows: [
            [
              'الإجمالي',
              `${selectedCustody.items.length} بند`,
              `محصل (+): ${formatMoney(colSum, selectedCustody.currency)}`,
              `مصروف (−): ${formatMoney(expSum, selectedCustody.currency)}`,
              'الصافي:',
              formatMoney(selectedCustody.netBalance, selectedCustody.currency),
            ],
          ],
        }
      );
      notify('تم تصدير كشف العهدة بصيغة Word');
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
            إدارة عهد السائقين وتصفية مصروفات الرحلات
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            المعادلة المحاسبية المعتمدة: (العهدة + المحصلات) − المصروفات المعتمدة = صافي الذمة / المتبقي.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="custody" label="تعليمات الخطوات" />
          {canPrint && (
            <>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'custody_sheet',
                    title: 'نموذج سند وكشف عهدة سائق فارغ',
                  })
                }
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>نموذج عهدة فارغ</span>
              </button>
              <button
                type="button"
                disabled={filteredCustodies.length === 0}
                onClick={() =>
                  setPrintRequest({
                    kind: 'batch_print',
                    batchPrintType: 'custodies',
                    recordIds: filteredCustodies.map((c) => c.id),
                    title: `طباعة جميع عهد السائقين (${filteredCustodies.length})`,
                  })
                }
                className="px-3 py-2 rounded-md border border-[#0F2744] bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كل العهد ({filteredCustodies.length})</span>
              </button>
              <button
                onClick={() => void handleExportExcel()}
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                تصدير Excel
              </button>
            </>
          )}
          {canManageCustody && (
            <>
              <button
                type="button"
                onClick={() => setCustodyImportOpen(true)}
                className="px-3 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>استيراد عهد (Excel)</span>
              </button>
              <button
                onClick={openNewCustody}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>فتح عهدة سائق جديدة</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Custodies Bordered List */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>رقم العهدة</th>
                <th>السائق</th>
                <th>الرحلة المرتبطة</th>
                <th>مبلغ العهدة</th>
                <th>المحصلات (+)</th>
                <th>المصروفات (−)</th>
                <th>صافي الذمة / المتبقي</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustodies.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-slate-500">
                    لا توجد عهد مسجلة — افتح عهدة جديدة للسائق قبل انطلاق الرحلة.
                  </td>
                </tr>
              ) : (
                filteredCustodies.map((c) => {
                  const trip = trips.find((t) => t.id === c.tripId);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`cursor-pointer ${selectedCustody?.id === c.id ? '!bg-blue-50/80' : ''}`}
                    >
                      <td className="font-mono-num">
                        <div className="font-bold text-[#0F2744]">{c.custodyNumber}</div>
                        {c.disbursementVoucherNumber && (
                          <div className="text-[10px] text-[#1D4ED8] font-semibold">
                            سند صرف: {c.disbursementVoucherNumber}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="font-semibold">{c.driverName}</div>
                        <div className="font-mono-num text-[11px] text-slate-500">{c.driverPhone}</div>
                      </td>
                      <td className="text-xs">
                        {trip ? `${trip.tripNumber} (${trip.routeLabel})` : 'عهدة عامة'}
                      </td>
                      <td className="font-mono-num font-semibold">
                        {formatMoney(c.openingAdvance, c.currency)}
                      </td>
                      <td className="font-mono-num text-blue-800 font-semibold">
                        {formatMoney(c.collectedAmount, c.currency)}
                      </td>
                      <td className="font-mono-num text-amber-800 font-semibold">
                        {formatMoney(c.approvedExpenses, c.currency)}
                      </td>
                      <td
                        className={`font-mono-num font-bold ${
                          c.netBalance < 0 ? 'text-red-700' : 'text-[#0F2744]'
                        }`}
                      >
                        {formatMoney(c.netBalance, c.currency)}
                      </td>
                      <td>
                        <StatusTag label={c.status} />
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          {canPrint && c.openingAdvance > 0 && (
                            <button
                              type="button"
                              onClick={() => void handlePrintCustodyDisbursementVoucher(c)}
                              title="طباعة سند صرف العهدة"
                              className="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] text-[10px] font-bold whitespace-nowrap"
                            >
                              سند الصرف
                            </button>
                          )}
                          {canPrint && (
                            <button
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'custody_sheet',
                                  title: `كشف عهدة سائق ${c.custodyNumber}`,
                                  recordId: c.id,
                                })
                              }
                              title="طباعة كشف العهدة"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#0F2744]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManageCustody && !c.settledPostedToLedger && (
                            <button
                              type="button"
                              onClick={() => openEditCustody(c)}
                              title="تعديل بيانات العهدة"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => void deleteCustody(c.id)}
                              title="حذف العهدة"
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
            {filteredCustodies.length > 0 && (
              <tfoot>
                {enabledCurrencies
                  .filter((cur) => filteredCustodies.some((c) => c.currency === cur))
                  .map((cur) => {
                    const list = filteredCustodies.filter((c) => c.currency === cur);
                    return (
                      <tr key={`cst-tot-${cur}`}>
                        <td colSpan={3}>إجمالي العهد ({cur} — {list.length})</td>
                        <td className="font-mono-num">
                          {formatMoney(list.reduce((s, c) => s + c.openingAdvance, 0), cur)}
                        </td>
                        <td className="font-mono-num text-[#1D4ED8]">
                          {formatMoney(list.reduce((s, c) => s + c.collectedAmount, 0), cur)}
                        </td>
                        <td className="font-mono-num text-amber-800">
                          {formatMoney(list.reduce((s, c) => s + c.approvedExpenses, 0), cur)}
                        </td>
                        <td className="font-mono-num font-bold">
                          {formatMoney(list.reduce((s, c) => s + c.netBalance, 0), cur)}
                        </td>
                        <td colSpan={2}>{cur}</td>
                      </tr>
                    );
                  })}
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Selected Custody Detailed Breakdown & Settlement */}
      {selectedCustody && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#0F2744]" />
              <h2 className="font-display font-bold text-base text-[#0F2744]">
                تفاصيل وبنود العهدة: <span className="font-mono-num">{selectedCustody.custodyNumber}</span> — {selectedCustody.driverName}
              </h2>
              {selectedCustody.disbursementVoucherNumber && (
                <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#1D4ED8] text-[11px] font-mono-num font-bold">
                  سند صرف: {selectedCustody.disbursementVoucherNumber}
                </span>
              )}
              {violations.filter(
                (v) => v.referenceModule === 'custody' && v.referenceId === selectedCustody.id
              ).length > 0 && (
                <span className="px-2 py-0.5 rounded bg-red-100 border border-red-300 text-red-900 text-[11px] font-bold">
                  مخالفات: {violations.filter((v) => v.referenceModule === 'custody' && v.referenceId === selectedCustody.id).length}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(canManageViolations || canManageCustody) && (
                <button
                  type="button"
                  onClick={() =>
                    openViolationModal({
                      branchId: selectedCustody.branchId,
                      staffId: selectedCustody.driverId,
                      staffName: selectedCustody.driverName,
                      staffCategory: 'سائق',
                      category: 'مخالفة عهدة مالية',
                      title: `مخالفة تصفية أو فواتير عهدة ${selectedCustody.custodyNumber}`,
                      referenceModule: 'custody',
                      referenceId: selectedCustody.id,
                      referenceLabel: `عهدة ${selectedCustody.custodyNumber}`,
                      currency: selectedCustody.currency,
                    })
                  }
                  className="px-3 py-1.5 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-red-900 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>رصد مخالفة عهدة</span>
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
                  {selectedCustody.openingAdvance > 0 && (
                    <button
                      type="button"
                      onClick={() => void handlePrintCustodyDisbursementVoucher(selectedCustody)}
                      className="px-3 py-1.5 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-[#1D4ED8] inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>طباعة سند صرف عهدة</span>
                    </button>
                  )}
                  <button
                    onClick={() =>
                      setPrintRequest({
                        kind: 'custody_sheet',
                        title: `كشف عهدة ${selectedCustody.custodyNumber}`,
                        recordId: selectedCustody.id,
                      })
                    }
                    className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة كشف العهدة</span>
                  </button>
                </>
              )}
              {!selectedCustody.settledPostedToLedger && canManageCustody && (
                <>
                  <button
                    type="button"
                    onClick={() => setItemsImportOpen(true)}
                    className="px-3 py-1.5 rounded border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span>استيراد بنود (Excel)</span>
                  </button>
                  <button
                    onClick={() => setItemModalOpen(true)}
                    className="px-3 py-1.5 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة مصروف / تحصيل</span>
                  </button>
                </>
              )}
              {!selectedCustody.settledPostedToLedger && canCloseCustody && (
                <button
                  onClick={() => void closeAndPostCustody(selectedCustody.id)}
                  className="px-3 py-1.5 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>إغلاق العهدة وترحيل الفروقات</span>
                </button>
              )}
            </div>
          </div>

          {/* Formula Summary Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div>
              <div className="text-xs text-slate-500">1. العهدة المسلمة</div>
              <div className="font-mono-num font-bold text-base text-[#0F2744] mt-0.5">
                {formatMoney(selectedCustody.openingAdvance, selectedCustody.currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">2. إجمالي المحصلات (+)</div>
              <div className="font-mono-num font-bold text-base text-[#1D4ED8] mt-0.5">
                {formatMoney(selectedCustody.collectedAmount, selectedCustody.currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">3. المصروفات المعتمدة (−)</div>
              <div className="font-mono-num font-bold text-base text-amber-800 mt-0.5">
                {formatMoney(selectedCustody.approvedExpenses, selectedCustody.currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">4. صافي الذمة / المتبقي</div>
              <div
                className={`font-mono-num font-bold text-base mt-0.5 ${
                  selectedCustody.netBalance < 0 ? 'text-red-700' : 'text-[#0F2744]'
                }`}
              >
                {formatMoney(selectedCustody.netBalance, selectedCustody.currency)}
              </div>
              <div className="text-[11px] text-slate-500">
                {selectedCustody.netBalance >= 0 ? 'مبلغ متبقي بذمة السائق للصندوق' : 'مبلغ مستحق للسائق'}
              </div>
            </div>
          </div>

          {/* Custody Items Bordered Table */}
          <div className="overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>النوع</th>
                  <th>التصنيف</th>
                  <th>البيان التفصيلي</th>
                  <th>مرجع المستند / الفاتورة</th>
                  <th>المبلغ</th>
                  <th>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {selectedCustody.items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-6 text-slate-500">
                      لا توجد مصروفات أو محصلات مسجلة ضمن هذه العهدة بعد.
                    </td>
                  </tr>
                ) : (
                  selectedCustody.items.map((item) => (
                    <tr key={item.id}>
                      <td className="font-mono-num">{formatDateAr(item.date)}</td>
                      <td>
                        <StatusTag
                          label={item.type === 'تحصيل_نقدي' ? 'سند قبض' : 'سند صرف'}
                          tone={item.type === 'تحصيل_نقدي' ? 'blue' : 'amber'}
                        />
                      </td>
                      <td className="font-semibold">{item.category}</td>
                      <td>{item.description}</td>
                      <td className="font-mono-num">{item.receiptRef || '—'}</td>
                      <td className="font-mono-num font-bold">
                        {formatMoney(item.amount, item.currency)}
                      </td>
                      <td>
                        {!selectedCustody.settledPostedToLedger ? (
                          canManageCustody && (
                            <button
                              onClick={() => void handleRemoveItem(selectedCustody, item.id)}
                              className="p-1 rounded border border-slate-200 hover:bg-red-50 text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        ) : (
                          <span className="text-xs text-slate-400">مرحل</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {selectedCustody.items.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={5}>
                      إجمالي بنود العهدة ({selectedCustody.items.length} بند) —{' '}
                      تحصيل +{formatMoney(selectedCustody.collectedAmount, selectedCustody.currency)} |
                      مصروف −{formatMoney(selectedCustody.approvedExpenses, selectedCustody.currency)}
                    </td>
                    <td colSpan={2} className="font-mono-num font-bold">
                      الصافي المتبقي: {formatMoney(selectedCustody.netBalance, selectedCustody.currency)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* New Custody Modal */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustody}
            className="bg-white border border-slate-300 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  {editingCustodyId ? 'تعديل بيانات العهدة المالية' : 'فتح عهدة مالية لسائق'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="custody_modal" variant="dark" />
                <button type="button" onClick={() => setNewModalOpen(false)} className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الفرع الصارف للعهدة</label>
                <select
                  value={newForm.branchId}
                  onChange={(e) => setNewForm({...newForm, branchId: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الرحلة (اختياري)</label>
                <select
                  value={newForm.tripId}
                  onChange={(e) => {
                    const tr = trips.find((t) => t.id === e.target.value);
                    setNewForm({
                      ...newForm,
                      tripId: e.target.value,
                      branchId: tr ? (scope !== 'ALL' ? scope : tr.originBranchId) : newForm.branchId,
                      currency: tr?.currency || newForm.currency,
                      driverName: tr?.driverName || newForm.driverName,
                      driverPhone: tr?.driverPhone || newForm.driverPhone,
                    });
                  }}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  <option value="">عهدة عامة غير مرتبطة برحلة</option>
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.tripNumber} — {t.driverName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">اسم السائق</label>
                <input
                  type="text"
                  required
                  value={newForm.driverName}
                  onChange={(e) => setNewForm({...newForm, driverName: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">هاتف السائق</label>
                <input
                  type="text"
                  value={newForm.driverPhone}
                  onChange={(e) => setNewForm({...newForm, driverPhone: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">مبلغ العهدة الافتتاحي</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={newForm.openingAdvance}
                  onChange={(e) => setNewForm({...newForm, openingAdvance: Number(e.target.value)})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">العملة</label>
                <select
                  value={newForm.currency}
                  onChange={(e) => setNewForm({...newForm, currency: e.target.value as CurrencyCode})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {(enabledCurrencies.includes(newForm.currency)
                    ? enabledCurrencies
                    : [...enabledCurrencies, newForm.currency]
                  ).map((cur) => (
                    <option key={cur} value={cur}>
                      {CURRENCY_LABELS[cur].name} ({cur})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">ملاحظات العهدة</label>
                <input
                  type="text"
                  value={newForm.notes}
                  onChange={(e) => setNewForm({...newForm, notes: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div className="sm:col-span-2 flex items-center gap-2">
                <input
                  id="auto-cst-voucher"
                  type="checkbox"
                  checked={newForm.autoVoucher}
                  onChange={(e) => setNewForm({...newForm, autoVoucher: e.target.checked})}
                />
                <label htmlFor="auto-cst-voucher" className="text-xs font-medium text-slate-700">
                  ترحيل قيد صرف عهدة آلي على حساب السائق
                </label>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
              >
                {editingCustodyId ? 'حفظ تعديلات العهدة' : 'فتح وحفظ العهدة'}
              </button>
              {canPrint && (
                <button
                  type="button"
                  onClick={() => void submitNewCustody(true)}
                  className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>فتح وطباعة سند الصرف</span>
                </button>
              )}
            </div>
            </div>
          </form>
        </div>
      )}

      {/* Add Expense/Collection Item Modal */}
      {itemModalOpen && selectedCustody && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddItem}
            className="bg-white border border-slate-300 rounded-xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <h3 className="font-display font-bold text-base">
                إضافة حركة لعهدة {selectedCustody.custodyNumber}
              </h3>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="custody_item_modal" variant="dark" />
                <button type="button" onClick={() => setItemModalOpen(false)} className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4">
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">نوع الحركة</label>
                <select
                  value={itemForm.type}
                  onChange={(e) => {
                    const t = e.target.value as CustodyItemType;
                    setItemForm({
                      ...itemForm,
                      type: t,
                      category: t === 'تحصيل_نقدي' ? 'تحصيل طرود' : 'وقود / ديزل',
                    });
                  }}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  <option value="مصروف_طريق">مصروف طريق / تشغيل (−)</option>
                  <option value="تحصيل_نقدي">تحصيل طرود / تذاكر (+)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">التصنيف</label>
                <input
                  type="text"
                  required
                  value={itemForm.category}
                  onChange={(e) => setItemForm({...itemForm, category: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">البيان التفصيلي</label>
                <input
                  type="text"
                  required
                  value={itemForm.description}
                  onChange={(e) => setItemForm({...itemForm, description: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    المبلغ ({selectedCustody.currency})
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    required
                    value={itemForm.amount}
                    onChange={(e) => setItemForm({...itemForm, amount: Number(e.target.value)})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم السند / الفاتورة</label>
                  <input
                    type="text"
                    value={itemForm.receiptRef}
                    onChange={(e) => setItemForm({...itemForm, receiptRef: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">التاريخ</label>
                <input
                  type="date"
                  value={itemForm.date}
                  onChange={(e) => setItemForm({...itemForm, date: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
              >
                إضافة البند
              </button>
            </div>
            </div>
          </form>
        </div>
      )}

      <ExcelImportModal<DriverCustody>
        isOpen={custodyImportOpen}
        onClose={() => setCustodyImportOpen(false)}
        title="استيراد عهد السائقين من Excel"
        subtitle="ارفع جدول العهد النقدية للسائقين من جهاز الكمبيوتر لاستيرادها وتجهيزها للتصفية"
        templateFilename={`نموذج-استيراد-العهد-${todayISO()}.xlsx`}
        templateSheetName="عهد السائقين"
        columns={[
          {key: 'custodyNumber', label: 'رقم العهدة', example: 'CST-2026-401'},
          {key: 'driverName', label: 'اسم السائق', aliases: ['السائق'], required: true, example: 'علي صالح الحداد'},
          {key: 'driverPhone', label: 'هاتف السائق', aliases: ['الهاتف'], example: '777555111'},
          {key: 'branch', label: 'الفرع', aliases: ['الفرع الصارف'], example: 'مأرب'},
          {key: 'tripNumber', label: 'رقم الرحلة', example: trips[0]?.tripNumber || ''},
          {key: 'openingAdvance', label: 'العهدة المسلمة', aliases: ['العهدة الافتتاحية', 'المبلغ'], required: true, example: 50000},
          {key: 'currency', label: 'العملة', example: settings.defaultCurrency || 'YER_NEW'},
          {key: 'date', label: 'التاريخ', aliases: ['تاريخ الفتح'], example: todayISO()},
          {key: 'notes', label: 'ملاحظات', example: 'عهدة مصاريف طريق'},
        ]}
        parseRow={(cells, rowIndex) => {
          const driverName = normalizeExcelString(cells.driverName);
          const openingAdvance = parseExcelNumber(cells.openingAdvance, 0);
          const errors: string[] = [];
          if (!driverName) errors.push('اسم السائق مطلوب');
          if (openingAdvance < 0) errors.push('قيمة العهدة غير صالحة');
          const br = resolveBranchByInput(cells.branch, branches, scope !== 'ALL' ? scope : branches[0]?.id);
          const cur = parseCurrencyCode(cells.currency, settings.defaultCurrency || 'YER_NEW', enabledCurrencies);
          const rate = getExchangeRateToBaseYer(cur, exchangeRates);
          const dateISO = parseExcelDateISO(cells.date, todayISO());
          const nowIso = `${dateISO}T09:00:00.000Z`;
          const tripInput = normalizeExcelString(cells.tripNumber);
          const matchedTrip = tripInput
            ? trips.find((t) => normalizeHeaderText(t.tripNumber) === normalizeHeaderText(tripInput))
            : undefined;
          return {
            errors,
            record: {
              id: generateId('CST'),
              custodyNumber:
                normalizeExcelString(cells.custodyNumber).toUpperCase() ||
                `CST-${new Date().getFullYear()}-${100 + rowIndex}`,
              tripId: matchedTrip?.id,
              branchId: br?.id || branches[0]?.id || 'br-mrb-hq',
              driverId: `drv-${rowIndex}-${Date.now().toString().slice(-3)}`,
              driverName,
              driverPhone: normalizeExcelString(cells.driverPhone),
              currency: cur,
              exchangeRateToYer: rate,
              openingAdvance,
              collectedAmount: 0,
              approvedExpenses: 0,
              netBalance: openingAdvance,
              status: 'مفتوحة',
              items: [],
              openedAt: nowIso,
              settledPostedToLedger: false,
              notes: normalizeExcelString(cells.notes),
              updatedAt: nowIso,
            },
          };
        }}
        previewHeaders={['رقم العهدة', 'السائق', 'الفرع', 'العهدة المسلمة']}
        renderPreviewCells={(c) => [
          c.custodyNumber,
          c.driverName,
          branches.find((b) => b.id === c.branchId)?.name || '',
          formatMoney(c.openingAdvance, c.currency),
        ]}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveCustody(rec, false, true);
          }
          notify(`تم استيراد ${records.length} عهدة سائق من Excel بنجاح`);
        }}
      />

      {selectedCustody && (
        <ExcelImportModal<CustodyItem>
          isOpen={itemsImportOpen}
          onClose={() => setItemsImportOpen(false)}
          title={`استيراد بنود العهدة (${selectedCustody.custodyNumber}) من Excel`}
          subtitle={`إضافة بنود المصروفات والتحصيلات النقدية لعهدة السائق ${selectedCustody.driverName}`}
          templateFilename={`نموذج-بنود-العهدة-${selectedCustody.custodyNumber}.xlsx`}
          templateSheetName="بنود العهدة"
          columns={[
            {key: 'date', label: 'التاريخ', example: todayISO()},
            {key: 'type', label: 'النوع', aliases: ['نوع البند'], example: 'مصروف طريق'},
            {key: 'category', label: 'البند', aliases: ['التصنيف'], required: true, example: 'وقود / ديزل'},
            {key: 'description', label: 'البيان', aliases: ['الوصف', 'التفاصيل'], required: true, example: 'تعبئة ديزل محطة صافر'},
            {key: 'amount', label: 'المبلغ', aliases: ['القيمة'], required: true, example: 15000},
            {key: 'receiptRef', label: 'رقم السند', aliases: ['رقم الفاتورة', 'المستند'], example: 'INV-441'},
          ]}
          parseRow={(cells) => {
            const category = normalizeExcelString(cells.category) || 'مصروف طريق';
            const description = normalizeExcelString(cells.description);
            const amount = parseExcelNumber(cells.amount, 0);
            const errors: string[] = [];
            if (!description) errors.push('البيان مطلوب');
            if (amount <= 0) errors.push('المبلغ يجب أن يكون أكبر من الصفر');
            const typeNorm = normalizeHeaderText(normalizeExcelString(cells.type));
            const type: CustodyItemType = typeNorm.includes('تحصيل') ? 'تحصيل_نقدي' : 'مصروف_طريق';
            return {
              errors,
              record: {
                id: generateId('CI'),
                date: parseExcelDateISO(cells.date, todayISO()),
                type,
                category,
                description,
                amount,
                currency: selectedCustody.currency,
                receiptRef: normalizeExcelString(cells.receiptRef) || undefined,
              },
            };
          }}
          previewHeaders={['التاريخ', 'النوع', 'البند', 'البيان', 'المبلغ']}
          renderPreviewCells={(i) => [
            i.date,
            i.type === 'تحصيل_نقدي' ? 'تحصيل (+)' : 'مصروف (−)',
            i.category,
            i.description,
            formatMoney(i.amount, i.currency),
          ]}
          onConfirmImport={async (items) => {
            const nextItems = [...selectedCustody.items, ...items];
            const summary = computeCustodySummary({
              openingAdvance: selectedCustody.openingAdvance,
              items: nextItems,
            });
            await saveCustody(
              {
                ...selectedCustody,
                items: nextItems,
                ...summary,
                status: selectedCustody.status === 'مفتوحة' ? 'قيد التسوية' : selectedCustody.status,
              },
              false,
              true
            );
            notify(`تم استيراد ${items.length} بند إلى عهدة ${selectedCustody.custodyNumber} بنجاح`);
          }}
        />
      )}
    </div>
  );
};
