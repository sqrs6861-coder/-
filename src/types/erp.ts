export type CurrencyCode = 'YER' | 'YER_NEW' | 'SAR' | 'USD';

export type BranchType = 'hq' | 'branch' | 'pickup_point';

export interface Branch {
  id: string;
  code: string;
  name: string;
  city: string;
  type: BranchType;
  phone: string;
  managerName: string;
  address: string;
  defaultCurrency?: CurrencyCode;
  isActive: boolean;
  isPointClosed?: boolean;
  closedReason?: string;
  updatedAt: string;
}

export type TripStatus = 'مجدولة' | 'قيد الانطلاق' | 'في الطريق' | 'مكتملة' | 'ملغاة';

export interface TripTransferRecord {
  id: string;
  transferredAt: string;
  transferredBy: string;
  reason: string;
  fromDriverName: string;
  fromDriverPhone: string;
  fromVehicleCode: string;
  fromVehiclePlate: string;
  toDriverId?: string;
  toDriverName: string;
  toDriverPhone: string;
  toVehicleCode: string;
  toVehiclePlate: string;
  transferredPassengersCount: number;
  transferredParcelsCount: number;
  transferredCustodiesCount: number;
}

export interface Trip {
  id: string;
  tripNumber: string;
  originBranchId: string;
  destinationBranchId: string;
  routeLabel: string;
  departureDate: string; // YYYY-MM-DD
  departureTime: string; // HH:mm
  vehicleCode: string;
  vehiclePlate: string;
  driverId: string;
  driverName: string;
  driverPhone: string;
  totalSeats: number;
  baseFare: number;
  currency: CurrencyCode;
  status: TripStatus;
  notes?: string;
  transferHistory?: TripTransferRecord[];
  updatedAt: string;
}

export type TicketStatus = 'مؤكد' | 'راكب' | 'متخلف' | 'ملغي';

export type BookingType = 'trip' | 'general';

export type PaymentMethod = 'نقدي' | 'تحويل' | 'حوالة' | 'آجل';

export type CashPaymentMode = 'نقدي بالكامل' | 'عند الإرسال وعند الاستلام' | 'عند الركوب أو النزول';

export type TransferDestinationType = 'branch' | 'bank';

export interface TicketBooking {
  id: string;
  ticketNumber: string;
  bookingType?: BookingType; // 'trip' (مرتبط برحلة) or 'general' (حجز عام حسب الوجهة)
  tripId?: string;
  branchId: string; // فرع الحجز / المكتب
  originBranchId?: string;
  destinationBranchId?: string;
  passengerName: string;
  passengerPhone: string;
  passengerIdNumber?: string;
  seatNumber?: number;
  fareAmount: number;
  currency: CurrencyCode;
  exchangeRateToYer: number;
  paymentMethod: PaymentMethod;
  cashPaymentMode?: CashPaymentMode;
  boardingAlightingTiming?: 'عند الركوب' | 'عند النزول';
  paidNowAmount?: number;
  remainingAmount?: number;
  transferDestinationType?: TransferDestinationType;
  transferTargetName?: string;
  transferRef?: string;
  alightingConfirmed?: boolean;
  alightingConfirmedAt?: string;
  alightingConfirmedBy?: string;
  alightingBranchId?: string;
  receiptVoucherNumber?: string;
  receiptAccountingEntryId?: string;
  alightingReceiptVoucherNumber?: string;
  alightingReceiptAccountingEntryId?: string;
  remainingCollectedAt?: string;
  originalFareAmount?: number;
  discountAmount?: number;
  discountReason?: string;
  discountAppliedBy?: string;
  discountAppliedAt?: string;
  discountVoucherNumber?: string;
  discountAccountingEntryId?: string;
  status: TicketStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type ParcelStatus =
  | 'مستلم'
  | 'في الطريق'
  | 'واصل للفرع'
  | 'واصل لنقطة مؤقتة'
  | 'جاهز للتسليم'
  | 'تم التسليم'
  | 'مرتجع/معلق';

export type ParcelPaymentType = 'مدفوع مسبقاً' | 'الدفع عند الاستلام';

export interface ParcelTemporaryDropoff {
  pointName: string; // اسم النقطة المؤقتة (مثال: بقالة / محل)
  contactName: string; // اسم المستلم المؤقت
  contactPhone: string;
  locationNote?: string;
  handedOverByDriver: string;
  handedOverAt: string;
  reason: string;
}

export interface Parcel {
  id: string;
  trackingNumber: string;
  parcelVoucherNumber?: string; // رقم سند الرسالة أو الطرد
  receiptVoucherNumber?: string; // رقم سند القبض المرتبط
  receiptAccountingEntryId?: string; // معرف القيد المحاسبي لسند القبض عند الإرسال
  deliveryReceiptVoucherNumber?: string; // رقم سند قبض التسليم (الدفع عند الاستلام / COD)
  deliveryReceiptAccountingEntryId?: string; // معرف القيد المحاسبي عند التسليم
  remainingCollectedAt?: string;
  senderBranchId: string;
  receiverBranchId: string;
  tripId?: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  parcelType: string;
  description: string;
  quantity: number;
  weightKg: number;
  shippingFee: number;
  originalShippingFee?: number;
  discountAmount?: number;
  discountReason?: string;
  discountAppliedBy?: string;
  discountAppliedAt?: string;
  discountVoucherNumber?: string;
  discountAccountingEntryId?: string;
  codAmount: number; // مبلغ تحصيل قيمة بضاعة أو أجرة عند الاستلام
  currency: CurrencyCode;
  exchangeRateToYer: number;
  paymentType: ParcelPaymentType;
  paymentMethod?: PaymentMethod;
  cashPaymentMode?: CashPaymentMode;
  boardingAlightingTiming?: 'عند الركوب' | 'عند النزول';
  paidAtSendAmount?: number;
  dueAtReceiveAmount?: number;
  transferDestinationType?: TransferDestinationType;
  transferTargetName?: string;
  transferRef?: string;
  branchArrivalConfirmed?: boolean;
  branchArrivalConfirmedAt?: string;
  branchArrivalConfirmedBy?: string;
  temporaryDropoff?: ParcelTemporaryDropoff;
  status: ParcelStatus;
  statusHistory: Array<{
    status: ParcelStatus;
    timestamp: string;
    branchName: string;
    note?: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export type CustodyStatus = 'مفتوحة' | 'قيد التسوية' | 'مغلقة ومرحلة';

export type CustodyItemType = 'صرف_عهدة' | 'مصروف_طريق' | 'تحصيل_نقدي';

export interface CustodyItem {
  id: string;
  type: CustodyItemType;
  category: string; // ديزل، ضيافة، صيانة، رسوم نقطة، تحصيل طرد، تحصيل تذكرة...
  description: string;
  amount: number;
  currency: CurrencyCode;
  receiptRef?: string;
  date: string;
}

export interface DriverCustody {
  id: string;
  custodyNumber: string;
  tripId?: string;
  branchId: string;
  driverId: string;
  driverName: string;
  driverPhone: string;
  currency: CurrencyCode;
  exchangeRateToYer: number;
  openingAdvance: number; // مبلغ العهدة المسلمة للسائق
  collectedAmount: number; // المحصلات (تذاكر/طرود)
  approvedExpenses: number; // المصروفات المعتمدة
  netBalance: number; // (العهدة + المحصلات) - المصروفات المعتمدة
  status: CustodyStatus;
  items: CustodyItem[];
  openedAt: string;
  closedAt?: string;
  disbursementVoucherNumber?: string; // رقم سند صرف العهدة
  disbursementAccountingEntryId?: string; // معرف قيد صرف العهدة التلقائي
  settledPostedToLedger: boolean;
  notes?: string;
  updatedAt: string;
}

export type SettlementReviewStatus = 'قيد المراجعة' | 'معتمد ومطابق' | 'يوجد فرق للتسوية';

export interface CurrencyBreakdown {
  currency: CurrencyCode;
  ticketRevenue: number;
  parcelRevenue: number;
  branchExpenses: number;
  expectedNet: number; // (تذاكر + طرود) - مصروفات
  remittedAmount: number; // المبلغ المورد فعلياً للصندوق/الحوالات
  variance: number; // remittedAmount - expectedNet
}

export interface DailySettlement {
  id: string;
  settlementNumber: string;
  branchId: string;
  date: string; // YYYY-MM-DD
  preparedBy: string;
  remittanceReference: string; // رقم سند التوريد أو التحويل
  currencyTotals: CurrencyBreakdown[];
  reviewStatus: SettlementReviewStatus;
  maribReviewerName?: string;
  maribReviewNote?: string;
  reviewedAt?: string;
  settlementAccountingEntryId?: string;
  createdAt: string;
  updatedAt: string;
}

export type VoucherType = 'سند قبض' | 'سند صرف' | 'قيد عهدة' | 'قيد تسوية';

export const EXPENSE_CATEGORIES = [
  'وقود وديزل',
  'صيانة وقطع غيار',
  'رواتب وأجور وحوافز',
  'إيجارات فروع ومكاتب',
  'عهد سائقين وتشغيل',
  'رسوم طرق وتصاريح',
  'ضيافة وخدمات ركاب',
  'اتصالات وإنترنت وكهرباء',
  'قرطاسية ومصروفات إدارية',
  'مصاريف تحويل وصرافة',
  'أخرى',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type AccountPartyType = 'صندوق فرع' | 'سائق' | 'موظف' | 'عميل/مرسل' | 'إيرادات تشغيلية' | 'مصروفات تشغيلية';

export interface AccountingEntry {
  id: string;
  voucherNumber: string;
  date: string;
  branchId: string;
  voucherType: VoucherType;
  expenseCategory?: string;
  accountPartyType: AccountPartyType;
  partyId: string;
  partyName: string;
  description: string;
  debit: number; // مدين (له/وارد للصندوق أو على السائق/الموظف حسب الحساب)
  credit: number; // دائن
  currency: CurrencyCode;
  exchangeRateToYer: number;
  referenceModule?:
    | 'trips'
    | 'parcels'
    | 'custody'
    | 'settlement'
    | 'violations'
    | 'bonuses'
    | 'payrolls'
    | 'manual';
  referenceId?: string;
  receiptStage?: 'boarding' | 'alighting' | 'send' | 'delivery';
  excludeFromExpenseSummary?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type BonusType = 'حافز أداء' | 'مكافأة رحلة' | 'مكافأة شهرية' | 'بدل إضافي' | 'مكافأة استثنائية';

export type BonusStatus = 'مقترحة' | 'معتمدة' | 'مصروفة ومرحلة' | 'ملغاة';

export type BonusDisbursementMode = 'صرف فوري بسند' | 'ترحيل لكشف الراتب';

export interface BonusRecord {
  id: string;
  bonusNumber: string;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  branchId: string;
  staffId: string;
  staffName: string;
  staffCategory: StaffCategory;
  bonusType: BonusType;
  amount: number;
  currency: CurrencyCode;
  exchangeRateToYer: number;
  reason: string;
  status: BonusStatus;
  disbursementMode: BonusDisbursementMode;
  voucherNumber?: string;
  accountingEntryId?: string;
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PayrollStatus = 'مسودة' | 'معتمد' | 'مصروف ومرحل';

export interface PayrollLineItem {
  staffId: string;
  employeeCode: string;
  staffName: string;
  staffCategory: StaffCategory;
  jobTitle: string;
  branchId: string;
  branchName: string;
  currency: CurrencyCode;
  baseSalary: number;
  approvedBonuses: number;
  overtimeOrAllowance: number;
  approvedPenalties: number;
  advancesOrOtherDeductions: number;
  netSalary: number;
  note?: string;
}

export interface PayrollSheet {
  id: string;
  payrollNumber: string;
  month: string; // YYYY-MM
  title: string;
  branchScopeId: string; // 'ALL' or specific branchId
  date: string; // YYYY-MM-DD
  preparedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  status: PayrollStatus;
  lines: PayrollLineItem[];
  accountingEntryIds?: string[];
  voucherNumbers?: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type StaffCategory = 'سائق' | 'موظف';

export interface StaffMember {
  id: string;
  employeeCode: string;
  fullName: string;
  category: StaffCategory;
  jobTitle: string;
  phone: string;
  branchId: string;
  nationalIdNumber: string;
  licenseNumber?: string;
  hireDate: string;
  monthlySalary: number;
  currency: CurrencyCode;
  photoDataUrl?: string;
  idCardPhotoDataUrl?: string;
  linkedUserId?: string;
  isActive: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type ContractStatus = 'ساري' | 'مجدد' | 'منتهي' | 'منهي';

export interface EmploymentContract {
  id: string;
  contractNumber: string;
  staffId: string;
  staffName: string;
  branchId: string;
  contractTitle: string;
  startDate: string;
  endDate: string;
  durationMonths: number;
  autoRenewAnnual: boolean;
  renewalCount: number;
  agreedSalary: number;
  currency: CurrencyCode;
  jobTitle?: string;
  department?: string;
  responsibilities?: string;
  permissionsSummary?: string;
  regulatoryClauses?: string;
  confidentialityClause?: string;
  terms: string;
  status: ContractStatus;
  createdAt: string;
  updatedAt: string;
}

export type ViolationCategory =
  | 'مخالفة رحلة وتشغيل'
  | 'مخالفة طرود وتسليم'
  | 'مخالفة عهدة مالية'
  | 'مخالفة تسوية وعجز فرع'
  | 'مخالفة إدارية وانضباط';

export type ViolationSeverity =
  | 'تنبيه إداري'
  | 'إنذار كتابي'
  | 'خصم مالي'
  | 'إيقاف مؤقت'
  | 'إحالة للتحقيق';

export type ViolationStatus =
  | 'مرصودة'
  | 'قيد المراجعة'
  | 'معتمدة ومخصومة'
  | 'مقبولة العذر / ملغاة';

export type ViolationReferenceModule =
  | 'trips'
  | 'parcels'
  | 'custody'
  | 'settlements'
  | 'hr'
  | 'manual';

export interface ViolationRecord {
  id: string;
  violationNumber: string;
  date: string; // YYYY-MM-DD
  branchId: string;
  staffId: string;
  staffName: string;
  staffCategory: StaffCategory;
  category: ViolationCategory;
  severity: ViolationSeverity;
  status: ViolationStatus;
  title: string;
  description: string;
  actionTaken: string;
  penaltyAmount: number;
  currency: CurrencyCode;
  exchangeRateToYer: number;
  referenceModule?: ViolationReferenceModule;
  referenceId?: string;
  referenceLabel?: string;
  accountingEntryId?: string;
  recordedBy: string;
  reviewedBy?: string;
  reviewedAt?: string;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExchangeRates {
  YER: number; // always 1 (الريال القديم — وحدة الأساس المرجعية)
  YER_NEW?: number; // قيمة 1 ريال جديد بالريال القديم (= 1 / newPerOldRate)
  USD: number; // سعر 1 دولار بالريال القديم (صنعاء/شمال)
  SAR: number; // سعر 1 سعودي بالريال القديم (صنعاء/شمال)
  usdNew?: number; // سعر 1 دولار بالريال الجديد (عدن/جنوب)
  sarNew?: number; // سعر 1 سعودي بالريال الجديد (عدن/جنوب)
  newPerOldRate?: number; // معامل الصرف: 1 ريال قديم يساوي كم ريال جديد (مثلاً 3.05)
  updatedAt: string;
}

export interface SyncQueueItem {
  id: string;
  collection: CollectionName;
  operation: 'upsert' | 'delete';
  recordId: string;
  payload?: Record<string, unknown>;
  createdAt: string;
}

export type UserRole =
  | 'hq_admin'
  | 'exec_management'
  | 'transport_manager'
  | 'cargo_supervisor'
  | 'branch_cashier'
  | 'dispatch_clerk'
  | 'inbound_clerk'
  | 'data_entry'
  | 'accountant'
  | 'branch_manager'
  | 'parcel_officer'
  | 'clerk'
  | 'auditor';

export type PermissionKey =
  | 'view_dashboard'
  | 'view_daily_report'
  | 'view_reports'
  | 'view_search'
  | 'manage_trips'
  | 'manage_parcels'
  | 'manage_custody'
  | 'close_custody'
  | 'manage_settlements'
  | 'approve_settlements'
  | 'manage_accounting'
  | 'manage_branches'
  | 'manage_hr_contracts'
  | 'manage_violations'
  | 'manage_users'
  | 'manage_settings'
  | 'delete_records'
  | 'export_print';

export interface UserAccount {
  id: string;
  username: string;
  employeeCode?: string;
  staffId?: string;
  fullName: string;
  jobTitle?: string;
  department?: string;
  responsibilities?: string;
  phone: string;
  pinCode: string;
  passwordHash?: string;
  managedPasswordPreview?: string;
  mustChangePassword?: boolean;
  passwordUpdatedAt?: string;
  passwordChangedBy?: string;
  passwordLength?: number;
  role: UserRole;
  assignedBranchId: string; // 'ALL' or specific branchId
  permissions: PermissionKey[];
  isActive: boolean;
  lastLoginAt?: string;
  updatedAt: string;
}

export interface ActivityLogEntry {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  userRole: UserRole;
  branchId: string;
  actionType: string;
  module: string;
  recordId?: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  id: 'app_settings';
  companyName: string;
  companySubtitle: string;
  activeBranchId: string; // 'ALL' for Marib HQ central overview or specific branchId
  activeUserId: string;
  operatorName: string;
  defaultCurrency: CurrencyCode;
  enabledCurrencies: CurrencyCode[];
  approvedBanks: string[];
  printerFormat: 'A4' | '80mm';
  autoPrintOnOpen: boolean;
  printFooterNote: string;
  customSyncUrl?: string;
  lastSyncedAt?: string;
  deviceId: string;
}

export type CollectionName =
  | 'branches'
  | 'trips'
  | 'bookings'
  | 'parcels'
  | 'custodies'
  | 'settlements'
  | 'accounting'
  | 'staff'
  | 'contracts'
  | 'violations'
  | 'bonuses'
  | 'payrolls'
  | 'users'
  | 'activityLogs'
  | 'exchangeRates'
  | 'settings';

export type ActiveTab =
  | 'dashboard'
  | 'daily_report'
  | 'reports'
  | 'search'
  | 'trips'
  | 'parcels'
  | 'custody'
  | 'settlements'
  | 'accounting'
  | 'hr_contracts'
  | 'violations'
  | 'branches'
  | 'users'
  | 'sync';

export type ReportCategoryKey =
  | 'daily_report'
  | 'trips'
  | 'buses'
  | 'parcels'
  | 'branches'
  | 'custody'
  | 'hr'
  | 'staff_driver'
  | 'bonuses_payroll'
  | 'account_statements'
  | 'violations'
  | 'accounting';

export type ReportPeriodMode = 'daily' | 'monthly' | 'range';

export type AccountingSubReportKey =
  | 'income_statement'
  | 'balance_sheet'
  | 'trial_balance'
  | 'cash_transfers_aging'
  | 'general_ledger';

export type BlankFormType =
  | 'trip_manifest'
  | 'ticket'
  | 'parcel_waybill'
  | 'custody_sheet'
  | 'settlement_report'
  | 'voucher'
  | 'employment_contract'
  | 'violation_notice'
  | 'bonus_voucher'
  | 'payroll_sheet'
  | 'account_statement'
  | 'daily_report'
  | 'branch_record';

export type BatchPrintType =
  | 'trips'
  | 'tickets'
  | 'parcels'
  | 'custodies'
  | 'settlements'
  | 'vouchers'
  | 'contracts'
  | 'staff'
  | 'violations'
  | 'bonuses'
  | 'payrolls'
  | 'branches';

export interface PrintDocumentRequest {
  kind:
    | 'parcel_waybill'
    | 'ticket'
    | 'trip_manifest'
    | 'voucher'
    | 'custody_sheet'
    | 'settlement_report'
    | 'account_statement'
    | 'daily_report'
    | 'period_report'
    | 'employment_contract'
    | 'violation_notice'
    | 'bonus_voucher'
    | 'payroll_sheet'
    | 'payslip'
    | 'staff_driver_report'
    | 'blank_form'
    | 'batch_print'
    | 'printer_test';
  title: string;
  recordId?: string;
  partyName?: string;
  statementMode?: 'customer' | 'staff' | 'party';
  customerKey?: string;
  selectedCustomerKey?: string;
  reportDate?: string;
  reportCategory?: ReportCategoryKey;
  accountingSubReport?: AccountingSubReportKey;
  periodMode?: ReportPeriodMode;
  startDate?: string;
  endDate?: string;
  branchScopeId?: string;
  currencyScope?: 'ALL' | CurrencyCode;
  selectedTripId?: string;
  selectedVehicleCode?: string;
  selectedStaffId?: string;
  voucherTypeFilter?: VoucherType | 'ALL';
  blankFormType?: BlankFormType;
  batchPrintType?: BatchPrintType;
  recordIds?: string[];
}
