import React, {useMemo} from 'react';
import {
  AlertTriangle,
  Bus,
  Calculator,
  ClipboardCheck,
  FileText,
  Package,
  Printer,
  Wallet,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {CurrencyCode} from '../types/erp';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {CURRENCY_LABELS, formatMoney, formatNumber, normalizeExchangeRates} from '../utils/formatters';
import {convertToYer} from '../utils/reportsCalculations';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

export const DashboardView: React.FC = () => {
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
    setActiveTab,
    setPrintRequest,
    notify,
  } = useErp();

  const canPrint = hasPermission('export_print');

  const scope = settings.activeBranchId;

  const scopedTrips = useMemo(
    () =>
      scope === 'ALL'
        ? trips
        : trips.filter((t) => t.originBranchId === scope || t.destinationBranchId === scope),
    [trips, scope]
  );

  const scopedBookings = useMemo(
    () => (scope === 'ALL' ? bookings : bookings.filter((b) => b.branchId === scope)),
    [bookings, scope]
  );

  const scopedParcels = useMemo(
    () =>
      scope === 'ALL'
        ? parcels
        : parcels.filter((p) => p.senderBranchId === scope || p.receiverBranchId === scope),
    [parcels, scope]
  );

  const scopedCustodies = useMemo(
    () => (scope === 'ALL' ? custodies : custodies.filter((c) => c.branchId === scope)),
    [custodies, scope]
  );

  const scopedSettlements = useMemo(
    () => (scope === 'ALL' ? settlements : settlements.filter((s) => s.branchId === scope)),
    [settlements, scope]
  );

  // Independent multi-currency cashbox & revenue summary (NO mixing of currencies!)
  const currencySummary = useMemo(() => {
    return enabledCurrencies.map((cur) => {
      const ticketRev = scopedBookings
        .filter((b) => b.currency === cur && b.status !== 'ملغي')
        .reduce((s, b) => s + b.fareAmount, 0);
      const parcelRev = scopedParcels
        .filter((p) => p.currency === cur && p.status !== 'مرتجع/معلق')
        .reduce((s, p) => s + p.shippingFee, 0);
      const openCustodyNet = scopedCustodies
        .filter((c) => c.currency === cur && c.status !== 'مغلقة ومرحلة')
        .reduce((s, c) => s + c.netBalance, 0);
      const ledgerBalance = accounting
        .filter((a) => (scope === 'ALL' || a.branchId === scope) && a.currency === cur)
        .reduce((s, a) => s + (a.debit - a.credit), 0);

      return {
        currency: cur,
        ticketRev,
        parcelRev,
        openCustodyNet,
        ledgerBalance,
      };
    });
  }, [enabledCurrencies, scopedBookings, scopedParcels, scopedCustodies, accounting, scope]);

  // Branch supervision matrix for Marib HQ
  const branchMatrix = useMemo(() => {
    const targetBranches = scope === 'ALL' ? branches : branches.filter((b) => b.id === scope);
    return targetBranches.map((br) => {
      const brBookings = bookings.filter((b) => b.branchId === br.id && b.status !== 'ملغي');
      const brParcelsOut = parcels.filter((p) => p.senderBranchId === br.id);
      const brParcelsIn = parcels.filter((p) => p.receiverBranchId === br.id && p.status !== 'تم التسليم');
      const brOpenCustodies = custodies.filter((c) => c.branchId === br.id && c.status !== 'مغلقة ومرحلة');
      const brSettlements = settlements.filter((s) => s.branchId === br.id);
      const latestSettlement = brSettlements[0];
      const yerVar = (latestSettlement?.currencyTotals || []).reduce(
        (sum, c) => sum + convertToYer(c.variance, c.currency, exchangeRates),
        0
      );

      return {
        branch: br,
        ticketsCount: brBookings.length,
        parcelsOutCount: brParcelsOut.length,
        parcelsPendingIn: brParcelsIn.length,
        openCustodiesCount: brOpenCustodies.length,
        latestStatus: latestSettlement?.reviewStatus || 'لا توجد تسوية',
        yerVariance: yerVar,
      };
    });
  }, [branches, bookings, parcels, custodies, settlements, scope, exchangeRates]);

  const varianceAlerts = settlements.filter((s) => s.reviewStatus === 'يوجد فرق للتسوية');

  const handleExportExcel = async () => {
    try {
      const totalTickets = branchMatrix.reduce((s, r) => s + r.ticketsCount, 0);
      const totalParcelsOut = branchMatrix.reduce((s, r) => s + r.parcelsOutCount, 0);
      const totalParcelsPending = branchMatrix.reduce((s, r) => s + r.parcelsPendingIn, 0);
      const totalOpenCustodies = branchMatrix.reduce((s, r) => s + r.openCustodiesCount, 0);
      const totalVariance = branchMatrix.reduce((s, r) => s + r.yerVariance, 0);

      await exportTableToExcelRTL(
        'ملخص-المتابعة-المركزية-سليم-للنقل.xlsx',
        'المتابعة المركزية',
        ['الكود', 'الفرع / النقطة', 'النوع', 'التذاكر', 'طرود صادرة', 'طرود واردة معلقة', 'عهد مفتوحة', 'آخر تسوية', 'فرق الريال اليمني'],
        branchMatrix.map((row) => [
          row.branch.code,
          row.branch.name,
          row.branch.type === 'hq' ? 'مركز رئيسي' : row.branch.type === 'branch' ? 'فرع' : 'نقطة استلام',
          row.ticketsCount,
          row.parcelsOutCount,
          row.parcelsPendingIn,
          row.openCustodiesCount,
          row.latestStatus,
          row.yerVariance,
        ]),
        {
          totalRows: [
            [
              'الإجمالي',
              `عدد الفروع والنقاط: ${branchMatrix.length}`,
              '',
              totalTickets,
              totalParcelsOut,
              totalParcelsPending,
              totalOpenCustodies,
              '',
              totalVariance,
            ],
          ],
        }
      );
      notify('تم تصدير تقرير المتابعة المركزية إلى Excel');
    } catch {
      notify('تعذر تصدير ملف Excel', 'error');
    }
  };

  const handleExportWord = async () => {
    try {
      const totalTickets = branchMatrix.reduce((s, r) => s + r.ticketsCount, 0);
      const totalParcelsOut = branchMatrix.reduce((s, r) => s + r.parcelsOutCount, 0);
      const totalParcelsPending = branchMatrix.reduce((s, r) => s + r.parcelsPendingIn, 0);
      const totalOpenCustodies = branchMatrix.reduce((s, r) => s + r.openCustodiesCount, 0);
      const totalVariance = branchMatrix.reduce((s, r) => s + r.yerVariance, 0);

      const normRates = normalizeExchangeRates(exchangeRates);
      await exportReportToWordRTL(
        'تقرير-المتابعة-المركزية-سليم-للنقل.docx',
        'تقرير المتابعة والمطابقة المركزية للفروع ونقاط الاستلام',
        `تاريخ التقرير: ${new Date().toLocaleDateString('ar-YE')} — مقاصة قديم/جديد: 1=${normRates.newPerOldRate} | قديم: 1$=${normRates.USD} / 1ر.س=${normRates.SAR} | جديد: 1$=${normRates.usdNew} / 1ر.س=${normRates.sarNew}`,
        ['الكود', 'الفرع / النقطة', 'التذاكر', 'طرود صادرة', 'طرود معلقة', 'عهد مفتوحة', 'حالة التسوية', 'الفرق (YER)'],
        branchMatrix.map((row) => [
          row.branch.code,
          row.branch.name,
          row.ticketsCount,
          row.parcelsOutCount,
          row.parcelsPendingIn,
          row.openCustodiesCount,
          row.latestStatus,
          formatNumber(row.yerVariance),
        ]),
        currencySummary.map(
          (c) =>
            `عملة ${CURRENCY_LABELS[c.currency].name}: إيراد تذاكر ${formatMoney(c.ticketRev, c.currency)} | إيراد طرود ${formatMoney(c.parcelRev, c.currency)} | صافي القيود ${formatMoney(c.ledgerBalance, c.currency)}`
        ),
        {
          totalRows: [
            [
              'الإجمالي',
              `عدد الفروع: ${branchMatrix.length}`,
              totalTickets,
              totalParcelsOut,
              totalParcelsPending,
              totalOpenCustodies,
              '',
              formatMoney(totalVariance, 'YER'),
            ],
          ],
        }
      );
      notify('تم تصدير التقرير الرسمي بصيغة Word');
    } catch {
      notify('تعذر تصدير ملف Word', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Quick Export Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            لوحة المتابعة والمطابقة المركزية — مأرب
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            العملات المعتمدة للعمليات:{' '}
            <strong className="text-[#0F2744]">
              {enabledCurrencies.map((c) => CURRENCY_LABELS[c].name).join(' · ')}
            </strong>
            {enabledCurrencies.includes('YER_NEW') && (
              <>
                {' · '}معادل المقاصة:{' '}
                <span className="font-mono-num font-bold text-[#1D4ED8]">
                  1 قديم = {normalizeExchangeRates(exchangeRates).newPerOldRate} جديد
                </span>
              </>
            )}
            {enabledCurrencies.includes('USD') && (
              <>
                {' · '}الدولار:{' '}
                <span className="font-mono-num font-bold text-[#0F2744]">
                  {exchangeRates.USD} قديم
                  {enabledCurrencies.includes('YER_NEW') ? ` / ${normalizeExchangeRates(exchangeRates).usdNew} جديد` : ''}
                </span>
              </>
            )}
            {enabledCurrencies.includes('SAR') && (
              <>
                {' · '}السعودي:{' '}
                <span className="font-mono-num font-bold text-[#0F2744]">
                  {exchangeRates.SAR} قديم
                  {enabledCurrencies.includes('YER_NEW') ? ` / ${normalizeExchangeRates(exchangeRates).sarNew} جديد` : ''}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="dashboard" label="تعليمات الصفحة" />
          {canPrint && (
            <>
              <button
                onClick={() => void handleExportExcel()}
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
              >
                تصدير Excel (.xlsx)
              </button>
              <button
                onClick={() => void handleExportWord()}
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
              >
                تصدير Word (.docx)
              </button>
              <button
                onClick={() =>
                  setPrintRequest({
                    kind: 'account_statement',
                    title: 'كشف المتابعة المركزية الشامل',
                    partyName: scope === 'ALL' ? 'كافة الفروع ونقاط الاستلام' : branches.find((b) => b.id === scope)?.name,
                  })
                }
                className="px-3 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة / PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Operational KPIs Strip (Single-Elevation Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          onClick={() => setActiveTab('trips')}
          className="text-right bg-white border border-slate-200 hover:border-[#1D4ED8] rounded-lg p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>الرحلات النشطة والمجدولة</span>
            <Bus className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <div className="font-mono-num font-bold text-2xl text-[#0F2744] mt-2">
            {scopedTrips.filter((t) => t.status !== 'ملغاة').length}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            إجمالي التذاكر: <span className="font-mono-num font-semibold">{scopedBookings.filter((b) => b.status !== 'ملغي').length}</span>
          </div>
        </button>

        <button
          onClick={() => setActiveTab('parcels')}
          className="text-right bg-white border border-slate-200 hover:border-[#1D4ED8] rounded-lg p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>الطرود قيد التداول</span>
            <Package className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <div className="font-mono-num font-bold text-2xl text-[#0F2744] mt-2">
            {scopedParcels.filter((p) => p.status !== 'تم التسليم' && p.status !== 'مرتجع/معلق').length}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            تم تسليمها: <span className="font-mono-num font-semibold">{scopedParcels.filter((p) => p.status === 'تم التسليم').length}</span>
          </div>
        </button>

        <button
          onClick={() => setActiveTab('custody')}
          className="text-right bg-white border border-slate-200 hover:border-[#1D4ED8] rounded-lg p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>عهد السائقين المفتوحة</span>
            <Wallet className="w-4 h-4 text-amber-700" />
          </div>
          <div className="font-mono-num font-bold text-2xl text-[#0F2744] mt-2">
            {scopedCustodies.filter((c) => c.status !== 'مغلقة ومرحلة').length}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            مرحلة للكشف: <span className="font-mono-num font-semibold">{scopedCustodies.filter((c) => c.status === 'مغلقة ومرحلة').length}</span>
          </div>
        </button>

        <button
          onClick={() => setActiveTab('settlements')}
          className="text-right bg-white border border-slate-200 hover:border-[#1D4ED8] rounded-lg p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>تسويات بانتظار الاعتماد</span>
            <ClipboardCheck className="w-4 h-4 text-[#0F2744]" />
          </div>
          <div className="font-mono-num font-bold text-2xl text-[#0F2744] mt-2">
            {scopedSettlements.filter((s) => s.reviewStatus === 'قيد المراجعة').length}
          </div>
          <div className="text-xs text-red-700 font-semibold mt-1">
            فروقات متابعة: <span className="font-mono-num">{varianceAlerts.length}</span>
          </div>
        </button>
      </div>

      {/* Multi-Currency Financial Summary Table (YER / SAR / USD Strictly Separated) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#0F2744]" />
            <h2 className="font-display font-bold text-base text-[#0F2744]">
              ملخص الأرصدة والإيرادات حسب العملة (دون خلط)
            </h2>
          </div>
          <button
            onClick={() => setActiveTab('accounting')}
            className="text-xs font-semibold text-[#1D4ED8] hover:underline"
          >
            فتح السجلات والقيود ←
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>العملة</th>
                <th>إيرادات التذاكر</th>
                <th>إيرادات الطرود</th>
                <th>إجمالي الإيراد التشغيلي</th>
                <th>ذمم العهد المفتوحة</th>
                <th>صافي رصيد القيود</th>
              </tr>
            </thead>
            <tbody>
              {currencySummary.map((row) => (
                <tr key={row.currency}>
                  <td className="font-bold text-[#0F2744]">
                    {CURRENCY_LABELS[row.currency].name} ({row.currency})
                  </td>
                  <td className="font-mono-num font-semibold">
                    {formatMoney(row.ticketRev, row.currency)}
                  </td>
                  <td className="font-mono-num font-semibold">
                    {formatMoney(row.parcelRev, row.currency)}
                  </td>
                  <td className="font-mono-num font-bold text-[#1D4ED8]">
                    {formatMoney(row.ticketRev + row.parcelRev, row.currency)}
                  </td>
                  <td className="font-mono-num text-amber-800 font-semibold">
                    {formatMoney(row.openCustodyNet, row.currency)}
                  </td>
                  <td className="font-mono-num font-bold text-[#0F2744]">
                    {formatMoney(row.ledgerBalance, row.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>الإجمالي الموحد المعادل (YER)</td>
                <td className="font-mono-num">
                  {formatMoney(
                    currencySummary.reduce((s, r) => s + convertToYer(r.ticketRev, r.currency, exchangeRates), 0),
                    'YER'
                  )}
                </td>
                <td className="font-mono-num">
                  {formatMoney(
                    currencySummary.reduce((s, r) => s + convertToYer(r.parcelRev, r.currency, exchangeRates), 0),
                    'YER'
                  )}
                </td>
                <td className="font-mono-num text-[#1D4ED8]">
                  {formatMoney(
                    currencySummary.reduce((s, r) => s + convertToYer(r.ticketRev + r.parcelRev, r.currency, exchangeRates), 0),
                    'YER'
                  )}
                </td>
                <td className="font-mono-num text-amber-800">
                  {formatMoney(
                    currencySummary.reduce((s, r) => s + convertToYer(r.openCustodyNet, r.currency, exchangeRates), 0),
                    'YER'
                  )}
                </td>
                <td className="font-mono-num text-[#0F2744]">
                  {formatMoney(
                    currencySummary.reduce((s, r) => s + convertToYer(r.ledgerBalance, r.currency, exchangeRates), 0),
                    'YER'
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Marib Central Variance Alerts */}
      {varianceAlerts.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-2 text-red-900 font-display font-bold text-sm">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <span>تنبيهات مطابقة مأرب — فروقات تسوية تتطلب المعالجة ({varianceAlerts.length})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="erp-table bg-white">
              <thead>
                <tr>
                  <th>رقم التسوية</th>
                  <th>الفرع</th>
                  <th>التاريخ</th>
                  <th>ملاحظة المراجع المركزي</th>
                  <th>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {varianceAlerts.map((stl) => {
                  const brName = branches.find((b) => b.id === stl.branchId)?.name || stl.branchId;
                  return (
                    <tr key={stl.id}>
                      <td className="font-mono-num font-semibold">{stl.settlementNumber}</td>
                      <td>{brName}</td>
                      <td className="font-mono-num">{stl.date}</td>
                      <td className="text-red-800">{stl.maribReviewNote || 'يوجد فرق مالي'}</td>
                      <td>
                        <button
                          onClick={() => setActiveTab('settlements')}
                          className="px-2.5 py-1 rounded bg-[#0F2744] text-white text-xs font-semibold"
                        >
                          مراجعة ومطابقة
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

      {/* Branches & Pickup Points Supervision Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#0F2744]" />
            <h2 className="font-display font-bold text-base text-[#0F2744]">
              جدول رقابة وأداء الفروع ونقاط الاستلام والتسليم
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            إجمالي الفروع والنقاط النشطة: <strong className="font-mono-num">{branches.filter((b) => b.isActive).length}</strong>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>الكود</th>
                <th>الفرع / النقطة</th>
                <th>المدينة</th>
                <th>المسؤول</th>
                <th>التذاكر</th>
                <th>طرود صادرة</th>
                <th>طرود قيد التسليم</th>
                <th>عهد مفتوحة</th>
                <th>حالة آخر تسوية</th>
                <th>فرق التسوية (YER)</th>
              </tr>
            </thead>
            <tbody>
              {branchMatrix.map((row) => (
                <tr key={row.branch.id}>
                  <td className="font-mono-num font-semibold text-[#0F2744]">{row.branch.code}</td>
                  <td className="font-semibold">{row.branch.name}</td>
                  <td>{row.branch.city}</td>
                  <td>{row.branch.managerName}</td>
                  <td className="font-mono-num">{row.ticketsCount}</td>
                  <td className="font-mono-num">{row.parcelsOutCount}</td>
                  <td className="font-mono-num">{row.parcelsPendingIn}</td>
                  <td className="font-mono-num">{row.openCustodiesCount}</td>
                  <td>
                    <StatusTag label={row.latestStatus} />
                  </td>
                  <td
                    className={`font-mono-num font-bold ${
                      row.yerVariance < 0 ? 'text-red-700' : row.yerVariance > 0 ? 'text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {row.yerVariance === 0 ? '0 ر.ي' : formatMoney(row.yerVariance, 'YER')}
                  </td>
                </tr>
              ))}
            </tbody>
            {branchMatrix.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4}>الإجمالي العام للفروع والنقاط ({branchMatrix.length} موقع)</td>
                  <td className="font-mono-num">{branchMatrix.reduce((s, r) => s + r.ticketsCount, 0)}</td>
                  <td className="font-mono-num">{branchMatrix.reduce((s, r) => s + r.parcelsOutCount, 0)}</td>
                  <td className="font-mono-num">{branchMatrix.reduce((s, r) => s + r.parcelsPendingIn, 0)}</td>
                  <td className="font-mono-num">{branchMatrix.reduce((s, r) => s + r.openCustodiesCount, 0)}</td>
                  <td>—</td>
                  <td className="font-mono-num">
                    {formatMoney(branchMatrix.reduce((s, r) => s + r.yerVariance, 0), 'YER')}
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
