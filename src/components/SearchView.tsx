import React, {useMemo, useState} from 'react';
import {
  ArrowUpLeft,
  CalendarDays,
  FileSpreadsheet,
  FileText,
  Layers,
  Search,
  X,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {ActiveTab} from '../types/erp';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {
  formatDateTimeAr,
  formatDayAndDateAr,
  formatMoney,
  formatPaymentDetailLabel,
} from '../utils/formatters';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

type SearchCategory =
  | 'الكل'
  | 'الركاب والتذاكر'
  | 'الطرود والعملاء'
  | 'الرحلات ونقل الرحلات'
  | 'الموظفون والسائقون'
  | 'العقود'
  | 'المخالفات والجزاءات'
  | 'العهد والسندات والتسويات'
  | 'الفروع ونقاط الخدمة';

interface SearchResultItem {
  id: string;
  category: Exclude<SearchCategory, 'الكل'>;
  timestamp: string;
  dayAndDate: string;
  partyTitle: string;
  referenceCode: string;
  operation: string;
  details: string;
  branchLabel: string;
  targetTab: ActiveTab;
  searchableText: string;
}

const CATEGORIES: SearchCategory[] = [
  'الكل',
  'الركاب والتذاكر',
  'الطرود والعملاء',
  'الرحلات ونقل الرحلات',
  'الموظفون والسائقون',
  'العقود',
  'المخالفات والجزاءات',
  'العهد والسندات والتسويات',
  'الفروع ونقاط الخدمة',
];

export const SearchView: React.FC = () => {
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
    settings,
    setActiveTab,
    notify,
  } = useErp();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<SearchCategory>('الكل');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const getBranchName = (id?: string) => branches.find((b) => b.id === id)?.name || id || '—';

  // Unified flat index WITHOUT deduplicating — keeps every repeated customer/passenger & every operational event visible
  const allEvents = useMemo<SearchResultItem[]>(() => {
    const scope = settings.activeBranchId;
    const rows: SearchResultItem[] = [];

    // 1. Bookings / Passengers (registration + alighting confirmation as separate audit entries)
    for (const b of bookings) {
      const isUnassignedGeneral = b.bookingType === 'general' && !b.tripId && b.status !== 'ملغي';
      if (
        !isUnassignedGeneral &&
        scope !== 'ALL' &&
        b.branchId !== scope &&
        b.originBranchId !== scope &&
        b.destinationBranchId !== scope &&
        b.alightingBranchId !== scope
      ) {
        continue;
      }
      const trip = b.tripId ? trips.find((t) => t.id === b.tripId) : undefined;
      const routeText = trip
        ? trip.routeLabel
        : `${getBranchName(b.originBranchId || b.branchId)} ← ${getBranchName(b.destinationBranchId)}`;
      const paymentLabel = formatPaymentDetailLabel({
        paymentMethod: b.paymentMethod,
        cashPaymentMode: b.cashPaymentMode,
        boardingAlightingTiming: b.boardingAlightingTiming,
        paidNowAmount: b.paidNowAmount,
        remainingAmount: b.remainingAmount,
        currency: b.currency,
        transferDestinationType: b.transferDestinationType,
        transferTargetName: b.transferTargetName,
        transferRef: b.transferRef,
      });
      const op =
        b.bookingType === 'general' && !b.tripId
          ? 'تسجيل حجز عام في المكتب (تحديد الوجهة)'
          : 'تحميل وتسجيل راكب على الرحلة';

      rows.push({
        id: `SRCH-BK-${b.id}`,
        category: 'الركاب والتذاكر',
        timestamp: b.createdAt,
        dayAndDate: formatDayAndDateAr(b.createdAt),
        partyTitle: `${b.passengerName} (${b.passengerPhone})`,
        referenceCode: b.ticketNumber,
        operation: op,
        details: `${routeText}${trip ? ` · رحلة ${trip.tripNumber}` : ''}${b.seatNumber ? ` · مقعد #${b.seatNumber}` : ''} · ${formatMoney(b.fareAmount, b.currency)} · ${paymentLabel} · الحالة: ${b.status}`,
        branchLabel: getBranchName(b.branchId),
        targetTab: 'trips',
        searchableText: `${b.passengerName} ${b.passengerPhone} ${b.passengerIdNumber || ''} ${b.ticketNumber} ${routeText} ${trip?.tripNumber || ''} ${op} ${paymentLabel} ${b.notes || ''}`.toLowerCase(),
      });

      if (b.alightingConfirmed && b.alightingConfirmedAt) {
        rows.push({
          id: `SRCH-BK-ALIGHT-${b.id}`,
          category: 'الركاب والتذاكر',
          timestamp: b.alightingConfirmedAt,
          dayAndDate: formatDayAndDateAr(b.alightingConfirmedAt),
          partyTitle: `${b.passengerName} (${b.passengerPhone})`,
          referenceCode: b.ticketNumber,
          operation: 'تأكيد نزول الراكب واستلام الفرع',
          details: `بواسطة ${b.alightingConfirmedBy || 'مدير الفرع'} · الوجهة: ${routeText}`,
          branchLabel: getBranchName(b.alightingBranchId || b.destinationBranchId || b.branchId),
          targetTab: 'trips',
          searchableText: `${b.passengerName} ${b.passengerPhone} ${b.ticketNumber} نزول راكب تأكيد استلام ${b.alightingConfirmedBy || ''} ${routeText}`.toLowerCase(),
        });
      }
    }

    // 2. Parcels + Every statusHistory event + Temporary dropoff (so repeat clients & all milestones appear)
    for (const p of parcels) {
      if (scope !== 'ALL' && p.senderBranchId !== scope && p.receiverBranchId !== scope) {
        continue;
      }
      const routeText = `${getBranchName(p.senderBranchId)} ← ${getBranchName(p.receiverBranchId)}`;
      const paymentText = formatPaymentDetailLabel({
        paymentMethod: p.paymentMethod,
        cashPaymentMode: p.cashPaymentMode,
        boardingAlightingTiming: p.boardingAlightingTiming,
        paidNowAmount: p.paidAtSendAmount,
        remainingAmount: p.dueAtReceiveAmount,
        currency: p.currency,
        transferDestinationType: p.transferDestinationType,
        transferTargetName: p.transferTargetName,
        transferRef: p.transferRef,
      });

      rows.push({
        id: `SRCH-PRC-INIT-${p.id}`,
        category: 'الطرود والعملاء',
        timestamp: p.createdAt,
        dayAndDate: formatDayAndDateAr(p.createdAt),
        partyTitle: `مرسل: ${p.senderName} (${p.senderPhone}) ← مستلم: ${p.receiverName} (${p.receiverPhone})`,
        referenceCode: p.trackingNumber,
        operation: 'استلام طرد وإصدار بوليصة شحن',
        details: `${p.parcelType} (${p.quantity} قطعة / ${p.weightKg} كجم) · ${routeText} · الأجرة ${formatMoney(p.shippingFee, p.currency)} · ${paymentText}`,
        branchLabel: getBranchName(p.senderBranchId),
        targetTab: 'parcels',
        searchableText: `${p.trackingNumber} ${p.senderName} ${p.senderPhone} ${p.receiverName} ${p.receiverPhone} ${p.parcelType} ${p.description} ${routeText} ${paymentText} بوليصة استلام طرد`.toLowerCase(),
      });

      (p.statusHistory || []).forEach((hist, idx) => {
        if (idx === 0 && hist.status === 'مستلم') return;
        rows.push({
          id: `SRCH-PRC-HIST-${p.id}-${idx}`,
          category: 'الطرود والعملاء',
          timestamp: hist.timestamp,
          dayAndDate: formatDayAndDateAr(hist.timestamp),
          partyTitle: `${p.senderName} ← ${p.receiverName} (${p.receiverPhone})`,
          referenceCode: p.trackingNumber,
          operation: `تحديث حالة الطرد: ${hist.status}`,
          details: `${hist.note || hist.status} · ${p.parcelType} (${routeText})`,
          branchLabel: hist.branchName,
          targetTab: 'parcels',
          searchableText: `${p.trackingNumber} ${p.senderName} ${p.senderPhone} ${p.receiverName} ${p.receiverPhone} ${hist.status} ${hist.note || ''} ${hist.branchName} ${routeText}`.toLowerCase(),
        });
      });

      if (p.temporaryDropoff) {
        rows.push({
          id: `SRCH-PRC-TMP-${p.id}`,
          category: 'الطرود والعملاء',
          timestamp: p.temporaryDropoff.handedOverAt,
          dayAndDate: formatDayAndDateAr(p.temporaryDropoff.handedOverAt),
          partyTitle: `مستلم مؤقت: ${p.temporaryDropoff.contactName} (${p.temporaryDropoff.contactPhone}) — للعميل ${p.receiverName}`,
          referenceCode: p.trackingNumber,
          operation: 'تسليم لنقطة مؤقتة بسبب إغلاق نقطة الاستلام',
          details: `النقطة المؤقتة: ${p.temporaryDropoff.pointName} · السائق: ${p.temporaryDropoff.handedOverByDriver} · السبب: ${p.temporaryDropoff.reason}`,
          branchLabel: getBranchName(p.receiverBranchId),
          targetTab: 'parcels',
          searchableText: `${p.trackingNumber} ${p.temporaryDropoff.pointName} ${p.temporaryDropoff.contactName} ${p.temporaryDropoff.contactPhone} ${p.temporaryDropoff.handedOverByDriver} ${p.receiverName} ${p.senderName} نقطة مؤقتة مغلقة`.toLowerCase(),
        });
      }
    }

    // 3. Trips & En-Route Trip Transfers
    for (const t of trips) {
      if (scope !== 'ALL' && t.originBranchId !== scope && t.destinationBranchId !== scope) {
        continue;
      }
      rows.push({
        id: `SRCH-TRP-${t.id}`,
        category: 'الرحلات ونقل الرحلات',
        timestamp: `${t.departureDate}T${t.departureTime || '08:00'}:00`,
        dayAndDate: formatDayAndDateAr(t.departureDate),
        partyTitle: `سائق: ${t.driverName} (${t.driverPhone}) — باص ${t.vehicleCode} (${t.vehiclePlate})`,
        referenceCode: t.tripNumber,
        operation: `جدولة وتشغيل رحلة (${t.status})`,
        details: `${t.routeLabel} · ${t.totalSeats} مقعد · التعرفة ${formatMoney(t.baseFare, t.currency)}`,
        branchLabel: `${getBranchName(t.originBranchId)} ← ${getBranchName(t.destinationBranchId)}`,
        targetTab: 'trips',
        searchableText: `${t.tripNumber} ${t.routeLabel} ${t.driverName} ${t.driverPhone} ${t.vehicleCode} ${t.vehiclePlate} ${t.status} ${t.notes || ''}`.toLowerCase(),
      });

      (t.transferHistory || []).forEach((tr) => {
        rows.push({
          id: `SRCH-TRP-XFER-${tr.id}`,
          category: 'الرحلات ونقل الرحلات',
          timestamp: tr.transferredAt,
          dayAndDate: formatDayAndDateAr(tr.transferredAt),
          partyTitle: `من ${tr.fromDriverName} (${tr.fromVehicleCode}) ← إلى ${tr.toDriverName} (${tr.toVehicleCode})`,
          referenceCode: t.tripNumber,
          operation: 'نقل الرحلة أثناء الطريق (طوارئ / تعطل)',
          details: `السبب: ${tr.reason} · نُقل بالكامل: ${tr.transferredPassengersCount} راكب، ${tr.transferredParcelsCount} طرد، ${tr.transferredCustodiesCount} عهدة`,
          branchLabel: t.routeLabel,
          targetTab: 'trips',
          searchableText: `${t.tripNumber} نقل رحلة أثناء الطريق ${tr.fromDriverName} ${tr.toDriverName} ${tr.fromVehicleCode} ${tr.toVehicleCode} ${tr.toVehiclePlate} ${tr.reason}`.toLowerCase(),
        });
      });
    }

    // 4. Staff & Drivers
    for (const s of staff) {
      if (scope !== 'ALL' && s.branchId !== scope) continue;
      rows.push({
        id: `SRCH-STF-${s.id}`,
        category: 'الموظفون والسائقون',
        timestamp: s.createdAt,
        dayAndDate: formatDayAndDateAr(s.hireDate || s.createdAt),
        partyTitle: `${s.fullName} (${s.phone})`,
        referenceCode: s.employeeCode,
        operation: `تسجيل بيانات ${s.category} — ${s.jobTitle}`,
        details: `بطاقة شخصية: ${s.nationalIdNumber}${s.licenseNumber ? ` · رخصة قيادة: ${s.licenseNumber}` : ''} · الراتب: ${formatMoney(s.monthlySalary, s.currency)} · ${s.isActive ? 'على رأس العمل' : 'موقوف'}`,
        branchLabel: getBranchName(s.branchId),
        targetTab: 'hr_contracts',
        searchableText: `${s.fullName} ${s.employeeCode} ${s.category} ${s.jobTitle} ${s.phone} ${s.nationalIdNumber} ${s.licenseNumber || ''} ${s.notes || ''}`.toLowerCase(),
      });
    }

    // 5. Contracts
    for (const c of contracts) {
      if (scope !== 'ALL' && c.branchId !== scope) continue;
      rows.push({
        id: `SRCH-CNT-${c.id}`,
        category: 'العقود',
        timestamp: c.updatedAt || c.createdAt,
        dayAndDate: formatDayAndDateAr(c.startDate),
        partyTitle: c.staffName,
        referenceCode: c.contractNumber,
        operation: `${c.contractTitle} (${c.status})`,
        details: `من ${c.startDate} إلى ${c.endDate} · الراتب: ${formatMoney(c.agreedSalary, c.currency)} · تجديدات: ${c.renewalCount}`,
        branchLabel: getBranchName(c.branchId),
        targetTab: 'hr_contracts',
        searchableText: `${c.contractNumber} ${c.staffName} ${c.contractTitle} ${c.status} ${c.startDate} ${c.endDate} ${c.terms}`.toLowerCase(),
      });
    }

    // 6. Custodies + Custody Line Items
    for (const c of custodies) {
      if (scope !== 'ALL' && c.branchId !== scope) continue;
      rows.push({
        id: `SRCH-CST-${c.id}`,
        category: 'العهد والسندات والتسويات',
        timestamp: c.openedAt,
        dayAndDate: formatDayAndDateAr(c.openedAt),
        partyTitle: `سائق: ${c.driverName} (${c.driverPhone})`,
        referenceCode: c.custodyNumber,
        operation: `عهدة سائق (${c.status})`,
        details: `العهدة: ${formatMoney(c.openingAdvance, c.currency)} · المصروف: ${formatMoney(c.approvedExpenses, c.currency)} · الصافي: ${formatMoney(c.netBalance, c.currency)}`,
        branchLabel: getBranchName(c.branchId),
        targetTab: 'custody',
        searchableText: `${c.custodyNumber} ${c.driverName} ${c.driverPhone} ${c.status} ${c.notes || ''} عهدة`.toLowerCase(),
      });

      (c.items || []).forEach((it) => {
        rows.push({
          id: `SRCH-CST-IT-${it.id}`,
          category: 'العهد والسندات والتسويات',
          timestamp: it.date,
          dayAndDate: formatDayAndDateAr(it.date),
          partyTitle: `${c.driverName} — ${it.category}`,
          referenceCode: it.receiptRef || c.custodyNumber,
          operation: it.type === 'تحصيل_نقدي' ? 'تحصيل نقدي ضمن عهدة سائق' : 'مصروف طريق ضمن عهدة سائق',
          details: `${it.description} · ${formatMoney(it.amount, it.currency)}`,
          branchLabel: getBranchName(c.branchId),
          targetTab: 'custody',
          searchableText: `${c.custodyNumber} ${c.driverName} ${it.category} ${it.description} ${it.receiptRef || ''}`.toLowerCase(),
        });
      });
    }

    // 7. Accounting Vouchers
    for (const a of accounting) {
      if (scope !== 'ALL' && a.branchId !== scope) continue;
      const amt = a.debit > 0 ? a.debit : a.credit;
      rows.push({
        id: `SRCH-ACC-${a.id}`,
        category: 'العهد والسندات والتسويات',
        timestamp: a.createdAt,
        dayAndDate: formatDayAndDateAr(a.date),
        partyTitle: `${a.partyName} (${a.accountPartyType})`,
        referenceCode: a.voucherNumber,
        operation: a.voucherType,
        details: `${a.description} · ${formatMoney(amt, a.currency)} · المحرر: ${a.createdBy}`,
        branchLabel: getBranchName(a.branchId),
        targetTab: 'accounting',
        searchableText: `${a.voucherNumber} ${a.voucherType} ${a.partyName} ${a.description} ${a.createdBy}`.toLowerCase(),
      });
    }

    // 8. Settlements
    for (const s of settlements) {
      if (scope !== 'ALL' && s.branchId !== scope) continue;
      rows.push({
        id: `SRCH-STL-${s.id}`,
        category: 'العهد والسندات والتسويات',
        timestamp: s.createdAt,
        dayAndDate: formatDayAndDateAr(s.date),
        partyTitle: `تسوية ${getBranchName(s.branchId)} — ${s.preparedBy}`,
        referenceCode: s.settlementNumber,
        operation: `إقفال يومي ومطابقة (${s.reviewStatus})`,
        details: `سند التوريد: ${s.remittanceReference} · ${s.maribReviewNote || ''}`,
        branchLabel: getBranchName(s.branchId),
        targetTab: 'settlements',
        searchableText: `${s.settlementNumber} ${s.preparedBy} ${s.remittanceReference} ${s.reviewStatus} ${getBranchName(s.branchId)}`.toLowerCase(),
      });
    }

    // 9. Violations & Penalties
    for (const v of violations) {
      if (scope !== 'ALL' && v.branchId !== scope) continue;
      rows.push({
        id: `SRCH-VIO-${v.id}`,
        category: 'المخالفات والجزاءات',
        timestamp: v.updatedAt || `${v.date}T12:00:00`,
        dayAndDate: formatDayAndDateAr(v.date),
        partyTitle: `${v.staffName} (${v.staffCategory})`,
        referenceCode: v.violationNumber,
        operation: `رصد مخالفة: ${v.category} (${v.status})`,
        details: `${v.title} · ${v.severity}${v.penaltyAmount > 0 ? ` · غرامة/خصم ${formatMoney(v.penaltyAmount, v.currency)}` : ''}${v.referenceLabel ? ` · المرجع: ${v.referenceLabel}` : ''}`,
        branchLabel: getBranchName(v.branchId),
        targetTab: 'violations',
        searchableText: `${v.violationNumber} ${v.staffName} ${v.staffCategory} ${v.category} ${v.severity} ${v.status} ${v.title} ${v.description} ${v.referenceLabel || ''}`.toLowerCase(),
      });
    }

    // 10. Branches & Pickup Points
    for (const br of branches) {
      rows.push({
        id: `SRCH-BR-${br.id}`,
        category: 'الفروع ونقاط الخدمة',
        timestamp: br.updatedAt,
        dayAndDate: formatDayAndDateAr(br.updatedAt),
        partyTitle: `${br.name} — المسؤول: ${br.managerName} (${br.phone})`,
        referenceCode: br.code,
        operation: br.isPointClosed ? 'نقطة استلام مغلقة مؤقتاً' : 'فرع / نقطة خدمة نشطة',
        details: `${br.city} · ${br.address}${br.isPointClosed && br.closedReason ? ` · سبب الإغلاق: ${br.closedReason}` : ''}`,
        branchLabel: br.name,
        targetTab: 'branches',
        searchableText: `${br.code} ${br.name} ${br.city} ${br.managerName} ${br.phone} ${br.address} ${br.closedReason || ''}`.toLowerCase(),
      });
    }

    return rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [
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
    settings.activeBranchId,
  ]);

  const filteredResults = useMemo(() => {
    const terms = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return allEvents.filter((item) => {
      if (selectedCategory !== 'الكل' && item.category !== selectedCategory) return false;
      const itemDate = item.timestamp.slice(0, 10);
      if (dateFrom && itemDate < dateFrom) return false;
      if (dateTo && itemDate > dateTo) return false;
      if (terms.length === 0) return true;
      return terms.every(
        (t) =>
          item.searchableText.includes(t) ||
          item.partyTitle.toLowerCase().includes(t) ||
          item.referenceCode.toLowerCase().includes(t) ||
          item.operation.toLowerCase().includes(t) ||
          item.dayAndDate.toLowerCase().includes(t)
      );
    });
  }, [allEvents, query, selectedCategory, dateFrom, dateTo]);

  const handleExportExcel = async () => {
    await exportTableToExcelRTL(
      `salim-comprehensive-search-${new Date().toISOString().slice(0, 10)}.xlsx`,
      'نتائج البحث الشامل',
      ['اليوم والتاريخ', 'الوقت', 'التصنيف', 'الطرف / الاسم', 'المرجع', 'العملية التي تمت', 'الفرع', 'التفاصيل'],
      filteredResults.map((r) => [
        r.dayAndDate,
        formatDateTimeAr(r.timestamp),
        r.category,
        r.partyTitle,
        r.referenceCode,
        r.operation,
        r.branchLabel,
        r.details,
      ]),
      {
        totalRows: [
          [
            'الإجمالي',
            `عدد النتائج: ${filteredResults.length}`,
            `التصنيف: ${selectedCategory}`,
            query ? `بحث: ${query}` : 'كافة السجلات',
            '',
            '',
            '',
            '',
          ],
        ],
      }
    );
    notify('تم تصدير نتائج البحث الشامل إلى Excel');
  };

  const handleExportWord = async () => {
    await exportReportToWordRTL(
      `salim-search-results-${new Date().toISOString().slice(0, 10)}.docx`,
      'تقرير البحث الشامل وسجل العمليات (متضمناً كافة التكرارات)',
      `عبارة البحث: ${query || 'كافة السجلات'} | التصنيف: ${selectedCategory} | إجمالي النتائج: ${filteredResults.length}`,
      ['اليوم والتاريخ', 'التصنيف', 'الاسم / الطرف', 'المرجع', 'العملية التي تمت', 'التفاصيل'],
      filteredResults.slice(0, 200).map((r) => [
        r.dayAndDate,
        r.category,
        r.partyTitle,
        r.referenceCode,
        r.operation,
        r.details,
      ]),
      [`إجمالي السجلات المطابقة: ${filteredResults.length}`],
      {
        totalRows: [
          [
            'الإجمالي',
            selectedCategory,
            `إجمالي النتائج المطابقة: ${filteredResults.length}`,
            '',
            '',
            query ? `عبارة البحث: ${query}` : '',
          ],
        ],
      }
    );
    notify('تم تصدير تقرير البحث إلى Word');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            البحث الشامل وسجل العمليات التفصيلي
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            بحث موحد عن الركاب، الطرود، العملاء، الرحلات ونقلها، الموظفين والسائقين، العقود، والعهد — يُظهر كافة التكرارات مع اليوم والتاريخ والعملية المنفذة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="search" label="تعليمات البحث" />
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
            onClick={() => void handleExportWord()}
            className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-[#0F2744]" />
            <span>Word</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Panel */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-[#0F2744] mb-1">
              ابحث بالاسم، رقم الهاتف، رقم البوليصة/التذكرة، رقم الهوية، أو وصف العملية
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="مثال: اسم العميل أو الراكب أو رقم الهاتف أو نقل رحلة أو نقطة مؤقتة..."
                className="w-full h-10 rounded-md border border-slate-300 pr-9 pl-9 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute left-2.5 top-2.5 p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">من تاريخ</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full h-10 rounded-md border border-slate-300 px-2.5 text-xs font-mono-num"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">إلى تاريخ</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full h-10 rounded-md border border-slate-300 px-2.5 text-xs font-mono-num"
            />
          </div>
        </div>

        {/* Category Filter Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#0F2744] text-white border-[#0F2744]'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            );
          })}
          {(dateFrom || dateTo || selectedCategory !== 'الكل' || query) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedCategory('الكل');
                setDateFrom('');
                setDateTo('');
              }}
              className="px-3 py-1.5 rounded-md text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100"
            >
              مسح الفلاتر
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#1D4ED8]" />
            <span>
              إجمالي السجلات والأحداث المطابقة (مع عرض جميع التكرارات):{' '}
              <strong className="font-mono-num text-[#0F2744] text-sm">{filteredResults.length}</strong> سجل
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <CalendarDays className="w-3.5 h-3.5" />
            <span>مرتبة من الأحدث إلى الأقدم مع بيان اليوم والتاريخ والعملية المنفذة</span>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>اليوم والتاريخ</th>
                <th>التصنيف</th>
                <th>الاسم / الطرف</th>
                <th>المرجع</th>
                <th>العملية التي تمت</th>
                <th>الفرع / النطاق</th>
                <th>التفاصيل الكاملة</th>
                <th>انتقال</th>
              </tr>
            </thead>
            <tbody>
              {filteredResults.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-slate-500">
                    لا توجد نتائج مطابقة لعبارة البحث الحالية.
                  </td>
                </tr>
              ) : (
                filteredResults.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap">
                      <div className="font-bold text-[#0F2744] text-xs">{row.dayAndDate}</div>
                      <div className="font-mono-num text-[10px] text-slate-500">{formatDateTimeAr(row.timestamp)}</div>
                    </td>
                    <td>
                      <StatusTag
                        label={row.category}
                        tone={
                          row.category === 'الطرود والعملاء'
                            ? 'blue'
                            : row.category === 'الركاب والتذاكر'
                            ? 'navy'
                            : row.category === 'الرحلات ونقل الرحلات'
                            ? 'amber'
                            : row.category === 'المخالفات والجزاءات'
                            ? 'crimson'
                            : 'slate'
                        }
                      />
                    </td>
                    <td className="font-semibold text-xs">{row.partyTitle}</td>
                    <td className="font-mono-num font-bold text-[#0F2744]">{row.referenceCode}</td>
                    <td className="font-bold text-xs text-[#1D4ED8]">{row.operation}</td>
                    <td className="text-xs">{row.branchLabel}</td>
                    <td className="text-xs text-slate-700 max-w-sm">{row.details}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setActiveTab(row.targetTab)}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-blue-50 text-[#0F2744] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>فتح القسم</span>
                        <ArrowUpLeft className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredResults.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4}>إجمالي السجلات والأحداث المطابقة (شاملة التكرارات)</td>
                  <td colSpan={4} className="font-mono-num text-[#1D4ED8]">
                    {filteredResults.length} عملية / سجل ({selectedCategory})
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
