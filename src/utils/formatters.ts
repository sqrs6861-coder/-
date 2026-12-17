import type {
  Branch,
  CashPaymentMode,
  CurrencyCode,
  DriverCustody,
  ExchangeRates,
  Parcel,
  ParcelStatus,
  PaymentMethod,
  TicketBooking,
  TransferDestinationType,
  Trip,
} from '../types/erp';

export const CURRENCY_ORDER: CurrencyCode[] = ['YER_NEW', 'YER', 'SAR', 'USD'];

export const CURRENCY_LABELS: Record<CurrencyCode, {name: string; symbol: string; short: string}> = {
  YER_NEW: {name: 'ريال يمني (جديد — عدن/جنوب)', symbol: 'ر.ي جديد', short: 'YER جديد'},
  YER: {name: 'ريال يمني (قديم — صنعاء/شمال)', symbol: 'ر.ي قديم', short: 'YER قديم'},
  SAR: {name: 'الريال السعودي', symbol: 'ر.س', short: 'SAR'},
  USD: {name: 'الدولار الأمريكي', symbol: '$', short: 'USD'},
};

export function resolveDefaultOpCurrency(
  enabledCurrencies?: CurrencyCode[],
  preferred?: CurrencyCode
): CurrencyCode {
  if (preferred && (!enabledCurrencies || enabledCurrencies.includes(preferred))) {
    return preferred;
  }
  if (!enabledCurrencies || enabledCurrencies.length === 0) return 'YER_NEW';
  if (enabledCurrencies.includes('YER_NEW')) return 'YER_NEW';
  if (enabledCurrencies.includes('YER')) return 'YER';
  return enabledCurrencies[0] || 'YER_NEW';
}

export function normalizeExchangeRates(rates?: Partial<ExchangeRates>): {
  YER: number;
  YER_NEW: number;
  USD: number;
  SAR: number;
  usdNew: number;
  sarNew: number;
  newPerOldRate: number;
  updatedAt: string;
} {
  const usdOld = rates?.USD && rates.USD > 0 ? rates.USD : 530;
  const sarOld = rates?.SAR && rates.SAR > 0 ? rates.SAR : 140;
  const newPerOldRate =
    rates?.newPerOldRate && rates.newPerOldRate > 0
      ? rates.newPerOldRate
      : rates?.usdNew && rates.usdNew > 0
      ? Number((rates.usdNew / usdOld).toFixed(4))
      : 3.05;
  const usdNew = rates?.usdNew && rates.usdNew > 0 ? rates.usdNew : Math.round(usdOld * newPerOldRate);
  const sarNew = rates?.sarNew && rates.sarNew > 0 ? rates.sarNew : Math.round(sarOld * newPerOldRate);
  return {
    YER: 1,
    YER_NEW: Number((1 / newPerOldRate).toFixed(6)),
    USD: usdOld,
    SAR: sarOld,
    usdNew,
    sarNew,
    newPerOldRate,
    updatedAt: rates?.updatedAt || new Date().toISOString(),
  };
}

export function getExchangeRateToBaseYer(currency: CurrencyCode, rates?: Partial<ExchangeRates>): number {
  const r = normalizeExchangeRates(rates);
  if (currency === 'YER') return 1;
  if (currency === 'YER_NEW') return 1 / r.newPerOldRate;
  if (currency === 'USD') return r.USD;
  if (currency === 'SAR') return r.SAR;
  return 1;
}

export function convertAmountBetweenCurrencies(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates?: Partial<ExchangeRates>
): number {
  if (!Number.isFinite(amount) || amount === 0) return 0;
  if (from === to) return amount;
  const r = normalizeExchangeRates(rates);

  // Direct market pairs for highest accuracy
  if (from === 'YER' && to === 'YER_NEW') return amount * r.newPerOldRate;
  if (from === 'YER_NEW' && to === 'YER') return amount / r.newPerOldRate;
  if (from === 'USD' && to === 'YER_NEW') return amount * r.usdNew;
  if (from === 'YER_NEW' && to === 'USD') return amount / r.usdNew;
  if (from === 'SAR' && to === 'YER_NEW') return amount * r.sarNew;
  if (from === 'YER_NEW' && to === 'SAR') return amount / r.sarNew;

  // Via Old Riyal base
  const inBaseOld = amount * getExchangeRateToBaseYer(from, r);
  const toRate = getExchangeRateToBaseYer(to, r);
  return toRate > 0 ? inBaseOld / toRate : inBaseOld;
}

export const PARCEL_FLOW_ORDER: ParcelStatus[] = [
  'مستلم',
  'في الطريق',
  'واصل للفرع',
  'جاهز للتسليم',
  'تم التسليم',
];

export const DEFAULT_APPROVED_BANKS: string[] = [
  'بنك الكريمي الإسلامي',
  'بنك التضامن الإسلامي',
  'بنك عدن الأول',
  'شركة العمقي للصرافة',
  'شركة البسيري للصرافة',
];

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const decimals = currency === 'YER' || currency === 'YER_NEW' ? 0 : 2;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
  const label = CURRENCY_LABELS[currency] || CURRENCY_LABELS.YER;
  return `${formatted} ${label.symbol}`;
}

export function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatDateAr(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return d.toLocaleDateString('ar-YE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export function formatDateTimeAr(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ar-YE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

export function formatDayNameAr(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  const normalized = isoOrDate.length === 10 ? `${isoOrDate}T12:00:00` : isoOrDate;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '—';
  return ARABIC_WEEKDAYS[d.getDay()] || '—';
}

export function formatDayAndDateAr(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  const datePart = isoOrDate.slice(0, 10);
  const day = formatDayNameAr(isoOrDate);
  return `${day} — ${datePart}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addYearsToDateISO(dateIso: string, years = 1): string {
  const base = dateIso ? new Date(`${dateIso.slice(0, 10)}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return todayISO();
  base.setFullYear(base.getFullYear() + years);
  return base.toISOString().slice(0, 10);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function normalizePaymentMethodLabel(method?: PaymentMethod): 'نقدي' | 'تحويل' | 'آجل' {
  if (method === 'حوالة' || method === 'تحويل') return 'تحويل';
  if (method === 'آجل') return 'آجل';
  return 'نقدي';
}

export function formatPaymentDetailLabel(params: {
  paymentMethod?: PaymentMethod;
  cashPaymentMode?: CashPaymentMode;
  boardingAlightingTiming?: 'عند الركوب' | 'عند النزول';
  paidNowAmount?: number;
  remainingAmount?: number;
  currency: CurrencyCode;
  transferDestinationType?: TransferDestinationType;
  transferTargetName?: string;
  transferRef?: string;
}): string {
  const method = normalizePaymentMethodLabel(params.paymentMethod);
  if (method === 'آجل') {
    return 'آجل (ذمم)';
  }
  if (method === 'تحويل') {
    const channel = params.transferTargetName
      ? `${params.transferDestinationType === 'branch' ? 'فرع' : 'بنك'}: ${params.transferTargetName}`
      : 'تحويل';
    return params.transferRef ? `تحويل (${channel} · #${params.transferRef})` : `تحويل (${channel})`;
  }
  const mode = params.cashPaymentMode || 'نقدي بالكامل';
  if (mode === 'عند الإرسال وعند الاستلام') {
    const now = Number(params.paidNowAmount) || 0;
    const rem = Number(params.remainingAmount) || 0;
    return `نقدي (عند الإرسال: ${formatMoney(now, params.currency)} / عند الاستلام: ${formatMoney(rem, params.currency)})`;
  }
  if (mode === 'عند الركوب أو النزول') {
    const now = Number(params.paidNowAmount) || 0;
    const rem = Number(params.remainingAmount) || 0;
    if (now > 0 || rem > 0) {
      return `نقدي (عند الركوب: ${formatMoney(now, params.currency)} / عند النزول: ${formatMoney(rem, params.currency)})`;
    }
    const timing = params.boardingAlightingTiming || 'عند الركوب';
    return `نقدي (${timing})`;
  }
  return 'نقدي بالكامل';
}

export function computeCustodySummary(custody: Pick<DriverCustody, 'openingAdvance' | 'items'>): {
  collectedAmount: number;
  approvedExpenses: number;
  netBalance: number;
} {
  let collected = 0;
  let expenses = 0;
  for (const item of custody.items) {
    if (item.type === 'تحصيل_نقدي') collected += Number(item.amount) || 0;
    if (item.type === 'مصروف_طريق') expenses += Number(item.amount) || 0;
  }
  const netBalance = (Number(custody.openingAdvance) || 0) + collected - expenses;
  return {
    collectedAmount: collected,
    approvedExpenses: expenses,
    netBalance,
  };
}

export function buildParcelWhatsAppMessage(
  parcel: Parcel,
  branches: Branch[],
  stage: 'receipt' | 'arrived' | 'delivered',
  target: 'sender' | 'receiver'
): string {
  const fromBranch = branches.find((b) => b.id === parcel.senderBranchId)?.name || 'فرع الإرسال';
  const toBranch = branches.find((b) => b.id === parcel.receiverBranchId)?.name || 'فرع الاستلام';
  const toBranchPhone = branches.find((b) => b.id === parcel.receiverBranchId)?.phone || '';

  const feeLine = `${formatMoney(parcel.shippingFee, parcel.currency)} (${parcel.paymentType})`;
  const codLine =
    parcel.codAmount > 0 ? `\n• مبلغ التحصيل عند التسليم: ${formatMoney(parcel.codAmount, parcel.currency)}` : '';

  const tempDropoffLine = parcel.temporaryDropoff
    ? `\n• تنبيه نقطة مؤقتة: تم التسليم لدى (${parcel.temporaryDropoff.pointName}) — المسؤول: ${parcel.temporaryDropoff.contactName} (${parcel.temporaryDropoff.contactPhone})`
    : '';

  const voucherLines = [
    parcel.parcelVoucherNumber ? `• رقم سند الرسالة/الطرد: ${parcel.parcelVoucherNumber}` : '',
    parcel.receiptVoucherNumber ? `• رقم سند القبض: ${parcel.receiptVoucherNumber}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (stage === 'receipt') {
    if (target === 'sender') {
      return [
        `*سليم للنقل — إشعار استلام طرد*`,
        `الأخ الكريم/ ${parcel.senderName}`,
        `تم استلام طردكم بنجاح لدى (${fromBranch}) وإصدار بوليصة الشحن:`,
        `• رقم التتبع: ${parcel.trackingNumber}`,
        voucherLines,
        `• الوجهة: ${toBranch}`,
        `• المستلم: ${parcel.receiverName} (${parcel.receiverPhone})`,
        `• المحتوى/العدد: ${parcel.parcelType} — ${parcel.description} (${parcel.quantity} قطعة / ${parcel.weightKg} كجم)`,
        `• أجرة النقل: ${feeLine}${codLine}`,
        `شكراً لاختياركم سليم للنقل.`,
      ]
        .filter(Boolean)
        .join('\n');
    }
    return [
      `*سليم للنقل — إشعار شحن طرد وارد إليكم*`,
      `الأخ الكريم/ ${parcel.receiverName}`,
      `نحيطكم علماً بأنه تم شحن طرد مرسل إليكم من الأخ/ ${parcel.senderName} عبر فرع (${fromBranch}):`,
      `• رقم التتبع: ${parcel.trackingNumber}`,
      voucherLines,
      `• نقطة الاستلام: ${toBranch}`,
      `• المحتوى: ${parcel.parcelType} (${parcel.quantity} قطعة)`,
      `• حالة الدفع: ${parcel.paymentType}${codLine}`,
      `سيتم إشعاركم فور وصول الطرد للفرع.`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (stage === 'arrived') {
    return [
      `*سليم للنقل — إشعار وصول طرد*`,
      `الأخ الكريم/ ${target === 'receiver' ? parcel.receiverName : parcel.senderName}`,
      `نبلغكم بوصول الطرد رقم (${parcel.trackingNumber}) إلى (${parcel.temporaryDropoff ? parcel.temporaryDropoff.pointName : toBranch}) وهو جاهز للاستلام.`,
      `• المرسل: ${parcel.senderName}`,
      `• المستلم: ${parcel.receiverName}`,
      `• حالة الدفع: ${parcel.paymentType}${
        parcel.dueAtReceiveAmount && parcel.dueAtReceiveAmount > 0
          ? ` — المتبقي عند الاستلام: ${formatMoney(parcel.dueAtReceiveAmount, parcel.currency)}`
          : parcel.paymentType === 'الدفع عند الاستلام'
          ? ` — المبلغ المطلوب: ${formatMoney(parcel.shippingFee + parcel.codAmount, parcel.currency)}`
          : codLine
      }`,
      toBranchPhone ? `• هاتف الفرع: ${toBranchPhone}` : '',
      tempDropoffLine ? tempDropoffLine.trim() : '',
      `يرجى إبراز الهوية ورقم التتبع عند الاستلام.`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `*سليم للنقل — تأكيد تسليم طرد*`,
    `الأخ الكريم/ ${target === 'sender' ? parcel.senderName : parcel.receiverName}`,
    `تم تسليم الطرد رقم (${parcel.trackingNumber}) بنجاح في (${toBranch}).`,
    `• المستلم: ${parcel.receiverName}`,
    `• تاريخ التسليم: ${formatDateTimeAr(parcel.updatedAt)}`,
    `• إجمالي الرسوم: ${feeLine}`,
    `نتشرف بخدمتكم دائماً — سليم للنقل.`,
  ].join('\n');
}

export function buildTripWhatsAppSummary(
  trip: Trip,
  bookings: TicketBooking[],
  branches: Branch[]
): string {
  const origin = branches.find((b) => b.id === trip.originBranchId)?.name || '';
  const dest = branches.find((b) => b.id === trip.destinationBranchId)?.name || '';
  const activeBookings = bookings.filter((b) => b.tripId === trip.id && b.status !== 'ملغي');
  const totalRevenue = activeBookings.reduce((sum, b) => sum + b.fareAmount, 0);

  return [
    `*سليم للنقل — ملخص رحلة ${trip.tripNumber}*`,
    `• خط السير: ${origin} ← ${dest}`,
    `• التاريخ والانطلاق: ${trip.departureDate} الساعة ${trip.departureTime}`,
    `• المركبة: ${trip.vehicleCode} (${trip.vehiclePlate})`,
    `• السائق: ${trip.driverName} (${trip.driverPhone})`,
    `• عدد الركاب المؤكدين: ${activeBookings.length} / ${trip.totalSeats} مقعد`,
    `• إجمالي إيراد التذاكر: ${formatMoney(totalRevenue, trip.currency)}`,
    `• حالة الرحلة: ${trip.status}`,
  ].join('\n');
}

export function normalizeDigits(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}

export function normalizePhoneForLogin(phone?: string): string {
  if (!phone) return '';
  let digits = normalizeDigits(phone).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00967') && digits.length > 9) {
    digits = digits.slice(5);
  } else if (digits.startsWith('967') && digits.length > 9) {
    digits = digits.slice(3);
  }
  if (digits.startsWith('0') && digits.length >= 9) {
    digits = digits.replace(/^0+/, '');
  }
  return digits;
}

