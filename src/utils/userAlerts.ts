import type {
  ActiveTab,
  BonusRecord,
  Branch,
  DailySettlement,
  DriverCustody,
  EmploymentContract,
  Parcel,
  PayrollSheet,
  PermissionKey,
  TicketBooking,
  Trip,
  UserAccount,
  ViolationRecord,
} from '../types/erp';
import {todayISO} from './formatters';

export type UserAlertSeverity = 'critical' | 'warning' | 'info';

export interface UserAlertItem {
  id: string;
  severity: UserAlertSeverity;
  category: string;
  title: string;
  description: string;
  count?: number;
  targetTab: ActiveTab;
  actionType?: 'navigate' | 'change_password';
}

export interface ComputeUserAlertsInput {
  currentUser: UserAccount;
  activeBranchId: string;
  branches: Branch[];
  trips: Trip[];
  bookings: TicketBooking[];
  parcels: Parcel[];
  custodies: DriverCustody[];
  settlements: DailySettlement[];
  contracts: EmploymentContract[];
  violations: ViolationRecord[];
  bonuses: BonusRecord[];
  payrolls: PayrollSheet[];
  syncQueueCount: number;
}

function diffDaysFromToday(dateIso: string, today: string): number {
  const targetMs = Date.parse(`${dateIso}T00:00:00Z`);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(targetMs) || !Number.isFinite(todayMs)) return 999;
  return Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24));
}

export function computeUserAlerts(input: ComputeUserAlertsInput): UserAlertItem[] {
  const {
    currentUser,
    activeBranchId,
    branches,
    trips,
    bookings,
    parcels,
    custodies,
    settlements,
    contracts,
    violations,
    bonuses,
    payrolls,
    syncQueueCount,
  } = input;

  const today = todayISO();
  const perms = new Set<PermissionKey>(currentUser.permissions || []);
  const hasPerm = (p: PermissionKey) => perms.has(p);
  const branchScope = currentUser.assignedBranchId === 'ALL' ? activeBranchId : currentUser.assignedBranchId;
  const scopeBranchName =
    branchScope === 'ALL'
      ? 'جميع الفروع'
      : branches.find((b) => b.id === branchScope)?.name || 'الفرع المعين';

  const alerts: UserAlertItem[] = [];

  // 1. تنبيهات الحساب الشخصي (تظهر لأي مستخدم مسجل)
  if (currentUser.mustChangePassword) {
    alerts.push({
      id: `user-default-pw-${currentUser.id}`,
      severity: 'critical',
      category: 'أمان الحساب',
      title: 'حسابك يستخدم كلمة المرور الأولية',
      description: `يرجى استبدال كلمة المرور الأولية (${currentUser.username}) بكلمة مرور شخصية جديدة فوراً لحماية صلاحياتك.`,
      targetTab: hasPerm('manage_settings') ? 'sync' : 'search',
      actionType: 'change_password',
    });
  }

  if (currentUser.staffId) {
    const myOpenViolations = violations.filter(
      (v) => v.staffId === currentUser.staffId && (v.status === 'مرصودة' || v.status === 'قيد المراجعة')
    );
    if (myOpenViolations.length > 0) {
      alerts.push({
        id: `my-violations-${currentUser.staffId}`,
        severity: 'warning',
        category: 'الملف الوظيفي',
        title: `لديك ${myOpenViolations.length} مخالفة/ملاحظة مسجلة قيد المتابعة`,
        description: `يرجى مراجعة الإدارة بخصوص: ${myOpenViolations[0].title}`,
        count: myOpenViolations.length,
        targetTab: hasPerm('manage_violations') || currentUser.role === 'auditor' ? 'violations' : 'search',
      });
    }

    const myContracts = contracts.filter(
      (c) => c.staffId === currentUser.staffId && (c.status === 'ساري' || c.status === 'مجدد')
    );
    const myExpiringContract = myContracts.find((c) => diffDaysFromToday(c.endDate, today) <= 30);
    if (myExpiringContract) {
      const daysLeft = diffDaysFromToday(myExpiringContract.endDate, today);
      alerts.push({
        id: `my-contract-${myExpiringContract.id}`,
        severity: daysLeft <= 0 ? 'critical' : 'warning',
        category: 'العقد الوظيفي',
        title: daysLeft <= 0 ? 'عقد عملك منتهي الصلاحية ويحتاج تجديداً' : `عقد عملك يقترب من الانتهاء خلال ${daysLeft} يوماً`,
        description: `عقد رقم ${myExpiringContract.contractNumber} — ينتهي بتاريخ ${myExpiringContract.endDate}`,
        targetTab: hasPerm('manage_hr_contracts') ? 'hr_contracts' : 'search',
      });
    }

    const myPendingBonuses = bonuses.filter(
      (b) => b.staffId === currentUser.staffId && (b.status === 'مقترحة' || b.status === 'معتمدة')
    );
    if (myPendingBonuses.length > 0) {
      alerts.push({
        id: `my-bonuses-${currentUser.staffId}`,
        severity: 'info',
        category: 'المكافآت',
        title: `لديك ${myPendingBonuses.length} مكافأة/حافز معتمد أو مقترح`,
        description: `حالة آخر مكافأة (${myPendingBonuses[0].bonusNumber}): ${myPendingBonuses[0].status}`,
        count: myPendingBonuses.length,
        targetTab: hasPerm('manage_hr_contracts') ? 'hr_contracts' : 'search',
      });
    }
  }

  // 2. تنبيهات إدارة الرحلات والركاب والحجز العام (مفتوح لجميع الفروع)
  if (hasPerm('manage_trips')) {
    const unassignedGeneral = bookings.filter(
      (b) => b.bookingType === 'general' && !b.tripId && b.status !== 'ملغي'
    );
    if (unassignedGeneral.length > 0) {
      alerts.push({
        id: 'ops-general-bookings',
        severity: 'warning',
        category: 'الحجز العام',
        title: `${unassignedGeneral.length} حجز عام بانتظار التسكين على رحلة`,
        description: 'الحجوزات العامة متاحة للعرض والتسكين من أي فرع أو نقطة خدمة.',
        count: unassignedGeneral.length,
        targetTab: 'trips',
      });
    }

    const activeTrips = trips.filter((t) => {
      if (t.status === 'ملغاة' || t.status === 'مكتملة') return false;
      const inBranch =
        branchScope === 'ALL' || t.originBranchId === branchScope || t.destinationBranchId === branchScope;
      return inBranch && (t.departureDate === today || t.status === 'قيد الانطلاق' || t.status === 'في الطريق');
    });
    if (activeTrips.length > 0) {
      alerts.push({
        id: 'ops-active-trips',
        severity: 'info',
        category: 'الرحلات اليومية',
        title: `${activeTrips.length} رحلة نشطة أو مجدولة اليوم (${scopeBranchName})`,
        description: `تشمل رحلات في الطريق أو قيد التجهيز والانطلاق (${activeTrips[0].tripNumber}).`,
        count: activeTrips.length,
        targetTab: 'trips',
      });
    }

    const tripById = new Map(trips.map((t) => [t.id, t]));
    const pendingAlighting = bookings.filter((b) => {
      if (b.status !== 'مؤكد' && b.status !== 'راكب') return false;
      if (b.alightingConfirmed || !b.tripId) return false;
      const trip = tripById.get(b.tripId);
      if (!trip) return false;
      const isArriving = trip.status === 'في الطريق' || trip.status === 'مكتملة';
      if (!isArriving) return false;
      return branchScope === 'ALL' || trip.destinationBranchId === branchScope;
    });
    if (pendingAlighting.length > 0) {
      alerts.push({
        id: 'ops-pending-alighting',
        severity: 'warning',
        category: 'وصول الركاب',
        title: `${pendingAlighting.length} راكب بانتظار تأكيد النزول في الوجهة`,
        description: 'يرجى تأكيد نزول الركاب الواصلين وإقفال أي متبقيات تحصيل عند النزول.',
        count: pendingAlighting.length,
        targetTab: 'trips',
      });
    }
  }

  // 3. تنبيهات إدارة الطرود ونقاط التسليم
  if (hasPerm('manage_parcels')) {
    const outboundUnassigned = parcels.filter(
      (p) =>
        p.status === 'مستلم' &&
        !p.tripId &&
        (branchScope === 'ALL' || p.senderBranchId === branchScope)
    );
    if (outboundUnassigned.length > 0) {
      alerts.push({
        id: 'ops-parcels-unassigned',
        severity: 'warning',
        category: 'الطرود الصادرة',
        title: `${outboundUnassigned.length} طرد مستلم لم يُرحّل على رحلة بعد`,
        description: 'طرود جاهزة للإرسال وتنتظر ربطها برحلة متجهة للفرع المستلم.',
        count: outboundUnassigned.length,
        targetTab: 'parcels',
      });
    }

    const inboundInTransit = parcels.filter(
      (p) =>
        (p.status === 'في الطريق' || p.status === 'واصل لنقطة مؤقتة') &&
        (branchScope === 'ALL' || p.receiverBranchId === branchScope)
    );
    if (inboundInTransit.length > 0) {
      alerts.push({
        id: 'ops-parcels-inbound',
        severity: 'info',
        category: 'الطرود الواردة',
        title: `${inboundInTransit.length} طرد وارد في الطريق أو بنقطة مؤقتة`,
        description: 'طرود قادمة إلى نطاق فرعك وتحتاج تأكيد الوصول عند الاستلام.',
        count: inboundInTransit.length,
        targetTab: 'parcels',
      });
    }

    const readyForDelivery = parcels.filter(
      (p) =>
        (p.status === 'واصل للفرع' || p.status === 'جاهز للتسليم') &&
        (branchScope === 'ALL' || p.receiverBranchId === branchScope)
    );
    if (readyForDelivery.length > 0) {
      const codCount = readyForDelivery.filter(
        (p) => p.paymentType === 'الدفع عند الاستلام' || (p.dueAtReceiveAmount || 0) > 0
      ).length;
      alerts.push({
        id: 'ops-parcels-ready',
        severity: codCount > 0 ? 'warning' : 'info',
        category: 'تسليم الطرود',
        title: `${readyForDelivery.length} طرد واصل وجاهز للتسليم للمستلمين`,
        description:
          codCount > 0
            ? `منها ${codCount} طرداً يتطلب تحصيل مبالغ عند التسليم (COD/متبقي أجرة).`
            : 'يمكن إشعار المستلمين عبر واتساب وإتمام التسليم وتوثيق المستند.',
        count: readyForDelivery.length,
        targetTab: 'parcels',
      });
    }

    const heldParcels = parcels.filter(
      (p) =>
        p.status === 'مرتجع/معلق' &&
        (branchScope === 'ALL' || p.senderBranchId === branchScope || p.receiverBranchId === branchScope)
    );
    if (heldParcels.length > 0) {
      alerts.push({
        id: 'ops-parcels-held',
        severity: 'critical',
        category: 'طرود معلقة',
        title: `${heldParcels.length} طرد بحالة «مرتجع/معلق» يتطلب معالجة`,
        description: 'يرجى التواصل مع المرسل أو المستلم لتسوية وضع الطرد المعلق.',
        count: heldParcels.length,
        targetTab: 'parcels',
      });
    }
  }

  // 4. تنبيهات عهد السائقين
  if (hasPerm('manage_custody') || hasPerm('close_custody')) {
    const openCustodies = custodies.filter(
      (c) =>
        c.status !== 'مغلقة ومرحلة' &&
        (branchScope === 'ALL' || c.branchId === branchScope)
    );
    if (openCustodies.length > 0) {
      const deficitCount = openCustodies.filter((c) => c.netBalance < 0).length;
      alerts.push({
        id: 'ops-custodies-open',
        severity: deficitCount > 0 ? 'critical' : 'warning',
        category: 'عهد السائقين',
        title: `${openCustodies.length} عهدة سائق مفتوحة أو قيد التسوية`,
        description:
          deficitCount > 0
            ? `تنبيه مالي: يوجد ${deficitCount} عهدة بصافي رصيد سالب (مصروفات تتجاوز العهدة) تحتاج مراجعة وترحيل.`
            : 'عهد السائقين النشطة بانتظار إغلاقها وترحيلها محاسبياً بعد اكتمال الرحلات.',
        count: openCustodies.length,
        targetTab: 'custody',
      });
    }
  }

  // 5. تنبيهات التسويات اليومية للفروع
  if (hasPerm('manage_settlements') || hasPerm('approve_settlements')) {
    const varianceSettlements = settlements.filter(
      (s) =>
        s.reviewStatus === 'يوجد فرق للتسوية' &&
        (branchScope === 'ALL' || s.branchId === branchScope)
    );
    if (varianceSettlements.length > 0) {
      alerts.push({
        id: 'ops-settlements-variance',
        severity: 'critical',
        category: 'فروقات التسوية',
        title: `${varianceSettlements.length} تسوية يومية بها عجز أو زيادة للتسوية`,
        description: 'يرجى مطابقة سندات التوريد ومعالجة الفرق المحاسبي المالي فوراً.',
        count: varianceSettlements.length,
        targetTab: 'settlements',
      });
    }

    const pendingReviews = settlements.filter(
      (s) =>
        s.reviewStatus === 'قيد المراجعة' &&
        (branchScope === 'ALL' || s.branchId === branchScope)
    );
    if (pendingReviews.length > 0) {
      alerts.push({
        id: 'ops-settlements-pending',
        severity: hasPerm('approve_settlements') ? 'warning' : 'info',
        category: 'مراجعة التسويات',
        title: `${pendingReviews.length} تسوية يومية بانتظار الاعتماد والمطابقة`,
        description: hasPerm('approve_settlements')
          ? 'تحتاج مراجعة الإدارة المالية أو المركز الرئيسي لاعتمادها.'
          : 'مرفوعة وبانتظار مراجعة الإدارة المالية.',
        count: pendingReviews.length,
        targetTab: 'settlements',
      });
    }

    if (branchScope !== 'ALL') {
      const hasTodaySettlement = settlements.some((s) => s.branchId === branchScope && s.date === today);
      const hasTodayOps =
        bookings.some((b) => b.branchId === branchScope && b.createdAt.startsWith(today) && b.status !== 'ملغي') ||
        parcels.some((p) => p.senderBranchId === branchScope && p.createdAt.startsWith(today));
      if (!hasTodaySettlement && hasTodayOps) {
        alerts.push({
          id: `ops-settlement-missing-${branchScope}-${today}`,
          severity: 'warning',
          category: 'إقفال اليومية',
          title: `لم يتم رفع التسوية اليومية لفرع (${scopeBranchName}) لهذا اليوم`,
          description: 'توجد حركات تذاكر أو طرود مسجلة اليوم — تذكّر إغلاق صندوق الفرع نهاية الدوام.',
          targetTab: 'settlements',
        });
      }
    }
  }

  // 6. تنبيهات الموارد البشرية والعقود والرواتب
  if (hasPerm('manage_hr_contracts')) {
    const expiringContracts = contracts.filter((c) => {
      if (c.status !== 'ساري' && c.status !== 'مجدد') return false;
      const inBranch = branchScope === 'ALL' || c.branchId === branchScope;
      return inBranch && diffDaysFromToday(c.endDate, today) <= 30;
    });
    if (expiringContracts.length > 0) {
      const alreadyExpired = expiringContracts.filter((c) => diffDaysFromToday(c.endDate, today) <= 0).length;
      alerts.push({
        id: 'ops-hr-expiring-contracts',
        severity: alreadyExpired > 0 ? 'critical' : 'warning',
        category: 'عقود الموظفين',
        title: `${expiringContracts.length} عقد عمل منتهٍ أو يقترب من الانتهاء (خلال 30 يوماً)`,
        description:
          alreadyExpired > 0
            ? `منها ${alreadyExpired} عقداً منتهي الصلاحية ويحتاج تجديداً أو إنهاءً رسمياً.`
            : 'يرجى مراجعة العقود القريبة من الانتهاء لتجديدها في الموعد.',
        count: expiringContracts.length,
        targetTab: 'hr_contracts',
      });
    }

    const pendingBonuses = bonuses.filter(
      (b) =>
        (b.status === 'مقترحة' || b.status === 'معتمدة') &&
        (branchScope === 'ALL' || b.branchId === branchScope)
    );
    const pendingPayrolls = payrolls.filter(
      (p) =>
        p.status !== 'مصروف ومرحل' &&
        (branchScope === 'ALL' || p.branchScopeId === 'ALL' || p.branchScopeId === branchScope)
    );
    if (pendingBonuses.length > 0 || pendingPayrolls.length > 0) {
      alerts.push({
        id: 'ops-hr-payroll-bonuses',
        severity: 'info',
        category: 'الرواتب والمكافآت',
        title: `${pendingPayrolls.length} كشف رواتب و${pendingBonuses.length} مكافأة قيد الإجراء`,
        description: 'مستندات استحقاق مالية بانتظار الاعتماد أو الصرف والترحيل المحاسبي.',
        count: pendingPayrolls.length + pendingBonuses.length,
        targetTab: 'hr_contracts',
      });
    }
  }

  // 7. تنبيهات المخالفات والرقابة
  if (hasPerm('manage_violations') || currentUser.role === 'auditor') {
    const openViolations = violations.filter(
      (v) =>
        (v.status === 'مرصودة' || v.status === 'قيد المراجعة') &&
        (branchScope === 'ALL' || v.branchId === branchScope)
    );
    if (openViolations.length > 0) {
      alerts.push({
        id: 'ops-violations-open',
        severity: 'warning',
        category: 'المخالفات والرقابة',
        title: `${openViolations.length} مخالفة تشغيلية أو مالية بانتظار المراجعة والبت`,
        description: 'مخالفات مرصودة تتطلب اعتماد الإجراء أو الخصم المالي أو حفظها.',
        count: openViolations.length,
        targetTab: 'violations',
      });
    }
  }

  // 8. تنبيه السجلات المعلقة للمزامنة
  if (syncQueueCount > 0 && (hasPerm('manage_settings') || syncQueueCount >= 3)) {
    alerts.push({
      id: 'ops-sync-queue',
      severity: 'info',
      category: 'المزامنة',
      title: `توجد ${syncQueueCount} عملية محفوظة محلياً بانتظار المزامنة`,
      description: 'يتم الحفظ محلياً تلقائياً — يمكنك رفعها للسحابة أو الخادم فور توفر الاتصال.',
      count: syncQueueCount,
      targetTab: 'sync',
    });
  }

  const weight: Record<UserAlertSeverity, number> = {critical: 0, warning: 1, info: 2};
  return alerts.sort((a, b) => weight[a.severity] - weight[b.severity]);
}
