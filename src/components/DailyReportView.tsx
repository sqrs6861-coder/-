import React, {useMemo, useState} from 'react';
import {Building2, CalendarDays, FileText, MessageSquare, Printer} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {CurrencyCode} from '../types/erp';
import {buildBranchDailyClosing} from '../utils/closingCalculations';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {CURRENCY_LABELS, formatMoney, todayISO} from '../utils/formatters';
import {convertToYer} from '../utils/reportsCalculations';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

export interface DailyReportViewProps {
  embedded?: boolean;
  controlledDate?: string;
  onControlledDateChange?: (nextDate: string) => void;
  controlledBranchScope?: string;
  controlledCurrencyFilter?: 'ALL' | CurrencyCode;
}

export const DailyReportView: React.FC<DailyReportViewProps> = ({
  embedded = false,
  controlledDate,
  onControlledDateChange,
  controlledBranchScope,
  controlledCurrencyFilter,
}) => {
  const {
    branches,
    trips,
    bookings,
    parcels,
    custodies,
    settlements,
    accounting,
    exchangeRates,
    settings,
    enabledCurrencies,
    hasPermission,
    setPrintRequest,
    setWhatsappDraft,
    notify,
  } = useErp();

  const canPrint = hasPermission('export_print');

  const [internalDate, setInternalDate] = useState<string>(todayISO());
  const reportDate = controlledDate ?? internalDate;
  const setReportDate = (nextDate: string) => {
    if (onControlledDateChange) {
      onControlledDateChange(nextDate);
    } else {
      setInternalDate(nextDate);
    }
  };

  const [internalCurrencyFilter, setInternalCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const closingCurrencyFilter = controlledCurrencyFilter ?? internalCurrencyFilter;
  const setClosingCurrencyFilter = (cur: 'ALL' | CurrencyCode) => {
    setInternalCurrencyFilter(cur);
  };

  const [selectedClosingBranchId, setSelectedClosingBranchId] = useState<string>('ALL');
  const scope = controlledBranchScope ?? settings.activeBranchId;

  const visibleBranches = useMemo(
    () => (scope === 'ALL' ? branches : branches.filter((b) => b.id === scope)),
    [branches, scope]
  );

  const branchLabel =
    scope === 'ALL'
      ? 'الإدارة العامة والمركز الرئيسي — جميع الفروع والنقاط'
      : branches.find((b) => b.id === scope)?.name || 'الفرع';

  const branchClosings = useMemo(() => {
    return visibleBranches.map((br) =>
      buildBranchDailyClosing(br, reportDate, {
        bookings,
        parcels,
        accounting,
        custodies,
        settlements,
      })
    );
  }, [visibleBranches, reportDate, bookings, parcels, accounting, custodies, settlements]);

  const dayTrips = useMemo(
    () =>
      trips.filter(
        (t) =>
          t.departureDate === reportDate &&
          (scope === 'ALL' || t.originBranchId === scope || t.destinationBranchId === scope)
      ),
    [trips, reportDate, scope]
  );

  const dayBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.createdAt.slice(0, 10) === reportDate &&
          (scope === 'ALL' || b.branchId === scope)
      ),
    [bookings, reportDate, scope]
  );

  const dayParcels = useMemo(
    () =>
      parcels.filter(
        (p) =>
          (p.createdAt.slice(0, 10) === reportDate || p.updatedAt.slice(0, 10) === reportDate) &&
          (scope === 'ALL' || p.senderBranchId === scope || p.receiverBranchId === scope)
      ),
    [parcels, reportDate, scope]
  );

  const dayCustodies = useMemo(
    () =>
      custodies.filter(
        (c) =>
          (c.openedAt.slice(0, 10) === reportDate || c.updatedAt.slice(0, 10) === reportDate) &&
          (scope === 'ALL' || c.branchId === scope)
      ),
    [custodies, reportDate, scope]
  );

  const dayAccounting = useMemo(
    () =>
      accounting.filter(
        (a) => a.date === reportDate && (scope === 'ALL' || a.branchId === scope)
      ),
    [accounting, reportDate, scope]
  );

  // Accurate consolidated daily totals across visible branches per enabled currency
  const currencyDailySummary = useMemo(() => {
    return enabledCurrencies.map((cur) => {
      let ticketTotal = 0;
      let parcelTotal = 0;
      let otherReceipts = 0;
      let totalRevenue = 0;
      let totalExpenses = 0;
      let expectedNet = 0;
      let remittedTotal = 0;
      let varianceTotal = 0;

      for (const bc of branchClosings) {
        const d = bc.currencies[cur];
        ticketTotal += d.ticketRevenue;
        parcelTotal += d.parcelRevenue;
        otherReceipts += d.otherReceipts + d.parcelCodGoodsCollected;
        totalRevenue += d.totalRevenue;
        totalExpenses += d.branchExpenses;
        expectedNet += d.expectedNet;
        remittedTotal += d.remittedAmount;
        varianceTotal += d.variance;
      }

      return {
        currency: cur,
        ticketTotal,
        parcelTotal,
        otherReceipts,
        totalRevenue,
        totalExpenses,
        expectedNet,
        remittedTotal,
        varianceTotal,
      };
    });
  }, [enabledCurrencies, branchClosings]);

  // Flat branch × currency rows for detailed closing matrix
  const closingMatrixRows = useMemo(() => {
    const safeFilter =
      closingCurrencyFilter === 'ALL' || enabledCurrencies.includes(closingCurrencyFilter)
        ? closingCurrencyFilter
        : 'ALL';
    const activeCurrencies = safeFilter === 'ALL' ? enabledCurrencies : [safeFilter];
    const rows: Array<{
      key: string;
      branchId: string;
      branchName: string;
      branchType: string;
      closingStatus: string;
      remittanceRef?: string;
      currency: CurrencyCode;
      ticketRevenue: number;
      parcelRevenue: number;
      otherReceipts: number;
      totalRevenue: number;
      branchExpenses: number;
      expectedNet: number;
      remittedAmount: number;
      variance: number;
      hasActivity: boolean;
    }> = [];

    for (const bc of branchClosings) {
      if (selectedClosingBranchId !== 'ALL' && bc.branch.id !== selectedClosingBranchId) continue;
      for (const cur of activeCurrencies) {
        const d = bc.currencies[cur];
        const hasActivity =
          d.totalRevenue !== 0 ||
          d.branchExpenses !== 0 ||
          d.remittedAmount !== 0 ||
          d.variance !== 0 ||
          bc.hasSettlement;
        if (closingCurrencyFilter === 'ALL' && !hasActivity && cur !== 'YER' && cur !== 'YER_NEW') continue;
        rows.push({
          key: `${bc.branch.id}-${cur}`,
          branchId: bc.branch.id,
          branchName: bc.branch.name,
          branchType: bc.branch.type === 'hq' ? 'مركز رئيسي' : bc.branch.type === 'branch' ? 'فرع' : 'نقطة استلام',
          closingStatus: bc.closingStatus,
          remittanceRef: bc.settlement?.remittanceReference,
          currency: cur,
          ticketRevenue: d.ticketRevenue,
          parcelRevenue: d.parcelRevenue,
          otherReceipts: d.otherReceipts + d.parcelCodGoodsCollected,
          totalRevenue: d.totalRevenue,
          branchExpenses: d.branchExpenses,
          expectedNet: d.expectedNet,
          remittedAmount: d.remittedAmount,
          variance: d.variance,
          hasActivity,
        });
      }
    }
    return rows;
  }, [enabledCurrencies, branchClosings, closingCurrencyFilter, selectedClosingBranchId]);

  const itemizedAuditRows = useMemo(() => {
    return branchClosings
      .filter((bc) => selectedClosingBranchId === 'ALL' || bc.branch.id === selectedClosingBranchId)
      .flatMap((bc) =>
        bc.lineItems
          .filter((item) => closingCurrencyFilter === 'ALL' || item.currency === closingCurrencyFilter)
          .map((item) => ({
            ...item,
            branchName: bc.branch.name,
          }))
      );
  }, [branchClosings, selectedClosingBranchId, closingCurrencyFilter]);

  const setYesterday = () => {
    const d = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    setReportDate(d);
  };

  const consolidatedYerSummary = useMemo(() => {
    return currencyDailySummary.reduce(
      (acc, c) => ({
        ticketTotal: acc.ticketTotal + convertToYer(c.ticketTotal, c.currency, exchangeRates),
        parcelTotal: acc.parcelTotal + convertToYer(c.parcelTotal, c.currency, exchangeRates),
        otherReceipts: acc.otherReceipts + convertToYer(c.otherReceipts, c.currency, exchangeRates),
        totalRevenue: acc.totalRevenue + convertToYer(c.totalRevenue, c.currency, exchangeRates),
        totalExpenses: acc.totalExpenses + convertToYer(c.totalExpenses, c.currency, exchangeRates),
        expectedNet: acc.expectedNet + convertToYer(c.expectedNet, c.currency, exchangeRates),
        remittedTotal: acc.remittedTotal + convertToYer(c.remittedTotal, c.currency, exchangeRates),
        varianceTotal: acc.varianceTotal + convertToYer(c.varianceTotal, c.currency, exchangeRates),
      }),
      {
        ticketTotal: 0,
        parcelTotal: 0,
        otherReceipts: 0,
        totalRevenue: 0,
        totalExpenses: 0,
        expectedNet: 0,
        remittedTotal: 0,
        varianceTotal: 0,
      }
    );
  }, [currencyDailySummary, exchangeRates]);

  const handleExportExcel = async () => {
    try {
      const totalRows: Array<Array<string | number>> = [
        ...currencyDailySummary.map((c) => [
          `الإجمالي (${c.currency})`,
          c.currency,
          c.ticketTotal,
          c.parcelTotal,
          c.otherReceipts,
          c.totalRevenue,
          c.totalExpenses,
          c.expectedNet,
          c.remittedTotal,
          c.varianceTotal,
          'ملخص عملة',
        ]),
        [
          'الإجمالي الموحد المعادل (YER)',
          'YER',
          consolidatedYerSummary.ticketTotal,
          consolidatedYerSummary.parcelTotal,
          consolidatedYerSummary.otherReceipts,
          consolidatedYerSummary.totalRevenue,
          consolidatedYerSummary.totalExpenses,
          consolidatedYerSummary.expectedNet,
          consolidatedYerSummary.remittedTotal,
          consolidatedYerSummary.varianceTotal,
          'معتمد',
        ],
      ];

      await exportTableToExcelRTL(
        `تقرير-الإقفال-اليومي-للفروع-${reportDate}.xlsx`,
        `إقفال ${reportDate}`,
        [
          'الفرع / النقطة',
          'العملة',
          'إيراد التذاكر',
          'إيراد الطرود',
          'مقبوضات/تحصيلات أخرى',
          'إجمالي الإيرادات',
          'إجمالي المصروفات والعهد',
          'الصافي المستحق',
          'المورد فعلياً',
          'الفارق (فائض/عجز)',
          'حالة الإقفال',
        ],
        closingMatrixRows.map((r) => [
          r.branchName,
          r.currency,
          r.ticketRevenue,
          r.parcelRevenue,
          r.otherReceipts,
          r.totalRevenue,
          r.branchExpenses,
          r.expectedNet,
          r.remittedAmount,
          r.variance,
          r.closingStatus,
        ]),
        {
          totalRows,
          title: `تقرير الإقفال اليومي التفصيلي للفروع — ${reportDate}`,
          subtitle: `النطاق: ${branchLabel} | الرحلات: ${dayTrips.length} | التذاكر: ${dayBookings.length} | الطرود: ${dayParcels.length}`,
          footerNote: settings.printFooterNote,
        }
      );
      notify('تم تصدير تقرير الإقفال اليومي التفصيلي إلى Excel');
    } catch {
      notify('تعذر تصدير ملف Excel', 'error');
    }
  };

  const handleExportWord = async () => {
    try {
      const wordTotalRows: Array<Array<string | number>> = [
        ...currencyDailySummary.map((c) => [
          `إجمالي (${c.currency})`,
          c.currency,
          formatMoney(c.ticketTotal, c.currency),
          formatMoney(c.parcelTotal, c.currency),
          formatMoney(c.totalRevenue, c.currency),
          formatMoney(c.totalExpenses, c.currency),
          formatMoney(c.expectedNet, c.currency),
          formatMoney(c.remittedTotal, c.currency),
          formatMoney(c.varianceTotal, c.currency),
          '',
        ]),
        [
          'الإجمالي الموحد باليمني',
          'YER',
          formatMoney(consolidatedYerSummary.ticketTotal, 'YER'),
          formatMoney(consolidatedYerSummary.parcelTotal, 'YER'),
          formatMoney(consolidatedYerSummary.totalRevenue, 'YER'),
          formatMoney(consolidatedYerSummary.totalExpenses, 'YER'),
          formatMoney(consolidatedYerSummary.expectedNet, 'YER'),
          formatMoney(consolidatedYerSummary.remittedTotal, 'YER'),
          formatMoney(consolidatedYerSummary.varianceTotal, 'YER'),
          'معتمد',
        ],
      ];

      await exportReportToWordRTL(
        `تقرير-الإقفال-اليومي-${reportDate}.docx`,
        `تقرير الإقفال اليومي التفصيلي للفروع حسب العملات — ${reportDate}`,
        `النطاق: ${branchLabel} | الرحلات: ${dayTrips.length} | التذاكر: ${dayBookings.length} | الطرود: ${dayParcels.length} | القيود: ${dayAccounting.length}`,
        [
          'الفرع / النقطة',
          'العملة',
          'التذاكر',
          'الطرود',
          'إجمالي الإيرادات',
          'المصروفات والعهد',
          'الصافي المستحق',
          'المورد فعلياً',
          'الفارق',
          'حالة الإقفال',
        ],
        closingMatrixRows.map((r) => [
          r.branchName,
          r.currency,
          formatMoney(r.ticketRevenue, r.currency),
          formatMoney(r.parcelRevenue, r.currency),
          formatMoney(r.totalRevenue, r.currency),
          formatMoney(r.branchExpenses, r.currency),
          formatMoney(r.expectedNet, r.currency),
          formatMoney(r.remittedAmount, r.currency),
          formatMoney(r.variance, r.currency),
          r.closingStatus,
        ]),
        currencyDailySummary.map(
          (c) =>
            `إجمالي ${CURRENCY_LABELS[c.currency].name}: إيرادات ${formatMoney(c.totalRevenue, c.currency)} | مصروفات ${formatMoney(c.totalExpenses, c.currency)} | صافي مستحق ${formatMoney(c.expectedNet, c.currency)} | مورد ${formatMoney(c.remittedTotal, c.currency)} | الفارق ${formatMoney(c.varianceTotal, c.currency)}`
        ),
        {totalRows: wordTotalRows, footerNote: settings.printFooterNote}
      );
      notify('تم تصدير تقرير الإقفال اليومي بصيغة Word');
    } catch {
      notify('تعذر تصدير ملف Word', 'error');
    }
  };

  const handleWhatsAppReport = () => {
    const lines = [
      `*سليم للنقل — تقرير الإقفال اليومي للفروع (${reportDate})*`,
      `النطاق: ${branchLabel}`,
      `• الرحلات: ${dayTrips.length} | التذاكر: ${dayBookings.length} | الطرود: ${dayParcels.length}`,
      ``,
      `*الملخص المالي الموحد حسب العملات:*`,
      ...currencyDailySummary.map(
        (c) =>
          `- ${c.currency}: إيراد (${formatMoney(c.totalRevenue, c.currency)}) | مصروف (${formatMoney(c.totalExpenses, c.currency)}) | صافي (${formatMoney(c.expectedNet, c.currency)}) | مورد (${formatMoney(c.remittedTotal, c.currency)}) | فرق (${formatMoney(c.varianceTotal, c.currency)})`
      ),
      ``,
      `*تفصيل الفروع:*`,
      ...closingMatrixRows
        .filter((r) => r.hasActivity)
        .map(
          (r) =>
            `• ${r.branchName} (${r.currency}): إيراد ${formatMoney(r.totalRevenue, r.currency)} | مصروف ${formatMoney(r.branchExpenses, r.currency)} | فرق ${formatMoney(r.variance, r.currency)} [${r.closingStatus}]`
        ),
    ];
    setWhatsappDraft({
      title: `تقرير الإقفال اليومي — ${reportDate}`,
      text: lines.join('\n'),
    });
  };

  return (
    <div className="space-y-6">
      {/* Header & Date Controls (hidden when embedded in ReportsCenterView) */}
      {!embedded && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-display font-bold text-xl text-[#0F2744]">
              تقرير الإقفال اليومي الشامل للفروع والعملات
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              تفصيل الإيرادات (تذاكر وطرود ومقبوضات)، المصروفات وعهد السائقين، المبالغ الموردة، والفروقات بدقة لكل فرع ولكل عملة — {branchLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StepHelpButton guideKey="daily_report" label="تعليمات التقرير" />
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-md px-2.5 h-9">
              <CalendarDays className="w-4 h-4 text-[#0F2744]" />
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="bg-transparent text-xs font-mono-num font-bold text-slate-900 focus:outline-none"
              />
            </div>
            <button
              onClick={() => setReportDate(todayISO())}
              className="h-9 px-3 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
            >
              اليوم
            </button>
            <button
              onClick={setYesterday}
              className="h-9 px-3 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
            >
              الأمس
            </button>
            {canPrint && (
              <>
                <button
                  onClick={handleWhatsAppReport}
                  className="h-9 px-3 rounded-md border border-slate-300 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50 inline-flex items-center gap-1"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>واتساب</span>
                </button>
                <button
                  onClick={() => void handleExportExcel()}
                  className="h-9 px-3 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                >
                  Excel
                </button>
                <button
                  onClick={() => void handleExportWord()}
                  className="h-9 px-3 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                >
                  Word
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPrintRequest({
                      kind: 'blank_form',
                      blankFormType: 'daily_report',
                      title: 'نموذج تقرير إقفال يومي فارغ',
                    })
                  }
                  className="h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>نموذج إقفال فارغ</span>
                </button>
                <button
                  onClick={() =>
                    setPrintRequest({
                      kind: 'daily_report',
                      title: `تقرير الإقفال اليومي التفصيلي للفروع — ${reportDate}`,
                      reportDate,
                      branchScopeId: scope,
                      currencyScope: closingCurrencyFilter,
                    })
                  }
                  className="h-9 px-4 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة / تصدير PDF</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Daily Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">رحلات اليوم</div>
          <div className="font-mono-num font-bold text-2xl text-[#0F2744] mt-1">{dayTrips.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">التذاكر المصدرة</div>
          <div className="font-mono-num font-bold text-2xl text-[#1D4ED8] mt-1">{dayBookings.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">الطرود المتداولة</div>
          <div className="font-mono-num font-bold text-2xl text-[#0F2744] mt-1">{dayParcels.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">عهد السائقين</div>
          <div className="font-mono-num font-bold text-2xl text-amber-800 mt-1">{dayCustodies.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">الفروع المقفلة</div>
          <div className="font-mono-num font-bold text-2xl text-[#0F2744] mt-1">
            {branchClosings.filter((b) => b.hasSettlement).length} / {branchClosings.length}
          </div>
        </div>
      </div>

      {/* Consolidated Multi-Currency Closing Summary Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#0F2744]" />
          <h2 className="font-display font-bold text-base text-[#0F2744]">
            الملخص الموحد للإيرادات والمصروفات والفروقات حسب العملة ليوم {reportDate}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>العملة</th>
                <th>مبيعات التذاكر</th>
                <th>أجور الطرود</th>
                <th>مقبوضات/تحصيلات أخرى</th>
                <th>إجمالي الإيرادات</th>
                <th>المصروفات والعهد (−)</th>
                <th>الصافي المستحق</th>
                <th>المورد فعلياً</th>
                <th>الفائض / العجز</th>
              </tr>
            </thead>
            <tbody>
              {currencyDailySummary.map((row) => (
                <tr key={row.currency}>
                  <td className="font-bold text-[#0F2744]">
                    {CURRENCY_LABELS[row.currency].name} ({row.currency})
                  </td>
                  <td className="font-mono-num">{formatMoney(row.ticketTotal, row.currency)}</td>
                  <td className="font-mono-num">{formatMoney(row.parcelTotal, row.currency)}</td>
                  <td className="font-mono-num">{formatMoney(row.otherReceipts, row.currency)}</td>
                  <td className="font-mono-num font-bold text-[#1D4ED8]">
                    {formatMoney(row.totalRevenue, row.currency)}
                  </td>
                  <td className="font-mono-num font-semibold text-red-700">
                    {formatMoney(row.totalExpenses, row.currency)}
                  </td>
                  <td className="font-mono-num font-bold text-[#0F2744]">
                    {formatMoney(row.expectedNet, row.currency)}
                  </td>
                  <td className="font-mono-num font-bold text-[#1D4ED8]">
                    {formatMoney(row.remittedTotal, row.currency)}
                  </td>
                  <td
                    className={`font-mono-num font-bold ${
                      row.varianceTotal < 0
                        ? 'text-red-700 bg-red-50'
                        : row.varianceTotal > 0
                        ? 'text-[#1D4ED8] bg-blue-50'
                        : 'text-slate-700'
                    }`}
                  >
                    {row.varianceTotal === 0
                      ? 'مطابق (0)'
                      : `${row.varianceTotal < 0 ? 'عجز / غير مورد: ' : 'فائض: '}${formatMoney(row.varianceTotal, row.currency)}`}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>الإجمالي الموحد (معادل YER)</td>
                <td className="font-mono-num">{formatMoney(consolidatedYerSummary.ticketTotal, 'YER')}</td>
                <td className="font-mono-num">{formatMoney(consolidatedYerSummary.parcelTotal, 'YER')}</td>
                <td className="font-mono-num">{formatMoney(consolidatedYerSummary.otherReceipts, 'YER')}</td>
                <td className="font-mono-num text-[#1D4ED8]">{formatMoney(consolidatedYerSummary.totalRevenue, 'YER')}</td>
                <td className="font-mono-num text-red-700">{formatMoney(consolidatedYerSummary.totalExpenses, 'YER')}</td>
                <td className="font-mono-num text-[#0F2744]">{formatMoney(consolidatedYerSummary.expectedNet, 'YER')}</td>
                <td className="font-mono-num text-[#1D4ED8]">{formatMoney(consolidatedYerSummary.remittedTotal, 'YER')}</td>
                <td className={`font-mono-num ${consolidatedYerSummary.varianceTotal < 0 ? 'text-red-700' : 'text-[#0F2744]'}`}>
                  {formatMoney(consolidatedYerSummary.varianceTotal, 'YER')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Detailed Branch-by-Branch Daily Closing Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#0F2744]" />
            <h2 className="font-display font-bold text-base text-[#0F2744]">
              تفصيل الإقفال اليومي لكل فرع ونقطة استلام حسب العملات
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={selectedClosingBranchId}
              onChange={(e) => setSelectedClosingBranchId(e.target.value)}
              className="h-8 rounded border border-slate-300 bg-white px-2 font-semibold text-slate-800"
            >
              <option value="ALL">جميع الفروع والنقاط</option>
              {visibleBranches.map((br) => (
                <option key={br.id} value={br.id}>
                  {br.name}
                </option>
              ))}
            </select>
            {!controlledCurrencyFilter && enabledCurrencies.length > 1 && (
              <div className="inline-flex rounded border border-slate-300 overflow-hidden bg-white">
                {(['ALL', ...enabledCurrencies] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setClosingCurrencyFilter(cur)}
                    className={`px-2.5 h-8 font-semibold ${
                      closingCurrencyFilter === cur
                        ? 'bg-[#0F2744] text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {cur === 'ALL' ? 'الكل' : cur}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>الفرع / النقطة</th>
                <th>العملة</th>
                <th>إيراد التذاكر</th>
                <th>إيراد الطرود</th>
                <th>مقبوضات أخرى</th>
                <th>إجمالي الإيرادات</th>
                <th>المصروفات والعهد (−)</th>
                <th>الصافي المستحق</th>
                <th>المورد فعلياً</th>
                <th>الفارق (فائض / عجز)</th>
                <th>حالة الإقفال والاعتماد</th>
              </tr>
            </thead>
            <tbody>
              {closingMatrixRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="text-center py-6 text-slate-500">
                    لا توجد بيانات إقفال مطابقة للمرشحات المختارة في هذا اليوم.
                  </td>
                </tr>
              ) : (
                closingMatrixRows.map((row) => (
                  <tr
                    key={row.key}
                    onClick={() => setSelectedClosingBranchId(row.branchId)}
                    className={`cursor-pointer ${
                      selectedClosingBranchId === row.branchId ? '!bg-blue-50/70' : ''
                    }`}
                  >
                    <td>
                      <div className="font-semibold text-[#0F2744]">{row.branchName}</div>
                      <div className="text-[11px] text-slate-500">
                        {row.branchType}
                        {row.remittanceRef ? ` · توريد: ${row.remittanceRef}` : ''}
                      </div>
                    </td>
                    <td className="font-mono-num font-bold text-[#0F2744]">{row.currency}</td>
                    <td className="font-mono-num">{formatMoney(row.ticketRevenue, row.currency)}</td>
                    <td className="font-mono-num">{formatMoney(row.parcelRevenue, row.currency)}</td>
                    <td className="font-mono-num">{formatMoney(row.otherReceipts, row.currency)}</td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">
                      {formatMoney(row.totalRevenue, row.currency)}
                    </td>
                    <td className="font-mono-num font-semibold text-red-700">
                      {formatMoney(row.branchExpenses, row.currency)}
                    </td>
                    <td className="font-mono-num font-bold text-[#0F2744]">
                      {formatMoney(row.expectedNet, row.currency)}
                    </td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">
                      {formatMoney(row.remittedAmount, row.currency)}
                    </td>
                    <td
                      className={`font-mono-num font-bold ${
                        row.variance < 0
                          ? 'text-red-700 bg-red-50'
                          : row.variance > 0
                          ? 'text-[#1D4ED8] bg-blue-50'
                          : 'text-slate-700'
                      }`}
                    >
                      {row.variance === 0
                        ? 'مطابق (0)'
                        : `${row.variance < 0 ? 'عجز / غير مورد: ' : 'فائض: '}${formatMoney(row.variance, row.currency)}`}
                    </td>
                    <td>
                      <StatusTag label={row.closingStatus} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {closingMatrixRows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>الإجمالي الموحد المعروض (معادل YER)</td>
                  <td className="font-mono-num">
                    {formatMoney(
                      closingMatrixRows.reduce((s, r) => s + convertToYer(r.ticketRevenue, r.currency, exchangeRates), 0),
                      'YER'
                    )}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(
                      closingMatrixRows.reduce((s, r) => s + convertToYer(r.parcelRevenue, r.currency, exchangeRates), 0),
                      'YER'
                    )}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(
                      closingMatrixRows.reduce((s, r) => s + convertToYer(r.otherReceipts, r.currency, exchangeRates), 0),
                      'YER'
                    )}
                  </td>
                  <td className="font-mono-num text-[#1D4ED8]">
                    {formatMoney(
                      closingMatrixRows.reduce((s, r) => s + convertToYer(r.totalRevenue, r.currency, exchangeRates), 0),
                      'YER'
                    )}
                  </td>
                  <td className="font-mono-num text-red-700">
                    {formatMoney(
                      closingMatrixRows.reduce((s, r) => s + convertToYer(r.branchExpenses, r.currency, exchangeRates), 0),
                      'YER'
                    )}
                  </td>
                  <td className="font-mono-num text-[#0F2744]">
                    {formatMoney(
                      closingMatrixRows.reduce((s, r) => s + convertToYer(r.expectedNet, r.currency, exchangeRates), 0),
                      'YER'
                    )}
                  </td>
                  <td className="font-mono-num text-[#1D4ED8]">
                    {formatMoney(
                      closingMatrixRows.reduce((s, r) => s + convertToYer(r.remittedAmount, r.currency, exchangeRates), 0),
                      'YER'
                    )}
                  </td>
                  <td colSpan={2} className="font-mono-num">
                    {formatMoney(
                      closingMatrixRows.reduce((s, r) => s + convertToYer(r.variance, r.currency, exchangeRates), 0),
                      'YER'
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Itemized Revenues & Expenses Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="font-display font-bold text-sm text-[#0F2744]">
            كشف العمليات التفصيلي (الإيرادات والمصروفات المفردة) ليوم {reportDate} ({itemizedAuditRows.length})
          </div>
          {selectedClosingBranchId !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedClosingBranchId('ALL')}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              عرض كافة الفروع
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>الفرع</th>
                <th>المصدر</th>
                <th>المرجع</th>
                <th>التصنيف</th>
                <th>الطرف</th>
                <th>البيان التفصيلي</th>
                <th>إيراد (+)</th>
                <th>مصروف / عهدة (−)</th>
                <th>العملة</th>
              </tr>
            </thead>
            <tbody>
              {itemizedAuditRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-6 text-slate-500">
                    لا توجد بنود إيرادات أو مصروفات مفردة مسجلة في هذا النطاق.
                  </td>
                </tr>
              ) : (
                itemizedAuditRows.map((item) => (
                  <tr key={item.id}>
                    <td className="text-xs font-semibold">{item.branchName}</td>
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
                ))
              )}
            </tbody>
            {itemizedAuditRows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={6}>إجمالي العمليات المفردة المعروضة ({itemizedAuditRows.length} عملية)</td>
                  <td className="font-mono-num text-[#1D4ED8]">
                    {enabledCurrencies
                      .map((cur) => {
                        const rev = itemizedAuditRows
                          .filter((i) => i.currency === cur && i.direction === 'revenue')
                          .reduce((s, i) => s + i.amount, 0);
                        return rev > 0 ? formatMoney(rev, cur) : null;
                      })
                      .filter(Boolean)
                      .join(' | ') || '0'}
                  </td>
                  <td colSpan={2} className="font-mono-num text-red-700">
                    {enabledCurrencies
                      .map((cur) => {
                        const exp = itemizedAuditRows
                          .filter((i) => i.currency === cur && i.direction === 'expense')
                          .reduce((s, i) => s + i.amount, 0);
                        return exp > 0 ? formatMoney(exp, cur) : null;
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

      {/* Daily Trips & Daily Parcels Split Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 font-display font-bold text-sm text-[#0F2744]">
            رحلات اليوم ({dayTrips.length})
          </div>
          <div className="overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>رقم الرحلة</th>
                  <th>خط السير</th>
                  <th>الوقت</th>
                  <th>السائق</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {dayTrips.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-6 text-slate-500">
                      لا توجد رحلات مجدولة في هذا التاريخ.
                    </td>
                  </tr>
                ) : (
                  dayTrips.map((t) => (
                    <tr key={t.id}>
                      <td className="font-mono-num font-bold">{t.tripNumber}</td>
                      <td>{t.routeLabel}</td>
                      <td className="font-mono-num">{t.departureTime}</td>
                      <td>{t.driverName}</td>
                      <td>
                        <StatusTag label={t.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {dayTrips.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>إجمالي رحلات اليوم ({dayTrips.length} رحلة)</td>
                    <td colSpan={2} className="font-mono-num">
                      إجمالي المقاعد: {dayTrips.reduce((s, t) => s + t.totalSeats, 0)} مقعد
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 font-display font-bold text-sm text-[#0F2744]">
            الطرود المسجلة / المحدثة اليوم ({dayParcels.length})
          </div>
          <div className="overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>رقم التتبع</th>
                  <th>المرسل ← المستلم</th>
                  <th>الأجرة</th>
                  <th>الدفع</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {dayParcels.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-6 text-slate-500">
                      لا توجد حركة طرود مسجلة في هذا التاريخ.
                    </td>
                  </tr>
                ) : (
                  dayParcels.map((p) => (
                    <tr key={p.id}>
                      <td className="font-mono-num font-bold">{p.trackingNumber}</td>
                      <td className="text-xs">
                        {p.senderName} ← {p.receiverName}
                      </td>
                      <td className="font-mono-num font-semibold">
                        {formatMoney(p.shippingFee, p.currency)}
                      </td>
                      <td>
                        <StatusTag label={p.paymentType} />
                      </td>
                      <td>
                        <StatusTag label={p.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {dayParcels.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2}>إجمالي طرود اليوم ({dayParcels.length} طرد)</td>
                    <td colSpan={3} className="font-mono-num">
                      {enabledCurrencies
                        .map((cur) => {
                          const sum = dayParcels
                            .filter((p) => p.currency === cur)
                            .reduce((s, p) => s + p.shippingFee, 0);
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
      </div>

      {/* Daily Vouchers Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 font-display font-bold text-sm text-[#0F2744]">
          السندات والقيود المحاسبية ليوم {reportDate} ({dayAccounting.length})
        </div>
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>رقم السند</th>
                <th>النوع</th>
                <th>الحساب / الطرف</th>
                <th>البيان</th>
                <th>مدين</th>
                <th>دائن</th>
                <th>العملة</th>
              </tr>
            </thead>
            <tbody>
              {dayAccounting.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-6 text-slate-500">
                    لا توجد سندات أو قيود محاسبية مسجلة في هذا التاريخ.
                  </td>
                </tr>
              ) : (
                dayAccounting.map((a) => (
                  <tr key={a.id}>
                    <td className="font-mono-num font-bold">{a.voucherNumber}</td>
                    <td>
                      <StatusTag label={a.voucherType} />
                    </td>
                    <td className="font-semibold">{a.partyName}</td>
                    <td>{a.description}</td>
                    <td className="font-mono-num text-[#1D4ED8] font-semibold">
                      {a.debit > 0 ? formatMoney(a.debit, a.currency) : '—'}
                    </td>
                    <td className="font-mono-num text-red-700 font-semibold">
                      {a.credit > 0 ? formatMoney(a.credit, a.currency) : '—'}
                    </td>
                    <td className="font-mono-num font-bold">{a.currency}</td>
                  </tr>
                ))
              )}
            </tbody>
            {dayAccounting.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4}>إجمالي السندات والقيود ({dayAccounting.length} قيد)</td>
                  <td className="font-mono-num text-[#1D4ED8]">
                    {enabledCurrencies
                      .map((cur) => {
                        const d = dayAccounting.filter((a) => a.currency === cur).reduce((s, a) => s + a.debit, 0);
                        return d > 0 ? formatMoney(d, cur) : null;
                      })
                      .filter(Boolean)
                      .join(' | ') || '0'}
                  </td>
                  <td colSpan={2} className="font-mono-num text-red-700">
                    {enabledCurrencies
                      .map((cur) => {
                        const c = dayAccounting.filter((a) => a.currency === cur).reduce((s, a) => s + a.credit, 0);
                        return c > 0 ? formatMoney(c, cur) : null;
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
    </div>
  );
};
