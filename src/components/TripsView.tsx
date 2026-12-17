import React, {useMemo, useState} from 'react';
import {
  ArrowLeftRight,
  Bus,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Link2,
  MessageSquare,
  Package,
  Percent,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {
  BookingType,
  CashPaymentMode,
  CurrencyCode,
  DriverCustody,
  PaymentMethod,
  TicketBooking,
  TicketStatus,
  TransferDestinationType,
  Trip,
  TripStatus,
} from '../types/erp';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {
  buildTripWhatsAppSummary,
  CURRENCY_LABELS,
  DEFAULT_APPROVED_BANKS,
  formatDateTimeAr,
  formatMoney,
  formatPaymentDetailLabel,
  generateId,
  getExchangeRateToBaseYer,
  normalizePaymentMethodLabel,
  todayISO,
} from '../utils/formatters';
import {
  normalizeExcelString,
  parseCurrencyCode,
  parseExcelDateISO,
  parseExcelNumber,
  parsePaymentMethodInput,
  resolveBranchByInput,
  type ExcelColumnDef,
} from '../utils/excelImporter';
import {convertToYer} from '../utils/reportsCalculations';
import {ExcelImportModal} from './ExcelImportModal';
import {NumericInput} from './NumericInput';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

const TRIP_STATUSES: TripStatus[] = ['مجدولة', 'قيد الانطلاق', 'في الطريق', 'مكتملة', 'ملغاة'];
const TICKET_STATUSES: TicketStatus[] = ['مؤكد', 'راكب', 'متخلف', 'ملغي'];

export const TripsView: React.FC = () => {
  const {
    branches,
    trips,
    bookings,
    parcels,
    custodies,
    staff,
    violations,
    exchangeRates,
    settings,
    currentUser,
    enabledCurrencies,
    hasPermission,
    saveTrip,
    transferTripEnRoute,
    deleteTrip,
    saveBooking,
    applyBookingDiscount,
    ensureBookingReceiptVoucher,
    collectBookingRemainingVoucher,
    assignGeneralBookingToTrip,
    confirmPassengerArrival,
    updateBookingStatus,
    deleteBooking,
    saveParcel,
    saveCustody,
    ensureCustodyDisbursementVoucher,
    openViolationModal,
    setPrintRequest,
    setWhatsappDraft,
    notify,
  } = useErp();

  const canManageTrips = hasPermission('manage_trips');
  const canManageParcels = hasPermission('manage_parcels');
  const canManageCustody = hasPermission('manage_custody');
  const canManageViolations = hasPermission('manage_violations');
  const canDelete = hasPermission('delete_records');
  const canPrint = hasPermission('export_print');
  const canConfirmArrival = [
    'hq_admin',
    'exec_management',
    'transport_manager',
    'branch_manager',
    'inbound_clerk',
    'parcel_officer',
  ].includes(currentUser.role);

  const approvedBanks =
    settings.approvedBanks && settings.approvedBanks.length > 0
      ? settings.approvedBanks
      : DEFAULT_APPROVED_BANKS;
  const driverStaffList = useMemo(
    () => staff.filter((s) => s.category === 'سائق' && s.isActive),
    [staff]
  );

  const operationalBranches = useMemo(() => {
    const ops = branches.filter((b) => b.type !== 'hq');
    return ops.length > 0 ? ops : branches;
  }, [branches]);

  const scope = settings.activeBranchId;
  const isBranchScope = scope !== 'ALL' && scope !== 'hq-admin-01';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedTripId, setSelectedTripId] = useState<string>(trips[0]?.id || '');

  // Trip Modal
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [tripForm, setTripForm] = useState({
    originBranchId: operationalBranches[0]?.id || 'br-mrb-hq',
    destinationBranchId: operationalBranches[1]?.id || 'br-adn-01',
    routeLabel: 'مأرب ← شبوة ← عدن',
    departureDate: todayISO(),
    departureTime: '07:00',
    vehicleCode: 'حافلة VIP-05',
    vehiclePlate: 'مأرب 50123',
    driverId: '',
    driverName: '',
    driverPhone: '',
    totalSeats: 45,
    baseFare: 0,
    currency: (settings.defaultCurrency || 'YER_NEW') as CurrencyCode,
    status: 'مجدولة' as TripStatus,
    notes: '',
  });

  // En-Route Trip Transfer Modal
  const [transferModalTripId, setTransferModalTripId] = useState<string | null>(null);
  const [transferForm, setTransferForm] = useState({
    newDriverId: '',
    newDriverName: '',
    newDriverPhone: '',
    newVehicleCode: '',
    newVehiclePlate: '',
    reason: 'عطل ميكانيكي مفاجئ — نقل كامل للركاب والطرود لباص بديل',
  });

  // Ticket / Direct Walk-In / General Booking Modal
  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
  const [ticketForm, setTicketForm] = useState({
    bookingType: 'trip' as BookingType,
    tripId: trips[0]?.id || '',
    originBranchId: isBranchScope ? scope : operationalBranches[0]?.id || 'br-mrb-hq',
    destinationBranchId: operationalBranches[1]?.id || 'br-adn-01',
    passengerName: '',
    passengerPhone: '',
    passengerIdNumber: '',
    seatNumber: 1,
    fareAmount: 0,
    currency: (settings.defaultCurrency || 'YER_NEW') as CurrencyCode,
    paymentMethod: 'نقدي' as PaymentMethod,
    cashPaymentMode: 'نقدي بالكامل' as CashPaymentMode,
    boardingAlightingTiming: 'عند النزول' as 'عند الركوب' | 'عند النزول',
    paidNowAmount: 0,
    transferDestinationType: 'bank' as TransferDestinationType,
    transferTargetName: approvedBanks[0] || '',
    transferRef: '',
    branchId: scope !== 'ALL' ? scope : branches[0]?.id || 'br-mrb-hq',
    status: 'مؤكد' as TicketStatus,
    notes: '',
    autoVoucher: true,
  });

  // Assign General Booking to Trip Modal
  const [assignBookingId, setAssignBookingId] = useState<string | null>(null);
  const [assignTripId, setAssignTripId] = useState<string>('');
  const [assignSeatNumber, setAssignSeatNumber] = useState<number>(1);
  const [tripImportOpen, setTripImportOpen] = useState(false);
  const [ticketImportOpen, setTicketImportOpen] = useState(false);

  // Post-Issue Ticket / Booking Discount Modal
  const [discountModalBookingId, setDiscountModalBookingId] = useState<string | null>(null);
  const [discountAmountInput, setDiscountAmountInput] = useState<number>(0);
  const [discountReasonInput, setDiscountReasonInput] = useState<string>('');
  const discountTargetBooking = useMemo(
    () => bookings.find((b) => b.id === discountModalBookingId) || null,
    [bookings, discountModalBookingId]
  );

  const openDiscountModal = (b: TicketBooking) => {
    setDiscountModalBookingId(b.id);
    setDiscountAmountInput(b.discountAmount || 0);
    setDiscountReasonInput(b.discountReason || '');
  };

  const handleConfirmBookingDiscount = async (e: React.FormEvent, printAfter = false) => {
    e.preventDefault();
    if (!discountTargetBooking) return;
    const result = await applyBookingDiscount(
      discountTargetBooking.id,
      discountAmountInput,
      discountReasonInput
    );
    if (!result) return;
    const updated = result.booking;
    setDiscountModalBookingId(null);
    if (printAfter && canPrint) {
      setPrintRequest({
        kind: 'ticket',
        title: `${updated.bookingType === 'general' ? 'إيصال حجز عام' : 'تذكرة سفر'} ${updated.ticketNumber}`,
        recordId: updated.id,
      });
    }
  };

  const filteredTrips = useMemo(() => {
    return trips.filter((t) => {
      if (scope !== 'ALL' && t.originBranchId !== scope && t.destinationBranchId !== scope) {
        return false;
      }
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          t.tripNumber.toLowerCase().includes(q) ||
          t.routeLabel.toLowerCase().includes(q) ||
          t.driverName.toLowerCase().includes(q) ||
          t.vehiclePlate.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [trips, scope, statusFilter, search]);

  const selectedTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) || filteredTrips[0] || null,
    [trips, selectedTripId, filteredTrips]
  );

  const selectedTripBookings = useMemo(
    () => (selectedTrip ? bookings.filter((b) => b.tripId === selectedTrip.id) : []),
    [bookings, selectedTrip]
  );

  const [generalScopeFilter, setGeneralScopeFilter] = useState<'ALL' | 'CURRENT'>('ALL');

  // Unassigned General Bookings Queue (Visible from ANY branch across the network)
  const generalBookingsQueue = useMemo(() => {
    return bookings.filter((b) => {
      if (b.tripId || b.status === 'ملغي') return false;
      const isGeneral = b.bookingType === 'general' || !b.tripId;
      if (!isGeneral) return false;
      if (
        generalScopeFilter === 'CURRENT' &&
        scope !== 'ALL' &&
        b.branchId !== scope &&
        b.originBranchId !== scope &&
        b.destinationBranchId !== scope
      ) {
        return false;
      }
      return true;
    });
  }, [bookings, scope, generalScopeFilter]);

  const selectedTripParcels = useMemo(
    () => (selectedTrip ? parcels.filter((p) => p.tripId === selectedTrip.id) : []),
    [parcels, selectedTrip]
  );

  const availableParcelsToAttach = useMemo(
    () =>
      selectedTrip
        ? parcels.filter((p) => p.tripId !== selectedTrip.id && p.status !== 'تم التسليم')
        : [],
    [parcels, selectedTrip]
  );

  const selectedTripCustodies = useMemo(
    () => (selectedTrip ? custodies.filter((c) => c.tripId === selectedTrip.id) : []),
    [custodies, selectedTrip]
  );

  const [attachParcelId, setAttachParcelId] = useState('');
  const [custodyModalOpen, setCustodyModalOpen] = useState(false);
  const [custodyForm, setCustodyForm] = useState({
    branchId: scope !== 'ALL' ? scope : branches[0]?.id || 'br-mrb-hq',
    openingAdvance: 0,
    currency: (settings.defaultCurrency || 'YER_NEW') as CurrencyCode,
    notes: '',
    autoVoucher: true,
  });

  const takenSeats = useMemo(
    () =>
      new Set(
        selectedTripBookings
          .filter((b) => b.status !== 'ملغي' && typeof b.seatNumber === 'number')
          .map((b) => b.seatNumber as number)
      ),
    [selectedTripBookings]
  );

  const openNewTripModal = () => {
    setEditingTripId(null);
    setTripForm({
      originBranchId: isBranchScope ? scope : operationalBranches[0]?.id || 'br-mrb-hq',
      destinationBranchId: operationalBranches[1]?.id || 'br-adn-01',
      routeLabel: 'مأرب ← عدن',
      departureDate: todayISO(),
      departureTime: '07:00',
      vehicleCode: 'حافلة VIP-06',
      vehiclePlate: 'مأرب 61204',
      driverId: '',
      driverName: '',
      driverPhone: '',
      totalSeats: 45,
      baseFare: 0,
      currency: settings.defaultCurrency || 'YER_NEW',
      status: 'مجدولة',
      notes: '',
    });
    setTripModalOpen(true);
  };

  const openEditTripModal = (trip: Trip) => {
    setEditingTripId(trip.id);
    setTripForm({
      originBranchId: trip.originBranchId,
      destinationBranchId: trip.destinationBranchId,
      routeLabel: trip.routeLabel,
      departureDate: trip.departureDate,
      departureTime: trip.departureTime,
      vehicleCode: trip.vehicleCode,
      vehiclePlate: trip.vehiclePlate,
      driverId: trip.driverId,
      driverName: trip.driverName,
      driverPhone: trip.driverPhone,
      totalSeats: trip.totalSeats,
      baseFare: trip.baseFare,
      currency: trip.currency,
      status: trip.status,
      notes: trip.notes || '',
    });
    setTripModalOpen(true);
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tripForm.driverName.trim()) {
      notify('يرجى إدخال أو اختيار اسم السائق', 'warning');
      return;
    }
    const existing = editingTripId ? trips.find((t) => t.id === editingTripId) : undefined;
    const record: Trip = {
      id: existing?.id || generateId('TRP'),
      tripNumber: existing?.tripNumber || `SLM-TR-${new Date().getFullYear()}-${String(trips.length + 101)}`,
      originBranchId: tripForm.originBranchId,
      destinationBranchId: tripForm.destinationBranchId,
      routeLabel: tripForm.routeLabel,
      departureDate: tripForm.departureDate,
      departureTime: tripForm.departureTime,
      vehicleCode: tripForm.vehicleCode,
      vehiclePlate: tripForm.vehiclePlate,
      driverId: tripForm.driverId || existing?.driverId || `drv-${Date.now().toString().slice(-4)}`,
      driverName: tripForm.driverName.trim(),
      driverPhone: tripForm.driverPhone.trim(),
      totalSeats: Number(tripForm.totalSeats) || 45,
      baseFare: Number(tripForm.baseFare) || 0,
      currency: tripForm.currency,
      status: tripForm.status,
      notes: tripForm.notes,
      transferHistory: existing?.transferHistory,
      updatedAt: new Date().toISOString(),
    };
    await saveTrip(record);
    setSelectedTripId(record.id);
    setTripModalOpen(false);
  };

  const openTransferModal = (trip: Trip) => {
    setTransferModalTripId(trip.id);
    setTransferForm({
      newDriverId: '',
      newDriverName: '',
      newDriverPhone: '',
      newVehicleCode: '',
      newVehiclePlate: '',
      reason: 'تعطل الحافلة أثناء الطريق — نقل الركاب والطرود لباص بديل',
    });
  };

  const handleConfirmTripTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferModalTripId) return;
    if (!transferForm.newDriverName.trim() || !transferForm.newVehicleCode.trim()) {
      notify('يرجى إدخال بيانات السائق والباص المستلم البديل', 'warning');
      return;
    }
    await transferTripEnRoute(transferModalTripId, transferForm);
    setTransferModalTripId(null);
  };

  const openNewTicketModal = (mode: BookingType, seatPreset?: number) => {
    setEditingBookingId(null);
    const trip = mode === 'trip' ? selectedTrip : null;
    let firstFreeSeat = seatPreset || 1;
    if (trip && !seatPreset) {
      for (let i = 1; i <= trip.totalSeats; i++) {
        if (!takenSeats.has(i)) {
          firstFreeSeat = i;
          break;
        }
      }
    }
    const baseFare = trip ? trip.baseFare : 0;
    const cur = trip?.currency || settings.defaultCurrency || 'YER_NEW';
    setTicketForm({
      bookingType: mode,
      tripId: trip?.id || trips[0]?.id || '',
      originBranchId: isBranchScope ? scope : trip?.originBranchId || operationalBranches[0]?.id || 'br-mrb-hq',
      destinationBranchId:
        trip?.destinationBranchId ||
        operationalBranches.find((b) => b.id !== scope)?.id ||
        operationalBranches[1]?.id ||
        'br-adn-01',
      passengerName: '',
      passengerPhone: '',
      passengerIdNumber: '',
      seatNumber: firstFreeSeat,
      fareAmount: baseFare,
      currency: cur,
      paymentMethod: 'نقدي',
      cashPaymentMode: 'نقدي بالكامل',
      boardingAlightingTiming: 'عند النزول',
      paidNowAmount: baseFare,
      transferDestinationType: 'bank',
      transferTargetName: approvedBanks[0] || '',
      transferRef: '',
      branchId: isBranchScope ? scope : trip?.originBranchId || operationalBranches[0]?.id || 'br-mrb-hq',
      status: 'مؤكد',
      notes: '',
      autoVoucher: true,
    });
    setTicketModalOpen(true);
  };

  const openEditTicketModal = (b: TicketBooking) => {
    setEditingBookingId(b.id);
    const normalizedCashMode: CashPaymentMode =
      b.cashPaymentMode === 'عند الإرسال وعند الاستلام'
        ? 'عند الركوب أو النزول'
        : b.cashPaymentMode || 'نقدي بالكامل';
    setTicketForm({
      bookingType: b.bookingType || (b.tripId ? 'trip' : 'general'),
      tripId: b.tripId || trips[0]?.id || '',
      originBranchId: b.originBranchId || b.branchId || operationalBranches[0]?.id || 'br-mrb-hq',
      destinationBranchId: b.destinationBranchId || operationalBranches[1]?.id || 'br-adn-01',
      passengerName: b.passengerName,
      passengerPhone: b.passengerPhone,
      passengerIdNumber: b.passengerIdNumber || '',
      seatNumber: b.seatNumber || 1,
      fareAmount: b.fareAmount,
      currency: b.currency,
      paymentMethod: normalizePaymentMethodLabel(b.paymentMethod),
      cashPaymentMode: normalizedCashMode,
      boardingAlightingTiming: b.boardingAlightingTiming || 'عند النزول',
      paidNowAmount: b.paidNowAmount ?? b.fareAmount,
      transferDestinationType: b.transferDestinationType || 'bank',
      transferTargetName: b.transferTargetName || approvedBanks[0] || '',
      transferRef: b.transferRef || '',
      branchId: b.branchId,
      status: b.status,
      notes: b.notes || '',
      autoVoucher: Boolean(b.receiptAccountingEntryId || b.receiptVoucherNumber || b.paymentMethod !== 'آجل'),
    });
    setTicketModalOpen(true);
  };

  const submitTicket = async (printMode?: 'ticket' | 'receipt') => {
    if (!ticketForm.passengerName.trim() || !ticketForm.passengerPhone.trim()) {
      notify('يرجى إدخال اسم الراكب ورقم الهاتف', 'warning');
      return;
    }
    if (ticketForm.bookingType === 'trip' && !ticketForm.tripId) {
      notify('يرجى اختيار رحلة أو تحويل نوع الحجز إلى حجز عام', 'warning');
      return;
    }

    const totalFare = Number(ticketForm.fareAmount) || 0;
    const method = ticketForm.paymentMethod;
    let paidNow = totalFare;
    let remaining = 0;

    if (method === 'آجل') {
      paidNow = 0;
      remaining = totalFare;
    } else if (method === 'نقدي') {
      if (ticketForm.cashPaymentMode === 'نقدي بالكامل') {
        paidNow = totalFare;
        remaining = 0;
      } else {
        paidNow = Math.min(Math.max(Number(ticketForm.paidNowAmount) || 0, 0), totalFare);
        remaining = Math.max(0, totalFare - paidNow);
      }
    } else {
      // تحويل
      paidNow = totalFare;
      remaining = 0;
    }

    const targetTrip =
      ticketForm.bookingType === 'trip'
        ? trips.find((t) => t.id === ticketForm.tripId)
        : undefined;

    const rate = getExchangeRateToBaseYer(ticketForm.currency, exchangeRates);

    const existing = editingBookingId ? bookings.find((b) => b.id === editingBookingId) : undefined;

    const booking: TicketBooking = {
      ...(existing || {}),
      id: existing?.id || generateId('TKT'),
      ticketNumber:
        existing?.ticketNumber ||
        `${ticketForm.bookingType === 'general' ? 'GEN' : 'TKT'}-${new Date().getFullYear()}-${Math.floor(5000 + Math.random() * 4999)}`,
      bookingType: ticketForm.bookingType,
      tripId: ticketForm.bookingType === 'trip' ? ticketForm.tripId : undefined,
      branchId: ticketForm.branchId,
      originBranchId: ticketForm.originBranchId,
      destinationBranchId:
        ticketForm.bookingType === 'general'
          ? ticketForm.destinationBranchId
          : targetTrip?.destinationBranchId || ticketForm.destinationBranchId,
      passengerName: ticketForm.passengerName.trim(),
      passengerPhone: ticketForm.passengerPhone.trim(),
      passengerIdNumber: ticketForm.passengerIdNumber.trim(),
      seatNumber: ticketForm.bookingType === 'trip' ? Number(ticketForm.seatNumber) : undefined,
      fareAmount: totalFare,
      currency: ticketForm.currency,
      exchangeRateToYer: rate,
      paymentMethod: method,
      cashPaymentMode: method === 'نقدي' ? ticketForm.cashPaymentMode : undefined,
      boardingAlightingTiming:
        method === 'نقدي' && ticketForm.cashPaymentMode === 'عند الركوب أو النزول'
          ? 'عند النزول'
          : undefined,
      paidNowAmount: paidNow,
      remainingAmount: remaining,
      transferDestinationType: method === 'تحويل' ? ticketForm.transferDestinationType : undefined,
      transferTargetName: method === 'تحويل' ? ticketForm.transferTargetName : undefined,
      transferRef: method === 'تحويل' ? ticketForm.transferRef.trim() : undefined,
      status: ticketForm.status,
      notes: ticketForm.notes.trim() || undefined,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const res = await saveBooking(booking, ticketForm.autoVoucher || printMode === 'receipt');
    setEditingBookingId(null);
    setTicketModalOpen(false);
    if (printMode === 'receipt' && canPrint) {
      const entry =
        res.receiptEntry || (await ensureBookingReceiptVoucher(res.booking.id, 'initial'));
      if (entry) {
        setPrintRequest({
          kind: 'voucher',
          title: `سند قبض ${entry.voucherNumber} — ${res.booking.ticketNumber}`,
          recordId: entry.id,
        });
      } else {
        notify('الحجز آجل بالكامل — تمت طباعة إيصال الحجز بدلاً من سند القبض', 'warning');
        setPrintRequest({
          kind: 'ticket',
          title: `إيصال حجز ${res.booking.ticketNumber}`,
          recordId: res.booking.id,
        });
      }
    }
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTicket();
  };

  const handlePrintBookingReceiptVoucher = async (booking: TicketBooking) => {
    const entry = await ensureBookingReceiptVoucher(booking.id, 'initial');
    if (entry) {
      setPrintRequest({
        kind: 'voucher',
        title: `سند قبض الركوب ${entry.voucherNumber} — ${booking.ticketNumber}`,
        recordId: entry.id,
      });
    } else {
      notify('لا توجد دفعة مدفوعة عند الركوب — استخدم زر «سند قبض المتبقي» عند استلام المبلغ المتبقي', 'warning');
    }
  };

  const handleCollectBookingRemainingVoucher = async (booking: TicketBooking) => {
    const entry = await collectBookingRemainingVoucher(booking.id);
    if (entry) {
      setPrintRequest({
        kind: 'voucher',
        title: `سند قبض المتبقي ${entry.voucherNumber} — ${booking.ticketNumber}`,
        recordId: entry.id,
      });
    }
  };

  const openAssignModal = (booking: TicketBooking) => {
    const preferredTrip =
      trips.find(
        (t) =>
          t.status !== 'ملغاة' &&
          t.status !== 'مكتملة' &&
          (!booking.destinationBranchId || t.destinationBranchId === booking.destinationBranchId)
      ) || trips.find((t) => t.status !== 'ملغاة') || trips[0];

    setAssignBookingId(booking.id);
    setAssignTripId(preferredTrip?.id || '');
    setAssignSeatNumber(1);
  };

  const handleConfirmAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignBookingId || !assignTripId) return;
    await assignGeneralBookingToTrip(assignBookingId, assignTripId, assignSeatNumber || undefined);
    setAssignBookingId(null);
    setSelectedTripId(assignTripId);
  };

  const handleExportTripsExcel = async () => {
    try {
      const totalBooked = filteredTrips.reduce(
        (s, t) => s + bookings.filter((b) => b.tripId === t.id && b.status !== 'ملغي').length,
        0
      );
      const totalSeatsSum = filteredTrips.reduce((s, t) => s + t.totalSeats, 0);
      const totalRows: Array<Array<string | number>> = enabledCurrencies
        .filter((cur) => filteredTrips.some((t) => t.currency === cur) || cur === 'YER')
        .map((cur) => {
          const curTrips = filteredTrips.filter((t) => t.currency === cur);
          const fareSum = curTrips.reduce((s, t) => s + t.baseFare, 0);
          return [
            `الإجمالي (${cur})`,
            `عدد الرحلات: ${curTrips.length} من ${filteredTrips.length}`,
            '',
            '',
            '',
            '',
            `${totalBooked}/${totalSeatsSum}`,
            fareSum,
            cur,
            'معتمد',
          ];
        });

      await exportTableToExcelRTL(
        'جدول-الرحلات-سليم-للنقل.xlsx',
        'الرحلات',
        ['رقم الرحلة', 'خط السير', 'التاريخ', 'الوقت', 'المركبة', 'السائق', 'المقاعد المحجوزة', 'التعرفة', 'العملة', 'الحالة'],
        filteredTrips.map((t) => {
          const count = bookings.filter((b) => b.tripId === t.id && b.status !== 'ملغي').length;
          return [
            t.tripNumber,
            t.routeLabel,
            t.departureDate,
            t.departureTime,
            `${t.vehicleCode} (${t.vehiclePlate})`,
            t.driverName,
            `${count}/${t.totalSeats}`,
            t.baseFare,
            t.currency,
            t.status,
          ];
        }),
        {totalRows}
      );
      notify('تم تصدير جدول الرحلات إلى Excel');
    } catch {
      notify('تعذر تصدير ملف Excel', 'error');
    }
  };

  const handleAttachParcelToTrip = async () => {
    if (!selectedTrip || !attachParcelId) return;
    const target = parcels.find((p) => p.id === attachParcelId);
    if (!target) return;
    await saveParcel({...target, tripId: selectedTrip.id});
    setAttachParcelId('');
    notify(`تم ربط الطرد ${target.trackingNumber} بالرحلة ${selectedTrip.tripNumber}`);
  };

  const openQuickCustodyModal = () => {
    if (!selectedTrip) return;
    setCustodyForm({
      branchId: scope !== 'ALL' ? scope : selectedTrip.originBranchId,
      openingAdvance: 0,
      currency: selectedTrip.currency,
      notes: `عهدة الرحلة ${selectedTrip.tripNumber} (${selectedTrip.routeLabel})`,
      autoVoucher: true,
    });
    setCustodyModalOpen(true);
  };

  const submitQuickCustody = async (printVoucherAfter: boolean) => {
    if (!selectedTrip) return;
    const rate = getExchangeRateToBaseYer(custodyForm.currency, exchangeRates);
    const nowIso = new Date().toISOString();
    const record: DriverCustody = {
      id: generateId('CST'),
      custodyNumber: `CST-${new Date().getFullYear()}-${Math.floor(300 + Math.random() * 699)}`,
      tripId: selectedTrip.id,
      branchId: custodyForm.branchId,
      driverId: selectedTrip.driverId,
      driverName: selectedTrip.driverName,
      driverPhone: selectedTrip.driverPhone,
      currency: custodyForm.currency,
      exchangeRateToYer: rate,
      openingAdvance: Number(custodyForm.openingAdvance) || 0,
      collectedAmount: 0,
      approvedExpenses: 0,
      netBalance: Number(custodyForm.openingAdvance) || 0,
      status: 'مفتوحة',
      items: [],
      openedAt: nowIso,
      settledPostedToLedger: false,
      notes: custodyForm.notes.trim(),
      updatedAt: nowIso,
    };
    const res = await saveCustody(record, custodyForm.autoVoucher || printVoucherAfter);
    setCustodyModalOpen(false);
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

  const handleSaveQuickCustody = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitQuickCustody(false);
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

  const handleExportManifestWord = async () => {
    if (!selectedTrip) return;
    try {
      const custodySummaryLines =
        selectedTripCustodies.length > 0
          ? selectedTripCustodies.map(
              (c) =>
                `عهدة السائق (${c.custodyNumber}): مسلمة ${formatMoney(c.openingAdvance, c.currency)} | محصلات ${formatMoney(c.collectedAmount, c.currency)} | مصروفات ${formatMoney(c.approvedExpenses, c.currency)} | صافي المتبقي ${formatMoney(c.netBalance, c.currency)}`
            )
          : ['لا توجد عهدة مسلمة ومربوطة بهذه الرحلة'];

      const totalTicketsYer = selectedTripBookings
        .filter((b) => b.status !== 'ملغي')
        .reduce((s, b) => s + convertToYer(b.fareAmount, b.currency, exchangeRates), 0);
      const totalParcelsYer = selectedTripParcels.reduce(
        (s, p) => s + convertToYer(p.shippingFee, p.currency, exchangeRates),
        0
      );
      const totalCustodyYer = selectedTripCustodies.reduce(
        (s, c) => s + convertToYer(c.openingAdvance, c.currency, exchangeRates),
        0
      );

      await exportReportToWordRTL(
        `كشف-الرحلة-الشامل-${selectedTrip.tripNumber}.docx`,
        `كشف الرحلة الشامل (ركاب + طرود + عهدة) رقم ${selectedTrip.tripNumber}`,
        `خط السير: ${selectedTrip.routeLabel} | التاريخ: ${selectedTrip.departureDate} ${selectedTrip.departureTime} | السائق: ${selectedTrip.driverName} | المركبة: ${selectedTrip.vehicleCode}`,
        ['القسم', 'رقم المرجع', 'التفاصيل / المسار', 'الطرف / الهاتف', 'المبلغ / الأجرة', 'الدفع / الحالة'],
        [
          ...selectedTripBookings.map((b) => [
            `راكب (مقعد ${b.seatNumber || '—'})`,
            b.ticketNumber,
            branches.find((br) => br.id === b.branchId)?.name || '',
            `${b.passengerName} (${b.passengerPhone})`,
            formatMoney(b.fareAmount, b.currency),
            `${formatPaymentDetailLabel({
              paymentMethod: b.paymentMethod,
              cashPaymentMode: b.cashPaymentMode,
              boardingAlightingTiming: b.boardingAlightingTiming,
              paidNowAmount: b.paidNowAmount,
              remainingAmount: b.remainingAmount,
              currency: b.currency,
              transferDestinationType: b.transferDestinationType,
              transferTargetName: b.transferTargetName,
              transferRef: b.transferRef,
            })} — ${b.status}`,
          ]),
          ...selectedTripParcels.map((p) => [
            'طرد مشحون',
            p.trackingNumber,
            `${branches.find((br) => br.id === p.senderBranchId)?.city || ''} ← ${branches.find((br) => br.id === p.receiverBranchId)?.city || ''}`,
            `${p.senderName} ← ${p.receiverName}`,
            formatMoney(p.shippingFee, p.currency),
            `${p.paymentType} — ${p.status}`,
          ]),
          ...selectedTripCustodies.map((c) => [
            'عهدة سائق',
            c.custodyNumber,
            branches.find((br) => br.id === c.branchId)?.name || '',
            c.driverName,
            formatMoney(c.openingAdvance, c.currency),
            c.status,
          ]),
        ],
        [
          `إجمالي الركاب: ${selectedTripBookings.filter((b) => b.status !== 'ملغي').length} | إجمالي الطرود: ${selectedTripParcels.length} | عدد العهد: ${selectedTripCustodies.length}`,
          ...custodySummaryLines,
        ],
        {
          totalRows: [
            [
              'الإجمالي الموحد بالريال اليمني',
              `${selectedTripBookings.filter((b) => b.status !== 'ملغي').length} راكب · ${selectedTripParcels.length} طرد · ${selectedTripCustodies.length} عهدة`,
              'تذاكر + طرود + عهدة',
              '',
              formatMoney(totalTicketsYer + totalParcelsYer + totalCustodyYer, 'YER'),
              `تذاكر ${formatMoney(totalTicketsYer, 'YER')} | طرود ${formatMoney(totalParcelsYer, 'YER')}`,
            ],
          ],
        }
      );
      notify('تم تصدير كشف الرحلة الشامل (ركاب وطرود وعهدة) بصيغة Word');
    } catch {
      notify('تعذر تصدير ملف Word', 'error');
    }
  };

  const transferTargetTrip = transferModalTripId
    ? trips.find((t) => t.id === transferModalTripId) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            إدارة الرحلات والركاب والحجز العام
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            جدولة الرحلات، تسجيل الركاب مباشرة في المكتب أو بالحجز العام حسب الوجهة، نقل الرحلات أثناء الطريق، وتأكيد النزول.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="trips" label="تعليمات الخطوات" />
          {canPrint && (
            <>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'trip_manifest',
                    title: 'نموذج مانيفست رحلة وكشف ركاب فارغ',
                  })
                }
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>نموذج رحلة فارغ</span>
              </button>
              <button
                type="button"
                disabled={filteredTrips.length === 0}
                onClick={() =>
                  setPrintRequest({
                    kind: 'batch_print',
                    batchPrintType: 'trips',
                    recordIds: filteredTrips.map((t) => t.id),
                    title: `طباعة جميع كشوف الرحلات (${filteredTrips.length})`,
                  })
                }
                className="px-3 py-2 rounded-md border border-[#0F2744] bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كل الرحلات ({filteredTrips.length})</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'ticket',
                    title: 'نموذج تذكرة راكب فارغة',
                  })
                }
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>نموذج تذكرة فارغ</span>
              </button>
              <button
                onClick={() => void handleExportTripsExcel()}
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                تصدير Excel
              </button>
            </>
          )}
          {canManageTrips && (
            <>
              <button
                type="button"
                onClick={() => setTicketImportOpen(true)}
                className="px-3 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>استيراد ركاب (Excel)</span>
              </button>
              <button
                type="button"
                onClick={() => setTripImportOpen(true)}
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-[#0F2744]" />
                <span>استيراد رحلات (Excel)</span>
              </button>
              <button
                onClick={() => openNewTicketModal('general')}
                className="px-3.5 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>تسجيل راكب مباشرة / حجز عام</span>
              </button>
              <button
                onClick={openNewTripModal}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>جدولة رحلة جديدة</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* General Bookings Queue Panel */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#1D4ED8]" />
            <div>
              <h2 className="font-display font-bold text-sm text-[#0F2744]">
                قائمة الحجز العام والركاب المسجلين بالمكتب حسب الوجهة ({generalBookingsQueue.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                يظهر الحجز العام من أي فرع لجميع الفروع — حجز بالاسم والوجهة دون التقيد بباص ويُلحق بأقرب رحلة مغادرة.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {scope !== 'ALL' && (
              <select
                value={generalScopeFilter}
                onChange={(e) => setGeneralScopeFilter(e.target.value as 'ALL' | 'CURRENT')}
                aria-label="نطاق عرض الحجز العام"
                className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-[#0F2744]"
              >
                <option value="ALL">كل الفروع (ظهور عام مشترك)</option>
                <option value="CURRENT">الحجوزات المرتبطة بفرعي فقط</option>
              </select>
            )}
            <StepHelpButton guideKey="general_booking_modal" label="تعليمات الحجز العام" variant="compact" />
            {canPrint && generalBookingsQueue.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'batch_print',
                    batchPrintType: 'tickets',
                    recordIds: generalBookingsQueue.map((g) => g.id),
                    title: `طباعة كل إيصالات الحجز العام (${generalBookingsQueue.length})`,
                  })
                }
                className="px-3 py-1.5 rounded border border-[#0F2744] bg-white hover:bg-slate-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كل الحجوزات</span>
              </button>
            )}
            {canManageTrips && (
              <button
                onClick={() => openNewTicketModal('general')}
                className="px-3 py-1.5 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>حجز عام جديد</span>
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>رقم الحجز</th>
                <th>الراكب والهاتف</th>
                <th>الانطلاق ← الوجهة</th>
                <th>الأجرة وتفاصيل الدفع</th>
                <th>تاريخ التسجيل</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {generalBookingsQueue.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-5 text-slate-500 text-xs">
                    لا توجد حجوزات عامة منتظرة حالياً — استخدم زر «حجز عام جديد» لتسجيل أي راكب بالوجهة فقط.
                  </td>
                </tr>
              ) : (
                generalBookingsQueue.map((gb) => (
                  <tr key={gb.id}>
                    <td className="font-mono-num">
                      <div className="font-bold text-[#0F2744]">{gb.ticketNumber}</div>
                      {gb.receiptVoucherNumber && (
                        <div className="text-[10px] text-[#1D4ED8] font-semibold">
                          سند قبض: {gb.receiptVoucherNumber}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="font-semibold">{gb.passengerName}</div>
                      <div className="font-mono-num text-[11px] text-slate-500">{gb.passengerPhone}</div>
                    </td>
                    <td className="text-xs font-semibold">
                      <div>
                        {branches.find((b) => b.id === (gb.originBranchId || gb.branchId))?.city || '—'} ←{' '}
                        <span className="text-[#1D4ED8]">
                          {branches.find((b) => b.id === gb.destinationBranchId)?.name || 'وجهة مفتوحة'}
                        </span>
                      </div>
                      <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                        فرع التسجيل: {branches.find((b) => b.id === gb.branchId)?.name || gb.branchId}
                      </div>
                    </td>
                    <td className="text-xs">
                      <div className="font-mono-num font-bold">{formatMoney(gb.fareAmount, gb.currency)}</div>
                      {(gb.discountAmount || 0) > 0 && (
                        <div className="text-[10px] font-semibold text-emerald-700">
                          الأصل: {formatMoney(gb.originalFareAmount ?? gb.fareAmount + (gb.discountAmount || 0), gb.currency)} · خصم: {formatMoney(gb.discountAmount || 0, gb.currency)}
                          {gb.discountVoucherNumber ? ` (${gb.discountVoucherNumber})` : ''}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-600">
                        {formatPaymentDetailLabel({
                          paymentMethod: gb.paymentMethod,
                          cashPaymentMode: gb.cashPaymentMode,
                          boardingAlightingTiming: gb.boardingAlightingTiming,
                          paidNowAmount: gb.paidNowAmount,
                          remainingAmount: gb.remainingAmount,
                          currency: gb.currency,
                          transferDestinationType: gb.transferDestinationType,
                          transferTargetName: gb.transferTargetName,
                          transferRef: gb.transferRef,
                        })}
                      </div>
                    </td>
                    <td className="font-mono-num text-xs">{formatDateTimeAr(gb.createdAt)}</td>
                    <td>
                      <StatusTag label="حجز عام" />
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        {canManageTrips && trips.length > 0 && (
                          <button
                            onClick={() => openAssignModal(gb)}
                            className="px-2.5 py-1 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            إلحاق برحلة
                          </button>
                        )}
                        {canManageTrips && gb.status !== 'ملغي' && (
                          <button
                            type="button"
                            onClick={() => openDiscountModal(gb)}
                            title="تطبيق خصم بعد قطع الحجز"
                            className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[10px] font-bold inline-flex items-center gap-0.5 whitespace-nowrap"
                          >
                            <Percent className="w-3 h-3" />
                            <span>خصم</span>
                          </button>
                        )}
                        {canPrint && (
                          <>
                            {(gb.paidNowAmount ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => void handlePrintBookingReceiptVoucher(gb)}
                                title="طباعة سند قبض المدفوع عند الحجز/الركوب"
                                className="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] text-[10px] font-bold whitespace-nowrap"
                              >
                                {(gb.remainingAmount ?? 0) > 0 ? 'سند قبض الركوب' : 'سند قبض'}
                              </button>
                            )}
                            {(gb.remainingAmount ?? 0) > 0 && gb.status !== 'ملغي' && (
                              <button
                                type="button"
                                onClick={() => void handleCollectBookingRemainingVoucher(gb)}
                                title="قطع وطباعة سند قبض بالمبلغ المتبقي عند النزول فقط"
                                className="px-2 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[10px] font-bold whitespace-nowrap"
                              >
                                سند قبض المتبقي ({formatMoney(gb.remainingAmount ?? 0, gb.currency)})
                              </button>
                            )}
                            <button
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'ticket',
                                  title: `إيصال حجز عام ${gb.ticketNumber}`,
                                  recordId: gb.id,
                                })
                              }
                              title="طباعة الإيصال"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#0F2744]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {canManageTrips && (
                          <button
                            type="button"
                            onClick={() => openEditTicketModal(gb)}
                            title="تعديل بيانات الحجز العام"
                            className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            onClick={() => void deleteBooking(gb.id)}
                            title="حذف الحجز"
                            className="p-1.5 rounded border border-slate-200 hover:bg-red-50 text-red-700"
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
            {generalBookingsQueue.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}>إجمالي قائمة الحجز العام ({generalBookingsQueue.length} راكب)</td>
                  <td colSpan={4} className="font-mono-num">
                    {enabledCurrencies
                      .map((cur) => {
                        const sum = generalBookingsQueue
                          .filter((g) => g.currency === cur)
                          .reduce((s, g) => s + g.fareAmount, 0);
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

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الرحلة، خط السير، السائق، اللوحة..."
            className="w-full h-9 pr-9 pl-3 rounded-md border border-slate-300 text-xs focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-md">
          {['ALL', ...TRIP_STATUSES].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                statusFilter === st ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              {st === 'ALL' ? 'الكل' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Scheduled Trips Bordered Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>رقم الرحلة</th>
                <th>خط السير</th>
                <th>التاريخ والوقت</th>
                <th>الحافلة / اللوحة</th>
                <th>السائق</th>
                <th>المقاعد / الطرود / العهد</th>
                <th>التعرفة الأساسية</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredTrips.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-slate-500">
                    لا توجد رحلات مطابقة — أضف رحلة جديدة للبدء.
                  </td>
                </tr>
              ) : (
                filteredTrips.map((trip) => {
                  const bookedCount = bookings.filter(
                    (b) => b.tripId === trip.id && b.status !== 'ملغي'
                  ).length;
                  const parcelCount = parcels.filter((p) => p.tripId === trip.id).length;
                  const custodyCount = custodies.filter((c) => c.tripId === trip.id).length;
                  const isSelected = selectedTrip?.id === trip.id;
                  const transfersCount = trip.transferHistory?.length || 0;
                  return (
                    <tr
                      key={trip.id}
                      onClick={() => setSelectedTripId(trip.id)}
                      className={`cursor-pointer ${isSelected ? '!bg-blue-50/90' : ''}`}
                    >
                      <td className="font-mono-num font-bold text-[#0F2744]">
                        <div>{trip.tripNumber}</div>
                        {transfersCount > 0 && (
                          <div className="text-[10px] font-semibold text-amber-800">
                            منقولة أثناء الطريق ({transfersCount})
                          </div>
                        )}
                      </td>
                      <td className="font-semibold">{trip.routeLabel}</td>
                      <td className="font-mono-num whitespace-nowrap">
                        {trip.departureDate} · {trip.departureTime}
                      </td>
                      <td>
                        {trip.vehicleCode} <span className="text-xs text-slate-500">({trip.vehiclePlate})</span>
                      </td>
                      <td>
                        <div>{trip.driverName}</div>
                        <div className="font-mono-num text-[11px] text-slate-500">{trip.driverPhone}</div>
                      </td>
                      <td className="font-mono-num text-xs">
                        <div className="font-bold text-[#0F2744]">
                          {bookedCount} / {trip.totalSeats} راكب
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {parcelCount} طرد · {custodyCount} عهدة
                        </div>
                      </td>
                      <td className="font-mono-num font-semibold">
                        {formatMoney(trip.baseFare, trip.currency)}
                      </td>
                      <td>
                        <StatusTag label={trip.status} />
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          {canManageTrips && trip.status !== 'ملغاة' && (
                            <button
                              onClick={() => openTransferModal(trip)}
                              title="نقل الرحلة أثناء الطريق لباص وسائق آخر"
                              className="px-2 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              <span>نقل</span>
                            </button>
                          )}
                          {canManageTrips && (
                            <button
                              onClick={() => openEditTripModal(trip)}
                              title="تعديل الرحلة"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() =>
                              setWhatsappDraft({
                                title: `ملخص رحلة ${trip.tripNumber}`,
                                text: buildTripWhatsAppSummary(trip, bookings, branches),
                                phone: trip.driverPhone,
                              })
                            }
                            title="ملخص واتساب"
                            className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#1D4ED8]"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          {canPrint && (
                            <button
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'trip_manifest',
                                  title: `كشف الرحلة الشامل (ركاب + طرود + عهدة) ${trip.tripNumber}`,
                                  recordId: trip.id,
                                })
                              }
                              title="طباعة كشف الرحلة الشامل"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#0F2744]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => void deleteTrip(trip.id)}
                              title="حذف الرحلة"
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
            {filteredTrips.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={5}>إجمالي الرحلات المعروضة ({filteredTrips.length} رحلة)</td>
                  <td className="font-mono-num">
                    {filteredTrips.reduce(
                      (s, t) =>
                        s + bookings.filter((b) => b.tripId === t.id && b.status !== 'ملغي').length,
                      0
                    )}{' '}
                    راكب ·{' '}
                    {filteredTrips.reduce(
                      (s, t) => s + parcels.filter((p) => p.tripId === t.id).length,
                      0
                    )}{' '}
                    طرد
                  </td>
                  <td colSpan={3} className="font-mono-num">
                    إجمالي العهد:{' '}
                    {filteredTrips.reduce(
                      (s, t) => s + custodies.filter((c) => c.tripId === t.id).length,
                      0
                    )}{' '}
                    عهدة
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* En-Route Transfer Audit History Banner if trip was transferred */}
      {selectedTrip && selectedTrip.transferHistory && selectedTrip.transferHistory.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display font-bold text-sm text-amber-950">
              <ArrowLeftRight className="w-4 h-4 text-amber-800" />
              <span>سجل نقل الرحلة أثناء الطريق ({selectedTrip.transferHistory.length} عملية نقل)</span>
            </div>
            <StepHelpButton guideKey="trip_transfer_modal" variant="compact" label="تعليمات النقل" />
          </div>
          <div className="space-y-1.5 text-xs text-amber-950">
            {selectedTrip.transferHistory.map((tr) => (
              <div key={tr.id} className="bg-white/80 border border-amber-200 rounded p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong>من:</strong> {tr.fromVehicleCode} ({tr.fromDriverName}) ←{' '}
                  <strong>إلى الباص البديل:</strong> {tr.toVehicleCode} / {tr.toVehiclePlate} ({tr.toDriverName} — {tr.toDriverPhone})
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    السبب: {tr.reason} · نُقل بالكامل: {tr.transferredPassengersCount} راكب و {tr.transferredParcelsCount} طرد و {tr.transferredCustodiesCount} عهدة
                  </div>
                </div>
                <span className="font-mono-num text-[11px] text-slate-600">
                  {formatDateTimeAr(tr.transferredAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selected Trip: Seat Map + Passenger Manifest */}
      {selectedTrip && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Seat Selection Map */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <Bus className="w-4 h-4 text-[#0F2744]" />
                <h2 className="font-display font-bold text-sm text-[#0F2744]">
                  خريطة المقاعد — {selectedTrip.tripNumber}
                </h2>
              </div>
              <span className="font-mono-num text-xs text-slate-600">
                متاح {selectedTrip.totalSeats - takenSeats.size}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {Array.from({length: selectedTrip.totalSeats}, (_, idx) => idx + 1).map((seatNo) => {
                const booking = selectedTripBookings.find(
                  (b) => b.seatNumber === seatNo && b.status !== 'ملغي'
                );
                const isTaken = !!booking;
                return (
                  <button
                    key={seatNo}
                    onClick={() => {
                      if (!isTaken && canManageTrips) openNewTicketModal('trip', seatNo);
                    }}
                    disabled={isTaken || !canManageTrips}
                    title={
                      isTaken
                        ? `مقعد ${seatNo}: ${booking.passengerName} (${booking.status})`
                        : canManageTrips
                        ? `حجز المقعد رقم ${seatNo}`
                        : `مقعد شاغر ${seatNo}`
                    }
                    className={`h-9 rounded border text-xs font-mono-num font-semibold transition-colors ${
                      isTaken
                        ? booking.status === 'راكب'
                          ? 'bg-[#0F2744] text-white border-[#0F2744]'
                          : 'bg-blue-100 text-blue-900 border-blue-300'
                        : 'bg-slate-50 hover:bg-blue-50 text-slate-800 border-slate-300 disabled:hover:bg-slate-50'
                    }`}
                  >
                    {seatNo}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
              <span>أبيض: شاغر</span>
              <span>أزرق فاتح: مؤكد</span>
              <span>كحلي: راكب فعلي</span>
            </div>
          </div>

          {/* Passenger Manifest & Ticket Issuance */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0F2744]" />
                <h2 className="font-display font-bold text-base text-[#0F2744]">
                  كشف تذاكر وركاب الرحلة ({selectedTripBookings.length})
                </h2>
                {violations.filter(
                  (v) => v.referenceModule === 'trips' && v.referenceId === selectedTrip.id
                ).length > 0 && (
                  <span className="px-2 py-0.5 rounded bg-red-100 border border-red-300 text-red-900 text-[11px] font-bold">
                    مخالفات مرصودة:{' '}
                    {
                      violations.filter(
                        (v) => v.referenceModule === 'trips' && v.referenceId === selectedTrip.id
                      ).length
                    }
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(canManageViolations || canManageTrips) && (
                  <button
                    type="button"
                    onClick={() =>
                      openViolationModal({
                        branchId: selectedTrip.originBranchId,
                        staffId: selectedTrip.driverId,
                        staffName: selectedTrip.driverName,
                        staffCategory: 'سائق',
                        category: 'مخالفة رحلة وتشغيل',
                        referenceModule: 'trips',
                        referenceId: selectedTrip.id,
                        referenceLabel: `رحلة ${selectedTrip.tripNumber}`,
                        currency: selectedTrip.currency,
                      })
                    }
                    className="px-3 py-1.5 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-900 inline-flex items-center gap-1"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>رصد مخالفة</span>
                  </button>
                )}
                {canManageTrips && selectedTrip.status !== 'ملغاة' && (
                  <button
                    onClick={() => openTransferModal(selectedTrip)}
                    className="px-3 py-1.5 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-950 inline-flex items-center gap-1"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>نقل الرحلة أثناء الطريق</span>
                  </button>
                )}
                {canPrint && (
                  <>
                    <button
                      onClick={() => void handleExportManifestWord()}
                      className="px-3 py-1.5 rounded border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      تصدير Word
                    </button>
                    <button
                      onClick={() =>
                        setPrintRequest({
                          kind: 'trip_manifest',
                          title: `كشف الرحلة الشامل (ركاب + طرود + عهدة) ${selectedTrip.tripNumber}`,
                          recordId: selectedTrip.id,
                        })
                      }
                      className="px-3 py-1.5 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>طباعة الكشف الشامل</span>
                    </button>
                  </>
                )}
                {canManageTrips && (
                  <>
                    <button
                      type="button"
                      onClick={() => setTicketImportOpen(true)}
                      className="px-3 py-1.5 rounded border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>استيراد ركاب (Excel)</span>
                    </button>
                    <button
                      onClick={() => openNewTicketModal('trip')}
                      className="px-3 py-1.5 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إصدار تذكرة</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم التذكرة</th>
                    <th>المقعد</th>
                    <th>اسم الراكب</th>
                    <th>الأجرة وتفاصيل الدفع</th>
                    <th>تغيير الحالة</th>
                    <th>تأكيد النزول (الفرع المستلم)</th>
                    <th>إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTripBookings.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-6 text-slate-500">
                        لا توجد تذاكر مصدرة لهذه الرحلة حتى الآن.
                      </td>
                    </tr>
                  ) : (
                    selectedTripBookings.map((b) => (
                      <tr key={b.id}>
                        <td className="font-mono-num">
                          <div className="font-bold text-[#0F2744]">{b.ticketNumber}</div>
                          {b.receiptVoucherNumber && (
                            <div className="text-[10px] text-[#1D4ED8] font-semibold">
                              سند قبض: {b.receiptVoucherNumber}
                            </div>
                          )}
                        </td>
                        <td className="font-mono-num font-bold text-center">{b.seatNumber || '—'}</td>
                        <td>
                          <div className="font-semibold">{b.passengerName}</div>
                          <div className="font-mono-num text-[11px] text-slate-500">{b.passengerPhone}</div>
                        </td>
                        <td className="text-xs">
                          <div className="font-mono-num font-semibold">
                            {formatMoney(b.fareAmount, b.currency)}
                          </div>
                          {(b.discountAmount || 0) > 0 && (
                            <div className="text-[10px] font-semibold text-emerald-700">
                              الأصل: {formatMoney(b.originalFareAmount ?? b.fareAmount + (b.discountAmount || 0), b.currency)} · خصم: {formatMoney(b.discountAmount || 0, b.currency)}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-600">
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
                          </div>
                        </td>
                        <td>
                          <select
                            value={b.status}
                            disabled={!canManageTrips}
                            onChange={(e) => void updateBookingStatus(b.id, e.target.value as TicketStatus)}
                            className="h-7 rounded border border-slate-300 bg-white px-1.5 text-xs font-semibold text-slate-800 disabled:opacity-65"
                          >
                            {TICKET_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="text-xs">
                          {b.alightingConfirmed ? (
                            <div className="text-[#0F2744] font-semibold">
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                                تم تأكيد النزول
                              </span>
                              <div className="text-[10px] text-slate-500">
                                {b.alightingConfirmedBy}
                              </div>
                            </div>
                          ) : canConfirmArrival && b.status !== 'ملغي' ? (
                            <button
                              type="button"
                              onClick={() => void confirmPassengerArrival(b.id)}
                              className="px-2 py-1 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-[11px] font-semibold whitespace-nowrap"
                            >
                              تأكيد نزول الراكب
                            </button>
                          ) : (
                            <span className="text-slate-400">بانتظار الوصول</span>
                          )}
                        </td>
                        <td>
                          <div className="flex items-center gap-1">
                            {canManageTrips && b.status !== 'ملغي' && (
                              <button
                                type="button"
                                onClick={() => openDiscountModal(b)}
                                title="تطبيق خصم بعد قطع التذكرة"
                                className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[10px] font-bold inline-flex items-center gap-0.5 whitespace-nowrap"
                              >
                                <Percent className="w-3 h-3" />
                                <span>خصم</span>
                              </button>
                            )}
                            {canPrint && (
                              <>
                                {(b.paidNowAmount ?? 0) > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => void handlePrintBookingReceiptVoucher(b)}
                                    title="طباعة سند قبض المدفوع عند الركوب"
                                    className="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] text-[10px] font-bold whitespace-nowrap"
                                  >
                                    {(b.remainingAmount ?? 0) > 0 ? 'سند قبض الركوب' : 'سند قبض'}
                                  </button>
                                )}
                                {(b.remainingAmount ?? 0) > 0 && b.status !== 'ملغي' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCollectBookingRemainingVoucher(b)}
                                    title="قطع وطباعة سند قبض بالمبلغ المتبقي عند النزول فقط"
                                    className="px-2 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[10px] font-bold whitespace-nowrap"
                                  >
                                    سند قبض المتبقي ({formatMoney(b.remainingAmount ?? 0, b.currency)})
                                  </button>
                                )}
                                <button
                                  onClick={() =>
                                    setPrintRequest({
                                      kind: 'ticket',
                                      title: `تذكرة سفر ${b.ticketNumber}`,
                                      recordId: b.id,
                                    })
                                  }
                                  title="طباعة التذكرة"
                                  className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#0F2744]"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {canManageTrips && (
                              <button
                                type="button"
                                onClick={() => openEditTicketModal(b)}
                                title="تعديل التذكرة وبيانات الراكب"
                                className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                onClick={() => void deleteBooking(b.id)}
                                title="حذف التذكرة"
                                className="p-1.5 rounded border border-slate-200 hover:bg-red-50 text-red-700"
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
                {selectedTripBookings.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={3}>
                        إجمالي تذاكر الرحلة (
                        {selectedTripBookings.filter((b) => b.status !== 'ملغي').length} راكب فعال)
                      </td>
                      <td colSpan={4} className="font-mono-num">
                        {enabledCurrencies
                          .map((cur) => {
                            const active = selectedTripBookings.filter(
                              (b) => b.currency === cur && b.status !== 'ملغي'
                            );
                            if (active.length === 0) return null;
                            const sum = active.reduce((s, b) => s + b.fareAmount, 0);
                            const paid = active.reduce((s, b) => s + (b.paidNowAmount ?? b.fareAmount), 0);
                            return `${formatMoney(sum, cur)} (محصل ${formatMoney(paid, cur)})`;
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
      )}

      {/* Selected Trip: Linked Parcels & Driver Custodies Panels */}
      {selectedTrip && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Trip Linked Parcels */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-[#0F2744]" />
                <h2 className="font-display font-bold text-sm text-[#0F2744]">
                  الطرود المحمّلة على الرحلة ({selectedTripParcels.length})
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <StepHelpButton guideKey="trip_parcel_step" variant="compact" />
                {canManageParcels && availableParcelsToAttach.length > 0 && (
                  <>
                    <select
                      value={attachParcelId}
                      onChange={(e) => setAttachParcelId(e.target.value)}
                      className="h-8 max-w-[200px] rounded border border-slate-300 bg-white px-2 text-xs"
                    >
                      <option value="">اختر طرداً لإرفاقه بالرحلة...</option>
                      {availableParcelsToAttach.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.trackingNumber} — {p.receiverName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!attachParcelId}
                      onClick={() => void handleAttachParcelToTrip()}
                      className="h-8 px-2.5 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>إرفاق</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم التتبع</th>
                    <th>المرسل ← المستلم</th>
                    <th>المحتوى</th>
                    <th>الأجرة / التحصيل</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTripParcels.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-6 text-slate-500">
                        لا توجد طرود مربوطة بهذه الرحلة حتى الآن — يمكنك ربط الطرود من شاشة الطرود أو من القائمة أعلاه.
                      </td>
                    </tr>
                  ) : (
                    selectedTripParcels.map((p) => (
                      <tr key={p.id}>
                        <td className="font-mono-num font-bold text-[#0F2744]">{p.trackingNumber}</td>
                        <td className="text-xs">
                          <div>{p.senderName} ← {p.receiverName}</div>
                          <div className="text-[11px] text-slate-500">
                            {branches.find((b) => b.id === p.senderBranchId)?.city} ←{' '}
                            {branches.find((b) => b.id === p.receiverBranchId)?.city}
                          </div>
                        </td>
                        <td className="text-xs">
                          {p.parcelType} ({p.quantity})
                        </td>
                        <td className="font-mono-num text-xs font-semibold">
                          <div>{formatMoney(p.shippingFee, p.currency)}</div>
                          {p.codAmount > 0 && (
                            <div className="text-amber-800">تحصيل: {formatMoney(p.codAmount, p.currency)}</div>
                          )}
                        </td>
                        <td>
                          <StatusTag label={p.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {selectedTripParcels.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={2}>إجمالي طرود الرحلة ({selectedTripParcels.length} بوليصة)</td>
                      <td className="font-mono-num">
                        {selectedTripParcels.reduce((s, p) => s + p.quantity, 0)} قطعة
                      </td>
                      <td colSpan={2} className="font-mono-num">
                        {enabledCurrencies
                          .map((cur) => {
                            const sum = selectedTripParcels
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

          {/* Trip Linked Driver Custodies */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#0F2744]" />
                <h2 className="font-display font-bold text-sm text-[#0F2744]">
                  عهدة السائق المسلمة للرحلة ({selectedTripCustodies.length})
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <StepHelpButton guideKey="trip_custody_step" variant="compact" />
                {canManageCustody && (
                  <button
                    type="button"
                    onClick={openQuickCustodyModal}
                    className="h-8 px-3 rounded bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>تسليم عهدة للسائق</span>
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>رقم العهدة</th>
                    <th>السائق</th>
                    <th>المسلمة</th>
                    <th>المحصلات / المصروفات</th>
                    <th>الصافي المتبقي</th>
                    <th>الحالة</th>
                    <th>سند الصرف</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTripCustodies.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-6 text-slate-500">
                        لم يتم تسجيل عهدة سائق لهذه الرحلة بعد — اضغط «تسليم عهدة للسائق» لإصدارها وربطها مباشرة.
                      </td>
                    </tr>
                  ) : (
                    selectedTripCustodies.map((c) => (
                      <tr key={c.id}>
                        <td className="font-mono-num">
                          <div className="font-bold text-[#0F2744]">{c.custodyNumber}</div>
                          {c.disbursementVoucherNumber && (
                            <div className="text-[10px] text-[#1D4ED8] font-semibold">
                              سند صرف: {c.disbursementVoucherNumber}
                            </div>
                          )}
                        </td>
                        <td className="text-xs font-semibold">{c.driverName}</td>
                        <td className="font-mono-num font-bold">{formatMoney(c.openingAdvance, c.currency)}</td>
                        <td className="font-mono-num text-xs">
                          <span className="text-[#1D4ED8]">+{formatMoney(c.collectedAmount, c.currency)}</span>
                          {' / '}
                          <span className="text-red-700">−{formatMoney(c.approvedExpenses, c.currency)}</span>
                        </td>
                        <td className="font-mono-num font-bold">{formatMoney(c.netBalance, c.currency)}</td>
                        <td>
                          <StatusTag label={c.status} />
                        </td>
                        <td>
                          {canPrint && c.openingAdvance > 0 && (
                            <button
                              type="button"
                              onClick={() => void handlePrintCustodyDisbursementVoucher(c)}
                              className="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] text-[10px] font-bold whitespace-nowrap inline-flex items-center gap-1"
                            >
                              <Printer className="w-3 h-3" />
                              <span>سند صرف عهدة</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {selectedTripCustodies.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={2}>إجمالي عهد الرحلة ({selectedTripCustodies.length})</td>
                      <td className="font-mono-num">
                        {enabledCurrencies
                          .map((cur) => {
                            const sum = selectedTripCustodies
                              .filter((c) => c.currency === cur)
                              .reduce((s, c) => s + c.openingAdvance, 0);
                            return sum > 0 ? formatMoney(sum, cur) : null;
                          })
                          .filter(Boolean)
                          .join(' | ') || '0'}
                      </td>
                      <td className="font-mono-num">
                        {enabledCurrencies
                          .map((cur) => {
                            const exp = selectedTripCustodies
                              .filter((c) => c.currency === cur)
                              .reduce((s, c) => s + c.approvedExpenses, 0);
                            return exp > 0 ? `−${formatMoney(exp, cur)}` : null;
                          })
                          .filter(Boolean)
                          .join(' | ') || '0'}
                      </td>
                      <td colSpan={3} className="font-mono-num">
                        {enabledCurrencies
                          .map((cur) => {
                            const net = selectedTripCustodies
                              .filter((c) => c.currency === cur)
                              .reduce((s, c) => s + c.netBalance, 0);
                            return selectedTripCustodies.some((c) => c.currency === cur)
                              ? formatMoney(net, cur)
                              : null;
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
      )}

      {/* Assign General Booking to Trip Modal */}
      {assignBookingId && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmAssign}
            className="bg-white border border-slate-300 rounded-xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <h3 className="font-display font-bold text-base">إلحاق الحجز العام برحلة مغادرة</h3>
              <button
                type="button"
                onClick={() => setAssignBookingId(null)}
                className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">اختر الرحلة الناقلة</label>
                <select
                  value={assignTripId}
                  required
                  onChange={(e) => setAssignTripId(e.target.value)}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {trips
                    .filter((t) => t.status !== 'ملغاة')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.tripNumber} — {t.routeLabel} ({t.departureDate} {t.departureTime})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">رقم المقعد المقترح</label>
                <NumericInput
                  min={1}
                  max={65}
                  value={assignSeatNumber}
                  onValueChange={setAssignSeatNumber}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAssignBookingId(null)}
                  className="px-4 py-2 rounded-md border border-slate-300 font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#1D4ED8] text-white font-semibold"
                >
                  تأكيد الإلحاق بالرحلة
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Post-Issue Ticket / General Booking Discount Modal */}
      {discountTargetBooking && (() => {
        const origFare =
          discountTargetBooking.originalFareAmount ??
          discountTargetBooking.fareAmount + (discountTargetBooking.discountAmount || 0);
        const safeDisc = Math.max(0, Math.min(origFare, Number(discountAmountInput) || 0));
        const netFare = Math.max(0, origFare - safeDisc);
        const prevPaid = discountTargetBooking.paidNowAmount ?? discountTargetBooking.fareAmount;
        const nextPaid = discountTargetBooking.paymentMethod === 'آجل' ? 0 : Math.min(prevPaid, netFare);
        const refundDue = Math.max(0, prevPaid - nextPaid);
        const nextRemaining = Math.max(0, netFare - nextPaid);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => void handleConfirmBookingDiscount(e, false)}
              className="bg-white border border-slate-300 rounded-xl max-w-md w-full overflow-hidden shadow-2xl"
            >
              <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Percent className="w-4 h-4 text-emerald-300" />
                  <h3 className="font-display font-bold text-base">
                    خصم بعد قطع التذكرة ({discountTargetBooking.ticketNumber})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDiscountModalBookingId(null)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1">
                  <div>
                    <strong>الراكب:</strong> {discountTargetBooking.passengerName} ({discountTargetBooking.passengerPhone})
                  </div>
                  <div className="font-mono-num">
                    <strong>الأجرة الأصلية:</strong> {formatMoney(origFare, discountTargetBooking.currency)}
                    {(discountTargetBooking.discountAmount || 0) > 0 && (
                      <span className="text-emerald-700 mr-2">
                        (خصم سابق: {formatMoney(discountTargetBooking.discountAmount || 0, discountTargetBooking.currency)})
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    مبلغ الخصم الجديد ({discountTargetBooking.currency})
                  </label>
                  <NumericInput
                    min={0}
                    max={origFare}
                    step="any"
                    required
                    value={discountAmountInput}
                    onValueChange={setDiscountAmountInput}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">سبب / مرجع الخصم</label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: خصم إداري معتمد / راكب دائم / تسوية أجرة"
                    value={discountReasonInput}
                    onChange={(e) => setDiscountReasonInput(e.target.value)}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-md p-3 grid grid-cols-2 gap-2 font-mono-num">
                  <div>
                    <div className="text-[11px] text-slate-600">الصافي بعد الخصم</div>
                    <div className="font-bold text-[#0F2744]">{formatMoney(netFare, discountTargetBooking.currency)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600">المدفوع المعدّل</div>
                    <div className="font-bold text-[#1D4ED8]">{formatMoney(nextPaid, discountTargetBooking.currency)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600">المتبقي الجديد</div>
                    <div className="font-bold text-slate-800">{formatMoney(nextRemaining, discountTargetBooking.currency)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600">فارق مسترد للراكب</div>
                    <div className={`font-bold ${refundDue > 0 ? 'text-amber-800' : 'text-slate-500'}`}>
                      {formatMoney(refundDue, discountTargetBooking.currency)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setDiscountModalBookingId(null)}
                    className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
                  >
                    اعتماد وترحيل الخصم
                  </button>
                  {canPrint && (
                    <button
                      type="button"
                      onClick={(e) => void handleConfirmBookingDiscount(e, true)}
                      className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>اعتماد وطباعة التذكرة المعدلة</span>
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        );
      })()}

      {/* En-Route Trip Transfer Modal */}
      {transferTargetTrip && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmTripTransfer}
            className="bg-white border border-slate-300 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5 shrink-0">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-amber-300" />
                <h3 className="font-display font-bold text-base">
                  نقل الرحلة أثناء الطريق — {transferTargetTrip.tripNumber}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="trip_transfer_modal" variant="dark" />
                <button
                  type="button"
                  onClick={() => setTransferModalTripId(null)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="bg-amber-50 border border-amber-200 rounded-md p-3 text-amber-950 space-y-1">
                <div>
                  <strong>الباص والسائق الحالي:</strong> {transferTargetTrip.vehicleCode} ({transferTargetTrip.vehiclePlate}) — {transferTargetTrip.driverName}
                </div>
                <div>
                  <strong>البيانات التي ستنتقل بالكامل للباص الجديد:</strong>{' '}
                  {bookings.filter((b) => b.tripId === transferTargetTrip.id && b.status !== 'ملغي').length} راكب ·{' '}
                  {parcels.filter((p) => p.tripId === transferTargetTrip.id).length} طرد ·{' '}
                  {custodies.filter((c) => c.tripId === transferTargetTrip.id).length} عهدة
                </div>
              </div>

              {driverStaffList.length > 0 && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">اختيار سريع من السائقين المسجلين</label>
                  <select
                    value={transferForm.newDriverId}
                    onChange={(e) => {
                      const drv = driverStaffList.find((d) => d.id === e.target.value);
                      if (drv) {
                        setTransferForm((prev) => ({
                          ...prev,
                          newDriverId: drv.id,
                          newDriverName: drv.fullName,
                          newDriverPhone: drv.phone,
                        }));
                      } else {
                        setTransferForm((prev) => ({...prev, newDriverId: ''}));
                      }
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    <option value="">إدخال سائق جديد يدوياً أو اختيار سائق مسجل...</option>
                    {driverStaffList.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName} ({d.phone})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">اسم السائق المستلم الجديد</label>
                  <input
                    type="text"
                    required
                    value={transferForm.newDriverName}
                    onChange={(e) => setTransferForm({...transferForm, newDriverName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">هاتف السائق الجديد</label>
                  <input
                    type="text"
                    required
                    value={transferForm.newDriverPhone}
                    onChange={(e) => setTransferForm({...transferForm, newDriverPhone: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الحافلة / الباص البديل</label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: حافلة VIP-08"
                    value={transferForm.newVehicleCode}
                    onChange={(e) => setTransferForm({...transferForm, newVehicleCode: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم لوحة الباص البديل</label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: مأرب 99120"
                    value={transferForm.newVehiclePlate}
                    onChange={(e) => setTransferForm({...transferForm, newVehiclePlate: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">سبب وموقع نقل الرحلة أثناء الطريق</label>
                  <input
                    type="text"
                    required
                    value={transferForm.reason}
                    onChange={(e) => setTransferForm({...transferForm, reason: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setTransferModalTripId(null)}
                  className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold"
                >
                  تأكيد نقل كامل الركاب والطرود
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Quick Driver Custody Modal from TripsView */}
      {custodyModalOpen && selectedTrip && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveQuickCustody}
            className="bg-white border border-slate-300 rounded-xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  تسليم عهدة للرحلة {selectedTrip.tripNumber}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="custody_modal" variant="dark" />
                <button
                  type="button"
                  onClick={() => setCustodyModalOpen(false)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded p-2.5">
                <div><strong>السائق:</strong> {selectedTrip.driverName} ({selectedTrip.driverPhone})</div>
                <div className="mt-0.5"><strong>المسار:</strong> {selectedTrip.routeLabel}</div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الفرع الصارف للعهدة</label>
                <select
                  value={custodyForm.branchId}
                  onChange={(e) => setCustodyForm({...custodyForm, branchId: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">مبلغ العهدة المسلمة</label>
                  <NumericInput
                    min={0}
                    step="any"
                    required
                    value={custodyForm.openingAdvance}
                    onValueChange={(val) => setCustodyForm({...custodyForm, openingAdvance: val})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">العملة</label>
                  <select
                    value={custodyForm.currency}
                    onChange={(e) => setCustodyForm({...custodyForm, currency: e.target.value as CurrencyCode})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {(enabledCurrencies.includes(custodyForm.currency)
                      ? enabledCurrencies
                      : [...enabledCurrencies, custodyForm.currency]
                    ).map((cur) => (
                      <option key={cur} value={cur}>
                        {CURRENCY_LABELS[cur].name} ({cur})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ملاحظات تسليم العهدة</label>
                <input
                  type="text"
                  value={custodyForm.notes}
                  onChange={(e) => setCustodyForm({...custodyForm, notes: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  id="quick-cst-voucher"
                  type="checkbox"
                  checked={custodyForm.autoVoucher}
                  onChange={(e) => setCustodyForm({...custodyForm, autoVoucher: e.target.checked})}
                />
                <label htmlFor="quick-cst-voucher" className="font-medium text-slate-700">
                  ترحيل قيد صرف عهدة آلي لحساب السائق
                </label>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCustodyModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold"
                >
                  تسليم وحفظ العهدة
                </button>
                {canPrint && (
                  <button
                    type="button"
                    onClick={() => void submitQuickCustody(true)}
                    className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>تسليم وطباعة سند الصرف</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Trip Modal */}
      {tripModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTrip}
            className="bg-white border border-slate-300 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5 shrink-0">
              <div className="flex items-center gap-2">
                <Bus className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  {editingTripId ? 'تعديل بيانات الرحلة' : 'جدولة رحلة ركاب وطرود جديدة'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="trip_modal" variant="dark" />
                <button
                  type="button"
                  onClick={() => setTripModalOpen(false)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">فرع الانطلاق</label>
                <select
                  value={tripForm.originBranchId}
                  onChange={(e) => setTripForm({...tripForm, originBranchId: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {operationalBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">فرع الوصول</label>
                <select
                  value={tripForm.destinationBranchId}
                  onChange={(e) => setTripForm({...tripForm, destinationBranchId: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {operationalBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">وصف خط السير</label>
                <input
                  type="text"
                  required
                  value={tripForm.routeLabel}
                  onChange={(e) => setTripForm({...tripForm, routeLabel: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تاريخ الرحلة</label>
                <input
                  type="date"
                  required
                  value={tripForm.departureDate}
                  onChange={(e) => setTripForm({...tripForm, departureDate: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ساعة الانطلاق</label>
                <input
                  type="time"
                  required
                  value={tripForm.departureTime}
                  onChange={(e) => setTripForm({...tripForm, departureTime: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">المركبة / الحافلة</label>
                <input
                  type="text"
                  required
                  value={tripForm.vehicleCode}
                  onChange={(e) => setTripForm({...tripForm, vehicleCode: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">رقم اللوحة</label>
                <input
                  type="text"
                  required
                  value={tripForm.vehiclePlate}
                  onChange={(e) => setTripForm({...tripForm, vehiclePlate: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              {driverStaffList.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">اختيار سائق مسجل (اختياري)</label>
                  <select
                    value={tripForm.driverId}
                    onChange={(e) => {
                      const drv = driverStaffList.find((d) => d.id === e.target.value);
                      if (drv) {
                        setTripForm((prev) => ({
                          ...prev,
                          driverId: drv.id,
                          driverName: drv.fullName,
                          driverPhone: drv.phone,
                        }));
                      } else {
                        setTripForm((prev) => ({...prev, driverId: ''}));
                      }
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    <option value="">تعبئة يدوياً أو اختيار سائق من دليل الموظفين...</option>
                    {driverStaffList.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName} — {d.phone}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">اسم السائق</label>
                <input
                  type="text"
                  required
                  value={tripForm.driverName}
                  onChange={(e) => setTripForm({...tripForm, driverName: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">هاتف السائق</label>
                <input
                  type="text"
                  required
                  value={tripForm.driverPhone}
                  onChange={(e) => setTripForm({...tripForm, driverPhone: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">عدد المقاعد</label>
                <NumericInput
                  min={4}
                  max={65}
                  value={tripForm.totalSeats}
                  onValueChange={(val) => setTripForm({...tripForm, totalSeats: val})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">التعرفة</label>
                  <NumericInput
                    min={0}
                    step="any"
                    value={tripForm.baseFare}
                    onValueChange={(val) => setTripForm({...tripForm, baseFare: val})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">العملة</label>
                  <select
                    value={tripForm.currency}
                    onChange={(e) => setTripForm({...tripForm, currency: e.target.value as CurrencyCode})}
                    className="w-full h-9 rounded border border-slate-300 px-2"
                  >
                    {(enabledCurrencies.includes(tripForm.currency)
                      ? enabledCurrencies
                      : [...enabledCurrencies, tripForm.currency]
                    ).map((cur) => (
                      <option key={cur} value={cur}>
                        {CURRENCY_LABELS[cur].name} ({cur})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">حالة الرحلة</label>
                <select
                  value={tripForm.status}
                  onChange={(e) => setTripForm({...tripForm, status: e.target.value as TripStatus})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {TRIP_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ملاحظات تشغيلية</label>
                <input
                  type="text"
                  value={tripForm.notes}
                  onChange={(e) => setTripForm({...tripForm, notes: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setTripModalOpen(false)}
                className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
              >
                حفظ الرحلة
              </button>
            </div>
            </div>
          </form>
        </div>
      )}

      {/* Direct Walk-In / General Booking / Trip Ticket Modal */}
      {ticketModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTicket}
            className="bg-white border border-slate-300 rounded-xl max-w-xl w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5 shrink-0">
              <h3 className="font-display font-bold text-base">
                {editingBookingId
                  ? 'تعديل بيانات التذكرة / الحجز'
                  : ticketForm.bookingType === 'general'
                  ? 'تسجيل راكب مباشرة / حجز عام (تحديد الوجهة فقط)'
                  : 'إصدار تذكرة راكب على رحلة'}
              </h3>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="ticket_modal" variant="dark" />
                <button
                  type="button"
                  onClick={() => setTicketModalOpen(false)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* Booking Mode Toggle */}
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-md">
                <button
                  type="button"
                  onClick={() => setTicketForm({...ticketForm, bookingType: 'general'})}
                  className={`py-2 px-3 rounded font-semibold transition-colors ${
                    ticketForm.bookingType === 'general'
                      ? 'bg-[#0F2744] text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  حجز عام (الوجهة فقط — بدون رحلة)
                </button>
                <button
                  type="button"
                  onClick={() => setTicketForm({...ticketForm, bookingType: 'trip'})}
                  className={`py-2 px-3 rounded font-semibold transition-colors ${
                    ticketForm.bookingType === 'trip'
                      ? 'bg-[#0F2744] text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  تذكرة مباشرة على رحلة مجدولة
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">اسم الراكب الكامل</label>
                  <input
                    type="text"
                    required
                    value={ticketForm.passengerName}
                    onChange={(e) => setTicketForm({...ticketForm, passengerName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    required
                    value={ticketForm.passengerPhone}
                    onChange={(e) => setTicketForm({...ticketForm, passengerPhone: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم الهوية (اختياري)</label>
                  <input
                    type="text"
                    value={ticketForm.passengerIdNumber}
                    onChange={(e) => setTicketForm({...ticketForm, passengerIdNumber: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>

                {ticketForm.bookingType === 'general' ? (
                  <>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">فرع الانطلاق</label>
                      <select
                        value={ticketForm.originBranchId}
                        onChange={(e) =>
                          setTicketForm({
                            ...ticketForm,
                            originBranchId: e.target.value,
                            branchId: e.target.value,
                          })
                        }
                        className="w-full h-9 rounded border border-slate-300 px-2.5"
                      >
                        {operationalBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">الوجهة المطلوبة</label>
                      <select
                        value={ticketForm.destinationBranchId}
                        onChange={(e) => setTicketForm({...ticketForm, destinationBranchId: e.target.value})}
                        className="w-full h-9 rounded border border-slate-300 px-2.5"
                      >
                        {operationalBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.city})
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">الرحلة المحددة</label>
                      <select
                        value={ticketForm.tripId}
                        required
                        onChange={(e) => {
                          const t = trips.find((x) => x.id === e.target.value);
                          setTicketForm({
                            ...ticketForm,
                            tripId: e.target.value,
                            fareAmount: t ? t.baseFare : ticketForm.fareAmount,
                            paidNowAmount: t ? t.baseFare : ticketForm.paidNowAmount,
                            currency: t ? t.currency : ticketForm.currency,
                          });
                        }}
                        className="w-full h-9 rounded border border-slate-300 px-2.5"
                      >
                        {trips.length === 0 ? (
                          <option value="">لا توجد رحلات — استخدم الحجز العام</option>
                        ) : (
                          trips.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.tripNumber} — {t.routeLabel}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">رقم المقعد</label>
                      <NumericInput
                        min={1}
                        max={65}
                        value={ticketForm.seatNumber}
                        onValueChange={(val) => setTicketForm({...ticketForm, seatNumber: val})}
                        className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">مكتب / فرع التسجيل</label>
                  <select
                    value={ticketForm.branchId}
                    onChange={(e) => setTicketForm({...ticketForm, branchId: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">إجمالي الأجرة</label>
                    <NumericInput
                      min={0}
                      step="any"
                      value={ticketForm.fareAmount}
                      onValueChange={(val) => {
                        setTicketForm({
                          ...ticketForm,
                          fareAmount: val,
                          paidNowAmount:
                            ticketForm.cashPaymentMode === 'نقدي بالكامل' ? val : ticketForm.paidNowAmount,
                        });
                      }}
                      className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">العملة</label>
                    <select
                      value={ticketForm.currency}
                      onChange={(e) => setTicketForm({...ticketForm, currency: e.target.value as CurrencyCode})}
                      className="w-full h-9 rounded border border-slate-300 px-2"
                    >
                      {(enabledCurrencies.includes(ticketForm.currency)
                        ? enabledCurrencies
                        : [...enabledCurrencies, ticketForm.currency]
                      ).map((cur) => (
                        <option key={cur} value={cur}>
                          {CURRENCY_LABELS[cur].name} ({cur})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Expanded Payment Options */}
                <div className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
                  <div>
                    <label className="block font-semibold text-[#0F2744] mb-1">نوع الدفع</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['نقدي', 'تحويل', 'آجل'] as const).map((pm) => (
                        <button
                          key={pm}
                          type="button"
                          onClick={() => {
                            const nextPaidNow =
                              pm === 'آجل'
                                ? 0
                                : pm === 'تحويل' || ticketForm.cashPaymentMode === 'نقدي بالكامل'
                                ? ticketForm.fareAmount
                                : ticketForm.paidNowAmount;
                            setTicketForm({
                              ...ticketForm,
                              paymentMethod: pm,
                              paidNowAmount: nextPaidNow,
                            });
                          }}
                          className={`py-1.5 rounded border font-semibold ${
                            normalizePaymentMethodLabel(ticketForm.paymentMethod) === pm
                              ? 'bg-[#0F2744] text-white border-[#0F2744]'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          {pm}
                        </button>
                      ))}
                    </div>
                  </div>

                  {ticketForm.paymentMethod === 'نقدي' && (
                    <div className="space-y-2">
                      <label className="block font-semibold text-slate-700">تفاصيل الدفع النقدي للراكب</label>
                      <select
                        value={
                          ticketForm.cashPaymentMode === 'عند الإرسال وعند الاستلام'
                            ? 'عند الركوب أو النزول'
                            : ticketForm.cashPaymentMode
                        }
                        onChange={(e) => {
                          const mode = e.target.value as CashPaymentMode;
                          setTicketForm({
                            ...ticketForm,
                            cashPaymentMode: mode,
                            paidNowAmount:
                              mode === 'نقدي بالكامل'
                                ? ticketForm.fareAmount
                                : Math.min(ticketForm.paidNowAmount || 0, ticketForm.fareAmount),
                          });
                        }}
                        className="w-full h-9 rounded border border-slate-300 bg-white px-2.5"
                      >
                        <option value="نقدي بالكامل">نقدي بالكامل</option>
                        <option value="عند الركوب أو النزول">مبلغ عند الركوب ومبلغ عند النزول</option>
                      </select>

                      {ticketForm.cashPaymentMode !== 'نقدي بالكامل' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">المبلغ المدفوع عند الركوب</label>
                            <NumericInput
                              min={0}
                              max={ticketForm.fareAmount}
                              step="any"
                              value={ticketForm.paidNowAmount}
                              onValueChange={(val) => setTicketForm({...ticketForm, paidNowAmount: val})}
                              className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-mono-num text-right"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">المتبقي عند النزول</label>
                            <input
                              type="text"
                              readOnly
                              value={formatMoney(Math.max(0, ticketForm.fareAmount - Math.min(ticketForm.paidNowAmount, ticketForm.fareAmount)), ticketForm.currency)}
                              className="w-full h-9 rounded border border-slate-200 bg-slate-100 px-2.5 font-mono-num font-bold"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {ticketForm.paymentMethod === 'تحويل' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">جهة التحويل</label>
                        <select
                          value={ticketForm.transferDestinationType}
                          onChange={(e) => {
                            const t = e.target.value as TransferDestinationType;
                            setTicketForm({
                              ...ticketForm,
                              transferDestinationType: t,
                              transferTargetName:
                                t === 'bank' ? approvedBanks[0] || '' : branches[0]?.name || '',
                            });
                          }}
                          className="w-full h-9 rounded border border-slate-300 bg-white px-2"
                        >
                          <option value="bank">بنك / صرافة معتمدة</option>
                          <option value="branch">حساب فرع</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          {ticketForm.transferDestinationType === 'bank' ? 'اختر البنك المعتمد' : 'اختر الفرع المستلم'}
                        </label>
                        <select
                          value={ticketForm.transferTargetName}
                          onChange={(e) => setTicketForm({...ticketForm, transferTargetName: e.target.value})}
                          className="w-full h-9 rounded border border-slate-300 bg-white px-2"
                        >
                          {ticketForm.transferDestinationType === 'bank'
                            ? approvedBanks.map((bank) => (
                                <option key={bank} value={bank}>
                                  {bank}
                                </option>
                              ))
                            : branches.map((b) => (
                                <option key={b.id} value={b.name}>
                                  {b.name}
                                </option>
                              ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">رقم إشعار التحويل</label>
                        <input
                          type="text"
                          value={ticketForm.transferRef}
                          onChange={(e) => setTicketForm({...ticketForm, transferRef: e.target.value})}
                          placeholder="مثال: KRM-9012"
                          className="w-full h-9 rounded border border-slate-300 bg-white px-2 font-mono-num"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">ملاحظات (اختياري)</label>
                  <input
                    type="text"
                    value={ticketForm.notes}
                    onChange={(e) => setTicketForm({...ticketForm, notes: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>

                <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                  <input
                    id="auto-tkt-voucher"
                    type="checkbox"
                    checked={ticketForm.autoVoucher}
                    onChange={(e) => setTicketForm({...ticketForm, autoVoucher: e.target.checked})}
                  />
                  <label htmlFor="auto-tkt-voucher" className="text-xs font-medium text-slate-700">
                    ترحيل سند قبض آلي بالمبلغ المدفوع الآن إلى صندوق الفرع
                  </label>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setTicketModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
                >
                  {ticketForm.bookingType === 'general' ? 'حفظ الحجز العام' : 'إصدار التذكرة'}
                </button>
                {canPrint && (
                  <button
                    type="button"
                    onClick={() => void submitTicket('receipt')}
                    className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>حفظ وطباعة سند القبض</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Excel Import Modal: Trips */}
      <ExcelImportModal<Trip>
        isOpen={tripImportOpen}
        onClose={() => setTripImportOpen(false)}
        title="استيراد جدول الرحلات من Excel"
        subtitle="استيراد جماعي للرحلات المجدولة من ملف Excel أو CSV جاهز من جهاز الكمبيوتر"
        templateFilename="نموذج-استيراد-الرحلات-سليم-للنقل.xlsx"
        templateSheetName="الرحلات"
        columns={[
          {key: 'tripNumber', label: 'رقم الرحلة', aliases: ['رقم الرحله', 'trip number'], example: 'TRP-2026-410'},
          {key: 'originBranch', label: 'فرع الانطلاق', aliases: ['من فرع', 'الانطلاق', 'origin'], required: true, example: branches[0]?.name || 'مأرب'},
          {key: 'destinationBranch', label: 'فرع الوصول', aliases: ['إلى فرع', 'الوجهة', 'الوصول', 'destination'], required: true, example: branches[1]?.name || 'عدن'},
          {key: 'routeLabel', label: 'خط السير', aliases: ['المسار', 'الخط', 'route'], example: 'مأرب ← شبوة ← عدن'},
          {key: 'departureDate', label: 'تاريخ المغادرة', aliases: ['التاريخ', 'departure date'], example: todayISO()},
          {key: 'departureTime', label: 'وقت المغادرة', aliases: ['الوقت', 'departure time'], example: '07:00'},
          {key: 'vehicleCode', label: 'المركبة', aliases: ['رقم الباص', 'الحافلة', 'vehicle'], example: 'حافلة VIP-07'},
          {key: 'vehiclePlate', label: 'اللوحة', aliases: ['رقم اللوحة', 'plate'], example: 'مأرب 77412'},
          {key: 'driverName', label: 'اسم السائق', aliases: ['السائق', 'driver'], required: true, example: 'علي صالح الحميري'},
          {key: 'driverPhone', label: 'هاتف السائق', aliases: ['جوال السائق', 'الهاتف', 'phone'], example: '771234567'},
          {key: 'totalSeats', label: 'عدد المقاعد', aliases: ['المقاعد', 'seats'], example: 45},
          {key: 'baseFare', label: 'التعرفة الأساسية', aliases: ['التعرفة', 'الأجرة', 'fare'], example: 35000},
          {key: 'currency', label: 'العملة', aliases: ['currency'], example: settings.defaultCurrency || 'YER_NEW'},
          {key: 'status', label: 'الحالة', aliases: ['حالة الرحلة', 'status'], example: 'مجدولة'},
          {key: 'notes', label: 'ملاحظات', aliases: ['notes'], example: ''},
        ] satisfies ExcelColumnDef[]}
        previewHeaders={['رقم الرحلة', 'خط السير', 'التاريخ', 'السائق', 'المقاعد', 'التعرفة', 'الحالة']}
        renderPreviewCells={(t) => [
          t.tripNumber,
          t.routeLabel,
          `${t.departureDate} ${t.departureTime}`,
          t.driverName,
          t.totalSeats,
          formatMoney(t.baseFare, t.currency),
          t.status,
        ]}
        parseRow={(cells, rowIndex) => {
          const errors: string[] = [];
          const originBr = resolveBranchByInput(cells.originBranch, branches, scope);
          const destBr = resolveBranchByInput(cells.destinationBranch, branches, branches[1]?.id || originBr?.id);
          const driverNameRaw = normalizeExcelString(cells.driverName);
          const driverMatch = staff.find(
            (s) => s.fullName.trim() === driverNameRaw || s.employeeCode.trim() === driverNameRaw
          );
          const driverName = driverMatch?.fullName || driverNameRaw;
          if (!originBr) errors.push('فرع الانطلاق غير معروف');
          if (!destBr) errors.push('فرع الوصول غير معروف');
          if (!driverName) errors.push('اسم السائق مطلوب');

          if (errors.length > 0 || !originBr || !destBr) {
            return {errors};
          }

          const rawStatus = normalizeExcelString(cells.status) as TripStatus;
          const status: TripStatus = TRIP_STATUSES.includes(rawStatus) ? rawStatus : 'مجدولة';
          const cur = parseCurrencyCode(cells.currency, settings.defaultCurrency || 'YER_NEW', enabledCurrencies);
          const nowIso = new Date().toISOString();
          const tripNumber =
            normalizeExcelString(cells.tripNumber) ||
            `TRP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}-${rowIndex}`;
          const routeLabel =
            normalizeExcelString(cells.routeLabel) || `${originBr.city} ← ${destBr.city}`;
          const depTime = normalizeExcelString(cells.departureTime) || '07:00';

          return {
            errors: [],
            record: {
              id: generateId('TRP'),
              tripNumber,
              originBranchId: originBr.id,
              destinationBranchId: destBr.id,
              routeLabel,
              departureDate: parseExcelDateISO(cells.departureDate),
              departureTime: depTime.slice(0, 5),
              vehicleCode: normalizeExcelString(cells.vehicleCode) || 'حافلة سليم',
              vehiclePlate: normalizeExcelString(cells.vehiclePlate) || '—',
              driverId: driverMatch?.id || `drv-imp-${rowIndex}`,
              driverName,
              driverPhone: normalizeExcelString(cells.driverPhone) || driverMatch?.phone || '',
              totalSeats: Math.max(1, Math.round(parseExcelNumber(cells.totalSeats, 45))),
              baseFare: Math.max(0, parseExcelNumber(cells.baseFare, 0)),
              currency: cur,
              status,
              notes: normalizeExcelString(cells.notes),
              updatedAt: nowIso,
            },
          };
        }}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveTrip(rec, true);
          }
          if (records[0]) setSelectedTripId(records[0].id);
          notify(`تم استيراد واعتماد ${records.length} رحلة بنجاح من ملف Excel`);
        }}
      />

      {/* Excel Import Modal: Passengers / Tickets / General Bookings */}
      <ExcelImportModal<TicketBooking>
        isOpen={ticketImportOpen}
        onClose={() => setTicketImportOpen(false)}
        title="استيراد كشف الركاب والتذاكر والحجز العام من Excel"
        subtitle="ارفع ملف الركاب من الكمبيوتر مع ربطه برقم الرحلة أو إدراجه كحجز عام حسب الوجهة"
        templateFilename="نموذج-استيراد-الركاب-والتذاكر.xlsx"
        templateSheetName="الركاب والتذاكر"
        columns={[
          {key: 'ticketNumber', label: 'رقم التذكرة', aliases: ['رقم الحجز', 'ticket'], example: 'TKT-2026-501'},
          {key: 'tripNumber', label: 'رقم الرحلة', aliases: ['الرحلة', 'trip'], example: selectedTrip?.tripNumber || ''},
          {key: 'passengerName', label: 'اسم الراكب', aliases: ['الراكب', 'الاسم', 'passenger'], required: true, example: 'عبدالله أحمد السالمي'},
          {key: 'passengerPhone', label: 'هاتف الراكب', aliases: ['الهاتف', 'الجوال', 'phone'], example: '777123456'},
          {key: 'passengerIdNumber', label: 'رقم الهوية', aliases: ['البطاقة', 'الهوية', 'id'], example: '01010455678'},
          {key: 'seatNumber', label: 'رقم المقعد', aliases: ['المقعد', 'seat'], example: 1},
          {key: 'originBranch', label: 'فرع الانطلاق', aliases: ['الفرع', 'من فرع', 'branch'], example: branches[0]?.name || 'مأرب'},
          {key: 'destinationBranch', label: 'فرع الوجهة', aliases: ['الوجهة', 'إلى فرع', 'destination'], example: branches[1]?.name || 'عدن'},
          {key: 'fareAmount', label: 'الأجرة', aliases: ['المبلغ', 'السعر', 'التعرفة', 'fare'], example: selectedTrip?.baseFare || 35000},
          {key: 'currency', label: 'العملة', aliases: ['currency'], example: selectedTrip?.currency || settings.defaultCurrency || 'YER_NEW'},
          {key: 'paymentMethod', label: 'طريقة الدفع', aliases: ['الدفع', 'payment'], example: 'نقدي'},
          {key: 'paidNowAmount', label: 'المبلغ المدفوع', aliases: ['المدفوع', 'paid'], example: selectedTrip?.baseFare || 35000},
          {key: 'status', label: 'الحالة', aliases: ['status'], example: 'مؤكد'},
          {key: 'notes', label: 'ملاحظات', aliases: ['notes'], example: ''},
        ] satisfies ExcelColumnDef[]}
        previewHeaders={['رقم التذكرة', 'الرحلة / الوجهة', 'الراكب', 'المقعد', 'الأجرة', 'الدفع', 'الحالة']}
        renderPreviewCells={(b) => [
          b.ticketNumber,
          b.tripId ? trips.find((t) => t.id === b.tripId)?.tripNumber || b.tripId : 'حجز عام',
          b.passengerName,
          b.seatNumber || '—',
          formatMoney(b.fareAmount, b.currency),
          b.paymentMethod,
          b.status,
        ]}
        parseRow={(cells, rowIndex) => {
          const passengerName = normalizeExcelString(cells.passengerName);
          if (!passengerName) {
            return {errors: ['اسم الراكب مطلوب']};
          }
          const tripQuery = normalizeExcelString(cells.tripNumber);
          const matchedTrip = tripQuery
            ? trips.find(
                (t) =>
                  t.tripNumber.toLowerCase() === tripQuery.toLowerCase() ||
                  t.id === tripQuery
              )
            : selectedTrip || undefined;

          const bookingType: BookingType = matchedTrip ? 'trip' : 'general';
          const originBr = resolveBranchByInput(
            cells.originBranch,
            branches,
            matchedTrip?.originBranchId || (scope !== 'ALL' ? scope : branches[0]?.id)
          );
          const destBr = resolveBranchByInput(
            cells.destinationBranch,
            branches,
            matchedTrip?.destinationBranchId || branches[1]?.id
          );

          const cur = parseCurrencyCode(
            cells.currency,
            matchedTrip?.currency || originBr?.defaultCurrency || settings.defaultCurrency || 'YER_NEW',
            enabledCurrencies
          );
          const fare = Math.max(0, parseExcelNumber(cells.fareAmount, matchedTrip?.baseFare || 0));
          const method = parsePaymentMethodInput(cells.paymentMethod);
          const rawPaid = cells.paidNowAmount !== '' && cells.paidNowAmount !== undefined
            ? parseExcelNumber(cells.paidNowAmount, fare)
            : method === 'آجل'
            ? 0
            : fare;
          const paidNow = method === 'آجل' ? 0 : Math.min(fare, Math.max(0, rawPaid));
          const remaining = Math.max(0, fare - paidNow);
          const rawSeat = parseExcelNumber(cells.seatNumber, 0);
          const rawStatus = normalizeExcelString(cells.status) as TicketStatus;
          const status: TicketStatus = TICKET_STATUSES.includes(rawStatus) ? rawStatus : 'مؤكد';
          const rate = getExchangeRateToBaseYer(cur, exchangeRates);
          const nowIso = new Date().toISOString();

          return {
            errors: [],
            record: {
              id: generateId('TKT'),
              ticketNumber:
                normalizeExcelString(cells.ticketNumber) ||
                `${bookingType === 'general' ? 'GEN' : 'TKT'}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}-${rowIndex}`,
              bookingType,
              tripId: matchedTrip?.id,
              originBranchId: originBr?.id,
              destinationBranchId: destBr?.id,
              branchId: originBr?.id || matchedTrip?.originBranchId || branches[0]?.id || 'br-mrb-hq',
              passengerName,
              passengerPhone: normalizeExcelString(cells.passengerPhone) || '—',
              passengerIdNumber: normalizeExcelString(cells.passengerIdNumber),
              seatNumber: bookingType === 'trip' && rawSeat > 0 ? Math.round(rawSeat) : undefined,
              fareAmount: fare,
              currency: cur,
              exchangeRateToYer: rate,
              paymentMethod: method,
              cashPaymentMode:
                method === 'نقدي' ? (remaining > 0 ? 'عند الركوب أو النزول' : 'نقدي بالكامل') : undefined,
              paidNowAmount: paidNow,
              remainingAmount: remaining,
              status,
              notes: normalizeExcelString(cells.notes) || undefined,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          };
        }}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveBooking(rec, false, true);
          }
          notify(`تم استيراد ${records.length} راكب / تذكرة بنجاح من ملف Excel`);
        }}
      />
    </div>
  );
};
