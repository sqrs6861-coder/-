import type {
  AccountPartyType,
  AccountingEntry,
  BonusRecord,
  Branch,
  CurrencyCode,
  DailySettlement,
  DriverCustody,
  EmploymentContract,
  ExchangeRates,
  Parcel,
  ParcelStatus,
  PayrollSheet,
  ReportPeriodMode,
  StaffMember,
  TicketBooking,
  TransferDestinationType,
  Trip,
  ViolationCategory,
  ViolationRecord,
  ViolationStatus,
  VoucherType,
} from '../types/erp';
import {CURRENCIES} from './closingCalculations';
import {formatDayAndDateAr, getExchangeRateToBaseYer} from './formatters';

export interface ResolvedPeriod {
  mode: ReportPeriodMode;
  startDate: string;
  endDate: string;
  labelAr: string;
}

export function resolvePeriodDates(
  mode: ReportPeriodMode,
  dailyDate: string,
  monthlyMonth: string,
  rangeFrom: string,
  rangeTo: string
): ResolvedPeriod {
  if (mode === 'daily') {
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dailyDate)
      ? dailyDate
      : new Date().toISOString().slice(0, 10);
    return {
      mode,
      startDate: safeDate,
      endDate: safeDate,
      labelAr: `يومي: ${formatDayAndDateAr(safeDate)}`,
    };
  }

  if (mode === 'monthly') {
    const fallbackMonth = new Date().toISOString().slice(0, 7);
    const safeMonth = /^\d{4}-\d{2}$/.test(monthlyMonth) ? monthlyMonth : fallbackMonth;
    const [yStr, mStr] = safeMonth.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const startDate = `${safeMonth}-01`;
    const endDate = `${safeMonth}-${String(lastDay).padStart(2, '0')}`;
    const arabicMonths = [
      'يناير',
      'فبراير',
      'مارس',
      'أبريل',
      'مايو',
      'يونيو',
      'يوليو',
      'أغسطس',
      'سبتمبر',
      'أكتوبر',
      'نوفمبر',
      'ديسمبر',
    ];
    const mName = arabicMonths[Math.max(0, Math.min(11, month - 1))] || mStr;
    return {
      mode,
      startDate,
      endDate,
      labelAr: `شهري: ${mName} ${year} (${startDate} إلى ${endDate})`,
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const f = /^\d{4}-\d{2}-\d{2}$/.test(rangeFrom) ? rangeFrom : today;
  const t = /^\d{4}-\d{2}-\d{2}$/.test(rangeTo) ? rangeTo : today;
  const startDate = f <= t ? f : t;
  const endDate = f <= t ? t : f;
  return {
    mode: 'range',
    startDate,
    endDate,
    labelAr: `فترة محددة: من ${startDate} إلى ${endDate}`,
  };
}

export function convertToYer(amount: number, currency: CurrencyCode, rates: ExchangeRates): number {
  return amount * getExchangeRateToBaseYer(currency, rates);
}

function inDateRange(isoOrDate: string | undefined, startDate: string, endDate: string): boolean {
  if (!isoOrDate) return false;
  const d = isoOrDate.slice(0, 10);
  return d >= startDate && d <= endDate;
}

function getBookingPaidNow(b: TicketBooking): number {
  if (b.paymentMethod === 'آجل') return 0;
  if (typeof b.paidNowAmount === 'number') return b.paidNowAmount;
  if (b.cashPaymentMode === 'عند الإرسال وعند الاستلام' || b.cashPaymentMode === 'عند الركوب أو النزول') {
    return 0;
  }
  return b.fareAmount;
}

function getBookingCollectedTotal(b: TicketBooking): number {
  const paidNow = getBookingPaidNow(b);
  const alightingCollected =
    b.alightingConfirmed && (b.paymentMethod !== 'آجل' || Boolean(b.remainingCollectedAt))
      ? b.remainingAmount || 0
      : 0;
  return Math.min(b.fareAmount, paidNow + alightingCollected);
}

function getParcelDeliveryDate(p: Parcel): string {
  const deliveredEvent = [...p.statusHistory].reverse().find((h) => h.status === 'تم التسليم');
  return (deliveredEvent?.timestamp || p.updatedAt).slice(0, 10);
}

function getParcelPaidAtSend(p: Parcel): number {
  if (p.paymentMethod === 'آجل') return 0;
  if (typeof p.paidAtSendAmount === 'number') return p.paidAtSendAmount;
  if (p.paymentType === 'مدفوع مسبقاً') return p.shippingFee;
  return 0;
}

function getParcelDueAtReceive(p: Parcel): number {
  if (typeof p.dueAtReceiveAmount === 'number') return p.dueAtReceiveAmount;
  if (p.paymentType === 'الدفع عند الاستلام') return p.shippingFee + (p.codAmount || 0);
  return p.codAmount || 0;
}

// ============================================================================
// 1. TRIPS & PASSENGERS PERIOD REPORT (تقرير بالرحلة والركاب)
// ============================================================================

export interface TripCurrencyContribution {
  currency: CurrencyCode;
  ticketCollected: number;
  ticketFaceValue: number;
  ticketCreditOrRemaining: number;
  parcelShipping: number;
  parcelCod: number;
  custodyAdvance: number;
  custodyCollected: number;
  roadExpenses: number;
  netOperating: number;
}

export interface TripReportRow {
  trip: Trip;
  originName: string;
  destinationName: string;
  activePassengersCount: number;
  directTripBookingsCount: number;
  generalAssignedBookingsCount: number;
  occupancyPct: number;
  parcelCount: number;
  custodyCount: number;
  transfersCount: number;
  alightingConfirmedCount: number;
  currencyTotals: Record<CurrencyCode, TripCurrencyContribution>;
  passengers: TicketBooking[];
  parcels: Parcel[];
  custodies: DriverCustody[];
}

export interface TripsPeriodReport {
  startDate: string;
  endDate: string;
  rows: TripReportRow[];
  unassignedGeneralBookings: TicketBooking[];
  totalsByCurrency: Record<CurrencyCode, TripCurrencyContribution>;
  totalTrips: number;
  totalPassengers: number;
  totalSeatsCapacity: number;
  overallOccupancyPct: number;
  totalParcelsOnTrips: number;
  totalTransfers: number;
}

export function buildTripsPeriodReport(params: {
  trips: Trip[];
  bookings: TicketBooking[];
  parcels: Parcel[];
  custodies: DriverCustody[];
  branches: Branch[];
  startDate: string;
  endDate: string;
  branchScopeId: string;
  currencyScope: 'ALL' | CurrencyCode;
  selectedTripId?: string;
}): TripsPeriodReport {
  const {
    trips,
    bookings,
    parcels,
    custodies,
    branches,
    startDate,
    endDate,
    branchScopeId,
    currencyScope,
    selectedTripId,
  } = params;

  const branchName = (id?: string) => branches.find((b) => b.id === id)?.name || id || '—';
  const emptyTripCurrency = (cur: CurrencyCode): TripCurrencyContribution => ({
    currency: cur,
    ticketCollected: 0,
    ticketFaceValue: 0,
    ticketCreditOrRemaining: 0,
    parcelShipping: 0,
    parcelCod: 0,
    custodyAdvance: 0,
    custodyCollected: 0,
    roadExpenses: 0,
    netOperating: 0,
  });

  const filteredTrips = trips
    .filter((t) => {
      if (!inDateRange(t.departureDate, startDate, endDate)) return false;
      if (
        branchScopeId !== 'ALL' &&
        t.originBranchId !== branchScopeId &&
        t.destinationBranchId !== branchScopeId
      ) {
        return false;
      }
      if (currencyScope !== 'ALL' && t.currency !== currencyScope) return false;
      if (selectedTripId && selectedTripId !== 'ALL' && t.id !== selectedTripId) return false;
      return true;
    })
    .sort((a, b) => (a.departureDate + a.departureTime).localeCompare(b.departureDate + b.departureTime));

  const totalsByCurrency = {
    YER: emptyTripCurrency('YER'),
    YER_NEW: emptyTripCurrency('YER_NEW'),
    SAR: emptyTripCurrency('SAR'),
    USD: emptyTripCurrency('USD'),
  } as Record<CurrencyCode, TripCurrencyContribution>;

  let totalPassengers = 0;
  let totalSeatsCapacity = 0;
  let totalParcelsOnTrips = 0;
  let totalTransfers = 0;

  const rows: TripReportRow[] = filteredTrips.map((trip) => {
    const tripBookings = bookings.filter((b) => b.tripId === trip.id && b.status !== 'ملغي');
    const tripParcels = parcels.filter((p) => p.tripId === trip.id && p.status !== 'مرتجع/معلق');
    const tripCustodies = custodies.filter((c) => c.tripId === trip.id);

    const currencyTotals = {
      YER: emptyTripCurrency('YER'),
      YER_NEW: emptyTripCurrency('YER_NEW'),
      SAR: emptyTripCurrency('SAR'),
      USD: emptyTripCurrency('USD'),
    } as Record<CurrencyCode, TripCurrencyContribution>;

    for (const b of tripBookings) {
      const c = currencyTotals[b.currency];
      const collected = getBookingCollectedTotal(b);
      const remainingUnpaid = Math.max(0, b.fareAmount - collected);
      c.ticketFaceValue += b.fareAmount;
      c.ticketCollected += collected;
      c.ticketCreditOrRemaining += remainingUnpaid;
    }

    for (const p of tripParcels) {
      const c = currencyTotals[p.currency];
      c.parcelShipping += p.shippingFee;
      c.parcelCod += p.codAmount || 0;
    }

    for (const cs of tripCustodies) {
      const c = currencyTotals[cs.currency];
      c.custodyAdvance += cs.openingAdvance;
      c.custodyCollected += cs.collectedAmount;
      c.roadExpenses += cs.approvedExpenses;
    }

    for (const cur of CURRENCIES) {
      const c = currencyTotals[cur];
      c.netOperating = c.ticketCollected + c.parcelShipping - c.roadExpenses;
      const g = totalsByCurrency[cur];
      g.ticketFaceValue += c.ticketFaceValue;
      g.ticketCollected += c.ticketCollected;
      g.ticketCreditOrRemaining += c.ticketCreditOrRemaining;
      g.parcelShipping += c.parcelShipping;
      g.parcelCod += c.parcelCod;
      g.custodyAdvance += c.custodyAdvance;
      g.custodyCollected += c.custodyCollected;
      g.roadExpenses += c.roadExpenses;
      g.netOperating += c.netOperating;
    }

    const activePassengersCount = tripBookings.length;
    const generalAssignedBookingsCount = tripBookings.filter((b) => b.bookingType === 'general').length;
    const directTripBookingsCount = activePassengersCount - generalAssignedBookingsCount;
    const occupancyPct = Math.min(100, Math.round((activePassengersCount / Math.max(trip.totalSeats, 1)) * 100));
    const transfersCount = trip.transferHistory?.length || 0;
    const alightingConfirmedCount = tripBookings.filter((b) => b.alightingConfirmed).length;

    totalPassengers += activePassengersCount;
    totalSeatsCapacity += trip.totalSeats;
    totalParcelsOnTrips += tripParcels.length;
    totalTransfers += transfersCount;

    return {
      trip,
      originName: branchName(trip.originBranchId),
      destinationName: branchName(trip.destinationBranchId),
      activePassengersCount,
      directTripBookingsCount,
      generalAssignedBookingsCount,
      occupancyPct,
      parcelCount: tripParcels.length,
      custodyCount: tripCustodies.length,
      transfersCount,
      alightingConfirmedCount,
      currencyTotals,
      passengers: tripBookings,
      parcels: tripParcels,
      custodies: tripCustodies,
    };
  });

  const unassignedGeneralBookings = bookings.filter((b) => {
    if (b.status === 'ملغي' || b.tripId) return false;
    if (!inDateRange(b.createdAt, startDate, endDate)) return false;
    if (
      branchScopeId !== 'ALL' &&
      b.branchId !== branchScopeId &&
      b.originBranchId !== branchScopeId &&
      b.destinationBranchId !== branchScopeId
    ) {
      return false;
    }
    if (currencyScope !== 'ALL' && b.currency !== currencyScope) return false;
    return true;
  });

  return {
    startDate,
    endDate,
    rows,
    unassignedGeneralBookings,
    totalsByCurrency,
    totalTrips: rows.length,
    totalPassengers,
    totalSeatsCapacity,
    overallOccupancyPct:
      totalSeatsCapacity > 0 ? Math.min(100, Math.round((totalPassengers / totalSeatsCapacity) * 100)) : 0,
    totalParcelsOnTrips,
    totalTransfers,
  };
}

// ============================================================================
// 1B. BUSES PERFORMANCE & FINANCIAL REPORT (تقرير بحسب الحافلات)
// ============================================================================

export interface BusCurrencyContribution {
  currency: CurrencyCode;
  ticketCollected: number;
  ticketFaceValue: number;
  parcelShipping: number;
  custodyAdvance: number;
  roadExpenses: number;
  netOperating: number;
}

export interface BusReportRow {
  vehicleCode: string;
  vehiclePlate: string;
  drivers: string[];
  routes: string[];
  tripCount: number;
  totalSeatsCapacity: number;
  activePassengersCount: number;
  occupancyPct: number;
  parcelCount: number;
  custodyCount: number;
  transfersCount: number;
  currencyTotals: Record<CurrencyCode, BusCurrencyContribution>;
  consolidatedRevenueYer: number;
  consolidatedExpensesYer: number;
  consolidatedNetYer: number;
  trips: Trip[];
}

export interface BusesPeriodReport {
  startDate: string;
  endDate: string;
  rows: BusReportRow[];
  totalsByCurrency: Record<CurrencyCode, BusCurrencyContribution>;
  totalBuses: number;
  totalTrips: number;
  totalPassengers: number;
  totalSeatsCapacity: number;
  overallOccupancyPct: number;
  totalParcels: number;
  consolidatedRevenueYer: number;
  consolidatedExpensesYer: number;
  consolidatedNetYer: number;
}

export function buildBusesPeriodReport(params: {
  trips: Trip[];
  bookings: TicketBooking[];
  parcels: Parcel[];
  custodies: DriverCustody[];
  exchangeRates: ExchangeRates;
  startDate: string;
  endDate: string;
  branchScopeId: string;
  currencyScope: 'ALL' | CurrencyCode;
  selectedVehicleCode?: string;
}): BusesPeriodReport {
  const {
    trips,
    bookings,
    parcels,
    custodies,
    exchangeRates,
    startDate,
    endDate,
    branchScopeId,
    currencyScope,
    selectedVehicleCode,
  } = params;

  const emptyBusCur = (cur: CurrencyCode): BusCurrencyContribution => ({
    currency: cur,
    ticketCollected: 0,
    ticketFaceValue: 0,
    parcelShipping: 0,
    custodyAdvance: 0,
    roadExpenses: 0,
    netOperating: 0,
  });

  const makeEmptyCurrencies = (): Record<CurrencyCode, BusCurrencyContribution> => ({
    YER: emptyBusCur('YER'),
    YER_NEW: emptyBusCur('YER_NEW'),
    SAR: emptyBusCur('SAR'),
    USD: emptyBusCur('USD'),
  });

  const matchedTrips = trips.filter((t) => {
    if (!inDateRange(t.departureDate, startDate, endDate)) return false;
    if (
      branchScopeId !== 'ALL' &&
      t.originBranchId !== branchScopeId &&
      t.destinationBranchId !== branchScopeId
    ) {
      return false;
    }
    if (currencyScope !== 'ALL' && t.currency !== currencyScope) return false;
    if (
      selectedVehicleCode &&
      selectedVehicleCode !== 'ALL' &&
      (t.vehicleCode || '').trim() !== selectedVehicleCode.trim()
    ) {
      return false;
    }
    return true;
  });

  const busMap = new Map<
    string,
    {
      vehicleCode: string;
      vehiclePlate: string;
      drivers: Set<string>;
      routes: Set<string>;
      trips: Trip[];
      totalSeatsCapacity: number;
      activePassengersCount: number;
      parcelCount: number;
      custodyCount: number;
      transfersCount: number;
      currencyTotals: Record<CurrencyCode, BusCurrencyContribution>;
    }
  >();

  for (const trip of matchedTrips) {
    const code = (trip.vehicleCode || '').trim() || 'حافلة غير محددة';
    if (!busMap.has(code)) {
      busMap.set(code, {
        vehicleCode: code,
        vehiclePlate: trip.vehiclePlate || '—',
        drivers: new Set<string>(),
        routes: new Set<string>(),
        trips: [],
        totalSeatsCapacity: 0,
        activePassengersCount: 0,
        parcelCount: 0,
        custodyCount: 0,
        transfersCount: 0,
        currencyTotals: makeEmptyCurrencies(),
      });
    }
    const bucket = busMap.get(code)!;
    bucket.trips.push(trip);
    if (trip.vehiclePlate && (!bucket.vehiclePlate || bucket.vehiclePlate === '—')) {
      bucket.vehiclePlate = trip.vehiclePlate;
    }
    if (trip.driverName) bucket.drivers.add(trip.driverName.trim());
    if (trip.routeLabel) bucket.routes.add(trip.routeLabel.trim());
    bucket.totalSeatsCapacity += trip.totalSeats || 0;
    bucket.transfersCount += trip.transferHistory?.length || 0;

    const tripBookings = bookings.filter((b) => b.tripId === trip.id && b.status !== 'ملغي');
    const tripParcels = parcels.filter((p) => p.tripId === trip.id && p.status !== 'مرتجع/معلق');
    const tripCustodies = custodies.filter((c) => c.tripId === trip.id);

    bucket.activePassengersCount += tripBookings.length;
    bucket.parcelCount += tripParcels.length;
    bucket.custodyCount += tripCustodies.length;

    for (const b of tripBookings) {
      if (currencyScope !== 'ALL' && b.currency !== currencyScope) continue;
      const c = bucket.currencyTotals[b.currency];
      c.ticketFaceValue += b.fareAmount;
      c.ticketCollected += getBookingCollectedTotal(b);
    }

    for (const p of tripParcels) {
      if (currencyScope !== 'ALL' && p.currency !== currencyScope) continue;
      bucket.currencyTotals[p.currency].parcelShipping += p.shippingFee;
    }

    for (const cs of tripCustodies) {
      if (currencyScope !== 'ALL' && cs.currency !== currencyScope) continue;
      const c = bucket.currencyTotals[cs.currency];
      c.custodyAdvance += cs.openingAdvance;
      c.roadExpenses += cs.approvedExpenses;
    }
  }

  const totalsByCurrency = makeEmptyCurrencies();
  let totalTrips = 0;
  let totalPassengers = 0;
  let totalSeatsCapacity = 0;
  let totalParcels = 0;
  let consolidatedRevenueYer = 0;
  let consolidatedExpensesYer = 0;

  const rows: BusReportRow[] = Array.from(busMap.values())
    .map((b) => {
      let revYer = 0;
      let expYer = 0;
      for (const cur of CURRENCIES) {
        const c = b.currencyTotals[cur];
        c.netOperating = c.ticketCollected + c.parcelShipping - c.roadExpenses;
        revYer += convertToYer(c.ticketCollected + c.parcelShipping, cur, exchangeRates);
        expYer += convertToYer(c.roadExpenses, cur, exchangeRates);

        const g = totalsByCurrency[cur];
        g.ticketFaceValue += c.ticketFaceValue;
        g.ticketCollected += c.ticketCollected;
        g.parcelShipping += c.parcelShipping;
        g.custodyAdvance += c.custodyAdvance;
        g.roadExpenses += c.roadExpenses;
        g.netOperating += c.netOperating;
      }

      totalTrips += b.trips.length;
      totalPassengers += b.activePassengersCount;
      totalSeatsCapacity += b.totalSeatsCapacity;
      totalParcels += b.parcelCount;
      consolidatedRevenueYer += revYer;
      consolidatedExpensesYer += expYer;

      const occupancyPct =
        b.totalSeatsCapacity > 0
          ? Math.min(100, Math.round((b.activePassengersCount / b.totalSeatsCapacity) * 100))
          : 0;

      return {
        vehicleCode: b.vehicleCode,
        vehiclePlate: b.vehiclePlate,
        drivers: Array.from(b.drivers),
        routes: Array.from(b.routes),
        tripCount: b.trips.length,
        totalSeatsCapacity: b.totalSeatsCapacity,
        activePassengersCount: b.activePassengersCount,
        occupancyPct,
        parcelCount: b.parcelCount,
        custodyCount: b.custodyCount,
        transfersCount: b.transfersCount,
        currencyTotals: b.currencyTotals,
        consolidatedRevenueYer: revYer,
        consolidatedExpensesYer: expYer,
        consolidatedNetYer: revYer - expYer,
        trips: b.trips.sort((a, x) => a.departureDate.localeCompare(x.departureDate)),
      };
    })
    .sort((a, b) => b.consolidatedNetYer - a.consolidatedNetYer);

  return {
    startDate,
    endDate,
    rows,
    totalsByCurrency,
    totalBuses: rows.length,
    totalTrips,
    totalPassengers,
    totalSeatsCapacity,
    overallOccupancyPct:
      totalSeatsCapacity > 0 ? Math.min(100, Math.round((totalPassengers / totalSeatsCapacity) * 100)) : 0,
    totalParcels,
    consolidatedRevenueYer,
    consolidatedExpensesYer,
    consolidatedNetYer: consolidatedRevenueYer - consolidatedExpensesYer,
  };
}

// ============================================================================
// 2. PARCELS & LOGISTICS PERIOD REPORT (تقارير الطرود والشحن)
// ============================================================================

export interface ParcelRouteSummaryRow {
  routeKey: string;
  senderBranchName: string;
  receiverBranchName: string;
  currency: CurrencyCode;
  count: number;
  deliveredCount: number;
  tempDropoffCount: number;
  totalWeightKg: number;
  totalShippingFee: number;
  totalCodAmount: number;
}

export interface ParcelCurrencySummary {
  currency: CurrencyCode;
  parcelCount: number;
  totalShippingFee: number;
  paidAtSendTotal: number;
  codShippingDueTotal: number;
  codGoodsTotal: number;
  transferCount: number;
  transferAmount: number;
  creditCount: number;
  creditAmount: number;
}

export interface ParcelsPeriodReport {
  startDate: string;
  endDate: string;
  parcels: Parcel[];
  statusCounts: Record<ParcelStatus, number>;
  routeRows: ParcelRouteSummaryRow[];
  currencyTotals: Record<CurrencyCode, ParcelCurrencySummary>;
  temporaryDropoffParcels: Parcel[];
  branchConfirmedCount: number;
  deliveredCount: number;
}

export function buildParcelsPeriodReport(params: {
  parcels: Parcel[];
  branches: Branch[];
  startDate: string;
  endDate: string;
  branchScopeId: string;
  currencyScope: 'ALL' | CurrencyCode;
}): ParcelsPeriodReport {
  const {parcels, branches, startDate, endDate, branchScopeId, currencyScope} = params;
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;

  const matched = parcels
    .filter((p) => {
      const createdIn = inDateRange(p.createdAt, startDate, endDate);
      const deliveredIn = p.status === 'تم التسليم' && inDateRange(getParcelDeliveryDate(p), startDate, endDate);
      if (!createdIn && !deliveredIn) return false;
      if (
        branchScopeId !== 'ALL' &&
        p.senderBranchId !== branchScopeId &&
        p.receiverBranchId !== branchScopeId
      ) {
        return false;
      }
      if (currencyScope !== 'ALL' && p.currency !== currencyScope) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const statusCounts: Record<ParcelStatus, number> = {
    مستلم: 0,
    'في الطريق': 0,
    'واصل للفرع': 0,
    'واصل لنقطة مؤقتة': 0,
    'جاهز للتسليم': 0,
    'تم التسليم': 0,
    'مرتجع/معلق': 0,
  };

  const emptyParcelCur = (cur: CurrencyCode): ParcelCurrencySummary => ({
    currency: cur,
    parcelCount: 0,
    totalShippingFee: 0,
    paidAtSendTotal: 0,
    codShippingDueTotal: 0,
    codGoodsTotal: 0,
    transferCount: 0,
    transferAmount: 0,
    creditCount: 0,
    creditAmount: 0,
  });

  const currencyTotals: Record<CurrencyCode, ParcelCurrencySummary> = {
    YER: emptyParcelCur('YER'),
    YER_NEW: emptyParcelCur('YER_NEW'),
    SAR: emptyParcelCur('SAR'),
    USD: emptyParcelCur('USD'),
  };

  const routeMap = new Map<string, ParcelRouteSummaryRow>();
  const temporaryDropoffParcels: Parcel[] = [];
  let branchConfirmedCount = 0;

  for (const p of matched) {
    statusCounts[p.status] = (statusCounts[p.status] || 0) + 1;
    if (p.branchArrivalConfirmed) branchConfirmedCount += 1;
    if (p.temporaryDropoff) temporaryDropoffParcels.push(p);

    const curSummary = currencyTotals[p.currency];
    curSummary.parcelCount += 1;
    if (p.status !== 'مرتجع/معلق') {
      curSummary.totalShippingFee += p.shippingFee;
      const paidSend = getParcelPaidAtSend(p);
      curSummary.paidAtSendTotal += paidSend;
      const dueRec = getParcelDueAtReceive(p);
      const codGoods = p.codAmount || 0;
      const codShip = Math.max(0, dueRec - codGoods);
      curSummary.codShippingDueTotal += codShip;
      curSummary.codGoodsTotal += codGoods;

      if (p.paymentMethod === 'تحويل' || p.paymentMethod === 'حوالة') {
        curSummary.transferCount += 1;
        curSummary.transferAmount += p.shippingFee;
      }
      if (p.paymentMethod === 'آجل') {
        curSummary.creditCount += 1;
        curSummary.creditAmount += p.shippingFee;
      }
    }

    const rKey = `${p.senderBranchId}|${p.receiverBranchId}|${p.currency}`;
    const existing = routeMap.get(rKey) || {
      routeKey: rKey,
      senderBranchName: branchName(p.senderBranchId),
      receiverBranchName: branchName(p.receiverBranchId),
      currency: p.currency,
      count: 0,
      deliveredCount: 0,
      tempDropoffCount: 0,
      totalWeightKg: 0,
      totalShippingFee: 0,
      totalCodAmount: 0,
    };
    existing.count += 1;
    if (p.status === 'تم التسليم') existing.deliveredCount += 1;
    if (p.temporaryDropoff) existing.tempDropoffCount += 1;
    existing.totalWeightKg += p.weightKg || 0;
    if (p.status !== 'مرتجع/معلق') {
      existing.totalShippingFee += p.shippingFee;
      existing.totalCodAmount += p.codAmount || 0;
    }
    routeMap.set(rKey, existing);
  }

  return {
    startDate,
    endDate,
    parcels: matched,
    statusCounts,
    routeRows: Array.from(routeMap.values()).sort((a, b) => b.count - a.count),
    currencyTotals,
    temporaryDropoffParcels,
    branchConfirmedCount,
    deliveredCount: statusCounts['تم التسليم'],
  };
}

// ============================================================================
// 3. BRANCHES & SETTLEMENTS PERIOD REPORT (تقارير الفروع والتسويات)
// ============================================================================

export interface BranchPeriodCurrencySummary {
  currency: CurrencyCode;
  ticketRevenue: number;
  parcelRevenue: number;
  parcelCodGoods: number;
  otherReceipts: number;
  totalRevenue: number;
  voucherExpenses: number;
  custodyDisbursed: number;
  totalExpenses: number;
  expectedNet: number;
  remittedAmount: number;
  variance: number;
}

export interface BranchPeriodRow {
  branch: Branch;
  settlementsCount: number;
  approvedSettlementsCount: number;
  varianceSettlementsCount: number;
  activityCount: number;
  currencies: Record<CurrencyCode, BranchPeriodCurrencySummary>;
}

export interface BranchesPeriodReport {
  startDate: string;
  endDate: string;
  rows: BranchPeriodRow[];
  totalsByCurrency: Record<CurrencyCode, BranchPeriodCurrencySummary>;
  settlementsInPeriod: DailySettlement[];
}

export function buildBranchesPeriodReport(params: {
  branches: Branch[];
  bookings: TicketBooking[];
  parcels: Parcel[];
  accounting: AccountingEntry[];
  custodies: DriverCustody[];
  settlements: DailySettlement[];
  startDate: string;
  endDate: string;
  branchScopeId: string;
}): BranchesPeriodReport {
  const {
    branches,
    bookings,
    parcels,
    accounting,
    custodies,
    settlements,
    startDate,
    endDate,
    branchScopeId,
  } = params;

  const visibleBranches =
    branchScopeId === 'ALL' ? branches : branches.filter((b) => b.id === branchScopeId);

  const emptyBranchCur = (cur: CurrencyCode): BranchPeriodCurrencySummary => ({
    currency: cur,
    ticketRevenue: 0,
    parcelRevenue: 0,
    parcelCodGoods: 0,
    otherReceipts: 0,
    totalRevenue: 0,
    voucherExpenses: 0,
    custodyDisbursed: 0,
    totalExpenses: 0,
    expectedNet: 0,
    remittedAmount: 0,
    variance: 0,
  });

  const totalsByCurrency = {
    YER: emptyBranchCur('YER'),
    YER_NEW: emptyBranchCur('YER_NEW'),
    SAR: emptyBranchCur('SAR'),
    USD: emptyBranchCur('USD'),
  } as Record<CurrencyCode, BranchPeriodCurrencySummary>;

  const settlementsInPeriod = settlements.filter(
    (s) =>
      inDateRange(s.date, startDate, endDate) &&
      (branchScopeId === 'ALL' || s.branchId === branchScopeId)
  );

  const rows: BranchPeriodRow[] = visibleBranches.map((branch) => {
    const branchSettlements = settlementsInPeriod.filter((s) => s.branchId === branch.id);
    const currencies = {
      YER: emptyBranchCur('YER'),
      YER_NEW: emptyBranchCur('YER_NEW'),
      SAR: emptyBranchCur('SAR'),
      USD: emptyBranchCur('USD'),
    } as Record<CurrencyCode, BranchPeriodCurrencySummary>;

    let activityCount = 0;

    for (const cur of CURRENCIES) {
      const c = currencies[cur];

      // Ticket paid-now revenues at this branch
      const issuedTickets = bookings.filter(
        (b) =>
          b.branchId === branch.id &&
          b.currency === cur &&
          b.status !== 'ملغي' &&
          inDateRange(b.createdAt, startDate, endDate)
      );
      const paidNowTickets = issuedTickets.reduce((s, b) => s + getBookingPaidNow(b), 0);

      // Alighting collected remaining balances at this branch
      const alightingCollected = bookings.filter(
        (b) =>
          b.currency === cur &&
          b.status !== 'ملغي' &&
          b.alightingConfirmed &&
          inDateRange(b.remainingCollectedAt || b.alightingConfirmedAt, startDate, endDate) &&
          (b.alightingBranchId || b.destinationBranchId) === branch.id &&
          (b.remainingAmount || 0) > 0 &&
          (b.paymentMethod !== 'آجل' || Boolean(b.remainingCollectedAt))
      );
      const alightingRevenue = alightingCollected.reduce((s, b) => s + (b.remainingAmount || 0), 0);
      c.ticketRevenue = paidNowTickets + alightingRevenue;
      activityCount += issuedTickets.filter((b) => getBookingPaidNow(b) > 0).length + alightingCollected.length;

      // Parcels paid at sending + COD collected on delivery
      const sentParcels = parcels.filter(
        (p) =>
          p.currency === cur &&
          p.status !== 'مرتجع/معلق' &&
          p.senderBranchId === branch.id &&
          inDateRange(p.createdAt, startDate, endDate) &&
          getParcelPaidAtSend(p) > 0
      );
      const prepaidParcelTotal = sentParcels.reduce((s, p) => s + getParcelPaidAtSend(p), 0);

      const codDelivered = parcels.filter(
        (p) =>
          p.currency === cur &&
          p.status === 'تم التسليم' &&
          p.receiverBranchId === branch.id &&
          inDateRange(getParcelDeliveryDate(p), startDate, endDate) &&
          getParcelDueAtReceive(p) > 0
      );
      let codShipTotal = 0;
      let codGoodsTotal = 0;
      for (const p of codDelivered) {
        const goods = p.codAmount || 0;
        const due = getParcelDueAtReceive(p);
        codGoodsTotal += goods;
        codShipTotal += Math.max(0, due - goods);
      }
      c.parcelRevenue = prepaidParcelTotal + codShipTotal;
      c.parcelCodGoods = codGoodsTotal;
      activityCount += sentParcels.length + codDelivered.length;

      // Accounting manual receipts & expenses / custody vouchers
      const branchAcc = accounting.filter(
        (a) =>
          a.branchId === branch.id &&
          a.currency === cur &&
          inDateRange(a.date, startDate, endDate)
      );
      const manualReceipts = branchAcc.filter(
        (a) =>
          a.voucherType === 'سند قبض' &&
          a.debit > 0 &&
          (!a.referenceModule || a.referenceModule === 'manual')
      );
      c.otherReceipts = manualReceipts.reduce((s, a) => s + a.debit, 0);

      const expenseVouchers = branchAcc.filter((a) => a.voucherType === 'سند صرف' && a.credit > 0);
      c.voucherExpenses = expenseVouchers.reduce((s, a) => s + a.credit, 0);

      const custodyVouchers = branchAcc.filter((a) => a.voucherType === 'قيد عهدة' && a.credit > 0);
      const custodyVoucherSum = custodyVouchers.reduce((s, a) => s + a.credit, 0);

      const branchCustodies = custodies.filter(
        (cs) =>
          cs.branchId === branch.id &&
          cs.currency === cur &&
          inDateRange(cs.openedAt, startDate, endDate)
      );
      const extraCustody = branchCustodies
        .filter((cs) => !custodyVouchers.some((v) => v.referenceId === cs.id))
        .reduce((s, cs) => s + cs.openingAdvance, 0);

      c.custodyDisbursed = custodyVoucherSum + extraCustody;
      c.totalExpenses = c.voucherExpenses + c.custodyDisbursed;
      c.totalRevenue = c.ticketRevenue + c.parcelRevenue + c.parcelCodGoods + c.otherReceipts;
      c.expectedNet = c.totalRevenue - c.totalExpenses;
      activityCount += manualReceipts.length + expenseVouchers.length + branchCustodies.length;

      // Actual remitted amounts recorded in settlements during this period
      for (const stl of branchSettlements) {
        const sCur = stl.currencyTotals.find((ct) => ct.currency === cur);
        if (sCur) {
          c.remittedAmount += sCur.remittedAmount;
        }
      }
      c.variance = c.remittedAmount - c.expectedNet;

      const g = totalsByCurrency[cur];
      g.ticketRevenue += c.ticketRevenue;
      g.parcelRevenue += c.parcelRevenue;
      g.parcelCodGoods += c.parcelCodGoods;
      g.otherReceipts += c.otherReceipts;
      g.totalRevenue += c.totalRevenue;
      g.voucherExpenses += c.voucherExpenses;
      g.custodyDisbursed += c.custodyDisbursed;
      g.totalExpenses += c.totalExpenses;
      g.expectedNet += c.expectedNet;
      g.remittedAmount += c.remittedAmount;
      g.variance += c.variance;
    }

    return {
      branch,
      settlementsCount: branchSettlements.length,
      approvedSettlementsCount: branchSettlements.filter((s) => s.reviewStatus === 'معتمد ومطابق').length,
      varianceSettlementsCount: branchSettlements.filter((s) => s.reviewStatus === 'يوجد فرق للتسوية').length,
      activityCount,
      currencies,
    };
  });

  return {
    startDate,
    endDate,
    rows,
    totalsByCurrency,
    settlementsInPeriod: settlementsInPeriod.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

// ============================================================================
// 4. DRIVER CUSTODY & ROAD EXPENSES PERIOD REPORT (تقارير العهد ومصاريف الطريق)
// ============================================================================

export interface CustodyCategoryRow {
  category: string;
  currency: CurrencyCode;
  itemCount: number;
  totalAmount: number;
}

export interface CustodyCurrencySummary {
  currency: CurrencyCode;
  custodyCount: number;
  openCount: number;
  closedCount: number;
  openingAdvanceTotal: number;
  collectedTotal: number;
  approvedExpensesTotal: number;
  netBalanceTotal: number;
}

export interface CustodyPeriodReport {
  startDate: string;
  endDate: string;
  custodies: DriverCustody[];
  categoryRows: CustodyCategoryRow[];
  currencyTotals: Record<CurrencyCode, CustodyCurrencySummary>;
}

export function buildCustodyPeriodReport(params: {
  custodies: DriverCustody[];
  startDate: string;
  endDate: string;
  branchScopeId: string;
  currencyScope: 'ALL' | CurrencyCode;
}): CustodyPeriodReport {
  const {custodies, startDate, endDate, branchScopeId, currencyScope} = params;

  const matched = custodies
    .filter((c) => {
      const openedIn = inDateRange(c.openedAt, startDate, endDate);
      const closedIn = inDateRange(c.closedAt, startDate, endDate);
      if (!openedIn && !closedIn) return false;
      if (branchScopeId !== 'ALL' && c.branchId !== branchScopeId) return false;
      if (currencyScope !== 'ALL' && c.currency !== currencyScope) return false;
      return true;
    })
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt));

  const emptyCur = (cur: CurrencyCode): CustodyCurrencySummary => ({
    currency: cur,
    custodyCount: 0,
    openCount: 0,
    closedCount: 0,
    openingAdvanceTotal: 0,
    collectedTotal: 0,
    approvedExpensesTotal: 0,
    netBalanceTotal: 0,
  });

  const currencyTotals: Record<CurrencyCode, CustodyCurrencySummary> = {
    YER: emptyCur('YER'),
    YER_NEW: emptyCur('YER_NEW'),
    SAR: emptyCur('SAR'),
    USD: emptyCur('USD'),
  };

  const catMap = new Map<string, CustodyCategoryRow>();

  for (const c of matched) {
    const s = currencyTotals[c.currency];
    s.custodyCount += 1;
    if (c.status === 'مغلقة ومرحلة') s.closedCount += 1;
    else s.openCount += 1;
    s.openingAdvanceTotal += c.openingAdvance;
    s.collectedTotal += c.collectedAmount;
    s.approvedExpensesTotal += c.approvedExpenses;
    s.netBalanceTotal += c.netBalance;

    for (const item of c.items) {
      if (item.type !== 'مصروف_طريق') continue;
      const key = `${item.category}|${item.currency}`;
      const existing = catMap.get(key) || {
        category: item.category,
        currency: item.currency,
        itemCount: 0,
        totalAmount: 0,
      };
      existing.itemCount += 1;
      existing.totalAmount += item.amount;
      catMap.set(key, existing);
    }
  }

  return {
    startDate,
    endDate,
    custodies: matched,
    categoryRows: Array.from(catMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
    currencyTotals,
  };
}

// ============================================================================
// 5. HR STAFF & CONTRACTS REPORT (تقارير الموظفين والسائقين والعقود)
// ============================================================================

export interface HrContractsReport {
  startDate: string;
  endDate: string;
  staff: StaffMember[];
  contracts: EmploymentContract[];
  activeStaffCount: number;
  driversCount: number;
  employeesCount: number;
  missingDocsCount: number;
  monthlyPayrollByCurrency: Record<CurrencyCode, number>;
  activeContractsCount: number;
  renewedContractsCount: number;
  expiredContractsCount: number;
  expiringSoonContracts: EmploymentContract[];
  contractsStartedInPeriod: EmploymentContract[];
}

export function buildHrContractsReport(params: {
  staff: StaffMember[];
  contracts: EmploymentContract[];
  startDate: string;
  endDate: string;
  branchScopeId: string;
  currencyScope: 'ALL' | CurrencyCode;
}): HrContractsReport {
  const {staff, contracts, startDate, endDate, branchScopeId, currencyScope} = params;

  const visibleStaff = staff.filter((s) => {
    if (branchScopeId !== 'ALL' && s.branchId !== branchScopeId) return false;
    if (currencyScope !== 'ALL' && s.currency !== currencyScope) return false;
    return true;
  });

  const visibleContracts = contracts.filter((c) => {
    if (branchScopeId !== 'ALL' && c.branchId !== branchScopeId) return false;
    if (currencyScope !== 'ALL' && c.currency !== currencyScope) return false;
    return true;
  });

  const monthlyPayrollByCurrency: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
  let activeStaffCount = 0;
  let driversCount = 0;
  let employeesCount = 0;
  let missingDocsCount = 0;

  for (const s of visibleStaff) {
    if (s.isActive) {
      activeStaffCount += 1;
      monthlyPayrollByCurrency[s.currency] += s.monthlySalary || 0;
    }
    if (s.category === 'سائق') driversCount += 1;
    else employeesCount += 1;
    if (!s.photoDataUrl || !s.idCardPhotoDataUrl) missingDocsCount += 1;
  }

  const endObj = new Date(`${endDate}T00:00:00Z`);
  endObj.setUTCDate(endObj.getUTCDate() + 45);
  const plus45 = endObj.toISOString().slice(0, 10);

  const expiringSoonContracts = visibleContracts.filter(
    (c) =>
      c.status !== 'منتهي' &&
      c.status !== 'منهي' &&
      c.endDate >= startDate &&
      c.endDate <= plus45
  );

  const contractsStartedInPeriod = visibleContracts.filter((c) =>
    inDateRange(c.startDate, startDate, endDate)
  );

  return {
    startDate,
    endDate,
    staff: visibleStaff,
    contracts: visibleContracts,
    activeStaffCount,
    driversCount,
    employeesCount,
    missingDocsCount,
    monthlyPayrollByCurrency,
    activeContractsCount: visibleContracts.filter((c) => c.status === 'ساري').length,
    renewedContractsCount: visibleContracts.filter((c) => c.status === 'مجدد').length,
    expiredContractsCount: visibleContracts.filter((c) => c.status === 'منتهي' || c.status === 'منهي').length,
    expiringSoonContracts,
    contractsStartedInPeriod,
  };
}

// ============================================================================
// 6. FINANCIAL ACCOUNTING REPORTS (تقارير المحاسبة المالية)
// ============================================================================

export interface IncomeStatementCurrencyRow {
  currency: CurrencyCode;
  ticketSalesRevenue: number;
  parcelShippingRevenue: number;
  otherOperatingRevenue: number;
  totalRevenue: number;
  branchExpenseVouchers: number;
  driverRoadExpenses: number;
  totalOperatingExpenses: number;
  netOperatingIncome: number;
  profitMarginPct: number;
  consolidatedRevenueYer: number;
  consolidatedExpensesYer: number;
  consolidatedNetYer: number;
}

export interface TrialBalanceRow {
  key: string;
  accountPartyType: AccountPartyType;
  partyName: string;
  currency: CurrencyCode;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebitBalance: number;
  closingCreditBalance: number;
  entryCount: number;
}

export interface TransferDestinationSummary {
  key: string;
  destinationType: TransferDestinationType | 'other';
  targetName: string;
  currency: CurrencyCode;
  ticketsCount: number;
  parcelsCount: number;
  totalAmount: number;
}

export interface ReceivableAgingRow {
  id: string;
  source: 'تذكرة' | 'طرد';
  referenceNumber: string;
  partyName: string;
  phone: string;
  branchName: string;
  date: string;
  paymentLabel: string;
  amountDue: number;
  currency: CurrencyCode;
  daysOutstanding: number;
  agingBucket: '0-7 أيام' | '8-30 يوماً' | 'أكثر من 30 يوماً';
}

export interface ExpenseCategoryBreakdownRow {
  category: string;
  count: number;
  byCurrency: Record<CurrencyCode, number>;
  consolidatedYer: number;
}

export interface BalanceSheetCurrencyColumn {
  currency: CurrencyCode;
  cashAndBoxesNet: number;
  bankAndTransferBalances: number;
  openCustodyAdvances: number;
  customerReceivables: number;
  totalAssets: number;
  driverPayables: number;
  codGoodsPayables: number;
  totalLiabilities: number;
  cumulativeNetIncome: number;
  capitalAndBalancingReserve: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
}

export interface BalanceSheetData {
  asOfDate: string;
  byCurrency: Record<CurrencyCode, BalanceSheetCurrencyColumn>;
  consolidatedAssetsYer: number;
  consolidatedLiabilitiesYer: number;
  consolidatedEquityYer: number;
}

export interface GeneralLedgerRow {
  entry: AccountingEntry;
  branchName: string;
  runningBalance: number;
}

export interface FinancialAccountingReports {
  startDate: string;
  endDate: string;
  incomeStatement: {
    byCurrency: Record<CurrencyCode, IncomeStatementCurrencyRow>;
    expensesByCategory: ExpenseCategoryBreakdownRow[];
    consolidatedTotalRevenueYer: number;
    consolidatedTotalExpensesYer: number;
    consolidatedNetIncomeYer: number;
    consolidatedMarginPct: number;
  };
  balanceSheet: BalanceSheetData;
  trialBalance: {
    rows: TrialBalanceRow[];
    totalsByCurrency: Record<
      CurrencyCode,
      {
        openingDebit: number;
        openingCredit: number;
        periodDebit: number;
        periodCredit: number;
        closingDebit: number;
        closingCredit: number;
      }
    >;
  };
  cashTransfersAging: {
    cashByCurrency: Record<
      CurrencyCode,
      {
        ticketCashCollected: number;
        parcelCashCollected: number;
        manualCashReceipts: number;
        totalCashInflow: number;
        voucherCashOutflow: number;
        netCashFlow: number;
        transferTotal: number;
        receivablesTotal: number;
      }
    >;
    transferTargets: TransferDestinationSummary[];
    receivables: ReceivableAgingRow[];
  };
  generalLedger: {
    rows: GeneralLedgerRow[];
    totalsByCurrency: Record<CurrencyCode, {debit: number; credit: number; net: number}>;
  };
}

export function buildFinancialAccountingReports(params: {
  bookings: TicketBooking[];
  parcels: Parcel[];
  accounting: AccountingEntry[];
  custodies: DriverCustody[];
  branches: Branch[];
  exchangeRates: ExchangeRates;
  startDate: string;
  endDate: string;
  branchScopeId: string;
  currencyScope: 'ALL' | CurrencyCode;
  voucherTypeFilter?: VoucherType | 'ALL';
}): FinancialAccountingReports {
  const {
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
    voucherTypeFilter = 'ALL',
  } = params;

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;
  const matchesBranch = (id?: string) => branchScopeId === 'ALL' || id === branchScopeId;
  const matchesCurrency = (cur: CurrencyCode) => currencyScope === 'ALL' || cur === currencyScope;

  // --- A. Income Statement (قائمة الدخل / الأرباح والخسائر التشغيلية) ---
  const emptyIncomeRow = (cur: CurrencyCode): IncomeStatementCurrencyRow => ({
    currency: cur,
    ticketSalesRevenue: 0,
    parcelShippingRevenue: 0,
    otherOperatingRevenue: 0,
    totalRevenue: 0,
    branchExpenseVouchers: 0,
    driverRoadExpenses: 0,
    totalOperatingExpenses: 0,
    netOperatingIncome: 0,
    profitMarginPct: 0,
    consolidatedRevenueYer: 0,
    consolidatedExpensesYer: 0,
    consolidatedNetYer: 0,
  });

  const incomeByCurrency = {
    YER: emptyIncomeRow('YER'),
    YER_NEW: emptyIncomeRow('YER_NEW'),
    SAR: emptyIncomeRow('SAR'),
    USD: emptyIncomeRow('USD'),
  } as Record<CurrencyCode, IncomeStatementCurrencyRow>;

  for (const b of bookings) {
    if (b.status === 'ملغي' || !inDateRange(b.createdAt, startDate, endDate)) continue;
    if (!matchesBranch(b.branchId) || !matchesCurrency(b.currency)) continue;
    incomeByCurrency[b.currency].ticketSalesRevenue += b.fareAmount;
  }

  for (const p of parcels) {
    if (p.status === 'مرتجع/معلق' || !inDateRange(p.createdAt, startDate, endDate)) continue;
    if (!matchesBranch(p.senderBranchId) || !matchesCurrency(p.currency)) continue;
    incomeByCurrency[p.currency].parcelShippingRevenue += p.shippingFee;
  }

  const expCatMap = new Map<string, ExpenseCategoryBreakdownRow>();
  const addExpenseCategory = (cat: string, cur: CurrencyCode, amount: number) => {
    if (amount <= 0) return;
    const cleanCat = cat.trim() || 'مصروفات عامة غير مصنفة';
    const existing = expCatMap.get(cleanCat) || {
      category: cleanCat,
      count: 0,
      byCurrency: {YER: 0, YER_NEW: 0, SAR: 0, USD: 0},
      consolidatedYer: 0,
    };
    existing.count += 1;
    existing.byCurrency[cur] += amount;
    existing.consolidatedYer += convertToYer(amount, cur, exchangeRates);
    expCatMap.set(cleanCat, existing);
  };

  for (const a of accounting) {
    if (!inDateRange(a.date, startDate, endDate)) continue;
    if (!matchesBranch(a.branchId) || !matchesCurrency(a.currency)) continue;
    if (a.voucherType === 'سند قبض' && a.debit > 0 && (!a.referenceModule || a.referenceModule === 'manual')) {
      incomeByCurrency[a.currency].otherOperatingRevenue += a.debit;
    }
    if (a.voucherType === 'سند صرف' && a.credit > 0 && !a.excludeFromExpenseSummary) {
      incomeByCurrency[a.currency].branchExpenseVouchers += a.credit;
      addExpenseCategory(a.expenseCategory || 'مصروفات تشغيلية وإدارية', a.currency, a.credit);
    }
  }

  for (const c of custodies) {
    if (!matchesBranch(c.branchId)) continue;
    for (const item of c.items) {
      if (item.type !== 'مصروف_طريق') continue;
      const itemDate = item.date || c.openedAt;
      if (!inDateRange(itemDate, startDate, endDate)) continue;
      if (!matchesCurrency(item.currency)) continue;
      incomeByCurrency[item.currency].driverRoadExpenses += item.amount;
      addExpenseCategory(
        item.category ? `عهدة السائق: ${item.category}` : 'مصاريف طريق وعهد',
        item.currency,
        item.amount
      );
    }
  }

  const expensesByCategory = Array.from(expCatMap.values()).sort(
    (a, b) => b.consolidatedYer - a.consolidatedYer
  );

  let consolidatedTotalRevenueYer = 0;
  let consolidatedTotalExpensesYer = 0;

  for (const cur of CURRENCIES) {
    const r = incomeByCurrency[cur];
    r.totalRevenue = r.ticketSalesRevenue + r.parcelShippingRevenue + r.otherOperatingRevenue;
    r.totalOperatingExpenses = r.branchExpenseVouchers + r.driverRoadExpenses;
    r.netOperatingIncome = r.totalRevenue - r.totalOperatingExpenses;
    r.profitMarginPct =
      r.totalRevenue > 0 ? Math.round((r.netOperatingIncome / r.totalRevenue) * 1000) / 10 : 0;
    r.consolidatedRevenueYer = convertToYer(r.totalRevenue, cur, exchangeRates);
    r.consolidatedExpensesYer = convertToYer(r.totalOperatingExpenses, cur, exchangeRates);
    r.consolidatedNetYer = r.consolidatedRevenueYer - r.consolidatedExpensesYer;

    consolidatedTotalRevenueYer += r.consolidatedRevenueYer;
    consolidatedTotalExpensesYer += r.consolidatedExpensesYer;
  }

  const consolidatedNetIncomeYer = consolidatedTotalRevenueYer - consolidatedTotalExpensesYer;
  const consolidatedMarginPct =
    consolidatedTotalRevenueYer > 0
      ? Math.round((consolidatedNetIncomeYer / consolidatedTotalRevenueYer) * 1000) / 10
      : 0;

  // --- B. Trial Balance (ميزان المراجعة) ---
  const tbMap = new Map<string, TrialBalanceRow>();
  for (const a of accounting) {
    if (!matchesBranch(a.branchId) || !matchesCurrency(a.currency)) continue;
    if (a.date > endDate) continue;
    const partyLabel = a.partyName || 'حساب عام';
    const key = `${a.accountPartyType}|${partyLabel}|${a.currency}`;
    const existing = tbMap.get(key) || {
      key,
      accountPartyType: a.accountPartyType,
      partyName: partyLabel,
      currency: a.currency,
      openingDebit: 0,
      openingCredit: 0,
      periodDebit: 0,
      periodCredit: 0,
      closingDebitBalance: 0,
      closingCreditBalance: 0,
      entryCount: 0,
    };

    if (a.date < startDate) {
      existing.openingDebit += a.debit;
      existing.openingCredit += a.credit;
    } else {
      existing.periodDebit += a.debit;
      existing.periodCredit += a.credit;
      existing.entryCount += 1;
    }
    tbMap.set(key, existing);
  }

  const tbTotalsByCurrency = {
    YER: {openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0},
    YER_NEW: {openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0},
    SAR: {openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0},
    USD: {openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0},
  };

  const tbRows: TrialBalanceRow[] = Array.from(tbMap.values())
    .map((row) => {
      const closingNet =
        row.openingDebit - row.openingCredit + (row.periodDebit - row.periodCredit);
      const closingDebitBalance = closingNet >= 0 ? closingNet : 0;
      const closingCreditBalance = closingNet < 0 ? Math.abs(closingNet) : 0;

      const t = tbTotalsByCurrency[row.currency];
      t.openingDebit += row.openingDebit;
      t.openingCredit += row.openingCredit;
      t.periodDebit += row.periodDebit;
      t.periodCredit += row.periodCredit;
      t.closingDebit += closingDebitBalance;
      t.closingCredit += closingCreditBalance;

      return {
        ...row,
        closingDebitBalance,
        closingCreditBalance,
      };
    })
    .sort((a, b) => a.accountPartyType.localeCompare(b.accountPartyType, 'ar'));

  // --- C. Cash, Transfers & Receivables / Aging ---
  const emptyCashSummary = () => ({
    ticketCashCollected: 0,
    parcelCashCollected: 0,
    manualCashReceipts: 0,
    totalCashInflow: 0,
    voucherCashOutflow: 0,
    netCashFlow: 0,
    transferTotal: 0,
    receivablesTotal: 0,
  });

  const cashByCurrency: Record<CurrencyCode, ReturnType<typeof emptyCashSummary>> = {
    YER: emptyCashSummary(),
    YER_NEW: emptyCashSummary(),
    SAR: emptyCashSummary(),
    USD: emptyCashSummary(),
  };

  const transferMap = new Map<string, TransferDestinationSummary>();
  const addTransferTarget = (
    destType: TransferDestinationType | 'other',
    targetName: string,
    currency: CurrencyCode,
    amount: number,
    kind: 'ticket' | 'parcel'
  ) => {
    const cleanTarget = targetName.trim() || 'حساب تحويل غير مسمى';
    const key = `${destType}|${cleanTarget}|${currency}`;
    const existing = transferMap.get(key) || {
      key,
      destinationType: destType,
      targetName: cleanTarget,
      currency,
      ticketsCount: 0,
      parcelsCount: 0,
      totalAmount: 0,
    };
    if (kind === 'ticket') existing.ticketsCount += 1;
    else existing.parcelsCount += 1;
    existing.totalAmount += amount;
    transferMap.set(key, existing);
  };

  const receivables: ReceivableAgingRow[] = [];
  const refEndMs = new Date(`${endDate}T00:00:00Z`).getTime();
  const computeAging = (isoDate: string): {days: number; bucket: ReceivableAgingRow['agingBucket']} => {
    const dMs = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).getTime();
    const days = Math.max(0, Math.round((refEndMs - dMs) / 86400000));
    const bucket = days <= 7 ? '0-7 أيام' : days <= 30 ? '8-30 يوماً' : 'أكثر من 30 يوماً';
    return {days, bucket};
  };

  for (const b of bookings) {
    if (b.status === 'ملغي' || !matchesCurrency(b.currency)) continue;
    const isTransfer = b.paymentMethod === 'تحويل' || b.paymentMethod === 'حوالة';

    if (inDateRange(b.createdAt, startDate, endDate) && matchesBranch(b.branchId)) {
      const paidNow = getBookingPaidNow(b);
      if (isTransfer && paidNow > 0) {
        cashByCurrency[b.currency].transferTotal += paidNow;
        addTransferTarget(
          b.transferDestinationType || 'other',
          b.transferTargetName || 'تحويل بنكي/فرعي',
          b.currency,
          paidNow,
          'ticket'
        );
      } else if (b.paymentMethod === 'نقدي' && paidNow > 0) {
        cashByCurrency[b.currency].ticketCashCollected += paidNow;
      }
    }

    if (
      b.alightingConfirmed &&
      inDateRange(b.remainingCollectedAt || b.alightingConfirmedAt, startDate, endDate) &&
      matchesBranch(b.alightingBranchId || b.destinationBranchId) &&
      (b.remainingAmount || 0) > 0 &&
      (b.paymentMethod !== 'آجل' || Boolean(b.remainingCollectedAt))
    ) {
      const rem = b.remainingAmount || 0;
      if (isTransfer) {
        cashByCurrency[b.currency].transferTotal += rem;
      } else {
        cashByCurrency[b.currency].ticketCashCollected += rem;
      }
    }

    // Receivables up to endDate
    if (b.createdAt.slice(0, 10) <= endDate && matchesBranch(b.branchId)) {
      const unpaidAmount = b.alightingConfirmed
        ? 0
        : b.paymentMethod === 'آجل'
        ? b.fareAmount
        : b.remainingAmount || 0;
      if (unpaidAmount > 0) {
        cashByCurrency[b.currency].receivablesTotal += unpaidAmount;
        const {days, bucket} = computeAging(b.createdAt);
        receivables.push({
          id: `rcv-b-${b.id}`,
          source: 'تذكرة',
          referenceNumber: b.ticketNumber,
          partyName: b.passengerName,
          phone: b.passengerPhone,
          branchName: branchName(b.branchId),
          date: b.createdAt.slice(0, 10),
          paymentLabel:
            b.paymentMethod === 'آجل'
              ? 'ذمة آجل'
              : `متبقي (${b.cashPaymentMode || 'عند الاستلام/النزول'})`,
          amountDue: unpaidAmount,
          currency: b.currency,
          daysOutstanding: days,
          agingBucket: bucket,
        });
      }
    }
  }

  for (const p of parcels) {
    if (p.status === 'مرتجع/معلق' || !matchesCurrency(p.currency)) continue;
    const isTransfer = p.paymentMethod === 'تحويل' || p.paymentMethod === 'حوالة';

    if (inDateRange(p.createdAt, startDate, endDate) && matchesBranch(p.senderBranchId)) {
      const paidSend = getParcelPaidAtSend(p);
      if (isTransfer && paidSend > 0) {
        cashByCurrency[p.currency].transferTotal += paidSend;
        addTransferTarget(
          p.transferDestinationType || 'other',
          p.transferTargetName || 'تحويل بنكي/فرعي',
          p.currency,
          paidSend,
          'parcel'
        );
      } else if (paidSend > 0) {
        cashByCurrency[p.currency].parcelCashCollected += paidSend;
      }
    }

    if (
      p.status === 'تم التسليم' &&
      inDateRange(getParcelDeliveryDate(p), startDate, endDate) &&
      matchesBranch(p.receiverBranchId)
    ) {
      const due = getParcelDueAtReceive(p);
      if (due > 0) {
        if (isTransfer) {
          cashByCurrency[p.currency].transferTotal += due;
        } else {
          cashByCurrency[p.currency].parcelCashCollected += due;
        }
      }
    }

    // Undelivered COD / credit parcels up to endDate
    if (
      p.createdAt.slice(0, 10) <= endDate &&
      p.status !== 'تم التسليم' &&
      (matchesBranch(p.senderBranchId) || matchesBranch(p.receiverBranchId))
    ) {
      const unpaid =
        p.paymentMethod === 'آجل' ? p.shippingFee + (p.codAmount || 0) : getParcelDueAtReceive(p);
      if (unpaid > 0) {
        cashByCurrency[p.currency].receivablesTotal += unpaid;
        const {days, bucket} = computeAging(p.createdAt);
        receivables.push({
          id: `rcv-p-${p.id}`,
          source: 'طرد',
          referenceNumber: p.trackingNumber,
          partyName: p.receiverName,
          phone: p.receiverPhone,
          branchName: branchName(p.receiverBranchId),
          date: p.createdAt.slice(0, 10),
          paymentLabel: p.paymentMethod === 'آجل' ? 'شحن آجل' : p.paymentType,
          amountDue: unpaid,
          currency: p.currency,
          daysOutstanding: days,
          agingBucket: bucket,
        });
      }
    }
  }

  for (const a of accounting) {
    if (!inDateRange(a.date, startDate, endDate)) continue;
    if (!matchesBranch(a.branchId) || !matchesCurrency(a.currency)) continue;
    if (a.voucherType === 'سند قبض' && a.debit > 0 && (!a.referenceModule || a.referenceModule === 'manual')) {
      cashByCurrency[a.currency].manualCashReceipts += a.debit;
    }
    if ((a.voucherType === 'سند صرف' || a.voucherType === 'قيد عهدة') && a.credit > 0 && !a.excludeFromExpenseSummary) {
      cashByCurrency[a.currency].voucherCashOutflow += a.credit;
    }
  }

  for (const cur of CURRENCIES) {
    const c = cashByCurrency[cur];
    c.totalCashInflow = c.ticketCashCollected + c.parcelCashCollected + c.manualCashReceipts;
    c.netCashFlow = c.totalCashInflow - c.voucherCashOutflow;
  }

  // --- D. General Ledger (دفتر الأستاذ العام التفصيلي) ---
  const ledgerEntries = accounting
    .filter((a) => {
      if (!inDateRange(a.date, startDate, endDate)) return false;
      if (!matchesBranch(a.branchId) || !matchesCurrency(a.currency)) return false;
      if (voucherTypeFilter !== 'ALL' && a.voucherType !== voucherTypeFilter) return false;
      return true;
    })
    .sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));

  const runningByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
  const ledgerTotalsByCurrency = {
    YER: {debit: 0, credit: 0, net: 0},
    YER_NEW: {debit: 0, credit: 0, net: 0},
    SAR: {debit: 0, credit: 0, net: 0},
    USD: {debit: 0, credit: 0, net: 0},
  };

  const ledgerRows: GeneralLedgerRow[] = ledgerEntries.map((entry) => {
    runningByCur[entry.currency] += entry.debit - entry.credit;
    ledgerTotalsByCurrency[entry.currency].debit += entry.debit;
    ledgerTotalsByCurrency[entry.currency].credit += entry.credit;
    ledgerTotalsByCurrency[entry.currency].net = runningByCur[entry.currency];
    return {
      entry,
      branchName: branchName(entry.branchId),
      runningBalance: runningByCur[entry.currency],
    };
  });

  // --- E. Balance Sheet / Statement of Financial Position (قائمة المركز المالي / الميزانية العمومية) ---
  const emptyBsCol = (cur: CurrencyCode): BalanceSheetCurrencyColumn => ({
    currency: cur,
    cashAndBoxesNet: 0,
    bankAndTransferBalances: 0,
    openCustodyAdvances: 0,
    customerReceivables: 0,
    totalAssets: 0,
    driverPayables: 0,
    codGoodsPayables: 0,
    totalLiabilities: 0,
    cumulativeNetIncome: 0,
    capitalAndBalancingReserve: 0,
    totalEquity: 0,
    totalLiabilitiesAndEquity: 0,
  });

  const bsByCurrency: Record<CurrencyCode, BalanceSheetCurrencyColumn> = {
    YER: emptyBsCol('YER'),
    YER_NEW: emptyBsCol('YER_NEW'),
    SAR: emptyBsCol('SAR'),
    USD: emptyBsCol('USD'),
  };

  const cumIncomeByCur: Record<CurrencyCode, {rev: number; exp: number}> = {
    YER: {rev: 0, exp: 0},
    YER_NEW: {rev: 0, exp: 0},
    SAR: {rev: 0, exp: 0},
    USD: {rev: 0, exp: 0},
  };

  for (const b of bookings) {
    if (b.status === 'ملغي' || !matchesCurrency(b.currency)) continue;
    if (b.createdAt.slice(0, 10) > endDate) continue;
    const isTransfer = b.paymentMethod === 'تحويل' || b.paymentMethod === 'حوالة';

    if (matchesBranch(b.branchId)) {
      cumIncomeByCur[b.currency].rev += b.fareAmount;
      const paidNow = getBookingPaidNow(b);
      if (paidNow > 0) {
        if (isTransfer) bsByCurrency[b.currency].bankAndTransferBalances += paidNow;
        else bsByCurrency[b.currency].cashAndBoxesNet += paidNow;
      }
      const unpaidAmount = b.alightingConfirmed
        ? 0
        : b.paymentMethod === 'آجل'
        ? b.fareAmount
        : b.remainingAmount || 0;
      if (unpaidAmount > 0) {
        bsByCurrency[b.currency].customerReceivables += unpaidAmount;
      }
    }

    if (
      b.alightingConfirmed &&
      (b.remainingCollectedAt || b.alightingConfirmedAt || b.updatedAt).slice(0, 10) <= endDate &&
      matchesBranch(b.alightingBranchId || b.destinationBranchId) &&
      (b.remainingAmount || 0) > 0 &&
      (b.paymentMethod !== 'آجل' || Boolean(b.remainingCollectedAt))
    ) {
      const rem = b.remainingAmount || 0;
      if (isTransfer) bsByCurrency[b.currency].bankAndTransferBalances += rem;
      else bsByCurrency[b.currency].cashAndBoxesNet += rem;
    }
  }

  for (const p of parcels) {
    if (p.status === 'مرتجع/معلق' || !matchesCurrency(p.currency)) continue;
    if (p.createdAt.slice(0, 10) > endDate) continue;
    const isTransfer = p.paymentMethod === 'تحويل' || p.paymentMethod === 'حوالة';

    if (matchesBranch(p.senderBranchId)) {
      cumIncomeByCur[p.currency].rev += p.shippingFee;
      const paidSend = getParcelPaidAtSend(p);
      if (paidSend > 0) {
        if (isTransfer) bsByCurrency[p.currency].bankAndTransferBalances += paidSend;
        else bsByCurrency[p.currency].cashAndBoxesNet += paidSend;
      }
    }

    if (
      p.status === 'تم التسليم' &&
      getParcelDeliveryDate(p) <= endDate &&
      matchesBranch(p.receiverBranchId)
    ) {
      const due = getParcelDueAtReceive(p);
      if (due > 0) {
        if (isTransfer) bsByCurrency[p.currency].bankAndTransferBalances += due;
        else bsByCurrency[p.currency].cashAndBoxesNet += due;
      }
      if ((p.codAmount || 0) > 0) {
        bsByCurrency[p.currency].codGoodsPayables += p.codAmount || 0;
      }
    } else if (
      p.status !== 'تم التسليم' &&
      (matchesBranch(p.senderBranchId) || matchesBranch(p.receiverBranchId))
    ) {
      const unpaid =
        p.paymentMethod === 'آجل' ? p.shippingFee + (p.codAmount || 0) : getParcelDueAtReceive(p);
      if (unpaid > 0) {
        bsByCurrency[p.currency].customerReceivables += unpaid;
      }
    }
  }

  for (const a of accounting) {
    if (a.date > endDate) continue;
    if (!matchesBranch(a.branchId) || !matchesCurrency(a.currency)) continue;
    if (a.voucherType === 'سند قبض' && a.debit > 0 && (!a.referenceModule || a.referenceModule === 'manual')) {
      bsByCurrency[a.currency].cashAndBoxesNet += a.debit;
      cumIncomeByCur[a.currency].rev += a.debit;
    }
    if (a.voucherType === 'سند صرف' && a.credit > 0 && !a.excludeFromExpenseSummary) {
      bsByCurrency[a.currency].cashAndBoxesNet -= a.credit;
      cumIncomeByCur[a.currency].exp += a.credit;
    }
    if (a.voucherType === 'قيد عهدة' && a.credit > 0 && !a.excludeFromExpenseSummary) {
      bsByCurrency[a.currency].cashAndBoxesNet -= a.credit;
    }
  }

  for (const c of custodies) {
    if (!matchesBranch(c.branchId) || !matchesCurrency(c.currency)) continue;
    if (c.openedAt.slice(0, 10) > endDate) continue;
    const stillOpenAsOf = !c.closedAt || c.closedAt.slice(0, 10) > endDate;
    if (stillOpenAsOf) {
      if (c.netBalance >= 0) bsByCurrency[c.currency].openCustodyAdvances += c.netBalance;
      else bsByCurrency[c.currency].driverPayables += Math.abs(c.netBalance);
    }
    for (const item of c.items) {
      if (item.type !== 'مصروف_طريق') continue;
      if ((item.date || c.openedAt).slice(0, 10) > endDate) continue;
      if (!matchesCurrency(item.currency)) continue;
      cumIncomeByCur[item.currency].exp += item.amount;
    }
  }

  let consolidatedAssetsYer = 0;
  let consolidatedLiabilitiesYer = 0;
  let consolidatedEquityYer = 0;

  for (const cur of CURRENCIES) {
    const col = bsByCurrency[cur];
    col.totalAssets =
      col.cashAndBoxesNet +
      col.bankAndTransferBalances +
      col.openCustodyAdvances +
      col.customerReceivables;
    col.totalLiabilities = col.driverPayables + col.codGoodsPayables;
    col.cumulativeNetIncome = cumIncomeByCur[cur].rev - cumIncomeByCur[cur].exp;
    col.capitalAndBalancingReserve = col.totalAssets - col.totalLiabilities - col.cumulativeNetIncome;
    col.totalEquity = col.cumulativeNetIncome + col.capitalAndBalancingReserve;
    col.totalLiabilitiesAndEquity = col.totalLiabilities + col.totalEquity;

    consolidatedAssetsYer += convertToYer(col.totalAssets, cur, exchangeRates);
    consolidatedLiabilitiesYer += convertToYer(col.totalLiabilities, cur, exchangeRates);
    consolidatedEquityYer += convertToYer(col.totalEquity, cur, exchangeRates);
  }

  return {
    startDate,
    endDate,
    incomeStatement: {
      byCurrency: incomeByCurrency,
      expensesByCategory,
      consolidatedTotalRevenueYer,
      consolidatedTotalExpensesYer,
      consolidatedNetIncomeYer,
      consolidatedMarginPct,
    },
    balanceSheet: {
      asOfDate: endDate,
      byCurrency: bsByCurrency,
      consolidatedAssetsYer,
      consolidatedLiabilitiesYer,
      consolidatedEquityYer,
    },
    trialBalance: {
      rows: tbRows,
      totalsByCurrency: tbTotalsByCurrency,
    },
    cashTransfersAging: {
      cashByCurrency,
      transferTargets: Array.from(transferMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
      receivables: receivables.sort((a, b) => b.daysOutstanding - a.daysOutstanding),
    },
    generalLedger: {
      rows: ledgerRows.reverse(),
      totalsByCurrency: ledgerTotalsByCurrency,
    },
  };
}

// ============================================================================
// 7. VIOLATIONS & PENALTIES REPORT (تقارير المخالفات والجزاءات)
// ============================================================================

export interface ViolationsCurrencySummary {
  currency: CurrencyCode;
  count: number;
  openCount: number;
  approvedCount: number;
  cancelledCount: number;
  totalPenalty: number;
  approvedPenalty: number;
}

export interface ViolationsPeriodReport {
  startDate: string;
  endDate: string;
  violations: ViolationRecord[];
  byCategory: Record<ViolationCategory, number>;
  byStatus: Record<ViolationStatus, number>;
  currencyTotals: Record<CurrencyCode, ViolationsCurrencySummary>;
}

export function buildViolationsPeriodReport(params: {
  violations: ViolationRecord[];
  startDate: string;
  endDate: string;
  branchScopeId: string;
  currencyScope: 'ALL' | CurrencyCode;
}): ViolationsPeriodReport {
  const {violations, startDate, endDate, branchScopeId, currencyScope} = params;
  const matched = violations
    .filter((v) => {
      if (!inDateRange(v.date, startDate, endDate)) return false;
      if (branchScopeId !== 'ALL' && v.branchId !== branchScopeId) return false;
      if (currencyScope !== 'ALL' && v.currency !== currencyScope) return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const byCategory: Record<ViolationCategory, number> = {
    'مخالفة رحلة وتشغيل': 0,
    'مخالفة طرود وتسليم': 0,
    'مخالفة عهدة مالية': 0,
    'مخالفة تسوية وعجز فرع': 0,
    'مخالفة إدارية وانضباط': 0,
  };

  const byStatus: Record<ViolationStatus, number> = {
    مرصودة: 0,
    'قيد المراجعة': 0,
    'معتمدة ومخصومة': 0,
    'مقبولة العذر / ملغاة': 0,
  };

  const emptyCur = (cur: CurrencyCode): ViolationsCurrencySummary => ({
    currency: cur,
    count: 0,
    openCount: 0,
    approvedCount: 0,
    cancelledCount: 0,
    totalPenalty: 0,
    approvedPenalty: 0,
  });

  const currencyTotals: Record<CurrencyCode, ViolationsCurrencySummary> = {
    YER: emptyCur('YER'),
    YER_NEW: emptyCur('YER_NEW'),
    SAR: emptyCur('SAR'),
    USD: emptyCur('USD'),
  };

  for (const v of matched) {
    byCategory[v.category] = (byCategory[v.category] || 0) + 1;
    byStatus[v.status] = (byStatus[v.status] || 0) + 1;
    const s = currencyTotals[v.currency];
    s.count += 1;
    if (v.status === 'معتمدة ومخصومة') {
      s.approvedCount += 1;
      s.approvedPenalty += v.penaltyAmount || 0;
      s.totalPenalty += v.penaltyAmount || 0;
    } else if (v.status === 'مقبولة العذر / ملغاة') {
      s.cancelledCount += 1;
    } else {
      s.openCount += 1;
      s.totalPenalty += v.penaltyAmount || 0;
    }
  }

  return {
    startDate,
    endDate,
    violations: matched,
    byCategory,
    byStatus,
    currencyTotals,
  };
}

// ============================================================================
// 8. INDIVIDUAL STAFF / DRIVER REPORT (تقرير تفصيلي عن موظف أو سائق)
// ============================================================================

export interface StaffDirectorySummaryRow {
  member: StaffMember;
  branchName: string;
  activeContract?: EmploymentContract;
  tripsCount: number;
  custodiesCount: number;
  roadExpensesByCur: Record<CurrencyCode, number>;
  violationsCount: number;
  approvedPenaltiesByCur: Record<CurrencyCode, number>;
}

export interface StaffDriverDetailedReport {
  startDate: string;
  endDate: string;
  directoryRows: StaffDirectorySummaryRow[];
  selectedMember?: StaffMember;
  branchName: string;
  contracts: EmploymentContract[];
  activeContract?: EmploymentContract;
  trips: Trip[];
  passengersCountOnTrips: number;
  parcelsCountOnTrips: number;
  custodies: DriverCustody[];
  settlementsHandled: DailySettlement[];
  partyAccountingEntries: AccountingEntry[];
  handledAccountingEntries: AccountingEntry[];
  violations: ViolationRecord[];
  financialTotalsByCurrency: Record<
    CurrencyCode,
    {
      tripsTicketRevenue: number;
      custodyAdvance: number;
      custodyCollected: number;
      custodyExpenses: number;
      custodyNet: number;
      approvedPenalties: number;
      pendingPenalties: number;
      ledgerDebit: number;
      ledgerCredit: number;
      ledgerNet: number;
    }
  >;
  estimatedNetMonthlySalary: number;
}

export function buildStaffDriverReport(params: {
  staff: StaffMember[];
  contracts: EmploymentContract[];
  trips: Trip[];
  bookings: TicketBooking[];
  parcels: Parcel[];
  custodies: DriverCustody[];
  settlements: DailySettlement[];
  accounting: AccountingEntry[];
  violations: ViolationRecord[];
  branches: Branch[];
  startDate: string;
  endDate: string;
  branchScopeId: string;
  selectedStaffId?: string;
}): StaffDriverDetailedReport {
  const {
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
    selectedStaffId,
  } = params;

  const branchName = (id?: string) => branches.find((b) => b.id === id)?.name || id || '—';
  const visibleStaff =
    branchScopeId === 'ALL' ? staff : staff.filter((s) => s.branchId === branchScopeId);

  const matchStaff = (m: StaffMember, refId?: string, refName?: string, refPhone?: string) => {
    if (refId && refId === m.id) return true;
    if (refName && refName.trim() === m.fullName.trim()) return true;
    if (refPhone && refPhone.trim() && refPhone.trim() === m.phone.trim()) return true;
    return false;
  };

  const directoryRows: StaffDirectorySummaryRow[] = visibleStaff.map((member) => {
    const mContracts = contracts.filter((c) => c.staffId === member.id);
    const activeContract =
      mContracts.find((c) => c.status === 'ساري' || c.status === 'مجدد') || mContracts[0];
    const mTrips = trips.filter(
      (t) =>
        inDateRange(t.departureDate, startDate, endDate) &&
        matchStaff(member, t.driverId, t.driverName, t.driverPhone)
    );
    const mCustodies = custodies.filter(
      (c) =>
        (inDateRange(c.openedAt, startDate, endDate) || inDateRange(c.closedAt, startDate, endDate)) &&
        matchStaff(member, c.driverId, c.driverName, c.driverPhone)
    );
    const mViolations = violations.filter(
      (v) => inDateRange(v.date, startDate, endDate) && matchStaff(member, v.staffId, v.staffName)
    );
    const roadExpensesByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
    for (const c of mCustodies) roadExpensesByCur[c.currency] += c.approvedExpenses || 0;
    const approvedPenaltiesByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
    for (const v of mViolations) {
      if (v.status === 'معتمدة ومخصومة') {
        approvedPenaltiesByCur[v.currency] += v.penaltyAmount || 0;
      }
    }
    return {
      member,
      branchName: branchName(member.branchId),
      activeContract,
      tripsCount: mTrips.length,
      custodiesCount: mCustodies.length,
      roadExpensesByCur,
      violationsCount: mViolations.length,
      approvedPenaltiesByCur,
    };
  });

  const selectedMember =
    (selectedStaffId && selectedStaffId !== 'ALL'
      ? visibleStaff.find((s) => s.id === selectedStaffId) || staff.find((s) => s.id === selectedStaffId)
      : undefined) || visibleStaff[0];

  const emptyFinCur = () => ({
    tripsTicketRevenue: 0,
    custodyAdvance: 0,
    custodyCollected: 0,
    custodyExpenses: 0,
    custodyNet: 0,
    approvedPenalties: 0,
    pendingPenalties: 0,
    ledgerDebit: 0,
    ledgerCredit: 0,
    ledgerNet: 0,
  });

  const financialTotalsByCurrency: StaffDriverDetailedReport['financialTotalsByCurrency'] = {
    YER: emptyFinCur(),
    YER_NEW: emptyFinCur(),
    SAR: emptyFinCur(),
    USD: emptyFinCur(),
  };

  if (!selectedMember) {
    return {
      startDate,
      endDate,
      directoryRows,
      selectedMember: undefined,
      branchName: '—',
      contracts: [],
      activeContract: undefined,
      trips: [],
      passengersCountOnTrips: 0,
      parcelsCountOnTrips: 0,
      custodies: [],
      settlementsHandled: [],
      partyAccountingEntries: [],
      handledAccountingEntries: [],
      violations: [],
      financialTotalsByCurrency,
      estimatedNetMonthlySalary: 0,
    };
  }

  const mContracts = contracts.filter((c) => c.staffId === selectedMember.id);
  const activeContract =
    mContracts.find((c) => c.status === 'ساري' || c.status === 'مجدد') || mContracts[0];

  const mTrips = trips
    .filter(
      (t) =>
        inDateRange(t.departureDate, startDate, endDate) &&
        matchStaff(selectedMember, t.driverId, t.driverName, t.driverPhone)
    )
    .sort((a, b) => b.departureDate.localeCompare(a.departureDate));

  const tripIds = new Set(mTrips.map((t) => t.id));
  const tripBookings = bookings.filter((b) => b.tripId && tripIds.has(b.tripId) && b.status !== 'ملغي');
  const tripParcels = parcels.filter((p) => p.tripId && tripIds.has(p.tripId) && p.status !== 'مرتجع/معلق');

  for (const b of tripBookings) {
    financialTotalsByCurrency[b.currency].tripsTicketRevenue += getBookingCollectedTotal(b);
  }

  const mCustodies = custodies
    .filter(
      (c) =>
        (inDateRange(c.openedAt, startDate, endDate) || inDateRange(c.closedAt, startDate, endDate)) &&
        matchStaff(selectedMember, c.driverId, c.driverName, c.driverPhone)
    )
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt));

  for (const c of mCustodies) {
    const f = financialTotalsByCurrency[c.currency];
    f.custodyAdvance += c.openingAdvance || 0;
    f.custodyCollected += c.collectedAmount || 0;
    f.custodyExpenses += c.approvedExpenses || 0;
    f.custodyNet += c.netBalance || 0;
  }

  const mSettlements = settlements.filter(
    (s) =>
      inDateRange(s.date, startDate, endDate) &&
      (s.preparedBy.trim() === selectedMember.fullName.trim() ||
        s.maribReviewerName?.trim() === selectedMember.fullName.trim())
  );

  const partyAccountingEntries = accounting
    .filter(
      (a) =>
        inDateRange(a.date, startDate, endDate) &&
        matchStaff(selectedMember, a.partyId, a.partyName)
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  const handledAccountingEntries = accounting
    .filter(
      (a) =>
        inDateRange(a.date, startDate, endDate) &&
        a.createdBy.trim() === selectedMember.fullName.trim()
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const a of partyAccountingEntries) {
    const f = financialTotalsByCurrency[a.currency];
    f.ledgerDebit += a.debit || 0;
    f.ledgerCredit += a.credit || 0;
    f.ledgerNet = f.ledgerDebit - f.ledgerCredit;
  }

  const mViolations = violations
    .filter(
      (v) =>
        inDateRange(v.date, startDate, endDate) &&
        matchStaff(selectedMember, v.staffId, v.staffName)
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const v of mViolations) {
    const f = financialTotalsByCurrency[v.currency];
    if (v.status === 'معتمدة ومخصومة') {
      f.approvedPenalties += v.penaltyAmount || 0;
    } else if (v.status !== 'مقبولة العذر / ملغاة') {
      f.pendingPenalties += v.penaltyAmount || 0;
    }
  }

  const baseSalary = activeContract?.agreedSalary ?? selectedMember.monthlySalary ?? 0;
  const penaltyInSalaryCur = financialTotalsByCurrency[selectedMember.currency]?.approvedPenalties || 0;

  return {
    startDate,
    endDate,
    directoryRows,
    selectedMember,
    branchName: branchName(selectedMember.branchId),
    contracts: mContracts,
    activeContract,
    trips: mTrips,
    passengersCountOnTrips: tripBookings.length,
    parcelsCountOnTrips: tripParcels.length,
    custodies: mCustodies,
    settlementsHandled: mSettlements,
    partyAccountingEntries,
    handledAccountingEntries,
    violations: mViolations,
    financialTotalsByCurrency,
    estimatedNetMonthlySalary: Math.max(0, baseSalary - penaltyInSalaryCur),
  };
}

// ============================================================================
// 9. CUSTOMER ACCOUNT STATEMENTS (كشف حساب عميل - ركاب وطرود وسندات)
// ============================================================================

export function normalizeCustomerKey(phone?: string, name?: string): string {
  const cleanPhone = (phone || '').replace(/\s+/g, '').replace(/^(\+967|00967)/, '').trim();
  if (cleanPhone && cleanPhone.length >= 6) return `phone:${cleanPhone}`;
  const cleanName = (name || 'عميل غير مسمى').trim().replace(/\s+/g, ' ').toLowerCase();
  return `name:${cleanName || 'unknown'}`;
}

export interface CustomerDirectoryEntry {
  key: string;
  displayName: string;
  phone: string;
  ticketsCount: number;
  parcelsAsSenderCount: number;
  parcelsAsReceiverCount: number;
  vouchersCount: number;
  discountsCount: number;
  totalNetByCur: Record<CurrencyCode, number>;
  outstandingByCur: Record<CurrencyCode, number>;
}

export interface CustomerStatementTransaction {
  id: string;
  date: string;
  timestamp: string;
  source:
    | 'تذكرة'
    | 'تحصيل تذكرة'
    | 'خصم تذكرة'
    | 'طرد (مرسل)'
    | 'طرد (مستلم)'
    | 'تحصيل طرد'
    | 'خصم طرد'
    | 'سند يدوي';
  reference: string;
  voucherNumber?: string;
  branchName: string;
  description: string;
  debit: number; // عليه (مستحق على العميل)
  credit: number; // له (مدفوع / خصم / دائن)
  currency: CurrencyCode;
  runningBalance: number;
}

export interface CustomerAccountStatement {
  customerKey: string;
  customerName: string;
  phone: string;
  startDate: string;
  endDate: string;
  transactions: CustomerStatementTransaction[];
  totalsByCurrency: Record<
    CurrencyCode,
    {
      debit: number;
      credit: number;
      closingBalance: number;
      discountsTotal: number;
      ticketsCount: number;
      parcelsCount: number;
    }
  >;
}

export function buildCustomerDirectory(params: {
  bookings: TicketBooking[];
  parcels: Parcel[];
  accounting: AccountingEntry[];
  branchScopeId?: string;
}): CustomerDirectoryEntry[] {
  const {bookings, parcels, accounting, branchScopeId = 'ALL'} = params;
  const map = new Map<string, CustomerDirectoryEntry>();

  const ensureEntry = (key: string, name: string, phone: string): CustomerDirectoryEntry => {
    const existing = map.get(key);
    if (existing) {
      if (!existing.phone && phone) existing.phone = phone;
      if ((!existing.displayName || existing.displayName === 'عميل') && name) {
        existing.displayName = name;
      }
      return existing;
    }
    const created: CustomerDirectoryEntry = {
      key,
      displayName: name.trim() || 'عميل غير مسمى',
      phone: phone.trim(),
      ticketsCount: 0,
      parcelsAsSenderCount: 0,
      parcelsAsReceiverCount: 0,
      vouchersCount: 0,
      discountsCount: 0,
      totalNetByCur: {YER: 0, YER_NEW: 0, SAR: 0, USD: 0},
      outstandingByCur: {YER: 0, YER_NEW: 0, SAR: 0, USD: 0},
    };
    map.set(key, created);
    return created;
  };

  for (const b of bookings) {
    if (b.status === 'ملغي') continue;
    if (branchScopeId !== 'ALL' && b.branchId !== branchScopeId && b.destinationBranchId !== branchScopeId) {
      continue;
    }
    const key = normalizeCustomerKey(b.passengerPhone, b.passengerName);
    const entry = ensureEntry(key, b.passengerName, b.passengerPhone);
    entry.ticketsCount += 1;
    if ((b.discountAmount || 0) > 0) entry.discountsCount += 1;
    entry.totalNetByCur[b.currency] += b.fareAmount;
    const unpaid =
      b.paymentMethod === 'آجل'
        ? b.fareAmount
        : b.alightingConfirmed
        ? 0
        : b.remainingAmount || 0;
    entry.outstandingByCur[b.currency] += unpaid;
  }

  for (const p of parcels) {
    if (p.status === 'مرتجع/معلق') continue;
    if (
      branchScopeId !== 'ALL' &&
      p.senderBranchId !== branchScopeId &&
      p.receiverBranchId !== branchScopeId
    ) {
      continue;
    }

    const sKey = normalizeCustomerKey(p.senderPhone, p.senderName);
    const sEntry = ensureEntry(sKey, p.senderName, p.senderPhone);
    sEntry.parcelsAsSenderCount += 1;
    if ((p.discountAmount || 0) > 0) sEntry.discountsCount += 1;

    if (p.paymentType === 'مدفوع مسبقاً') {
      sEntry.totalNetByCur[p.currency] += p.shippingFee;
      const paidSend = getParcelPaidAtSend(p);
      sEntry.outstandingByCur[p.currency] += Math.max(0, p.shippingFee - paidSend);
    } else {
      const rKey = normalizeCustomerKey(p.receiverPhone, p.receiverName);
      const rEntry = ensureEntry(rKey, p.receiverName, p.receiverPhone);
      rEntry.parcelsAsReceiverCount += 1;
      const due = getParcelDueAtReceive(p);
      rEntry.totalNetByCur[p.currency] += due;
      if (p.status !== 'تم التسليم') {
        rEntry.outstandingByCur[p.currency] += due;
      }
      continue;
    }

    const rKey = normalizeCustomerKey(p.receiverPhone, p.receiverName);
    const rEntry = ensureEntry(rKey, p.receiverName, p.receiverPhone);
    rEntry.parcelsAsReceiverCount += 1;
    if ((p.codAmount || 0) > 0) {
      rEntry.totalNetByCur[p.currency] += p.codAmount;
      if (p.status !== 'تم التسليم') {
        rEntry.outstandingByCur[p.currency] += p.codAmount;
      }
    }
  }

  for (const a of accounting) {
    if (a.accountPartyType !== 'عميل/مرسل') continue;
    if (a.referenceModule && a.referenceModule !== 'manual') continue;
    if (branchScopeId !== 'ALL' && a.branchId !== branchScopeId) continue;
    const key = normalizeCustomerKey(undefined, a.partyName);
    const entry = ensureEntry(key, a.partyName, '');
    entry.vouchersCount += 1;
    if (a.voucherType === 'سند صرف' && a.credit > 0) {
      entry.totalNetByCur[a.currency] += a.credit;
      entry.outstandingByCur[a.currency] += a.credit;
    } else if (a.voucherType === 'سند قبض' && a.debit > 0) {
      entry.outstandingByCur[a.currency] -= a.debit;
    } else {
      entry.outstandingByCur[a.currency] += (a.debit || 0) - (a.credit || 0);
    }
  }

  return Array.from(map.values()).sort(
    (a, b) =>
      b.ticketsCount +
      b.parcelsAsSenderCount +
      b.parcelsAsReceiverCount +
      b.vouchersCount -
      (a.ticketsCount + a.parcelsAsSenderCount + a.parcelsAsReceiverCount + a.vouchersCount)
  );
}

export function buildCustomerAccountStatement(params: {
  customerKey: string;
  bookings: TicketBooking[];
  parcels: Parcel[];
  accounting: AccountingEntry[];
  branches: Branch[];
  startDate: string;
  endDate: string;
  branchScopeId?: string;
  currencyScope?: 'ALL' | CurrencyCode;
}): CustomerAccountStatement {
  const {
    customerKey,
    bookings,
    parcels,
    accounting,
    branches,
    startDate,
    endDate,
    branchScopeId = 'ALL',
    currencyScope = 'ALL',
  } = params;

  const branchName = (id?: string) => branches.find((b) => b.id === id)?.name || id || '—';
  const matchesBranch = (id?: string) => branchScopeId === 'ALL' || id === branchScopeId;
  const matchesCur = (cur: CurrencyCode) => currencyScope === 'ALL' || cur === currencyScope;

  let customerName = customerKey.startsWith('name:') ? customerKey.slice(5) : 'عميل';
  let phone = customerKey.startsWith('phone:') ? customerKey.slice(6) : '';

  const rawRows: Array<Omit<CustomerStatementTransaction, 'runningBalance'>> = [];
  const discountsTotalByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
  const ticketsCountByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
  const parcelsCountByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};

  for (const b of bookings) {
    if (b.status === 'ملغي' || !matchesCur(b.currency)) continue;
    if (branchScopeId !== 'ALL' && b.branchId !== branchScopeId && b.destinationBranchId !== branchScopeId) {
      continue;
    }
    if (normalizeCustomerKey(b.passengerPhone, b.passengerName) !== customerKey) continue;
    if (!inDateRange(b.createdAt, startDate, endDate)) continue;

    customerName = b.passengerName || customerName;
    phone = b.passengerPhone || phone;
    ticketsCountByCur[b.currency] += 1;

    const origFare = b.originalFareAmount ?? b.fareAmount;
    const paidNow = getBookingPaidNow(b);
    const alightingPaid = b.alightingConfirmed && b.paymentMethod !== 'آجل' ? b.remainingAmount || 0 : 0;
    const totalCollected = Math.min(b.fareAmount, paidNow + alightingPaid);

    rawRows.push({
      id: `cus-b-${b.id}`,
      date: b.createdAt.slice(0, 10),
      timestamp: b.createdAt,
      source: 'تذكرة',
      reference: b.ticketNumber,
      voucherNumber: b.receiptVoucherNumber,
      branchName: branchName(b.branchId),
      description: `${b.bookingType === 'general' ? 'حجز عام' : `تذكرة مقعد #${b.seatNumber || '—'}`} — ${b.paymentMethod}`,
      debit: origFare,
      credit: 0,
      currency: b.currency,
    });

    if ((b.discountAmount || 0) > 0) {
      discountsTotalByCur[b.currency] += b.discountAmount || 0;
      rawRows.push({
        id: `cus-b-disc-${b.id}`,
        date: (b.discountAppliedAt || b.updatedAt).slice(0, 10),
        timestamp: b.discountAppliedAt || b.updatedAt,
        source: 'خصم تذكرة',
        reference: b.ticketNumber,
        voucherNumber: b.discountVoucherNumber,
        branchName: branchName(b.branchId),
        description: `خصم بعد قطع التذكرة${b.discountReason ? ` — ${b.discountReason}` : ''}`,
        debit: 0,
        credit: b.discountAmount || 0,
        currency: b.currency,
      });
    }

    if (totalCollected > 0) {
      rawRows.push({
        id: `cus-b-pay-${b.id}`,
        date: (b.alightingConfirmed && alightingPaid > 0 && paidNow === 0 ? b.alightingConfirmedAt || b.createdAt : b.createdAt).slice(0, 10),
        timestamp: `${b.createdAt.slice(0, 19)}z`,
        source: 'تحصيل تذكرة',
        reference: b.ticketNumber,
        voucherNumber: b.receiptVoucherNumber,
        branchName: branchName(b.branchId),
        description: `تحصيل تذكرة (${b.paymentMethod})${alightingPaid > 0 ? ' شاملاً المتبقي عند النزول' : ''}`,
        debit: 0,
        credit: totalCollected,
        currency: b.currency,
      });
    }
  }

  for (const p of parcels) {
    if (p.status === 'مرتجع/معلق' || !matchesCur(p.currency)) continue;
    if (branchScopeId !== 'ALL' && p.senderBranchId !== branchScopeId && p.receiverBranchId !== branchScopeId) {
      continue;
    }
    const isSender = normalizeCustomerKey(p.senderPhone, p.senderName) === customerKey;
    const isReceiver = normalizeCustomerKey(p.receiverPhone, p.receiverName) === customerKey;
    if (!isSender && !isReceiver) continue;
    if (!inDateRange(p.createdAt, startDate, endDate)) continue;

    if (isSender) {
      customerName = p.senderName || customerName;
      phone = p.senderPhone || phone;
    } else if (isReceiver) {
      customerName = p.receiverName || customerName;
      phone = p.receiverPhone || phone;
    }

    parcelsCountByCur[p.currency] += 1;
    const origShip = p.originalShippingFee ?? p.shippingFee;
    const paidSend = getParcelPaidAtSend(p);
    const dueReceive = getParcelDueAtReceive(p);
    const disc = p.discountAmount || 0;

    if (isSender) {
      if (p.paymentType === 'مدفوع مسبقاً') {
        rawRows.push({
          id: `cus-ps-${p.id}`,
          date: p.createdAt.slice(0, 10),
          timestamp: p.createdAt,
          source: 'طرد (مرسل)',
          reference: p.trackingNumber,
          voucherNumber: p.parcelVoucherNumber || p.receiptVoucherNumber,
          branchName: branchName(p.senderBranchId),
          description: `شحن طرد مرسل إلى ${p.receiverName} (${p.parcelType}) — ${p.paymentType}`,
          debit: origShip,
          credit: 0,
          currency: p.currency,
        });
        if (disc > 0) {
          discountsTotalByCur[p.currency] += disc;
          rawRows.push({
            id: `cus-ps-disc-${p.id}`,
            date: (p.discountAppliedAt || p.updatedAt).slice(0, 10),
            timestamp: p.discountAppliedAt || p.updatedAt,
            source: 'خصم طرد',
            reference: p.trackingNumber,
            voucherNumber: p.discountVoucherNumber,
            branchName: branchName(p.senderBranchId),
            description: `خصم بعد إصدار البوليصة${p.discountReason ? ` — ${p.discountReason}` : ''}`,
            debit: 0,
            credit: disc,
            currency: p.currency,
          });
        }
        if (paidSend > 0) {
          rawRows.push({
            id: `cus-ps-pay-${p.id}`,
            date: p.createdAt.slice(0, 10),
            timestamp: `${p.createdAt.slice(0, 19)}z`,
            source: 'تحصيل طرد',
            reference: p.trackingNumber,
            voucherNumber: p.receiptVoucherNumber,
            branchName: branchName(p.senderBranchId),
            description: `سداد أجرة الشحن عند الإرسال (${p.paymentMethod || 'نقدي'})`,
            debit: 0,
            credit: paidSend,
            currency: p.currency,
          });
        }
      } else {
        // الدفع عند الاستلام — المرسل
        rawRows.push({
          id: `cus-ps-${p.id}`,
          date: p.createdAt.slice(0, 10),
          timestamp: p.createdAt,
          source: 'طرد (مرسل)',
          reference: p.trackingNumber,
          voucherNumber: p.parcelVoucherNumber,
          branchName: branchName(p.senderBranchId),
          description: `طرد مرسل إلى ${p.receiverName} (${p.parcelType}) — الدفع عند الاستلام${
            paidSend > 0 ? ` (دفعة مقدمة ${paidSend})` : ''
          }`,
          debit: paidSend,
          credit: paidSend,
          currency: p.currency,
        });
      }
    }

    if (isReceiver) {
      if (p.paymentType === 'الدفع عند الاستلام') {
        const origDueOnReceiver = Math.max(0, origShip - paidSend) + (p.codAmount || 0);
        rawRows.push({
          id: `cus-pr-${p.id}`,
          date: p.createdAt.slice(0, 10),
          timestamp: p.createdAt,
          source: 'طرد (مستلم)',
          reference: p.trackingNumber,
          voucherNumber: p.parcelVoucherNumber || p.deliveryReceiptVoucherNumber,
          branchName: branchName(p.receiverBranchId),
          description: `طرد وارد من ${p.senderName} (${p.parcelType})${
            p.codAmount > 0 ? ` + قيمة بضاعة ${p.codAmount}` : ''
          }`,
          debit: origDueOnReceiver,
          credit: 0,
          currency: p.currency,
        });
        if (!isSender && disc > 0) {
          discountsTotalByCur[p.currency] += disc;
          rawRows.push({
            id: `cus-pr-disc-${p.id}`,
            date: (p.discountAppliedAt || p.updatedAt).slice(0, 10),
            timestamp: p.discountAppliedAt || p.updatedAt,
            source: 'خصم طرد',
            reference: p.trackingNumber,
            voucherNumber: p.discountVoucherNumber,
            branchName: branchName(p.receiverBranchId),
            description: `خصم على أجرة البوليصة${p.discountReason ? ` — ${p.discountReason}` : ''}`,
            debit: 0,
            credit: disc,
            currency: p.currency,
          });
        }
        if (p.status === 'تم التسليم' && dueReceive > 0) {
          const delDate = getParcelDeliveryDate(p);
          rawRows.push({
            id: `cus-pr-pay-${p.id}`,
            date: delDate,
            timestamp: p.updatedAt,
            source: 'تحصيل طرد',
            reference: p.trackingNumber,
            voucherNumber: p.deliveryReceiptVoucherNumber,
            branchName: branchName(p.receiverBranchId),
            description: `تحصيل المستحق عند التسليم (${p.paymentMethod || 'نقدي'})`,
            debit: 0,
            credit: dueReceive,
            currency: p.currency,
          });
        }
      } else if (!isSender && (p.codAmount || 0) > 0) {
        rawRows.push({
          id: `cus-pr-cod-${p.id}`,
          date: p.createdAt.slice(0, 10),
          timestamp: p.createdAt,
          source: 'طرد (مستلم)',
          reference: p.trackingNumber,
          voucherNumber: p.parcelVoucherNumber,
          branchName: branchName(p.receiverBranchId),
          description: `تحصيل قيمة بضاعة (COD) لطرد وارد من ${p.senderName}`,
          debit: p.codAmount,
          credit: 0,
          currency: p.currency,
        });
        if (p.status === 'تم التسليم') {
          rawRows.push({
            id: `cus-pr-codpay-${p.id}`,
            date: getParcelDeliveryDate(p),
            timestamp: p.updatedAt,
            source: 'تحصيل طرد',
            reference: p.trackingNumber,
            voucherNumber: p.deliveryReceiptVoucherNumber,
            branchName: branchName(p.receiverBranchId),
            description: `سداد قيمة البضاعة عند الاستلام`,
            debit: 0,
            credit: p.codAmount,
            currency: p.currency,
          });
        }
      }
    }
  }

  for (const a of accounting) {
    if (a.accountPartyType !== 'عميل/مرسل') continue;
    if (a.referenceModule && a.referenceModule !== 'manual') continue;
    if (!matchesBranch(a.branchId) || !matchesCur(a.currency)) continue;
    if (!inDateRange(a.date, startDate, endDate)) continue;
    if (normalizeCustomerKey(undefined, a.partyName) !== customerKey) continue;

    let debit = a.debit || 0;
    let credit = a.credit || 0;
    if (a.voucherType === 'سند قبض' && a.debit > 0) {
      debit = 0;
      credit = a.debit;
    } else if (a.voucherType === 'سند صرف' && a.credit > 0) {
      debit = a.credit;
      credit = 0;
    }

    rawRows.push({
      id: `cus-acc-${a.id}`,
      date: a.date,
      timestamp: a.createdAt,
      source: 'سند يدوي',
      reference: a.voucherNumber,
      voucherNumber: a.voucherNumber,
      branchName: branchName(a.branchId),
      description: `${a.voucherType}: ${a.description}`,
      debit,
      credit,
      currency: a.currency,
    });
  }

  rawRows.sort((a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp));

  const runningByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
  const emptyCurTotal = () => ({
    debit: 0,
    credit: 0,
    closingBalance: 0,
    discountsTotal: 0,
    ticketsCount: 0,
    parcelsCount: 0,
  });
  const totalsByCurrency: CustomerAccountStatement['totalsByCurrency'] = {
    YER: emptyCurTotal(),
    YER_NEW: emptyCurTotal(),
    SAR: emptyCurTotal(),
    USD: emptyCurTotal(),
  };

  for (const cur of CURRENCIES) {
    totalsByCurrency[cur].discountsTotal = discountsTotalByCur[cur];
    totalsByCurrency[cur].ticketsCount = ticketsCountByCur[cur];
    totalsByCurrency[cur].parcelsCount = parcelsCountByCur[cur];
  }

  const transactions: CustomerStatementTransaction[] = rawRows.map((row) => {
    runningByCur[row.currency] += row.debit - row.credit;
    const t = totalsByCurrency[row.currency];
    t.debit += row.debit;
    t.credit += row.credit;
    t.closingBalance = runningByCur[row.currency];
    return {
      ...row,
      runningBalance: runningByCur[row.currency],
    };
  });

  return {
    customerKey,
    customerName,
    phone,
    startDate,
    endDate,
    transactions,
    totalsByCurrency,
  };
}

// ============================================================================
// 10. EMPLOYEE / DRIVER ACCOUNT STATEMENT (كشف حساب موظف / سائق مالي شامل)
// ============================================================================

export interface EmployeeStatementTransaction {
  id: string;
  date: string;
  timestamp: string;
  source: 'راتب' | 'صرف راتب' | 'مكافأة' | 'صرف مكافأة' | 'مخالفة/خصم' | 'عهدة سائق' | 'قيد محاسبي';
  reference: string;
  voucherNumber?: string;
  branchName: string;
  description: string;
  debit: number; // عليه (عهدة مستلمة / راتب مصروف / خصم مخالفة)
  credit: number; // له (استحقاق راتب / مكافأة / تسوية لصالحه)
  currency: CurrencyCode;
  runningBalance: number; // + للموظف (له) / - بذمة الموظف (عليه)
}

export interface EmployeeAccountStatement {
  member?: StaffMember;
  branchName: string;
  startDate: string;
  endDate: string;
  transactions: EmployeeStatementTransaction[];
  totalsByCurrency: Record<
    CurrencyCode,
    {
      debit: number; // عليه / مصروف له
      credit: number; // له / مستحقات
      closingBalance: number; // credit - debit (+ مستحق للموظف / - بذمة الموظف)
    }
  >;
}

export function buildEmployeeAccountStatement(params: {
  staffId: string;
  staff: StaffMember[];
  payrolls: PayrollSheet[];
  bonuses: BonusRecord[];
  violations: ViolationRecord[];
  custodies: DriverCustody[];
  accounting: AccountingEntry[];
  branches: Branch[];
  startDate: string;
  endDate: string;
  currencyScope?: 'ALL' | CurrencyCode;
}): EmployeeAccountStatement {
  const {
    staffId,
    staff,
    payrolls,
    bonuses,
    violations,
    custodies,
    accounting,
    branches,
    startDate,
    endDate,
    currencyScope = 'ALL',
  } = params;

  const branchName = (id?: string) => branches.find((b) => b.id === id)?.name || id || '—';
  const matchesCur = (cur: CurrencyCode) => currencyScope === 'ALL' || cur === currencyScope;
  const member = staff.find((s) => s.id === staffId) || staff[0];

  const emptyTotals = (): EmployeeAccountStatement['totalsByCurrency'] => ({
    YER: {debit: 0, credit: 0, closingBalance: 0},
    YER_NEW: {debit: 0, credit: 0, closingBalance: 0},
    SAR: {debit: 0, credit: 0, closingBalance: 0},
    USD: {debit: 0, credit: 0, closingBalance: 0},
  });

  if (!member) {
    return {
      member: undefined,
      branchName: '—',
      startDate,
      endDate,
      transactions: [],
      totalsByCurrency: emptyTotals(),
    };
  }

  const matchMember = (refId?: string, refName?: string, refPhone?: string) => {
    if (refId && refId === member.id) return true;
    if (refName && refName.trim() === member.fullName.trim()) return true;
    if (refPhone && refPhone.trim() && refPhone.trim() === member.phone.trim()) return true;
    return false;
  };

  const rawRows: Array<Omit<EmployeeStatementTransaction, 'runningBalance'>> = [];
  const payrollMonthsIncluded = new Set<string>();
  const includedBonusIds = new Set<string>();
  const includedViolationAccIds = new Set<string>();

  // 1. Payroll sheets (معتمدة أو مصروفة ومرحلة)
  for (const sheet of payrolls) {
    if (sheet.status === 'مسودة') continue;
    if (!inDateRange(sheet.date, startDate, endDate)) continue;
    const line = sheet.lines.find((l) => l.staffId === member.id);
    if (!line || !matchesCur(line.currency)) continue;

    payrollMonthsIncluded.add(sheet.month);
    const grossEntitlement =
      (line.baseSalary || 0) + (line.approvedBonuses || 0) + (line.overtimeOrAllowance || 0);
    const deductions = (line.approvedPenalties || 0) + (line.advancesOrOtherDeductions || 0);

    if (grossEntitlement > 0) {
      rawRows.push({
        id: `emp-pay-ent-${sheet.id}`,
        date: sheet.date,
        timestamp: sheet.createdAt,
        source: 'راتب',
        reference: sheet.payrollNumber,
        voucherNumber: sheet.voucherNumbers?.[0],
        branchName: line.branchName || branchName(line.branchId),
        description: `استحقاق راتب شهر ${sheet.month} (أساسي ${line.baseSalary}${
          line.approvedBonuses > 0 ? ` + مكافآت ${line.approvedBonuses}` : ''
        }${line.overtimeOrAllowance > 0 ? ` + بدلات ${line.overtimeOrAllowance}` : ''})`,
        debit: 0,
        credit: grossEntitlement,
        currency: line.currency,
      });
    }

    if (deductions > 0) {
      rawRows.push({
        id: `emp-pay-ded-${sheet.id}`,
        date: sheet.date,
        timestamp: `${sheet.createdAt.slice(0, 19)}y`,
        source: 'مخالفة/خصم',
        reference: sheet.payrollNumber,
        branchName: line.branchName || branchName(line.branchId),
        description: `خصومات كشف راتب ${sheet.month} (جزاءات ${line.approvedPenalties}${
          line.advancesOrOtherDeductions > 0 ? ` + سلف/أخرى ${line.advancesOrOtherDeductions}` : ''
        })`,
        debit: deductions,
        credit: 0,
        currency: line.currency,
      });
    }

    if (sheet.status === 'مصروف ومرحل' && line.netSalary > 0) {
      rawRows.push({
        id: `emp-pay-disb-${sheet.id}`,
        date: (sheet.approvedAt || sheet.updatedAt).slice(0, 10),
        timestamp: `${sheet.updatedAt.slice(0, 19)}z`,
        source: 'صرف راتب',
        reference: sheet.payrollNumber,
        voucherNumber: sheet.voucherNumbers?.[0],
        branchName: line.branchName || branchName(line.branchId),
        description: `صرف صافي راتب شهر ${sheet.month} (${sheet.title})`,
        debit: line.netSalary,
        credit: 0,
        currency: line.currency,
      });
    }
  }

  // 2. Bonuses not already bundled inside a non-draft payroll sheet for that month
  for (const b of bonuses) {
    if (b.status === 'ملغاة' || b.status === 'مقترحة') continue;
    if (!matchesCur(b.currency) || !inDateRange(b.date, startDate, endDate)) continue;
    if (!matchMember(b.staffId, b.staffName)) continue;
    if (b.accountingEntryId) includedBonusIds.add(b.accountingEntryId);

    if (b.disbursementMode === 'ترحيل لكشف الراتب' && payrollMonthsIncluded.has(b.month)) {
      continue;
    }

    rawRows.push({
      id: `emp-bon-ent-${b.id}`,
      date: b.date,
      timestamp: b.createdAt,
      source: 'مكافأة',
      reference: b.bonusNumber,
      voucherNumber: b.voucherNumber,
      branchName: branchName(b.branchId),
      description: `استحقاق ${b.bonusType} — ${b.reason}`,
      debit: 0,
      credit: b.amount,
      currency: b.currency,
    });

    if (b.status === 'مصروفة ومرحلة') {
      rawRows.push({
        id: `emp-bon-pay-${b.id}`,
        date: (b.approvedAt || b.updatedAt).slice(0, 10),
        timestamp: b.updatedAt,
        source: 'صرف مكافأة',
        reference: b.bonusNumber,
        voucherNumber: b.voucherNumber,
        branchName: branchName(b.branchId),
        description: `صرف مكافأة بسند (${b.bonusType})`,
        debit: b.amount,
        credit: 0,
        currency: b.currency,
      });
    }
  }

  // 3. Approved Violations (avoid double-counting months already deducted on payroll)
  for (const v of violations) {
    if (v.status !== 'معتمدة ومخصومة' || (v.penaltyAmount || 0) <= 0) continue;
    if (!matchesCur(v.currency) || !inDateRange(v.date, startDate, endDate)) continue;
    if (!matchMember(v.staffId, v.staffName)) continue;
    if (v.accountingEntryId) includedViolationAccIds.add(v.accountingEntryId);
    if (payrollMonthsIncluded.has(v.date.slice(0, 7))) continue;

    rawRows.push({
      id: `emp-vio-${v.id}`,
      date: v.date,
      timestamp: v.createdAt,
      source: 'مخالفة/خصم',
      reference: v.violationNumber,
      branchName: branchName(v.branchId),
      description: `خصم مخالفة: ${v.title}${v.referenceLabel ? ` (${v.referenceLabel})` : ''}`,
      debit: v.penaltyAmount,
      credit: 0,
      currency: v.currency,
    });
  }

  // 4. Driver Custodies & road expenses
  for (const c of custodies) {
    if (!matchesCur(c.currency)) continue;
    if (!matchMember(c.driverId, c.driverName, c.driverPhone)) continue;
    const openDate = c.openedAt.slice(0, 10);
    if (!inDateRange(openDate, startDate, endDate)) continue;

    if ((c.openingAdvance || 0) > 0) {
      rawRows.push({
        id: `emp-cst-adv-${c.id}`,
        date: openDate,
        timestamp: c.openedAt,
        source: 'عهدة سائق',
        reference: c.custodyNumber,
        voucherNumber: c.disbursementVoucherNumber,
        branchName: branchName(c.branchId),
        description: `عهدة تشغيلية مسلمة للسائق (${c.status})`,
        debit: c.openingAdvance,
        credit: 0,
        currency: c.currency,
      });
    }
    if ((c.collectedAmount || 0) > 0) {
      rawRows.push({
        id: `emp-cst-col-${c.id}`,
        date: openDate,
        timestamp: `${c.openedAt.slice(0, 19)}y`,
        source: 'عهدة سائق',
        reference: c.custodyNumber,
        branchName: branchName(c.branchId),
        description: `محصلات نقدية مستلمة بيد السائق خلال الرحلة`,
        debit: c.collectedAmount,
        credit: 0,
        currency: c.currency,
      });
    }
    if ((c.approvedExpenses || 0) > 0) {
      rawRows.push({
        id: `emp-cst-exp-${c.id}`,
        date: (c.closedAt || c.updatedAt).slice(0, 10),
        timestamp: `${(c.closedAt || c.updatedAt).slice(0, 19)}z`,
        source: 'عهدة سائق',
        reference: c.custodyNumber,
        branchName: branchName(c.branchId),
        description: `مصروفات طريق معتمدة مخصومة من العهدة`,
        debit: 0,
        credit: c.approvedExpenses,
        currency: c.currency,
      });
    }
  }

  // 5. Direct manual accounting entries linked to this employee/driver (excluding duplicated custody/violation/bonus/payroll vouchers)
  for (const a of accounting) {
    if (!matchesCur(a.currency) || !inDateRange(a.date, startDate, endDate)) continue;
    if (a.accountPartyType !== 'موظف' && a.accountPartyType !== 'سائق') continue;
    if (!matchMember(a.partyId, a.partyName)) continue;
    if (
      a.referenceModule === 'custody' ||
      a.referenceModule === 'bonuses' ||
      a.referenceModule === 'payrolls' ||
      includedBonusIds.has(a.id) ||
      includedViolationAccIds.has(a.id)
    ) {
      continue;
    }

    // Standard manual accounting:
    // سند صرف لموظف (سلفة/مبلغ مدفوع له -> عليه/debit)
    // سند قبض من موظف (توريد/سداد سلفة -> له/credit)
    let debit = a.debit || 0;
    let credit = a.credit || 0;
    if (a.voucherType === 'سند قبض' && a.debit > 0) {
      debit = 0;
      credit = a.debit;
    } else if (a.voucherType === 'سند صرف' && a.credit > 0) {
      debit = a.credit;
      credit = 0;
    } else if (a.voucherType === 'قيد تسوية' && a.referenceModule === 'violations') {
      continue; // Handled cleanly via violations block
    }

    rawRows.push({
      id: `emp-acc-${a.id}`,
      date: a.date,
      timestamp: a.createdAt,
      source: 'قيد محاسبي',
      reference: a.voucherNumber,
      voucherNumber: a.voucherNumber,
      branchName: branchName(a.branchId),
      description: `${a.voucherType}: ${a.description}`,
      debit,
      credit,
      currency: a.currency,
    });
  }

  rawRows.sort((a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp));

  const runningByCur: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
  const totalsByCurrency = emptyTotals();

  const transactions: EmployeeStatementTransaction[] = rawRows.map((row) => {
    runningByCur[row.currency] += row.credit - row.debit;
    const t = totalsByCurrency[row.currency];
    t.debit += row.debit;
    t.credit += row.credit;
    t.closingBalance = runningByCur[row.currency];
    return {
      ...row,
      runningBalance: runningByCur[row.currency],
    };
  });

  return {
    member,
    branchName: branchName(member.branchId),
    startDate,
    endDate,
    transactions,
    totalsByCurrency,
  };
}

// ============================================================================
// 11. BONUSES & PAYROLLS PERIOD REPORT (تقرير المكافآت والحوافز وكشوفات المرتبات)
// ============================================================================

export interface BonusesPayrollCurrencyTotal {
  currency: CurrencyCode;
  bonusesCount: number;
  bonusesApprovedOrPaid: number;
  payrollBaseSalaries: number;
  payrollBonuses: number;
  payrollAllowances: number;
  payrollPenalties: number;
  payrollOtherDeductions: number;
  payrollNetTotal: number;
}

export interface BonusesPayrollReport {
  startDate: string;
  endDate: string;
  bonuses: BonusRecord[];
  payrolls: PayrollSheet[];
  currencyTotals: Record<CurrencyCode, BonusesPayrollCurrencyTotal>;
}

export function buildBonusesPayrollReport(params: {
  bonuses: BonusRecord[];
  payrolls: PayrollSheet[];
  startDate: string;
  endDate: string;
  branchScopeId: string;
  currencyScope: 'ALL' | CurrencyCode;
}): BonusesPayrollReport {
  const {bonuses, payrolls, startDate, endDate, branchScopeId, currencyScope} = params;

  const matchedBonuses = bonuses
    .filter((b) => {
      if (!inDateRange(b.date, startDate, endDate)) return false;
      if (branchScopeId !== 'ALL' && b.branchId !== branchScopeId) return false;
      if (currencyScope !== 'ALL' && b.currency !== currencyScope) return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const matchedPayrolls = payrolls
    .filter((p) => {
      if (!inDateRange(p.date, startDate, endDate)) return false;
      if (
        branchScopeId !== 'ALL' &&
        p.branchScopeId !== 'ALL' &&
        p.branchScopeId !== branchScopeId &&
        !p.lines.some((l) => l.branchId === branchScopeId)
      ) {
        return false;
      }
      if (currencyScope !== 'ALL' && !p.lines.some((l) => l.currency === currencyScope)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.month.localeCompare(a.month) || b.date.localeCompare(a.date));

  const emptyCur = (cur: CurrencyCode): BonusesPayrollCurrencyTotal => ({
    currency: cur,
    bonusesCount: 0,
    bonusesApprovedOrPaid: 0,
    payrollBaseSalaries: 0,
    payrollBonuses: 0,
    payrollAllowances: 0,
    payrollPenalties: 0,
    payrollOtherDeductions: 0,
    payrollNetTotal: 0,
  });

  const currencyTotals: Record<CurrencyCode, BonusesPayrollCurrencyTotal> = {
    YER: emptyCur('YER'),
    YER_NEW: emptyCur('YER_NEW'),
    SAR: emptyCur('SAR'),
    USD: emptyCur('USD'),
  };

  for (const b of matchedBonuses) {
    const t = currencyTotals[b.currency];
    t.bonusesCount += 1;
    if (b.status === 'معتمدة' || b.status === 'مصروفة ومرحلة') {
      t.bonusesApprovedOrPaid += b.amount || 0;
    }
  }

  for (const sheet of matchedPayrolls) {
    for (const line of sheet.lines) {
      if (branchScopeId !== 'ALL' && line.branchId !== branchScopeId) continue;
      if (currencyScope !== 'ALL' && line.currency !== currencyScope) continue;
      const t = currencyTotals[line.currency];
      t.payrollBaseSalaries += line.baseSalary || 0;
      t.payrollBonuses += line.approvedBonuses || 0;
      t.payrollAllowances += line.overtimeOrAllowance || 0;
      t.payrollPenalties += line.approvedPenalties || 0;
      t.payrollOtherDeductions += line.advancesOrOtherDeductions || 0;
      t.payrollNetTotal += line.netSalary || 0;
    }
  }

  return {
    startDate,
    endDate,
    bonuses: matchedBonuses,
    payrolls: matchedPayrolls,
    currencyTotals,
  };
}
