import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertTriangle, Download, ExternalLink, FileDown, Printer, X} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {CurrencyCode} from '../types/erp';
import {buildBranchDailyClosing, CURRENCIES} from '../utils/closingCalculations';
import {exportElementToPdfRTL} from '../utils/exporters';
import {
  CURRENCY_LABELS,
  formatDateAr,
  formatDateTimeAr,
  formatDayAndDateAr,
  formatMoney,
  formatNumber,
  formatPaymentDetailLabel,
} from '../utils/formatters';
import {
  buildBonusesPayrollReport,
  buildBranchesPeriodReport,
  buildBusesPeriodReport,
  buildCustomerAccountStatement,
  buildCustodyPeriodReport,
  buildEmployeeAccountStatement,
  buildFinancialAccountingReports,
  buildHrContractsReport,
  buildParcelsPeriodReport,
  buildStaffDriverReport,
  buildTripsPeriodReport,
  buildViolationsPeriodReport,
  convertToYer,
} from '../utils/reportsCalculations';
import {buildDynamicContractForMember} from '../utils/contractTemplates';
import {SalimBrandEmblem} from './BrandEmblem';
import {renderBatchPrintDocument, renderBlankFormTemplate} from './PrintBatchAndBlankTemplates';
import {StepHelpButton} from './StepHelp';

const VerificationBarcode: React.FC<{code: string}> = ({code}) => {
  const bars = Array.from({length: 36}, (_, idx) => {
    const ch = code.charCodeAt(idx % Math.max(code.length, 1)) || 65;
    const width = ((ch + idx * 7) % 3) + 1;
    return {x: idx * 4, w: width, active: (ch + idx) % 2 === 0 || idx % 3 === 0};
  });

  return (
    <div className="inline-flex flex-col items-center">
      <svg width="144" height="28" viewBox="0 0 144 28" aria-label={`رمز التحقق ${code}`}>
        {bars.map((b, i) =>
          b.active ? <rect key={i} x={b.x} y={0} width={b.w} height={24} fill="#0F2744" /> : null
        )}
      </svg>
      <span className="font-mono-num text-[10px] tracking-widest text-slate-700 font-semibold">{code}</span>
    </div>
  );
};

function buildStandalonePrintHtml(
  sheetHtml: string,
  title: string,
  paperMode: 'A4' | '80mm',
  autoTriggerInStandaloneTab = false
): string {
  const pageRule =
    paperMode === '80mm'
      ? '@page { size: 80mm auto; margin: 3mm; }'
      : '@page { size: A4; margin: 10mm; }';

  const containerWidth = paperMode === '80mm' ? '74mm' : '100%';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const resolvedSheetHtml = origin
    ? sheetHtml.replace(/src="\/assets\//g, `src="${origin}/assets/`)
    : sheetHtml;
  const autoPrintScript = autoTriggerInStandaloneTab
    ? `<script>window.addEventListener('load',function(){setTimeout(function(){try{window.focus();window.print();}catch(e){}},180);});</script>`
    : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<title>${title.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</title>
<style>
  ${pageRule}
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    direction: rtl;
    background: #FFFFFF;
    color: #0F172A;
    font-family: 'Cairo', 'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .print-sheet-wrapper {
    width: ${containerWidth};
    margin: 0 auto;
    padding: ${paperMode === '80mm' ? '4px' : '10px'};
  }
  .standalone-toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 12px;
    margin-bottom: 12px;
    background: #F1F5F9;
    border: 1px solid #CBD5E1;
    border-radius: 6px;
    font-size: 12px;
  }
  .standalone-btn {
    background: #0F2744;
    color: #FFFFFF;
    border: 0;
    padding: 7px 14px;
    border-radius: 6px;
    font-weight: 700;
    cursor: pointer;
  }
  @media print {
    .standalone-toolbar, .no-print { display: none !important; }
  }
  .font-display { font-family: 'Cairo', 'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, sans-serif; }
  .font-mono-num { font-family: 'IBM Plex Mono', ui-monospace, Consolas, monospace; font-variant-numeric: tabular-nums; }
  .erp-table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 8px; }
  .erp-table th {
    background-color: #0F2744 !important;
    color: #FFFFFF !important;
    font-weight: 700;
    text-align: right;
    padding: 6px 7px;
    border: 1px solid #1E3A5F;
  }
  .erp-table td {
    padding: 5px 7px;
    border: 1px solid #CBD5E1;
    color: #0F172A;
    vertical-align: middle;
  }
  .erp-table tbody tr:nth-child(even) { background-color: #F8FAFC; }
  .erp-table tfoot td, .erp-table tfoot th {
    background-color: #E2E8F0;
    font-weight: 700;
    border: 1px solid #94A3B8;
    padding: 6px 7px;
  }
  .grid { display: grid; }
  .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .grid-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .gap-2 { gap: 8px; }
  .gap-3 { gap: 12px; }
  .gap-4 { gap: 16px; }
  .gap-6 { gap: 24px; }
  .flex { display: flex; }
  .flex-wrap { flex-wrap: wrap; }
  .items-center { align-items: center; }
  .justify-between { justify-content: space-between; }
  .space-y-4 > * + * { margin-top: 14px; }
  .space-y-2\\.5 > * + * { margin-top: 10px; }
  .space-y-1 > * + * { margin-top: 4px; }
  .border { border: 1px solid #CBD5E1; }
  .border-2 { border: 2px solid #0F2744; }
  .border-t { border-top: 1px solid #CBD5E1; }
  .border-b { border-bottom: 1px solid #CBD5E1; }
  .border-b-2 { border-bottom: 2px solid #0F2744; }
  .border-dashed { border-style: dashed; }
  .border-slate-300 { border-color: #CBD5E1; }
  .border-slate-400 { border-color: #94A3B8; }
  .rounded { border-radius: 6px; }
  .bg-slate-50 { background-color: #F8FAFC; }
  .bg-red-50 { background-color: #FEF2F2; }
  .bg-blue-50 { background-color: #EFF6FF; }
  .bg-\\[\\#0F2744\\] { background-color: #0F2744 !important; color: #FFFFFF !important; }
  .text-white { color: #FFFFFF !important; }
  .text-\\[\\#0F2744\\] { color: #0F2744; }
  .text-\\[\\#1D4ED8\\] { color: #1D4ED8; }
  .text-red-700 { color: #B91C1C; }
  .text-amber-800 { color: #92400E; }
  .text-slate-500 { color: #64748B; }
  .text-slate-600 { color: #475569; }
  .text-slate-700 { color: #334155; }
  .text-xs { font-size: 11.5px; line-height: 1.5; }
  .text-sm { font-size: 13px; line-height: 1.5; }
  .text-base { font-size: 15px; line-height: 1.5; }
  .text-lg { font-size: 18px; line-height: 1.4; }
  .text-\\[11px\\] { font-size: 11px; }
  .text-\\[10px\\] { font-size: 10px; }
  .font-bold { font-weight: 700; }
  .font-semibold { font-weight: 600; }
  .font-medium { font-weight: 500; }
  .text-center { text-align: center; }
  .text-left { text-align: left; }
  .p-2\\.5 { padding: 10px; }
  .p-3 { padding: 12px; }
  .px-3 { padding-left: 12px; padding-right: 12px; }
  .py-1 { padding-top: 4px; padding-bottom: 4px; }
  .pt-2 { padding-top: 8px; }
  .pt-3 { padding-top: 12px; }
  .pt-6 { padding-top: 24px; }
  .pb-2 { padding-bottom: 8px; }
  .pb-4 { padding-bottom: 16px; }
  .mt-0\\.5 { margin-top: 2px; }
  .mt-1 { margin-top: 4px; }
  .inline-block { display: inline-block; }
  .inline-flex { display: inline-flex; }
  .flex-col { flex-direction: column; }
  .shrink-0 { flex-shrink: 0; }
  .w-28 { width: 112px; }
  .h-5 { height: 20px; }
  .h-6 { height: 24px; }
  .h-7 { height: 28px; }
  .h-8 { height: 32px; }
  .h-9 { height: 36px; }
  .h-10 { height: 40px; }
  .h-12 { height: 48px; }
  .h-16 { height: 64px; }
  .tracking-widest { letter-spacing: 0.08em; }
  tr { break-inside: avoid; }
  .print-page-break { page-break-after: always; break-after: page; }
  @media print { .print-page-break { page-break-after: always; break-after: page; } }
</style>
${autoPrintScript}
</head>
<body>
  <div class="print-sheet-wrapper">
    <div class="standalone-toolbar no-print">
      <span><strong>سليم للنقل</strong> — معاينة الطباعة المباشرة (${paperMode})</span>
      <button class="standalone-btn" onclick="window.print()">طباعة / حفظ كملف PDF</button>
    </div>
    ${resolvedSheetHtml}
  </div>
</body>
</html>`;
}

export const PrintModal: React.FC = () => {
  const {
    printRequest,
    setPrintRequest,
    branches,
    trips,
    bookings,
    parcels,
    custodies,
    settlements,
    accounting,
    staff,
    contracts,
    violations,
    bonuses,
    payrolls,
    users,
    exchangeRates,
    settings,
    enabledCurrencies,
    notify,
  } = useErp();

  const [paperMode, setPaperMode] = useState<'A4' | '80mm'>(settings.printerFormat || 'A4');
  const [printFallbackAlert, setPrintFallbackAlert] = useState(false);
  const [standaloneBlobUrl, setStandaloneBlobUrl] = useState<string | null>(null);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPaperMode(settings.printerFormat || 'A4');
    setPrintFallbackAlert(false);
  }, [settings.printerFormat, printRequest]);

  // Keep dynamic @page CSS synchronized with selected paperMode (A4 vs 80mm thermal)
  useEffect(() => {
    if (!printRequest) return;
    let styleEl = document.getElementById('salim-dynamic-page-style') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'salim-dynamic-page-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent =
      paperMode === '80mm'
        ? `@media print { @page { size: 80mm auto; margin: 3mm; } #salim-print-sheet-card { max-width: 74mm !important; margin: 0 auto !important; } }`
        : `@media print { @page { size: A4; margin: 10mm; } }`;
  }, [printRequest, paperMode]);

  // Build standalone printable blob URL whenever sheet content or paper mode updates
  useEffect(() => {
    if (!printRequest) {
      setStandaloneBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    const timer = setTimeout(() => {
      if (!sheetRef.current) return;
      const html = buildStandalonePrintHtml(sheetRef.current.innerHTML, printRequest.title, paperMode, true);
      const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
      const nextUrl = URL.createObjectURL(blob);
      setStandaloneBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
    }, 60);

    return () => clearTimeout(timer);
  }, [printRequest, paperMode, bookings, parcels, settlements, accounting, custodies, trips, staff, contracts, violations, bonuses, payrolls]);

  // Synchronous user-activated direct printing with automatic iframe fallback & sandbox detection
  const executeDirectPrint = useCallback(() => {
    if (!sheetRef.current || !printRequest) return;
    setPrintFallbackAlert(false);

    let beforePrintFired = false;
    const onBeforePrint = () => {
      beforePrintFired = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, {once: true});

    const startedAt = Date.now();
    try {
      // 1. Primary synchronous main-window print (preserves transient user activation)
      window.focus();
      window.print();
    } catch {
      // ignore and fall through
    }
    const elapsed = Date.now() - startedAt;

    // If main window print dialog blocked execution or fired beforeprint, print succeeded
    if (beforePrintFired || elapsed > 80) {
      window.removeEventListener('beforeprint', onBeforePrint);
      notify('تم إرسال المستند إلى مربع حوار الطابعة');
      return;
    }

    // 2. Fallback: synchronous document.write iframe print (still inside the same click gesture!)
    let iframePrintFired = false;
    try {
      const existing = document.getElementById('salim-print-frame');
      if (existing) existing.remove();

      const iframe = document.createElement('iframe');
      iframe.id = 'salim-print-frame';
      iframe.style.position = 'fixed';
      iframe.style.left = '-9999px';
      iframe.style.top = '0';
      iframe.style.width = paperMode === '80mm' ? '80mm' : '210mm';
      iframe.style.height = '297mm';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      const win = iframe.contentWindow;
      if (doc && win) {
        doc.open();
        doc.write(buildStandalonePrintHtml(sheetRef.current.innerHTML, printRequest.title, paperMode, false));
        doc.close();

        const onFrameBeforePrint = () => {
          iframePrintFired = true;
        };
        win.addEventListener('beforeprint', onFrameBeforePrint, {once: true});
        const t1 = Date.now();
        win.focus();
        win.print();
        if (Date.now() - t1 > 80) {
          iframePrintFired = true;
        }
      }
      setTimeout(() => {
        iframe.remove();
      }, 3000);
    } catch {
      // ignore
    }

    window.removeEventListener('beforeprint', onBeforePrint);

    if (iframePrintFired) {
      notify('تم فتح الطابعة بنجاح');
    } else {
      // Sandbox preview blocked both window.print() and iframe.print() -> show clear standalone-tab fallback
      setPrintFallbackAlert(true);
      notify('المتصفح داخل إطار المعاينة منع الطباعة المباشرة — اضغط «طباعة من نافذة مستقلة» باللون الأزرق', 'warning');
    }
  }, [paperMode, printRequest, notify]);

  useEffect(() => {
    if (printRequest && settings.autoPrintOnOpen) {
      const timer = setTimeout(() => {
        try {
          window.print();
        } catch {
          // ignore if gesture required
        }
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [printRequest, settings.autoPrintOnOpen]);

  const docCode = useMemo(() => {
    if (!printRequest) return 'SLM-DOC';
    if (printRequest.kind === 'parcel_waybill') {
      return parcels.find((p) => p.id === printRequest.recordId)?.trackingNumber || 'SLM-PRC';
    }
    if (printRequest.kind === 'ticket') {
      return bookings.find((b) => b.id === printRequest.recordId)?.ticketNumber || 'SLM-TKT';
    }
    if (printRequest.kind === 'trip_manifest') {
      return trips.find((t) => t.id === printRequest.recordId)?.tripNumber || 'SLM-TRP';
    }
    if (printRequest.kind === 'voucher') {
      return accounting.find((a) => a.id === printRequest.recordId)?.voucherNumber || 'SLM-VCH';
    }
    if (printRequest.kind === 'custody_sheet') {
      return custodies.find((c) => c.id === printRequest.recordId)?.custodyNumber || 'SLM-CST';
    }
    if (printRequest.kind === 'settlement_report') {
      return settlements.find((s) => s.id === printRequest.recordId)?.settlementNumber || 'SLM-STL';
    }
    if (printRequest.kind === 'employment_contract') {
      return contracts.find((c) => c.id === printRequest.recordId)?.contractNumber || 'SLM-CNT';
    }
    if (printRequest.kind === 'violation_notice') {
      return violations.find((v) => v.id === printRequest.recordId)?.violationNumber || 'SLM-VIO';
    }
    if (printRequest.kind === 'bonus_voucher') {
      return bonuses.find((b) => b.id === printRequest.recordId)?.bonusNumber || 'SLM-BNS';
    }
    if (printRequest.kind === 'payroll_sheet') {
      return payrolls.find((p) => p.id === printRequest.recordId)?.payrollNumber || 'SLM-PAY';
    }
    if (printRequest.kind === 'payslip') {
      const sheet = payrolls.find((p) => p.id === printRequest.recordId);
      const line = sheet?.lines.find((l) => l.staffId === printRequest.selectedStaffId);
      return `${sheet?.payrollNumber || 'SLM-PAY'}-${line?.employeeCode || 'SLIP'}`;
    }
    if (printRequest.kind === 'account_statement') {
      return `SLM-STMT-${(printRequest.statementMode || 'ACC').toUpperCase()}`;
    }
    if (printRequest.kind === 'staff_driver_report') {
      const stf = staff.find((s) => s.id === (printRequest.selectedStaffId || printRequest.recordId));
      return `STF-${stf?.employeeCode || 'REPORT'}`;
    }
    if (printRequest.kind === 'daily_report') {
      return `DAY-${printRequest.reportDate || new Date().toISOString().slice(0, 10)}`;
    }
    if (printRequest.kind === 'period_report') {
      return `RPT-${(printRequest.reportCategory || 'GEN').toUpperCase()}-${printRequest.startDate || new Date().toISOString().slice(0, 10)}`;
    }
    if (printRequest.kind === 'blank_form') {
      return `SLM-BLANK-${(printRequest.blankFormType || 'FORM').toUpperCase()}`;
    }
    if (printRequest.kind === 'batch_print') {
      return `SLM-BATCH-${(printRequest.batchPrintType || 'ALL').toUpperCase()}`;
    }
    return 'SLM-TEST-PRT';
  }, [printRequest, parcels, bookings, trips, accounting, custodies, settlements, contracts, violations, bonuses, payrolls, staff]);

  const handleDownloadPdf = async () => {
    if (!sheetRef.current || !printRequest) return;
    setPdfGenerating(true);
    try {
      await exportElementToPdfRTL(sheetRef.current, `${docCode}.pdf`, paperMode);
      notify('تم إنشاء وتنزيل ملف PDF بنجاح');
    } catch {
      notify('تعذر إنشاء PDF مباشرة — يمكنك استخدام زر الطباعة أو الصفحة المستقلة لحفظ PDF', 'warning');
    } finally {
      setPdfGenerating(false);
    }
  };

  if (!printRequest) return null;

  const getBranchName = (id?: string) => branches.find((b) => b.id === id)?.name || id || '—';

  const renderBody = () => {
    switch (printRequest.kind) {
      case 'printer_test': {
        return (
          <div className="space-y-4 text-xs">
            <div className="border-2 border-[#0F2744] bg-slate-50 p-3 rounded">
              <div className="font-display font-bold text-sm text-[#0F2744]">
                اختبار جاهزية الطابعة وجودة المخرجات العربية ({paperMode})
              </div>
              <p className="text-slate-700 mt-1">
                هذه الصفحة تتحقق من سلامة الطباعة العربية من اليمين إلى اليسار (RTL)، وضوح الحدود الجدولية، والأرقام المحاسبية قبل الطباعة الفعلية أو التصدير إلى PDF.
              </p>
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>البند المختبر</th>
                  <th>القيمة المرجعية</th>
                  <th>النتيجة</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>دعم الخطوط العربية والتشكيل</td>
                  <td>سليم للنقل الداخلي والطرود — مأرب · تعز · عدن · شبوة</td>
                  <td className="font-bold text-[#1D4ED8]">سليم ومقروء</td>
                </tr>
                <tr>
                  <td>تناسق الأرقام والعملات</td>
                  <td className="font-mono-num">
                    {enabledCurrencies
                      .map((c) =>
                        c === 'YER'
                          ? '125,500 ر.ي قديم'
                          : c === 'YER_NEW'
                          ? '382,775 ر.ي جديد'
                          : c === 'SAR'
                          ? '450.00 ر.س'
                          : '185.00 $'
                      )
                      .join(' | ')}
                  </td>
                  <td className="font-bold text-[#1D4ED8]">منضبط جدولياً</td>
                </tr>
                <tr>
                  <td>مقاس الورق المحدد</td>
                  <td className="font-mono-num">{paperMode === 'A4' ? 'A4 (210 × 297 مم)' : 'حراري 80 مم'}</td>
                  <td className="font-bold text-[#0F2744]">جاهز للطباعة</td>
                </tr>
              </tbody>
            </table>
          </div>
        );
      }

      case 'daily_report': {
        const targetDate = printRequest.reportDate || new Date().toISOString().slice(0, 10);
        const scope = printRequest.branchScopeId || settings.activeBranchId;
        const curScope = printRequest.currencyScope || 'ALL';
        const visibleBranches = scope === 'ALL' ? branches : branches.filter((b) => b.id === scope);
        const branchClosings = visibleBranches.map((br) =>
          buildBranchDailyClosing(br, targetDate, {bookings, parcels, accounting, custodies, settlements})
        );

        const dayTrips = trips.filter(
          (t) =>
            t.departureDate === targetDate &&
            (scope === 'ALL' || t.originBranchId === scope || t.destinationBranchId === scope)
        );
        const dayBookings = bookings.filter(
          (b) => b.createdAt.slice(0, 10) === targetDate && (scope === 'ALL' || b.branchId === scope)
        );
        const dayParcels = parcels.filter(
          (p) =>
            (p.createdAt.slice(0, 10) === targetDate || p.updatedAt.slice(0, 10) === targetDate) &&
            (scope === 'ALL' || p.senderBranchId === scope || p.receiverBranchId === scope)
        );

        const activePrintCurrencies = curScope === 'ALL' ? CURRENCIES : ([curScope] as CurrencyCode[]);

        const consolidatedCurrencies = activePrintCurrencies.map((cur) => {
          let ticketTotal = 0;
          let parcelTotal = 0;
          let otherReceipts = 0;
          let totalRevenue = 0;
          let branchExpenses = 0;
          let expectedNet = 0;
          let remittedAmount = 0;
          let variance = 0;
          for (const bc of branchClosings) {
            const d = bc.currencies[cur];
            ticketTotal += d.ticketRevenue;
            parcelTotal += d.parcelRevenue;
            otherReceipts += d.otherReceipts + d.parcelCodGoodsCollected;
            totalRevenue += d.totalRevenue;
            branchExpenses += d.branchExpenses;
            expectedNet += d.expectedNet;
            remittedAmount += d.remittedAmount;
            variance += d.variance;
          }
          return {
            currency: cur,
            ticketTotal,
            parcelTotal,
            otherReceipts,
            totalRevenue,
            branchExpenses,
            expectedNet,
            remittedAmount,
            variance,
          };
        }).filter(
          (c) =>
            curScope !== 'ALL' ||
            enabledCurrencies.includes(c.currency) ||
            c.totalRevenue !== 0 ||
            c.branchExpenses !== 0 ||
            c.remittedAmount !== 0 ||
            c.variance !== 0
        );

        const matrixRows = branchClosings.flatMap((bc) =>
          activePrintCurrencies.map((cur) => ({
            branchName: bc.branch.name,
            closingStatus: bc.closingStatus,
            remittanceRef: bc.settlement?.remittanceReference,
            detail: bc.currencies[cur],
          })).filter(
            (r) =>
              r.detail.totalRevenue !== 0 ||
              r.detail.branchExpenses !== 0 ||
              r.detail.remittedAmount !== 0 ||
              r.detail.variance !== 0
          )
        );

        const auditItems = branchClosings.flatMap((bc) =>
          bc.lineItems
            .filter((item) => curScope === 'ALL' || item.currency === curScope)
            .map((item) => ({...item, branchName: bc.branch.name}))
        );

        return (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-4 gap-2 border border-slate-300 bg-slate-50 p-2.5 text-center rounded">
              <div>
                <div className="text-slate-500">تاريخ الإقفال</div>
                <div className="font-mono-num font-bold text-[#0F2744]">{targetDate}</div>
              </div>
              <div>
                <div className="text-slate-500">الرحلات</div>
                <div className="font-mono-num font-bold">{dayTrips.length}</div>
              </div>
              <div>
                <div className="text-slate-500">التذاكر</div>
                <div className="font-mono-num font-bold">{dayBookings.length}</div>
              </div>
              <div>
                <div className="text-slate-500">الطرود</div>
                <div className="font-mono-num font-bold">{dayParcels.length}</div>
              </div>
            </div>

            <div className="font-display font-bold text-sm text-[#0F2744]">
              1. الملخص الموحد للإيرادات والمصروفات والفروقات حسب العملة
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>العملة</th>
                  <th>التذاكر</th>
                  <th>الطرود</th>
                  <th>مقبوضات أخرى</th>
                  <th>إجمالي الإيرادات</th>
                  <th>المصروفات والعهد (−)</th>
                  <th>الصافي المستحق</th>
                  <th>المورد فعلياً</th>
                  <th>الفارق</th>
                </tr>
              </thead>
              <tbody>
                {consolidatedCurrencies.map((c) => (
                  <tr key={c.currency}>
                    <td className="font-bold">{CURRENCY_LABELS[c.currency].name}</td>
                    <td className="font-mono-num">{formatMoney(c.ticketTotal, c.currency)}</td>
                    <td className="font-mono-num">{formatMoney(c.parcelTotal, c.currency)}</td>
                    <td className="font-mono-num">{formatMoney(c.otherReceipts, c.currency)}</td>
                    <td className="font-mono-num font-bold">{formatMoney(c.totalRevenue, c.currency)}</td>
                    <td className="font-mono-num text-red-700">{formatMoney(c.branchExpenses, c.currency)}</td>
                    <td className="font-mono-num font-bold">{formatMoney(c.expectedNet, c.currency)}</td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">{formatMoney(c.remittedAmount, c.currency)}</td>
                    <td className={`font-mono-num font-bold ${c.variance < 0 ? 'text-red-700' : 'text-[#0F2744]'}`}>
                      {c.variance === 0 ? 'مطابق (0)' : formatMoney(c.variance, c.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>الإجمالي الموحد (معادل YER)</td>
                  <td className="font-mono-num">
                    {formatMoney(consolidatedCurrencies.reduce((s, c) => s + convertToYer(c.ticketTotal, c.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(consolidatedCurrencies.reduce((s, c) => s + convertToYer(c.parcelTotal, c.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(consolidatedCurrencies.reduce((s, c) => s + convertToYer(c.otherReceipts, c.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(consolidatedCurrencies.reduce((s, c) => s + convertToYer(c.totalRevenue, c.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num text-red-700">
                    {formatMoney(consolidatedCurrencies.reduce((s, c) => s + convertToYer(c.branchExpenses, c.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(consolidatedCurrencies.reduce((s, c) => s + convertToYer(c.expectedNet, c.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num text-[#1D4ED8]">
                    {formatMoney(consolidatedCurrencies.reduce((s, c) => s + convertToYer(c.remittedAmount, c.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(consolidatedCurrencies.reduce((s, c) => s + convertToYer(c.variance, c.currency, exchangeRates), 0), 'YER')}
                  </td>
                </tr>
              </tfoot>
            </table>

            {matrixRows.length > 0 && (
              <>
                <div className="font-display font-bold text-sm text-[#0F2744]">
                  2. تفصيل الإقفال اليومي حسب الفروع والعملات
                </div>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>الفرع / النقطة</th>
                      <th>العملة</th>
                      <th>التذاكر</th>
                      <th>الطرود</th>
                      <th>إجمالي الإيرادات</th>
                      <th>المصروفات</th>
                      <th>الصافي المستحق</th>
                      <th>المورد فعلياً</th>
                      <th>الفارق</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrixRows.map((r, idx) => (
                      <tr key={`${r.branchName}-${r.detail.currency}-${idx}`}>
                        <td className="font-semibold">{r.branchName}</td>
                        <td className="font-mono-num font-bold">{r.detail.currency}</td>
                        <td className="font-mono-num">{formatMoney(r.detail.ticketRevenue, r.detail.currency)}</td>
                        <td className="font-mono-num">{formatMoney(r.detail.parcelRevenue, r.detail.currency)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(r.detail.totalRevenue, r.detail.currency)}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(r.detail.branchExpenses, r.detail.currency)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(r.detail.expectedNet, r.detail.currency)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(r.detail.remittedAmount, r.detail.currency)}</td>
                        <td className={`font-mono-num font-bold ${r.detail.variance < 0 ? 'text-red-700' : ''}`}>
                          {r.detail.variance === 0 ? 'مطابق (0)' : formatMoney(r.detail.variance, r.detail.currency)}
                        </td>
                        <td>{r.closingStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    {CURRENCIES.filter((cur) => matrixRows.some((m) => m.detail.currency === cur)).map((cur) => {
                      const sub = matrixRows.filter((m) => m.detail.currency === cur);
                      return (
                        <tr key={`mat-sum-${cur}`}>
                          <td>إجمالي الفروع ({cur})</td>
                          <td className="font-mono-num">{cur}</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.detail.ticketRevenue, 0), cur)}</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.detail.parcelRevenue, 0), cur)}</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.detail.totalRevenue, 0), cur)}</td>
                          <td className="font-mono-num text-red-700">{formatMoney(sub.reduce((s, r) => s + r.detail.branchExpenses, 0), cur)}</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.detail.expectedNet, 0), cur)}</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.detail.remittedAmount, 0), cur)}</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.detail.variance, 0), cur)}</td>
                          <td>—</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                </table>
              </>
            )}

            {auditItems.length > 0 && (
              <>
                <div className="font-display font-bold text-sm text-[#0F2744]">
                  3. كشف الإيرادات والمصروفات التفصيلي ({auditItems.length} بند)
                </div>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>الفرع</th>
                      <th>المصدر</th>
                      <th>المرجع</th>
                      <th>الطرف</th>
                      <th>البيان</th>
                      <th>إيراد (+)</th>
                      <th>مصروف (−)</th>
                      <th>العملة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditItems.map((item) => (
                      <tr key={item.id}>
                        <td>{item.branchName}</td>
                        <td>{item.source}</td>
                        <td className="font-mono-num font-semibold">{item.reference}</td>
                        <td>{item.party}</td>
                        <td>{item.description}</td>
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
                    {CURRENCIES.filter((cur) => auditItems.some((i) => i.currency === cur)).map((cur) => {
                      const rev = auditItems
                        .filter((i) => i.currency === cur && i.direction === 'revenue')
                        .reduce((s, i) => s + i.amount, 0);
                      const exp = auditItems
                        .filter((i) => i.currency === cur && i.direction === 'expense')
                        .reduce((s, i) => s + i.amount, 0);
                      return (
                        <tr key={`aud-${cur}`}>
                          <td colSpan={5}>إجمالي الكشف التفصيلي ({CURRENCY_LABELS[cur].name})</td>
                          <td className="font-mono-num text-[#1D4ED8]">{formatMoney(rev, cur)}</td>
                          <td className="font-mono-num text-red-700">{formatMoney(exp, cur)}</td>
                          <td className="font-mono-num">{cur}</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                </table>
              </>
            )}
          </div>
        );
      }

      case 'parcel_waybill': {
        const parcel = parcels.find((p) => p.id === printRequest.recordId);
        if (!parcel) return <p>لم يتم العثور على بوليصة الطرد.</p>;
        const paymentDetail = formatPaymentDetailLabel({
          paymentMethod: parcel.paymentMethod,
          cashPaymentMode: parcel.cashPaymentMode,
          boardingAlightingTiming: parcel.boardingAlightingTiming,
          paidNowAmount: parcel.paidAtSendAmount,
          remainingAmount: parcel.dueAtReceiveAmount,
          currency: parcel.currency,
          transferDestinationType: parcel.transferDestinationType,
          transferTargetName: parcel.transferTargetName,
          transferRef: parcel.transferRef,
        });

        if (paperMode === '80mm') {
          return (
            <div className="space-y-2.5 text-xs border border-slate-300 p-3">
              <div className="text-center border-b border-dashed border-slate-400 pb-2">
                <div className="font-bold text-sm text-[#0F2744]">بوليصة شحن طرد</div>
                <div className="font-mono-num font-bold text-base mt-0.5">{parcel.trackingNumber}</div>
                {(parcel.parcelVoucherNumber || parcel.receiptVoucherNumber) && (
                  <div className="text-[11px] font-mono-num text-slate-700 mt-0.5">
                    {parcel.parcelVoucherNumber && <span>سند طرد: {parcel.parcelVoucherNumber}</span>}
                    {parcel.parcelVoucherNumber && parcel.receiptVoucherNumber && <span> · </span>}
                    {parcel.receiptVoucherNumber && <span>سند قبض: {parcel.receiptVoucherNumber}</span>}
                  </div>
                )}
                <div className="text-[11px] text-slate-600">{formatDateTimeAr(parcel.createdAt)}</div>
              </div>
              <div className="space-y-1 border-b border-dashed border-slate-400 pb-2">
                <div><strong>من:</strong> {getBranchName(parcel.senderBranchId)}</div>
                <div><strong>إلى:</strong> {getBranchName(parcel.receiverBranchId)}</div>
                <div><strong>المرسل:</strong> {parcel.senderName} ({parcel.senderPhone})</div>
                <div><strong>المستلم:</strong> {parcel.receiverName} ({parcel.receiverPhone})</div>
                <div><strong>المحتوى:</strong> {parcel.parcelType} ({parcel.quantity} قطعة / {parcel.weightKg} كجم)</div>
                {parcel.temporaryDropoff && (
                  <div className="text-amber-800 font-semibold">
                    <strong>نقطة مؤقتة:</strong> {parcel.temporaryDropoff.pointName} ({parcel.temporaryDropoff.contactName})
                  </div>
                )}
              </div>
              <div className="space-y-1 font-bold">
                {(parcel.discountAmount || 0) > 0 && (
                  <>
                    <div className="flex justify-between text-[11px] font-normal text-slate-600">
                      <span>الأجرة الأساسية:</span>
                      <span className="font-mono-num">{formatMoney(parcel.originalShippingFee ?? parcel.shippingFee + (parcel.discountAmount || 0), parcel.currency)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] font-semibold text-amber-800">
                      <span>خصم معتمد ({parcel.discountVoucherNumber || 'خصم'}):</span>
                      <span className="font-mono-num">− {formatMoney(parcel.discountAmount || 0, parcel.currency)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between">
                  <span>صافي أجرة النقل:</span>
                  <span className="font-mono-num">{formatMoney(parcel.shippingFee, parcel.currency)}</span>
                </div>
                {parcel.codAmount > 0 && (
                  <div className="flex justify-between">
                    <span>تحصيل (COD):</span>
                    <span className="font-mono-num">{formatMoney(parcel.codAmount, parcel.currency)}</span>
                  </div>
                )}
                <div className="text-[11px] text-slate-700">
                  <strong>الدفع:</strong> {parcel.paymentType} — {paymentDetail}
                </div>
              </div>
            </div>
          );
        }

        return (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 border-2 border-[#0F2744] bg-slate-50 p-3 rounded">
              <div>
                <div className="text-slate-500">رقم التتبع / البوليصة</div>
                <div className="font-mono-num font-bold text-sm text-[#0F2744]">{parcel.trackingNumber}</div>
              </div>
              <div>
                <div className="text-slate-500">رقم سند الرسالة/الطرد</div>
                <div className="font-mono-num font-bold text-sm text-[#0F2744]">{parcel.parcelVoucherNumber || '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">رقم سند القبض</div>
                <div className="font-mono-num font-bold text-sm text-[#1D4ED8]">{parcel.receiptVoucherNumber || '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">تاريخ ووقت الاستلام</div>
                <div className="font-mono-num font-semibold">{formatDayAndDateAr(parcel.createdAt)}</div>
              </div>
              <div>
                <div className="text-slate-500">الحالة الحالية</div>
                <div className="font-bold text-[#1D4ED8]">{parcel.status}</div>
              </div>
            </div>

            <table className="erp-table">
              <thead>
                <tr>
                  <th colSpan={2}>بيانات المرسل وفرع الإرسال</th>
                  <th colSpan={2}>بيانات المستلم وفرع الاستلام</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50 w-28">فرع الإرسال</td>
                  <td>{getBranchName(parcel.senderBranchId)}</td>
                  <td className="font-semibold bg-slate-50 w-28">فرع الاستلام</td>
                  <td>{getBranchName(parcel.receiverBranchId)}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">اسم المرسل</td>
                  <td className="font-bold">{parcel.senderName}</td>
                  <td className="font-semibold bg-slate-50">اسم المستلم</td>
                  <td className="font-bold">{parcel.receiverName}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">هاتف المرسل</td>
                  <td className="font-mono-num">{parcel.senderPhone}</td>
                  <td className="font-semibold bg-slate-50">هاتف المستلم</td>
                  <td className="font-mono-num">{parcel.receiverPhone}</td>
                </tr>
              </tbody>
            </table>

            <table className="erp-table">
              <thead>
                <tr>
                  <th>نوع الطرد</th>
                  <th>الوصف والملاحظات</th>
                  <th>العدد</th>
                  <th>الوزن (كجم)</th>
                  <th>أجرة النقل</th>
                  <th>مبلغ التحصيل (COD)</th>
                  <th>تفاصيل الدفع</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-semibold">{parcel.parcelType}</td>
                  <td>{parcel.description || '—'}</td>
                  <td className="font-mono-num">{parcel.quantity}</td>
                  <td className="font-mono-num">{parcel.weightKg}</td>
                  <td className="font-mono-num font-bold">
                    {formatMoney(parcel.shippingFee, parcel.currency)}
                    {(parcel.discountAmount || 0) > 0 && (
                      <div className="text-[10px] font-normal text-amber-800">
                        قبل الخصم: {formatMoney(parcel.originalShippingFee ?? parcel.shippingFee + (parcel.discountAmount || 0), parcel.currency)} · خصم: {formatMoney(parcel.discountAmount || 0, parcel.currency)}
                      </div>
                    )}
                  </td>
                  <td className="font-mono-num font-bold">
                    {parcel.codAmount > 0 ? formatMoney(parcel.codAmount, parcel.currency) : '0'}
                  </td>
                  <td>
                    <div className="font-bold">{parcel.paymentType}</div>
                    <div className="text-[10px] text-slate-600">{paymentDetail}</div>
                  </td>
                </tr>
              </tbody>
            </table>

            {(parcel.discountAmount || 0) > 0 && (
              <div className="border border-amber-300 bg-amber-50 p-2.5 rounded text-[11px] text-amber-950">
                <strong>إشعار خصم بعد إصدار البوليصة ({parcel.discountVoucherNumber || 'معتمد'}):</strong> تم اعتماد خصم قدره{' '}
                <span className="font-mono-num font-bold">{formatMoney(parcel.discountAmount || 0, parcel.currency)}</span> من أصل{' '}
                <span className="font-mono-num">{formatMoney(parcel.originalShippingFee ?? parcel.shippingFee + (parcel.discountAmount || 0), parcel.currency)}</span>{' '}
                ليصبح الصافي <span className="font-mono-num font-bold">{formatMoney(parcel.shippingFee, parcel.currency)}</span>
                {parcel.discountReason ? ` — السبب: ${parcel.discountReason}` : ''}
                {parcel.discountAppliedBy ? ` (اعتماد: ${parcel.discountAppliedBy})` : ''}.
              </div>
            )}

            {parcel.branchArrivalConfirmed && (
              <div className="border border-blue-200 bg-blue-50 p-2.5 rounded text-[11px]">
                <strong>تأكيد استلام مدير الفرع:</strong> تم تأكيد استلام الطرد في فرع الوصول بواسطة ({parcel.branchArrivalConfirmedBy}) بتاريخ{' '}
                <span className="font-mono-num">{formatDayAndDateAr(parcel.branchArrivalConfirmedAt || parcel.updatedAt)}</span>
              </div>
            )}

            {parcel.temporaryDropoff && (
              <div className="border border-amber-300 bg-amber-50 p-2.5 rounded text-[11px] text-amber-950">
                <strong>نقطة تسليم مؤقتة (لإغلاق النقطة المستهدفة):</strong>{' '}
                {parcel.temporaryDropoff.pointName} — المستلم المؤقت: {parcel.temporaryDropoff.contactName} ({parcel.temporaryDropoff.contactPhone}) ·
                بيد السائق: {parcel.temporaryDropoff.handedOverByDriver} · السبب: {parcel.temporaryDropoff.reason}
              </div>
            )}

            <div className="grid grid-cols-3 gap-4 pt-6 text-center text-xs">
              <div className="border-t border-slate-400 pt-2">توقيع موظف الاستلام</div>
              <div className="border-t border-slate-400 pt-2">توقيع المرسل</div>
              <div className="border-t border-slate-400 pt-2">توقيع المستلم عند التسليم</div>
            </div>
          </div>
        );
      }

      case 'ticket': {
        const ticket = bookings.find((b) => b.id === printRequest.recordId);
        if (!ticket) return <p>لم يتم العثور على بيانات التذكرة.</p>;
        const trip = ticket.tripId ? trips.find((t) => t.id === ticket.tripId) : undefined;
        const isGeneral = ticket.bookingType === 'general' || !trip;
        const routeText = trip
          ? trip.routeLabel
          : `${getBranchName(ticket.originBranchId || ticket.branchId)} ← ${getBranchName(ticket.destinationBranchId)}`;
        const paymentDetail = formatPaymentDetailLabel({
          paymentMethod: ticket.paymentMethod,
          cashPaymentMode: ticket.cashPaymentMode,
          boardingAlightingTiming: ticket.boardingAlightingTiming,
          paidNowAmount: ticket.paidNowAmount,
          remainingAmount: ticket.remainingAmount,
          currency: ticket.currency,
          transferDestinationType: ticket.transferDestinationType,
          transferTargetName: ticket.transferTargetName,
          transferRef: ticket.transferRef,
        });

        if (paperMode === '80mm') {
          return (
            <div className="space-y-2.5 text-xs border border-slate-300 p-3">
              <div className="text-center border-b border-dashed border-slate-400 pb-2">
                <div className="font-bold text-sm text-[#0F2744]">
                  {isGeneral ? 'إيصال حجز عام (حسب الوجهة)' : 'تذكرة سفر راكب'}
                </div>
                <div className="font-mono-num font-bold text-base">{ticket.ticketNumber}</div>
                <div className="font-mono-num text-[11px]">
                  {trip ? trip.tripNumber : 'بانتظار الإلحاق برحلة'}
                </div>
              </div>
              <div className="space-y-1 border-b border-dashed border-slate-400 pb-2">
                <div><strong>الراكب:</strong> {ticket.passengerName}</div>
                <div><strong>الهاتف:</strong> {ticket.passengerPhone}</div>
                <div><strong>المقعد:</strong> {ticket.seatNumber ? `#${ticket.seatNumber}` : 'حجز عام (بدون مقعد)'}</div>
                <div><strong>المسار/الوجهة:</strong> {routeText}</div>
                {trip && (
                  <>
                    <div><strong>الانطلاق:</strong> {trip.departureDate} الساعة {trip.departureTime}</div>
                    <div><strong>الحافلة:</strong> {trip.vehicleCode} ({trip.vehiclePlate})</div>
                  </>
                )}
              </div>
              <div className="space-y-1">
                {(ticket.discountAmount || 0) > 0 && (
                  <>
                    <div className="flex justify-between text-[11px] text-slate-600">
                      <span>الأجرة الأساسية:</span>
                      <span className="font-mono-num">{formatMoney(ticket.originalFareAmount ?? ticket.fareAmount + (ticket.discountAmount || 0), ticket.currency)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] font-semibold text-amber-800">
                      <span>خصم ({ticket.discountVoucherNumber || 'معتمد'}):</span>
                      <span className="font-mono-num">− {formatMoney(ticket.discountAmount || 0, ticket.currency)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between font-bold text-sm">
                  <span>صافي الأجرة:</span>
                  <span className="font-mono-num">{formatMoney(ticket.fareAmount, ticket.currency)}</span>
                </div>
                <div className="text-[11px] text-slate-700">{paymentDetail}</div>
              </div>
            </div>
          );
        }

        return (
          <div className="space-y-4 text-xs">
            <table className="erp-table">
              <thead>
                <tr>
                  <th colSpan={4}>
                    {isGeneral ? 'إيصال حجز عام (محدد الوجهة)' : 'تذكرة سفر رسمية'} — {ticket.ticketNumber}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50">نوع الحجز / الرحلة</td>
                  <td className="font-mono-num font-bold">
                    {trip ? trip.tripNumber : 'حجز عام — تحديد الوجهة فقط'}
                  </td>
                  <td className="font-semibold bg-slate-50">خط السير / الوجهة</td>
                  <td className="font-bold">{routeText}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">تاريخ ووقت الانطلاق</td>
                  <td className="font-mono-num">
                    {trip ? `${trip.departureDate} · ${trip.departureTime}` : formatDayAndDateAr(ticket.createdAt)}
                  </td>
                  <td className="font-semibold bg-slate-50">الحافلة واللوحة</td>
                  <td>{trip ? `${trip.vehicleCode} (${trip.vehiclePlate})` : 'يُحدد عند الإلحاق بالرحلة'}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">اسم الراكب</td>
                  <td className="font-bold text-sm">{ticket.passengerName}</td>
                  <td className="font-semibold bg-slate-50">رقم المقعد</td>
                  <td className="font-mono-num font-bold text-base">
                    {ticket.seatNumber ? `#${ticket.seatNumber}` : 'حجز عام'}
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">هاتف الراكب</td>
                  <td className="font-mono-num">{ticket.passengerPhone}</td>
                  <td className="font-semibold bg-slate-50">مكتب التسجيل</td>
                  <td>{getBranchName(ticket.branchId)}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">قيمة التذكرة</td>
                  <td className="font-mono-num font-bold text-sm">
                    {formatMoney(ticket.fareAmount, ticket.currency)}
                    {(ticket.discountAmount || 0) > 0 && (
                      <div className="text-[10px] font-normal text-amber-800">
                        أساسي: {formatMoney(ticket.originalFareAmount ?? ticket.fareAmount + (ticket.discountAmount || 0), ticket.currency)} · خصم: {formatMoney(ticket.discountAmount || 0, ticket.currency)}
                      </div>
                    )}
                  </td>
                  <td className="font-semibold bg-slate-50">تفاصيل الدفع والحالة</td>
                  <td className="font-bold">
                    {paymentDetail} — {ticket.status}
                  </td>
                </tr>
              </tbody>
            </table>
            {(ticket.discountAmount || 0) > 0 && (
              <div className="border border-amber-300 bg-amber-50 p-2.5 rounded text-[11px] text-amber-950">
                <strong>إشعار خصم بعد قطع التذكرة ({ticket.discountVoucherNumber || 'معتمد'}):</strong> قيمة الخصم{' '}
                <span className="font-mono-num font-bold">{formatMoney(ticket.discountAmount || 0, ticket.currency)}</span> من أصل{' '}
                <span className="font-mono-num">{formatMoney(ticket.originalFareAmount ?? ticket.fareAmount + (ticket.discountAmount || 0), ticket.currency)}</span>{' '}
                — الصافي النهائي <span className="font-mono-num font-bold">{formatMoney(ticket.fareAmount, ticket.currency)}</span>
                {ticket.discountReason ? ` · السبب: ${ticket.discountReason}` : ''}
                {ticket.discountAppliedBy ? ` · اعتماد: ${ticket.discountAppliedBy}` : ''}
              </div>
            )}
            {ticket.alightingConfirmed && (
              <div className="border border-blue-200 bg-blue-50 p-2.5 rounded text-[11px]">
                <strong>تأكيد النزول في فرع الوصول:</strong> تم تأكيد نزول الراكب بواسطة ({ticket.alightingConfirmedBy}) بتاريخ{' '}
                <span className="font-mono-num">{formatDayAndDateAr(ticket.alightingConfirmedAt || ticket.updatedAt)}</span>
              </div>
            )}
            <p className="text-[11px] text-slate-600">
              {isGeneral
                ? 'تم تسجيل الحجز العام في المكتب حسب الوجهة المطلوبة، ويُثبت المقعد فور إلحاقه بالرحلة المغادرة.'
                : 'يرجى الحضور قبل موعد الانطلاق بـ 30 دقيقة. التذكرة صالحة للرحلة المحددة فقط.'}
            </p>
          </div>
        );
      }

      case 'trip_manifest': {
        const trip = trips.find((t) => t.id === printRequest.recordId);
        if (!trip) return <p>لم يتم العثور على الرحلة.</p>;
        const list = bookings.filter((b) => b.tripId === trip.id);
        const tripParcels = parcels.filter((p) => p.tripId === trip.id);
        const tripCustodies = custodies.filter((c) => c.tripId === trip.id);
        const activeTickets = list.filter((b) => b.status !== 'ملغي');

        const currencyTotals = CURRENCIES.map((cur) => {
          const tSum = activeTickets
            .filter((b) => b.currency === cur)
            .reduce((s, b) => s + b.fareAmount, 0);
          const pPrepaid = tripParcels
            .filter((p) => p.currency === cur && p.status !== 'مرتجع/معلق' && p.paymentType === 'مدفوع مسبقاً')
            .reduce((s, p) => s + p.shippingFee, 0);
          const pCodFee = tripParcels
            .filter((p) => p.currency === cur && p.status !== 'مرتجع/معلق' && p.paymentType === 'الدفع عند الاستلام')
            .reduce((s, p) => s + p.shippingFee, 0);
          const pCodGoods = tripParcels
            .filter((p) => p.currency === cur && p.status !== 'مرتجع/معلق')
            .reduce((s, p) => s + p.codAmount, 0);
          const cAdvance = tripCustodies
            .filter((c) => c.currency === cur)
            .reduce((s, c) => s + c.openingAdvance, 0);
          const cExpenses = tripCustodies
            .filter((c) => c.currency === cur)
            .reduce((s, c) => s + c.approvedExpenses, 0);
          const cNet = tripCustodies
            .filter((c) => c.currency === cur)
            .reduce((s, c) => s + c.netBalance, 0);
          return {
            currency: cur,
            tSum,
            pPrepaid,
            pCodFee,
            pCodGoods,
            cAdvance,
            cExpenses,
            cNet,
            hasData: tSum > 0 || pPrepaid > 0 || pCodFee > 0 || pCodGoods > 0 || cAdvance > 0 || cExpenses > 0,
          };
        }).filter((c) => c.hasData || enabledCurrencies.includes(c.currency) || c.currency === trip.currency);

        return (
          <div className="space-y-4 text-xs">
            {/* Trip & Driver Masthead Details */}
            <table className="erp-table">
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50">رقم الرحلة</td>
                  <td className="font-mono-num font-bold text-[#0F2744]">{trip.tripNumber}</td>
                  <td className="font-semibold bg-slate-50">خط السير</td>
                  <td className="font-bold">{trip.routeLabel}</td>
                  <td className="font-semibold bg-slate-50">تاريخ ووقت الانطلاق</td>
                  <td className="font-mono-num font-semibold">
                    {trip.departureDate} · {trip.departureTime}
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">المركبة / اللوحة</td>
                  <td>
                    {trip.vehicleCode} ({trip.vehiclePlate})
                  </td>
                  <td className="font-semibold bg-slate-50">السائق</td>
                  <td className="font-bold">{trip.driverName}</td>
                  <td className="font-semibold bg-slate-50">هاتف السائق</td>
                  <td className="font-mono-num">{trip.driverPhone}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">فرع الانطلاق</td>
                  <td>{getBranchName(trip.originBranchId)}</td>
                  <td className="font-semibold bg-slate-50">فرع الوصول</td>
                  <td>{getBranchName(trip.destinationBranchId)}</td>
                  <td className="font-semibold bg-slate-50">إحصاء المحتويات</td>
                  <td className="font-mono-num font-bold">
                    {activeTickets.length} راكب · {tripParcels.length} طرد · {tripCustodies.length} عهدة
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Section 1: Passengers Manifest */}
            <div className="font-display font-bold text-sm text-[#0F2744]">
              أولاً: كشف الركاب والتذاكر ({list.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>م</th>
                  <th>رقم التذكرة</th>
                  <th>المقعد</th>
                  <th>اسم الراكب</th>
                  <th>الهاتف</th>
                  <th>فرع الحجز</th>
                  <th>الأجرة</th>
                  <th>الدفع</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-4 text-slate-500">
                      لا توجد تذاكر ركاب مسجلة لهذه الرحلة.
                    </td>
                  </tr>
                ) : (
                  list.map((b, i) => (
                    <tr key={b.id}>
                      <td className="font-mono-num">{i + 1}</td>
                      <td className="font-mono-num font-semibold">{b.ticketNumber}</td>
                      <td className="font-mono-num font-bold text-center">{b.seatNumber || '—'}</td>
                      <td className="font-semibold">{b.passengerName}</td>
                      <td className="font-mono-num">{b.passengerPhone}</td>
                      <td>{getBranchName(b.branchId)}</td>
                      <td className="font-mono-num font-semibold">{formatMoney(b.fareAmount, b.currency)}</td>
                      <td className="text-[10px]">
                        {formatPaymentDetailLabel({
                          paymentMethod: b.paymentMethod,
                          cashPaymentMode: b.cashPaymentMode,
                          boardingAlightingTiming: b.boardingAlightingTiming,
                          paidNowAmount: b.paidNowAmount,
                          remainingAmount: b.remainingAmount,
                          currency: b.currency,
                          transferDestinationType: b.transferDestinationType,
                          transferTargetName: b.transferTargetName,
                          transferRef: b.transferRef,
                        })}
                      </td>
                      <td>
                        {b.status}
                        {b.alightingConfirmed ? ' (تم تأكيد النزول)' : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={6}>
                    إجمالي الركاب الفعليين: {activeTickets.length} من أصل {trip.totalSeats} مقعد
                  </td>
                  <td colSpan={3} className="font-mono-num">
                    {CURRENCIES.filter(
                      (cur) => cur === trip.currency || activeTickets.some((b) => b.currency === cur)
                    )
                      .map((cur) => {
                        const sum = activeTickets
                          .filter((b) => b.currency === cur)
                          .reduce((s, b) => s + b.fareAmount, 0);
                        return `${CURRENCY_LABELS[cur].short}: ${formatMoney(sum, cur)}`;
                      })
                      .join(' | ')}
                  </td>
                </tr>
              </tfoot>
            </table>

            {trip.transferHistory && trip.transferHistory.length > 0 && (
              <>
                <div className="font-display font-bold text-sm text-amber-800">
                  سجل نقل الرحلة أثناء الطريق ({trip.transferHistory.length})
                </div>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>التاريخ والوقت</th>
                      <th>من الباص / السائق</th>
                      <th>إلى الباص / السائق البديل</th>
                      <th>سبب النقل</th>
                      <th>المنقول</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trip.transferHistory.map((tr) => (
                      <tr key={tr.id}>
                        <td className="font-mono-num">{formatDayAndDateAr(tr.transferredAt)}</td>
                        <td>{tr.fromVehicleCode} ({tr.fromVehiclePlate}) — {tr.fromDriverName}</td>
                        <td className="font-bold">{tr.toVehicleCode} ({tr.toVehiclePlate}) — {tr.toDriverName}</td>
                        <td>{tr.reason}</td>
                        <td className="font-mono-num">
                          {tr.transferredPassengersCount} راكب · {tr.transferredParcelsCount} طرد · {tr.transferredCustodiesCount} عهدة
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            {/* Section 2: Parcels Manifest */}
            <div className="font-display font-bold text-sm text-[#0F2744]">
              ثانياً: كشف الطرود والبوالص المحمّلة على الرحلة ({tripParcels.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>م</th>
                  <th>رقم التتبع</th>
                  <th>من ← إلى</th>
                  <th>المرسل / الهاتف</th>
                  <th>المستلم / الهاتف</th>
                  <th>المحتوى والكمية</th>
                  <th>أجرة النقل</th>
                  <th>تحصيل (COD)</th>
                  <th>الدفع والحالة</th>
                </tr>
              </thead>
              <tbody>
                {tripParcels.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-4 text-slate-500">
                      لا توجد طرود مربوطة بهذه الرحلة.
                    </td>
                  </tr>
                ) : (
                  tripParcels.map((p, i) => (
                    <tr key={p.id}>
                      <td className="font-mono-num">{i + 1}</td>
                      <td className="font-mono-num font-bold">{p.trackingNumber}</td>
                      <td>
                        {getBranchName(p.senderBranchId)} ← {getBranchName(p.receiverBranchId)}
                      </td>
                      <td>
                        <div>{p.senderName}</div>
                        <div className="font-mono-num text-[10px] text-slate-500">{p.senderPhone}</div>
                      </td>
                      <td>
                        <div>{p.receiverName}</div>
                        <div className="font-mono-num text-[10px] text-slate-500">{p.receiverPhone}</div>
                      </td>
                      <td>
                        {p.parcelType} ({p.quantity} / {p.weightKg} كجم)
                      </td>
                      <td className="font-mono-num font-semibold">{formatMoney(p.shippingFee, p.currency)}</td>
                      <td className="font-mono-num font-bold text-amber-800">
                        {p.codAmount > 0 ? formatMoney(p.codAmount, p.currency) : '0'}
                      </td>
                      <td>
                        <div>{p.paymentType}</div>
                        <div className="text-[10px] text-slate-600">{p.status}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {tripParcels.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={5}>إجمالي الطرود المحمّلة: {tripParcels.length} بوليصة</td>
                    <td className="font-mono-num">
                      {tripParcels.reduce((s, p) => s + (p.quantity || 0), 0)} قطعة /{' '}
                      {formatNumber(
                        tripParcels.reduce((s, p) => s + (p.weightKg || 0), 0),
                        1
                      )}{' '}
                      كجم
                    </td>
                    <td className="font-mono-num">
                      {CURRENCIES.filter((cur) => tripParcels.some((p) => p.currency === cur))
                        .map((cur) =>
                          formatMoney(
                            tripParcels.filter((p) => p.currency === cur).reduce((s, p) => s + p.shippingFee, 0),
                            cur
                          )
                        )
                        .join(' + ')}
                    </td>
                    <td className="font-mono-num text-amber-800">
                      {CURRENCIES.filter((cur) => tripParcels.some((p) => p.currency === cur))
                        .map((cur) =>
                          formatMoney(
                            tripParcels.filter((p) => p.currency === cur).reduce((s, p) => s + (p.codAmount || 0), 0),
                            cur
                          )
                        )
                        .join(' + ')}
                    </td>
                    <td>—</td>
                  </tr>
                </tfoot>
              )}
            </table>

            {/* Section 3: Driver Custody */}
            <div className="font-display font-bold text-sm text-[#0F2744]">
              ثالثاً: عهدة السائق المسلمة ومصروفات الرحلة ({tripCustodies.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>رقم العهدة</th>
                  <th>السائق</th>
                  <th>الفرع الصارف</th>
                  <th>العهدة المسلمة</th>
                  <th>المحصلات (+)</th>
                  <th>المصروفات (−)</th>
                  <th>صافي الذمة / المتبقي</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {tripCustodies.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-4 text-slate-500">
                      لا توجد عهدة مالية مسلمة ومربوطة بهذه الرحلة.
                    </td>
                  </tr>
                ) : (
                  tripCustodies.map((c) => (
                    <tr key={c.id}>
                      <td className="font-mono-num font-bold">{c.custodyNumber}</td>
                      <td className="font-semibold">{c.driverName}</td>
                      <td>{getBranchName(c.branchId)}</td>
                      <td className="font-mono-num font-bold">{formatMoney(c.openingAdvance, c.currency)}</td>
                      <td className="font-mono-num text-[#1D4ED8] font-semibold">
                        {formatMoney(c.collectedAmount, c.currency)}
                      </td>
                      <td className="font-mono-num text-red-700 font-semibold">
                        {formatMoney(c.approvedExpenses, c.currency)}
                      </td>
                      <td className="font-mono-num font-bold text-[#0F2744]">
                        {formatMoney(c.netBalance, c.currency)}
                      </td>
                      <td className="font-semibold">{c.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {tripCustodies.length > 0 && (
                <tfoot>
                  {CURRENCIES.filter((cur) => tripCustodies.some((c) => c.currency === cur)).map((cur) => {
                    const sub = tripCustodies.filter((c) => c.currency === cur);
                    return (
                      <tr key={`tc-${cur}`}>
                        <td colSpan={3}>إجمالي عهد الرحلة ({cur})</td>
                        <td className="font-mono-num">
                          {formatMoney(sub.reduce((s, c) => s + c.openingAdvance, 0), cur)}
                        </td>
                        <td className="font-mono-num text-[#1D4ED8]">
                          {formatMoney(sub.reduce((s, c) => s + c.collectedAmount, 0), cur)}
                        </td>
                        <td className="font-mono-num text-red-700">
                          {formatMoney(sub.reduce((s, c) => s + c.approvedExpenses, 0), cur)}
                        </td>
                        <td className="font-mono-num">
                          {formatMoney(sub.reduce((s, c) => s + c.netBalance, 0), cur)}
                        </td>
                        <td>—</td>
                      </tr>
                    );
                  })}
                </tfoot>
              )}
            </table>

            {tripCustodies.some((c) => c.items.length > 0) && (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم العهدة</th>
                    <th>النوع</th>
                    <th>البند</th>
                    <th>البيان</th>
                    <th>رقم السند/الفاتورة</th>
                    <th>المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {tripCustodies.flatMap((c) =>
                    c.items.map((item) => (
                      <tr key={item.id}>
                        <td className="font-mono-num">{c.custodyNumber}</td>
                        <td>{item.type === 'تحصيل_نقدي' ? 'تحصيل (+)' : 'مصروف (−)'}</td>
                        <td>{item.category}</td>
                        <td>{item.description}</td>
                        <td className="font-mono-num">{item.receiptRef || '—'}</td>
                        <td className="font-mono-num font-semibold">{formatMoney(item.amount, item.currency)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  {CURRENCIES.filter((cur) =>
                    tripCustodies.some((c) => c.items.some((i) => i.currency === cur))
                  ).map((cur) => {
                    const allItems = tripCustodies.flatMap((c) => c.items).filter((i) => i.currency === cur);
                    const col = allItems.filter((i) => i.type === 'تحصيل_نقدي').reduce((s, i) => s + i.amount, 0);
                    const exp = allItems.filter((i) => i.type !== 'تحصيل_نقدي').reduce((s, i) => s + i.amount, 0);
                    return (
                      <tr key={`tci-${cur}`}>
                        <td colSpan={4}>إجمالي بنود العهد ({cur})</td>
                        <td className="font-mono-num text-[#1D4ED8]">محصل: {formatMoney(col, cur)}</td>
                        <td className="font-mono-num text-red-700">مصروف: {formatMoney(exp, cur)}</td>
                      </tr>
                    );
                  })}
                </tfoot>
              </table>
            )}

            {/* Section 4: Multi-Currency Financial Summary */}
            <div className="font-display font-bold text-sm text-[#0F2744]">
              رابعاً: الملخص المالي الموحد لمحتويات الرحلة حسب العملة
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>العملة</th>
                  <th>تذاكر الركاب</th>
                  <th>طرود مدفوعة مسبقاً</th>
                  <th>طرود الدفع عند الاستلام</th>
                  <th>تحصيل بضاعة (COD)</th>
                  <th>العهدة المسلمة</th>
                  <th>مصروفات العهدة</th>
                  <th>صافي ذمة العهدة</th>
                </tr>
              </thead>
              <tbody>
                {currencyTotals.map((ct) => (
                  <tr key={ct.currency}>
                    <td className="font-bold">{CURRENCY_LABELS[ct.currency].name}</td>
                    <td className="font-mono-num font-semibold">{formatMoney(ct.tSum, ct.currency)}</td>
                    <td className="font-mono-num">{formatMoney(ct.pPrepaid, ct.currency)}</td>
                    <td className="font-mono-num">{formatMoney(ct.pCodFee, ct.currency)}</td>
                    <td className="font-mono-num text-amber-800">{formatMoney(ct.pCodGoods, ct.currency)}</td>
                    <td className="font-mono-num font-semibold">{formatMoney(ct.cAdvance, ct.currency)}</td>
                    <td className="font-mono-num text-red-700">{formatMoney(ct.cExpenses, ct.currency)}</td>
                    <td className="font-mono-num font-bold text-[#0F2744]">{formatMoney(ct.cNet, ct.currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>الإجمالي المعادل (YER)</td>
                  <td className="font-mono-num">
                    {formatMoney(currencyTotals.reduce((s, ct) => s + convertToYer(ct.tSum, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(currencyTotals.reduce((s, ct) => s + convertToYer(ct.pPrepaid, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(currencyTotals.reduce((s, ct) => s + convertToYer(ct.pCodFee, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num text-amber-800">
                    {formatMoney(currencyTotals.reduce((s, ct) => s + convertToYer(ct.pCodGoods, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(currencyTotals.reduce((s, ct) => s + convertToYer(ct.cAdvance, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num text-red-700">
                    {formatMoney(currencyTotals.reduce((s, ct) => s + convertToYer(ct.cExpenses, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num text-[#0F2744]">
                    {formatMoney(currencyTotals.reduce((s, ct) => s + convertToYer(ct.cNet, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                </tr>
              </tfoot>
            </table>

            {trip.notes && (
              <div className="border border-slate-300 bg-slate-50 p-2.5 rounded">
                <strong>ملاحظات الرحلة: </strong>
                {trip.notes}
              </div>
            )}

            <div className="grid grid-cols-4 gap-4 pt-6 text-center">
              <div className="border-t border-slate-400 pt-2">مشرف الحركة والرحلات</div>
              <div className="border-t border-slate-400 pt-2">موظف الطرود والشحن</div>
              <div className="border-t border-slate-400 pt-2">أمين الصندوق (العهدة)</div>
              <div className="border-t border-slate-400 pt-2">توقيع السائق بالاستلام</div>
            </div>
          </div>
        );
      }

      case 'voucher': {
        const entry = accounting.find((a) => a.id === printRequest.recordId);
        if (!entry) return <p>لم يتم العثور على السند.</p>;
        const amount = entry.debit > 0 ? entry.debit : entry.credit;
        const stage =
          entry.receiptStage ||
          (entry.description.includes('عند النزول') || entry.description.includes('تحصيل المتبقي عند النزول')
            ? 'alighting'
            : entry.description.includes('عند التسليم') || entry.description.includes('عند الاستلام')
            ? 'delivery'
            : entry.description.includes('عند الركوب')
            ? 'boarding'
            : entry.description.includes('عند الإرسال')
            ? 'send'
            : undefined);
        const stagePrefix =
          stage === 'boarding'
            ? 'سند قبض (عند الركوب)'
            : stage === 'alighting'
            ? 'سند قبض المتبقي (عند النزول)'
            : stage === 'send'
            ? 'سند قبض (عند الإرسال)'
            : stage === 'delivery'
            ? 'سند قبض المتبقي (عند الاستلام)'
            : entry.voucherType === 'قيد عهدة'
            ? 'سند صرف عهدة مالية (عهدة سائق)'
            : entry.voucherType;
        const amountFieldLabel =
          stage === 'boarding'
            ? 'المبلغ المقبوض عند الركوب فقط'
            : stage === 'alighting'
            ? 'المبلغ المقبوض عند النزول فقط'
            : stage === 'send'
            ? 'المبلغ المقبوض عند الإرسال فقط'
            : stage === 'delivery'
            ? 'المبلغ المقبوض عند الاستلام فقط'
            : 'المبلغ';
        const voucherHeading = `${stagePrefix} — رقم ${entry.voucherNumber}`;
        return (
          <div className="space-y-4 text-xs">
            <table className="erp-table">
              <thead>
                <tr>
                  <th colSpan={4}>{voucherHeading}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50">التاريخ</td>
                  <td className="font-mono-num">{entry.date}</td>
                  <td className="font-semibold bg-slate-50">الفرع</td>
                  <td>{getBranchName(entry.branchId)}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">الحساب / الطرف</td>
                  <td className="font-bold">{entry.partyName}</td>
                  <td className="font-semibold bg-slate-50">التصنيف</td>
                  <td>{entry.accountPartyType}</td>
                </tr>
                {(entry.expenseCategory || entry.voucherType === 'سند صرف') && (
                  <tr>
                    <td className="font-semibold bg-slate-50">تصنيف المصروف</td>
                    <td colSpan={3} className="font-bold text-[#0F2744]">
                      {entry.expenseCategory || 'مصروفات تشغيلية عامة'}
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="font-semibold bg-slate-50">{amountFieldLabel}</td>
                  <td className="font-mono-num font-bold text-base text-[#0F2744]">
                    {formatMoney(amount, entry.currency)}
                  </td>
                  <td className="font-semibold bg-slate-50">العملة وسعر الصرف</td>
                  <td className="font-mono-num">
                    {CURRENCY_LABELS[entry.currency].name} (سعر الصرف: {entry.exchangeRateToYer})
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">البيان التفصيلي</td>
                  <td colSpan={3} className="font-medium">
                    {entry.description}
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="grid grid-cols-3 gap-4 pt-6 text-center">
              <div className="border-t border-slate-400 pt-2">إعداد / أمين الصندوق ({entry.createdBy})</div>
              <div className="border-t border-slate-400 pt-2">توقيع المستلم / المودع</div>
              <div className="border-t border-slate-400 pt-2">اعتماد الإدارة المالية</div>
            </div>
          </div>
        );
      }

      case 'custody_sheet': {
        const cst = custodies.find((c) => c.id === printRequest.recordId);
        if (!cst) return <p>لم يتم العثور على العهدة.</p>;
        return (
          <div className="space-y-4 text-xs">
            <table className="erp-table">
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50">رقم العهدة</td>
                  <td className="font-mono-num font-bold">{cst.custodyNumber}</td>
                  <td className="font-semibold bg-slate-50">اسم السائق</td>
                  <td className="font-bold">{cst.driverName}</td>
                  <td className="font-semibold bg-slate-50">سند الصرف / الحالة</td>
                  <td className="font-bold font-mono-num">
                    {cst.disbursementVoucherNumber ? `${cst.disbursementVoucherNumber} · ` : ''}
                    {cst.status}
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">العهدة المسلمة</td>
                  <td className="font-mono-num font-bold">{formatMoney(cst.openingAdvance, cst.currency)}</td>
                  <td className="font-semibold bg-slate-50">المحصلات (+)</td>
                  <td className="font-mono-num font-bold">{formatMoney(cst.collectedAmount, cst.currency)}</td>
                  <td className="font-semibold bg-slate-50">المصروفات (−)</td>
                  <td className="font-mono-num font-bold">{formatMoney(cst.approvedExpenses, cst.currency)}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">صافي الذمة / المتبقي</td>
                  <td colSpan={5} className="font-mono-num font-bold text-sm text-[#0F2744]">
                    {formatMoney(cst.netBalance, cst.currency)} — (العهدة + المحصلات − المصروفات)
                  </td>
                </tr>
              </tbody>
            </table>

            <table className="erp-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>النوع</th>
                  <th>البند</th>
                  <th>البيان</th>
                  <th>المستند</th>
                  <th>المبلغ</th>
                </tr>
              </thead>
              <tbody>
                {cst.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-4 text-slate-500">
                      لا توجد مصروفات أو محصلات مسجلة ضمن هذه العهدة حتى الآن.
                    </td>
                  </tr>
                ) : (
                  cst.items.map((i) => (
                    <tr key={i.id}>
                      <td className="font-mono-num">{formatDateAr(i.date)}</td>
                      <td>{i.type === 'تحصيل_نقدي' ? 'تحصيل' : 'مصروف طريق'}</td>
                      <td>{i.category}</td>
                      <td>{i.description}</td>
                      <td className="font-mono-num">{i.receiptRef || '—'}</td>
                      <td className="font-mono-num font-bold">{formatMoney(i.amount, i.currency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {cst.items.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>إجمالي بنود العهدة ({cst.items.length} حركة)</td>
                    <td className="font-mono-num text-[#1D4ED8]">
                      تحصيل (+):{' '}
                      {formatMoney(
                        cst.items.filter((i) => i.type === 'تحصيل_نقدي').reduce((s, i) => s + i.amount, 0),
                        cst.currency
                      )}
                    </td>
                    <td className="font-mono-num text-red-700">
                      مصروفات (−):{' '}
                      {formatMoney(
                        cst.items.filter((i) => i.type !== 'تحصيل_نقدي').reduce((s, i) => s + i.amount, 0),
                        cst.currency
                      )}
                    </td>
                    <td className="font-mono-num">
                      الصافي: {formatMoney(cst.netBalance, cst.currency)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>

            <div className="grid grid-cols-3 gap-4 pt-6 text-center">
              <div className="border-t border-slate-400 pt-2">توقيع السائق</div>
              <div className="border-t border-slate-400 pt-2">مراجعة المحاسب</div>
              <div className="border-t border-slate-400 pt-2">اعتماد الإدارة العامة والمركز الرئيسي</div>
            </div>
          </div>
        );
      }

      case 'settlement_report': {
        const stl = settlements.find((s) => s.id === printRequest.recordId);
        if (!stl) return <p>لم يتم العثور على التسوية.</p>;
        const stlBranch = branches.find((b) => b.id === stl.branchId);
        const detail = stlBranch
          ? buildBranchDailyClosing(stlBranch, stl.date, {
              bookings,
              parcels,
              accounting,
              custodies,
              settlements,
            })
          : null;

        return (
          <div className="space-y-4 text-xs">
            <table className="erp-table">
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50">رقم التسوية</td>
                  <td className="font-mono-num font-bold">{stl.settlementNumber}</td>
                  <td className="font-semibold bg-slate-50">الفرع</td>
                  <td className="font-bold">{getBranchName(stl.branchId)}</td>
                  <td className="font-semibold bg-slate-50">التاريخ</td>
                  <td className="font-mono-num">{stl.date}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">المُعِد</td>
                  <td>{stl.preparedBy}</td>
                  <td className="font-semibold bg-slate-50">سند التوريد / الحوالة</td>
                  <td className="font-mono-num">{stl.remittanceReference}</td>
                  <td className="font-semibold bg-slate-50">اعتماد مأرب</td>
                  <td className="font-bold">{stl.reviewStatus}</td>
                </tr>
              </tbody>
            </table>

            <table className="erp-table">
              <thead>
                <tr>
                  <th>العملة</th>
                  <th>إيراد التذاكر</th>
                  <th>إيراد الطرود</th>
                  <th>مصروفات الفرع (−)</th>
                  <th>الصافي المستحق</th>
                  <th>المورد فعلياً</th>
                  <th>الفائض / العجز</th>
                </tr>
              </thead>
              <tbody>
                {stl.currencyTotals.map((ct) => (
                  <tr key={ct.currency}>
                    <td className="font-bold">{CURRENCY_LABELS[ct.currency].name}</td>
                    <td className="font-mono-num">{formatMoney(ct.ticketRevenue, ct.currency)}</td>
                    <td className="font-mono-num">{formatMoney(ct.parcelRevenue, ct.currency)}</td>
                    <td className="font-mono-num text-red-700">{formatMoney(ct.branchExpenses, ct.currency)}</td>
                    <td className="font-mono-num font-bold">{formatMoney(ct.expectedNet, ct.currency)}</td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">{formatMoney(ct.remittedAmount, ct.currency)}</td>
                    <td className={`font-mono-num font-bold ${ct.variance < 0 ? 'text-red-700' : ''}`}>
                      {ct.variance === 0 ? 'مطابق (0)' : formatMoney(ct.variance, ct.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>الموحد (معادل YER)</td>
                  <td className="font-mono-num">
                    {formatMoney(stl.currencyTotals.reduce((s, ct) => s + convertToYer(ct.ticketRevenue, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(stl.currencyTotals.reduce((s, ct) => s + convertToYer(ct.parcelRevenue, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num text-red-700">
                    {formatMoney(stl.currencyTotals.reduce((s, ct) => s + convertToYer(ct.branchExpenses, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(stl.currencyTotals.reduce((s, ct) => s + convertToYer(ct.expectedNet, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num text-[#1D4ED8]">
                    {formatMoney(stl.currencyTotals.reduce((s, ct) => s + convertToYer(ct.remittedAmount, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                  <td className="font-mono-num">
                    {formatMoney(stl.currencyTotals.reduce((s, ct) => s + convertToYer(ct.variance, ct.currency, exchangeRates), 0), 'YER')}
                  </td>
                </tr>
              </tfoot>
            </table>

            {detail && detail.lineItems.length > 0 && (
              <>
                <div className="font-display font-bold text-sm text-[#0F2744]">
                  تفاصيل بنود الإيرادات والمصروفات المسجلة ({detail.lineItems.length} بند)
                </div>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>المصدر</th>
                      <th>المرجع</th>
                      <th>التصنيف</th>
                      <th>الطرف</th>
                      <th>البيان</th>
                      <th>إيراد (+)</th>
                      <th>مصروف (−)</th>
                      <th>العملة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.lineItems.map((item) => (
                      <tr key={item.id}>
                        <td>{item.source}</td>
                        <td className="font-mono-num font-semibold">{item.reference}</td>
                        <td>{item.category}</td>
                        <td>{item.party}</td>
                        <td>{item.description}</td>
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
                    {CURRENCIES.filter((cur) => detail.lineItems.some((i) => i.currency === cur)).map((cur) => {
                      const rev = detail.lineItems
                        .filter((i) => i.currency === cur && i.direction === 'revenue')
                        .reduce((s, i) => s + i.amount, 0);
                      const exp = detail.lineItems
                        .filter((i) => i.currency === cur && i.direction === 'expense')
                        .reduce((s, i) => s + i.amount, 0);
                      return (
                        <tr key={`stli-${cur}`}>
                          <td colSpan={5}>إجمالي بنود التسوية ({CURRENCY_LABELS[cur].name})</td>
                          <td className="font-mono-num text-[#1D4ED8]">{formatMoney(rev, cur)}</td>
                          <td className="font-mono-num text-red-700">{formatMoney(exp, cur)}</td>
                          <td className="font-mono-num">{cur}</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                </table>
              </>
            )}

            {stl.maribReviewNote && (
              <div className="border border-slate-300 bg-slate-50 p-3">
                <strong>ملاحظة المطابقة المركزية (مأرب): </strong>
                {stl.maribReviewNote}
              </div>
            )}

            <div className="grid grid-cols-3 gap-4 pt-6 text-center">
              <div className="border-t border-slate-400 pt-2">مسؤول الفرع ({stl.preparedBy})</div>
              <div className="border-t border-slate-400 pt-2">أمين الصندوق المركزي</div>
              <div className="border-t border-slate-400 pt-2">اعتماد الرقابة المالية — مأرب</div>
            </div>
          </div>
        );
      }

      case 'employment_contract': {
        const contract = contracts.find((c) => c.id === printRequest.recordId);
        if (!contract) return <p>لم يتم العثور على بيانات العقد.</p>;
        const member = staff.find((s) => s.id === contract.staffId);
        const linkedUser = member
          ? users.find((u) => u.id === member.linkedUserId || u.staffId === member.id)
          : undefined;
        const memberBranch = branches.find((b) => b.id === contract.branchId || b.id === member?.branchId);
        const dynamicFallback = member
          ? buildDynamicContractForMember(member, linkedUser, memberBranch, contracts.length)
          : undefined;

        const jobTitle =
          contract.jobTitle || member?.jobTitle || dynamicFallback?.jobTitle || member?.category || 'موظف / سائق';
        const department = contract.department || linkedUser?.department || dynamicFallback?.department || '';
        const responsibilities =
          contract.responsibilities ||
          linkedUser?.responsibilities ||
          member?.notes ||
          dynamicFallback?.responsibilities ||
          '';
        const permissionsSummary =
          contract.permissionsSummary || dynamicFallback?.permissionsSummary || '';
        const regulatoryClauses =
          contract.regulatoryClauses || dynamicFallback?.regulatoryClauses || '';
        const confidentialityClause =
          contract.confidentialityClause || dynamicFallback?.confidentialityClause || '';

        return (
          <div className="space-y-4 text-xs">
            <div className="text-center font-display font-bold text-sm text-[#0F2744]">
              بسم الله الرحمن الرحيم
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-[#0F2744] bg-slate-50 p-3.5 rounded">
              <div className="flex items-center gap-3">
                <SalimBrandEmblem size={42} />
                <div className="space-y-1">
                  <div className="font-display font-bold text-base text-[#0F2744]">
                    {contract.contractTitle} — رقم {contract.contractNumber}
                  </div>
                  <div className="text-slate-600">
                    صادر عن: <strong>{settings.companyName}</strong> · الحالة:{' '}
                    <strong className="text-[#1D4ED8]">{contract.status}</strong> · عدد التجديدات السنوية:{' '}
                    <strong className="font-mono-num">{contract.renewalCount}</strong>
                  </div>
                </div>
              </div>
              {member?.photoDataUrl && (
                <img
                  src={member.photoDataUrl}
                  alt={contract.staffName}
                  className="w-20 h-20 object-cover rounded border border-slate-400"
                />
              )}
            </div>

            <div className="border border-slate-300 bg-white p-3 rounded leading-relaxed text-slate-800">
              بعون الله وتوفيقه، تم تحرير وإبرام هذا العقد بتاريخ{' '}
              <strong className="font-mono-num">{formatDayAndDateAr(contract.startDate)}</strong> بين كل من:
              <br />
              <strong>الطرف الأول (صاحب العمل):</strong> {settings.companyName} — فرع {getBranchName(contract.branchId)}،
              ويمثله الإدارة التنفيذية.
              <br />
              <strong>الطرف الثاني ({member?.category || 'الموظف / السائق'} — {jobTitle}):</strong> {contract.staffName}، حامل البطاقة الشخصية رقم{' '}
              <span className="font-mono-num font-semibold">{member?.nationalIdNumber || '—'}</span>، هاتف{' '}
              <span className="font-mono-num font-semibold">{member?.phone || '—'}</span>.
            </div>

            <table className="erp-table">
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50 w-36">الطرف الأول (المؤسسة)</td>
                  <td className="font-bold">{settings.companyName}</td>
                  <td className="font-semibold bg-slate-50 w-36">فرع العمل الأساسي</td>
                  <td>{getBranchName(contract.branchId)}{department ? ` — ${department}` : ''}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">الطرف الثاني (المتعاقد)</td>
                  <td className="font-bold text-sm">{contract.staffName}</td>
                  <td className="font-semibold bg-slate-50">الرقم الوظيفي / المسمى</td>
                  <td className="font-mono-num">
                    {member ? `${member.employeeCode} (${member.category} — ${jobTitle})` : jobTitle}
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">رقم البطاقة الشخصية</td>
                  <td className="font-mono-num font-semibold">{member?.nationalIdNumber || '—'}</td>
                  <td className="font-semibold bg-slate-50">رقم رخصة القيادة / الهاتف</td>
                  <td className="font-mono-num">
                    {member?.licenseNumber ? `رخصة ${member.licenseNumber} · ` : ''}
                    {member?.phone || '—'}
                  </td>
                </tr>
                {linkedUser && (
                  <tr>
                    <td className="font-semibold bg-slate-50">حساب الدخول المرتبط</td>
                    <td className="font-mono-num font-semibold">{linkedUser.username}</td>
                    <td className="font-semibold bg-slate-50">حالة الحساب النظامي</td>
                    <td>{linkedUser.isActive ? 'نشط ومفعّل (شخصي غير قابل للمشاركة)' : 'موقوف'}</td>
                  </tr>
                )}
                <tr>
                  <td className="font-semibold bg-slate-50">تاريخ بداية العقد</td>
                  <td className="font-mono-num font-bold">{formatDayAndDateAr(contract.startDate)}</td>
                  <td className="font-semibold bg-slate-50">تاريخ انتهاء المدة</td>
                  <td className="font-mono-num font-bold text-[#1D4ED8]">{formatDayAndDateAr(contract.endDate)}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">مدة العقد والتجديد</td>
                  <td>
                    عقد محدد المدة ({contract.durationMonths} شهراً) —{' '}
                    {contract.autoRenewAnnual ? 'يتجدد سنوياً بموافقة الطرفين' : 'ينتهي بانتهاء مدته'}
                  </td>
                  <td className="font-semibold bg-slate-50">الأجر الشهري المتفق عليه</td>
                  <td className="font-mono-num font-bold text-sm text-[#0F2744]">
                    {formatMoney(contract.agreedSalary, contract.currency)}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="border border-slate-300 rounded p-3.5 bg-white space-y-2.5 leading-relaxed">
              <div className="font-display font-bold text-sm text-[#0F2744] border-b border-slate-200 pb-1">
                المواد والبنود القانونية والتنظيمية والوظيفية المعتمدة:
              </div>
              <p>
                <strong>المادة (1) — موضوع العقد والمسمى الوظيفي:</strong> يلتزم الطرف الثاني بالعمل لدى الطرف الأول بمسمى{' '}
                <strong>{jobTitle}</strong> ({getBranchName(contract.branchId)}) لمدة{' '}
                <span className="font-mono-num">{contract.durationMonths}</span> شهراً تبدأ من{' '}
                <span className="font-mono-num">{contract.startDate}</span> وتنتهي في{' '}
                <span className="font-mono-num">{contract.endDate}</span>.
              </p>
              {responsibilities && (
                <div className="bg-slate-50 border border-slate-200 rounded p-2.5">
                  <strong className="text-[#0F2744] block mb-0.5">
                    المادة (2) — المسؤوليات والمهام الوظيفية المعتمدة:
                  </strong>
                  <div className="whitespace-pre-line text-slate-800">{responsibilities}</div>
                </div>
              )}
              {permissionsSummary && (
                <div className="bg-blue-50/70 border border-blue-200 rounded p-2.5">
                  <strong className="text-[#0F2744] block mb-0.5">
                    المادة (3) — الصلاحيات المعتمدة في النظام الإلكتروني:
                  </strong>
                  <div className="whitespace-pre-line text-slate-800">{permissionsSummary}</div>
                </div>
              )}
              <p>
                <strong>المادة (4) — الأجر والجزاءات والانضباط:</strong> يتقاضى الطرف الثاني راتباً شهرياً قدره{' '}
                <strong className="font-mono-num">{formatMoney(contract.agreedSalary, contract.currency)}</strong>، ويلتزم
                بالأنظمة الإدارية والمرورية المعتمدة لدى {settings.companyName}، وتُطبّق بحقه لائحة المخالفات والجزاءات
                المعتمدة عند الإخلال بالواجبات الوظيفية أو العهد المالية.
              </p>
              {regulatoryClauses && (
                <div className="bg-slate-50 border border-slate-200 rounded p-2.5">
                  <strong className="text-[#0F2744] block mb-0.5">
                    المادة (5) — الضوابط والالتزامات النظامية والرقابية:
                  </strong>
                  <div className="whitespace-pre-line text-slate-800">{regulatoryClauses}</div>
                </div>
              )}
              {confidentialityClause && (
                <div className="bg-amber-50/60 border border-amber-200 rounded p-2.5">
                  <strong className="text-[#0F2744] block mb-0.5">
                    المادة (6) — سرية البيانات وحماية الحساب الشخصي:
                  </strong>
                  <div className="whitespace-pre-line text-slate-800">{confidentialityClause}</div>
                </div>
              )}
              <p>
                <strong>المادة (7) — الشروط الخاصة المتفق عليها:</strong>{' '}
                <span className="whitespace-pre-line text-slate-800">{contract.terms}</span>
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-8 text-center">
              <div className="border-t border-slate-400 pt-2">
                <div className="font-bold text-[#0F2744]">الطرف الأول — إدارة {settings.companyName}</div>
                <div className="text-[10px] text-slate-500 mt-1">الاسم والتوقيع</div>
              </div>
              <div className="border-t border-slate-400 pt-2">
                <div className="font-bold text-[#0F2744]">الطرف الثاني — {contract.staffName}</div>
                <div className="text-[10px] text-slate-500 mt-1">التوقيع والبصمة</div>
              </div>
              <div className="border-t border-slate-400 pt-2">
                <div className="font-bold text-[#0F2744]">الشؤون الإدارية والرقابة</div>
                <div className="text-[10px] text-slate-500 mt-1">الشاهد والمراجعة</div>
              </div>
            </div>
          </div>
        );
      }

      case 'violation_notice': {
        const vio = violations.find((v) => v.id === printRequest.recordId);
        if (!vio) return <p>لم يتم العثور على سجل المخالفة.</p>;
        const member = staff.find((s) => s.id === vio.staffId);
        const linkedVoucher = vio.accountingEntryId
          ? accounting.find((a) => a.id === vio.accountingEntryId)
          : undefined;
        return (
          <div className="space-y-4 text-xs">
            <div className="text-center font-display font-bold text-sm text-[#0F2744]">
              بسم الله الرحمن الرحيم
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-[#0F2744] bg-slate-50 p-3.5 rounded">
              <div className="flex items-center gap-3">
                <SalimBrandEmblem size={42} />
                <div>
                  <div className="font-display font-bold text-base text-[#0F2744]">
                    قرار ومحضر ضبط مخالفة إدارية ومالية — رقم {vio.violationNumber}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    تاريخ الرصد: <span className="font-mono-num font-bold">{formatDayAndDateAr(vio.date)}</span> · الفرع:{' '}
                    <strong>{getBranchName(vio.branchId)}</strong>
                  </div>
                </div>
              </div>
              <div className="text-left">
                <div className="font-bold text-xs text-red-700 border border-red-300 bg-red-50 px-3 py-1 rounded">
                  {vio.status}
                </div>
              </div>
            </div>

            <table className="erp-table">
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50 w-36">المخالف (السائق / الموظف)</td>
                  <td className="font-bold text-sm">{vio.staffName}</td>
                  <td className="font-semibold bg-slate-50 w-36">الصفة والرقم الوظيفي</td>
                  <td className="font-mono-num">
                    {vio.staffCategory} {member ? `(${member.employeeCode})` : ''}
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">تصنيف المخالفة</td>
                  <td className="font-semibold">{vio.category}</td>
                  <td className="font-semibold bg-slate-50">المرجع التشغيلي</td>
                  <td className="font-mono-num font-semibold text-[#1D4ED8]">{vio.referenceLabel || 'ضبط إداري مباشر'}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">نوع الجزاء المقرر</td>
                  <td className="font-bold text-[#0F2744]">{vio.severity}</td>
                  <td className="font-semibold bg-slate-50">قيمة الغرامة / الخصم</td>
                  <td className="font-mono-num font-bold text-sm text-red-700">
                    {vio.penaltyAmount > 0 ? formatMoney(vio.penaltyAmount, vio.currency) : 'بدون خصم مالي'}
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">راصد المخالفة</td>
                  <td>{vio.recordedBy}</td>
                  <td className="font-semibold bg-slate-50">القيد المحاسبي المرتبط</td>
                  <td className="font-mono-num">
                    {linkedVoucher ? `${linkedVoucher.voucherNumber} (${linkedVoucher.voucherType})` : 'غير مرحّل محاسبياً'}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="border border-slate-300 rounded p-3.5 bg-white space-y-2">
              <div className="font-display font-bold text-sm text-[#0F2744]">موضوع المخالفة ووقائعها:</div>
              <div className="font-bold text-slate-900">{vio.title}</div>
              <p className="leading-relaxed text-slate-700 whitespace-pre-line">
                {vio.description || 'تم توثيق الواقعة من قبل الإدارة والرقابة التشغيلية.'}
              </p>
              <div className="pt-2 border-t border-slate-200">
                <strong>الإجراء الإداري والمالي المعتمد: </strong>
                {vio.actionTaken || vio.severity}
                {vio.resolutionNote && (
                  <div className="mt-1 text-slate-600">
                    <strong>قرار المراجعة النهائية ({vio.reviewedBy || 'الإدارة'}): </strong>
                    {vio.resolutionNote}
                  </div>
                )}
              </div>
            </div>

            <div className="border border-slate-300 bg-slate-50 rounded p-2.5 text-[11px] text-slate-700">
              يُبلّغ المخالف بهذا القرار رسمياً، ويُعمل بمقتضاه في ملفه الوظيفي وكشف حسابه المالي اعتباراً من تاريخ اعتماده، مع حفظ حقه
              في التظلم الإداري خلال 7 أيام من تاريخ التبليغ.
            </div>

            <div className="grid grid-cols-3 gap-4 pt-8 text-center">
              <div className="border-t border-slate-400 pt-2">مُحرّر المخالفة ({vio.recordedBy})</div>
              <div className="border-t border-slate-400 pt-2">توقيع المخالف بالعلم والاستلام ({vio.staffName})</div>
              <div className="border-t border-slate-400 pt-2">اعتماد الإدارة والمحاسبة — مأرب</div>
            </div>
          </div>
        );
      }

      case 'bonus_voucher': {
        const bonus = bonuses.find((b) => b.id === printRequest.recordId);
        if (!bonus) return <p>لم يتم العثور على سجل المكافأة.</p>;
        const member = staff.find((s) => s.id === bonus.staffId);
        const linkedVoucher = bonus.accountingEntryId
          ? accounting.find((a) => a.id === bonus.accountingEntryId)
          : undefined;
        return (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-[#0F2744] bg-slate-50 p-3.5 rounded">
              <div className="flex items-center gap-3">
                <SalimBrandEmblem size={42} />
                <div>
                  <div className="font-display font-bold text-base text-[#0F2744]">
                    قرار وسند صرف مكافأة / حافز — رقم {bonus.bonusNumber}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    التاريخ: <span className="font-mono-num font-bold">{formatDayAndDateAr(bonus.date)}</span> · شهر الاستحقاق:{' '}
                    <span className="font-mono-num font-bold">{bonus.month}</span> · الفرع: <strong>{getBranchName(bonus.branchId)}</strong>
                  </div>
                </div>
              </div>
              <div className="font-bold text-xs text-emerald-800 border border-emerald-300 bg-emerald-50 px-3 py-1 rounded">
                {bonus.status}
              </div>
            </div>

            <table className="erp-table">
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50 w-36">المستفيد (الموظف/السائق)</td>
                  <td className="font-bold text-sm">{bonus.staffName}</td>
                  <td className="font-semibold bg-slate-50 w-36">الكود الوظيفي والصفة</td>
                  <td className="font-mono-num">{member ? `${member.employeeCode} — ${member.category}` : bonus.staffCategory}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">نوع المكافأة / الحافز</td>
                  <td className="font-semibold">{bonus.bonusType}</td>
                  <td className="font-semibold bg-slate-50">آلية الصرف</td>
                  <td className="font-bold text-[#1D4ED8]">{bonus.disbursementMode}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">مبلغ المكافأة</td>
                  <td className="font-mono-num font-bold text-base text-emerald-700">
                    {formatMoney(bonus.amount, bonus.currency)}
                  </td>
                  <td className="font-semibold bg-slate-50">رقم السند / القيد المحاسبي</td>
                  <td className="font-mono-num font-semibold">
                    {linkedVoucher ? `${linkedVoucher.voucherNumber} (${linkedVoucher.voucherType})` : bonus.voucherNumber || 'مقيدة للاستحقاق'}
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">مُصدر القرار</td>
                  <td>{bonus.createdBy}</td>
                  <td className="font-semibold bg-slate-50">الاعتماد المالي</td>
                  <td>{bonus.approvedBy || 'بانتظار الاعتماد النهائي'}</td>
                </tr>
              </tbody>
            </table>

            <div className="border border-slate-300 rounded p-3 bg-white space-y-1.5">
              <div className="font-display font-bold text-sm text-[#0F2744]">مبرر وموضوع المكافأة:</div>
              <p className="text-slate-800 leading-relaxed">{bonus.reason}</p>
              {bonus.approvedAt && (
                <p className="text-slate-600 text-[11px] border-t border-slate-200 pt-1.5 font-mono-num">
                  تاريخ الاعتماد: {formatDayAndDateAr(bonus.approvedAt)}
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-4 pt-8 text-center">
              <div className="border-t border-slate-400 pt-2">إعداد الشؤون الإدارية ({bonus.createdBy})</div>
              <div className="border-t border-slate-400 pt-2">توقيع المستفيد ({bonus.staffName})</div>
              <div className="border-t border-slate-400 pt-2">اعتماد الإدارة والمحاسبة — مأرب</div>
            </div>
          </div>
        );
      }

      case 'payroll_sheet': {
        const sheet = payrolls.find((p) => p.id === printRequest.recordId);
        if (!sheet) return <p>لم يتم العثور على كشف المرتبات المطلوب.</p>;
        const totalsByCur = CURRENCIES.map((cur) => {
          const rows = sheet.lines.filter((l) => l.currency === cur);
          return {
            currency: cur,
            count: rows.length,
            base: rows.reduce((s, r) => s + r.baseSalary, 0),
            bonuses: rows.reduce((s, r) => s + r.approvedBonuses, 0),
            allowances: rows.reduce((s, r) => s + r.overtimeOrAllowance, 0),
            penalties: rows.reduce((s, r) => s + r.approvedPenalties, 0),
            otherDed: rows.reduce((s, r) => s + r.advancesOrOtherDeductions, 0),
            net: rows.reduce((s, r) => s + r.netSalary, 0),
          };
        }).filter((c) => c.count > 0);

        return (
          <div className="space-y-4 text-xs">
            <div className="border-2 border-[#0F2744] bg-slate-50 p-3 rounded flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display font-bold text-base text-[#0F2744]">{sheet.title} — {sheet.payrollNumber}</div>
                <div className="text-slate-600 mt-0.5 font-mono-num">
                  شهر الاستحقاق: {sheet.month} · تاريخ التحرير: {formatDayAndDateAr(sheet.date)} · النطاق:{' '}
                  {sheet.branchScopeId === 'ALL' ? 'كافة الفروع' : getBranchName(sheet.branchScopeId)}
                </div>
              </div>
              <div className="text-left">
                <div className="font-bold text-xs px-3 py-1 rounded bg-[#0F2744] text-white">{sheet.status}</div>
                {sheet.voucherNumbers && sheet.voucherNumbers.length > 0 && (
                  <div className="font-mono-num text-[10px] text-slate-600 mt-1">سندات الصرف: {sheet.voucherNumbers.join(' · ')}</div>
                )}
              </div>
            </div>

            <table className="erp-table">
              <thead>
                <tr>
                  <th>الكود</th>
                  <th>الموظف / السائق</th>
                  <th>الفرع</th>
                  <th>الأساسي</th>
                  <th>مكافآت</th>
                  <th>بدلات</th>
                  <th>جزاءات (−)</th>
                  <th>سلف/خصم (−)</th>
                  <th>الصافي المستحق</th>
                  <th>العملة</th>
                </tr>
              </thead>
              <tbody>
                {sheet.lines.map((l) => (
                  <tr key={l.staffId}>
                    <td className="font-mono-num font-semibold">{l.employeeCode}</td>
                    <td>
                      <div className="font-bold">{l.staffName}</div>
                      <div className="text-[10px] text-slate-500">{l.jobTitle}</div>
                    </td>
                    <td>{l.branchName}</td>
                    <td className="font-mono-num">{formatNumber(l.baseSalary)}</td>
                    <td className="font-mono-num text-emerald-700">{l.approvedBonuses > 0 ? formatNumber(l.approvedBonuses) : '—'}</td>
                    <td className="font-mono-num">{l.overtimeOrAllowance > 0 ? formatNumber(l.overtimeOrAllowance) : '—'}</td>
                    <td className="font-mono-num text-red-700">{l.approvedPenalties > 0 ? formatNumber(l.approvedPenalties) : '—'}</td>
                    <td className="font-mono-num text-red-700">{l.advancesOrOtherDeductions > 0 ? formatNumber(l.advancesOrOtherDeductions) : '—'}</td>
                    <td className="font-mono-num font-bold text-[#0F2744]">{formatNumber(l.netSalary)}</td>
                    <td className="font-mono-num font-bold">{l.currency}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                {totalsByCur.map((c) => (
                  <tr key={`pay-tot-${c.currency}`}>
                    <td colSpan={3}>إجمالي ({CURRENCY_LABELS[c.currency].name} — {c.count} موظف)</td>
                    <td className="font-mono-num">{formatNumber(c.base)}</td>
                    <td className="font-mono-num text-emerald-700">{formatNumber(c.bonuses)}</td>
                    <td className="font-mono-num">{formatNumber(c.allowances)}</td>
                    <td className="font-mono-num text-red-700">{formatNumber(c.penalties)}</td>
                    <td className="font-mono-num text-red-700">{formatNumber(c.otherDed)}</td>
                    <td className="font-mono-num font-bold">{formatMoney(c.net, c.currency)}</td>
                    <td className="font-mono-num">{c.currency}</td>
                  </tr>
                ))}
              </tfoot>
            </table>

            {sheet.notes && (
              <div className="border border-slate-300 bg-slate-50 p-2.5 rounded">
                <strong>ملاحظات الكشف: </strong>{sheet.notes}
              </div>
            )}

            <div className="grid grid-cols-3 gap-4 pt-6 text-center">
              <div className="border-t border-slate-400 pt-2">إعداد الموارد البشرية ({sheet.preparedBy})</div>
              <div className="border-t border-slate-400 pt-2">المراجعة المحاسبية</div>
              <div className="border-t border-slate-400 pt-2">اعتماد الإدارة العامة ({sheet.approvedBy || 'مأرب'})</div>
            </div>
          </div>
        );
      }

      case 'payslip': {
        const sheet = payrolls.find((p) => p.id === printRequest.recordId);
        const line = sheet?.lines.find((l) => l.staffId === printRequest.selectedStaffId) || sheet?.lines[0];
        if (!sheet || !line) return <p>لم يتم العثور على قسيمة الراتب المطلوبة.</p>;
        const gross = (line.baseSalary || 0) + (line.approvedBonuses || 0) + (line.overtimeOrAllowance || 0);
        const ded = (line.approvedPenalties || 0) + (line.advancesOrOtherDeductions || 0);
        return (
          <div className="space-y-4 text-xs">
            <div className="border-2 border-[#0F2744] bg-slate-50 p-3 rounded flex justify-between items-center">
              <div>
                <div className="font-display font-bold text-base text-[#0F2744]">قسيمة راتب شهر {sheet.month} — {line.staffName}</div>
                <div className="text-slate-600 font-mono-num">
                  كشف: {sheet.payrollNumber} · الكود الوظيفي: {line.employeeCode} · الفرع: {line.branchName}
                </div>
              </div>
              <div className="font-bold px-3 py-1 rounded bg-[#0F2744] text-white">{sheet.status}</div>
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>البند</th>
                  <th>المستحقات (+)</th>
                  <th>الاستقطاعات (−)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>الراتب الأساسي الشهري ({line.jobTitle})</td>
                  <td className="font-mono-num font-bold">{formatMoney(line.baseSalary, line.currency)}</td>
                  <td className="font-mono-num">—</td>
                </tr>
                <tr>
                  <td>المكافآت والحوافز المعتمدة</td>
                  <td className="font-mono-num text-emerald-700">{formatMoney(line.approvedBonuses, line.currency)}</td>
                  <td className="font-mono-num">—</td>
                </tr>
                <tr>
                  <td>بدلات / إضافي</td>
                  <td className="font-mono-num">{formatMoney(line.overtimeOrAllowance, line.currency)}</td>
                  <td className="font-mono-num">—</td>
                </tr>
                <tr>
                  <td>خصومات المخالفات والجزاءات</td>
                  <td className="font-mono-num">—</td>
                  <td className="font-mono-num text-red-700">{formatMoney(line.approvedPenalties, line.currency)}</td>
                </tr>
                <tr>
                  <td>سلف واستقطاعات أخرى</td>
                  <td className="font-mono-num">—</td>
                  <td className="font-mono-num text-red-700">{formatMoney(line.advancesOrOtherDeductions, line.currency)}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td>الإجمالي وصافي الراتب المستحق للدفع</td>
                  <td className="font-mono-num">{formatMoney(gross, line.currency)}</td>
                  <td className="font-mono-num text-red-700">{formatMoney(ded, line.currency)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-center font-bold text-sm text-[#0F2744]">
                    صافي الراتب: {formatMoney(line.netSalary, line.currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
            <div className="grid grid-cols-2 gap-6 pt-6 text-center">
              <div className="border-t border-slate-400 pt-2">توقيع الموظف بالاستلام ({line.staffName})</div>
              <div className="border-t border-slate-400 pt-2">اعتماد المحاسبة والإدارة</div>
            </div>
          </div>
        );
      }

      case 'staff_driver_report': {
        const today = new Date().toISOString().slice(0, 10);
        const startDate = printRequest.startDate || `${today.slice(0, 7)}-01`;
        const endDate = printRequest.endDate || today;
        const staffReport = buildStaffDriverReport({
          staff,
          contracts,
          trips,
          bookings,
          parcels,
          custodies,
          settlements,
          accounting,
          violations,
          branches,
          startDate,
          endDate,
          branchScopeId: printRequest.branchScopeId || 'ALL',
          selectedStaffId: printRequest.selectedStaffId || printRequest.recordId,
        });
        const member = staffReport.selectedMember;
        if (!member) return <p>لم يتم العثور على ملف الموظف أو السائق المحدد.</p>;
        const salaryCur = member.currency;
        const baseSalary = staffReport.activeContract?.agreedSalary ?? member.monthlySalary;
        const penaltyInCur = staffReport.financialTotalsByCurrency[salaryCur].approvedPenalties;

        return (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-[#0F2744] bg-slate-50 p-3 rounded">
              <div className="space-y-1">
                <div className="font-display font-bold text-base text-[#0F2744]">
                  التقرير الإداري والمالي الشامل — {member.fullName}
                </div>
                <div className="text-slate-700 font-mono-num">
                  الكود: {member.employeeCode} · الصفة: {member.category} ({member.jobTitle}) · الفرع: {staffReport.branchName}
                </div>
                <div className="text-slate-600 font-mono-num text-[11px]">
                  الفترة: من {startDate} إلى {endDate} · الهوية: {member.nationalIdNumber} · الهاتف: {member.phone}
                </div>
              </div>
              {member.photoDataUrl && (
                <img
                  src={member.photoDataUrl}
                  alt={member.fullName}
                  className="w-16 h-16 object-cover rounded border border-slate-400"
                />
              )}
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="border border-slate-300 rounded p-2 bg-white">
                <div className="text-[10px] text-slate-500">الرحلات المنفذة</div>
                <div className="font-mono-num font-bold text-sm text-[#0F2744]">{staffReport.trips.length}</div>
              </div>
              <div className="border border-slate-300 rounded p-2 bg-white">
                <div className="text-[10px] text-slate-500">العهد المستلمة</div>
                <div className="font-mono-num font-bold text-sm text-[#1D4ED8]">{staffReport.custodies.length}</div>
              </div>
              <div className="border border-slate-300 rounded p-2 bg-white">
                <div className="text-[10px] text-slate-500">المخالفات المسجلة</div>
                <div className="font-mono-num font-bold text-sm text-red-700">{staffReport.violations.length}</div>
              </div>
              <div className="border border-slate-300 rounded p-2 bg-white">
                <div className="text-[10px] text-slate-500">صافي الراتب بعد الخصومات</div>
                <div className="font-mono-num font-bold text-sm text-[#0F2744]">
                  {formatMoney(staffReport.estimatedNetMonthlySalary, salaryCur)}
                </div>
              </div>
            </div>

            <table className="erp-table">
              <tbody>
                <tr>
                  <td className="font-semibold bg-slate-50">العقد الساري / الأخير</td>
                  <td className="font-mono-num">
                    {staffReport.activeContract
                      ? `${staffReport.activeContract.contractNumber} (${staffReport.activeContract.status} حتى ${staffReport.activeContract.endDate})`
                      : 'لا يوجد عقد مسجل'}
                  </td>
                  <td className="font-semibold bg-slate-50">الراتب الأساسي التعاقدي</td>
                  <td className="font-mono-num font-bold">{formatMoney(baseSalary, salaryCur)}</td>
                </tr>
                <tr>
                  <td className="font-semibold bg-slate-50">الخصومات المعتمدة بعملة الراتب</td>
                  <td className="font-mono-num font-bold text-red-700">{formatMoney(penaltyInCur, salaryCur)}</td>
                  <td className="font-semibold bg-slate-50">الركاب / الطرود برحلاته</td>
                  <td className="font-mono-num">
                    {staffReport.passengersCountOnTrips} راكب · {staffReport.parcelsCountOnTrips} طرد
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="font-display font-bold text-sm text-[#0F2744]">
              1. سجل الرحلات المسندة خلال الفترة ({staffReport.trips.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>رقم الرحلة</th>
                  <th>التاريخ</th>
                  <th>خط السير</th>
                  <th>المركبة</th>
                  <th>أجرة المقعد</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {staffReport.trips.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-3 text-slate-500">
                      لا توجد رحلات مسجلة باسمه في هذه الفترة.
                    </td>
                  </tr>
                ) : (
                  staffReport.trips.map((t) => (
                    <tr key={t.id}>
                      <td className="font-mono-num font-bold">{t.tripNumber}</td>
                      <td className="font-mono-num">{t.departureDate}</td>
                      <td>{t.routeLabel}</td>
                      <td className="font-mono-num">{t.vehicleCode} ({t.vehiclePlate})</td>
                      <td className="font-mono-num">{formatMoney(t.baseFare, t.currency)}</td>
                      <td>{t.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>إجمالي الرحلات: {staffReport.trips.length}</td>
                  <td colSpan={2} className="font-mono-num">
                    إيراد تذاكر الرحلات:{' '}
                    {enabledCurrencies
                      .map((c) => formatMoney(staffReport.financialTotalsByCurrency[c].tripsTicketRevenue, c))
                      .join(' | ')}
                  </td>
                </tr>
              </tfoot>
            </table>

            <div className="font-display font-bold text-sm text-[#0F2744]">
              2. سجل العهد المالية ومصاريف الطريق ({staffReport.custodies.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>رقم العهدة</th>
                  <th>التاريخ</th>
                  <th>العهدة المسلمة</th>
                  <th>المحصلات</th>
                  <th>المصاريف المعتمدة</th>
                  <th>الصافي المتبقي</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {staffReport.custodies.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-3 text-slate-500">
                      لا توجد عهد مالية مسجلة في هذه الفترة.
                    </td>
                  </tr>
                ) : (
                  staffReport.custodies.map((c) => (
                    <tr key={c.id}>
                      <td className="font-mono-num font-bold">{c.custodyNumber}</td>
                      <td className="font-mono-num">{c.openedAt.slice(0, 10)}</td>
                      <td className="font-mono-num">{formatMoney(c.openingAdvance, c.currency)}</td>
                      <td className="font-mono-num">{formatMoney(c.collectedAmount, c.currency)}</td>
                      <td className="font-mono-num text-red-700">{formatMoney(c.approvedExpenses, c.currency)}</td>
                      <td className="font-mono-num font-bold">{formatMoney(c.netBalance, c.currency)}</td>
                      <td>{c.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {staffReport.custodies.length > 0 && (
                <tfoot>
                  {CURRENCIES.filter((cur) => staffReport.custodies.some((c) => c.currency === cur)).map((cur) => {
                    const f = staffReport.financialTotalsByCurrency[cur];
                    return (
                      <tr key={`stf-cst-${cur}`}>
                        <td colSpan={2}>إجمالي العهد ({cur})</td>
                        <td className="font-mono-num">{formatMoney(f.custodyAdvance, cur)}</td>
                        <td className="font-mono-num">{formatMoney(f.custodyCollected, cur)}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(f.custodyExpenses, cur)}</td>
                        <td className="font-mono-num">{formatMoney(f.custodyNet, cur)}</td>
                        <td>—</td>
                      </tr>
                    );
                  })}
                </tfoot>
              )}
            </table>

            <div className="font-display font-bold text-sm text-[#0F2744]">
              3. سجل المخالفات والجزاءات ({staffReport.violations.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>رقم المخالفة</th>
                  <th>التاريخ</th>
                  <th>التصنيف والعنوان</th>
                  <th>الجزاء</th>
                  <th>الغرامة</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {staffReport.violations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-3 text-slate-500">
                      لا توجد مخالفات مسجلة في هذه الفترة — سجل نظيف.
                    </td>
                  </tr>
                ) : (
                  staffReport.violations.map((v) => (
                    <tr key={v.id}>
                      <td className="font-mono-num font-bold">{v.violationNumber}</td>
                      <td className="font-mono-num">{v.date}</td>
                      <td>
                        <div className="font-semibold">{v.title}</div>
                        <div className="text-[10px] text-slate-500">{v.category}</div>
                      </td>
                      <td>{v.severity}</td>
                      <td className="font-mono-num font-bold text-red-700">
                        {v.penaltyAmount > 0 ? formatMoney(v.penaltyAmount, v.currency) : '—'}
                      </td>
                      <td>{v.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {staffReport.violations.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={4}>إجمالي الجزاءات المعتمدة ({staffReport.violations.length} مخالفة)</td>
                    <td colSpan={2} className="font-mono-num text-red-700">
                      {enabledCurrencies
                        .map((c) => formatMoney(staffReport.financialTotalsByCurrency[c].approvedPenalties, c))
                        .join(' | ')}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>

            <div className="font-display font-bold text-sm text-[#0F2744]">
              4. كشف الحساب والقيود المحاسبية الخاصة بالطرف ({staffReport.partyAccountingEntries.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>رقم السند</th>
                  <th>النوع</th>
                  <th>البيان</th>
                  <th>مدين (+)</th>
                  <th>دائن (−)</th>
                  <th>العملة</th>
                </tr>
              </thead>
              <tbody>
                {staffReport.partyAccountingEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-3 text-slate-500">
                      لا توجد قيود مالية مباشرة على حساب الطرف في هذه الفترة.
                    </td>
                  </tr>
                ) : (
                  staffReport.partyAccountingEntries.map((a) => (
                    <tr key={a.id}>
                      <td className="font-mono-num">{a.date}</td>
                      <td className="font-mono-num font-bold">{a.voucherNumber}</td>
                      <td>{a.voucherType}</td>
                      <td>{a.description}</td>
                      <td className="font-mono-num text-[#1D4ED8]">{a.debit > 0 ? formatNumber(a.debit) : '—'}</td>
                      <td className="font-mono-num text-red-700">{a.credit > 0 ? formatNumber(a.credit) : '—'}</td>
                      <td className="font-mono-num font-bold">{a.currency}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {staffReport.partyAccountingEntries.length > 0 && (
                <tfoot>
                  {CURRENCIES.filter((cur) =>
                    staffReport.partyAccountingEntries.some((a) => a.currency === cur)
                  ).map((cur) => {
                    const f = staffReport.financialTotalsByCurrency[cur];
                    return (
                      <tr key={`stf-acc-${cur}`}>
                        <td colSpan={4}>إجمالي كشف الحساب ({cur})</td>
                        <td className="font-mono-num text-[#1D4ED8]">{formatMoney(f.ledgerDebit, cur)}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(f.ledgerCredit, cur)}</td>
                        <td className="font-mono-num">الصافي: {formatMoney(f.ledgerNet, cur)}</td>
                      </tr>
                    );
                  })}
                </tfoot>
              )}
            </table>

            <div className="grid grid-cols-3 gap-4 pt-6 text-center">
              <div className="border-t border-slate-400 pt-2">الشؤون الإدارية والموارد البشرية</div>
              <div className="border-t border-slate-400 pt-2">الإدارة المالية والمحاسبة</div>
              <div className="border-t border-slate-400 pt-2">اعتماد المدير العام — مأرب</div>
            </div>
          </div>
        );
      }

      case 'period_report': {
        const today = new Date().toISOString().slice(0, 10);
        const startDate = printRequest.startDate || today;
        const endDate = printRequest.endDate || today;
        const branchScopeId = printRequest.branchScopeId || 'ALL';
        const currencyScope = printRequest.currencyScope || 'ALL';
        const category = printRequest.reportCategory || 'trips';
        const activeCurs: CurrencyCode[] =
          currencyScope === 'ALL'
            ? enabledCurrencies.length > 0
              ? enabledCurrencies
              : ['YER']
            : [currencyScope];
        const scopeLabel =
          branchScopeId === 'ALL' ? 'كافة الفروع ونقاط الاستلام' : getBranchName(branchScopeId);

        const headerMeta = (
          <div className="border border-slate-300 bg-slate-50 p-2.5 flex flex-wrap justify-between gap-2 text-[11px]">
            <div>
              <strong>الفترة: </strong>
              <span className="font-mono-num">
                {startDate === endDate ? formatDayAndDateAr(startDate) : `من ${startDate} إلى ${endDate}`}
              </span>
            </div>
            <div>
              <strong>نطاق الفرع: </strong>
              {scopeLabel}
            </div>
            <div>
              <strong>العملات: </strong>
              <span className="font-mono-num">{activeCurs.join(' · ')}</span>
            </div>
          </div>
        );

        if (category === 'trips') {
          const rpt = buildTripsPeriodReport({
            trips,
            bookings,
            parcels,
            custodies,
            branches,
            startDate,
            endDate,
            branchScopeId,
            currencyScope,
            selectedTripId: printRequest.selectedTripId,
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>تحصيل التذاكر</th>
                    <th>الآجل / المتبقي</th>
                    <th>أجور الطرود</th>
                    <th>العهد المسلمة</th>
                    <th>مصاريف الطريق</th>
                    <th>صافي التشغيل</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurs.map((cur) => {
                    const g = rpt.totalsByCurrency[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num font-bold">{formatMoney(g.ticketCollected, cur)}</td>
                        <td className="font-mono-num">{formatMoney(g.ticketCreditOrRemaining, cur)}</td>
                        <td className="font-mono-num">{formatMoney(g.parcelShipping, cur)}</td>
                        <td className="font-mono-num">{formatMoney(g.custodyAdvance, cur)}</td>
                        <td className="font-mono-num">{formatMoney(g.roadExpenses, cur)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(g.netOperating, cur)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي المعادل (YER)</td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].ticketCollected, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].ticketCreditOrRemaining, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].parcelShipping, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].custodyAdvance, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num text-red-700">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].roadExpenses, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].netOperating, cur, exchangeRates), 0), 'YER')}
                    </td>
                  </tr>
                </tfoot>
              </table>

              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم الرحلة</th>
                    <th>التاريخ</th>
                    <th>خط السير</th>
                    <th>السائق والحافلة</th>
                    <th>الركاب / السعة</th>
                    <th>الطرود</th>
                    <th>التذاكر</th>
                    <th>أجور الطرود</th>
                    <th>مصاريف العهد</th>
                    <th>الصافي</th>
                  </tr>
                </thead>
                <tbody>
                  {rpt.rows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="text-center py-4 text-slate-500">
                        لا توجد رحلات في هذه الفترة.
                      </td>
                    </tr>
                  ) : (
                    rpt.rows.map((r) => {
                      const c = r.currencyTotals[r.trip.currency];
                      return (
                        <tr key={r.trip.id}>
                          <td className="font-mono-num font-bold">{r.trip.tripNumber}</td>
                          <td className="font-mono-num">{r.trip.departureDate}</td>
                          <td>{r.trip.routeLabel}</td>
                          <td>
                            {r.trip.driverName} ({r.trip.vehicleCode})
                          </td>
                          <td className="font-mono-num">
                            {r.activePassengersCount}/{r.trip.totalSeats} ({r.occupancyPct}%)
                          </td>
                          <td className="font-mono-num">{r.parcelCount}</td>
                          <td className="font-mono-num">{formatMoney(c.ticketCollected, r.trip.currency)}</td>
                          <td className="font-mono-num">{formatMoney(c.parcelShipping, r.trip.currency)}</td>
                          <td className="font-mono-num">{formatMoney(c.roadExpenses, r.trip.currency)}</td>
                          <td className="font-mono-num font-bold">{formatMoney(c.netOperating, r.trip.currency)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {rpt.rows.length > 0 && (
                  <tfoot>
                    {activeCurs.map((cur) => {
                      const g = rpt.totalsByCurrency[cur];
                      return (
                        <tr key={`pt-${cur}`}>
                          <td colSpan={4}>إجمالي رحلات الفترة ({cur})</td>
                          <td className="font-mono-num">
                            {rpt.totalPassengers}/{rpt.totalSeatsCapacity} ({rpt.overallOccupancyPct}%)
                          </td>
                          <td className="font-mono-num">{rpt.totalParcelsOnTrips}</td>
                          <td className="font-mono-num">{formatMoney(g.ticketCollected, cur)}</td>
                          <td className="font-mono-num">{formatMoney(g.parcelShipping, cur)}</td>
                          <td className="font-mono-num text-red-700">{formatMoney(g.roadExpenses, cur)}</td>
                          <td className="font-mono-num">{formatMoney(g.netOperating, cur)}</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        if (category === 'buses') {
          const rpt = buildBusesPeriodReport({
            trips,
            bookings,
            parcels,
            custodies,
            exchangeRates,
            startDate,
            endDate,
            branchScopeId,
            currencyScope,
            selectedVehicleCode: printRequest.selectedVehicleCode || 'ALL',
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>تحصيل التذاكر</th>
                    <th>أجور الطرود</th>
                    <th>العهد المسلمة</th>
                    <th>مصاريف الطريق</th>
                    <th>صافي التشغيل</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurs.map((cur) => {
                    const c = rpt.totalsByCurrency[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.ticketCollected, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.parcelShipping, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.custodyAdvance, cur)}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(c.roadExpenses, cur)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.netOperating, cur)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي المعادل (YER)</td>
                    <td className="font-mono-num">
                      {formatMoney(
                        activeCurs.reduce(
                          (s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].ticketCollected, cur, exchangeRates),
                          0
                        ),
                        'YER'
                      )}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(
                        activeCurs.reduce(
                          (s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].parcelShipping, cur, exchangeRates),
                          0
                        ),
                        'YER'
                      )}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(
                        activeCurs.reduce(
                          (s, cur) => s + convertToYer(rpt.totalsByCurrency[cur].custodyAdvance, cur, exchangeRates),
                          0
                        ),
                        'YER'
                      )}
                    </td>
                    <td className="font-mono-num text-red-700">
                      {formatMoney(rpt.consolidatedExpensesYer, 'YER')}
                    </td>
                    <td className="font-mono-num font-bold">{formatMoney(rpt.consolidatedNetYer, 'YER')}</td>
                  </tr>
                </tfoot>
              </table>

              <table className="erp-table">
                <thead>
                  <tr>
                    <th>الحافلة</th>
                    <th>اللوحة</th>
                    <th>السائقون</th>
                    <th>الرحلات</th>
                    <th>الركاب / السعة</th>
                    <th>الطرود</th>
                    <th>الإيرادات (YER)</th>
                    <th>المصاريف (YER)</th>
                    <th>الصافي (YER)</th>
                  </tr>
                </thead>
                <tbody>
                  {rpt.rows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-4 text-slate-500">
                        لا توجد حافلات مسجلة ضمن الفترة والنطاق المحدد.
                      </td>
                    </tr>
                  ) : (
                    rpt.rows.map((b) => (
                      <tr key={b.vehicleCode}>
                        <td className="font-mono-num font-bold">{b.vehicleCode}</td>
                        <td className="font-mono-num">{b.vehiclePlate}</td>
                        <td>{b.drivers.join('، ') || '—'}</td>
                        <td className="font-mono-num font-bold">{b.tripCount}</td>
                        <td className="font-mono-num">
                          {b.activePassengersCount}/{b.totalSeatsCapacity} ({b.occupancyPct}%)
                        </td>
                        <td className="font-mono-num">{b.parcelCount}</td>
                        <td className="font-mono-num">{formatMoney(b.consolidatedRevenueYer, 'YER')}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(b.consolidatedExpensesYer, 'YER')}</td>
                        <td className="font-mono-num font-bold">{formatMoney(b.consolidatedNetYer, 'YER')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {rpt.rows.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={3}>إجمالي الأسطول ({rpt.totalBuses} حافلة)</td>
                      <td className="font-mono-num">{rpt.totalTrips}</td>
                      <td className="font-mono-num">
                        {rpt.totalPassengers}/{rpt.totalSeatsCapacity} ({rpt.overallOccupancyPct}%)
                      </td>
                      <td className="font-mono-num">{rpt.totalParcels}</td>
                      <td className="font-mono-num">{formatMoney(rpt.consolidatedRevenueYer, 'YER')}</td>
                      <td className="font-mono-num text-red-700">{formatMoney(rpt.consolidatedExpensesYer, 'YER')}</td>
                      <td className="font-mono-num font-bold">{formatMoney(rpt.consolidatedNetYer, 'YER')}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        if (category === 'parcels') {
          const rpt = buildParcelsPeriodReport({
            parcels,
            branches,
            startDate,
            endDate,
            branchScopeId,
            currencyScope,
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>عدد الطرود</th>
                    <th>أجور الشحن</th>
                    <th>مدفوع إرسال</th>
                    <th>شحن عند الاستلام</th>
                    <th>تحصيل بضاعة COD</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurs.map((cur) => {
                    const c = rpt.currencyTotals[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num font-bold">{c.parcelCount}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.totalShippingFee, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.paidAtSendTotal, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.codShippingDueTotal, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.codGoodsTotal, cur)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي المعادل (YER)</td>
                    <td className="font-mono-num">
                      {activeCurs.reduce((s, cur) => s + rpt.currencyTotals[cur].parcelCount, 0)}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.currencyTotals[cur].totalShippingFee, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.currencyTotals[cur].paidAtSendTotal, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.currencyTotals[cur].codShippingDueTotal, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(rpt.currencyTotals[cur].codGoodsTotal, cur, exchangeRates), 0), 'YER')}
                    </td>
                  </tr>
                </tfoot>
              </table>

              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم البوليصة</th>
                    <th>التاريخ</th>
                    <th>المرسل ← المستلم</th>
                    <th>المسار</th>
                    <th>أجرة الشحن</th>
                    <th>COD</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {rpt.parcels.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-4 text-slate-500">
                        لا توجد طرود في هذه الفترة.
                      </td>
                    </tr>
                  ) : (
                    rpt.parcels.map((p) => (
                      <tr key={p.id}>
                        <td className="font-mono-num font-bold">{p.trackingNumber}</td>
                        <td className="font-mono-num">{p.createdAt.slice(0, 10)}</td>
                        <td>
                          {p.senderName} ← {p.receiverName}
                        </td>
                        <td>
                          {getBranchName(p.senderBranchId)} ← {getBranchName(p.receiverBranchId)}
                        </td>
                        <td className="font-mono-num">{formatMoney(p.shippingFee, p.currency)}</td>
                        <td className="font-mono-num">{formatMoney(p.codAmount || 0, p.currency)}</td>
                        <td>{p.temporaryDropoff ? `${p.status} (${p.temporaryDropoff.pointName})` : p.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {rpt.parcels.length > 0 && (
                  <tfoot>
                    {activeCurs.map((cur) => {
                      const c = rpt.currencyTotals[cur];
                      return (
                        <tr key={`pp-${cur}`}>
                          <td colSpan={4}>إجمالي الطرود ({cur} — {c.parcelCount} بوليصة)</td>
                          <td className="font-mono-num">{formatMoney(c.totalShippingFee, cur)}</td>
                          <td className="font-mono-num">{formatMoney(c.codGoodsTotal, cur)}</td>
                          <td>—</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        if (category === 'branches') {
          const rpt = buildBranchesPeriodReport({
            branches,
            bookings,
            parcels,
            accounting,
            custodies,
            settlements,
            startDate,
            endDate,
            branchScopeId,
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>الفرع</th>
                    <th>العملة</th>
                    <th>التذاكر</th>
                    <th>الطرود</th>
                    <th>إجمالي الإيراد</th>
                    <th>المصروفات والعهد</th>
                    <th>الصافي المتوقع</th>
                    <th>المورد</th>
                    <th>الفرق</th>
                  </tr>
                </thead>
                <tbody>
                  {rpt.rows.map((r) =>
                    activeCurs.map((cur) => {
                      const c = r.currencies[cur];
                      return (
                        <tr key={`${r.branch.id}-${cur}`}>
                          <td className="font-bold">{r.branch.name}</td>
                          <td className="font-mono-num font-bold">{cur}</td>
                          <td className="font-mono-num">{formatNumber(c.ticketRevenue)}</td>
                          <td className="font-mono-num">{formatNumber(c.parcelRevenue)}</td>
                          <td className="font-mono-num font-bold">{formatNumber(c.totalRevenue)}</td>
                          <td className="font-mono-num">{formatNumber(c.totalExpenses)}</td>
                          <td className="font-mono-num font-bold">{formatNumber(c.expectedNet)}</td>
                          <td className="font-mono-num">{formatNumber(c.remittedAmount)}</td>
                          <td className="font-mono-num font-bold">
                            {c.variance > 0 ? '+' : ''}
                            {formatNumber(c.variance)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot>
                  {activeCurs.map((cur) => {
                    const g = rpt.totalsByCurrency[cur];
                    return (
                      <tr key={`pb-${cur}`}>
                        <td>الإجمالي العام ({cur})</td>
                        <td className="font-mono-num">{cur}</td>
                        <td className="font-mono-num">{formatNumber(g.ticketRevenue)}</td>
                        <td className="font-mono-num">{formatNumber(g.parcelRevenue)}</td>
                        <td className="font-mono-num">{formatNumber(g.totalRevenue)}</td>
                        <td className="font-mono-num text-red-700">{formatNumber(g.totalExpenses)}</td>
                        <td className="font-mono-num">{formatNumber(g.expectedNet)}</td>
                        <td className="font-mono-num">{formatNumber(g.remittedAmount)}</td>
                        <td className="font-mono-num">{formatNumber(g.variance)}</td>
                      </tr>
                    );
                  })}
                </tfoot>
              </table>
            </div>
          );
        }

        if (category === 'custody') {
          const rpt = buildCustodyPeriodReport({
            custodies,
            startDate,
            endDate,
            branchScopeId,
            currencyScope,
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم العهدة</th>
                    <th>تاريخ الفتح</th>
                    <th>السائق</th>
                    <th>الفرع</th>
                    <th>العهدة المسلمة</th>
                    <th>المصاريف المعتمدة</th>
                    <th>الصافي</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {rpt.custodies.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-4 text-slate-500">
                        لا توجد عهد في هذه الفترة.
                      </td>
                    </tr>
                  ) : (
                    rpt.custodies.map((c) => (
                      <tr key={c.id}>
                        <td className="font-mono-num font-bold">{c.custodyNumber}</td>
                        <td className="font-mono-num">{c.openedAt.slice(0, 10)}</td>
                        <td className="font-semibold">{c.driverName}</td>
                        <td>{getBranchName(c.branchId)}</td>
                        <td className="font-mono-num">{formatMoney(c.openingAdvance, c.currency)}</td>
                        <td className="font-mono-num">{formatMoney(c.approvedExpenses, c.currency)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.netBalance, c.currency)}</td>
                        <td>{c.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {rpt.custodies.length > 0 && (
                  <tfoot>
                    {activeCurs.map((cur) => {
                      const g = rpt.currencyTotals[cur];
                      return (
                        <tr key={`pc-${cur}`}>
                          <td colSpan={4}>إجمالي عهد الفترة ({cur} — {g.custodyCount} عهدة)</td>
                          <td className="font-mono-num">{formatMoney(g.openingAdvanceTotal, cur)}</td>
                          <td className="font-mono-num text-red-700">{formatMoney(g.approvedExpensesTotal, cur)}</td>
                          <td className="font-mono-num">{formatMoney(g.netBalanceTotal, cur)}</td>
                          <td>—</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        if (category === 'hr') {
          const rpt = buildHrContractsReport({
            staff,
            contracts,
            startDate,
            endDate,
            branchScopeId,
            currencyScope,
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم العقد</th>
                    <th>الموظف / السائق</th>
                    <th>الفرع</th>
                    <th>تاريخ البدء</th>
                    <th>تاريخ الانتهاء</th>
                    <th>الراتب المتفق عليه</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {rpt.contracts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-4 text-slate-500">
                        لا توجد عقود ضمن النطاق المحدد.
                      </td>
                    </tr>
                  ) : (
                    rpt.contracts.map((c) => (
                      <tr key={c.id}>
                        <td className="font-mono-num font-bold">{c.contractNumber}</td>
                        <td className="font-semibold">{c.staffName}</td>
                        <td>{getBranchName(c.branchId)}</td>
                        <td className="font-mono-num">{c.startDate}</td>
                        <td className="font-mono-num">{c.endDate}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.agreedSalary, c.currency)}</td>
                        <td>{c.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {rpt.contracts.length > 0 && (
                  <tfoot>
                    {activeCurs.map((cur) => (
                      <tr key={`phr-${cur}`}>
                        <td colSpan={5}>إجمالي رواتب العقود ({cur})</td>
                        <td className="font-mono-num">
                          {formatMoney(
                            rpt.contracts.filter((c) => c.currency === cur).reduce((s, c) => s + c.agreedSalary, 0),
                            cur
                          )}
                        </td>
                        <td>—</td>
                      </tr>
                    ))}
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        if (category === 'staff_driver') {
          const staffRpt = buildStaffDriverReport({
            staff,
            contracts,
            trips,
            bookings,
            parcels,
            custodies,
            settlements,
            accounting,
            violations,
            branches,
            startDate,
            endDate,
            branchScopeId,
            selectedStaffId: printRequest.selectedStaffId,
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>الكود</th>
                    <th>الاسم</th>
                    <th>الصفة</th>
                    <th>الفرع</th>
                    <th>الرحلات</th>
                    <th>العهد</th>
                    <th>مصاريف الطريق</th>
                    <th>المخالفات</th>
                    <th>الخصومات المعتمدة</th>
                  </tr>
                </thead>
                <tbody>
                  {staffRpt.directoryRows.map((row) => (
                    <tr key={row.member.id}>
                      <td className="font-mono-num font-bold">{row.member.employeeCode}</td>
                      <td className="font-semibold">{row.member.fullName}</td>
                      <td>{row.member.category}</td>
                      <td>{row.branchName}</td>
                      <td className="font-mono-num">{row.tripsCount}</td>
                      <td className="font-mono-num">{row.custodiesCount}</td>
                      <td className="font-mono-num">
                        {activeCurs
                          .filter((c) => row.roadExpensesByCur[c] > 0)
                          .map((c) => formatMoney(row.roadExpensesByCur[c], c))
                          .join(' · ') || '—'}
                      </td>
                      <td className="font-mono-num">{row.violationsCount}</td>
                      <td className="font-mono-num text-red-700">
                        {activeCurs
                          .filter((c) => row.approvedPenaltiesByCur[c] > 0)
                          .map((c) => formatMoney(row.approvedPenaltiesByCur[c], c))
                          .join(' · ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}>الإجمالي العام للكوادر ({staffRpt.directoryRows.length})</td>
                    <td className="font-mono-num">
                      {staffRpt.directoryRows.reduce((s, r) => s + r.tripsCount, 0)}
                    </td>
                    <td className="font-mono-num">
                      {staffRpt.directoryRows.reduce((s, r) => s + r.custodiesCount, 0)}
                    </td>
                    <td className="font-mono-num">
                      {activeCurs
                        .map((c) =>
                          formatMoney(
                            staffRpt.directoryRows.reduce((s, r) => s + r.roadExpensesByCur[c], 0),
                            c
                          )
                        )
                        .join(' | ')}
                    </td>
                    <td className="font-mono-num">
                      {staffRpt.directoryRows.reduce((s, r) => s + r.violationsCount, 0)}
                    </td>
                    <td className="font-mono-num text-red-700">
                      {activeCurs
                        .map((c) =>
                          formatMoney(
                            staffRpt.directoryRows.reduce((s, r) => s + r.approvedPenaltiesByCur[c], 0),
                            c
                          )
                        )
                        .join(' | ')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        }

        if (category === 'violations') {
          const vioRpt = buildViolationsPeriodReport({
            violations,
            startDate,
            endDate,
            branchScopeId,
            currencyScope,
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم المخالفة</th>
                    <th>التاريخ</th>
                    <th>المخالف</th>
                    <th>الفرع</th>
                    <th>التصنيف والموضوع</th>
                    <th>الجزاء</th>
                    <th>الغرامة</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {vioRpt.violations.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-4 text-slate-500">
                        لا توجد مخالفات في الفترة المحددة.
                      </td>
                    </tr>
                  ) : (
                    vioRpt.violations.map((v) => (
                      <tr key={v.id}>
                        <td className="font-mono-num font-bold">{v.violationNumber}</td>
                        <td className="font-mono-num">{v.date}</td>
                        <td className="font-semibold">{v.staffName}</td>
                        <td>{getBranchName(v.branchId)}</td>
                        <td>
                          <div className="font-semibold">{v.title}</div>
                          <div className="text-[10px] text-slate-500">{v.category}</div>
                        </td>
                        <td>{v.severity}</td>
                        <td className="font-mono-num text-red-700 font-bold">
                          {v.penaltyAmount > 0 ? formatMoney(v.penaltyAmount, v.currency) : '—'}
                        </td>
                        <td>{v.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {vioRpt.violations.length > 0 && (
                  <tfoot>
                    {activeCurs.map((cur) => {
                      const c = vioRpt.currencyTotals[cur];
                      return (
                        <tr key={`pvio-${cur}`}>
                          <td colSpan={6}>
                            إجمالي المخالفات ({cur} — العدد: {c.count} | المعتمدة: {c.approvedCount})
                          </td>
                          <td className="font-mono-num text-red-700">{formatMoney(c.approvedPenalty, cur)}</td>
                          <td className="font-mono-num">المرصود: {formatMoney(c.totalPenalty, cur)}</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        if (category === 'bonuses_payroll') {
          const bpRpt = buildBonusesPayrollReport({
            bonuses,
            payrolls,
            startDate,
            endDate,
            branchScopeId,
            currencyScope,
          });
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>عدد المكافآت</th>
                    <th>المكافآت المعتمدة/المصروفة</th>
                    <th>إجمالي الرواتب الأساسية</th>
                    <th>إضافي وبدلات</th>
                    <th>الجزاءات والسلف (−)</th>
                    <th>صافي المرتبات</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurs.map((cur) => {
                    const t = bpRpt.currencyTotals[cur];
                    return (
                      <tr key={`bp-tot-${cur}`}>
                        <td className="font-bold">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num">{t.bonusesCount}</td>
                        <td className="font-mono-num text-emerald-700 font-bold">{formatMoney(t.bonusesApprovedOrPaid, cur)}</td>
                        <td className="font-mono-num">{formatMoney(t.payrollBaseSalaries, cur)}</td>
                        <td className="font-mono-num">{formatMoney(t.payrollAllowances, cur)}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(t.payrollPenalties + t.payrollOtherDeductions, cur)}</td>
                        <td className="font-mono-num font-bold text-[#0F2744]">{formatMoney(t.payrollNetTotal, cur)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="font-display font-bold text-sm text-[#0F2744]">كشوف المرتبات الشهرية ({bpRpt.payrolls.length})</div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم الكشف</th>
                    <th>الشهر</th>
                    <th>العنوان</th>
                    <th>الموظفون</th>
                    <th>الحالة</th>
                    <th>صافي الكشف</th>
                  </tr>
                </thead>
                <tbody>
                  {bpRpt.payrolls.length === 0 ? (
                    <tr><td colSpan={6} className="text-center py-3 text-slate-500">لا توجد كشوف مرتبات في الفترة المحددة.</td></tr>
                  ) : (
                    bpRpt.payrolls.map((sheet) => (
                      <tr key={sheet.id}>
                        <td className="font-mono-num font-bold">{sheet.payrollNumber}</td>
                        <td className="font-mono-num">{sheet.month}</td>
                        <td>{sheet.title}</td>
                        <td className="font-mono-num">{sheet.lines.length}</td>
                        <td>{sheet.status}</td>
                        <td className="font-mono-num font-bold">
                          {activeCurs
                            .map((cur) => {
                              const sum = sheet.lines.filter((l) => l.currency === cur).reduce((s, l) => s + l.netSalary, 0);
                              return sum > 0 ? formatMoney(sum, cur) : null;
                            })
                            .filter(Boolean)
                            .join(' | ') || '0'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              <div className="font-display font-bold text-sm text-[#0F2744]">سجل المكافآت والحوافز ({bpRpt.bonuses.length})</div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم المكافأة</th>
                    <th>التاريخ</th>
                    <th>الموظف / السائق</th>
                    <th>الفرع</th>
                    <th>النوع والسبب</th>
                    <th>المبلغ</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {bpRpt.bonuses.length === 0 ? (
                    <tr><td colSpan={7} className="text-center py-3 text-slate-500">لا توجد مكافآت في الفترة المحددة.</td></tr>
                  ) : (
                    bpRpt.bonuses.map((b) => (
                      <tr key={b.id}>
                        <td className="font-mono-num font-bold">{b.bonusNumber}</td>
                        <td className="font-mono-num">{b.date}</td>
                        <td className="font-semibold">{b.staffName}</td>
                        <td>{getBranchName(b.branchId)}</td>
                        <td>{b.bonusType} — {b.reason}</td>
                        <td className="font-mono-num font-bold text-emerald-700">{formatMoney(b.amount, b.currency)}</td>
                        <td>{b.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          );
        }

        // Financial Accounting Sub-reports
        const accRpt = buildFinancialAccountingReports({
          bookings,
          parcels,
          accounting,
          custodies,
          branches,
          exchangeRates,
          startDate,
          endDate,
          branchScopeId,
          currencyScope,
          voucherTypeFilter: printRequest.voucherTypeFilter || 'ALL',
        });
        const sub = printRequest.accountingSubReport || 'income_statement';

        if (sub === 'income_statement') {
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>البيان المالي</th>
                    {activeCurs.map((cur) => (
                      <th key={cur}>{CURRENCY_LABELS[cur].name} ({cur})</th>
                    ))}
                    <th>المعادل الموحد (YER)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="font-semibold">إيرادات مبيعات التذاكر</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">
                        {formatMoney(accRpt.incomeStatement.byCurrency[cur].ticketSalesRevenue, cur)}
                      </td>
                    ))}
                    <td className="font-mono-num">—</td>
                  </tr>
                  <tr>
                    <td className="font-semibold">إيرادات أجور شحن الطرود</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">
                        {formatMoney(accRpt.incomeStatement.byCurrency[cur].parcelShippingRevenue, cur)}
                      </td>
                    ))}
                    <td className="font-mono-num">—</td>
                  </tr>
                  <tr>
                    <td className="font-semibold">مقبوضات تشغيلية أخرى</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">
                        {formatMoney(accRpt.incomeStatement.byCurrency[cur].otherOperatingRevenue, cur)}
                      </td>
                    ))}
                    <td className="font-mono-num">—</td>
                  </tr>
                  <tr>
                    <td className="font-bold">إجمالي الإيرادات التشغيلية</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num font-bold">
                        {formatMoney(accRpt.incomeStatement.byCurrency[cur].totalRevenue, cur)}
                      </td>
                    ))}
                    <td className="font-mono-num font-bold">
                      {formatMoney(accRpt.incomeStatement.consolidatedTotalRevenueYer, 'YER')}
                    </td>
                  </tr>
                  <tr>
                    <td className="font-semibold">(-) مصروفات الفروع (سندات صرف)</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">
                        {formatMoney(accRpt.incomeStatement.byCurrency[cur].branchExpenseVouchers, cur)}
                      </td>
                    ))}
                    <td className="font-mono-num">—</td>
                  </tr>
                  <tr>
                    <td className="font-semibold">(-) مصاريف الطريق والعهد</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">
                        {formatMoney(accRpt.incomeStatement.byCurrency[cur].driverRoadExpenses, cur)}
                      </td>
                    ))}
                    <td className="font-mono-num">
                      {formatMoney(accRpt.incomeStatement.consolidatedTotalExpensesYer, 'YER')}
                    </td>
                  </tr>
                  <tr>
                    <td className="font-bold">(=) صافي الربح التشغيلي</td>
                    {activeCurs.map((cur) => {
                      const r = accRpt.incomeStatement.byCurrency[cur];
                      return (
                        <td key={cur} className="font-mono-num font-bold">
                          {formatMoney(r.netOperatingIncome, cur)} ({r.profitMarginPct}%)
                        </td>
                      );
                    })}
                    <td className="font-mono-num font-bold">
                      {formatMoney(accRpt.incomeStatement.consolidatedNetIncomeYer, 'YER')} (
                      {accRpt.incomeStatement.consolidatedMarginPct}%)
                    </td>
                  </tr>
                </tbody>
              </table>

              {accRpt.incomeStatement.expensesByCategory.length > 0 && (
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>تصنيف المصروف</th>
                      <th>عدد البنود</th>
                      {activeCurs.map((cur) => (
                        <th key={cur}>{CURRENCY_LABELS[cur].name} ({cur})</th>
                      ))}
                      <th>المعادل (YER)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accRpt.incomeStatement.expensesByCategory.map((row) => (
                      <tr key={row.category}>
                        <td className="font-semibold">{row.category}</td>
                        <td className="font-mono-num">{row.count}</td>
                        {activeCurs.map((cur) => (
                          <td key={cur} className="font-mono-num text-red-700">
                            {formatMoney(row.byCurrency[cur], cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-bold text-red-700">
                          {formatMoney(row.consolidatedYer, 'YER')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>إجمالي المصروفات المصنفة</td>
                      <td className="font-mono-num">
                        {accRpt.incomeStatement.expensesByCategory.reduce((s, r) => s + r.count, 0)}
                      </td>
                      {activeCurs.map((cur) => (
                        <td key={cur} className="font-mono-num text-red-700">
                          {formatMoney(
                            accRpt.incomeStatement.expensesByCategory.reduce((s, r) => s + r.byCurrency[cur], 0),
                            cur
                          )}
                        </td>
                      ))}
                      <td className="font-mono-num font-bold text-red-700">
                        {formatMoney(accRpt.incomeStatement.consolidatedTotalExpensesYer, 'YER')}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          );
        }

        if (sub === 'balance_sheet') {
          const bs = accRpt.balanceSheet;
          const sumYer = (selector: (cur: CurrencyCode) => number) =>
            activeCurs.reduce((s, cur) => s + convertToYer(selector(cur), cur, exchangeRates), 0);
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>بند المركز المالي (كما في {bs.asOfDate})</th>
                    {activeCurs.map((cur) => (
                      <th key={cur}>{CURRENCY_LABELS[cur].name} ({cur})</th>
                    ))}
                    <th>المعادل الموحد (YER)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-slate-50">
                    <td colSpan={activeCurs.length + 2} className="font-bold">أولاً: الأصول</td>
                  </tr>
                  <tr>
                    <td>النقدية بالصناديق الصافية</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">{formatMoney(bs.byCurrency[cur].cashAndBoxesNet, cur)}</td>
                    ))}
                    <td className="font-mono-num">{formatMoney(sumYer((c) => bs.byCurrency[c].cashAndBoxesNet), 'YER')}</td>
                  </tr>
                  <tr>
                    <td>أرصدة البنوك والتحويلات</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">{formatMoney(bs.byCurrency[cur].bankAndTransferBalances, cur)}</td>
                    ))}
                    <td className="font-mono-num">{formatMoney(sumYer((c) => bs.byCurrency[c].bankAndTransferBalances), 'YER')}</td>
                  </tr>
                  <tr>
                    <td>عهد السائقين المفتوحة (ذمم مدينة)</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">{formatMoney(bs.byCurrency[cur].openCustodyAdvances, cur)}</td>
                    ))}
                    <td className="font-mono-num">{formatMoney(sumYer((c) => bs.byCurrency[c].openCustodyAdvances), 'YER')}</td>
                  </tr>
                  <tr>
                    <td>ذمم العملاء والمتبقي غير المحصل</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">{formatMoney(bs.byCurrency[cur].customerReceivables, cur)}</td>
                    ))}
                    <td className="font-mono-num">{formatMoney(sumYer((c) => bs.byCurrency[c].customerReceivables), 'YER')}</td>
                  </tr>
                  <tr className="bg-blue-50/60">
                    <td className="font-bold">إجمالي الأصول</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num font-bold">{formatMoney(bs.byCurrency[cur].totalAssets, cur)}</td>
                    ))}
                    <td className="font-mono-num font-bold">{formatMoney(bs.consolidatedAssetsYer, 'YER')}</td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td colSpan={activeCurs.length + 2} className="font-bold">ثانياً: الالتزامات</td>
                  </tr>
                  <tr>
                    <td>مستحقات السائقين المفتوحة</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">{formatMoney(bs.byCurrency[cur].driverPayables, cur)}</td>
                    ))}
                    <td className="font-mono-num">{formatMoney(sumYer((c) => bs.byCurrency[c].driverPayables), 'YER')}</td>
                  </tr>
                  <tr>
                    <td>مستحقات بضائع الدفع عند الاستلام (COD)</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">{formatMoney(bs.byCurrency[cur].codGoodsPayables, cur)}</td>
                    ))}
                    <td className="font-mono-num">{formatMoney(sumYer((c) => bs.byCurrency[c].codGoodsPayables), 'YER')}</td>
                  </tr>
                  <tr className="bg-amber-50/60">
                    <td className="font-bold">إجمالي الالتزامات</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num font-bold">{formatMoney(bs.byCurrency[cur].totalLiabilities, cur)}</td>
                    ))}
                    <td className="font-mono-num font-bold">{formatMoney(bs.consolidatedLiabilitiesYer, 'YER')}</td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td colSpan={activeCurs.length + 2} className="font-bold">ثالثاً: حقوق الملكية</td>
                  </tr>
                  <tr>
                    <td>صافي الدخل التراكمي</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">{formatMoney(bs.byCurrency[cur].cumulativeNetIncome, cur)}</td>
                    ))}
                    <td className="font-mono-num">{formatMoney(sumYer((c) => bs.byCurrency[c].cumulativeNetIncome), 'YER')}</td>
                  </tr>
                  <tr>
                    <td>رأس المال واحتياطي التوازن</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num">{formatMoney(bs.byCurrency[cur].capitalAndBalancingReserve, cur)}</td>
                    ))}
                    <td className="font-mono-num">{formatMoney(sumYer((c) => bs.byCurrency[c].capitalAndBalancingReserve), 'YER')}</td>
                  </tr>
                  <tr>
                    <td className="font-bold">إجمالي حقوق الملكية</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num font-bold">{formatMoney(bs.byCurrency[cur].totalEquity, cur)}</td>
                    ))}
                    <td className="font-mono-num font-bold">{formatMoney(bs.consolidatedEquityYer, 'YER')}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <td>إجمالي الالتزامات وحقوق الملكية</td>
                    {activeCurs.map((cur) => (
                      <td key={cur} className="font-mono-num font-bold">{formatMoney(bs.byCurrency[cur].totalLiabilitiesAndEquity, cur)}</td>
                    ))}
                    <td className="font-mono-num font-bold">
                      {formatMoney(bs.consolidatedLiabilitiesYer + bs.consolidatedEquityYer, 'YER')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        }

        if (sub === 'trial_balance') {
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>التصنيف</th>
                    <th>الحساب / الطرف</th>
                    <th>العملة</th>
                    <th>أول مدين</th>
                    <th>أول دائن</th>
                    <th>حركة مدين</th>
                    <th>حركة دائن</th>
                    <th>ختامي مدين</th>
                    <th>ختامي دائن</th>
                  </tr>
                </thead>
                <tbody>
                  {accRpt.trialBalance.rows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-4 text-slate-500">
                        لا توجد قيود محاسبية حتى {endDate}.
                      </td>
                    </tr>
                  ) : (
                    accRpt.trialBalance.rows.map((r) => (
                      <tr key={r.key}>
                        <td>{r.accountPartyType}</td>
                        <td className="font-bold">{r.partyName}</td>
                        <td className="font-mono-num font-bold">{r.currency}</td>
                        <td className="font-mono-num">{formatNumber(r.openingDebit)}</td>
                        <td className="font-mono-num">{formatNumber(r.openingCredit)}</td>
                        <td className="font-mono-num">{formatNumber(r.periodDebit)}</td>
                        <td className="font-mono-num">{formatNumber(r.periodCredit)}</td>
                        <td className="font-mono-num font-bold">{formatNumber(r.closingDebitBalance)}</td>
                        <td className="font-mono-num font-bold">{formatNumber(r.closingCreditBalance)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  {activeCurs.map((cur) => {
                    const t = accRpt.trialBalance.totalsByCurrency[cur];
                    return (
                      <tr key={cur}>
                        <td colSpan={2}>الإجمالي ({cur})</td>
                        <td className="font-mono-num">{cur}</td>
                        <td className="font-mono-num">{formatNumber(t.openingDebit)}</td>
                        <td className="font-mono-num">{formatNumber(t.openingCredit)}</td>
                        <td className="font-mono-num">{formatNumber(t.periodDebit)}</td>
                        <td className="font-mono-num">{formatNumber(t.periodCredit)}</td>
                        <td className="font-mono-num">{formatNumber(t.closingDebit)}</td>
                        <td className="font-mono-num">{formatNumber(t.closingCredit)}</td>
                      </tr>
                    );
                  })}
                </tfoot>
              </table>
            </div>
          );
        }

        if (sub === 'cash_transfers_aging') {
          return (
            <div className="space-y-4 text-xs">
              {headerMeta}
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>تحصيل نقدي</th>
                    <th>مصروفات وعهد نقدية</th>
                    <th>صافي النقدية</th>
                    <th>إجمالي التحويلات</th>
                    <th>الذمم الآجلة والمتبقي</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurs.map((cur) => {
                    const c = accRpt.cashTransfersAging.cashByCurrency[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num">{formatMoney(c.totalCashInflow, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.voucherCashOutflow, cur)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.netCashFlow, cur)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.transferTotal, cur)}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.receivablesTotal, cur)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي المعادل (YER)</td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(accRpt.cashTransfersAging.cashByCurrency[cur].totalCashInflow, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num text-red-700">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(accRpt.cashTransfersAging.cashByCurrency[cur].voucherCashOutflow, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(accRpt.cashTransfersAging.cashByCurrency[cur].netCashFlow, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(accRpt.cashTransfersAging.cashByCurrency[cur].transferTotal, cur, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurs.reduce((s, cur) => s + convertToYer(accRpt.cashTransfersAging.cashByCurrency[cur].receivablesTotal, cur, exchangeRates), 0), 'YER')}
                    </td>
                  </tr>
                </tfoot>
              </table>

              <table className="erp-table">
                <thead>
                  <tr>
                    <th>المرجع</th>
                    <th>العميل / المستلم</th>
                    <th>الفرع</th>
                    <th>التاريخ</th>
                    <th>النوع</th>
                    <th>المبلغ المستحق</th>
                    <th>الفئة العمرية</th>
                  </tr>
                </thead>
                <tbody>
                  {accRpt.cashTransfersAging.receivables.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-4 text-slate-500">
                        لا توجد ذمم آجلة أو مبالغ متبقية مفتوحة.
                      </td>
                    </tr>
                  ) : (
                    accRpt.cashTransfersAging.receivables.map((r) => (
                      <tr key={r.id}>
                        <td className="font-mono-num font-bold">{r.referenceNumber}</td>
                        <td>{r.partyName}</td>
                        <td>{r.branchName}</td>
                        <td className="font-mono-num">{r.date}</td>
                        <td>{r.paymentLabel}</td>
                        <td className="font-mono-num font-bold">{formatMoney(r.amountDue, r.currency)}</td>
                        <td className="font-mono-num">
                          {r.daysOutstanding} يوم ({r.agingBucket})
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {accRpt.cashTransfersAging.receivables.length > 0 && (
                  <tfoot>
                    {activeCurs.map((cur) => {
                      const sub = accRpt.cashTransfersAging.receivables.filter((r) => r.currency === cur);
                      return (
                        <tr key={`prc-${cur}`}>
                          <td colSpan={5}>إجمالي الذمم المفتوحة ({cur} — {sub.length} سجل)</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.amountDue, 0), cur)}</td>
                          <td>—</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        // General Ledger
        return (
          <div className="space-y-4 text-xs">
            {headerMeta}
            <table className="erp-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>رقم السند</th>
                  <th>النوع</th>
                  <th>الفرع</th>
                  <th>الطرف</th>
                  <th>البيان</th>
                  <th>مدين</th>
                  <th>دائن</th>
                  <th>التراكمي</th>
                  <th>العملة</th>
                </tr>
              </thead>
              <tbody>
                {accRpt.generalLedger.rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-4 text-slate-500">
                      لا توجد قيود مطابقة للفترة.
                    </td>
                  </tr>
                ) : (
                  accRpt.generalLedger.rows.map((r) => (
                    <tr key={r.entry.id}>
                      <td className="font-mono-num">{r.entry.date}</td>
                      <td className="font-mono-num font-bold">{r.entry.voucherNumber}</td>
                      <td>{r.entry.voucherType}</td>
                      <td>{r.branchName}</td>
                      <td>{r.entry.partyName}</td>
                      <td>{r.entry.description}</td>
                      <td className="font-mono-num">{formatNumber(r.entry.debit)}</td>
                      <td className="font-mono-num">{formatNumber(r.entry.credit)}</td>
                      <td className="font-mono-num font-bold">{formatNumber(r.runningBalance)}</td>
                      <td className="font-mono-num font-bold">{r.entry.currency}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {accRpt.generalLedger.rows.length > 0 && (
                <tfoot>
                  {activeCurs.map((cur) => {
                    const t = accRpt.generalLedger.totalsByCurrency[cur];
                    return (
                      <tr key={`pgl-${cur}`}>
                        <td colSpan={6}>إجمالي دفتر الأستاذ ({cur})</td>
                        <td className="font-mono-num">{formatNumber(t.debit)}</td>
                        <td className="font-mono-num">{formatNumber(t.credit)}</td>
                        <td className="font-mono-num">{formatNumber(t.net)}</td>
                        <td className="font-mono-num">{cur}</td>
                      </tr>
                    );
                  })}
                </tfoot>
              )}
            </table>
          </div>
        );
      }

      case 'blank_form':
        return renderBlankFormTemplate({
          blankType: printRequest.blankFormType || 'voucher',
          paperMode,
        });

      case 'batch_print':
        return renderBatchPrintDocument({
          batchType: printRequest.batchPrintType || 'vouchers',
          recordIds: printRequest.recordIds,
          branches,
          trips,
          bookings,
          parcels,
          custodies,
          settlements,
          accounting,
          staff,
          contracts,
          violations,
          bonuses,
          payrolls,
        });

      case 'account_statement':
      default: {
        const stmtStart = printRequest.startDate || '2020-01-01';
        const stmtEnd = printRequest.endDate || new Date().toISOString().slice(0, 10);
        const stmtBranch = printRequest.branchScopeId || 'ALL';
        const stmtCur = printRequest.currencyScope || 'ALL';

        if (printRequest.statementMode === 'customer' && (printRequest.customerKey || printRequest.selectedCustomerKey)) {
          const cKey = printRequest.customerKey || printRequest.selectedCustomerKey || '';
          const stmt = buildCustomerAccountStatement({
            customerKey: cKey,
            bookings,
            parcels,
            accounting,
            branches,
            startDate: stmtStart,
            endDate: stmtEnd,
            branchScopeId: stmtBranch,
            currencyScope: stmtCur,
          });
          const curList = CURRENCIES.filter((cur) => {
            const t = stmt.totalsByCurrency[cur];
            return t.debit > 0 || t.credit > 0;
          });
          return (
            <div className="space-y-4 text-xs">
              <div className="border-2 border-[#0F2744] bg-slate-50 p-3 rounded flex flex-wrap justify-between gap-2">
                <div>
                  <div className="font-display font-bold text-sm text-[#0F2744]">كشف حساب عميل — {stmt.customerName}</div>
                  <div className="text-slate-600 font-mono-num">
                    الهاتف: {stmt.phone || '—'} · الفترة: من {stmt.startDate} إلى {stmt.endDate}
                  </div>
                </div>
                <div className="text-left font-mono-num text-[11px] text-slate-600">
                  تاريخ الاستخراج: {formatDateTimeAr(new Date().toISOString())}
                </div>
              </div>

              <table className="erp-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>المصدر</th>
                    <th>المرجع / السند</th>
                    <th>الفرع</th>
                    <th>البيان</th>
                    <th>عليه (مدين)</th>
                    <th>له (سداد/خصم)</th>
                    <th>الرصيد</th>
                    <th>العملة</th>
                  </tr>
                </thead>
                <tbody>
                  {stmt.transactions.length === 0 ? (
                    <tr><td colSpan={9} className="text-center py-4 text-slate-500">لا توجد حركات مسجلة لهذا العميل في الفترة المحددة.</td></tr>
                  ) : (
                    stmt.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="font-mono-num">{tx.date}</td>
                        <td>{tx.source}</td>
                        <td className="font-mono-num font-semibold">{tx.voucherNumber || tx.reference}</td>
                        <td>{tx.branchName}</td>
                        <td>{tx.description}</td>
                        <td className="font-mono-num">{tx.debit > 0 ? formatNumber(tx.debit) : '—'}</td>
                        <td className="font-mono-num text-emerald-700">{tx.credit > 0 ? formatNumber(tx.credit) : '—'}</td>
                        <td className="font-mono-num font-bold">{formatNumber(tx.runningBalance)}</td>
                        <td className="font-mono-num font-bold">{tx.currency}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {curList.length > 0 && (
                  <tfoot>
                    {curList.map((cur) => {
                      const t = stmt.totalsByCurrency[cur];
                      return (
                        <tr key={`cs-${cur}`}>
                          <td colSpan={5}>
                            الإجمالي ({CURRENCY_LABELS[cur].name}) — خصومات: {formatMoney(t.discountsTotal, cur)}
                          </td>
                          <td className="font-mono-num">{formatMoney(t.debit, cur)}</td>
                          <td className="font-mono-num text-emerald-700">{formatMoney(t.credit, cur)}</td>
                          <td className="font-mono-num font-bold">{formatMoney(t.closingBalance, cur)}</td>
                          <td className="font-mono-num">{cur}</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        if (printRequest.statementMode === 'staff' && printRequest.selectedStaffId) {
          const stmt = buildEmployeeAccountStatement({
            staffId: printRequest.selectedStaffId,
            staff,
            payrolls,
            bonuses,
            violations,
            custodies,
            accounting,
            branches,
            startDate: stmtStart,
            endDate: stmtEnd,
            currencyScope: stmtCur,
          });
          const curList = CURRENCIES.filter((cur) => {
            const t = stmt.totalsByCurrency[cur];
            return t.debit > 0 || t.credit > 0;
          });
          return (
            <div className="space-y-4 text-xs">
              <div className="border-2 border-[#0F2744] bg-slate-50 p-3 rounded flex flex-wrap justify-between gap-2">
                <div>
                  <div className="font-display font-bold text-sm text-[#0F2744]">
                    كشف حساب موظف / سائق — {stmt.member?.fullName || 'غير محدد'}
                  </div>
                  <div className="text-slate-600 font-mono-num">
                    الكود: {stmt.member?.employeeCode || '—'} · الفرع: {stmt.branchName} · الفترة: {stmt.startDate} إلى {stmt.endDate}
                  </div>
                </div>
                <div className="text-left font-mono-num text-[11px] text-slate-600">
                  تاريخ الاستخراج: {formatDateTimeAr(new Date().toISOString())}
                </div>
              </div>

              <table className="erp-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>المصدر</th>
                    <th>المرجع</th>
                    <th>الفرع</th>
                    <th>البيان</th>
                    <th>عليه (عهد/صرف/جزاء)</th>
                    <th>له (رواتب/مكافآت)</th>
                    <th>الرصيد</th>
                    <th>العملة</th>
                  </tr>
                </thead>
                <tbody>
                  {stmt.transactions.length === 0 ? (
                    <tr><td colSpan={9} className="text-center py-4 text-slate-500">لا توجد حركات مالية مسجلة لهذا الموظف في الفترة المحددة.</td></tr>
                  ) : (
                    stmt.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="font-mono-num">{tx.date}</td>
                        <td>{tx.source}</td>
                        <td className="font-mono-num font-semibold">{tx.voucherNumber || tx.reference}</td>
                        <td>{tx.branchName}</td>
                        <td>{tx.description}</td>
                        <td className="font-mono-num text-red-700">{tx.debit > 0 ? formatNumber(tx.debit) : '—'}</td>
                        <td className="font-mono-num text-emerald-700">{tx.credit > 0 ? formatNumber(tx.credit) : '—'}</td>
                        <td className="font-mono-num font-bold">{formatNumber(tx.runningBalance)}</td>
                        <td className="font-mono-num font-bold">{tx.currency}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {curList.length > 0 && (
                  <tfoot>
                    {curList.map((cur) => {
                      const t = stmt.totalsByCurrency[cur];
                      return (
                        <tr key={`es-${cur}`}>
                          <td colSpan={5}>
                            الإجمالي ({CURRENCY_LABELS[cur].name}) — {t.closingBalance >= 0 ? 'مستحق للموظف' : 'متبقي بذمة الموظف'}
                          </td>
                          <td className="font-mono-num text-red-700">{formatMoney(t.debit, cur)}</td>
                          <td className="font-mono-num text-emerald-700">{formatMoney(t.credit, cur)}</td>
                          <td className="font-mono-num font-bold">{formatMoney(Math.abs(t.closingBalance), cur)}</td>
                          <td className="font-mono-num">{cur}</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          );
        }

        const party = printRequest.partyName;
        const rows =
          party && party !== 'كافة الفروع ونقاط الاستلام'
            ? accounting.filter((a) => a.partyName === party || getBranchName(a.branchId) === party)
            : accounting;
        return (
          <div className="space-y-4 text-xs">
            <div className="border border-slate-300 bg-slate-50 p-2.5 flex justify-between">
              <div>
                <strong>الحساب / النطاق: </strong>
                {party || 'كافة الحسابات'}
              </div>
              <div>
                <strong>تاريخ الاستخراج: </strong>
                <span className="font-mono-num">{formatDateTimeAr(new Date().toISOString())}</span>
              </div>
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>رقم السند</th>
                  <th>النوع</th>
                  <th>الطرف</th>
                  <th>البيان</th>
                  <th>مدين</th>
                  <th>دائن</th>
                  <th>العملة</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-4 text-slate-500">
                      لا توجد قيود أو سندات مسجلة لهذا الحساب حتى الآن.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id}>
                      <td className="font-mono-num">{r.date}</td>
                      <td className="font-mono-num font-semibold">{r.voucherNumber}</td>
                      <td>{r.voucherType}</td>
                      <td>{r.partyName}</td>
                      <td>{r.description}</td>
                      <td className="font-mono-num">{r.debit > 0 ? formatNumber(r.debit, r.currency === 'YER' || r.currency === 'YER_NEW' ? 0 : 2) : '—'}</td>
                      <td className="font-mono-num">{r.credit > 0 ? formatNumber(r.credit, r.currency === 'YER' || r.currency === 'YER_NEW' ? 0 : 2) : '—'}</td>
                      <td className="font-mono-num font-bold">{r.currency}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  {CURRENCIES.filter((cur) => rows.some((r) => r.currency === cur)).map((cur) => {
                    const sub = rows.filter((r) => r.currency === cur);
                    const d = sub.reduce((s, r) => s + r.debit, 0);
                    const c = sub.reduce((s, r) => s + r.credit, 0);
                    return (
                      <tr key={`as-${cur}`}>
                        <td colSpan={5}>إجمالي كشف الحساب ({CURRENCY_LABELS[cur].name}) — صافي الرصيد: {formatMoney(d - c, cur)}</td>
                        <td className="font-mono-num text-[#1D4ED8]">{formatMoney(d, cur)}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(c, cur)}</td>
                        <td className="font-mono-num">{cur}</td>
                      </tr>
                    );
                  })}
                </tfoot>
              )}
            </table>
          </div>
        );
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-6 overflow-y-auto print-backdrop-reset">
      <div
        id="salim-print-sheet-card"
        className={`bg-white border-2 border-[#0F2744] rounded-xl w-full p-5 sm:p-8 space-y-5 shadow-2xl my-auto print-only-container ${
          paperMode === '80mm' ? 'max-w-[360px]' : 'max-w-5xl'
        }`}
      >
        {/* Modal Controls (hidden on print) */}
        <div className="no-print space-y-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-sm text-[#0F2744]">معاينة الطباعة المباشرة و PDF</span>
              <div className="inline-flex rounded border border-slate-300 overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setPaperMode('A4')}
                  className={`px-2.5 py-1 font-semibold ${
                    paperMode === 'A4' ? 'bg-[#0F2744] text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  ورق A4
                </button>
                <button
                  type="button"
                  onClick={() => setPaperMode('80mm')}
                  className={`px-2.5 py-1 font-semibold ${
                    paperMode === '80mm' ? 'bg-[#0F2744] text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  حراري 80mm
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StepHelpButton guideKey="print" label="تعليمات الطباعة" />
              <button
                type="button"
                onClick={executeDirectPrint}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة إلى الطابعة مباشرة</span>
              </button>
              <button
                type="button"
                disabled={pdfGenerating}
                onClick={() => void handleDownloadPdf()}
                className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <FileDown className="w-4 h-4" />
                <span>{pdfGenerating ? 'جاري التجهيز...' : 'تنزيل PDF مباشرة'}</span>
              </button>
              {standaloneBlobUrl && (
                <a
                  href={standaloneBlobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح صفحة طباعة مستقلة</span>
                </a>
              )}
              {standaloneBlobUrl && (
                <a
                  href={standaloneBlobUrl}
                  download={`${docCode}-printable.html`}
                  className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تنزيل نسخة جاهزة للطباعة</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setPrintRequest(null)}
                className="p-2 rounded-md border border-slate-300 hover:bg-slate-100 text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {printFallbackAlert && (
            <div className="bg-amber-50 border border-amber-300 rounded-md p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-950">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <strong>تنبيه بيئة العرض المحمية:</strong> المتصفح يمنع استدعاء الطابعة من داخل إطار المعاينة المدمج. اضغط على زر{' '}
                  <strong>«فتح صفحة طباعة مستقلة»</strong> باللون الأزرق لفتح المستند في تبويب متصفح مباشر يطلق الطابعة فوراً.
                </div>
              </div>
              {standaloneBlobUrl && (
                <a
                  href={standaloneBlobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded bg-[#1D4ED8] text-white font-semibold whitespace-nowrap shrink-0 text-center"
                >
                  طباعة من تبويب مستقل
                </a>
              )}
            </div>
          )}
        </div>

        {/* Printable Document Content Wrapper */}
        <div ref={sheetRef} className="space-y-4">
          {/* Executive Institutional Masthead */}
          <div className="border-b-2 border-[#0F2744] pb-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <SalimBrandEmblem size={paperMode === '80mm' ? 42 : 58} />
              <div>
                <div className="font-display font-bold text-lg text-[#0F2744]">{settings.companyName}</div>
                <div className="text-[11px] font-semibold text-slate-600 mt-0.5">{settings.companySubtitle}</div>
              </div>
            </div>

            <div className="flex items-center gap-4">
              {paperMode === 'A4' && <VerificationBarcode code={docCode} />}
              <div className="text-left">
                <div className="inline-block px-3 py-1 bg-[#0F2744] text-white font-display font-bold text-xs rounded">
                  {printRequest.title}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 font-mono-num">
                  تاريخ الطباعة: {new Date().toLocaleDateString('ar-YE')}
                </div>
              </div>
            </div>
          </div>

          {/* Document Body */}
          {renderBody()}

          {/* Official Document Footer Area (No Circular Stamp) */}
          <div className="border-t border-slate-300 pt-3 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
            <span>{settings.printFooterNote}</span>
            <span className="font-mono-num text-slate-500">
              {settings.activeBranchId === 'ALL'
                ? 'الإدارة العامة والمركز الرئيسي — كافة الفروع'
                : getBranchName(settings.activeBranchId)}{' '}
              · مستند صادر إلكترونياً
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
