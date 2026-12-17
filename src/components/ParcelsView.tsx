import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Edit3,
  MapPinOff,
  MessageSquare,
  Package,
  Percent,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Store,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import type {
  CashPaymentMode,
  CurrencyCode,
  Parcel,
  ParcelPaymentType,
  ParcelStatus,
  PaymentMethod,
  TransferDestinationType,
} from '../types/erp';
import {CURRENCIES} from '../utils/closingCalculations';
import {
  normalizeExcelString,
  normalizeHeaderText,
  parseCurrencyCode,
  parseExcelDateISO,
  parseExcelNumber,
  parsePaymentMethodInput,
  resolveBranchByInput,
  type ExcelColumnDef,
} from '../utils/excelImporter';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {
  buildParcelWhatsAppMessage,
  CURRENCY_LABELS,
  DEFAULT_APPROVED_BANKS,
  formatDateTimeAr,
  formatMoney,
  formatPaymentDetailLabel,
  generateId,
  getExchangeRateToBaseYer,
  normalizePaymentMethodLabel,
  PARCEL_FLOW_ORDER,
  todayISO,
} from '../utils/formatters';
import {convertToYer} from '../utils/reportsCalculations';
import {ExcelImportModal} from './ExcelImportModal';
import {NumericInput} from './NumericInput';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

const ALL_PARCEL_STATUSES: ParcelStatus[] = [
  'مستلم',
  'في الطريق',
  'واصل للفرع',
  'واصل لنقطة مؤقتة',
  'جاهز للتسليم',
  'تم التسليم',
  'مرتجع/معلق',
];

export const ParcelsView: React.FC = () => {
  const {
    branches,
    trips,
    parcels,
    violations,
    exchangeRates,
    settings,
    currentUser,
    enabledCurrencies,
    hasPermission,
    saveParcel,
    applyParcelDiscount,
    ensureParcelReceiptVoucher,
    collectParcelRemainingVoucher,
    confirmParcelBranchArrival,
    recordParcelTempDropoff,
    updateParcelStatus,
    deleteParcel,
    openViolationModal,
    setPrintRequest,
    setWhatsappDraft,
    notify,
  } = useErp();

  const [importOpen, setImportOpen] = useState(false);

  const canManageParcels = hasPermission('manage_parcels');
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

  const operationalBranches = useMemo(() => {
    const ops = branches.filter((b) => b.type !== 'hq');
    return ops.length > 0 ? ops : branches;
  }, [branches]);

  const scope = settings.activeBranchId;
  const isBranchScope = scope !== 'ALL' && scope !== 'hq-admin-01';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingParcelId, setEditingParcelId] = useState<string | null>(null);
  const [detailParcelId, setDetailParcelId] = useState<string | null>(null);
  const [waStage, setWaStage] = useState<'receipt' | 'arrived' | 'delivered'>('receipt');
  const [waTarget, setWaTarget] = useState<'sender' | 'receiver'>('receiver');

  // Post-Issue Parcel Discount Modal
  const [discountModalParcelId, setDiscountModalParcelId] = useState<string | null>(null);
  const [discountAmountInput, setDiscountAmountInput] = useState<number>(0);
  const [discountReasonInput, setDiscountReasonInput] = useState<string>('');
  const discountTargetParcel = useMemo(
    () => parcels.find((p) => p.id === discountModalParcelId) || null,
    [parcels, discountModalParcelId]
  );

  const openParcelDiscountModal = (p: Parcel) => {
    setDiscountModalParcelId(p.id);
    setDiscountAmountInput(p.discountAmount || 0);
    setDiscountReasonInput(p.discountReason || '');
  };

  const handleConfirmParcelDiscount = async (e: React.FormEvent, printAfter = false) => {
    e.preventDefault();
    if (!discountTargetParcel) return;
    const result = await applyParcelDiscount(
      discountTargetParcel.id,
      discountAmountInput,
      discountReasonInput
    );
    if (!result) return;
    const updated = result.parcel;
    setDiscountModalParcelId(null);
    if (printAfter && canPrint) {
      setPrintRequest({
        kind: 'parcel_waybill',
        title: `بوليصة شحن طرد ${updated.trackingNumber}`,
        recordId: updated.id,
      });
    }
  };

  // Driver Closed-Point Temporary Drop-Off Modal
  const [tempDropoffModalOpen, setTempDropoffModalOpen] = useState(false);
  const [tempDropoffForm, setTempDropoffForm] = useState({
    pointName: '',
    contactName: '',
    contactPhone: '',
    locationNote: '',
    handedOverByDriver: '',
    reason: 'نقطة الاستلام مغلقة عند وصول الحافلة',
  });

  const [form, setForm] = useState({
    parcelVoucherNumber: `PRC-${new Date().getFullYear().toString().slice(-2)}-${Math.floor(1000 + Math.random() * 8999)}`,
    receiptVoucherNumber: `RV-${new Date().getFullYear().toString().slice(-2)}-${Math.floor(1000 + Math.random() * 8999)}`,
    senderBranchId: isBranchScope ? scope : operationalBranches[0]?.id || 'br-mrb-hq',
    receiverBranchId: operationalBranches[1]?.id || 'br-adn-01',
    tripId: '',
    senderName: '',
    senderPhone: '',
    receiverName: '',
    receiverPhone: '',
    parcelType: 'بضائع / طرد تجاري',
    description: '',
    quantity: 1,
    weightKg: 1,
    shippingFee: 0,
    codAmount: 0,
    currency: (settings.defaultCurrency || 'YER_NEW') as CurrencyCode,
    paymentMethod: 'نقدي' as PaymentMethod,
    cashPaymentMode: 'نقدي بالكامل' as CashPaymentMode,
    boardingAlightingTiming: 'عند النزول' as 'عند الركوب' | 'عند النزول',
    paidAtSendAmount: 0,
    transferDestinationType: 'bank' as TransferDestinationType,
    transferTargetName: approvedBanks[0] || '',
    transferRef: '',
    autoVoucher: true,
  });

  const filteredParcels = useMemo(() => {
    return parcels.filter((p) => {
      if (scope !== 'ALL' && p.senderBranchId !== scope && p.receiverBranchId !== scope) {
        return false;
      }
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          p.trackingNumber.toLowerCase().includes(q) ||
          (p.parcelVoucherNumber || '').toLowerCase().includes(q) ||
          (p.receiptVoucherNumber || '').toLowerCase().includes(q) ||
          p.senderName.toLowerCase().includes(q) ||
          p.receiverName.toLowerCase().includes(q) ||
          p.senderPhone.includes(q) ||
          p.receiverPhone.includes(q)
        );
      }
      return true;
    });
  }, [parcels, scope, statusFilter, search]);

  const detailParcel = useMemo(
    () => parcels.find((p) => p.id === detailParcelId) || null,
    [parcels, detailParcelId]
  );

  const detailReceiverBranch = detailParcel
    ? branches.find((b) => b.id === detailParcel.receiverBranchId)
    : undefined;

  const openNewParcel = () => {
    setEditingParcelId(null);
    const defaultSenderId = isBranchScope ? scope : operationalBranches[0]?.id || 'br-mrb-hq';
    const yearShort = new Date().getFullYear().toString().slice(-2);
    setForm({
      parcelVoucherNumber: `PRC-${yearShort}-${Math.floor(1000 + Math.random() * 8999)}`,
      receiptVoucherNumber: `RV-${yearShort}-${Math.floor(1000 + Math.random() * 8999)}`,
      senderBranchId: defaultSenderId,
      receiverBranchId:
        operationalBranches.find((b) => b.id !== scope)?.id ||
        operationalBranches[1]?.id ||
        'br-adn-01',
      tripId: trips[0]?.id || '',
      senderName: '',
      senderPhone: '',
      receiverName: '',
      receiverPhone: '',
      parcelType: 'طرد تجاري / قطع غيار',
      description: '',
      quantity: 1,
      weightKg: 1,
      shippingFee: 0,
      codAmount: 0,
      currency: settings.defaultCurrency || 'YER_NEW',
      paymentMethod: 'نقدي',
      cashPaymentMode: 'نقدي بالكامل',
      boardingAlightingTiming: 'عند النزول',
      paidAtSendAmount: 0,
      transferDestinationType: 'bank',
      transferTargetName: approvedBanks[0] || '',
      transferRef: '',
      autoVoucher: true,
    });
    setModalOpen(true);
  };

  const openEditParcel = (p: Parcel) => {
    setEditingParcelId(p.id);
    const normalizedCashMode: CashPaymentMode =
      p.cashPaymentMode === 'عند الركوب أو النزول'
        ? 'عند الإرسال وعند الاستلام'
        : p.cashPaymentMode || 'نقدي بالكامل';
    setForm({
      parcelVoucherNumber: p.parcelVoucherNumber || '',
      receiptVoucherNumber: p.receiptVoucherNumber || '',
      senderBranchId: p.senderBranchId,
      receiverBranchId: p.receiverBranchId,
      tripId: p.tripId || '',
      senderName: p.senderName,
      senderPhone: p.senderPhone,
      receiverName: p.receiverName,
      receiverPhone: p.receiverPhone,
      parcelType: p.parcelType,
      description: p.description || '',
      quantity: p.quantity,
      weightKg: p.weightKg,
      shippingFee: p.shippingFee,
      codAmount: p.codAmount,
      currency: p.currency,
      paymentMethod: normalizePaymentMethodLabel(p.paymentMethod || 'نقدي'),
      cashPaymentMode: normalizedCashMode,
      boardingAlightingTiming: 'عند النزول',
      paidAtSendAmount: p.paidAtSendAmount ?? p.shippingFee,
      transferDestinationType: p.transferDestinationType || 'bank',
      transferTargetName: p.transferTargetName || approvedBanks[0] || '',
      transferRef: p.transferRef || '',
      autoVoucher: Boolean(p.receiptAccountingEntryId || p.receiptVoucherNumber || p.paymentMethod !== 'آجل'),
    });
    setModalOpen(true);
  };

  const submitParcel = async (printMode?: 'waybill' | 'receipt') => {
    if (!form.senderName.trim() || !form.receiverName.trim()) {
      notify('يرجى إدخال اسم المرسل والمستلم', 'warning');
      return;
    }
    const senderBranch = branches.find((b) => b.id === form.senderBranchId);
    const branchCodePrefix = senderBranch?.code.split('-')[0] || 'SLM';
    const trackingNumber = `SLM-${branchCodePrefix}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
    const nowIso = new Date().toISOString();
    const rate = getExchangeRateToBaseYer(form.currency, exchangeRates);

    const fee = Number(form.shippingFee) || 0;
    const cod = Number(form.codAmount) || 0;
    let paidAtSend = fee;
    let dueAtReceive = cod;

    if (form.paymentMethod === 'آجل') {
      paidAtSend = 0;
      dueAtReceive = fee + cod;
    } else if (form.paymentMethod === 'نقدي') {
      if (form.cashPaymentMode === 'نقدي بالكامل') {
        paidAtSend = fee;
        dueAtReceive = cod;
      } else {
        paidAtSend = Math.min(Math.max(Number(form.paidAtSendAmount) || 0, 0), fee);
        dueAtReceive = Math.max(0, fee - paidAtSend) + cod;
      }
    } else {
      // تحويل
      paidAtSend = fee;
      dueAtReceive = cod;
    }

    const paymentType: ParcelPaymentType =
      paidAtSend >= fee && fee > 0 && form.paymentMethod !== 'آجل'
        ? 'مدفوع مسبقاً'
        : 'الدفع عند الاستلام';

    const existing = editingParcelId ? parcels.find((p) => p.id === editingParcelId) : undefined;

    const parcel: Parcel = {
      ...(existing || {}),
      id: existing?.id || generateId('PRC'),
      trackingNumber: existing?.trackingNumber || trackingNumber,
      parcelVoucherNumber: form.parcelVoucherNumber.trim() || undefined,
      receiptVoucherNumber: form.receiptVoucherNumber.trim() || undefined,
      senderBranchId: form.senderBranchId,
      receiverBranchId: form.receiverBranchId,
      tripId: form.tripId || undefined,
      senderName: form.senderName.trim(),
      senderPhone: form.senderPhone.trim(),
      receiverName: form.receiverName.trim(),
      receiverPhone: form.receiverPhone.trim(),
      parcelType: form.parcelType.trim(),
      description: form.description.trim(),
      quantity: Number(form.quantity) || 1,
      weightKg: Number(form.weightKg) || 1,
      shippingFee: fee,
      codAmount: cod,
      currency: form.currency,
      exchangeRateToYer: rate,
      paymentType,
      paymentMethod: form.paymentMethod,
      cashPaymentMode: form.paymentMethod === 'نقدي' ? form.cashPaymentMode : undefined,
      boardingAlightingTiming: undefined,
      paidAtSendAmount: paidAtSend,
      dueAtReceiveAmount: dueAtReceive,
      transferDestinationType:
        form.paymentMethod === 'تحويل' ? form.transferDestinationType : undefined,
      transferTargetName: form.paymentMethod === 'تحويل' ? form.transferTargetName : undefined,
      transferRef: form.paymentMethod === 'تحويل' ? form.transferRef.trim() : undefined,
      status: existing?.status || 'مستلم',
      statusHistory: existing?.statusHistory || [
        {
          status: 'مستلم',
          timestamp: nowIso,
          branchName: senderBranch?.name || 'الفرع المرسل',
          note: 'إصدار بوليصة شحن جديدة',
        },
      ],
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const res = await saveParcel(parcel, form.autoVoucher || printMode === 'receipt');
    setEditingParcelId(null);
    setModalOpen(false);
    setDetailParcelId(res.parcel.id);
    if (printMode === 'receipt' && canPrint) {
      const entry =
        res.receiptEntry || (await ensureParcelReceiptVoucher(res.parcel.id, 'send'));
      if (entry) {
        setPrintRequest({
          kind: 'voucher',
          title: `سند قبض طرد ${entry.voucherNumber}`,
          recordId: entry.id,
        });
      } else {
        notify('هذا الطرد آجل بالكامل — تمت طباعة البوليصة بدلاً من سند القبض', 'warning');
        setPrintRequest({
          kind: 'parcel_waybill',
          title: `بوليصة شحن طرد ${res.parcel.trackingNumber}`,
          recordId: res.parcel.id,
        });
      }
    }
  };

  const handleSaveParcel = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitParcel();
  };

  const handlePrintParcelReceiptVoucher = async (parcel: Parcel) => {
    const entry = await ensureParcelReceiptVoucher(parcel.id, 'send');
    if (entry) {
      setPrintRequest({
        kind: 'voucher',
        title: `سند قبض الإرسال ${entry.voucherNumber} — طرد ${parcel.trackingNumber}`,
        recordId: entry.id,
      });
    } else {
      notify('لا توجد دفعة مدفوعة عند الإرسال لهذا الطرد — استخدم زر «سند قبض المتبقي» عند التحصيل', 'warning');
    }
  };

  const handleCollectParcelRemainingVoucher = async (parcel: Parcel) => {
    const entry = await collectParcelRemainingVoucher(parcel.id);
    if (entry) {
      setPrintRequest({
        kind: 'voucher',
        title: `سند قبض المتبقي ${entry.voucherNumber} — طرد ${parcel.trackingNumber}`,
        recordId: entry.id,
      });
    }
  };

  const openDriverTempDropoffModal = (parcel: Parcel) => {
    const linkedTrip = parcel.tripId ? trips.find((t) => t.id === parcel.tripId) : undefined;
    const recBr = branches.find((b) => b.id === parcel.receiverBranchId);
    setTempDropoffForm({
      pointName: parcel.temporaryDropoff?.pointName || 'بقالة الأمانة (نقطة تسليم مؤقتة)',
      contactName: parcel.temporaryDropoff?.contactName || '',
      contactPhone: parcel.temporaryDropoff?.contactPhone || '',
      locationNote: parcel.temporaryDropoff?.locationNote || `بجوار ${recBr?.name || 'نقطة الاستلام'}`,
      handedOverByDriver:
        parcel.temporaryDropoff?.handedOverByDriver || linkedTrip?.driverName || '',
      reason:
        recBr?.closedReason ||
        parcel.temporaryDropoff?.reason ||
        'نقطة الاستلام مغلقة عند وصول الحافلة',
    });
    setTempDropoffModalOpen(true);
  };

  const handleSaveTempDropoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailParcel) return;
    if (!tempDropoffForm.pointName.trim() || !tempDropoffForm.contactName.trim()) {
      notify('يرجى إدخال اسم النقطة المؤقتة والشخص المستلم بها', 'warning');
      return;
    }
    await recordParcelTempDropoff(detailParcel.id, {
      pointName: tempDropoffForm.pointName.trim(),
      contactName: tempDropoffForm.contactName.trim(),
      contactPhone: tempDropoffForm.contactPhone.trim(),
      locationNote: tempDropoffForm.locationNote.trim(),
      handedOverByDriver: tempDropoffForm.handedOverByDriver.trim() || 'السائق',
      reason: tempDropoffForm.reason.trim(),
    });
    setTempDropoffModalOpen(false);
  };

  const getNextStatus = (current: ParcelStatus): ParcelStatus | null => {
    if (current === 'واصل لنقطة مؤقتة') return 'جاهز للتسليم';
    const idx = PARCEL_FLOW_ORDER.indexOf(current);
    if (idx >= 0 && idx < PARCEL_FLOW_ORDER.length - 1) {
      return PARCEL_FLOW_ORDER[idx + 1];
    }
    return null;
  };

  const handleAdvanceStatus = async (parcel: Parcel, explicitStatus?: ParcelStatus) => {
    const next = explicitStatus || getNextStatus(parcel.status);
    if (!next) return;
    const branchName =
      next === 'مستلم' || next === 'في الطريق'
        ? branches.find((b) => b.id === parcel.senderBranchId)?.name || 'فرع الإرسال'
        : branches.find((b) => b.id === parcel.receiverBranchId)?.name || 'فرع الاستلام';
    const deliveryVoucher = await updateParcelStatus(parcel.id, next, branchName);
    if (deliveryVoucher) {
      notify(`تم تسليم الطرد وتوثيق سند قبض التحصيل ${deliveryVoucher.voucherNumber}`);
    }
  };

  const handleOpenWhatsApp = (parcel: Parcel, stage?: 'receipt' | 'arrived' | 'delivered', target?: 'sender' | 'receiver') => {
    const resolvedStage =
      stage ||
      (parcel.status === 'تم التسليم'
        ? 'delivered'
        : parcel.status === 'واصل للفرع' ||
          parcel.status === 'واصل لنقطة مؤقتة' ||
          parcel.status === 'جاهز للتسليم'
        ? 'arrived'
        : 'receipt');
    const resolvedTarget = target || (resolvedStage === 'receipt' ? 'sender' : 'receiver');
    setWhatsappDraft({
      title: `إشعار واتساب — طرد ${parcel.trackingNumber}`,
      text: buildParcelWhatsAppMessage(parcel, branches, resolvedStage, resolvedTarget),
      phone: resolvedTarget === 'sender' ? parcel.senderPhone : parcel.receiverPhone,
    });
  };

  const handleExportExcel = async () => {
    try {
      const totalRows: Array<Array<string | number>> = CURRENCIES.filter((cur) =>
        filteredParcels.some((p) => p.currency === cur)
      ).map((cur) => {
        const list = filteredParcels.filter((p) => p.currency === cur);
        const totalFee = list.reduce((s, p) => s + p.shippingFee, 0);
        const totalCod = list.reduce((s, p) => s + (p.codAmount || 0), 0);
        return [
          `الإجمالي (${cur})`,
          '',
          '',
          `${list.length} طرد`,
          `قطع: ${list.reduce((s, p) => s + (p.quantity || 0), 0)}`,
          '',
          '',
          '',
          '',
          `الوزن: ${list.reduce((s, p) => s + (p.weightKg || 0), 0)} كجم`,
          totalFee,
          cur,
          `COD: ${totalCod}`,
          '',
        ];
      });
      if (totalRows.length > 1) {
        totalRows.push([
          'الإجمالي الموحد (معادل)',
          '',
          '',
          `${filteredParcels.length} طرد`,
          '',
          '',
          '',
          '',
          '',
          '',
          filteredParcels.reduce((s, p) => s + convertToYer(p.shippingFee, p.currency, exchangeRates), 0),
          'YER',
          `COD معادل: ${filteredParcels.reduce((s, p) => s + convertToYer(p.codAmount || 0, p.currency, exchangeRates), 0)}`,
          '',
        ]);
      }

      await exportTableToExcelRTL(
        'سجل-الطرود-سليم-للنقل.xlsx',
        'الطرود',
        [
          'رقم التتبع',
          'سند الرسالة/الطرد',
          'سند القبض',
          'من فرع',
          'إلى فرع',
          'المرسل',
          'هاتف المرسل',
          'المستلم',
          'هاتف المستلم',
          'النوع',
          'الأجرة',
          'العملة',
          'الدفع',
          'الحالة',
        ],
        filteredParcels.map((p) => [
          p.trackingNumber,
          p.parcelVoucherNumber || '—',
          p.receiptVoucherNumber || '—',
          branches.find((b) => b.id === p.senderBranchId)?.name || '',
          branches.find((b) => b.id === p.receiverBranchId)?.name || '',
          p.senderName,
          p.senderPhone,
          p.receiverName,
          p.receiverPhone,
          p.parcelType,
          p.shippingFee,
          p.currency,
          p.paymentType,
          p.status,
        ]),
        {
          totalRows,
          title: 'سجل الطرود وبوالص الشحن وسندات القبض',
          subtitle: `عدد السجلات: ${filteredParcels.length} — ${new Date().toLocaleDateString('ar-YE')}`,
          footerNote: settings.printFooterNote,
        }
      );
      notify('تم تصدير سجل الطرود إلى Excel');
    } catch {
      notify('تعذر تصدير ملف Excel', 'error');
    }
  };

  const handleExportWord = async () => {
    try {
      const totalRows: Array<Array<string | number>> = CURRENCIES.filter((cur) =>
        filteredParcels.some((p) => p.currency === cur)
      ).map((cur) => {
        const list = filteredParcels.filter((p) => p.currency === cur);
        const totalFee = list.reduce((s, p) => s + p.shippingFee, 0);
        return [
          `الإجمالي (${cur})`,
          '—',
          `${list.length} بوليصة`,
          `الوزن: ${list.reduce((s, p) => s + (p.weightKg || 0), 0)} كجم`,
          `القطع: ${list.reduce((s, p) => s + (p.quantity || 0), 0)}`,
          formatMoney(totalFee, cur),
          `COD: ${formatMoney(list.reduce((s, p) => s + (p.codAmount || 0), 0), cur)}`,
          '—',
        ];
      });

      await exportReportToWordRTL(
        'تقرير-الطرود-سليم-للنقل.docx',
        'بيان الطرود وبوالص الشحن الداخلية',
        `عدد البوالص المعروضة: ${filteredParcels.length} — تاريخ التقرير: ${new Date().toLocaleDateString('ar-YE')}`,
        ['رقم التتبع', 'سند الطرد / القبض', 'من ← إلى', 'المرسل', 'المستلم', 'الأجرة', 'حالة الدفع', 'الحالة'],
        filteredParcels.map((p) => [
          p.trackingNumber,
          [p.parcelVoucherNumber, p.receiptVoucherNumber].filter(Boolean).join(' / ') || '—',
          `${branches.find((b) => b.id === p.senderBranchId)?.city || ''} ← ${branches.find((b) => b.id === p.receiverBranchId)?.city || ''}`,
          `${p.senderName} (${p.senderPhone})`,
          `${p.receiverName} (${p.receiverPhone})`,
          formatMoney(p.shippingFee, p.currency),
          p.paymentType,
          p.status,
        ]),
        totalRows.map((tr) => `${tr[0]}: ${tr[2]} | إجمالي الأجور ${tr[5]} | ${tr[6]}`),
        {totalRows, footerNote: settings.printFooterNote}
      );
      notify('تم تصدير بيان الطرود بصيغة Word');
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
            إدارة الطرود ونقاط الاستلام والتسليم المؤقتة
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            إصدار البوالص بخيارات الدفع المفصلة، تأكيد استلام الفروع، ولوحة السائق للتسليم إلى نقطة مؤقتة عند إغلاق النقطة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="parcels" label="تعليمات الخطوات" />
          {canPrint && (
            <>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'parcel_waybill',
                    title: 'نموذج بوليصة طرد وسند قبض فارغ',
                  })
                }
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>نموذج طرد فارغ</span>
              </button>
              <button
                type="button"
                disabled={filteredParcels.length === 0}
                onClick={() =>
                  setPrintRequest({
                    kind: 'batch_print',
                    batchPrintType: 'parcels',
                    recordIds: filteredParcels.map((p) => p.id),
                    title: `طباعة جميع بوالص الطرود (${filteredParcels.length})`,
                  })
                }
                className="px-3 py-2 rounded-md border border-[#0F2744] bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كل الطرود ({filteredParcels.length})</span>
              </button>
              <button
                onClick={() => void handleExportExcel()}
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                تصدير Excel
              </button>
              <button
                onClick={() => void handleExportWord()}
                className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                تصدير Word
              </button>
            </>
          )}
          {canManageParcels && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="px-3 py-2 rounded-md border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>استيراد من Excel</span>
              </button>
              <button
                onClick={openNewParcel}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>إصدار بوليصة طرد</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم التتبع، اسم المرسل/المستلم، أو رقم الهاتف..."
            className="w-full h-9 pr-9 pl-3 rounded-md border border-slate-300 text-xs focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-md">
          {['ALL', ...ALL_PARCEL_STATUSES].map((st) => (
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

      {/* Parcels Bordered Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>رقم التتبع</th>
                <th>المسار (من ← إلى)</th>
                <th>المرسل / المستلم</th>
                <th>المحتوى</th>
                <th>الأجرة وتفاصيل الدفع</th>
                <th>تأكيد الاستلام / النقطة</th>
                <th>الحالة الحالية</th>
                <th>إجراءات ومتابعة</th>
              </tr>
            </thead>
            <tbody>
              {filteredParcels.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-slate-500">
                    لا توجد طرود مسجلة ضمن نطاق التصفية الحالي.
                  </td>
                </tr>
              ) : (
                filteredParcels.map((p) => {
                  const fromName = branches.find((b) => b.id === p.senderBranchId)?.city || '';
                  const receiverBranch = branches.find((b) => b.id === p.receiverBranchId);
                  const toName = receiverBranch?.city || '';
                  const nextStage = getNextStatus(p.status);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setDetailParcelId(p.id)}
                      className={`cursor-pointer ${detailParcel?.id === p.id ? '!bg-blue-50/80' : ''}`}
                    >
                      <td className="font-mono-num">
                        <div className="font-bold text-[#0F2744]">{p.trackingNumber}</div>
                        {(p.parcelVoucherNumber || p.receiptVoucherNumber) && (
                          <div className="text-[10px] text-slate-600 mt-0.5 space-y-0.5">
                            {p.parcelVoucherNumber && <div>سند طرد: {p.parcelVoucherNumber}</div>}
                            {p.receiptVoucherNumber && <div className="text-[#1D4ED8]">سند قبض: {p.receiptVoucherNumber}</div>}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="font-semibold">{fromName} ← {toName}</div>
                        {receiverBranch?.isPointClosed && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5 mt-0.5">
                            <MapPinOff className="w-3 h-3" />
                            نقطة الاستلام مغلقة
                          </span>
                        )}
                      </td>
                      <td className="text-xs">
                        <div>
                          <strong>مرسل:</strong> {p.senderName} ({p.senderPhone})
                        </div>
                        <div className="text-slate-600">
                          <strong>مستلم:</strong> {p.receiverName} ({p.receiverPhone})
                        </div>
                      </td>
                      <td className="text-xs">
                        <div>{p.parcelType}</div>
                        <div className="text-[11px] text-slate-500">
                          {p.quantity} قطعة · {p.weightKg} كجم
                        </div>
                      </td>
                      <td className="text-xs">
                        <div className="font-mono-num font-bold">
                          {formatMoney(p.shippingFee, p.currency)}
                        </div>
                        {(p.discountAmount || 0) > 0 && (
                          <div className="text-[10px] font-semibold text-emerald-700">
                            الأصل: {formatMoney(p.originalShippingFee ?? p.shippingFee + (p.discountAmount || 0), p.currency)} · خصم: {formatMoney(p.discountAmount || 0, p.currency)}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-600">
                          {formatPaymentDetailLabel({
                            paymentMethod: p.paymentMethod || 'نقدي',
                            cashPaymentMode: p.cashPaymentMode,
                            boardingAlightingTiming: p.boardingAlightingTiming,
                            paidNowAmount: p.paidAtSendAmount,
                            remainingAmount: p.dueAtReceiveAmount,
                            currency: p.currency,
                            transferDestinationType: p.transferDestinationType,
                            transferTargetName: p.transferTargetName,
                            transferRef: p.transferRef,
                          })}
                        </div>
                      </td>
                      <td className="text-xs">
                        {p.temporaryDropoff ? (
                          <div className="text-amber-900 font-semibold">
                            نقطة مؤقتة: {p.temporaryDropoff.pointName}
                          </div>
                        ) : p.branchArrivalConfirmed ? (
                          <div className="text-[#0F2744] font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                            <span>مؤكد بالفرع</span>
                          </div>
                        ) : canConfirmArrival && p.status !== 'تم التسليم' ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void confirmParcelBranchArrival(p.id);
                            }}
                            className="px-2 py-1 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-[11px] font-semibold"
                          >
                            تأكيد استلام الفرع
                          </button>
                        ) : (
                          <span className="text-slate-400">بانتظار الوصول</span>
                        )}
                      </td>
                      <td>
                        <StatusTag label={p.status} />
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          {canManageParcels && nextStage && (
                            <button
                              onClick={() => void handleAdvanceStatus(p)}
                              className="px-2 py-1 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1"
                            >
                              <span>{nextStage}</span>
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            onClick={() => handleOpenWhatsApp(p)}
                            title="إشعار واتساب"
                            className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#1D4ED8]"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          {canManageParcels && p.status !== 'مرتجع/معلق' && (
                            <button
                              type="button"
                              onClick={() => openParcelDiscountModal(p)}
                              title="تطبيق خصم بعد قطع البوليصة"
                              className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[10px] font-bold inline-flex items-center gap-0.5 whitespace-nowrap"
                            >
                              <Percent className="w-3 h-3" />
                              <span>خصم</span>
                            </button>
                          )}
                          {canPrint && (
                            <>
                              {(p.paidAtSendAmount ?? 0) > 0 && (
                                <button
                                  type="button"
                                  onClick={() => void handlePrintParcelReceiptVoucher(p)}
                                  title="طباعة سند قبض المدفوع عند الإرسال"
                                  className="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] text-[10px] font-bold whitespace-nowrap"
                                >
                                  {(p.dueAtReceiveAmount ?? 0) > 0 ? 'سند قبض الإرسال' : 'سند قبض'}
                                </button>
                              )}
                              {(p.dueAtReceiveAmount ?? 0) > 0 && p.status !== 'مرتجع/معلق' && (
                                <button
                                  type="button"
                                  onClick={() => void handleCollectParcelRemainingVoucher(p)}
                                  title="قطع وطباعة سند قبض بالمبلغ المتبقي غير المدفوع فقط"
                                  className="px-2 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[10px] font-bold whitespace-nowrap"
                                >
                                  سند قبض المتبقي ({formatMoney(p.dueAtReceiveAmount ?? 0, p.currency)})
                                </button>
                              )}
                              <button
                                onClick={() =>
                                  setPrintRequest({
                                    kind: 'parcel_waybill',
                                    title: `بوليصة شحن طرد ${p.trackingNumber}`,
                                    recordId: p.id,
                                  })
                                }
                                title="طباعة البوليصة"
                                className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#0F2744]"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {canManageParcels && (
                            <button
                              type="button"
                              onClick={() => openEditParcel(p)}
                              title="تعديل بيانات البوليصة"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => void deleteParcel(p.id)}
                              title="حذف البوليصة"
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
            {filteredParcels.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}>إجمالي الطرود المعروضة ({filteredParcels.length} بوليصة)</td>
                  <td className="font-mono-num">
                    {filteredParcels.reduce((s, p) => s + p.quantity, 0)} قطعة ·{' '}
                    {filteredParcels.reduce((s, p) => s + p.weightKg, 0)} كجم
                  </td>
                  <td colSpan={4} className="font-mono-num">
                    {enabledCurrencies
                      .map((cur) => {
                        const list = filteredParcels.filter((p) => p.currency === cur);
                        if (list.length === 0) return null;
                        const feeSum = list.reduce((s, p) => s + p.shippingFee, 0);
                        const dueSum = list.reduce((s, p) => s + (p.dueAtReceiveAmount ?? p.codAmount ?? 0), 0);
                        return `أجرة ${formatMoney(feeSum, cur)}${dueSum > 0 ? ` (متبقي/تحصيل ${formatMoney(dueSum, cur)})` : ''}`;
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

      {/* Selected Parcel Timeline, Driver Closed-Point Panel & WhatsApp Controls */}
      {detailParcel && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Package className="w-4 h-4 text-[#0F2744]" />
              <h2 className="font-display font-bold text-base text-[#0F2744]">
                تتبع مسار الطرد: <span className="font-mono-num">{detailParcel.trackingNumber}</span>
              </h2>
              {detailParcel.parcelVoucherNumber && (
                <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-[#0F2744] text-[11px] font-mono-num font-bold">
                  سند رسالة/طرد: {detailParcel.parcelVoucherNumber}
                </span>
              )}
              {detailParcel.receiptVoucherNumber && (
                <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#1D4ED8] text-[11px] font-mono-num font-bold">
                  سند قبض: {detailParcel.receiptVoucherNumber}
                </span>
              )}
              {violations.filter(
                (v) => v.referenceModule === 'parcels' && v.referenceId === detailParcel.id
              ).length > 0 && (
                <span className="px-2 py-0.5 rounded bg-red-100 border border-red-300 text-red-900 text-[11px] font-bold">
                  مخالفات: {violations.filter((v) => v.referenceModule === 'parcels' && v.referenceId === detailParcel.id).length}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StepHelpButton guideKey="parcel_tracking_step" variant="compact" />
              {(canManageViolations || canManageParcels) && (
                <button
                  type="button"
                  onClick={() => {
                    const linkedTrip = detailParcel.tripId
                      ? trips.find((t) => t.id === detailParcel.tripId)
                      : undefined;
                    openViolationModal({
                      branchId: detailParcel.receiverBranchId,
                      staffId: linkedTrip?.driverId,
                      staffName: linkedTrip?.driverName || '',
                      staffCategory: linkedTrip ? 'سائق' : 'موظف',
                      category: 'مخالفة طرود وتسليم',
                      title: `مخالفة تسليم/شحن طرد ${detailParcel.trackingNumber}`,
                      referenceModule: 'parcels',
                      referenceId: detailParcel.id,
                      referenceLabel: `بوليصة ${detailParcel.trackingNumber}`,
                      currency: detailParcel.currency,
                    });
                  }}
                  className="px-3 py-1.5 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-red-900 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>رصد مخالفة طرد</span>
                </button>
              )}
              {canConfirmArrival && !detailParcel.branchArrivalConfirmed && detailParcel.status !== 'تم التسليم' && (
                <button
                  type="button"
                  onClick={() => void confirmParcelBranchArrival(detailParcel.id)}
                  className="px-3 py-1.5 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>تأكيد استلام مدير الفرع</span>
                </button>
              )}
              {canManageParcels && (
                <button
                  type="button"
                  onClick={() => openDriverTempDropoffModal(detailParcel)}
                  className="px-3 py-1.5 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>لوحة السائق — تسليم لنقطة مؤقتة</span>
                </button>
              )}
              <select
                value={detailParcel.tripId || ''}
                disabled={!canManageParcels}
                onChange={(e) => {
                  const nextTripId = e.target.value || undefined;
                  void saveParcel({...detailParcel, tripId: nextTripId});
                }}
                className="h-8 rounded border border-slate-300 px-2 text-xs font-semibold disabled:opacity-65"
              >
                <option value="">الرحلة المرتبطة: غير محدد</option>
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    رحلة: {t.tripNumber} ({t.routeLabel})
                  </option>
                ))}
              </select>
              <select
                value={detailParcel.status}
                disabled={!canManageParcels}
                onChange={(e) => void handleAdvanceStatus(detailParcel, e.target.value as ParcelStatus)}
                className="h-8 rounded border border-slate-300 px-2 text-xs font-semibold disabled:opacity-65"
              >
                {ALL_PARCEL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    تعيين الحالة: {st}
                  </option>
                ))}
              </select>
              {canManageParcels && detailParcel.status !== 'مرتجع/معلق' && (
                <button
                  type="button"
                  onClick={() => openParcelDiscountModal(detailParcel)}
                  className="px-3 py-1.5 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Percent className="w-3.5 h-3.5" />
                  <span>خصم على البوليصة</span>
                </button>
              )}
              {canPrint && (
                <>
                  {(detailParcel.paidAtSendAmount ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => void handlePrintParcelReceiptVoucher(detailParcel)}
                      className="px-3 py-1.5 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{(detailParcel.dueAtReceiveAmount ?? 0) > 0 ? 'سند قبض الإرسال' : 'طباعة سند القبض'}</span>
                    </button>
                  )}
                  {(detailParcel.dueAtReceiveAmount ?? 0) > 0 && detailParcel.status !== 'مرتجع/معلق' && (
                    <button
                      type="button"
                      onClick={() => void handleCollectParcelRemainingVoucher(detailParcel)}
                      className="px-3 py-1.5 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>سند قبض المتبقي ({formatMoney(detailParcel.dueAtReceiveAmount ?? 0, detailParcel.currency)})</span>
                    </button>
                  )}
                  <button
                    onClick={() =>
                      setPrintRequest({
                        kind: 'parcel_waybill',
                        title: `بوليصة شحن ${detailParcel.trackingNumber}`,
                        recordId: detailParcel.id,
                      })
                    }
                    className="px-3 py-1.5 rounded bg-[#0F2744] text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة البوليصة الرسمية</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Closed Pickup Point Warning & Driver Temporary Dropoff Banner */}
          {(detailReceiverBranch?.isPointClosed || detailParcel.temporaryDropoff) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              {detailReceiverBranch?.isPointClosed && (
                <div className="bg-red-50 border border-red-300 rounded-lg p-3 flex items-start justify-between gap-3 text-red-950">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        نقطة الاستلام المستقبلة مغلقة حالياً ({detailReceiverBranch.name})
                      </div>
                      <div className="text-[11px] text-red-800 mt-0.5">
                        {detailReceiverBranch.closedReason || 'النقطة مغلقة عند وصول الباص — يمكن للسائق تسجيل التسليم لنقطة مؤقتة (بقالة أو محل مجاور).'}
                      </div>
                    </div>
                  </div>
                  {canManageParcels && (
                    <button
                      type="button"
                      onClick={() => openDriverTempDropoffModal(detailParcel)}
                      className="px-2.5 py-1.5 rounded bg-red-700 hover:bg-red-800 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      تسليم لنقطة مؤقتة
                    </button>
                  )}
                </div>
              )}

              {detailParcel.temporaryDropoff && (
                <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 space-y-1 text-amber-950">
                  <div className="font-display font-bold text-sm flex items-center gap-1.5">
                    <Store className="w-4 h-4 text-amber-800" />
                    <span>بيانات التسليم للنقطة المؤقتة (لوحة السائق)</span>
                  </div>
                  <div>
                    <strong>النقطة المؤقتة:</strong> {detailParcel.temporaryDropoff.pointName} ·{' '}
                    <strong>المستلم بالنقطة:</strong> {detailParcel.temporaryDropoff.contactName} (
                    <span className="font-mono-num">{detailParcel.temporaryDropoff.contactPhone}</span>)
                  </div>
                  <div>
                    <strong>السائق المسلّم:</strong> {detailParcel.temporaryDropoff.handedOverByDriver} ·{' '}
                    <span className="font-mono-num">
                      {formatDateTimeAr(detailParcel.temporaryDropoff.handedOverAt)}
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-900">
                    <strong>الموقع / السبب:</strong> {detailParcel.temporaryDropoff.locationNote} — {detailParcel.temporaryDropoff.reason}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Branch Arrival Confirmation Summary */}
          {detailParcel.branchArrivalConfirmed && (
            <div className="bg-blue-50 border border-blue-200 rounded-md px-3 py-2 text-xs text-[#0F2744] flex items-center justify-between">
              <span className="font-semibold inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#1D4ED8]" />
                تم تأكيد استلام الطرد في الفرع المستلم بواسطة: {detailParcel.branchArrivalConfirmedBy}
              </span>
              <span className="font-mono-num text-[11px]">
                {detailParcel.branchArrivalConfirmedAt ? formatDateTimeAr(detailParcel.branchArrivalConfirmedAt) : ''}
              </span>
            </div>
          )}

          {/* Pipeline Progress Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {PARCEL_FLOW_ORDER.map((step, i) => {
              const currentIdx = PARCEL_FLOW_ORDER.indexOf(detailParcel.status);
              const passed = currentIdx >= i || (detailParcel.status === 'واصل لنقطة مؤقتة' && i <= 2);
              return (
                <button
                  key={step}
                  disabled={!canManageParcels}
                  onClick={() => void handleAdvanceStatus(detailParcel, step)}
                  className={`p-2.5 rounded border text-right transition-colors ${
                    passed
                      ? 'bg-[#0F2744] text-white border-[#0F2744]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  } disabled:cursor-default`}
                >
                  <div className="text-[11px] opacity-80">المرحلة {i + 1}</div>
                  <div className="text-xs font-bold mt-0.5">{step}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* History Table */}
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>المرحلة</th>
                    <th>الفرع / النقطة</th>
                    <th>التاريخ والوقت</th>
                    <th>ملاحظات</th>
                  </tr>
                </thead>
                <tbody>
                  {detailParcel.statusHistory.map((h, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold">{h.status}</td>
                      <td>{h.branchName}</td>
                      <td className="font-mono-num text-xs">{formatDateTimeAr(h.timestamp)}</td>
                      <td className="text-xs text-slate-600">{h.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Custom WhatsApp Message Generator */}
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-3">
              <div className="font-display font-bold text-sm text-[#0F2744]">
                توليد رسالة واتساب مخصصة للطرد
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">مرحلة الإشعار</label>
                  <select
                    value={waStage}
                    onChange={(e) => setWaStage(e.target.value as 'receipt' | 'arrived' | 'delivered')}
                    className="w-full h-8 rounded border border-slate-300 bg-white px-2"
                  >
                    <option value="receipt">عند الاستلام والشحن</option>
                    <option value="arrived">عند الوصول للفرع / النقطة المؤقتة</option>
                    <option value="delivered">تأكيد التسليم</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الطرف المستلم للرسالة</label>
                  <select
                    value={waTarget}
                    onChange={(e) => setWaTarget(e.target.value as 'sender' | 'receiver')}
                    className="w-full h-8 rounded border border-slate-300 bg-white px-2"
                  >
                    <option value="sender">المرسل ({detailParcel.senderName})</option>
                    <option value="receiver">المستلم ({detailParcel.receiverName})</option>
                  </select>
                </div>
              </div>
              <button
                onClick={() => handleOpenWhatsApp(detailParcel, waStage, waTarget)}
                className="w-full py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <MessageSquare className="w-4 h-4" />
                <span>معاينة ونسخ رسالة واتساب</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Driver Closed Pickup Point Temporary Drop-Off Modal */}
      {tempDropoffModalOpen && detailParcel && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTempDropoff}
            className="bg-white border border-slate-300 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5 shrink-0">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-amber-300" />
                <h3 className="font-display font-bold text-base">
                  لوحة السائق — التسليم إلى نقطة مؤقتة ({detailParcel.trackingNumber})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="closed_point_dropoff_modal" variant="dark" />
                <button
                  type="button"
                  onClick={() => setTempDropoffModalOpen(false)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-3 overflow-y-auto text-xs">
              {detailReceiverBranch?.isPointClosed && (
                <div className="bg-red-50 border border-red-200 rounded p-2.5 text-red-900 font-semibold">
                  حالة النقطة المستقبلة ({detailReceiverBranch.name}): مغلقة حالياً
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">اسم النقطة المؤقتة (بقالة / محل مجاور)</label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: بقالة الأمانة — جوار فرزة الشيخ عثمان"
                    value={tempDropoffForm.pointName}
                    onChange={(e) => setTempDropoffForm({...tempDropoffForm, pointName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">اسم الشخص المستلم بالنقطة المؤقتة</label>
                  <input
                    type="text"
                    required
                    value={tempDropoffForm.contactName}
                    onChange={(e) => setTempDropoffForm({...tempDropoffForm, contactName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم هاتف المستلم بالنقطة المؤقتة</label>
                  <input
                    type="text"
                    required
                    value={tempDropoffForm.contactPhone}
                    onChange={(e) => setTempDropoffForm({...tempDropoffForm, contactPhone: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">اسم السائق المسلّم</label>
                  <input
                    type="text"
                    required
                    value={tempDropoffForm.handedOverByDriver}
                    onChange={(e) => setTempDropoffForm({...tempDropoffForm, handedOverByDriver: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الموقع التفصيلي للنقطة</label>
                  <input
                    type="text"
                    value={tempDropoffForm.locationNote}
                    onChange={(e) => setTempDropoffForm({...tempDropoffForm, locationNote: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">السبب / الملاحظة</label>
                  <input
                    type="text"
                    required
                    value={tempDropoffForm.reason}
                    onChange={(e) => setTempDropoffForm({...tempDropoffForm, reason: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setTempDropoffModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold"
                >
                  تسجيل التسليم للنقطة المؤقتة
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Post-Issue Parcel Discount Modal */}
      {discountTargetParcel && (() => {
        const origFee =
          discountTargetParcel.originalShippingFee ??
          discountTargetParcel.shippingFee + (discountTargetParcel.discountAmount || 0);
        const safeDisc = Math.max(0, Math.min(origFee, Number(discountAmountInput) || 0));
        const netFee = Math.max(0, origFee - safeDisc);
        const prevPaid = discountTargetParcel.paidAtSendAmount ?? 0;
        const nextPaid =
          discountTargetParcel.paymentType === 'الدفع عند الاستلام' ||
          discountTargetParcel.paymentMethod === 'آجل'
            ? 0
            : Math.min(prevPaid, netFee);
        const refundDue = Math.max(0, prevPaid - nextPaid);
        const nextDue =
          Math.max(0, netFee - nextPaid) + (Number(discountTargetParcel.codAmount) || 0);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => void handleConfirmParcelDiscount(e, false)}
              className="bg-white border border-slate-300 rounded-xl max-w-md w-full overflow-hidden shadow-2xl"
            >
              <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Percent className="w-4 h-4 text-emerald-300" />
                  <h3 className="font-display font-bold text-base">
                    خصم بعد قطع البوليصة ({discountTargetParcel.trackingNumber})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDiscountModalParcelId(null)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1">
                  <div>
                    <strong>المرسل:</strong> {discountTargetParcel.senderName} ←{' '}
                    <strong>المستلم:</strong> {discountTargetParcel.receiverName}
                  </div>
                  <div className="font-mono-num">
                    <strong>أجرة الشحن الأصلية:</strong> {formatMoney(origFee, discountTargetParcel.currency)}
                    {(discountTargetParcel.discountAmount || 0) > 0 && (
                      <span className="text-emerald-700 mr-2">
                        (خصم سابق: {formatMoney(discountTargetParcel.discountAmount || 0, discountTargetParcel.currency)})
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    مبلغ الخصم الجديد ({discountTargetParcel.currency})
                  </label>
                  <NumericInput
                    min={0}
                    max={origFee}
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
                    placeholder="مثال: خصم عميل دائم / تسوية أجرة الشحن"
                    value={discountReasonInput}
                    onChange={(e) => setDiscountReasonInput(e.target.value)}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-md p-3 grid grid-cols-2 gap-2 font-mono-num">
                  <div>
                    <div className="text-[11px] text-slate-600">صافي الشحن بعد الخصم</div>
                    <div className="font-bold text-[#0F2744]">{formatMoney(netFee, discountTargetParcel.currency)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600">المدفوع عند الإرسال</div>
                    <div className="font-bold text-[#1D4ED8]">{formatMoney(nextPaid, discountTargetParcel.currency)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600">المتبقي عند التسليم (مع COD)</div>
                    <div className="font-bold text-slate-800">{formatMoney(nextDue, discountTargetParcel.currency)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600">فارق مسترد للمرسل</div>
                    <div className={`font-bold ${refundDue > 0 ? 'text-amber-800' : 'text-slate-500'}`}>
                      {formatMoney(refundDue, discountTargetParcel.currency)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setDiscountModalParcelId(null)}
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
                      onClick={(e) => void handleConfirmParcelDiscount(e, true)}
                      className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>اعتماد وطباعة البوليصة المعدلة</span>
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        );
      })()}

      {/* New Parcel Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveParcel}
            className="bg-white border border-slate-300 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5 shrink-0">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  {editingParcelId ? 'تعديل بيانات بوليصة الطرد' : 'إصدار بوليصة شحن طرد جديدة'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="parcel_modal" variant="dark" />
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم سند الرسالة / الطرد</label>
                  <input
                    type="text"
                    value={form.parcelVoucherNumber}
                    onChange={(e) => setForm({...form, parcelVoucherNumber: e.target.value})}
                    placeholder="مثال: PRC-26-1001"
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-[#0F2744]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">رقم سند القبض</label>
                  <input
                    type="text"
                    value={form.receiptVoucherNumber}
                    onChange={(e) => setForm({...form, receiptVoucherNumber: e.target.value})}
                    placeholder="مثال: RV-26-1001"
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الفرع / النقطة المرسلة</label>
                  <select
                    value={form.senderBranchId}
                    onChange={(e) => setForm({...form, senderBranchId: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {operationalBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.isPointClosed ? '(مغلقة)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الفرع / النقطة المستقبلة</label>
                  <select
                    value={form.receiverBranchId}
                    onChange={(e) => setForm({...form, receiverBranchId: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {operationalBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.isPointClosed ? '(نقطة مغلقة)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">اسم المرسل</label>
                  <input
                    type="text"
                    required
                    value={form.senderName}
                    onChange={(e) => setForm({...form, senderName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">هاتف المرسل</label>
                  <input
                    type="text"
                    required
                    value={form.senderPhone}
                    onChange={(e) => setForm({...form, senderPhone: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">اسم المستلم</label>
                  <input
                    type="text"
                    required
                    value={form.receiverName}
                    onChange={(e) => setForm({...form, receiverName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">هاتف المستلم</label>
                  <input
                    type="text"
                    required
                    value={form.receiverPhone}
                    onChange={(e) => setForm({...form, receiverPhone: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">نوع الطرد</label>
                  <input
                    type="text"
                    required
                    value={form.parcelType}
                    onChange={(e) => setForm({...form, parcelType: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ربط برحلة (اختياري)</label>
                  <select
                    value={form.tripId}
                    onChange={(e) => setForm({...form, tripId: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    <option value="">بدون تحديد رحلة حالياً</option>
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.tripNumber} — {t.routeLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">وصف الطرد والملاحظات</label>
                  <input
                    type="text"
                    value={form.description}
                    onChange={(e) => setForm({...form, description: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">العدد / القطع</label>
                    <NumericInput
                      min={1}
                      value={form.quantity}
                      onValueChange={(val) => setForm({...form, quantity: val})}
                      className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">الوزن (كجم)</label>
                    <NumericInput
                      min={0.1}
                      step="0.1"
                      value={form.weightKg}
                      onValueChange={(val) => setForm({...form, weightKg: val})}
                      className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">أجرة النقل</label>
                    <NumericInput
                      min={0}
                      step="any"
                      value={form.shippingFee}
                      onValueChange={(val) => {
                        setForm({
                          ...form,
                          shippingFee: val,
                          paidAtSendAmount:
                            form.cashPaymentMode === 'نقدي بالكامل' ? val : form.paidAtSendAmount,
                        });
                      }}
                      className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">العملة</label>
                    <select
                      value={form.currency}
                      onChange={(e) => setForm({...form, currency: e.target.value as CurrencyCode})}
                      className="w-full h-9 rounded border border-slate-300 px-2"
                    >
                      {(enabledCurrencies.includes(form.currency)
                        ? enabledCurrencies
                        : [...enabledCurrencies, form.currency]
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
                    <label className="block font-semibold text-[#0F2744] mb-1">نوع الدفع لأجرة الطرد</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['نقدي', 'تحويل', 'آجل'] as const).map((pm) => (
                        <button
                          key={pm}
                          type="button"
                          onClick={() => {
                            const nextPaidNow =
                              pm === 'آجل'
                                ? 0
                                : pm === 'تحويل' || form.cashPaymentMode === 'نقدي بالكامل'
                                ? form.shippingFee
                                : form.paidAtSendAmount;
                            setForm({
                              ...form,
                              paymentMethod: pm,
                              paidAtSendAmount: nextPaidNow,
                            });
                          }}
                          className={`py-1.5 rounded border font-semibold ${
                            normalizePaymentMethodLabel(form.paymentMethod) === pm
                              ? 'bg-[#0F2744] text-white border-[#0F2744]'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          {pm}
                        </button>
                      ))}
                    </div>
                  </div>

                  {form.paymentMethod === 'نقدي' && (
                    <div className="space-y-2">
                      <label className="block font-semibold text-slate-700">تفاصيل الدفع النقدي للطرد</label>
                      <select
                        value={
                          form.cashPaymentMode === 'عند الركوب أو النزول'
                            ? 'عند الإرسال وعند الاستلام'
                            : form.cashPaymentMode
                        }
                        onChange={(e) => {
                          const mode = e.target.value as CashPaymentMode;
                          setForm({
                            ...form,
                            cashPaymentMode: mode,
                            paidAtSendAmount:
                              mode === 'نقدي بالكامل'
                                ? form.shippingFee
                                : Math.min(form.paidAtSendAmount || 0, form.shippingFee),
                          });
                        }}
                        className="w-full h-9 rounded border border-slate-300 bg-white px-2.5"
                      >
                        <option value="نقدي بالكامل">نقدي بالكامل (مدفوع مسبقاً)</option>
                        <option value="عند الإرسال وعند الاستلام">مبلغ عند الإرسال والمتبقي عند الاستلام</option>
                      </select>

                      {form.cashPaymentMode !== 'نقدي بالكامل' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">المبلغ المدفوع عند الإرسال</label>
                            <NumericInput
                              min={0}
                              max={form.shippingFee}
                              step="any"
                              value={form.paidAtSendAmount}
                              onValueChange={(val) => setForm({...form, paidAtSendAmount: val})}
                              className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-mono-num text-right"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">المتبقي عند الاستلام</label>
                            <input
                              type="text"
                              readOnly
                              value={formatMoney(Math.max(0, form.shippingFee - Math.min(form.paidAtSendAmount, form.shippingFee)) + (Number(form.codAmount) || 0), form.currency)}
                              className="w-full h-9 rounded border border-slate-200 bg-slate-100 px-2.5 font-mono-num font-bold"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {form.paymentMethod === 'تحويل' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">جهة التحويل</label>
                        <select
                          value={form.transferDestinationType}
                          onChange={(e) => {
                            const t = e.target.value as TransferDestinationType;
                            setForm({
                              ...form,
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
                          {form.transferDestinationType === 'bank' ? 'البنك المعتمد' : 'الفرع المستلم'}
                        </label>
                        <select
                          value={form.transferTargetName}
                          onChange={(e) => setForm({...form, transferTargetName: e.target.value})}
                          className="w-full h-9 rounded border border-slate-300 bg-white px-2"
                        >
                          {form.transferDestinationType === 'bank'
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
                          value={form.transferRef}
                          onChange={(e) => setForm({...form, transferRef: e.target.value})}
                          placeholder="مثال: KRM-4410"
                          className="w-full h-9 rounded border border-slate-300 bg-white px-2 font-mono-num"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">مبلغ تحصيل قيمة البضاعة (COD)</label>
                  <NumericInput
                    min={0}
                    step="any"
                    value={form.codAmount}
                    onValueChange={(val) => setForm({...form, codAmount: val})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num text-right"
                  />
                </div>
                <div className="flex items-center gap-2 pt-4">
                  <input
                    id="auto-prc-voucher"
                    type="checkbox"
                    checked={form.autoVoucher}
                    onChange={(e) => setForm({...form, autoVoucher: e.target.checked})}
                  />
                  <label htmlFor="auto-prc-voucher" className="text-xs font-medium text-slate-700">
                    ترحيل سند قبض بالمبلغ المدفوع عند الإرسال
                  </label>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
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
                  {editingParcelId ? 'حفظ تعديلات البوليصة' : 'حفظ وإصدار البوليصة'}
                </button>
                {canPrint && (
                  <button
                    type="button"
                    onClick={() => void submitParcel('receipt')}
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

      <ExcelImportModal<Parcel>
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        title="استيراد الطرود وبوالص الشحن من Excel"
        subtitle="ارفع ملف بوالص الشحن من جهاز الكمبيوتر لاستيرادها دفعة واحدة وربطها بالفروع والرحلات"
        templateFilename={`نموذج-استيراد-الطرود-${todayISO()}.xlsx`}
        templateSheetName="الطرود"
        columns={[
          {key: 'trackingNumber', label: 'رقم البوليصة', aliases: ['رقم التتبع', 'tracking'], example: 'SLM-5001'},
          {key: 'parcelVoucherNumber', label: 'رقم سند الرسالة/الطرد', aliases: ['سند الرسالة', 'سند الطرد', 'رقم سند الطرد'], example: 'PRC-26-1001'},
          {key: 'receiptVoucherNumber', label: 'رقم سند القبض', aliases: ['سند القبض', 'ايصال القبض'], example: 'RV-26-1001'},
          {key: 'senderBranch', label: 'من فرع', aliases: ['فرع الإرسال'], required: true, example: 'مأرب'},
          {key: 'receiverBranch', label: 'إلى فرع', aliases: ['فرع الاستلام'], required: true, example: 'عدن'},
          {key: 'senderName', label: 'اسم المرسل', aliases: ['المرسل'], required: true, example: 'خالد علي'},
          {key: 'senderPhone', label: 'هاتف المرسل', example: '777111222'},
          {key: 'receiverName', label: 'اسم المستلم', aliases: ['المستلم'], required: true, example: 'سعيد محمد'},
          {key: 'receiverPhone', label: 'هاتف المستلم', example: '733444555'},
          {key: 'parcelType', label: 'نوع الطرد', aliases: ['النوع'], example: 'كرتون بضاعة'},
          {key: 'quantity', label: 'العدد', example: 2},
          {key: 'weightKg', label: 'الوزن كجم', aliases: ['الوزن'], example: 12},
          {key: 'shippingFee', label: 'أجرة الشحن', aliases: ['الأجرة'], required: true, example: 8000},
          {key: 'codAmount', label: 'تحصيل COD', aliases: ['تحصيل البضاعة'], example: 0},
          {key: 'currency', label: 'العملة', example: settings.defaultCurrency || 'YER_NEW'},
          {key: 'paymentType', label: 'حالة الدفع', aliases: ['الدفع'], example: 'مدفوع مسبقاً'},
          {key: 'paymentMethod', label: 'طريقة الدفع', example: 'نقدي'},
          {key: 'tripNumber', label: 'رقم الرحلة', example: trips[0]?.tripNumber || ''},
          {key: 'date', label: 'التاريخ', aliases: ['تاريخ الإنشاء'], example: todayISO()},
          {key: 'description', label: 'الوصف والملاحظات', aliases: ['الوصف'], example: 'طرد تجاري'},
        ]}
        parseRow={(cells, rowIndex) => {
          const senderName = normalizeExcelString(cells.senderName);
          const receiverName = normalizeExcelString(cells.receiverName);
          const senderBr = resolveBranchByInput(cells.senderBranch, branches, scope !== 'ALL' ? scope : branches[0]?.id);
          const receiverBr = resolveBranchByInput(cells.receiverBranch, branches, branches[1]?.id || branches[0]?.id);
          const shippingFee = parseExcelNumber(cells.shippingFee, 0);
          const errors: string[] = [];
          if (!senderName) errors.push('اسم المرسل مطلوب');
          if (!receiverName) errors.push('اسم المستلم مطلوب');
          if (!senderBr) errors.push('فرع الإرسال غير معروف');
          if (!receiverBr) errors.push('فرع الاستلام غير معروف');
          if (shippingFee < 0) errors.push('أجرة الشحن غير صالحة');

          const currency = parseCurrencyCode(cells.currency, settings.defaultCurrency || 'YER_NEW', enabledCurrencies);
          const paymentMethod = parsePaymentMethodInput(cells.paymentMethod);
          const payTypeRaw = normalizeHeaderText(normalizeExcelString(cells.paymentType));
          const paymentType: ParcelPaymentType = payTypeRaw.includes('استلام')
            ? 'الدفع عند الاستلام'
            : 'مدفوع مسبقاً';
          const codAmount = parseExcelNumber(cells.codAmount, 0);
          const rate = getExchangeRateToBaseYer(currency, exchangeRates);
          const dateISO = parseExcelDateISO(cells.date, todayISO());
          const nowIso = `${dateISO}T10:00:00.000Z`;
          const tripInput = normalizeExcelString(cells.tripNumber);
          const matchedTrip = tripInput
            ? trips.find((t) => normalizeHeaderText(t.tripNumber) === normalizeHeaderText(tripInput))
            : undefined;
          const tracking =
            normalizeExcelString(cells.trackingNumber).toUpperCase() ||
            `SLM-${new Date().getFullYear().toString().slice(-2)}${Math.floor(10000 + Math.random() * 89999)}-${rowIndex}`;
          const parcelVoucherNumber = normalizeExcelString(cells.parcelVoucherNumber) || undefined;
          const receiptVoucherNumber = normalizeExcelString(cells.receiptVoucherNumber) || undefined;

          return {
            errors,
            record: {
              id: generateId('PRC'),
              trackingNumber: tracking,
              parcelVoucherNumber,
              receiptVoucherNumber,
              tripId: matchedTrip?.id,
              senderBranchId: senderBr?.id || branches[0]?.id || 'br-mrb-hq',
              receiverBranchId: receiverBr?.id || branches[1]?.id || branches[0]?.id || 'br-adn-01',
              senderName,
              senderPhone: normalizeExcelString(cells.senderPhone),
              receiverName,
              receiverPhone: normalizeExcelString(cells.receiverPhone),
              parcelType: normalizeExcelString(cells.parcelType) || 'كرتون بضاعة',
              weightKg: parseExcelNumber(cells.weightKg, 1),
              quantity: Math.max(1, Math.round(parseExcelNumber(cells.quantity, 1))),
              description: normalizeExcelString(cells.description),
              shippingFee,
              codAmount,
              currency,
              exchangeRateToYer: rate,
              paymentType,
              paymentMethod,
              paidAtSendAmount: paymentType === 'مدفوع مسبقاً' && paymentMethod !== 'آجل' ? shippingFee : 0,
              dueAtReceiveAmount: paymentType === 'الدفع عند الاستلام' ? shippingFee + codAmount : codAmount,
              status: 'مستلم',
              statusHistory: [
                {
                  status: 'مستلم',
                  timestamp: nowIso,
                  branchName: senderBr?.name || 'الفرع',
                  note: 'مستورد من ملف Excel',
                },
              ],
              createdBy: currentUser.fullName,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          };
        }}
        previewHeaders={['البوليصة', 'المرسل', 'المستلم', 'الأجرة', 'الدفع']}
        renderPreviewCells={(p) => [
          p.trackingNumber,
          p.senderName,
          p.receiverName,
          formatMoney(p.shippingFee, p.currency),
          `${p.paymentType} (${p.paymentMethod || 'نقدي'})`,
        ]}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveParcel(rec, false, true);
          }
          notify(`تم استيراد ${records.length} بوليصة طرد من Excel بنجاح`);
        }}
      />
    </div>
  );
};
