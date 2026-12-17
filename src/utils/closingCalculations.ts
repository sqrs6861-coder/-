import type {
  AccountingEntry,
  Branch,
  CurrencyCode,
  DailySettlement,
  DriverCustody,
  Parcel,
  SettlementReviewStatus,
  TicketBooking,
} from '../types/erp';

export const CURRENCIES: CurrencyCode[] = ['YER', 'YER_NEW', 'SAR', 'USD'];

export interface ClosingLineItem {
  id: string;
  direction: 'revenue' | 'expense';
  category: string;
  reference: string;
  party: string;
  description: string;
  amount: number;
  currency: CurrencyCode;
  source: 'تذاكر' | 'طرود' | 'سندات' | 'عهد';
}

export interface CurrencyClosingDetail {
  currency: CurrencyCode;
  ticketCashCount: number;
  ticketCreditCount: number;
  ticketRevenue: number;
  ticketCreditAmount: number;
  parcelPrepaidRevenue: number;
  parcelCodShippingRevenue: number;
  parcelCodGoodsCollected: number;
  parcelRevenue: number;
  otherReceipts: number;
  totalRevenue: number;
  voucherExpenses: number;
  custodyDisbursed: number;
  branchExpenses: number;
  expectedNet: number;
  remittedAmount: number;
  variance: number; // remittedAmount - expectedNet (negative = deficit/عجز, positive = surplus/فائض)
}

export interface BranchDailyClosingReport {
  branch: Branch;
  date: string;
  hasSettlement: boolean;
  settlement?: DailySettlement;
  closingStatus: SettlementReviewStatus | 'لم يتم الإقفال بعد';
  currencies: Record<CurrencyCode, CurrencyClosingDetail>;
  lineItems: ClosingLineItem[];
  totalActivityCount: number;
}

function getParcelDeliveryDate(p: Parcel): string {
  const deliveredEvent = [...p.statusHistory].reverse().find((h) => h.status === 'تم التسليم');
  return (deliveredEvent?.timestamp || p.updatedAt).slice(0, 10);
}

function getBookingPaidNow(b: TicketBooking): number {
  if (b.paymentMethod === 'آجل') return 0;
  if (typeof b.paidNowAmount === 'number') return b.paidNowAmount;
  if (b.cashPaymentMode === 'عند الإرسال وعند الاستلام' || b.cashPaymentMode === 'عند الركوب أو النزول') {
    return 0;
  }
  return b.fareAmount;
}

export function buildBranchDailyClosing(
  branch: Branch,
  date: string,
  params: {
    bookings: TicketBooking[];
    parcels: Parcel[];
    accounting: AccountingEntry[];
    custodies: DriverCustody[];
    settlements: DailySettlement[];
  }
): BranchDailyClosingReport {
  const {bookings, parcels, accounting, custodies, settlements} = params;
  const settlement = settlements.find((s) => s.branchId === branch.id && s.date === date);
  const lineItems: ClosingLineItem[] = [];

  const currencies = {} as Record<CurrencyCode, CurrencyClosingDetail>;

  for (const cur of CURRENCIES) {
    // 1. Tickets / general bookings issued at this branch on this date
    const branchTickets = bookings.filter(
      (b) =>
        b.branchId === branch.id &&
        b.currency === cur &&
        b.status !== 'ملغي' &&
        b.createdAt.slice(0, 10) === date
    );
    const cashTickets = branchTickets.filter((b) => getBookingPaidNow(b) > 0);
    const creditOrDeferredTickets = branchTickets.filter(
      (b) => b.paymentMethod === 'آجل' || (b.remainingAmount || 0) > 0
    );

    let liveTicketRevenue = cashTickets.reduce((s, b) => s + getBookingPaidNow(b), 0);
    const ticketCreditAmount = creditOrDeferredTickets.reduce(
      (s, b) => s + (b.paymentMethod === 'آجل' ? b.fareAmount : b.remainingAmount || 0),
      0
    );

    for (const t of cashTickets) {
      const amt = getBookingPaidNow(t);
      const kindLabel = t.bookingType === 'general' ? 'حجز عام' : `مقعد #${t.seatNumber || '—'}`;
      lineItems.push({
        id: `tkt-${t.id}`,
        direction: 'revenue',
        category: `تذكرة راكب (${t.paymentMethod === 'حوالة' ? 'تحويل' : t.paymentMethod})`,
        reference: t.ticketNumber,
        party: t.passengerName,
        description: `${kindLabel} — تحصيل ${t.cashPaymentMode || t.paymentMethod}${
          (t.discountAmount || 0) > 0 ? ` (بعد خصم ${t.discountAmount})` : ''
        }`,
        amount: amt,
        currency: cur,
        source: 'تذاكر',
      });
    }

    // Remaining ticket payments collected upon alighting confirmation or voucher collection at this branch on this date
    const alightingCollectedBookings = bookings.filter(
      (b) =>
        b.currency === cur &&
        b.status !== 'ملغي' &&
        b.alightingConfirmed &&
        (b.remainingCollectedAt || b.alightingConfirmedAt)?.slice(0, 10) === date &&
        (b.alightingBranchId || b.destinationBranchId) === branch.id &&
        (b.remainingAmount || 0) > 0 &&
        (b.paymentMethod !== 'آجل' || Boolean(b.remainingCollectedAt))
    );
    for (const ab of alightingCollectedBookings) {
      const rem = ab.remainingAmount || 0;
      liveTicketRevenue += rem;
      lineItems.push({
        id: `tkt-alight-${ab.id}`,
        direction: 'revenue',
        category: 'تحصيل متبقي تذكرة عند النزول',
        reference: ab.ticketNumber,
        party: ab.passengerName,
        description: `تحصيل المتبقي عند تأكيد النزول بالفرع`,
        amount: rem,
        currency: cur,
        source: 'تذاكر',
      });
    }

    // 2. Parcels: paid at sending (senderBranchId on createdAt date) + due at receive delivered (receiverBranchId on delivery date)
    const sentPaidParcels = parcels.filter((p) => {
      if (p.currency !== cur || p.status === 'مرتجع/معلق') return false;
      if (p.senderBranchId !== branch.id || p.createdAt.slice(0, 10) !== date) return false;
      const paidNow =
        typeof p.paidAtSendAmount === 'number'
          ? p.paidAtSendAmount
          : p.paymentType === 'مدفوع مسبقاً' && p.paymentMethod !== 'آجل'
          ? p.shippingFee
          : 0;
      return paidNow > 0;
    });

    const codDeliveredParcels = parcels.filter((p) => {
      if (p.currency !== cur || p.status !== 'تم التسليم') return false;
      if (p.receiverBranchId !== branch.id || getParcelDeliveryDate(p) !== date) return false;
      const dueReceive =
        typeof p.dueAtReceiveAmount === 'number'
          ? p.dueAtReceiveAmount
          : p.paymentType === 'الدفع عند الاستلام'
          ? p.shippingFee + p.codAmount
          : p.codAmount;
      return dueReceive > 0;
    });

    const parcelPrepaidRevenue = sentPaidParcels.reduce((s, p) => {
      const paidNow =
        typeof p.paidAtSendAmount === 'number' ? p.paidAtSendAmount : p.shippingFee;
      return s + paidNow;
    }, 0);

    let parcelCodShippingRevenue = 0;
    let parcelCodGoodsCollected = 0;
    for (const p of codDeliveredParcels) {
      const goods = p.codAmount || 0;
      const dueTotal =
        typeof p.dueAtReceiveAmount === 'number'
          ? p.dueAtReceiveAmount
          : p.paymentType === 'الدفع عند الاستلام'
          ? p.shippingFee + goods
          : goods;
      const shippingPart = Math.max(0, dueTotal - goods);
      parcelCodShippingRevenue += shippingPart;
      parcelCodGoodsCollected += goods;

      lineItems.push({
        id: `prc-cod-${p.id}`,
        direction: 'revenue',
        category: 'طرد تحصيل عند التسليم',
        reference: p.trackingNumber,
        party: p.receiverName,
        description:
          goods > 0
            ? `أجرة شحن متبقية + تحصيل قيمة بضاعة (${goods})`
            : `تحصيل أجرة نقل عند التسليم (${p.parcelType})`,
        amount: dueTotal,
        currency: cur,
        source: 'طرود',
      });
    }

    const liveParcelRevenue = parcelPrepaidRevenue + parcelCodShippingRevenue;

    for (const p of sentPaidParcels) {
      const paidNow =
        typeof p.paidAtSendAmount === 'number' ? p.paidAtSendAmount : p.shippingFee;
      lineItems.push({
        id: `prc-pre-${p.id}`,
        direction: 'revenue',
        category: p.cashPaymentMode === 'عند الإرسال وعند الاستلام' ? 'طرد (دفعة الإرسال)' : 'طرد مدفوع مسبقاً',
        reference: p.trackingNumber,
        party: p.senderName,
        description: `شحن طرد (${p.parcelType}) إلى ${p.receiverName}${
          (p.discountAmount || 0) > 0 ? ` (بعد خصم ${p.discountAmount})` : ''
        }`,
        amount: paidNow,
        currency: cur,
        source: 'طرود',
      });
    }

    // 3. Manual cash receipts & expenses from accounting ledger
    const branchAcc = accounting.filter(
      (a) => a.branchId === branch.id && a.currency === cur && a.date === date
    );

    const manualReceipts = branchAcc.filter(
      (a) =>
        a.voucherType === 'سند قبض' &&
        a.debit > 0 &&
        (!a.referenceModule || a.referenceModule === 'manual')
    );
    const otherReceipts = manualReceipts.reduce((s, a) => s + a.debit, 0);

    for (const a of manualReceipts) {
      lineItems.push({
        id: `acc-in-${a.id}`,
        direction: 'revenue',
        category: 'مقبوضات صندوق أخرى',
        reference: a.voucherNumber,
        party: a.partyName,
        description: a.description,
        amount: a.debit,
        currency: cur,
        source: 'سندات',
      });
    }

    const paymentOutflows = branchAcc.filter(
      (a) =>
        (a.voucherType === 'سند صرف' || a.voucherType === 'قيد عهدة') &&
        a.credit > 0 &&
        !a.excludeFromExpenseSummary
    );
    const voucherExpenses = paymentOutflows
      .filter((a) => a.voucherType === 'سند صرف')
      .reduce((s, a) => s + a.credit, 0);
    const custodyFromVouchers = paymentOutflows
      .filter((a) => a.voucherType === 'قيد عهدة')
      .reduce((s, a) => s + a.credit, 0);

    for (const a of paymentOutflows) {
      lineItems.push({
        id: `acc-out-${a.id}`,
        direction: 'expense',
        category: a.voucherType === 'قيد عهدة' ? 'صرف عهدة سائق' : 'مصروف فرع (سند صرف)',
        reference: a.voucherNumber,
        party: a.partyName,
        description: a.description,
        amount: a.credit,
        currency: cur,
        source: a.voucherType === 'قيد عهدة' ? 'عهد' : 'سندات',
      });
    }

    const branchCustodies = custodies.filter(
      (c) => c.branchId === branch.id && c.currency === cur && c.openedAt.slice(0, 10) === date
    );
    let extraCustodyAdvance = 0;
    for (const c of branchCustodies) {
      const hasVoucher = paymentOutflows.some((a) => a.referenceId === c.id);
      if (!hasVoucher && c.openingAdvance > 0) {
        extraCustodyAdvance += c.openingAdvance;
        lineItems.push({
          id: `cst-adv-${c.id}`,
          direction: 'expense',
          category: 'عهدة سائق مفتوحة',
          reference: c.custodyNumber,
          party: c.driverName,
          description: c.notes || `عهدة رحلة للسائق ${c.driverName}`,
          amount: c.openingAdvance,
          currency: cur,
          source: 'عهد',
        });
      }
    }

    const custodyDisbursed = custodyFromVouchers + extraCustodyAdvance;
    const liveBranchExpenses = voucherExpenses + custodyDisbursed;

    const stlCur = settlement?.currencyTotals.find((ct) => ct.currency === cur);

    const ticketRevenue = stlCur ? stlCur.ticketRevenue : liveTicketRevenue;
    const parcelRevenue = stlCur ? stlCur.parcelRevenue : liveParcelRevenue;
    const branchExpenses = stlCur ? stlCur.branchExpenses : liveBranchExpenses;
    const totalRevenue = ticketRevenue + parcelRevenue + (stlCur ? 0 : otherReceipts + parcelCodGoodsCollected);
    const expectedNet = stlCur ? stlCur.expectedNet : totalRevenue - branchExpenses;
    const remittedAmount = stlCur ? stlCur.remittedAmount : 0;
    const variance = stlCur ? stlCur.variance : remittedAmount - expectedNet;

    currencies[cur] = {
      currency: cur,
      ticketCashCount: cashTickets.length,
      ticketCreditCount: creditOrDeferredTickets.length,
      ticketRevenue,
      ticketCreditAmount,
      parcelPrepaidRevenue,
      parcelCodShippingRevenue,
      parcelCodGoodsCollected,
      parcelRevenue,
      otherReceipts,
      totalRevenue,
      voucherExpenses,
      custodyDisbursed,
      branchExpenses,
      expectedNet,
      remittedAmount,
      variance,
    };
  }

  return {
    branch,
    date,
    hasSettlement: Boolean(settlement),
    settlement,
    closingStatus: settlement?.reviewStatus || 'لم يتم الإقفال بعد',
    currencies,
    lineItems,
    totalActivityCount: lineItems.length,
  };
}
