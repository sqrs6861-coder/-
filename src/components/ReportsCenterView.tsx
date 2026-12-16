import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  Bus,
  Calculator,
  Calendar,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  FileSignature,
  MessageSquare,
  Package,
  Printer,
  ReceiptText,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {
  AccountingSubReportKey,
  BlankFormType,
  CurrencyCode,
  ReportCategoryKey,
  ReportPeriodMode,
  VoucherType,
} from '../types/erp';
import {buildBranchDailyClosing, CURRENCIES} from '../utils/closingCalculations';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {
  CURRENCY_LABELS,
  formatDayAndDateAr,
  formatMoney,
  formatNumber,
  todayISO,
} from '../utils/formatters';
import {
  buildBonusesPayrollReport,
  buildBranchesPeriodReport,
  buildBusesPeriodReport,
  buildCustodyPeriodReport,
  buildCustomerAccountStatement,
  buildCustomerDirectory,
  buildEmployeeAccountStatement,
  buildFinancialAccountingReports,
  buildHrContractsReport,
  buildParcelsPeriodReport,
  buildStaffDriverReport,
  buildTripsPeriodReport,
  buildViolationsPeriodReport,
  convertToYer,
  resolvePeriodDates,
} from '../utils/reportsCalculations';
import {DailyReportView} from './DailyReportView';
import {StepHelpButton} from './StepHelp';

const CATEGORY_TABS: Array<{
  id: ReportCategoryKey;
  label: string;
  icon: React.FC<{className?: string}>;
}> = [
  {id: 'daily_report', label: 'التقرير اليومي الشامل', icon: FileBarChart2},
  {id: 'trips', label: 'تقرير بالرحلة والركاب', icon: Bus},
  {id: 'buses', label: 'تقرير بحسب الحافلات', icon: Bus},
  {id: 'parcels', label: 'تقارير الطرود والشحن', icon: Package},
  {id: 'branches', label: 'تقارير الفروع والتسويات', icon: Building2},
  {id: 'custody', label: 'العهد ومصاريف الطريق', icon: Wallet},
  {id: 'hr', label: 'الموظفون والعقود', icon: FileSignature},
  {id: 'staff_driver', label: 'تقرير موظف / سائق', icon: UserCheck},
  {id: 'bonuses_payroll', label: 'المكافآت وكشوف المرتبات', icon: Award},
  {id: 'account_statements', label: 'كشوفات الحساب — عملاء وموظفين', icon: ReceiptText},
  {id: 'violations', label: 'المخالفات والجزاءات', icon: AlertTriangle},
  {id: 'accounting', label: 'المحاسبة المالية', icon: Calculator},
];

const ACCOUNTING_SUB_REPORTS: Array<{id: AccountingSubReportKey; label: string}> = [
  {id: 'income_statement', label: 'قائمة الدخل والأرباح والخسائر'},
  {id: 'balance_sheet', label: 'قائمة المركز المالي (الميزانية العمومية)'},
  {id: 'trial_balance', label: 'ميزان المراجعة'},
  {id: 'cash_transfers_aging', label: 'النقدية والتحويلات والذمم'},
  {id: 'general_ledger', label: 'دفتر الأستاذ العام'},
];

const VOUCHER_TYPES: Array<VoucherType | 'ALL'> = [
  'ALL',
  'سند قبض',
  'سند صرف',
  'قيد عهدة',
  'قيد تسوية',
];

interface ReportsCenterViewProps {
  initialCategory?: ReportCategoryKey;
}

export const ReportsCenterView: React.FC<ReportsCenterViewProps> = ({initialCategory}) => {
  const {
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
    exchangeRates,
    settings,
    enabledCurrencies,
    hasPermission,
    setPrintRequest,
    setWhatsappDraft,
    notify,
  } = useErp();

  const today = todayISO();
  const currentMonth = today.slice(0, 7);
  const firstOfMonth = `${currentMonth}-01`;

  const [category, setCategory] = useState<ReportCategoryKey>(initialCategory || 'trips');
  const [accountingSubReport, setAccountingSubReport] =
    useState<AccountingSubReportKey>('income_statement');
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('daily');
  const [dailyDate, setDailyDate] = useState<string>(today);
  const [monthlyMonth, setMonthlyMonth] = useState<string>(currentMonth);
  const [rangeFrom, setRangeFrom] = useState<string>(firstOfMonth);
  const [rangeTo, setRangeTo] = useState<string>(today);

  const [branchFilter, setBranchFilter] = useState<string>(
    settings.activeBranchId !== 'ALL' ? settings.activeBranchId : 'ALL'
  );
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const [selectedTripId, setSelectedTripId] = useState<string>('ALL');
  const [selectedVehicleCode, setSelectedVehicleCode] = useState<string>('ALL');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('ALL');
  const [statementMode, setStatementMode] = useState<'customer' | 'staff'>('customer');
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string>('');
  const [voucherTypeFilter, setVoucherTypeFilter] = useState<VoucherType | 'ALL'>('ALL');

  useEffect(() => {
    if (initialCategory) {
      setCategory(initialCategory);
      if (initialCategory === 'daily_report') {
        setPeriodMode('daily');
      }
    }
  }, [initialCategory]);

  const canExport = hasPermission('export_print');

  const effectiveBranchScope =
    settings.activeBranchId !== 'ALL' ? settings.activeBranchId : branchFilter;

  const period = useMemo(
    () => resolvePeriodDates(periodMode, dailyDate, monthlyMonth, rangeFrom, rangeTo),
    [periodMode, dailyDate, monthlyMonth, rangeFrom, rangeTo]
  );

  const activeCurrencies = useMemo(() => {
    const base = enabledCurrencies.length > 0 ? enabledCurrencies : (['YER'] as CurrencyCode[]);
    if (currencyFilter === 'ALL') return base;
    return [currencyFilter];
  }, [enabledCurrencies, currencyFilter]);

  const branchScopeLabel = useMemo(() => {
    if (effectiveBranchScope === 'ALL') return 'كافة الفروع ونقاط الاستلام';
    return branches.find((b) => b.id === effectiveBranchScope)?.name || effectiveBranchScope;
  }, [effectiveBranchScope, branches]);

  // All 6 Report Engines
  const tripsReport = useMemo(
    () =>
      buildTripsPeriodReport({
        trips,
        bookings,
        parcels,
        custodies,
        branches,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
        selectedTripId,
      }),
    [
      trips,
      bookings,
      parcels,
      custodies,
      branches,
      period.startDate,
      period.endDate,
      effectiveBranchScope,
      currencyFilter,
      selectedTripId,
    ]
  );

  const periodTripOptions = useMemo(
    () =>
      trips
        .filter((t) => t.departureDate >= period.startDate && t.departureDate <= period.endDate)
        .filter(
          (t) =>
            effectiveBranchScope === 'ALL' ||
            t.originBranchId === effectiveBranchScope ||
            t.destinationBranchId === effectiveBranchScope
        ),
    [trips, period.startDate, period.endDate, effectiveBranchScope]
  );

  const periodVehicleOptions = useMemo(() => {
    const set = new Set<string>();
    periodTripOptions.forEach((t) => {
      if ((t.vehicleCode || '').trim()) set.add(t.vehicleCode.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [periodTripOptions]);

  const busesReport = useMemo(
    () =>
      buildBusesPeriodReport({
        trips,
        bookings,
        parcels,
        custodies,
        exchangeRates,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
        selectedVehicleCode,
      }),
    [
      trips,
      bookings,
      parcels,
      custodies,
      exchangeRates,
      period.startDate,
      period.endDate,
      effectiveBranchScope,
      currencyFilter,
      selectedVehicleCode,
    ]
  );

  const parcelsReport = useMemo(
    () =>
      buildParcelsPeriodReport({
        parcels,
        branches,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
      }),
    [parcels, branches, period.startDate, period.endDate, effectiveBranchScope, currencyFilter]
  );

  const branchesReport = useMemo(
    () =>
      buildBranchesPeriodReport({
        branches,
        bookings,
        parcels,
        accounting,
        custodies,
        settlements,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
      }),
    [
      branches,
      bookings,
      parcels,
      accounting,
      custodies,
      settlements,
      period.startDate,
      period.endDate,
      effectiveBranchScope,
    ]
  );

  const custodyReport = useMemo(
    () =>
      buildCustodyPeriodReport({
        custodies,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
      }),
    [custodies, period.startDate, period.endDate, effectiveBranchScope, currencyFilter]
  );

  const hrReport = useMemo(
    () =>
      buildHrContractsReport({
        staff,
        contracts,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
      }),
    [staff, contracts, period.startDate, period.endDate, effectiveBranchScope, currencyFilter]
  );

  const accountingReports = useMemo(
    () =>
      buildFinancialAccountingReports({
        bookings,
        parcels,
        accounting,
        custodies,
        branches,
        exchangeRates,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
        voucherTypeFilter,
      }),
    [
      bookings,
      parcels,
      accounting,
      custodies,
      branches,
      exchangeRates,
      period.startDate,
      period.endDate,
      effectiveBranchScope,
      currencyFilter,
      voucherTypeFilter,
    ]
  );

  const staffDriverReport = useMemo(
    () =>
      buildStaffDriverReport({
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
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        selectedStaffId,
      }),
    [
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
      period.startDate,
      period.endDate,
      effectiveBranchScope,
      selectedStaffId,
    ]
  );

  const violationsReport = useMemo(
    () =>
      buildViolationsPeriodReport({
        violations,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
      }),
    [violations, period.startDate, period.endDate, effectiveBranchScope, currencyFilter]
  );

  const bonusesPayrollReport = useMemo(
    () =>
      buildBonusesPayrollReport({
        bonuses,
        payrolls,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
      }),
    [bonuses, payrolls, period.startDate, period.endDate, effectiveBranchScope, currencyFilter]
  );

  const customerDirectory = useMemo(
    () =>
      buildCustomerDirectory({
        bookings,
        parcels,
        accounting,
        branchScopeId: effectiveBranchScope,
      }),
    [bookings, parcels, accounting, effectiveBranchScope]
  );

  const effectiveCustomerKey = useMemo(() => {
    if (selectedCustomerKey && customerDirectory.some((c) => c.key === selectedCustomerKey)) {
      return selectedCustomerKey;
    }
    return customerDirectory[0]?.key || '';
  }, [selectedCustomerKey, customerDirectory]);

  const customerStatement = useMemo(
    () =>
      effectiveCustomerKey
        ? buildCustomerAccountStatement({
            customerKey: effectiveCustomerKey,
            bookings,
            parcels,
            accounting,
            branches,
            startDate: period.startDate,
            endDate: period.endDate,
            branchScopeId: effectiveBranchScope,
            currencyScope: currencyFilter,
          })
        : null,
    [
      effectiveCustomerKey,
      bookings,
      parcels,
      accounting,
      branches,
      period.startDate,
      period.endDate,
      effectiveBranchScope,
      currencyFilter,
    ]
  );

  const effectiveStatementStaffId = useMemo(() => {
    if (selectedStaffId !== 'ALL' && staff.some((s) => s.id === selectedStaffId)) {
      return selectedStaffId;
    }
    return staff[0]?.id || '';
  }, [selectedStaffId, staff]);

  const employeeStatement = useMemo(
    () =>
      effectiveStatementStaffId
        ? buildEmployeeAccountStatement({
            staffId: effectiveStatementStaffId,
            staff,
            payrolls,
            bonuses,
            violations,
            custodies,
            accounting,
            branches,
            startDate: period.startDate,
            endDate: period.endDate,
            currencyScope: currencyFilter,
          })
        : null,
    [
      effectiveStatementStaffId,
      staff,
      payrolls,
      bonuses,
      violations,
      custodies,
      accounting,
      branches,
      period.startDate,
      period.endDate,
      currencyFilter,
    ]
  );

  // Quick Period Shortcuts
  const applyPreset = (preset: 'today' | 'yesterday' | 'last7' | 'this_month' | 'prev_month' | 'ytd') => {
    const now = new Date(`${today}T00:00:00Z`);
    if (preset === 'today') {
      setPeriodMode('daily');
      setDailyDate(today);
    } else if (preset === 'yesterday') {
      const y = new Date(now);
      y.setUTCDate(y.getUTCDate() - 1);
      setPeriodMode('daily');
      setDailyDate(y.toISOString().slice(0, 10));
    } else if (preset === 'last7') {
      const s = new Date(now);
      s.setUTCDate(s.getUTCDate() - 6);
      setPeriodMode('range');
      setRangeFrom(s.toISOString().slice(0, 10));
      setRangeTo(today);
    } else if (preset === 'this_month') {
      setPeriodMode('monthly');
      setMonthlyMonth(today.slice(0, 7));
    } else if (preset === 'prev_month') {
      const p = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      setPeriodMode('monthly');
      setMonthlyMonth(p.toISOString().slice(0, 7));
    } else if (preset === 'ytd') {
      setPeriodMode('range');
      setRangeFrom(`${today.slice(0, 4)}-01-01`);
      setRangeTo(today);
    }
  };

  // Unified Export Payload Builder for Excel / Word / WhatsApp
  const buildCurrentExportDataset = (): {
    filename: string;
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
    summaryLines: string[];
    totalRows: Array<Array<string | number>>;
  } => {
    const scopeSuffix = `${period.startDate}_to_${period.endDate}`;

    if (category === 'daily_report') {
      const targetDate = periodMode === 'daily' ? dailyDate : period.endDate;
      const visibleBranches =
        effectiveBranchScope === 'ALL'
          ? branches
          : branches.filter((b) => b.id === effectiveBranchScope);
      const closings = visibleBranches.map((br) =>
        buildBranchDailyClosing(br, targetDate, {bookings, parcels, accounting, custodies, settlements})
      );
      const headers = [
        'الفرع / النقطة',
        'العملة',
        'إيراد التذاكر',
        'إيراد الطرود',
        'مقبوضات/تحصيلات أخرى',
        'إجمالي الإيرادات',
        'المصروفات والعهد',
        'الصافي المستحق',
        'المورد فعلياً',
        'الفارق',
        'حالة الإقفال',
      ];
      const rows: Array<Array<string | number>> = [];
      for (const bc of closings) {
        for (const cur of activeCurrencies) {
          const d = bc.currencies[cur];
          const hasAct =
            d.totalRevenue !== 0 ||
            d.branchExpenses !== 0 ||
            d.remittedAmount !== 0 ||
            d.variance !== 0 ||
            bc.hasSettlement;
          if (currencyFilter === 'ALL' && !hasAct && cur !== 'YER' && cur !== 'YER_NEW') continue;
          rows.push([
            bc.branch.name,
            cur,
            d.ticketRevenue,
            d.parcelRevenue,
            d.otherReceipts + d.parcelCodGoodsCollected,
            d.totalRevenue,
            d.branchExpenses,
            d.expectedNet,
            d.remittedAmount,
            d.variance,
            bc.closingStatus,
          ]);
        }
      }
      const totalRows: Array<Array<string | number>> = activeCurrencies.map((cur) => {
        const sum = closings.reduce(
          (acc, bc) => {
            const d = bc.currencies[cur];
            return {
              t: acc.t + d.ticketRevenue,
              p: acc.p + d.parcelRevenue,
              o: acc.o + d.otherReceipts + d.parcelCodGoodsCollected,
              r: acc.r + d.totalRevenue,
              e: acc.e + d.branchExpenses,
              n: acc.n + d.expectedNet,
              rem: acc.rem + d.remittedAmount,
              v: acc.v + d.variance,
            };
          },
          {t: 0, p: 0, o: 0, r: 0, e: 0, n: 0, rem: 0, v: 0}
        );
        return [`الإجمالي (${cur})`, cur, sum.t, sum.p, sum.o, sum.r, sum.e, sum.n, sum.rem, sum.v, 'ملخص عملة'];
      });
      const yerSum = activeCurrencies.reduce(
        (acc, cur) => {
          const s = closings.reduce(
            (a, bc) => {
              const d = bc.currencies[cur];
              return {
                t: a.t + d.ticketRevenue,
                p: a.p + d.parcelRevenue,
                o: a.o + d.otherReceipts + d.parcelCodGoodsCollected,
                r: a.r + d.totalRevenue,
                e: a.e + d.branchExpenses,
                n: a.n + d.expectedNet,
                rem: a.rem + d.remittedAmount,
                v: a.v + d.variance,
              };
            },
            {t: 0, p: 0, o: 0, r: 0, e: 0, n: 0, rem: 0, v: 0}
          );
          return {
            t: acc.t + convertToYer(s.t, cur, exchangeRates),
            p: acc.p + convertToYer(s.p, cur, exchangeRates),
            o: acc.o + convertToYer(s.o, cur, exchangeRates),
            r: acc.r + convertToYer(s.r, cur, exchangeRates),
            e: acc.e + convertToYer(s.e, cur, exchangeRates),
            n: acc.n + convertToYer(s.n, cur, exchangeRates),
            rem: acc.rem + convertToYer(s.rem, cur, exchangeRates),
            v: acc.v + convertToYer(s.v, cur, exchangeRates),
          };
        },
        {t: 0, p: 0, o: 0, r: 0, e: 0, n: 0, rem: 0, v: 0}
      );
      totalRows.push([
        'الإجمالي الموحد المعادل (YER)',
        'YER',
        yerSum.t,
        yerSum.p,
        yerSum.o,
        yerSum.r,
        yerSum.e,
        yerSum.n,
        yerSum.rem,
        yerSum.v,
        'معتمد',
      ]);

      return {
        filename: `salim-daily-comprehensive-${targetDate}`,
        title: `التقرير اليومي الشامل والإقفال التفصيلي للفروع — ${targetDate}`,
        headers,
        rows,
        summaryLines: [
          `التاريخ: ${targetDate} | النطاق: ${branchScopeLabel}`,
          `الإجمالي الموحد (YER): الإيرادات ${formatMoney(yerSum.r, 'YER')} | المصروفات ${formatMoney(yerSum.e, 'YER')} | الصافي ${formatMoney(yerSum.n, 'YER')} | المورد ${formatMoney(yerSum.rem, 'YER')}`,
        ],
        totalRows,
      };
    }

    if (category === 'trips') {
      const headers = [
        'رقم الرحلة',
        'التاريخ والوقت',
        'خط السير',
        'الحافلة والسائق',
        'الركاب / السعة',
        'نسبة الإشغال',
        'تحصيل التذاكر',
        'آجل/متبقي',
        'الطرود وأجورها',
        'عهدة السائق / المصروف',
        'صافي التشغيل',
        'العملة',
      ];
      const rows = tripsReport.rows.map((r) => {
        const cur = r.trip.currency;
        const c = r.currencyTotals[cur];
        return [
          r.trip.tripNumber,
          `${r.trip.departureDate} ${r.trip.departureTime}`,
          r.trip.routeLabel,
          `${r.trip.vehicleCode} — ${r.trip.driverName}`,
          `${r.activePassengersCount} / ${r.trip.totalSeats}`,
          `${r.occupancyPct}%`,
          c.ticketCollected,
          c.ticketCreditOrRemaining,
          `${r.parcelCount} (${c.parcelShipping})`,
          `${c.custodyAdvance} / ${c.roadExpenses}`,
          c.netOperating,
          cur,
        ];
      });
      const totalRows: Array<Array<string | number>> = activeCurrencies
        .filter((cur) => cur === 'YER' || tripsReport.totalsByCurrency[cur].ticketCollected !== 0 || tripsReport.totalsByCurrency[cur].parcelShipping !== 0)
        .map((cur) => {
          const t = tripsReport.totalsByCurrency[cur];
          return [
            `الإجمالي (${cur})`,
            `${tripsReport.totalTrips} رحلة`,
            '',
            '',
            `${tripsReport.totalPassengers} / ${tripsReport.totalSeatsCapacity}`,
            `${tripsReport.overallOccupancyPct}%`,
            t.ticketCollected,
            t.ticketCreditOrRemaining,
            `${tripsReport.totalParcelsOnTrips} (${t.parcelShipping})`,
            `${t.custodyAdvance} / ${t.roadExpenses}`,
            t.netOperating,
            cur,
          ];
        });
      const yerTotals = activeCurrencies.reduce(
        (acc, cur) => {
          const t = tripsReport.totalsByCurrency[cur];
          return {
            collected: acc.collected + convertToYer(t.ticketCollected, cur, exchangeRates),
            credit: acc.credit + convertToYer(t.ticketCreditOrRemaining, cur, exchangeRates),
            parcel: acc.parcel + convertToYer(t.parcelShipping, cur, exchangeRates),
            custody: acc.custody + convertToYer(t.custodyAdvance, cur, exchangeRates),
            exp: acc.exp + convertToYer(t.roadExpenses, cur, exchangeRates),
            net: acc.net + convertToYer(t.netOperating, cur, exchangeRates),
          };
        },
        {collected: 0, credit: 0, parcel: 0, custody: 0, exp: 0, net: 0}
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `${tripsReport.totalTrips} رحلة`,
        '',
        '',
        `${tripsReport.totalPassengers} / ${tripsReport.totalSeatsCapacity}`,
        `${tripsReport.overallOccupancyPct}%`,
        yerTotals.collected,
        yerTotals.credit,
        `${tripsReport.totalParcelsOnTrips} (${yerTotals.parcel})`,
        `${yerTotals.custody} / ${yerTotals.exp}`,
        yerTotals.net,
        'YER',
      ]);

      return {
        filename: `salim-trips-report-${scopeSuffix}`,
        title: `تقرير الرحلات والركاب — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: [
          `إجمالي الرحلات: ${tripsReport.totalTrips} | إجمالي الركاب: ${tripsReport.totalPassengers} من ${tripsReport.totalSeatsCapacity} مقعد (${tripsReport.overallOccupancyPct}%)`,
          `النطاق: ${branchScopeLabel} | حجوزات عامة غير ملحقة: ${tripsReport.unassignedGeneralBookings.length}`,
        ],
        totalRows,
      };
    }

    if (category === 'buses') {
      const headers = [
        'رمز الحافلة',
        'رقم اللوحة',
        'السائقون',
        'خطوط السير',
        'عدد الرحلات',
        'الركاب / السعة',
        'الإشغال %',
        'الطرود',
        'العهد',
        'إيراد التشغيل (معادل YER)',
        'مصاريف الطريق (معادل YER)',
        'صافي التشغيل (معادل YER)',
      ];
      const rows = busesReport.rows.map((b) => [
        b.vehicleCode,
        b.vehiclePlate,
        b.drivers.join('، ') || '—',
        b.routes.join(' | ') || '—',
        b.tripCount,
        `${b.activePassengersCount} / ${b.totalSeatsCapacity}`,
        `${b.occupancyPct}%`,
        b.parcelCount,
        b.custodyCount,
        b.consolidatedRevenueYer,
        b.consolidatedExpensesYer,
        b.consolidatedNetYer,
      ]);
      const totalRows: Array<Array<string | number>> = [
        [
          'الإجمالي الموحد للحافلات',
          `${busesReport.totalBuses} حافلة`,
          '',
          '',
          busesReport.totalTrips,
          `${busesReport.totalPassengers} / ${busesReport.totalSeatsCapacity}`,
          `${busesReport.overallOccupancyPct}%`,
          busesReport.totalParcels,
          busesReport.rows.reduce((s, b) => s + b.custodyCount, 0),
          busesReport.consolidatedRevenueYer,
          busesReport.consolidatedExpensesYer,
          busesReport.consolidatedNetYer,
        ],
      ];
      return {
        filename: `salim-buses-report-${scopeSuffix}`,
        title: `تقرير التشغيل والأداء حسب الحافلات — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: [
          `عدد الحافلات: ${busesReport.totalBuses} | الرحلات: ${busesReport.totalTrips} | الركاب: ${busesReport.totalPassengers}/${busesReport.totalSeatsCapacity} (${busesReport.overallOccupancyPct}%)`,
          `الإيراد الموحد (YER): ${formatMoney(busesReport.consolidatedRevenueYer, 'YER')} | المصاريف: ${formatMoney(busesReport.consolidatedExpensesYer, 'YER')} | الصافي: ${formatMoney(busesReport.consolidatedNetYer, 'YER')}`,
        ],
        totalRows,
      };
    }

    if (category === 'parcels') {
      const headers = [
        'رقم البوليصة',
        'تاريخ الإنشاء',
        'المرسل',
        'المستلم',
        'من فرع',
        'إلى فرع',
        'النوع',
        'الوزن كجم',
        'أجرة الشحن',
        'تحصيل COD',
        'العملة',
        'الحالة',
      ];
      const bName = (id: string) => branches.find((b) => b.id === id)?.name || id;
      const rows = parcelsReport.parcels.map((p) => [
        p.trackingNumber,
        p.createdAt.slice(0, 10),
        p.senderName,
        p.receiverName,
        bName(p.senderBranchId),
        bName(p.receiverBranchId),
        p.parcelType,
        p.weightKg,
        p.shippingFee,
        p.codAmount || 0,
        p.currency,
        p.temporaryDropoff ? `${p.status} (${p.temporaryDropoff.pointName})` : p.status,
      ]);
      const totalWeight = parcelsReport.parcels.reduce((s, p) => s + (p.weightKg || 0), 0);
      const totalRows: Array<Array<string | number>> = activeCurrencies
        .filter((cur) => cur === 'YER' || parcelsReport.currencyTotals[cur].parcelCount > 0)
        .map((cur) => {
          const c = parcelsReport.currencyTotals[cur];
          return [
            `الإجمالي (${cur})`,
            `العدد: ${c.parcelCount}`,
            '',
            '',
            '',
            '',
            '',
            totalWeight,
            c.totalShippingFee,
            c.codGoodsTotal,
            cur,
            '',
          ];
        });
      const shipYer = activeCurrencies.reduce(
        (s, cur) => s + convertToYer(parcelsReport.currencyTotals[cur].totalShippingFee, cur, exchangeRates),
        0
      );
      const codYer = activeCurrencies.reduce(
        (s, cur) => s + convertToYer(parcelsReport.currencyTotals[cur].codGoodsTotal, cur, exchangeRates),
        0
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `${parcelsReport.parcels.length} طرد`,
        '',
        '',
        '',
        '',
        '',
        totalWeight,
        shipYer,
        codYer,
        'YER',
        `تم تسليم: ${parcelsReport.deliveredCount}`,
      ]);
      return {
        filename: `salim-parcels-report-${scopeSuffix}`,
        title: `تقرير الطرود والشحن — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: [
          `عدد الطرود: ${parcelsReport.parcels.length} | تم تسليمها: ${parcelsReport.deliveredCount} | نقاط تسليم مؤقتة: ${parcelsReport.temporaryDropoffParcels.length}`,
        ],
        totalRows,
      };
    }

    if (category === 'branches') {
      const headers = [
        'الفرع / النقطة',
        'العملة',
        'إيراد التذاكر',
        'إيراد الطرود',
        'تحصيل بضاعة COD',
        'مقبوضات أخرى',
        'إجمالي الإيرادات',
        'مصروفات الفروع والعهد',
        'صافي الدخل المتوقع',
        'المورد فعلياً',
        'الفرق',
      ];
      const rows: Array<Array<string | number>> = [];
      for (const r of branchesReport.rows) {
        for (const cur of activeCurrencies) {
          const c = r.currencies[cur];
          rows.push([
            r.branch.name,
            cur,
            c.ticketRevenue,
            c.parcelRevenue,
            c.parcelCodGoods,
            c.otherReceipts,
            c.totalRevenue,
            c.totalExpenses,
            c.expectedNet,
            c.remittedAmount,
            c.variance,
          ]);
        }
      }
      const totalRows: Array<Array<string | number>> = activeCurrencies.map((cur) => {
        const g = branchesReport.totalsByCurrency[cur];
        return [
          `إجمالي الفروع (${cur})`,
          cur,
          g.ticketRevenue,
          g.parcelRevenue,
          g.parcelCodGoods,
          g.otherReceipts,
          g.totalRevenue,
          g.totalExpenses,
          g.expectedNet,
          g.remittedAmount,
          g.variance,
        ];
      });
      const brYer = activeCurrencies.reduce(
        (acc, cur) => {
          const g = branchesReport.totalsByCurrency[cur];
          return {
            t: acc.t + convertToYer(g.ticketRevenue, cur, exchangeRates),
            p: acc.p + convertToYer(g.parcelRevenue, cur, exchangeRates),
            cod: acc.cod + convertToYer(g.parcelCodGoods, cur, exchangeRates),
            oth: acc.oth + convertToYer(g.otherReceipts, cur, exchangeRates),
            rev: acc.rev + convertToYer(g.totalRevenue, cur, exchangeRates),
            exp: acc.exp + convertToYer(g.totalExpenses, cur, exchangeRates),
            net: acc.net + convertToYer(g.expectedNet, cur, exchangeRates),
            rem: acc.rem + convertToYer(g.remittedAmount, cur, exchangeRates),
            varn: acc.varn + convertToYer(g.variance, cur, exchangeRates),
          };
        },
        {t: 0, p: 0, cod: 0, oth: 0, rev: 0, exp: 0, net: 0, rem: 0, varn: 0}
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        'YER',
        brYer.t,
        brYer.p,
        brYer.cod,
        brYer.oth,
        brYer.rev,
        brYer.exp,
        brYer.net,
        brYer.rem,
        brYer.varn,
      ]);

      return {
        filename: `salim-branches-report-${scopeSuffix}`,
        title: `تقرير الفروع والتسويات — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: activeCurrencies.map((cur) => {
          const g = branchesReport.totalsByCurrency[cur];
          return `${CURRENCY_LABELS[cur].name}: الإيراد ${formatMoney(g.totalRevenue, cur)} | المصروف ${formatMoney(g.totalExpenses, cur)} | الصافي ${formatMoney(g.expectedNet, cur)} | المورد ${formatMoney(g.remittedAmount, cur)}`;
        }),
        totalRows,
      };
    }

    if (category === 'custody') {
      const headers = [
        'رقم العهدة',
        'تاريخ الفتح',
        'السائق',
        'الفرع',
        'العملة',
        'العهدة المسلمة',
        'المحصلات',
        'المصاريف المعتمدة',
        'الرصيد الصافي',
        'الحالة',
      ];
      const bName = (id: string) => branches.find((b) => b.id === id)?.name || id;
      const rows = custodyReport.custodies.map((c) => [
        c.custodyNumber,
        c.openedAt.slice(0, 10),
        c.driverName,
        bName(c.branchId),
        c.currency,
        c.openingAdvance,
        c.collectedAmount,
        c.approvedExpenses,
        c.netBalance,
        c.status,
      ]);
      const totalRows: Array<Array<string | number>> = activeCurrencies
        .filter((cur) => cur === 'YER' || custodyReport.currencyTotals[cur].custodyCount > 0)
        .map((cur) => {
          const g = custodyReport.currencyTotals[cur];
          return [
            `الإجمالي (${cur})`,
            `${g.custodyCount} عهدة`,
            '',
            '',
            cur,
            g.openingAdvanceTotal,
            g.collectedTotal,
            g.approvedExpensesTotal,
            g.netBalanceTotal,
            `مغلقة: ${g.closedCount}`,
          ];
        });
      const csYer = activeCurrencies.reduce(
        (acc, cur) => {
          const g = custodyReport.currencyTotals[cur];
          return {
            adv: acc.adv + convertToYer(g.openingAdvanceTotal, cur, exchangeRates),
            col: acc.col + convertToYer(g.collectedTotal, cur, exchangeRates),
            exp: acc.exp + convertToYer(g.approvedExpensesTotal, cur, exchangeRates),
            net: acc.net + convertToYer(g.netBalanceTotal, cur, exchangeRates),
          };
        },
        {adv: 0, col: 0, exp: 0, net: 0}
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `${custodyReport.custodies.length} عهدة`,
        '',
        '',
        'YER',
        csYer.adv,
        csYer.col,
        csYer.exp,
        csYer.net,
        '',
      ]);

      return {
        filename: `salim-custody-report-${scopeSuffix}`,
        title: `تقرير عهد السائقين ومصاريف الطريق — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: activeCurrencies.map((cur) => {
          const g = custodyReport.currencyTotals[cur];
          return `${CURRENCY_LABELS[cur].name}: عدد العهد ${g.custodyCount} | المنصرف ${formatMoney(g.openingAdvanceTotal, cur)} | المصاريف ${formatMoney(g.approvedExpensesTotal, cur)}`;
        }),
        totalRows,
      };
    }

    if (category === 'hr') {
      const headers = [
        'رقم العقد / الموظف',
        'الاسم',
        'الفرع',
        'بداية العقد',
        'نهاية العقد',
        'المدة (أشهر)',
        'الراتب الشهري',
        'العملة',
        'الحالة',
      ];
      const bName = (id: string) => branches.find((b) => b.id === id)?.name || id;
      const rows = hrReport.contracts.map((c) => [
        c.contractNumber,
        c.staffName,
        bName(c.branchId),
        c.startDate,
        c.endDate,
        c.durationMonths,
        c.agreedSalary,
        c.currency,
        c.status,
      ]);
      const totalRows: Array<Array<string | number>> = activeCurrencies
        .filter((cur) => cur === 'YER' || hrReport.contracts.some((c) => c.currency === cur))
        .map((cur) => {
          const curContracts = hrReport.contracts.filter((c) => c.currency === cur);
          const salarySum = curContracts.reduce((s, c) => s + c.agreedSalary, 0);
          return [
            `الإجمالي (${cur})`,
            `${curContracts.length} عقد`,
            '',
            '',
            '',
            '',
            salarySum,
            cur,
            '',
          ];
        });
      const totalSalaryYer = hrReport.contracts.reduce(
        (s, c) => s + convertToYer(c.agreedSalary, c.currency, exchangeRates),
        0
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `${hrReport.contracts.length} عقد`,
        '',
        '',
        '',
        '',
        totalSalaryYer,
        'YER',
        `نشطون: ${hrReport.activeStaffCount}`,
      ]);

      return {
        filename: `salim-hr-contracts-${scopeSuffix}`,
        title: `تقرير الموظفين والسائقين والعقود — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: [
          `الموظفون النشطون: ${hrReport.activeStaffCount} (سائقون: ${hrReport.driversCount} | موظفو فروع: ${hrReport.employeesCount}) | عقود تنتهي خلال 45 يوماً: ${hrReport.expiringSoonContracts.length}`,
        ],
        totalRows,
      };
    }

    if (category === 'staff_driver') {
      if (selectedStaffId !== 'ALL' && staffDriverReport.selectedMember) {
        const m = staffDriverReport.selectedMember;
        const headers = ['البند / القسم', 'المرجع', 'التاريخ', 'التفاصيل', 'القيمة', 'الحالة / العملة'];
        const rows: Array<Array<string | number>> = [
          ...staffDriverReport.trips.map((t) => [
            'رحلة',
            t.tripNumber,
            t.departureDate,
            `${t.routeLabel} (${t.vehicleCode})`,
            t.baseFare,
            `${t.status} · ${t.currency}`,
          ]),
          ...staffDriverReport.custodies.map((c) => [
            'عهدة مالية',
            c.custodyNumber,
            c.openedAt.slice(0, 10),
            `مصروف ${c.approvedExpenses}`,
            c.openingAdvance,
            `${c.status} · ${c.currency}`,
          ]),
          ...staffDriverReport.violations.map((v) => [
            'مخالفة',
            v.violationNumber,
            v.date,
            `${v.title} (${v.severity})`,
            v.penaltyAmount,
            `${v.status} · ${v.currency}`,
          ]),
        ];
        const totalTripsValYer = staffDriverReport.trips.reduce(
          (s, t) => s + convertToYer(t.baseFare, t.currency, exchangeRates),
          0
        );
        const totalCustodyValYer = staffDriverReport.custodies.reduce(
          (s, c) => s + convertToYer(c.openingAdvance, c.currency, exchangeRates),
          0
        );
        const totalPenaltiesValYer = staffDriverReport.violations.reduce(
          (s, v) => s + convertToYer(v.penaltyAmount, v.currency, exchangeRates),
          0
        );
        const totalRows: Array<Array<string | number>> = [
          [
            'الإجمالي الموحد باليمني',
            `${rows.length} حركة`,
            `${staffDriverReport.trips.length} رحلة · ${staffDriverReport.custodies.length} عهدة`,
            `مخالفات: ${staffDriverReport.violations.length}`,
            totalTripsValYer + totalCustodyValYer - totalPenaltiesValYer,
            `صافي الراتب: ${formatMoney(staffDriverReport.estimatedNetMonthlySalary, m.currency)}`,
          ],
        ];
        return {
          filename: `salim-staff-${m.employeeCode}-${scopeSuffix}`,
          title: `التقرير التفصيلي للموظف/السائق: ${m.fullName} — ${period.labelAr}`,
          headers,
          rows,
          summaryLines: [
            `الكود: ${m.employeeCode} (${m.category}) | الرحلات: ${staffDriverReport.trips.length} | العهد: ${staffDriverReport.custodies.length} | المخالفات: ${staffDriverReport.violations.length}`,
            `صافي الراتب المقدر بعد الخصومات: ${formatMoney(staffDriverReport.estimatedNetMonthlySalary, m.currency)}`,
          ],
          totalRows,
        };
      }
      const headers = ['الكود', 'الاسم', 'الصفة', 'الفرع', 'الرحلات', 'العهد', 'المخالفات', 'الراتب الشهري'];
      const rows = staffDriverReport.directoryRows.map((r) => [
        r.member.employeeCode,
        r.member.fullName,
        r.member.category,
        r.branchName,
        r.tripsCount,
        r.custodiesCount,
        r.violationsCount,
        `${r.member.monthlySalary} ${r.member.currency}`,
      ]);
      const dirTotalSalaryYer = staffDriverReport.directoryRows.reduce(
        (s, r) => s + convertToYer(r.member.monthlySalary, r.member.currency, exchangeRates),
        0
      );
      const totalRows: Array<Array<string | number>> = [
        [
          'الإجمالي الموحد',
          `عدد الكوادر: ${staffDriverReport.directoryRows.length}`,
          '',
          '',
          staffDriverReport.directoryRows.reduce((s, r) => s + r.tripsCount, 0),
          staffDriverReport.directoryRows.reduce((s, r) => s + r.custodiesCount, 0),
          staffDriverReport.directoryRows.reduce((s, r) => s + r.violationsCount, 0),
          formatMoney(dirTotalSalaryYer, 'YER'),
        ],
      ];
      return {
        filename: `salim-staff-directory-${scopeSuffix}`,
        title: `تقرير دليل وأداء الموظفين والسائقين — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: [`عدد الكوادر المعروضة: ${staffDriverReport.directoryRows.length}`],
        totalRows,
      };
    }

    if (category === 'bonuses_payroll') {
      const headers = ['النوع / الكشف', 'المرجع', 'التاريخ / الشهر', 'المستفيد / النطاق', 'الأساسي / الإجمالي', 'الخصومات', 'الصافي', 'العملة', 'الحالة'];
      const bName = (id: string) => branches.find((b) => b.id === id)?.name || (id === 'ALL' ? 'كافة الفروع' : id);
      const rows: Array<Array<string | number>> = [
        ...bonusesPayrollReport.bonuses.map((b) => [
          `مكافأة (${b.bonusType})`,
          b.bonusNumber,
          `${b.date} (${b.month})`,
          `${b.staffName} — ${bName(b.branchId)}`,
          b.amount,
          0,
          b.amount,
          b.currency,
          b.status,
        ]),
        ...bonusesPayrollReport.payrolls.flatMap((p) => {
          const curs = Array.from(new Set(p.lines.map((l) => l.currency)));
          return curs.map((cur) => {
            const sub = p.lines.filter((l) => l.currency === cur);
            const gross = sub.reduce((s, l) => s + l.baseSalary + l.approvedBonuses + l.overtimeOrAllowance, 0);
            const ded = sub.reduce((s, l) => s + l.approvedPenalties + l.advancesOrOtherDeductions, 0);
            const net = sub.reduce((s, l) => s + l.netSalary, 0);
            return [
              `كشف راتب (${sub.length} موظف)`,
              p.payrollNumber,
              `${p.date} (${p.month})`,
              `${p.title} — ${bName(p.branchScopeId)}`,
              gross,
              ded,
              net,
              cur,
              p.status,
            ];
          });
        }),
      ];
      const totalRows: Array<Array<string | number>> = activeCurrencies
        .filter((cur) => {
          const t = bonusesPayrollReport.currencyTotals[cur];
          return cur === 'YER_NEW' || t.bonusesApprovedOrPaid > 0 || t.payrollNetTotal > 0;
        })
        .map((cur) => {
          const t = bonusesPayrollReport.currencyTotals[cur];
          return [
            `الإجمالي (${cur})`,
            `${t.bonusesCount} مكافأة`,
            '',
            '',
            t.payrollBaseSalaries + t.payrollBonuses + t.payrollAllowances + t.bonusesApprovedOrPaid,
            t.payrollPenalties + t.payrollOtherDeductions,
            t.payrollNetTotal + t.bonusesApprovedOrPaid,
            cur,
            '',
          ];
        });
      return {
        filename: `salim-bonuses-payrolls-${scopeSuffix}`,
        title: `تقرير المكافآت والحوافز وكشوف المرتبات — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: [
          `عدد المكافآت: ${bonusesPayrollReport.bonuses.length} | عدد كشوف المرتبات: ${bonusesPayrollReport.payrolls.length}`,
          ...activeCurrencies.map((cur) => {
            const t = bonusesPayrollReport.currencyTotals[cur];
            return `${CURRENCY_LABELS[cur].name}: مكافآت معتمدة ${formatMoney(t.bonusesApprovedOrPaid, cur)} | صافي المرتبات ${formatMoney(t.payrollNetTotal, cur)}`;
          }),
        ],
        totalRows,
      };
    }

    if (category === 'account_statements') {
      if (statementMode === 'staff' && employeeStatement?.member) {
        const st = employeeStatement;
        const member = employeeStatement.member;
        const headers = ['التاريخ', 'المصدر', 'المرجع / السند', 'الفرع', 'البيان', 'عليه (مدين/مصروف)', 'له (استحقاق)', 'الرصيد التراكمي', 'العملة'];
        const rows = st.transactions.map((t) => [
          t.date,
          t.source,
          t.voucherNumber ? `${t.reference} (${t.voucherNumber})` : t.reference,
          t.branchName,
          t.description,
          t.debit,
          t.credit,
          t.runningBalance,
          t.currency,
        ]);
        const totalRows: Array<Array<string | number>> = activeCurrencies
          .filter((cur) => {
            const c = st.totalsByCurrency[cur];
            return c.debit > 0 || c.credit > 0 || cur === member.currency;
          })
          .map((cur) => {
            const c = st.totalsByCurrency[cur];
            return [
              `الإجمالي (${cur})`,
              `${st.transactions.filter((x) => x.currency === cur).length} حركة`,
              '',
              '',
              c.closingBalance >= 0 ? 'رصيد مستحق للموظف' : 'رصيد بذمة الموظف',
              c.debit,
              c.credit,
              c.closingBalance,
              cur,
            ];
          });
        return {
          filename: `salim-emp-statement-${member.employeeCode}-${scopeSuffix}`,
          title: `كشف حساب موظف / سائق: ${member.fullName} — ${period.labelAr}`,
          headers,
          rows,
          summaryLines: activeCurrencies
            .filter((cur) => st.totalsByCurrency[cur].debit > 0 || st.totalsByCurrency[cur].credit > 0)
            .map((cur) => {
              const c = st.totalsByCurrency[cur];
              return `${cur}: له ${formatMoney(c.credit, cur)} | عليه ${formatMoney(c.debit, cur)} | الصافي ${formatMoney(c.closingBalance, cur)}`;
            }),
          totalRows,
        };
      }

      if (customerStatement) {
        const cs = customerStatement;
        const headers = ['التاريخ', 'المصدر', 'المرجع / السند', 'الفرع', 'البيان', 'عليه (مدين)', 'له (مدفوع/خصم)', 'الرصيد التراكمي', 'العملة'];
        const rows = cs.transactions.map((t) => [
          t.date,
          t.source,
          t.voucherNumber ? `${t.reference} (${t.voucherNumber})` : t.reference,
          t.branchName,
          t.description,
          t.debit,
          t.credit,
          t.runningBalance,
          t.currency,
        ]);
        const totalRows: Array<Array<string | number>> = activeCurrencies
          .filter((cur) => {
            const c = cs.totalsByCurrency[cur];
            return c.debit > 0 || c.credit > 0 || c.discountsTotal > 0;
          })
          .map((cur) => {
            const c = cs.totalsByCurrency[cur];
            return [
              `الإجمالي (${cur})`,
              `خصومات: ${formatNumber(c.discountsTotal)}`,
              '',
              '',
              c.closingBalance > 0 ? 'رصيد متبقي على العميل' : 'رصيد دائن / خالص',
              c.debit,
              c.credit,
              c.closingBalance,
              cur,
            ];
          });
        return {
          filename: `salim-customer-statement-${scopeSuffix}`,
          title: `كشف حساب عميل: ${cs.customerName} (${cs.phone || 'بدون هاتف'}) — ${period.labelAr}`,
          headers,
          rows,
          summaryLines: activeCurrencies
            .filter((cur) => cs.totalsByCurrency[cur].debit > 0 || cs.totalsByCurrency[cur].credit > 0)
            .map((cur) => {
              const c = cs.totalsByCurrency[cur];
              return `${cur}: مستحق ${formatMoney(c.debit, cur)} | مدفوع/خصم ${formatMoney(c.credit, cur)} | المتبقي ${formatMoney(c.closingBalance, cur)}`;
            }),
          totalRows,
        };
      }

      return {
        filename: `salim-account-statements-${scopeSuffix}`,
        title: `كشوفات الحساب — ${period.labelAr}`,
        headers: ['العميل', 'الهاتف', 'التذاكر', 'طرود مرسل', 'طرود مستلم', 'الخصومات'],
        rows: customerDirectory.map((c) => [
          c.displayName,
          c.phone || '—',
          c.ticketsCount,
          c.parcelsAsSenderCount,
          c.parcelsAsReceiverCount,
          c.discountsCount,
        ]),
        summaryLines: [`عدد العملاء في الدليل: ${customerDirectory.length}`],
        totalRows: [],
      };
    }

    if (category === 'violations') {
      const headers = ['رقم المخالفة', 'التاريخ', 'الاسم', 'الفرع', 'التصنيف', 'العنوان', 'الجزاء', 'الغرامة', 'العملة', 'الحالة'];
      const bName = (id: string) => branches.find((b) => b.id === id)?.name || id;
      const rows = violationsReport.violations.map((v) => [
        v.violationNumber,
        v.date,
        v.staffName,
        bName(v.branchId),
        v.category,
        v.title,
        v.severity,
        v.penaltyAmount,
        v.currency,
        v.status,
      ]);
      const totalRows: Array<Array<string | number>> = activeCurrencies
        .filter((cur) => cur === 'YER' || violationsReport.currencyTotals[cur].count > 0)
        .map((cur) => {
          const g = violationsReport.currencyTotals[cur];
          return [
            `الإجمالي (${cur})`,
            `العدد: ${g.count}`,
            '',
            '',
            '',
            '',
            `مخصوم: ${g.approvedPenalty}`,
            g.totalPenalty,
            cur,
            `معتمد: ${g.approvedCount}`,
          ];
        });
      const totalPenYer = activeCurrencies.reduce(
        (s, cur) => s + convertToYer(violationsReport.currencyTotals[cur].totalPenalty, cur, exchangeRates),
        0
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `${violationsReport.violations.length} مخالفة`,
        '',
        '',
        '',
        '',
        '',
        totalPenYer,
        'YER',
        '',
      ]);

      return {
        filename: `salim-violations-${scopeSuffix}`,
        title: `تقرير المخالفات والجزاءات — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: activeCurrencies.map((cur) => {
          const g = violationsReport.currencyTotals[cur];
          return `${CURRENCY_LABELS[cur].name}: العدد ${g.count} | خصومات معتمدة ${formatMoney(g.approvedPenalty, cur)}`;
        }),
        totalRows,
      };
    }

    // Accounting Sub-reports
    if (accountingSubReport === 'income_statement') {
      const headers = [
        'العملة',
        'إيرادات التذاكر',
        'إيرادات الطرود',
        'مقبوضات تشغيلية أخرى',
        'إجمالي الإيرادات',
        'مصروفات الفروع',
        'مصاريف الطريق والعهد',
        'إجمالي المصروفات',
        'صافي الربح التشغيلي',
        'هامش الربح %',
      ];
      const rows = activeCurrencies.map((cur) => {
        const r = accountingReports.incomeStatement.byCurrency[cur];
        return [
          cur,
          r.ticketSalesRevenue,
          r.parcelShippingRevenue,
          r.otherOperatingRevenue,
          r.totalRevenue,
          r.branchExpenseVouchers,
          r.driverRoadExpenses,
          r.totalOperatingExpenses,
          r.netOperatingIncome,
          `${r.profitMarginPct}%`,
        ];
      });
      const incYer = activeCurrencies.reduce(
        (acc, cur) => {
          const r = accountingReports.incomeStatement.byCurrency[cur];
          return {
            t: acc.t + convertToYer(r.ticketSalesRevenue, cur, exchangeRates),
            p: acc.p + convertToYer(r.parcelShippingRevenue, cur, exchangeRates),
            o: acc.o + convertToYer(r.otherOperatingRevenue, cur, exchangeRates),
            brExp: acc.brExp + convertToYer(r.branchExpenseVouchers, cur, exchangeRates),
            rdExp: acc.rdExp + convertToYer(r.driverRoadExpenses, cur, exchangeRates),
          };
        },
        {t: 0, p: 0, o: 0, brExp: 0, rdExp: 0}
      );
      const totalRows: Array<Array<string | number>> = [
        [
          'الإجمالي الموحد (YER)',
          incYer.t,
          incYer.p,
          incYer.o,
          accountingReports.incomeStatement.consolidatedTotalRevenueYer,
          incYer.brExp,
          incYer.rdExp,
          accountingReports.incomeStatement.consolidatedTotalExpensesYer,
          accountingReports.incomeStatement.consolidatedNetIncomeYer,
          `${accountingReports.incomeStatement.consolidatedMarginPct}%`,
        ],
      ];
      return {
        filename: `salim-income-statement-${scopeSuffix}`,
        title: `قائمة الدخل والأرباح والخسائر التشغيلية — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: [
          `الإجمالي الموحد المعادل بالريال اليمني: الإيرادات ${formatMoney(accountingReports.incomeStatement.consolidatedTotalRevenueYer, 'YER')} | المصروفات ${formatMoney(accountingReports.incomeStatement.consolidatedTotalExpensesYer, 'YER')} | صافي الربح ${formatMoney(accountingReports.incomeStatement.consolidatedNetIncomeYer, 'YER')} (${accountingReports.incomeStatement.consolidatedMarginPct}%)`,
          ...accountingReports.incomeStatement.expensesByCategory
            .slice(0, 6)
            .map((ec) => `بند مصروف (${ec.category}): ${ec.count} حركات — معادل ${formatMoney(ec.consolidatedYer, 'YER')}`),
        ],
        totalRows,
      };
    }

    if (accountingSubReport === 'balance_sheet') {
      const bs = accountingReports.balanceSheet;
      const headers = [
        'البند المالي / المركز المالي',
        ...activeCurrencies.map((c) => `${CURRENCY_LABELS[c].name} (${c})`),
        'المعادل الموحد (YER)',
      ];
      const makeRow = (
        label: string,
        selector: (cur: CurrencyCode) => number,
        customYer?: number
      ): Array<string | number> => {
        const vals = activeCurrencies.map((cur) => selector(cur));
        const yerVal =
          customYer !== undefined
            ? customYer
            : activeCurrencies.reduce((s, cur) => s + convertToYer(selector(cur), cur, exchangeRates), 0);
        return [label, ...vals, yerVal];
      };
      const rows: Array<Array<string | number>> = [
        makeRow('الأصول — النقدية بالصناديق', (c) => bs.byCurrency[c].cashAndBoxesNet),
        makeRow('الأصول — أرصدة البنوك والتحويلات', (c) => bs.byCurrency[c].bankAndTransferBalances),
        makeRow('الأصول — عهد السائقين المفتوحة (ذمم مدينة)', (c) => bs.byCurrency[c].openCustodyAdvances),
        makeRow('الأصول — ذمم العملاء والمتبقي غير المحصل', (c) => bs.byCurrency[c].customerReceivables),
        makeRow('إجمالي الأصول', (c) => bs.byCurrency[c].totalAssets, bs.consolidatedAssetsYer),
        makeRow('الالتزامات — مستحقات السائقين المفتوحة', (c) => bs.byCurrency[c].driverPayables),
        makeRow('الالتزامات — مستحقات بضائع الدفع عند الاستلام (COD)', (c) => bs.byCurrency[c].codGoodsPayables),
        makeRow('إجمالي الالتزامات', (c) => bs.byCurrency[c].totalLiabilities, bs.consolidatedLiabilitiesYer),
        makeRow('حقوق الملكية — صافي الدخل التراكمي', (c) => bs.byCurrency[c].cumulativeNetIncome),
        makeRow('حقوق الملكية — رأس المال واحتياطي التوازن', (c) => bs.byCurrency[c].capitalAndBalancingReserve),
        makeRow('إجمالي حقوق الملكية', (c) => bs.byCurrency[c].totalEquity, bs.consolidatedEquityYer),
      ];
      const totalRows: Array<Array<string | number>> = [
        makeRow(
          'إجمالي الالتزامات وحقوق الملكية',
          (c) => bs.byCurrency[c].totalLiabilitiesAndEquity,
          bs.consolidatedLiabilitiesYer + bs.consolidatedEquityYer
        ),
      ];
      return {
        filename: `salim-balance-sheet-${bs.asOfDate}`,
        title: `قائمة المركز المالي (الميزانية العمومية) كما في ${bs.asOfDate}`,
        headers,
        rows,
        summaryLines: [
          `إجمالي الأصول (YER): ${formatMoney(bs.consolidatedAssetsYer, 'YER')}`,
          `إجمالي الالتزامات (YER): ${formatMoney(bs.consolidatedLiabilitiesYer, 'YER')} | حقوق الملكية: ${formatMoney(bs.consolidatedEquityYer, 'YER')}`,
        ],
        totalRows,
      };
    }

    if (accountingSubReport === 'trial_balance') {
      const headers = [
        'نوع الحساب',
        'الحساب / الطرف',
        'العملة',
        'رصيد أول مدين',
        'رصيد أول دائن',
        'حركة الفترة مدين',
        'حركة الفترة دائن',
        'رصيد ختامي مدين',
        'رصيد ختامي دائن',
      ];
      const rows = accountingReports.trialBalance.rows.map((r) => [
        r.accountPartyType,
        r.partyName,
        r.currency,
        r.openingDebit,
        r.openingCredit,
        r.periodDebit,
        r.periodCredit,
        r.closingDebitBalance,
        r.closingCreditBalance,
      ]);
      const totalRows: Array<Array<string | number>> = activeCurrencies
        .filter((cur) => {
          const t = accountingReports.trialBalance.totalsByCurrency[cur];
          return cur === 'YER' || t.periodDebit !== 0 || t.periodCredit !== 0 || t.closingDebit !== 0 || t.closingCredit !== 0;
        })
        .map((cur) => {
          const t = accountingReports.trialBalance.totalsByCurrency[cur];
          return [
            `الإجمالي (${cur})`,
            `${accountingReports.trialBalance.rows.filter((r) => r.currency === cur).length} حساب`,
            cur,
            t.openingDebit,
            t.openingCredit,
            t.periodDebit,
            t.periodCredit,
            t.closingDebit,
            t.closingCredit,
          ];
        });
      const tbYer = activeCurrencies.reduce(
        (acc, cur) => {
          const t = accountingReports.trialBalance.totalsByCurrency[cur];
          return {
            od: acc.od + convertToYer(t.openingDebit, cur, exchangeRates),
            oc: acc.oc + convertToYer(t.openingCredit, cur, exchangeRates),
            pd: acc.pd + convertToYer(t.periodDebit, cur, exchangeRates),
            pc: acc.pc + convertToYer(t.periodCredit, cur, exchangeRates),
            cd: acc.cd + convertToYer(t.closingDebit, cur, exchangeRates),
            cc: acc.cc + convertToYer(t.closingCredit, cur, exchangeRates),
          };
        },
        {od: 0, oc: 0, pd: 0, pc: 0, cd: 0, cc: 0}
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `${accountingReports.trialBalance.rows.length} حساب`,
        'YER',
        tbYer.od,
        tbYer.oc,
        tbYer.pd,
        tbYer.pc,
        tbYer.cd,
        tbYer.cc,
      ]);

      return {
        filename: `salim-trial-balance-${scopeSuffix}`,
        title: `ميزان المراجعة — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: activeCurrencies.map((cur) => {
          const t = accountingReports.trialBalance.totalsByCurrency[cur];
          return `${cur}: مجموع حركة مدين ${formatNumber(t.periodDebit)} | دائن ${formatNumber(t.periodCredit)} | ختامي مدين ${formatNumber(t.closingDebit)} | ختامي دائن ${formatNumber(t.closingCredit)}`;
        }),
        totalRows,
      };
    }

    if (accountingSubReport === 'cash_transfers_aging') {
      const headers = [
        'المصدر',
        'المرجع',
        'العميل / المستلم',
        'الهاتف',
        'الفرع',
        'التاريخ',
        'نوع الذمة',
        'المبلغ المستحق',
        'العملة',
        'أيام التأخير',
        'الفئة العمرية',
      ];
      const rows = accountingReports.cashTransfersAging.receivables.map((r) => [
        r.source,
        r.referenceNumber,
        r.partyName,
        r.phone,
        r.branchName,
        r.date,
        r.paymentLabel,
        r.amountDue,
        r.currency,
        r.daysOutstanding,
        r.agingBucket,
      ]);
      const totalRows: Array<Array<string | number>> = activeCurrencies
        .filter((cur) => {
          const rcvList = accountingReports.cashTransfersAging.receivables.filter((r) => r.currency === cur);
          return cur === 'YER' || rcvList.length > 0;
        })
        .map((cur) => {
          const rcvList = accountingReports.cashTransfersAging.receivables.filter((r) => r.currency === cur);
          const sumDue = rcvList.reduce((s, r) => s + r.amountDue, 0);
          return [
            `الإجمالي (${cur})`,
            `${rcvList.length} ذمة`,
            '',
            '',
            '',
            '',
            '',
            sumDue,
            cur,
            '',
            '',
          ];
        });
      const dueYer = accountingReports.cashTransfersAging.receivables.reduce(
        (s, r) => s + convertToYer(r.amountDue, r.currency, exchangeRates),
        0
      );
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `${accountingReports.cashTransfersAging.receivables.length} ذمة`,
        '',
        '',
        '',
        '',
        '',
        dueYer,
        'YER',
        '',
        '',
      ]);

      return {
        filename: `salim-cash-transfers-receivables-${scopeSuffix}`,
        title: `تقرير النقدية والتحويلات والذمم الآجلة — ${period.labelAr}`,
        headers,
        rows,
        summaryLines: activeCurrencies.map((cur) => {
          const c = accountingReports.cashTransfersAging.cashByCurrency[cur];
          return `${cur}: تحصيل نقدي ${formatMoney(c.totalCashInflow, cur)} | تحويلات ${formatMoney(c.transferTotal, cur)} | ذمم ومتبقي ${formatMoney(c.receivablesTotal, cur)}`;
        }),
        totalRows,
      };
    }

    const headers = [
      'التاريخ',
      'رقم السند',
      'النوع',
      'الفرع',
      'نوع الحساب',
      'الطرف',
      'البيان',
      'مدين',
      'دائن',
      'الرصيد التراكمي',
      'العملة',
    ];
    const rows = accountingReports.generalLedger.rows.map((r) => [
      r.entry.date,
      r.entry.voucherNumber,
      r.entry.voucherType,
      r.branchName,
      r.entry.accountPartyType,
      r.entry.partyName,
      r.entry.description,
      r.entry.debit,
      r.entry.credit,
      r.runningBalance,
      r.entry.currency,
    ]);
    const totalRows: Array<Array<string | number>> = activeCurrencies
      .filter((cur) => {
        const g = accountingReports.generalLedger.totalsByCurrency[cur];
        return cur === 'YER' || g.debit !== 0 || g.credit !== 0;
      })
      .map((cur) => {
        const g = accountingReports.generalLedger.totalsByCurrency[cur];
        return [
          `الإجمالي (${cur})`,
          `${accountingReports.generalLedger.rows.filter((r) => r.entry.currency === cur).length} قيد`,
          '',
          '',
          '',
          '',
          '',
          g.debit,
          g.credit,
          g.net,
          cur,
        ];
      });
    const glYer = activeCurrencies.reduce(
      (acc, cur) => {
        const g = accountingReports.generalLedger.totalsByCurrency[cur];
        return {
          d: acc.d + convertToYer(g.debit, cur, exchangeRates),
          c: acc.c + convertToYer(g.credit, cur, exchangeRates),
          n: acc.n + convertToYer(g.net, cur, exchangeRates),
        };
      },
      {d: 0, c: 0, n: 0}
    );
    totalRows.push([
      'الإجمالي الموحد (YER)',
      `${accountingReports.generalLedger.rows.length} قيد`,
      '',
      '',
      '',
      '',
      '',
      glYer.d,
      glYer.c,
      glYer.n,
      'YER',
    ]);

    return {
      filename: `salim-general-ledger-${scopeSuffix}`,
      title: `دفتر الأستاذ العام التفصيلي — ${period.labelAr}`,
      headers,
      rows,
      summaryLines: [`عدد القيود المعروضة: ${accountingReports.generalLedger.rows.length}`],
      totalRows,
    };
  };

  const handleExportExcel = async () => {
    const ds = buildCurrentExportDataset();
    await exportTableToExcelRTL(ds.filename, 'التقرير', ds.headers, ds.rows, {
      totalRows: ds.totalRows,
      title: ds.title,
      subtitle: `النطاق: ${branchScopeLabel} | تاريخ التصدير: ${today}`,
      footerNote: settings.printFooterNote,
    });
    notify('تم تصدير ملف Excel (RTL) بنجاح');
  };

  const handleExportWord = async () => {
    const ds = buildCurrentExportDataset();
    await exportReportToWordRTL(
      ds.filename,
      ds.title,
      `النطاق: ${branchScopeLabel} | تاريخ التصدير: ${today}`,
      ds.headers,
      ds.rows,
      ds.summaryLines,
      {totalRows: ds.totalRows, footerNote: settings.printFooterNote}
    );
    notify('تم تصدير مستند Word الرسمي بنجاح');
  };

  const handleShareWhatsapp = () => {
    const ds = buildCurrentExportDataset();
    const lines = [
      `*${settings.companyName}*`,
      ds.title,
      `النطاق: ${branchScopeLabel}`,
      '--------------------',
      ...ds.summaryLines,
    ];
    setWhatsappDraft({title: ds.title, text: lines.join('\n')});
  };

  const handlePrintPdf = () => {
    if (category === 'daily_report') {
      const targetDate = periodMode === 'daily' ? dailyDate : period.endDate;
      setPrintRequest({
        kind: 'daily_report',
        title: `التقرير اليومي الشامل والإقفال التفصيلي للفروع — ${targetDate}`,
        reportDate: targetDate,
        branchScopeId: effectiveBranchScope,
        currencyScope: currencyFilter,
      });
      return;
    }

    if (category === 'staff_driver' && selectedStaffId !== 'ALL' && staffDriverReport.selectedMember) {
      setPrintRequest({
        kind: 'staff_driver_report',
        title: `التقرير الشامل للموظف/السائق — ${staffDriverReport.selectedMember.fullName}`,
        selectedStaffId: staffDriverReport.selectedMember.id,
        startDate: period.startDate,
        endDate: period.endDate,
        branchScopeId: effectiveBranchScope,
      });
      return;
    }

    if (category === 'account_statements') {
      if (statementMode === 'staff' && employeeStatement?.member) {
        setPrintRequest({
          kind: 'account_statement',
          title: `كشف حساب موظف / سائق — ${employeeStatement.member.fullName}`,
          statementMode: 'staff',
          selectedStaffId: employeeStatement.member.id,
          startDate: period.startDate,
          endDate: period.endDate,
          branchScopeId: effectiveBranchScope,
          currencyScope: currencyFilter,
        });
        return;
      }
      if (customerStatement) {
        setPrintRequest({
          kind: 'account_statement',
          title: `كشف حساب عميل — ${customerStatement.customerName}`,
          statementMode: 'customer',
          customerKey: customerStatement.customerKey,
          selectedCustomerKey: customerStatement.customerKey,
          partyName: customerStatement.customerName,
          startDate: period.startDate,
          endDate: period.endDate,
          branchScopeId: effectiveBranchScope,
          currencyScope: currencyFilter,
        });
        return;
      }
    }

    const catTitle = CATEGORY_TABS.find((c) => c.id === category)?.label || 'تقرير';
    const subTitle =
      category === 'accounting'
        ? ` — ${ACCOUNTING_SUB_REPORTS.find((s) => s.id === accountingSubReport)?.label || ''}`
        : '';
    setPrintRequest({
      kind: 'period_report',
      title: `${catTitle}${subTitle}`,
      reportCategory: category,
      accountingSubReport,
      periodMode,
      startDate: period.startDate,
      endDate: period.endDate,
      branchScopeId: effectiveBranchScope,
      currencyScope: currencyFilter,
      selectedTripId,
      selectedVehicleCode,
      selectedStaffId,
      selectedCustomerKey: effectiveCustomerKey,
      statementMode,
      voucherTypeFilter,
    });
  };

  const selectedSingleTripRow =
    category === 'trips' && selectedTripId !== 'ALL'
      ? tripsReport.rows.find((r) => r.trip.id === selectedTripId)
      : undefined;

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display font-bold text-lg text-[#0F2744]">
              مركز التقارير المتنوعة والمحاسبة المالية
            </h1>
            <StepHelpButton guideKey="reports_center" label="تعليمات التقارير" />
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {period.labelAr} · النطاق: {branchScopeLabel} · العملات:{' '}
            {currencyFilter === 'ALL' ? activeCurrencies.join('، ') : currencyFilter}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleShareWhatsapp}
            className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>واتساب</span>
          </button>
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
                onClick={() => {
                  const blankMap: Record<ReportCategoryKey, {type: BlankFormType; title: string}> = {
                    daily_report: {type: 'daily_report', title: 'نموذج تقرير إقفال يومي فارغ'},
                    trips: {type: 'trip_manifest', title: 'نموذج كشف تفويج رحلة فارغ'},
                    buses: {type: 'trip_manifest', title: 'نموذج متابعة رحلات وحافلات فارغ'},
                    parcels: {type: 'parcel_waybill', title: 'نموذج بوليصة طرد فارغ'},
                    branches: {type: 'branch_record', title: 'نموذج تسجيل فرع / نقطة فارغ'},
                    custody: {type: 'custody_sheet', title: 'نموذج عهدة سائق فارغ'},
                    hr: {type: 'employment_contract', title: 'نموذج عقد عمل فارغ'},
                    staff_driver: {type: 'settlement_report', title: 'نموذج تسوية / كشف أداء فارغ'},
                    bonuses_payroll: {type: 'payroll_sheet', title: 'نموذج كشف مرتبات شهري فارغ'},
                    account_statements: {type: 'account_statement', title: 'نموذج كشف حساب عميل / موظف فارغ'},
                    violations: {type: 'violation_notice', title: 'نموذج محضر مخالفة فارغ'},
                    accounting: {type: 'voucher', title: 'نموذج سند قبض / صرف فارغ'},
                  };
                  const picked = blankMap[category] || {
                    type: 'daily_report' as BlankFormType,
                    title: 'نموذج تقرير فارغ للطباعة',
                  };
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: picked.type,
                    title: picked.title,
                  });
                }}
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>نموذج فارغ</span>
              </button>
              <button
                type="button"
                onClick={handlePrintPdf}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة / PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Period Mode, Branch, Currency & Presets Control Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Period Mode Segmented Control */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#0F2744]" />
              نوع الفترة:
            </span>
            <div className="inline-flex rounded-md border border-slate-300 overflow-hidden bg-slate-50">
              {(
                [
                  {id: 'daily', label: 'يومي'},
                  {id: 'monthly', label: 'شهري'},
                  {id: 'range', label: 'فترة محددة'},
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPeriodMode(m.id)}
                  className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    periodMode === m.id
                      ? 'bg-[#0F2744] text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {periodMode === 'daily' && (
              <input
                type="date"
                value={dailyDate}
                onChange={(e) => setDailyDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-mono-num"
              />
            )}

            {periodMode === 'monthly' && (
              <input
                type="month"
                value={monthlyMonth}
                onChange={(e) => setMonthlyMonth(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-mono-num"
              />
            )}

            {periodMode === 'range' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-600">من</span>
                <input
                  type="date"
                  value={rangeFrom}
                  onChange={(e) => setRangeFrom(e.target.value)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-mono-num"
                />
                <span className="text-[11px] text-slate-600">إلى</span>
                <input
                  type="date"
                  value={rangeTo}
                  onChange={(e) => setRangeTo(e.target.value)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-mono-num"
                />
              </div>
            )}
          </div>

          {/* Quick Shortcuts */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              {id: 'today', label: 'اليوم'},
              {id: 'yesterday', label: 'الأمس'},
              {id: 'last7', label: 'آخر 7 أيام'},
              {id: 'this_month', label: 'هذا الشهر'},
              {id: 'prev_month', label: 'الشهر الماضي'},
              {id: 'ytd', label: 'من بداية العام'},
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  applyPreset(p.id as 'today' | 'yesterday' | 'last7' | 'this_month' | 'prev_month' | 'ytd')
                }
                className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-[11px] font-semibold text-slate-700 whitespace-nowrap shrink-0"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scope Filters: Branch, Currency, Specific Trip / Voucher Type */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">نطاق الفرع</label>
            <select
              value={effectiveBranchScope}
              disabled={settings.activeBranchId !== 'ALL'}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white disabled:bg-slate-100"
            >
              <option value="ALL">كافة الفروع ونقاط الاستلام</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">تصفية العملة</label>
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value as 'ALL' | CurrencyCode)}
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white"
            >
              <option value="ALL">جميع العملات المفعّلة ({enabledCurrencies.join(' · ')})</option>
              {CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {CURRENCY_LABELS[cur].name} ({cur})
                </option>
              ))}
            </select>
          </div>

          {category === 'trips' && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                تحديد رحلة معينة (اختياري — للتفصيل حسب الرحلة)
              </label>
              <select
                value={selectedTripId}
                onChange={(e) => setSelectedTripId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">جميع رحلات الفترة ({periodTripOptions.length})</option>
                {periodTripOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.tripNumber} — {t.routeLabel} ({t.departureDate} · {t.driverName})
                  </option>
                ))}
              </select>
            </div>
          )}

          {category === 'buses' && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                تحديد حافلة معينة (اختياري)
              </label>
              <select
                value={selectedVehicleCode}
                onChange={(e) => setSelectedVehicleCode(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">كافة حافلات الفترة ({periodVehicleOptions.length})</option>
                {periodVehicleOptions.map((v) => (
                  <option key={v} value={v}>
                    حافلة {v}
                  </option>
                ))}
              </select>
            </div>
          )}

          {category === 'staff_driver' && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                تحديد الموظف أو السائق المطلوب عرض تقريره
              </label>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white font-semibold"
              >
                <option value="ALL">ملخص كافة الموظفين والسائقين ({staffDriverReport.directoryRows.length})</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} — {s.category} ({s.employeeCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          {category === 'account_statements' && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">نوع كشف الحساب</label>
                <select
                  value={statementMode}
                  onChange={(e) => setStatementMode(e.target.value as 'customer' | 'staff')}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white font-semibold"
                >
                  <option value="customer">كشف حساب عميل (تذاكر / طرود / خصومات)</option>
                  <option value="staff">كشف حساب موظف / سائق (مرتبات / مكافآت / عهد / خصومات)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {statementMode === 'customer' ? 'اختيار العميل' : 'اختيار الموظف / السائق'}
                </label>
                {statementMode === 'customer' ? (
                  <select
                    value={effectiveCustomerKey}
                    onChange={(e) => setSelectedCustomerKey(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white font-semibold"
                  >
                    {customerDirectory.length === 0 ? (
                      <option value="">لا يوجد عملاء مسجلون بعد</option>
                    ) : (
                      customerDirectory.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.displayName} {c.phone ? `(${c.phone})` : ''} — {c.ticketsCount} تذكرة · {c.parcelsAsSenderCount + c.parcelsAsReceiverCount} طرد
                        </option>
                      ))
                    )}
                  </select>
                ) : (
                  <select
                    value={effectiveStatementStaffId}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white font-semibold"
                  >
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} — {s.category} ({s.employeeCode})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </>
          )}

          {category === 'accounting' && accountingSubReport === 'general_ledger' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">نوع السند</label>
              <select
                value={voucherTypeFilter}
                onChange={(e) => setVoucherTypeFilter(e.target.value as VoucherType | 'ALL')}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs bg-white"
              >
                {VOUCHER_TYPES.map((vt) => (
                  <option key={vt} value={vt}>
                    {vt === 'ALL' ? 'كافة السندات والقيود' : vt}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Report Category Navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-lg p-2 flex flex-wrap gap-1.5">
        {CATEGORY_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCategory(tab.id);
                if (tab.id === 'daily_report') {
                  setPeriodMode('daily');
                }
              }}
              className={`px-3 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#0F2744] text-white'
                  : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border border-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-blue-300' : 'text-[#1D4ED8]'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* CATEGORY 0: EMBEDDED COMPREHENSIVE DAILY REPORT (التقرير اليومي الشامل) */}
      {/* ===================================================================== */}
      {category === 'daily_report' && (
        <DailyReportView
          embedded
          controlledDate={periodMode === 'daily' ? dailyDate : period.endDate}
          onControlledDateChange={(nextDate) => {
            setPeriodMode('daily');
            setDailyDate(nextDate);
          }}
          controlledBranchScope={effectiveBranchScope}
          controlledCurrencyFilter={currencyFilter}
        />
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 1: TRIPS & PASSENGERS REPORT (تقرير بالرحلة)                 */}
      {/* ===================================================================== */}
      {category === 'trips' && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">إجمالي الرحلات</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {tripsReport.totalTrips}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                نقل مسار: {tripsReport.totalTransfers}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">الركاب والسعة</div>
              <div className="font-mono-num font-bold text-xl text-[#1D4ED8] mt-1">
                {tripsReport.totalPassengers} / {tripsReport.totalSeatsCapacity}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                إشغال: {tripsReport.overallOccupancyPct}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">الطرود المحمّلة</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {tripsReport.totalParcelsOnTrips}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                حجوزات عامة غير ملحقة: {tripsReport.unassignedGeneralBookings.length}
              </div>
            </div>
            {activeCurrencies.slice(0, 2).map((cur) => {
              const tot = tripsReport.totalsByCurrency[cur];
              return (
                <div key={cur} className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    صافي تشغيل الرحلات ({cur})
                  </div>
                  <div
                    className={`font-mono-num font-bold text-lg mt-1 ${
                      tot.netOperating < 0 ? 'text-red-700' : 'text-[#0F2744]'
                    }`}
                  >
                    {formatMoney(tot.netOperating, cur)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                    تذاكر: {formatNumber(tot.ticketCollected)} · طرود: {formatNumber(tot.parcelShipping)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Per-Currency Aggregate Summary */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                الملخص المالي للرحلات حسب العملة ({period.labelAr})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>إجمالي التذاكر الدفتري</th>
                    <th>التذاكر المحصلة فعلياً</th>
                    <th>المتبقي / الآجل</th>
                    <th>أجور الطرود</th>
                    <th>تحصيل COD</th>
                    <th>العهد المسلمة</th>
                    <th>مصاريف الطريق</th>
                    <th>صافي تشغيل الرحلات</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurrencies.map((cur) => {
                    const g = tripsReport.totalsByCurrency[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold text-[#0F2744]">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num">{formatMoney(g.ticketFaceValue, cur)}</td>
                        <td className="font-mono-num font-bold text-[#1D4ED8]">
                          {formatMoney(g.ticketCollected, cur)}
                        </td>
                        <td className="font-mono-num text-amber-800">
                          {formatMoney(g.ticketCreditOrRemaining, cur)}
                        </td>
                        <td className="font-mono-num font-semibold">
                          {formatMoney(g.parcelShipping, cur)}
                        </td>
                        <td className="font-mono-num">{formatMoney(g.parcelCod, cur)}</td>
                        <td className="font-mono-num">{formatMoney(g.custodyAdvance, cur)}</td>
                        <td className="font-mono-num text-red-700">
                          {formatMoney(g.roadExpenses, cur)}
                        </td>
                        <td className="font-mono-num font-bold text-[#0F2744]">
                          {formatMoney(g.netOperating, cur)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي الموحد (معادل YER)</td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(tripsReport.totalsByCurrency[c].ticketFaceValue, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(tripsReport.totalsByCurrency[c].ticketCollected, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num text-amber-800">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(tripsReport.totalsByCurrency[c].ticketCreditOrRemaining, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(tripsReport.totalsByCurrency[c].parcelShipping, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(tripsReport.totalsByCurrency[c].parcelCod, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(tripsReport.totalsByCurrency[c].custodyAdvance, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num text-red-700">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(tripsReport.totalsByCurrency[c].roadExpenses, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num font-bold text-[#0F2744]">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(tripsReport.totalsByCurrency[c].netOperating, c, exchangeRates), 0), 'YER')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Per-Trip Breakdown Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                التفصيل التشغيلي والمالي لكل رحلة ({tripsReport.rows.length})
              </h2>
              <span className="text-[11px] text-slate-500">
                يمكنك طباعة كشف أي رحلة أو اختيار رحلة من الأعلى لعرض تفاصيل ركابها وطرودها
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم الرحلة</th>
                    <th>التاريخ والوقت</th>
                    <th>خط السير</th>
                    <th>السائق والحافلة</th>
                    <th>الركاب / السعة</th>
                    <th>الطرود</th>
                    <th>التذاكر المحصلة</th>
                    <th>أجور الطرود</th>
                    <th>العهد / المصروف</th>
                    <th>الصافي</th>
                    <th>الحالة</th>
                    <th>إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {tripsReport.rows.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="text-center py-6 text-slate-500">
                        لا توجد رحلات مسجلة ضمن الفترة والنطاق المحددين.
                      </td>
                    </tr>
                  ) : (
                    tripsReport.rows.map((r) => {
                      const c = r.currencyTotals[r.trip.currency];
                      return (
                        <tr key={r.trip.id}>
                          <td className="font-mono-num font-bold text-[#0F2744]">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedTripId((prev) => (prev === r.trip.id ? 'ALL' : r.trip.id))
                              }
                              className="hover:underline text-right"
                            >
                              {r.trip.tripNumber}
                            </button>
                          </td>
                          <td className="font-mono-num text-[11px]">
                            {r.trip.departureDate} · {r.trip.departureTime}
                          </td>
                          <td className="font-semibold">{r.trip.routeLabel}</td>
                          <td className="text-[11px]">
                            <div>{r.trip.driverName}</div>
                            <div className="text-slate-500 font-mono-num">
                              {r.trip.vehicleCode} ({r.trip.vehiclePlate})
                              {r.transfersCount > 0 ? ` · منقولة (${r.transfersCount})` : ''}
                            </div>
                          </td>
                          <td className="font-mono-num">
                            <span className="font-bold">{r.activePassengersCount}</span> / {r.trip.totalSeats}{' '}
                            <span className="text-[10px] text-slate-500">({r.occupancyPct}%)</span>
                          </td>
                          <td className="font-mono-num font-semibold">{r.parcelCount}</td>
                          <td className="font-mono-num font-semibold text-[#1D4ED8]">
                            {formatMoney(c.ticketCollected, r.trip.currency)}
                          </td>
                          <td className="font-mono-num">
                            {formatMoney(c.parcelShipping, r.trip.currency)}
                          </td>
                          <td className="font-mono-num text-[11px]">
                            <div>عهدة: {formatMoney(c.custodyAdvance, r.trip.currency)}</div>
                            <div className="text-red-700">
                              صرف: {formatMoney(c.roadExpenses, r.trip.currency)}
                            </div>
                          </td>
                          <td className="font-mono-num font-bold text-[#0F2744]">
                            {formatMoney(c.netOperating, r.trip.currency)}
                          </td>
                          <td className="text-[11px] font-semibold">{r.trip.status}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'trip_manifest',
                                  title: `كشف الرحلة الشامل — ${r.trip.tripNumber}`,
                                  recordId: r.trip.id,
                                })
                              }
                              className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-blue-50 text-[11px] font-semibold text-[#0F2744] whitespace-nowrap"
                            >
                              كشف الرحلة
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {tripsReport.rows.length > 0 && (
                  <tfoot>
                    {activeCurrencies.map((cur) => {
                      const g = tripsReport.totalsByCurrency[cur];
                      return (
                        <tr key={`tfoot-trp-${cur}`}>
                          <td colSpan={4}>إجمالي الرحلات ({cur})</td>
                          <td className="font-mono-num">
                            {tripsReport.totalPassengers} / {tripsReport.totalSeatsCapacity} ({tripsReport.overallOccupancyPct}%)
                          </td>
                          <td className="font-mono-num">{tripsReport.totalParcelsOnTrips}</td>
                          <td className="font-mono-num text-[#1D4ED8]">{formatMoney(g.ticketCollected, cur)}</td>
                          <td className="font-mono-num">{formatMoney(g.parcelShipping, cur)}</td>
                          <td className="font-mono-num text-red-700">{formatMoney(g.roadExpenses, cur)}</td>
                          <td className="font-mono-num">{formatMoney(g.netOperating, cur)}</td>
                          <td colSpan={2}>—</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Single Trip Drill-down Detail Panel */}
          {selectedSingleTripRow && (
            <div className="bg-white border border-[#1D4ED8]/40 rounded-lg p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="font-display font-bold text-sm text-[#0F2744]">
                    تفاصيل الرحلة {selectedSingleTripRow.trip.tripNumber} — {selectedSingleTripRow.trip.routeLabel}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    السائق: {selectedSingleTripRow.trip.driverName} · الحافلة:{' '}
                    {selectedSingleTripRow.trip.vehicleCode} ({selectedSingleTripRow.trip.vehiclePlate}) ·
                    النزول المؤكد: {selectedSingleTripRow.alightingConfirmedCount} راكب
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTripId('ALL')}
                  className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  عرض كل الرحلات
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <h4 className="font-display font-bold text-xs text-[#0F2744] mb-2">
                    ركاب الرحلة ({selectedSingleTripRow.passengers.length})
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>المقعد</th>
                          <th>التذكرة</th>
                          <th>الراكب</th>
                          <th>الأجرة</th>
                          <th>الدفع</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSingleTripRow.passengers.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="text-center py-4 text-slate-500">
                              لا يوجد ركاب مسجلون
                            </td>
                          </tr>
                        ) : (
                          selectedSingleTripRow.passengers.map((p) => (
                            <tr key={p.id}>
                              <td className="font-mono-num font-bold">{p.seatNumber || '—'}</td>
                              <td className="font-mono-num">{p.ticketNumber}</td>
                              <td className="font-semibold">{p.passengerName}</td>
                              <td className="font-mono-num">{formatMoney(p.fareAmount, p.currency)}</td>
                              <td className="text-[11px]">{p.paymentMethod}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {selectedSingleTripRow.passengers.length > 0 && (
                        <tfoot>
                          <tr>
                            <td colSpan={3}>إجمالي تذاكر الرحلة ({selectedSingleTripRow.passengers.filter((p) => p.status !== 'ملغي').length} نشطة)</td>
                            <td colSpan={2} className="font-mono-num">
                              {activeCurrencies
                                .map((cur) => {
                                  const sum = selectedSingleTripRow.passengers
                                    .filter((p) => p.currency === cur && p.status !== 'ملغي')
                                    .reduce((s, p) => s + p.fareAmount, 0);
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

                <div>
                  <h4 className="font-display font-bold text-xs text-[#0F2744] mb-2">
                    الطرود والعهد المرتبطة ({selectedSingleTripRow.parcels.length} طرد ·{' '}
                    {selectedSingleTripRow.custodies.length} عهدة)
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>المرجع</th>
                          <th>البيان</th>
                          <th>القيمة</th>
                          <th>الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSingleTripRow.parcels.length === 0 &&
                        selectedSingleTripRow.custodies.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="text-center py-4 text-slate-500">
                              لا توجد طرود أو عهد مسجلة
                            </td>
                          </tr>
                        ) : (
                          <>
                            {selectedSingleTripRow.parcels.map((pr) => (
                              <tr key={pr.id}>
                                <td className="font-mono-num font-semibold">{pr.trackingNumber}</td>
                                <td>
                                  طرد ({pr.parcelType}) → {pr.receiverName}
                                </td>
                                <td className="font-mono-num">
                                  {formatMoney(pr.shippingFee, pr.currency)}
                                </td>
                                <td className="text-[11px]">{pr.status}</td>
                              </tr>
                            ))}
                            {selectedSingleTripRow.custodies.map((cs) => (
                              <tr key={cs.id}>
                                <td className="font-mono-num font-semibold">{cs.custodyNumber}</td>
                                <td>عهدة: {cs.driverName}</td>
                                <td className="font-mono-num">
                                  {formatMoney(cs.openingAdvance, cs.currency)} (صرف{' '}
                                  {formatNumber(cs.approvedExpenses)})
                                </td>
                                <td className="text-[11px]">{cs.status}</td>
                              </tr>
                            ))}
                          </>
                        )}
                      </tbody>
                      {(selectedSingleTripRow.parcels.length > 0 || selectedSingleTripRow.custodies.length > 0) && (
                        <tfoot>
                          <tr>
                            <td colSpan={2}>
                              إجمالي ({selectedSingleTripRow.parcels.length} طرد · {selectedSingleTripRow.custodies.length} عهدة)
                            </td>
                            <td colSpan={2} className="font-mono-num">
                              طرود (YER):{' '}
                              {formatMoney(
                                selectedSingleTripRow.parcels.reduce(
                                  (s, pr) => s + convertToYer(pr.shippingFee, pr.currency, exchangeRates),
                                  0
                                ),
                                'YER'
                              )}{' '}
                              | عهد (YER):{' '}
                              {formatMoney(
                                selectedSingleTripRow.custodies.reduce(
                                  (s, cs) => s + convertToYer(cs.openingAdvance, cs.currency, exchangeRates),
                                  0
                                ),
                                'YER'
                              )}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Unassigned General Bookings */}
          {tripsReport.unassignedGeneralBookings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h3 className="font-display font-bold text-sm text-[#0F2744]">
                  الحجوزات العامة غير الملحقة برحلة في هذه الفترة ({tripsReport.unassignedGeneralBookings.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>رقم التذكرة</th>
                      <th>تاريخ الحجز</th>
                      <th>الراكب</th>
                      <th>الهاتف</th>
                      <th>الأجرة</th>
                      <th>طريقة الدفع</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tripsReport.unassignedGeneralBookings.map((b) => (
                      <tr key={b.id}>
                        <td className="font-mono-num font-bold">{b.ticketNumber}</td>
                        <td className="font-mono-num">{b.createdAt.slice(0, 10)}</td>
                        <td className="font-semibold">{b.passengerName}</td>
                        <td className="font-mono-num">{b.passengerPhone}</td>
                        <td className="font-mono-num">{formatMoney(b.fareAmount, b.currency)}</td>
                        <td className="text-[11px]">{b.paymentMethod}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>إجمالي أجور الحجوزات العامة غير الملحقة ({tripsReport.unassignedGeneralBookings.length})</td>
                      <td colSpan={2} className="font-mono-num">
                        {activeCurrencies
                          .map((cur) => {
                            const sum = tripsReport.unassignedGeneralBookings
                              .filter((b) => b.currency === cur)
                              .reduce((s, b) => s + b.fareAmount, 0);
                            return sum > 0 ? formatMoney(sum, cur) : null;
                          })
                          .filter(Boolean)
                          .join(' | ') || '0'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 1B: BUSES PERFORMANCE REPORT (تقرير بحسب الحافلات)            */}
      {/* ===================================================================== */}
      {category === 'buses' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">الحافلات النشطة بالفترة</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {busesReport.totalBuses}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                إجمالي الرحلات: {busesReport.totalTrips}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">الركاب وإشغال الحافلات</div>
              <div className="font-mono-num font-bold text-xl text-[#1D4ED8] mt-1">
                {busesReport.totalPassengers} / {busesReport.totalSeatsCapacity}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                نسبة الإشغال: {busesReport.overallOccupancyPct}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">الطرود المنقولة</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {busesReport.totalParcels}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">إيراد الأسطول (معادل YER)</div>
              <div className="font-mono-num font-bold text-lg text-[#1D4ED8] mt-1">
                {formatMoney(busesReport.consolidatedRevenueYer, 'YER')}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">صافي التشغيل (معادل YER)</div>
              <div
                className={`font-mono-num font-bold text-lg mt-1 ${
                  busesReport.consolidatedNetYer < 0 ? 'text-red-700' : 'text-[#0F2744]'
                }`}
              >
                {formatMoney(busesReport.consolidatedNetYer, 'YER')}
              </div>
              <div className="text-[11px] text-red-700 mt-0.5 font-mono-num">
                المصاريف: {formatMoney(busesReport.consolidatedExpensesYer, 'YER')}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                ملخص تشغيل الحافلات حسب العملة
              </h2>
            </div>
            <div className="overflow-x-auto">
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
                  {activeCurrencies.map((cur) => {
                    const c = busesReport.totalsByCurrency[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold text-[#0F2744]">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num font-semibold">{formatMoney(c.ticketCollected, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.parcelShipping, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.custodyAdvance, cur)}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(c.roadExpenses, cur)}</td>
                        <td className="font-mono-num font-bold text-[#0F2744]">{formatMoney(c.netOperating, cur)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي الموحد المعادل (YER)</td>
                    <td className="font-mono-num">
                      {formatMoney(
                        activeCurrencies.reduce(
                          (s, c) => s + convertToYer(busesReport.totalsByCurrency[c].ticketCollected, c, exchangeRates),
                          0
                        ),
                        'YER'
                      )}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(
                        activeCurrencies.reduce(
                          (s, c) => s + convertToYer(busesReport.totalsByCurrency[c].parcelShipping, c, exchangeRates),
                          0
                        ),
                        'YER'
                      )}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(
                        activeCurrencies.reduce(
                          (s, c) => s + convertToYer(busesReport.totalsByCurrency[c].custodyAdvance, c, exchangeRates),
                          0
                        ),
                        'YER'
                      )}
                    </td>
                    <td className="font-mono-num text-red-700">{formatMoney(busesReport.consolidatedExpensesYer, 'YER')}</td>
                    <td className="font-mono-num font-bold">{formatMoney(busesReport.consolidatedNetYer, 'YER')}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                التقرير التفصيلي حسب الحافلة ({busesReport.rows.length} حافلة)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رمز الحافلة</th>
                    <th>اللوحة</th>
                    <th>السائقون</th>
                    <th>خطوط السير</th>
                    <th>الرحلات</th>
                    <th>الركاب / السعة</th>
                    <th>الطرود</th>
                    <th>العهد</th>
                    <th>الإيرادات (YER)</th>
                    <th>مصاريف الطريق (YER)</th>
                    <th>الصافي (YER)</th>
                  </tr>
                </thead>
                <tbody>
                  {busesReport.rows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="text-center py-6 text-slate-500">
                        لا توجد رحلات أو حافلات مسجلة ضمن الفترة والنطاق المحدد.
                      </td>
                    </tr>
                  ) : (
                    busesReport.rows.map((b) => (
                      <tr key={b.vehicleCode}>
                        <td className="font-mono-num font-bold text-[#0F2744]">{b.vehicleCode}</td>
                        <td className="font-mono-num text-xs">{b.vehiclePlate}</td>
                        <td className="text-xs">{b.drivers.join('، ') || '—'}</td>
                        <td className="text-xs max-w-[200px]">{b.routes.join(' | ') || '—'}</td>
                        <td className="font-mono-num font-bold">{b.tripCount}</td>
                        <td className="font-mono-num">
                          {b.activePassengersCount} / {b.totalSeatsCapacity} ({b.occupancyPct}%)
                        </td>
                        <td className="font-mono-num">{b.parcelCount}</td>
                        <td className="font-mono-num">{b.custodyCount}</td>
                        <td className="font-mono-num font-semibold text-[#1D4ED8]">
                          {formatMoney(b.consolidatedRevenueYer, 'YER')}
                        </td>
                        <td className="font-mono-num text-red-700">
                          {formatMoney(b.consolidatedExpensesYer, 'YER')}
                        </td>
                        <td
                          className={`font-mono-num font-bold ${
                            b.consolidatedNetYer < 0 ? 'text-red-700' : 'text-[#0F2744]'
                          }`}
                        >
                          {formatMoney(b.consolidatedNetYer, 'YER')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {busesReport.rows.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={4}>إجمالي الأسطول ({busesReport.totalBuses} حافلة)</td>
                      <td className="font-mono-num">{busesReport.totalTrips}</td>
                      <td className="font-mono-num">
                        {busesReport.totalPassengers} / {busesReport.totalSeatsCapacity} ({busesReport.overallOccupancyPct}%)
                      </td>
                      <td className="font-mono-num">{busesReport.totalParcels}</td>
                      <td className="font-mono-num">{busesReport.rows.reduce((s, b) => s + b.custodyCount, 0)}</td>
                      <td className="font-mono-num text-[#1D4ED8]">{formatMoney(busesReport.consolidatedRevenueYer, 'YER')}</td>
                      <td className="font-mono-num text-red-700">{formatMoney(busesReport.consolidatedExpensesYer, 'YER')}</td>
                      <td className="font-mono-num font-bold">{formatMoney(busesReport.consolidatedNetYer, 'YER')}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 2: PARCELS & LOGISTICS REPORT                                */}
      {/* ===================================================================== */}
      {category === 'parcels' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">إجمالي الطرود بالفترة</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {parcelsReport.parcels.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">تم تسليمها للمستلم</div>
              <div className="font-mono-num font-bold text-xl text-[#1D4ED8] mt-1">
                {parcelsReport.deliveredCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">في الطريق / واصلة</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {parcelsReport.statusCounts['في الطريق'] +
                  parcelsReport.statusCounts['واصل للفرع'] +
                  parcelsReport.statusCounts['جاهز للتسليم']}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">تأكيد استلام الفروع</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {parcelsReport.branchConfirmedCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">تسليم نقاط مؤقتة</div>
              <div className="font-mono-num font-bold text-xl text-amber-800 mt-1">
                {parcelsReport.temporaryDropoffParcels.length}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                ملخص الطرود والتحصيل حسب العملة
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>عدد الطرود</th>
                    <th>إجمالي أجور الشحن</th>
                    <th>مدفوع عند الإرسال</th>
                    <th>شحن عند الاستلام</th>
                    <th>تحصيل بضاعة COD</th>
                    <th>شحن بالتحويل</th>
                    <th>شحن آجل</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurrencies.map((cur) => {
                    const c = parcelsReport.currencyTotals[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold text-[#0F2744]">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num font-bold">{c.parcelCount}</td>
                        <td className="font-mono-num font-bold text-[#1D4ED8]">
                          {formatMoney(c.totalShippingFee, cur)}
                        </td>
                        <td className="font-mono-num">{formatMoney(c.paidAtSendTotal, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.codShippingDueTotal, cur)}</td>
                        <td className="font-mono-num">{formatMoney(c.codGoodsTotal, cur)}</td>
                        <td className="font-mono-num">
                          {formatMoney(c.transferAmount, cur)} ({c.transferCount})
                        </td>
                        <td className="font-mono-num text-amber-800">
                          {formatMoney(c.creditAmount, cur)} ({c.creditCount})
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي الموحد (معادل YER)</td>
                    <td className="font-mono-num font-bold">
                      {activeCurrencies.reduce((s, c) => s + parcelsReport.currencyTotals[c].parcelCount, 0)}
                    </td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(parcelsReport.currencyTotals[c].totalShippingFee, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(parcelsReport.currencyTotals[c].paidAtSendTotal, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(parcelsReport.currencyTotals[c].codShippingDueTotal, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(parcelsReport.currencyTotals[c].codGoodsTotal, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(parcelsReport.currencyTotals[c].transferAmount, c, exchangeRates), 0), 'YER')}
                    </td>
                    <td className="font-mono-num text-amber-800">
                      {formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(parcelsReport.currencyTotals[c].creditAmount, c, exchangeRates), 0), 'YER')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                حركة الطرود حسب المسار (من فرع ← إلى فرع)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>من فرع</th>
                    <th>إلى فرع</th>
                    <th>العملة</th>
                    <th>العدد</th>
                    <th>تم التسليم</th>
                    <th>نقاط مؤقتة</th>
                    <th>الوزن (كجم)</th>
                    <th>أجور الشحن</th>
                    <th>مبالغ COD</th>
                  </tr>
                </thead>
                <tbody>
                  {parcelsReport.routeRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-6 text-slate-500">
                        لا توجد طرود في الفترة المحددة.
                      </td>
                    </tr>
                  ) : (
                    parcelsReport.routeRows.map((r) => (
                      <tr key={r.routeKey}>
                        <td className="font-semibold">{r.senderBranchName}</td>
                        <td className="font-semibold">{r.receiverBranchName}</td>
                        <td className="font-mono-num font-bold">{r.currency}</td>
                        <td className="font-mono-num font-bold">{r.count}</td>
                        <td className="font-mono-num text-[#1D4ED8]">{r.deliveredCount}</td>
                        <td className="font-mono-num text-amber-800">{r.tempDropoffCount}</td>
                        <td className="font-mono-num">{formatNumber(r.totalWeightKg, 1)}</td>
                        <td className="font-mono-num font-semibold">
                          {formatMoney(r.totalShippingFee, r.currency)}
                        </td>
                        <td className="font-mono-num">{formatMoney(r.totalCodAmount, r.currency)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {parcelsReport.routeRows.length > 0 && (
                  <tfoot>
                    {activeCurrencies.map((cur) => {
                      const sub = parcelsReport.routeRows.filter((r) => r.currency === cur);
                      return (
                        <tr key={`tfoot-pr-${cur}`}>
                          <td colSpan={3}>إجمالي المسارات ({cur})</td>
                          <td className="font-mono-num">{sub.reduce((s, r) => s + r.count, 0)}</td>
                          <td className="font-mono-num text-[#1D4ED8]">{sub.reduce((s, r) => s + r.deliveredCount, 0)}</td>
                          <td className="font-mono-num text-amber-800">{sub.reduce((s, r) => s + r.tempDropoffCount, 0)}</td>
                          <td className="font-mono-num">{formatNumber(sub.reduce((s, r) => s + r.totalWeightKg, 0), 1)}</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.totalShippingFee, 0), cur)}</td>
                          <td className="font-mono-num">{formatMoney(sub.reduce((s, r) => s + r.totalCodAmount, 0), cur)}</td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {parcelsReport.temporaryDropoffParcels.length > 0 && (
            <div className="bg-white border border-amber-300 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-amber-200 bg-amber-50/70">
                <h3 className="font-display font-bold text-sm text-amber-950">
                  سجل التسليم للنقاط المؤقتة (بسبب إغلاق نقطة الاستلام المستهدفة)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>البوليصة</th>
                      <th>النقطة المؤقتة</th>
                      <th>المستلم المؤقت</th>
                      <th>السائق المسلم</th>
                      <th>السبب</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parcelsReport.temporaryDropoffParcels.map((p) => (
                      <tr key={p.id}>
                        <td className="font-mono-num font-bold">{p.trackingNumber}</td>
                        <td className="font-semibold">{p.temporaryDropoff?.pointName}</td>
                        <td className="font-mono-num">
                          {p.temporaryDropoff?.contactName} · {p.temporaryDropoff?.contactPhone}
                        </td>
                        <td>{p.temporaryDropoff?.handedOverByDriver}</td>
                        <td className="text-[11px]">{p.temporaryDropoff?.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>إجمالي الطرود المسلمة لنقاط مؤقتة</td>
                      <td className="font-mono-num font-bold">{parcelsReport.temporaryDropoffParcels.length} بوليصة</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 3: BRANCHES & SETTLEMENTS REPORT                             */}
      {/* ===================================================================== */}
      {category === 'branches' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                الإجماليات الموحدة للفروع والتسويات ({period.labelAr})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>إيراد التذاكر</th>
                    <th>إيراد الطرود</th>
                    <th>تحصيل COD</th>
                    <th>مقبوضات أخرى</th>
                    <th>إجمالي الإيرادات</th>
                    <th>مصروفات السندات</th>
                    <th>عهد السائقين</th>
                    <th>صافي المتوقع</th>
                    <th>المورد فعلياً</th>
                    <th>الفرق (عجز/فائض)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurrencies.map((cur) => {
                    const g = branchesReport.totalsByCurrency[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold text-[#0F2744]">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num">{formatMoney(g.ticketRevenue, cur)}</td>
                        <td className="font-mono-num">{formatMoney(g.parcelRevenue, cur)}</td>
                        <td className="font-mono-num">{formatMoney(g.parcelCodGoods, cur)}</td>
                        <td className="font-mono-num">{formatMoney(g.otherReceipts, cur)}</td>
                        <td className="font-mono-num font-bold text-[#1D4ED8]">
                          {formatMoney(g.totalRevenue, cur)}
                        </td>
                        <td className="font-mono-num text-red-700">
                          {formatMoney(g.voucherExpenses, cur)}
                        </td>
                        <td className="font-mono-num text-red-700">
                          {formatMoney(g.custodyDisbursed, cur)}
                        </td>
                        <td className="font-mono-num font-bold text-[#0F2744]">
                          {formatMoney(g.expectedNet, cur)}
                        </td>
                        <td className="font-mono-num font-semibold">
                          {formatMoney(g.remittedAmount, cur)}
                        </td>
                        <td
                          className={`font-mono-num font-bold ${
                            g.variance < 0
                              ? 'text-red-700'
                              : g.variance > 0
                              ? 'text-[#1D4ED8]'
                              : 'text-slate-700'
                          }`}
                        >
                          {g.variance > 0 ? '+' : ''}
                          {formatMoney(g.variance, cur)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي الموحد (معادل YER)</td>
                    <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].ticketRevenue, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].parcelRevenue, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].parcelCodGoods, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].otherReceipts, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].totalRevenue, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num text-red-700">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].voucherExpenses, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num text-red-700">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].custodyDisbursed, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num font-bold">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].expectedNet, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].remittedAmount, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num font-bold">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(branchesReport.totalsByCurrency[c].variance, c, exchangeRates), 0), 'YER')}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                تفصيل الأداء المالي والإقفالات حسب الفرع
              </h2>
            </div>
            <div className="overflow-x-auto">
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
                    <th>المورد بالتسويات</th>
                    <th>الفرق</th>
                    <th>عدد التسويات</th>
                  </tr>
                </thead>
                <tbody>
                  {branchesReport.rows.map((r) =>
                    activeCurrencies.map((cur, cIdx) => {
                      const c = r.currencies[cur];
                      return (
                        <tr key={`${r.branch.id}-${cur}`}>
                          {cIdx === 0 && (
                            <td rowSpan={activeCurrencies.length} className="font-bold text-[#0F2744]">
                              <div>{r.branch.name}</div>
                              <div className="text-[11px] font-normal text-slate-500">
                                {r.branch.managerName}
                              </div>
                            </td>
                          )}
                          <td className="font-mono-num font-bold">{cur}</td>
                          <td className="font-mono-num">{formatNumber(c.ticketRevenue)}</td>
                          <td className="font-mono-num">{formatNumber(c.parcelRevenue)}</td>
                          <td className="font-mono-num font-semibold text-[#1D4ED8]">
                            {formatNumber(c.totalRevenue)}
                          </td>
                          <td className="font-mono-num text-red-700">{formatNumber(c.totalExpenses)}</td>
                          <td className="font-mono-num font-bold">{formatNumber(c.expectedNet)}</td>
                          <td className="font-mono-num">{formatNumber(c.remittedAmount)}</td>
                          <td
                            className={`font-mono-num font-bold ${
                              c.variance < 0
                                ? 'text-red-700'
                                : c.variance > 0
                                ? 'text-[#1D4ED8]'
                                : 'text-slate-600'
                            }`}
                          >
                            {c.variance > 0 ? '+' : ''}
                            {formatNumber(c.variance)}
                          </td>
                          {cIdx === 0 && (
                            <td rowSpan={activeCurrencies.length} className="text-[11px] font-mono-num">
                              <div>{r.settlementsCount} إقفال</div>
                              <div className="text-slate-500">معتمد: {r.approvedSettlementsCount}</div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot>
                  {activeCurrencies.map((cur) => {
                    const g = branchesReport.totalsByCurrency[cur];
                    return (
                      <tr key={`tfoot-br-${cur}`}>
                        <td>الإجمالي العام ({cur})</td>
                        <td className="font-mono-num">{cur}</td>
                        <td className="font-mono-num">{formatNumber(g.ticketRevenue)}</td>
                        <td className="font-mono-num">{formatNumber(g.parcelRevenue)}</td>
                        <td className="font-mono-num text-[#1D4ED8]">{formatNumber(g.totalRevenue)}</td>
                        <td className="font-mono-num text-red-700">{formatNumber(g.totalExpenses)}</td>
                        <td className="font-mono-num">{formatNumber(g.expectedNet)}</td>
                        <td className="font-mono-num">{formatNumber(g.remittedAmount)}</td>
                        <td className="font-mono-num">{formatNumber(g.variance)}</td>
                        <td>{branchesReport.settlementsInPeriod.length}</td>
                      </tr>
                    );
                  })}
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 4: DRIVER CUSTODY & ROAD EXPENSES REPORT                     */}
      {/* ===================================================================== */}
      {category === 'custody' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                ملخص عهد السائقين ومصاريف الطريق حسب العملة
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>إجمالي العهد</th>
                    <th>مفتوحة</th>
                    <th>مغلقة ومرحلة</th>
                    <th>المبالغ المسلمة للسائقين</th>
                    <th>المحصلات</th>
                    <th>المصاريف المعتمدة</th>
                    <th>صافي العهد</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCurrencies.map((cur) => {
                    const c = custodyReport.currencyTotals[cur];
                    return (
                      <tr key={cur}>
                        <td className="font-bold text-[#0F2744]">{CURRENCY_LABELS[cur].name}</td>
                        <td className="font-mono-num font-bold">{c.custodyCount}</td>
                        <td className="font-mono-num text-amber-800">{c.openCount}</td>
                        <td className="font-mono-num text-[#1D4ED8]">{c.closedCount}</td>
                        <td className="font-mono-num font-semibold">
                          {formatMoney(c.openingAdvanceTotal, cur)}
                        </td>
                        <td className="font-mono-num">{formatMoney(c.collectedTotal, cur)}</td>
                        <td className="font-mono-num text-red-700 font-semibold">
                          {formatMoney(c.approvedExpensesTotal, cur)}
                        </td>
                        <td className="font-mono-num font-bold text-[#0F2744]">
                          {formatMoney(c.netBalanceTotal, cur)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>الإجمالي الموحد (معادل YER)</td>
                    <td className="font-mono-num font-bold">{activeCurrencies.reduce((s, c) => s + custodyReport.currencyTotals[c].custodyCount, 0)}</td>
                    <td className="font-mono-num text-amber-800">{activeCurrencies.reduce((s, c) => s + custodyReport.currencyTotals[c].openCount, 0)}</td>
                    <td className="font-mono-num text-[#1D4ED8]">{activeCurrencies.reduce((s, c) => s + custodyReport.currencyTotals[c].closedCount, 0)}</td>
                    <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(custodyReport.currencyTotals[c].openingAdvanceTotal, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(custodyReport.currencyTotals[c].collectedTotal, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num text-red-700">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(custodyReport.currencyTotals[c].approvedExpensesTotal, c, exchangeRates), 0), 'YER')}</td>
                    <td className="font-mono-num font-bold">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(custodyReport.currencyTotals[c].netBalanceTotal, c, exchangeRates), 0), 'YER')}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Expense Category Breakdown */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h3 className="font-display font-bold text-sm text-[#0F2744]">
                  تحليل بنود مصاريف الطريق
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>البند</th>
                      <th>العدد</th>
                      <th>الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {custodyReport.categoryRows.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="text-center py-4 text-slate-500">
                          لا توجد مصاريف طريق مسجلة
                        </td>
                      </tr>
                    ) : (
                      custodyReport.categoryRows.map((cat) => (
                        <tr key={`${cat.category}-${cat.currency}`}>
                          <td className="font-semibold">{cat.category}</td>
                          <td className="font-mono-num">{cat.itemCount}</td>
                          <td className="font-mono-num font-bold text-red-700">
                            {formatMoney(cat.totalAmount, cat.currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {custodyReport.categoryRows.length > 0 && (
                    <tfoot>
                      <tr>
                        <td>الإجمالي الموحد (معادل YER)</td>
                        <td className="font-mono-num">{custodyReport.categoryRows.reduce((s, r) => s + r.itemCount, 0)}</td>
                        <td className="font-mono-num text-red-700 font-bold">
                          {formatMoney(custodyReport.categoryRows.reduce((s, r) => s + convertToYer(r.totalAmount, r.currency, exchangeRates), 0), 'YER')}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Individual Custodies */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h3 className="font-display font-bold text-sm text-[#0F2744]">
                  سجل العهد خلال الفترة ({custodyReport.custodies.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>رقم العهدة</th>
                      <th>تاريخ الفتح</th>
                      <th>السائق</th>
                      <th>العهدة المسلمة</th>
                      <th>المصاريف</th>
                      <th>الصافي</th>
                      <th>الحالة</th>
                      <th>طباعة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {custodyReport.custodies.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="text-center py-6 text-slate-500">
                          لا توجد عهد ضمن الفترة المحددة.
                        </td>
                      </tr>
                    ) : (
                      custodyReport.custodies.map((c) => (
                        <tr key={c.id}>
                          <td className="font-mono-num font-bold">{c.custodyNumber}</td>
                          <td className="font-mono-num">{c.openedAt.slice(0, 10)}</td>
                          <td className="font-semibold">{c.driverName}</td>
                          <td className="font-mono-num">{formatMoney(c.openingAdvance, c.currency)}</td>
                          <td className="font-mono-num text-red-700">
                            {formatMoney(c.approvedExpenses, c.currency)}
                          </td>
                          <td className="font-mono-num font-bold">{formatMoney(c.netBalance, c.currency)}</td>
                          <td className="text-[11px]">{c.status}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'custody_sheet',
                                  title: `سند وكشف عهدة سائق — ${c.custodyNumber}`,
                                  recordId: c.id,
                                })
                              }
                              className="px-2 py-1 rounded border border-slate-300 text-[11px] font-semibold hover:bg-blue-50"
                            >
                              كشف
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {custodyReport.custodies.length > 0 && (
                    <tfoot>
                      {activeCurrencies.map((cur) => {
                        const g = custodyReport.currencyTotals[cur];
                        return (
                          <tr key={`tfoot-cst-${cur}`}>
                            <td colSpan={3}>إجمالي العهد ({cur} — {g.custodyCount})</td>
                            <td className="font-mono-num">{formatMoney(g.openingAdvanceTotal, cur)}</td>
                            <td className="font-mono-num text-red-700">{formatMoney(g.approvedExpensesTotal, cur)}</td>
                            <td className="font-mono-num">{formatMoney(g.netBalanceTotal, cur)}</td>
                            <td colSpan={2}>—</td>
                          </tr>
                        );
                      })}
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 5: HR STAFF & CONTRACTS REPORT                               */}
      {/* ===================================================================== */}
      {category === 'hr' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">الكادر النشط</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {hrReport.activeStaffCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                سائقون: {hrReport.driversCount} · موظفون: {hrReport.employeesCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">العقود السارية والمجددة</div>
              <div className="font-mono-num font-bold text-xl text-[#1D4ED8] mt-1">
                {hrReport.activeContractsCount + hrReport.renewedContractsCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                منتهية/منهية: {hrReport.expiredContractsCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">تنتهي خلال 45 يوماً</div>
              <div className="font-mono-num font-bold text-xl text-amber-800 mt-1">
                {hrReport.expiringSoonContracts.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                تبدأ بالفترة: {hrReport.contractsStartedInPeriod.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">نقص صور الهوية/الشخصية</div>
              <div
                className={`font-mono-num font-bold text-xl mt-1 ${
                  hrReport.missingDocsCount > 0 ? 'text-red-700' : 'text-[#0F2744]'
                }`}
              >
                {hrReport.missingDocsCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">التزام الرواتب الشهري</div>
              <div className="space-y-0.5 mt-1">
                {activeCurrencies.map((cur) => (
                  <div key={cur} className="font-mono-num font-bold text-sm text-[#0F2744]">
                    {formatMoney(hrReport.monthlyPayrollByCurrency[cur], cur)}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                سجل العقود السنوية للموظفين والسائقين ({hrReport.contracts.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم العقد</th>
                    <th>الموظف / السائق</th>
                    <th>الفرع</th>
                    <th>تاريخ البدء</th>
                    <th>تاريخ الانتهاء</th>
                    <th>الراتب المتفق عليه</th>
                    <th>التجديدات</th>
                    <th>الحالة</th>
                    <th>طباعة العقد</th>
                  </tr>
                </thead>
                <tbody>
                  {hrReport.contracts.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-6 text-slate-500">
                        لا توجد عقود ضمن النطاق المحدد.
                      </td>
                    </tr>
                  ) : (
                    hrReport.contracts.map((c) => (
                      <tr key={c.id}>
                        <td className="font-mono-num font-bold">{c.contractNumber}</td>
                        <td className="font-semibold">{c.staffName}</td>
                        <td>{branches.find((b) => b.id === c.branchId)?.name || '—'}</td>
                        <td className="font-mono-num">{c.startDate}</td>
                        <td className="font-mono-num font-semibold text-[#1D4ED8]">{c.endDate}</td>
                        <td className="font-mono-num font-bold">
                          {formatMoney(c.agreedSalary, c.currency)}
                        </td>
                        <td className="font-mono-num">{c.renewalCount}</td>
                        <td className="text-[11px] font-semibold">{c.status}</td>
                        <td>
                          <button
                            type="button"
                            onClick={() =>
                              setPrintRequest({
                                kind: 'employment_contract',
                                title: `عقد عمل سنوي — ${c.contractNumber}`,
                                recordId: c.id,
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-300 text-[11px] font-semibold hover:bg-blue-50"
                          >
                            طباعة
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {hrReport.contracts.length > 0 && (
                  <tfoot>
                    {activeCurrencies.map((cur) => (
                      <tr key={`tfoot-hr-${cur}`}>
                        <td colSpan={5}>إجمالي رواتب العقود المعروضة ({cur})</td>
                        <td className="font-mono-num">
                          {formatMoney(
                            hrReport.contracts.filter((c) => c.currency === cur).reduce((s, c) => s + c.agreedSalary, 0),
                            cur
                          )}
                        </td>
                        <td colSpan={3}>—</td>
                      </tr>
                    ))}
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 5B: INDIVIDUAL EMPLOYEE / DRIVER REPORT                      */}
      {/* ===================================================================== */}
      {category === 'staff_driver' && (
        <div className="space-y-4">
          {/* Directory Summary Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                دليل ومؤشرات الموظفين والسائقين ({staffDriverReport.directoryRows.length})
              </h2>
              <span className="text-[11px] text-slate-500">
                اضغط «عرض التقرير التفصيلي» لأي موظف أو سائق لفتح ملفه المالي والإداري الكامل
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>الكود</th>
                    <th>الاسم والصفة</th>
                    <th>الفرع</th>
                    <th>العقد / الراتب</th>
                    <th>الرحلات</th>
                    <th>العهد</th>
                    <th>مصاريف الطريق</th>
                    <th>المخالفات / الخصم</th>
                    <th>تقرير تفصيلي</th>
                  </tr>
                </thead>
                <tbody>
                  {staffDriverReport.directoryRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-6 text-slate-500">
                        لا يوجد موظفون أو سائقون مسجلون في النطاق المحدد.
                      </td>
                    </tr>
                  ) : (
                    staffDriverReport.directoryRows.map((r) => {
                      const isPicked = selectedStaffId === r.member.id;
                      return (
                        <tr key={r.member.id} className={isPicked ? 'bg-blue-50/70' : ''}>
                          <td className="font-mono-num font-bold text-[#0F2744]">{r.member.employeeCode}</td>
                          <td>
                            <div className="font-bold text-slate-900">{r.member.fullName}</div>
                            <div className="text-[11px] text-slate-500">
                              {r.member.category} · {r.member.jobTitle}
                            </div>
                          </td>
                          <td>{r.branchName}</td>
                          <td className="font-mono-num text-xs">
                            <div className="font-bold">
                              {formatMoney(r.activeContract?.agreedSalary ?? r.member.monthlySalary, r.member.currency)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {r.activeContract ? `${r.activeContract.status} · ${r.activeContract.endDate}` : 'بدون عقد'}
                            </div>
                          </td>
                          <td className="font-mono-num font-bold text-[#1D4ED8]">{r.tripsCount}</td>
                          <td className="font-mono-num">{r.custodiesCount}</td>
                          <td className="font-mono-num text-xs">
                            {activeCurrencies
                              .filter((cur) => r.roadExpensesByCur[cur] > 0)
                              .map((cur) => formatMoney(r.roadExpensesByCur[cur], cur))
                              .join(' · ') || '—'}
                          </td>
                          <td className="font-mono-num text-xs">
                            <div className="font-bold">{r.violationsCount}</div>
                            <div className="text-red-700">
                              {activeCurrencies
                                .filter((cur) => r.approvedPenaltiesByCur[cur] > 0)
                                .map((cur) => formatMoney(r.approvedPenaltiesByCur[cur], cur))
                                .join(' · ') || '—'}
                            </div>
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => setSelectedStaffId(r.member.id)}
                              className={`px-2.5 py-1 rounded border text-[11px] font-semibold whitespace-nowrap ${
                                isPicked
                                  ? 'bg-[#0F2744] text-white border-[#0F2744]'
                                  : 'bg-white text-[#0F2744] border-slate-300 hover:bg-blue-50'
                              }`}
                            >
                              {isPicked ? 'محدد حالياً' : 'عرض التقرير التفصيلي'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {staffDriverReport.directoryRows.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={4}>الإجمالي العام ({staffDriverReport.directoryRows.length} كادر)</td>
                      <td className="font-mono-num">
                        {staffDriverReport.directoryRows.reduce((s, r) => s + r.tripsCount, 0)}
                      </td>
                      <td className="font-mono-num">
                        {staffDriverReport.directoryRows.reduce((s, r) => s + r.custodiesCount, 0)}
                      </td>
                      <td className="font-mono-num">
                        {activeCurrencies
                          .map((c) =>
                            formatMoney(
                              staffDriverReport.directoryRows.reduce((s, r) => s + r.roadExpensesByCur[c], 0),
                              c
                            )
                          )
                          .join(' | ')}
                      </td>
                      <td className="font-mono-num text-red-700">
                        {staffDriverReport.directoryRows.reduce((s, r) => s + r.violationsCount, 0)} مخالفة
                      </td>
                      <td>—</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Individual Staff/Driver Dossier */}
          {staffDriverReport.selectedMember && (
            <div className="bg-white border border-[#1D4ED8]/40 rounded-lg p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-3">
                  {staffDriverReport.selectedMember.photoDataUrl && (
                    <img
                      src={staffDriverReport.selectedMember.photoDataUrl}
                      alt={staffDriverReport.selectedMember.fullName}
                      className="w-14 h-14 object-cover rounded border border-slate-300 shrink-0"
                    />
                  )}
                  <div>
                    <h3 className="font-display font-bold text-base text-[#0F2744]">
                      الملف الشامل: {staffDriverReport.selectedMember.fullName} (
                      {staffDriverReport.selectedMember.employeeCode})
                    </h3>
                    <p className="text-xs text-slate-600">
                      {staffDriverReport.selectedMember.category} · {staffDriverReport.selectedMember.jobTitle} · الفرع:{' '}
                      {staffDriverReport.branchName} · الهاتف:{' '}
                      <span className="font-mono-num">{staffDriverReport.selectedMember.phone}</span>
                    </p>
                  </div>
                </div>
                {canExport && (
                  <button
                    type="button"
                    onClick={() =>
                      setPrintRequest({
                        kind: 'staff_driver_report',
                        title: `التقرير الشامل للموظف/السائق — ${staffDriverReport.selectedMember!.fullName}`,
                        selectedStaffId: staffDriverReport.selectedMember!.id,
                        startDate: period.startDate,
                        endDate: period.endDate,
                        branchScopeId: effectiveBranchScope,
                      })
                    }
                    className="px-3.5 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة تقرير الموظف / PDF</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="border border-slate-200 rounded p-2.5 bg-slate-50">
                  <div className="text-[11px] text-slate-500">الرحلات المنفذة</div>
                  <div className="font-mono-num font-bold text-lg text-[#0F2744]">
                    {staffDriverReport.trips.length}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono-num">
                    ركاب: {staffDriverReport.passengersCountOnTrips} · طرود: {staffDriverReport.parcelsCountOnTrips}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-2.5 bg-slate-50">
                  <div className="text-[11px] text-slate-500">العهد المستلمة</div>
                  <div className="font-mono-num font-bold text-lg text-[#1D4ED8]">
                    {staffDriverReport.custodies.length}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-2.5 bg-slate-50">
                  <div className="text-[11px] text-slate-500">المخالفات والجزاءات</div>
                  <div className="font-mono-num font-bold text-lg text-red-700">
                    {staffDriverReport.violations.length}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-2.5 bg-slate-50">
                  <div className="text-[11px] text-slate-500">التسويات والقيود المنفذة</div>
                  <div className="font-mono-num font-bold text-lg text-[#0F2744]">
                    {staffDriverReport.settlementsHandled.length + staffDriverReport.handledAccountingEntries.length}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-2.5 bg-slate-50">
                  <div className="text-[11px] text-slate-500">الراتب الأساسي</div>
                  <div className="font-mono-num font-bold text-sm text-[#0F2744] mt-1">
                    {formatMoney(
                      staffDriverReport.activeContract?.agreedSalary ??
                        staffDriverReport.selectedMember.monthlySalary,
                      staffDriverReport.selectedMember.currency
                    )}
                  </div>
                </div>
                <div className="border border-blue-200 rounded p-2.5 bg-blue-50/70">
                  <div className="text-[11px] text-[#0F2744] font-semibold">الصافي التقديري بعد الخصم</div>
                  <div className="font-mono-num font-bold text-sm text-[#1D4ED8] mt-1">
                    {formatMoney(
                      staffDriverReport.estimatedNetMonthlySalary,
                      staffDriverReport.selectedMember.currency
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <h4 className="font-display font-bold text-xs text-[#0F2744] mb-2">
                    الرحلات المسندة ({staffDriverReport.trips.length})
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>رقم الرحلة</th>
                          <th>التاريخ</th>
                          <th>خط السير</th>
                          <th>الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {staffDriverReport.trips.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="text-center py-4 text-slate-500">
                              لا توجد رحلات في هذه الفترة
                            </td>
                          </tr>
                        ) : (
                          staffDriverReport.trips.map((t) => (
                            <tr key={t.id}>
                              <td className="font-mono-num font-bold">{t.tripNumber}</td>
                              <td className="font-mono-num">{t.departureDate}</td>
                              <td>{t.routeLabel}</td>
                              <td>{t.status}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={2}>إجمالي: {staffDriverReport.trips.length} رحلة</td>
                          <td colSpan={2} className="font-mono-num">
                            إيراد التذاكر:{' '}
                            {activeCurrencies
                              .map((c) => formatMoney(staffDriverReport.financialTotalsByCurrency[c].tripsTicketRevenue, c))
                              .join(' · ')}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                <div>
                  <h4 className="font-display font-bold text-xs text-[#0F2744] mb-2">
                    المخالفات والجزاءات المسجلة ({staffDriverReport.violations.length})
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>الرقم</th>
                          <th>التاريخ</th>
                          <th>المخالفة</th>
                          <th>الخصم</th>
                          <th>الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {staffDriverReport.violations.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="text-center py-4 text-slate-500">
                              لا توجد مخالفات مسجلة
                            </td>
                          </tr>
                        ) : (
                          staffDriverReport.violations.map((v) => (
                            <tr key={v.id}>
                              <td className="font-mono-num font-bold">{v.violationNumber}</td>
                              <td className="font-mono-num">{v.date}</td>
                              <td>{v.title}</td>
                              <td className="font-mono-num text-red-700 font-bold">
                                {v.penaltyAmount > 0 ? formatMoney(v.penaltyAmount, v.currency) : '—'}
                              </td>
                              <td>{v.status}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={3}>الخصومات المعتمدة:</td>
                          <td colSpan={2} className="font-mono-num text-red-700">
                            {activeCurrencies
                              .map((c) => formatMoney(staffDriverReport.financialTotalsByCurrency[c].approvedPenalties, c))
                              .join(' · ')}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 5B-2: BONUSES & MONTHLY PAYROLLS REPORT                      */}
      {/* ===================================================================== */}
      {category === 'bonuses_payroll' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">عدد المكافآت والحوافز بالفترة</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {bonusesPayrollReport.bonuses.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">كشوف المرتبات المعتمدة/المسجلة</div>
              <div className="font-mono-num font-bold text-xl text-[#1D4ED8] mt-1">
                {bonusesPayrollReport.payrolls.length}
              </div>
            </div>
            {activeCurrencies.slice(0, 2).map((cur) => {
              const t = bonusesPayrollReport.currencyTotals[cur];
              return (
                <div key={cur} className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    صافي المرتبات والمكافآت ({CURRENCY_LABELS[cur].short})
                  </div>
                  <div className="font-mono-num font-bold text-lg text-[#0F2744] mt-1">
                    {formatMoney(t.payrollNetTotal + t.bonusesApprovedOrPaid, cur)}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono-num">
                    رواتب: {formatNumber(t.payrollNetTotal)} · مكافآت: {formatNumber(t.bonusesApprovedOrPaid)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Payroll Sheets Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                كشوفات المرتبات الشهرية ({bonusesPayrollReport.payrolls.length})
              </h2>
              {canExport && bonusesPayrollReport.payrolls.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPrintRequest({
                      kind: 'batch_print',
                      batchPrintType: 'payrolls',
                      title: `طباعة كافة كشوف المرتبات (${bonusesPayrollReport.payrolls.length})`,
                      recordIds: bonusesPayrollReport.payrolls.map((p) => p.id),
                    })
                  }
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-blue-50 text-[11px] font-semibold text-[#0F2744] inline-flex items-center gap-1"
                >
                  <Printer className="w-3 h-3" />
                  <span>طباعة كل الكشوف</span>
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم الكشف</th>
                    <th>الشهر</th>
                    <th>العنوان والفرع</th>
                    <th>عدد الموظفين</th>
                    <th>الإجمالي المستحق</th>
                    <th>الخصومات</th>
                    <th>الصافي</th>
                    <th>الحالة</th>
                    <th>طباعة</th>
                  </tr>
                </thead>
                <tbody>
                  {bonusesPayrollReport.payrolls.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-5 text-slate-500">
                        لا توجد كشوفات مرتبات مسجلة ضمن الفترة المحددة.
                      </td>
                    </tr>
                  ) : (
                    bonusesPayrollReport.payrolls.map((sheet) => {
                      const curs = Array.from(new Set(sheet.lines.map((l) => l.currency)));
                      const grossTxt = curs
                        .map((c) =>
                          formatMoney(
                            sheet.lines
                              .filter((l) => l.currency === c)
                              .reduce((s, l) => s + l.baseSalary + l.approvedBonuses + l.overtimeOrAllowance, 0),
                            c
                          )
                        )
                        .join(' · ');
                      const dedTxt = curs
                        .map((c) =>
                          formatMoney(
                            sheet.lines
                              .filter((l) => l.currency === c)
                              .reduce((s, l) => s + l.approvedPenalties + l.advancesOrOtherDeductions, 0),
                            c
                          )
                        )
                        .join(' · ');
                      const netTxt = curs
                        .map((c) =>
                          formatMoney(
                            sheet.lines.filter((l) => l.currency === c).reduce((s, l) => s + l.netSalary, 0),
                            c
                          )
                        )
                        .join(' · ');
                      return (
                        <tr key={sheet.id}>
                          <td className="font-mono-num font-bold text-[#0F2744]">{sheet.payrollNumber}</td>
                          <td className="font-mono-num">{sheet.month}</td>
                          <td>
                            <div className="font-semibold">{sheet.title}</div>
                            <div className="text-[10px] text-slate-500">
                              {sheet.branchScopeId === 'ALL' ? 'كافة الفروع' : branches.find((b) => b.id === sheet.branchScopeId)?.name || sheet.branchScopeId}
                            </div>
                          </td>
                          <td className="font-mono-num">{sheet.lines.length}</td>
                          <td className="font-mono-num">{grossTxt || '—'}</td>
                          <td className="font-mono-num text-red-700">{dedTxt || '—'}</td>
                          <td className="font-mono-num font-bold text-[#1D4ED8]">{netTxt || '—'}</td>
                          <td className="text-xs font-semibold">{sheet.status}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'payroll_sheet',
                                  title: `كشف مرتبات ${sheet.month} — ${sheet.payrollNumber}`,
                                  recordId: sheet.id,
                                })
                              }
                              className="px-2 py-1 rounded border border-slate-300 text-[11px] font-semibold hover:bg-blue-50"
                            >
                              طباعة الكشف
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bonuses Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                سجل المكافآت والحوافز ({bonusesPayrollReport.bonuses.length})
              </h2>
              {canExport && bonusesPayrollReport.bonuses.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPrintRequest({
                      kind: 'batch_print',
                      batchPrintType: 'bonuses',
                      title: `طباعة سندات المكافآت (${bonusesPayrollReport.bonuses.length})`,
                      recordIds: bonusesPayrollReport.bonuses.map((b) => b.id),
                    })
                  }
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-blue-50 text-[11px] font-semibold text-[#0F2744] inline-flex items-center gap-1"
                >
                  <Printer className="w-3 h-3" />
                  <span>طباعة كل السندات</span>
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم المكافأة</th>
                    <th>التاريخ / الشهر</th>
                    <th>الموظف / السائق</th>
                    <th>الفرع</th>
                    <th>النوع والسبب</th>
                    <th>المبلغ</th>
                    <th>آلية الصرف</th>
                    <th>الحالة</th>
                    <th>طباعة</th>
                  </tr>
                </thead>
                <tbody>
                  {bonusesPayrollReport.bonuses.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-5 text-slate-500">
                        لا توجد مكافآت مسجلة ضمن الفترة المحددة.
                      </td>
                    </tr>
                  ) : (
                    bonusesPayrollReport.bonuses.map((b) => (
                      <tr key={b.id}>
                        <td className="font-mono-num font-bold text-[#0F2744]">{b.bonusNumber}</td>
                        <td className="font-mono-num text-xs">
                          {b.date} · {b.month}
                        </td>
                        <td className="font-semibold">{b.staffName}</td>
                        <td>{branches.find((br) => br.id === b.branchId)?.name || '—'}</td>
                        <td>
                          <div className="font-semibold">{b.bonusType}</div>
                          <div className="text-[10px] text-slate-500">{b.reason}</div>
                        </td>
                        <td className="font-mono-num font-bold text-emerald-700">
                          {formatMoney(b.amount, b.currency)}
                        </td>
                        <td className="text-xs">{b.disbursementMode}</td>
                        <td className="text-xs font-semibold">{b.status}</td>
                        <td>
                          <button
                            type="button"
                            onClick={() =>
                              setPrintRequest({
                                kind: 'bonus_voucher',
                                title: `قرار وسند مكافأة رقم ${b.bonusNumber}`,
                                recordId: b.id,
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-300 text-[11px] font-semibold hover:bg-blue-50"
                          >
                            سند
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 5B-3: CUSTOMER & EMPLOYEE ACCOUNT STATEMENTS                 */}
      {/* ===================================================================== */}
      {category === 'account_statements' && (
        <div className="space-y-4">
          {statementMode === 'customer' ? (
            customerStatement ? (
              <>
                <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-sm text-[#0F2744]">
                      كشف حساب العميل: {customerStatement.customerName}
                    </h2>
                    <p className="text-xs text-slate-600 font-mono-num mt-0.5">
                      الهاتف: {customerStatement.phone || 'غير مسجل'} · الفترة: من {customerStatement.startDate} إلى{' '}
                      {customerStatement.endDate} · الحركات: {customerStatement.transactions.length}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeCurrencies
                      .filter(
                        (cur) =>
                          customerStatement.totalsByCurrency[cur].debit > 0 ||
                          customerStatement.totalsByCurrency[cur].credit > 0
                      )
                      .map((cur) => {
                        const t = customerStatement.totalsByCurrency[cur];
                        return (
                          <div key={cur} className="border border-slate-200 rounded px-3 py-1.5 bg-slate-50 text-xs">
                            <span className="font-bold text-[#0F2744]">{cur}: </span>
                            <span className="font-mono-num">
                              عليه {formatNumber(t.debit)} | له {formatNumber(t.credit)} | المتبقي{' '}
                              <strong className={t.closingBalance > 0 ? 'text-red-700' : 'text-emerald-700'}>
                                {formatMoney(t.closingBalance, cur)}
                              </strong>
                            </span>
                          </div>
                        );
                      })}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th>المصدر</th>
                          <th>المرجع / السند</th>
                          <th>الفرع</th>
                          <th>البيان</th>
                          <th>عليه (مدين)</th>
                          <th>له (مدفوع/خصم)</th>
                          <th>الرصيد التراكمي</th>
                          <th>العملة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {customerStatement.transactions.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="text-center py-6 text-slate-500">
                              لا توجد حركات مسجلة لهذا العميل خلال الفترة المحددة.
                            </td>
                          </tr>
                        ) : (
                          customerStatement.transactions.map((tr) => (
                            <tr key={tr.id}>
                              <td className="font-mono-num">{tr.date}</td>
                              <td className="text-xs font-semibold">{tr.source}</td>
                              <td className="font-mono-num text-xs">
                                {tr.reference}
                                {tr.voucherNumber ? ` (${tr.voucherNumber})` : ''}
                              </td>
                              <td className="text-xs">{tr.branchName}</td>
                              <td className="text-xs">{tr.description}</td>
                              <td className="font-mono-num text-red-700">
                                {tr.debit > 0 ? formatNumber(tr.debit) : '—'}
                              </td>
                              <td className="font-mono-num text-emerald-700">
                                {tr.credit > 0 ? formatNumber(tr.credit) : '—'}
                              </td>
                              <td className="font-mono-num font-bold text-[#0F2744]">
                                {formatMoney(tr.runningBalance, tr.currency)}
                              </td>
                              <td className="font-mono-num font-bold">{tr.currency}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
                لا توجد حركات عملاء مسجلة بعد في النظام.
              </div>
            )
          ) : employeeStatement?.member ? (
            <>
              <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-sm text-[#0F2744]">
                    كشف حساب الموظف/السائق: {employeeStatement.member.fullName}
                  </h2>
                  <p className="text-xs text-slate-600 font-mono-num mt-0.5">
                    الكود: {employeeStatement.member.employeeCode} · الصفة: {employeeStatement.member.category} · الفرع:{' '}
                    {employeeStatement.branchName} · الحركات: {employeeStatement.transactions.length}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeCurrencies
                    .filter(
                      (cur) =>
                        employeeStatement.totalsByCurrency[cur].debit > 0 ||
                        employeeStatement.totalsByCurrency[cur].credit > 0
                    )
                    .map((cur) => {
                      const t = employeeStatement.totalsByCurrency[cur];
                      return (
                        <div key={cur} className="border border-slate-200 rounded px-3 py-1.5 bg-slate-50 text-xs">
                          <span className="font-bold text-[#0F2744]">{cur}: </span>
                          <span className="font-mono-num">
                            له {formatNumber(t.credit)} | عليه {formatNumber(t.debit)} | الصافي{' '}
                            <strong className={t.closingBalance >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                              {formatMoney(t.closingBalance, cur)}
                            </strong>
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>التاريخ</th>
                        <th>المصدر</th>
                        <th>المرجع / السند</th>
                        <th>الفرع</th>
                        <th>البيان</th>
                        <th>عليه (عهدة/صرف/خصم)</th>
                        <th>له (استحقاق)</th>
                        <th>الرصيد التراكمي</th>
                        <th>العملة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employeeStatement.transactions.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="text-center py-6 text-slate-500">
                            لا توجد حركات مالية مسجلة لهذا الموظف أو السائق في الفترة المحددة.
                          </td>
                        </tr>
                      ) : (
                        employeeStatement.transactions.map((tr) => (
                          <tr key={tr.id}>
                            <td className="font-mono-num">{tr.date}</td>
                            <td className="text-xs font-semibold">{tr.source}</td>
                            <td className="font-mono-num text-xs">
                              {tr.reference}
                              {tr.voucherNumber ? ` (${tr.voucherNumber})` : ''}
                            </td>
                            <td className="text-xs">{tr.branchName}</td>
                            <td className="text-xs">{tr.description}</td>
                            <td className="font-mono-num text-red-700">
                              {tr.debit > 0 ? formatNumber(tr.debit) : '—'}
                            </td>
                            <td className="font-mono-num text-emerald-700">
                              {tr.credit > 0 ? formatNumber(tr.credit) : '—'}
                            </td>
                            <td className="font-mono-num font-bold text-[#0F2744]">
                              {formatMoney(tr.runningBalance, tr.currency)}
                            </td>
                            <td className="font-mono-num font-bold">{tr.currency}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
              يرجى إضافة موظف أو سائق لعرض كشف حسابه.
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 5C: VIOLATIONS & PENALTIES REPORT                            */}
      {/* ===================================================================== */}
      {category === 'violations' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">إجمالي المخالفات بالفترة</div>
              <div className="font-mono-num font-bold text-xl text-[#0F2744] mt-1">
                {violationsReport.violations.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                معتمدة: {violationsReport.byStatus['معتمدة ومخصومة']}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">قيد المراجعة / مرصودة</div>
              <div className="font-mono-num font-bold text-xl text-amber-800 mt-1">
                {violationsReport.byStatus['مرصودة'] + violationsReport.byStatus['قيد المراجعة']}
              </div>
            </div>
            {activeCurrencies.slice(0, 2).map((cur) => (
              <div key={cur} className="bg-white border border-slate-200 rounded-lg p-3.5">
                <div className="text-[11px] font-semibold text-slate-500">
                  الخصومات المعتمدة ({CURRENCY_LABELS[cur].name})
                </div>
                <div className="font-mono-num font-bold text-lg text-red-700 mt-1">
                  {formatMoney(violationsReport.currencyTotals[cur].approvedPenalty, cur)}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                كشف المخالفات والجزاءات خلال الفترة ({violationsReport.violations.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم المخالفة</th>
                    <th>التاريخ</th>
                    <th>المخالف</th>
                    <th>الفرع</th>
                    <th>التصنيف والعنوان</th>
                    <th>الجزاء</th>
                    <th>الغرامة</th>
                    <th>الحالة</th>
                    <th>قرار</th>
                  </tr>
                </thead>
                <tbody>
                  {violationsReport.violations.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-6 text-slate-500">
                        لا توجد مخالفات مسجلة في الفترة والنطاق المحددين.
                      </td>
                    </tr>
                  ) : (
                    violationsReport.violations.map((v) => (
                      <tr key={v.id}>
                        <td className="font-mono-num font-bold">{v.violationNumber}</td>
                        <td className="font-mono-num">{v.date}</td>
                        <td className="font-semibold">{v.staffName}</td>
                        <td>{branches.find((b) => b.id === v.branchId)?.name || '—'}</td>
                        <td>
                          <div className="font-semibold">{v.title}</div>
                          <div className="text-[10px] text-slate-500">{v.category}</div>
                        </td>
                        <td>{v.severity}</td>
                        <td className="font-mono-num font-bold text-red-700">
                          {v.penaltyAmount > 0 ? formatMoney(v.penaltyAmount, v.currency) : '—'}
                        </td>
                        <td className="text-xs font-semibold">{v.status}</td>
                        <td>
                          <button
                            type="button"
                            onClick={() =>
                              setPrintRequest({
                                kind: 'violation_notice',
                                title: `محضر وقرار مخالفة رقم ${v.violationNumber}`,
                                recordId: v.id,
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-300 text-[11px] font-semibold hover:bg-blue-50"
                          >
                            طباعة القرار
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {violationsReport.violations.length > 0 && (
                  <tfoot>
                    {activeCurrencies.map((cur) => {
                      const c = violationsReport.currencyTotals[cur];
                      return (
                        <tr key={`tfoot-vio-${cur}`}>
                          <td colSpan={6}>
                            إجمالي المخالفات ({cur} — {c.count} مخالفة | معتمدة: {c.approvedCount})
                          </td>
                          <td className="font-mono-num text-red-700">{formatMoney(c.approvedPenalty, cur)}</td>
                          <td colSpan={2} className="font-mono-num">
                            المرصود: {formatMoney(c.totalPenalty, cur)}
                          </td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CATEGORY 6: FINANCIAL ACCOUNTING REPORTS                              */}
      {/* ===================================================================== */}
      {category === 'accounting' && (
        <div className="space-y-4">
          {/* Sub-report Tabs */}
          <div className="bg-white border border-slate-200 rounded-lg p-2 flex flex-wrap gap-1.5">
            {ACCOUNTING_SUB_REPORTS.map((sub) => {
              const active = accountingSubReport === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setAccountingSubReport(sub.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#1D4ED8] text-white'
                      : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border border-slate-200'
                  }`}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>

          {/* 6A. Income Statement */}
          {accountingSubReport === 'income_statement' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    إجمالي الإيرادات (معادل يمنى)
                  </div>
                  <div className="font-mono-num font-bold text-lg text-[#1D4ED8] mt-1">
                    {formatMoney(accountingReports.incomeStatement.consolidatedTotalRevenueYer, 'YER')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    إجمالي المصروفات (معادل يمني)
                  </div>
                  <div className="font-mono-num font-bold text-lg text-red-700 mt-1">
                    {formatMoney(accountingReports.incomeStatement.consolidatedTotalExpensesYer, 'YER')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    صافي الربح التشغيلي الموحد
                  </div>
                  <div
                    className={`font-mono-num font-bold text-lg mt-1 ${
                      accountingReports.incomeStatement.consolidatedNetIncomeYer < 0
                        ? 'text-red-700'
                        : 'text-[#0F2744]'
                    }`}
                  >
                    {formatMoney(accountingReports.incomeStatement.consolidatedNetIncomeYer, 'YER')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">هامش الربح التشغيلي</div>
                  <div className="font-mono-num font-bold text-lg text-[#0F2744] mt-1">
                    {accountingReports.incomeStatement.consolidatedMarginPct}%
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 font-mono-num">
                    صرف قديم: SAR={exchangeRates.SAR} · USD={exchangeRates.USD}
                    {exchangeRates.newPerOldRate ? ` · 1 قديم=${exchangeRates.newPerOldRate} جديد` : ''}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h2 className="font-display font-bold text-sm text-[#0F2744]">
                    قائمة الدخل والأرباح والخسائر حسب العملة ({period.labelAr})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>البيان المالي</th>
                        {activeCurrencies.map((cur) => (
                          <th key={cur}>{CURRENCY_LABELS[cur].name} ({cur})</th>
                        ))}
                        <th>المعادل الموحد (YER)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="font-semibold">إيرادات مبيعات التذاكر والركاب</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(accountingReports.incomeStatement.byCurrency[cur].ticketSalesRevenue, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s + convertToYer(accountingReports.incomeStatement.byCurrency[c].ticketSalesRevenue, c, exchangeRates),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">إيرادات أجور شحن الطرود</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(accountingReports.incomeStatement.byCurrency[cur].parcelShippingRevenue, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s + convertToYer(accountingReports.incomeStatement.byCurrency[c].parcelShippingRevenue, c, exchangeRates),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">مقبوضات وإيرادات تشغيلية أخرى</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(accountingReports.incomeStatement.byCurrency[cur].otherOperatingRevenue, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s + convertToYer(accountingReports.incomeStatement.byCurrency[c].otherOperatingRevenue, c, exchangeRates),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr className="bg-blue-50/70">
                        <td className="font-bold text-[#0F2744]">إجمالي الإيرادات التشغيلية</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num font-bold text-[#1D4ED8]">
                            {formatMoney(accountingReports.incomeStatement.byCurrency[cur].totalRevenue, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-bold text-[#1D4ED8]">
                          {formatMoney(accountingReports.incomeStatement.consolidatedTotalRevenueYer, 'YER')}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">(-) مصروفات الفروع (سندات الصرف)</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num text-red-700">
                            {formatMoney(accountingReports.incomeStatement.byCurrency[cur].branchExpenseVouchers, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num text-red-700">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s + convertToYer(accountingReports.incomeStatement.byCurrency[c].branchExpenseVouchers, c, exchangeRates),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">(-) مصاريف الطريق المعتمدة من العهد</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num text-red-700">
                            {formatMoney(accountingReports.incomeStatement.byCurrency[cur].driverRoadExpenses, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num text-red-700">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s + convertToYer(accountingReports.incomeStatement.byCurrency[c].driverRoadExpenses, c, exchangeRates),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr className="bg-slate-100">
                        <td className="font-bold text-[#0F2744]">(=) صافي الربح / الخسارة التشغيلية</td>
                        {activeCurrencies.map((cur) => {
                          const r = accountingReports.incomeStatement.byCurrency[cur];
                          return (
                            <td
                              key={cur}
                              className={`font-mono-num font-bold ${
                                r.netOperatingIncome < 0 ? 'text-red-700' : 'text-[#0F2744]'
                              }`}
                            >
                              {formatMoney(r.netOperatingIncome, cur)} ({r.profitMarginPct}%)
                            </td>
                          );
                        })}
                        <td
                          className={`font-mono-num font-bold ${
                            accountingReports.incomeStatement.consolidatedNetIncomeYer < 0
                              ? 'text-red-700'
                              : 'text-[#0F2744]'
                          }`}
                        >
                          {formatMoney(accountingReports.incomeStatement.consolidatedNetIncomeYer, 'YER')} (
                          {accountingReports.incomeStatement.consolidatedMarginPct}%)
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h2 className="font-display font-bold text-sm text-[#0F2744]">
                    تحليل المصروفات حسب التصنيف ({accountingReports.incomeStatement.expensesByCategory.length} تصنيف)
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>تصنيف المصروف</th>
                        <th>عدد السندات / البنود</th>
                        {activeCurrencies.map((cur) => (
                          <th key={cur}>{CURRENCY_LABELS[cur].name} ({cur})</th>
                        ))}
                        <th>المعادل الموحد (YER)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {accountingReports.incomeStatement.expensesByCategory.length === 0 ? (
                        <tr>
                          <td colSpan={activeCurrencies.length + 3} className="text-center py-5 text-slate-500">
                            لا توجد مصروفات مصنفة مسجلة ضمن الفترة المحددة.
                          </td>
                        </tr>
                      ) : (
                        accountingReports.incomeStatement.expensesByCategory.map((row) => (
                          <tr key={row.category}>
                            <td className="font-semibold text-[#0F2744]">{row.category}</td>
                            <td className="font-mono-num">{row.count}</td>
                            {activeCurrencies.map((cur) => (
                              <td key={cur} className="font-mono-num text-red-700">
                                {formatMoney(row.byCurrency[cur], cur)}
                              </td>
                            ))}
                            <td className="font-mono-num font-bold text-red-700">
                              {formatMoney(row.consolidatedYer, 'YER')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {accountingReports.incomeStatement.expensesByCategory.length > 0 && (
                      <tfoot>
                        <tr>
                          <td>إجمالي المصروفات المصنفة</td>
                          <td className="font-mono-num">
                            {accountingReports.incomeStatement.expensesByCategory.reduce((s, r) => s + r.count, 0)}
                          </td>
                          {activeCurrencies.map((cur) => (
                            <td key={cur} className="font-mono-num text-red-700">
                              {formatMoney(
                                accountingReports.incomeStatement.expensesByCategory.reduce(
                                  (s, r) => s + r.byCurrency[cur],
                                  0
                                ),
                                cur
                              )}
                            </td>
                          ))}
                          <td className="font-mono-num font-bold text-red-700">
                            {formatMoney(accountingReports.incomeStatement.consolidatedTotalExpensesYer, 'YER')}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6A-2. Balance Sheet (قائمة المركز المالي / الميزانية العمومية) */}
          {accountingSubReport === 'balance_sheet' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">إجمالي الأصول (YER)</div>
                  <div className="font-mono-num font-bold text-lg text-[#0F2744] mt-1">
                    {formatMoney(accountingReports.balanceSheet.consolidatedAssetsYer, 'YER')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">إجمالي الالتزامات (YER)</div>
                  <div className="font-mono-num font-bold text-lg text-amber-800 mt-1">
                    {formatMoney(accountingReports.balanceSheet.consolidatedLiabilitiesYer, 'YER')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">إجمالي حقوق الملكية (YER)</div>
                  <div className="font-mono-num font-bold text-lg text-[#1D4ED8] mt-1">
                    {formatMoney(accountingReports.balanceSheet.consolidatedEquityYer, 'YER')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">تاريخ المركز المالي</div>
                  <div className="font-mono-num font-bold text-base text-[#0F2744] mt-1">
                    {accountingReports.balanceSheet.asOfDate}
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                    ميزانية متوازنة (الأصول = الالتزامات + الملكية)
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h2 className="font-display font-bold text-sm text-[#0F2744]">
                    قائمة المركز المالي (الميزانية العمومية) كما في {accountingReports.balanceSheet.asOfDate}
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>البند المالي</th>
                        {activeCurrencies.map((cur) => (
                          <th key={cur}>{CURRENCY_LABELS[cur].name} ({cur})</th>
                        ))}
                        <th>المعادل الموحد (YER)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="bg-slate-50/80">
                        <td colSpan={activeCurrencies.length + 2} className="font-bold text-[#0F2744]">
                          أولاً: الأصول (Assets)
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">النقدية بالصناديق والعهد النقدية الصافية</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].cashAndBoxesNet, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s +
                                convertToYer(
                                  accountingReports.balanceSheet.byCurrency[c].cashAndBoxesNet,
                                  c,
                                  exchangeRates
                                ),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">أرصدة البنوك وشركات الصرافة والتحويلات</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].bankAndTransferBalances, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s +
                                convertToYer(
                                  accountingReports.balanceSheet.byCurrency[c].bankAndTransferBalances,
                                  c,
                                  exchangeRates
                                ),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">عهد السائقين المفتوحة (ذمم مدينة قيد الإقفال)</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].openCustodyAdvances, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s +
                                convertToYer(
                                  accountingReports.balanceSheet.byCurrency[c].openCustodyAdvances,
                                  c,
                                  exchangeRates
                                ),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">ذمم العملاء والمتبقي غير المحصل (تذاكر وطرود)</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].customerReceivables, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s +
                                convertToYer(
                                  accountingReports.balanceSheet.byCurrency[c].customerReceivables,
                                  c,
                                  exchangeRates
                                ),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr className="bg-blue-50/70">
                        <td className="font-bold text-[#0F2744]">إجمالي الأصول</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num font-bold text-[#1D4ED8]">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].totalAssets, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-bold text-[#1D4ED8]">
                          {formatMoney(accountingReports.balanceSheet.consolidatedAssetsYer, 'YER')}
                        </td>
                      </tr>

                      <tr className="bg-slate-50/80">
                        <td colSpan={activeCurrencies.length + 2} className="font-bold text-[#0F2744]">
                          ثانياً: الالتزامات (Liabilities)
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">مستحقات السائقين المفتوحة (تجاوزات عهد)</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num text-amber-800">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].driverPayables, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num text-amber-800">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s +
                                convertToYer(
                                  accountingReports.balanceSheet.byCurrency[c].driverPayables,
                                  c,
                                  exchangeRates
                                ),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">مستحقات قيم بضائع الدفع عند الاستلام (COD)</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num text-amber-800">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].codGoodsPayables, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num text-amber-800">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s +
                                convertToYer(
                                  accountingReports.balanceSheet.byCurrency[c].codGoodsPayables,
                                  c,
                                  exchangeRates
                                ),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr className="bg-amber-50/60">
                        <td className="font-bold text-[#0F2744]">إجمالي الالتزامات</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num font-bold text-amber-900">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].totalLiabilities, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-bold text-amber-900">
                          {formatMoney(accountingReports.balanceSheet.consolidatedLiabilitiesYer, 'YER')}
                        </td>
                      </tr>

                      <tr className="bg-slate-50/80">
                        <td colSpan={activeCurrencies.length + 2} className="font-bold text-[#0F2744]">
                          ثالثاً: حقوق الملكية (Equity)
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">صافي الدخل التراكمي للأعمال حتى التاريخ</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].cumulativeNetIncome, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s +
                                convertToYer(
                                  accountingReports.balanceSheet.byCurrency[c].cumulativeNetIncome,
                                  c,
                                  exchangeRates
                                ),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className="font-semibold">رأس المال والأرصدة الافتتاحية واحتياطي التوازن</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num">
                            {formatMoney(
                              accountingReports.balanceSheet.byCurrency[cur].capitalAndBalancingReserve,
                              cur
                            )}
                          </td>
                        ))}
                        <td className="font-mono-num font-semibold">
                          {formatMoney(
                            activeCurrencies.reduce(
                              (s, c) =>
                                s +
                                convertToYer(
                                  accountingReports.balanceSheet.byCurrency[c].capitalAndBalancingReserve,
                                  c,
                                  exchangeRates
                                ),
                              0
                            ),
                            'YER'
                          )}
                        </td>
                      </tr>
                      <tr className="bg-slate-100">
                        <td className="font-bold text-[#0F2744]">إجمالي حقوق الملكية</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num font-bold text-[#0F2744]">
                            {formatMoney(accountingReports.balanceSheet.byCurrency[cur].totalEquity, cur)}
                          </td>
                        ))}
                        <td className="font-mono-num font-bold text-[#0F2744]">
                          {formatMoney(accountingReports.balanceSheet.consolidatedEquityYer, 'YER')}
                        </td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>إجمالي الالتزامات وحقوق الملكية</td>
                        {activeCurrencies.map((cur) => (
                          <td key={cur} className="font-mono-num font-bold text-[#0F2744]">
                            {formatMoney(
                              accountingReports.balanceSheet.byCurrency[cur].totalLiabilitiesAndEquity,
                              cur
                            )}
                          </td>
                        ))}
                        <td className="font-mono-num font-bold text-[#1D4ED8]">
                          {formatMoney(
                            accountingReports.balanceSheet.consolidatedLiabilitiesYer +
                              accountingReports.balanceSheet.consolidatedEquityYer,
                            'YER'
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6B. Trial Balance */}
          {accountingSubReport === 'trial_balance' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h2 className="font-display font-bold text-sm text-[#0F2744]">
                  ميزان المراجعة بالأرصدة والحركات ({period.labelAr})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>تصنيف الحساب</th>
                      <th>الحساب / الطرف</th>
                      <th>العملة</th>
                      <th>أول الفترة مدين</th>
                      <th>أول الفترة دائن</th>
                      <th>حركة الفترة مدين</th>
                      <th>حركة الفترة دائن</th>
                      <th>رصيد ختامي مدين</th>
                      <th>رصيد ختامي دائن</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountingReports.trialBalance.rows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="text-center py-6 text-slate-500">
                          لا توجد قيود محاسبية مسجلة حتى تاريخ {period.endDate}.
                        </td>
                      </tr>
                    ) : (
                      accountingReports.trialBalance.rows.map((r) => (
                        <tr key={r.key}>
                          <td className="text-[11px] font-semibold">{r.accountPartyType}</td>
                          <td className="font-bold text-[#0F2744]">{r.partyName}</td>
                          <td className="font-mono-num font-bold">{r.currency}</td>
                          <td className="font-mono-num">{formatNumber(r.openingDebit)}</td>
                          <td className="font-mono-num">{formatNumber(r.openingCredit)}</td>
                          <td className="font-mono-num font-semibold text-[#1D4ED8]">
                            {formatNumber(r.periodDebit)}
                          </td>
                          <td className="font-mono-num font-semibold text-red-700">
                            {formatNumber(r.periodCredit)}
                          </td>
                          <td className="font-mono-num font-bold">{formatNumber(r.closingDebitBalance)}</td>
                          <td className="font-mono-num font-bold">{formatNumber(r.closingCreditBalance)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    {activeCurrencies.map((cur) => {
                      const t = accountingReports.trialBalance.totalsByCurrency[cur];
                      return (
                        <tr key={cur}>
                          <td colSpan={2}>إجمالي ميزان المراجعة ({cur})</td>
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
            </div>
          )}

          {/* 6C. Cash, Transfers & Receivables / Aging */}
          {accountingSubReport === 'cash_transfers_aging' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h2 className="font-display font-bold text-sm text-[#0F2744]">
                    ملخص حركة النقدية والتحويلات والذمم الآجلة
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>العملة</th>
                        <th>تحصيل تذاكر نقدي</th>
                        <th>تحصيل طرود نقدي</th>
                        <th>مقبوضات صندوق أخرى</th>
                        <th>صرف وعهد نقدية</th>
                        <th>صافي النقدية بالصندوق</th>
                        <th>إجمالي التحويلات (بنوك/فروع)</th>
                        <th>إجمالي الذمم الآجلة والمتبقي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeCurrencies.map((cur) => {
                        const c = accountingReports.cashTransfersAging.cashByCurrency[cur];
                        return (
                          <tr key={cur}>
                            <td className="font-bold text-[#0F2744]">{CURRENCY_LABELS[cur].name}</td>
                            <td className="font-mono-num">{formatMoney(c.ticketCashCollected, cur)}</td>
                            <td className="font-mono-num">{formatMoney(c.parcelCashCollected, cur)}</td>
                            <td className="font-mono-num">{formatMoney(c.manualCashReceipts, cur)}</td>
                            <td className="font-mono-num text-red-700">
                              {formatMoney(c.voucherCashOutflow, cur)}
                            </td>
                            <td className="font-mono-num font-bold text-[#0F2744]">
                              {formatMoney(c.netCashFlow, cur)}
                            </td>
                            <td className="font-mono-num font-bold text-[#1D4ED8]">
                              {formatMoney(c.transferTotal, cur)}
                            </td>
                            <td className="font-mono-num font-bold text-amber-800">
                              {formatMoney(c.receivablesTotal, cur)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>الإجمالي الموحد (معادل YER)</td>
                        <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(accountingReports.cashTransfersAging.cashByCurrency[c].ticketCashCollected, c, exchangeRates), 0), 'YER')}</td>
                        <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(accountingReports.cashTransfersAging.cashByCurrency[c].parcelCashCollected, c, exchangeRates), 0), 'YER')}</td>
                        <td className="font-mono-num">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(accountingReports.cashTransfersAging.cashByCurrency[c].manualCashReceipts, c, exchangeRates), 0), 'YER')}</td>
                        <td className="font-mono-num text-red-700">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(accountingReports.cashTransfersAging.cashByCurrency[c].voucherCashOutflow, c, exchangeRates), 0), 'YER')}</td>
                        <td className="font-mono-num font-bold">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(accountingReports.cashTransfersAging.cashByCurrency[c].netCashFlow, c, exchangeRates), 0), 'YER')}</td>
                        <td className="font-mono-num font-bold text-[#1D4ED8]">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(accountingReports.cashTransfersAging.cashByCurrency[c].transferTotal, c, exchangeRates), 0), 'YER')}</td>
                        <td className="font-mono-num font-bold text-amber-800">{formatMoney(activeCurrencies.reduce((s, c) => s + convertToYer(accountingReports.cashTransfersAging.cashByCurrency[c].receivablesTotal, c, exchangeRates), 0), 'YER')}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Transfers by Bank/Branch */}
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200">
                    <h3 className="font-display font-bold text-sm text-[#0F2744]">
                      توزيع التحويلات حسب البنك أو الفرع المعتمد
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>جهة التحويل</th>
                          <th>النوع</th>
                          <th>تذاكر</th>
                          <th>طرود</th>
                          <th>المبلغ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {accountingReports.cashTransfersAging.transferTargets.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="text-center py-5 text-slate-500">
                              لا توجد عمليات تحويل مسجلة في الفترة.
                            </td>
                          </tr>
                        ) : (
                          accountingReports.cashTransfersAging.transferTargets.map((t) => (
                            <tr key={t.key}>
                              <td className="font-bold text-[#0F2744]">{t.targetName}</td>
                              <td className="text-[11px]">
                                {t.destinationType === 'bank'
                                  ? 'بنك / صراف'
                                  : t.destinationType === 'branch'
                                  ? 'فرع'
                                  : 'تحويل'}
                              </td>
                              <td className="font-mono-num">{t.ticketsCount}</td>
                              <td className="font-mono-num">{t.parcelsCount}</td>
                              <td className="font-mono-num font-bold text-[#1D4ED8]">
                                {formatMoney(t.totalAmount, t.currency)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {accountingReports.cashTransfersAging.transferTargets.length > 0 && (
                        <tfoot>
                          <tr>
                            <td colSpan={2}>الإجمالي الموحد (معادل YER)</td>
                            <td className="font-mono-num">{accountingReports.cashTransfersAging.transferTargets.reduce((s, t) => s + t.ticketsCount, 0)}</td>
                            <td className="font-mono-num">{accountingReports.cashTransfersAging.transferTargets.reduce((s, t) => s + t.parcelsCount, 0)}</td>
                            <td className="font-mono-num font-bold text-[#1D4ED8]">
                              {formatMoney(accountingReports.cashTransfersAging.transferTargets.reduce((s, t) => s + convertToYer(t.totalAmount, t.currency, exchangeRates), 0), 'YER')}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>

                {/* Receivables & Aging */}
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200">
                    <h3 className="font-display font-bold text-sm text-[#0F2744]">
                      أعمار الذمم الآجلة والمبالغ المتبقية ({accountingReports.cashTransfersAging.receivables.length})
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>المرجع</th>
                          <th>العميل</th>
                          <th>التاريخ والفرع</th>
                          <th>المبلغ المستحق</th>
                          <th>العمر</th>
                        </tr>
                      </thead>
                      <tbody>
                        {accountingReports.cashTransfersAging.receivables.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="text-center py-5 text-slate-500">
                              لا توجد ذمم آجلة أو مبالغ متبقية مفتوحة.
                            </td>
                          </tr>
                        ) : (
                          accountingReports.cashTransfersAging.receivables.map((r) => (
                            <tr key={r.id}>
                              <td className="font-mono-num font-bold">
                                <div>{r.referenceNumber}</div>
                                <div className="text-[10px] font-normal text-slate-500">{r.source}</div>
                              </td>
                              <td>
                                <div className="font-semibold">{r.partyName}</div>
                                <div className="text-[10px] font-mono-num text-slate-500">{r.phone}</div>
                              </td>
                              <td className="text-[11px]">
                                <div className="font-mono-num">{r.date}</div>
                                <div className="text-slate-500">{r.branchName}</div>
                              </td>
                              <td className="font-mono-num font-bold text-amber-800">
                                {formatMoney(r.amountDue, r.currency)}
                                <div className="text-[10px] font-normal text-slate-600">{r.paymentLabel}</div>
                              </td>
                              <td className="text-[11px] font-mono-num">
                                <span
                                  className={
                                    r.daysOutstanding > 30
                                      ? 'font-bold text-red-700'
                                      : 'text-slate-700'
                                  }
                                >
                                  {r.daysOutstanding} يوم ({r.agingBucket})
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {accountingReports.cashTransfersAging.receivables.length > 0 && (
                        <tfoot>
                          {activeCurrencies
                            .filter((cur) =>
                              accountingReports.cashTransfersAging.receivables.some((r) => r.currency === cur)
                            )
                            .map((cur) => {
                              const sum = accountingReports.cashTransfersAging.receivables
                                .filter((r) => r.currency === cur)
                                .reduce((s, r) => s + r.amountDue, 0);
                              return (
                                <tr key={`recv-tot-${cur}`}>
                                  <td colSpan={3}>إجمالي الذمم المستحقة ({cur})</td>
                                  <td colSpan={2} className="font-mono-num font-bold text-amber-900">
                                    {formatMoney(sum, cur)}
                                  </td>
                                </tr>
                              );
                            })}
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 6D. General Ledger */}
          {accountingSubReport === 'general_ledger' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display font-bold text-sm text-[#0F2744]">
                  دفتر الأستاذ العام والقيود التفصيلية ({accountingReports.generalLedger.rows.length})
                </h2>
                <span className="text-xs text-slate-500">
                  التاريخ: {formatDayAndDateAr(period.startDate)} — {formatDayAndDateAr(period.endDate)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>رقم السند</th>
                      <th>النوع</th>
                      <th>الفرع</th>
                      <th>الحساب / الطرف</th>
                      <th>البيان</th>
                      <th>مدين (+)</th>
                      <th>دائن (-)</th>
                      <th>الرصيد التراكمي</th>
                      <th>العملة</th>
                      <th>طباعة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountingReports.generalLedger.rows.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="text-center py-6 text-slate-500">
                          لا توجد قيود مطابقة للفترة والمرشحات المحددة.
                        </td>
                      </tr>
                    ) : (
                      accountingReports.generalLedger.rows.map((r) => (
                        <tr key={r.entry.id}>
                          <td className="font-mono-num">{r.entry.date}</td>
                          <td className="font-mono-num font-bold text-[#0F2744]">
                            {r.entry.voucherNumber}
                          </td>
                          <td className="text-[11px] font-semibold">{r.entry.voucherType}</td>
                          <td className="text-[11px]">{r.branchName}</td>
                          <td>
                            <div className="font-semibold">{r.entry.partyName}</div>
                            <div className="text-[10px] text-slate-500">{r.entry.accountPartyType}</div>
                          </td>
                          <td className="text-xs">{r.entry.description}</td>
                          <td className="font-mono-num text-[#1D4ED8] font-semibold">
                            {r.entry.debit > 0 ? formatNumber(r.entry.debit) : '—'}
                          </td>
                          <td className="font-mono-num text-red-700 font-semibold">
                            {r.entry.credit > 0 ? formatNumber(r.entry.credit) : '—'}
                          </td>
                          <td className="font-mono-num font-bold">
                            {formatNumber(r.runningBalance)}
                          </td>
                          <td className="font-mono-num font-bold">{r.entry.currency}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'voucher',
                                  title: `${r.entry.voucherType} — ${r.entry.voucherNumber}`,
                                  recordId: r.entry.id,
                                })
                              }
                              className="px-2 py-1 rounded border border-slate-300 text-[11px] font-semibold hover:bg-blue-50"
                            >
                              سند
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    {activeCurrencies.map((cur) => {
                      const t = accountingReports.generalLedger.totalsByCurrency[cur];
                      return (
                        <tr key={cur}>
                          <td colSpan={6}>إجمالي حركة الأستاذ ({cur})</td>
                          <td className="font-mono-num">{formatNumber(t.debit)}</td>
                          <td className="font-mono-num">{formatNumber(t.credit)}</td>
                          <td className="font-mono-num">{formatNumber(t.net)}</td>
                          <td colSpan={2} className="font-mono-num">
                            {cur}
                          </td>
                        </tr>
                      );
                    })}
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
