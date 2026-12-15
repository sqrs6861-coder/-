import React, {useEffect, useMemo, useState} from 'react';
import {ArrowLeftRight, Calculator, Edit3, Plus, Printer, RefreshCw, Trash2, Upload, Users, Wallet, X} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import {EXPENSE_CATEGORIES, type AccountPartyType, type AccountingEntry, type CurrencyCode, type VoucherType} from '../types/erp';
import {
  normalizeExcelString,
  parseCurrencyCode,
  parseExcelDateISO,
  parseExcelNumber,
  resolveBranchByInput,
  type ExcelColumnDef,
} from '../utils/excelImporter';
import {exportReportToWordRTL, exportTableToExcelRTL} from '../utils/exporters';
import {
  CURRENCY_LABELS,
  convertAmountBetweenCurrencies,
  formatMoney,
  formatNumber,
  generateId,
  getExchangeRateToBaseYer,
  normalizeExchangeRates,
  todayISO,
} from '../utils/formatters';
import {
  buildCustomerAccountStatement,
  buildCustomerDirectory,
  buildEmployeeAccountStatement,
  convertToYer,
} from '../utils/reportsCalculations';
import {ExcelImportModal} from './ExcelImportModal';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

export const AccountingView: React.FC = () => {
  const {
    branches,
    bookings,
    parcels,
    custodies,
    staff,
    violations,
    bonuses,
    payrolls,
    accounting,
    exchangeRates,
    settings,
    enabledCurrencies,
    hasPermission,
    saveAccountingEntry,
    deleteAccountingEntry,
    updateExchangeRates,
    setPrintRequest,
    notify,
  } = useErp();

  const canManageAccounting = hasPermission('manage_accounting');
  const canDelete = hasPermission('delete_records');
  const canPrint = hasPermission('export_print');

  const scope = settings.activeBranchId;
  const activeBranchObj = useMemo(
    () => (scope !== 'ALL' ? branches.find((b) => b.id === scope) : branches[0]),
    [branches, scope]
  );
  const defaultBranchCurrency: CurrencyCode =
    activeBranchObj?.defaultCurrency || settings.defaultCurrency || 'YER_NEW';

  const [subTab, setSubTab] = useState<'vouchers' | 'statements' | 'balances'>('vouchers');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<string>('ALL');
  const [partyFilter, setPartyFilter] = useState<string>('');
  const [statementMode, setStatementMode] = useState<'customer' | 'staff' | 'party'>('customer');
  const [statementSearch, setStatementSearch] = useState<string>('');
  const [stmtStartDate, setStmtStartDate] = useState<string>('2000-01-01');
  const [stmtEndDate, setStmtEndDate] = useState<string>(todayISO());
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string>('');
  const [selectedStaffStmtId, setSelectedStaffStmtId] = useState<string>(staff[0]?.id || '');
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [exchangeModalOpen, setExchangeModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const normRates = normalizeExchangeRates(exchangeRates);
  const [usdRate, setUsdRate] = useState(normRates.USD);
  const [sarRate, setSarRate] = useState(normRates.SAR);
  const [usdNewRate, setUsdNewRate] = useState(normRates.usdNew);
  const [sarNewRate, setSarNewRate] = useState(normRates.sarNew);
  const [newPerOldRate, setNewPerOldRate] = useState(normRates.newPerOldRate);

  useEffect(() => {
    const r = normalizeExchangeRates(exchangeRates);
    setUsdRate(r.USD);
    setSarRate(r.SAR);
    setUsdNewRate(r.usdNew);
    setSarNewRate(r.sarNew);
    setNewPerOldRate(r.newPerOldRate);
  }, [exchangeRates]);

  const [form, setForm] = useState({
    date: todayISO(),
    branchId: scope !== 'ALL' ? scope : branches[0]?.id || 'br-mrb-hq',
    voucherType: 'سند قبض' as VoucherType,
    expenseCategory: EXPENSE_CATEGORIES[0] as string,
    customExpenseCategory: '',
    accountPartyType: 'صندوق فرع' as AccountPartyType,
    partyName: '',
    description: '',
    amount: 0,
    currency: defaultBranchCurrency,
  });

  const [exchangeForm, setExchangeForm] = useState({
    date: todayISO(),
    branchId: scope !== 'ALL' ? scope : branches[0]?.id || 'br-mrb-hq',
    fromCurrency: (defaultBranchCurrency === 'YER_NEW' ? 'YER_NEW' : 'YER') as CurrencyCode,
    toCurrency: (defaultBranchCurrency === 'YER_NEW' ? 'YER' : 'YER_NEW') as CurrencyCode,
    fromAmount: 0,
    toAmount: 0,
    partyName: activeBranchObj?.name || 'صندوق المقاصة والتحويل',
    note: '',
  });

  const scopedEntries = useMemo(() => {
    return accounting.filter((a) => {
      if (scope !== 'ALL' && a.branchId !== scope) return false;
      if (currencyFilter !== 'ALL' && a.currency !== currencyFilter) return false;
      if (expenseCategoryFilter !== 'ALL' && a.expenseCategory !== expenseCategoryFilter) return false;
      return true;
    });
  }, [accounting, scope, currencyFilter, expenseCategoryFilter]);

  const distinctParties = useMemo(() => {
    const map = new Map<string, {name: string; type: AccountPartyType}>();
    for (const entry of accounting) {
      if (!map.has(entry.partyName)) {
        map.set(entry.partyName, {name: entry.partyName, type: entry.accountPartyType});
      }
    }
    return Array.from(map.values());
  }, [accounting]);

  const selectedPartyName = partyFilter || distinctParties[0]?.name || '';

  const statementRows = useMemo(() => {
    if (!selectedPartyName) return [];
    const list = accounting
      .filter((a) => a.partyName === selectedPartyName && (currencyFilter === 'ALL' || a.currency === currencyFilter))
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

    const runningByCurrency: Record<CurrencyCode, number> = {YER: 0, YER_NEW: 0, SAR: 0, USD: 0};
    return list.map((entry) => {
      runningByCurrency[entry.currency] = (runningByCurrency[entry.currency] || 0) + (entry.debit - entry.credit);
      return {
        ...entry,
        runningBalance: runningByCurrency[entry.currency],
      };
    });
  }, [accounting, selectedPartyName, currencyFilter]);

  const customerDirectory = useMemo(
    () =>
      buildCustomerDirectory({
        bookings,
        parcels,
        accounting,
        branchScopeId: scope,
      }),
    [bookings, parcels, accounting, scope]
  );

  const filteredCustomerDirectory = useMemo(() => {
    const q = statementSearch.trim().toLowerCase();
    if (!q) return customerDirectory;
    return customerDirectory.filter(
      (c) => c.customerName.toLowerCase().includes(q) || c.phone.includes(q)
    );
  }, [customerDirectory, statementSearch]);

  const effectiveCustomerKey =
    selectedCustomerKey && customerDirectory.some((c) => c.customerKey === selectedCustomerKey)
      ? selectedCustomerKey
      : filteredCustomerDirectory[0]?.customerKey || customerDirectory[0]?.customerKey || '';

  const customerStatement = useMemo(
    () =>
      effectiveCustomerKey
        ? buildCustomerAccountStatement({
            customerKey: effectiveCustomerKey,
            bookings,
            parcels,
            accounting,
            branches,
            startDate: stmtStartDate,
            endDate: stmtEndDate,
            branchScopeId: scope,
            currencyScope: currencyFilter as 'ALL' | CurrencyCode,
          })
        : null,
    [effectiveCustomerKey, bookings, parcels, accounting, branches, stmtStartDate, stmtEndDate, scope, currencyFilter]
  );

  const scopedStaffOptions = useMemo(() => {
    const q = statementSearch.trim().toLowerCase();
    return staff.filter((s) => {
      if (scope !== 'ALL' && s.branchId !== scope) return false;
      if (!q) return true;
      return s.fullName.toLowerCase().includes(q) || s.employeeCode.toLowerCase().includes(q) || s.phone.includes(q);
    });
  }, [staff, scope, statementSearch]);

  const effectiveStaffId =
    selectedStaffStmtId && staff.some((s) => s.id === selectedStaffStmtId)
      ? selectedStaffStmtId
      : scopedStaffOptions[0]?.id || staff[0]?.id || '';

  const employeeStatement = useMemo(
    () =>
      effectiveStaffId
        ? buildEmployeeAccountStatement({
            staffId: effectiveStaffId,
            staff,
            payrolls,
            bonuses,
            violations,
            custodies,
            accounting,
            branches,
            startDate: stmtStartDate,
            endDate: stmtEndDate,
            currencyScope: currencyFilter as 'ALL' | CurrencyCode,
          })
        : null,
    [effectiveStaffId, staff, payrolls, bonuses, violations, custodies, accounting, branches, stmtStartDate, stmtEndDate, currencyFilter]
  );

  // Summary per party & currency
  const partyBalances = useMemo(() => {
    const map = new Map<
      string,
      {partyName: string; partyType: AccountPartyType; totals: Record<CurrencyCode, {debit: number; credit: number; net: number}>}
    >();
    for (const a of scopedEntries) {
      if (!map.has(a.partyName)) {
        map.set(a.partyName, {
          partyName: a.partyName,
          partyType: a.accountPartyType,
          totals: {
            YER: {debit: 0, credit: 0, net: 0},
            YER_NEW: {debit: 0, credit: 0, net: 0},
            SAR: {debit: 0, credit: 0, net: 0},
            USD: {debit: 0, credit: 0, net: 0},
          },
        });
      }
      const rec = map.get(a.partyName)!;
      rec.totals[a.currency].debit += a.debit;
      rec.totals[a.currency].credit += a.credit;
      rec.totals[a.currency].net += a.debit - a.credit;
    }
    return Array.from(map.values());
  }, [scopedEntries]);

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (usdRate <= 0 || sarRate <= 0 || newPerOldRate <= 0) {
      notify('يرجى إدخال أسعار صرف ومعادل مقاصة صحيح أكبر من الصفر', 'warning');
      return;
    }
    await updateExchangeRates(Number(usdRate), Number(sarRate), {
      usdNew: Number(usdNewRate) > 0 ? Number(usdNewRate) : undefined,
      sarNew: Number(sarNewRate) > 0 ? Number(sarNewRate) : undefined,
      newPerOldRate: Number(newPerOldRate) > 0 ? Number(newPerOldRate) : undefined,
    });
  };

  const computeConvertedExchangeAmount = (amount: number, from: CurrencyCode, to: CurrencyCode): number => {
    const converted = convertAmountBetweenCurrencies(amount, from, to, exchangeRates);
    return to === 'YER' || to === 'YER_NEW' ? Math.round(converted) : Math.round(converted * 100) / 100;
  };

  const handleOpenExchangeModal = () => {
    const targetBranch = scope !== 'ALL' ? branches.find((b) => b.id === scope) : branches[0];
    const fromCur: CurrencyCode = targetBranch?.defaultCurrency === 'YER' ? 'YER' : 'YER_NEW';
    const toCur: CurrencyCode = fromCur === 'YER_NEW' ? 'YER' : 'YER_NEW';
    setExchangeForm({
      date: todayISO(),
      branchId: targetBranch?.id || 'br-mrb-hq',
      fromCurrency: fromCur,
      toCurrency: toCur,
      fromAmount: 0,
      toAmount: 0,
      partyName: targetBranch?.name || 'صندوق المقاصة والتحويل',
      note: '',
    });
    setExchangeModalOpen(true);
  };

  const handlePostExchangeVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const fromAmt = Number(exchangeForm.fromAmount) || 0;
    const toAmt = Number(exchangeForm.toAmount) || 0;
    if (exchangeForm.fromCurrency === exchangeForm.toCurrency) {
      notify('يجب اختيار عملتين مختلفتين للمصارفة والتحويل بين الصناديق', 'warning');
      return;
    }
    if (fromAmt <= 0 || toAmt <= 0) {
      notify('يرجى إدخال مبلغ صحيح أكبر من الصفر للعملتين', 'warning');
      return;
    }
    const party = exchangeForm.partyName.trim() || 'مقاصة وتحويل عملات';
    const refTag = `${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
    const nowIso = new Date().toISOString();
    const pairDesc = `مصارفة / مقاصة عملة: صرف ${formatMoney(fromAmt, exchangeForm.fromCurrency)} مقابل قبض ${formatMoney(toAmt, exchangeForm.toCurrency)}${
      exchangeForm.note.trim() ? ` — ${exchangeForm.note.trim()}` : ''
    }`;

    const outEntry: AccountingEntry = {
      id: generateId('ACC'),
      voucherNumber: `EX-OUT-${refTag}`,
      date: exchangeForm.date,
      branchId: exchangeForm.branchId,
      voucherType: 'سند صرف',
      accountPartyType: 'صندوق فرع',
      partyId: `fx-party-${Date.now()}`,
      partyName: party,
      description: pairDesc,
      debit: 0,
      credit: fromAmt,
      currency: exchangeForm.fromCurrency,
      exchangeRateToYer: getExchangeRateToBaseYer(exchangeForm.fromCurrency, exchangeRates),
      referenceModule: 'manual',
      createdBy: settings.operatorName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const inEntry: AccountingEntry = {
      id: generateId('ACC'),
      voucherNumber: `EX-IN-${refTag}`,
      date: exchangeForm.date,
      branchId: exchangeForm.branchId,
      voucherType: 'سند قبض',
      accountPartyType: 'صندوق فرع',
      partyId: outEntry.partyId,
      partyName: party,
      description: pairDesc,
      debit: toAmt,
      credit: 0,
      currency: exchangeForm.toCurrency,
      exchangeRateToYer: getExchangeRateToBaseYer(exchangeForm.toCurrency, exchangeRates),
      referenceModule: 'manual',
      createdBy: settings.operatorName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await saveAccountingEntry(outEntry);
    await saveAccountingEntry(inEntry);
    notify(`تم ترحيل قيد المصارفة المزدوج (${outEntry.voucherNumber} / ${inEntry.voucherNumber}) بنجاح`);
    setExchangeModalOpen(false);
  };

  const submitVoucher = async (printAfter: boolean) => {
    if (!form.partyName.trim() || !form.description.trim() || Number(form.amount) <= 0) {
      notify('يرجى إكمال بيانات الطرف والبيان والمبلغ', 'warning');
      return;
    }
    const isDebit = form.voucherType === 'سند قبض' || form.voucherType === 'قيد تسوية';
    const prefix =
      form.voucherType === 'سند قبض'
        ? 'RV'
        : form.voucherType === 'سند صرف'
        ? 'PV'
        : form.voucherType === 'قيد عهدة'
        ? 'CV'
        : 'JV';
    const rate = getExchangeRateToBaseYer(form.currency, exchangeRates);
    const nowIso = new Date().toISOString();
    const resolvedExpenseCategory =
      form.voucherType === 'سند صرف' || form.voucherType === 'قيد عهدة'
        ? form.expenseCategory === 'أخرى' && form.customExpenseCategory.trim()
          ? form.customExpenseCategory.trim()
          : form.expenseCategory
        : undefined;

    const existing = editingEntryId ? accounting.find((a) => a.id === editingEntryId) : undefined;
    const matchedPredefined =
      existing?.expenseCategory && EXPENSE_CATEGORIES.includes(existing.expenseCategory as (typeof EXPENSE_CATEGORIES)[number]);

    const entry: AccountingEntry = {
      ...(existing || {}),
      id: existing?.id || generateId('ACC'),
      voucherNumber:
        existing?.voucherNumber ||
        `${prefix}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
      date: form.date,
      branchId: form.branchId,
      voucherType: form.voucherType,
      expenseCategory: resolvedExpenseCategory,
      accountPartyType: form.accountPartyType,
      partyId: existing?.partyId || `party-${Date.now()}`,
      partyName: form.partyName.trim(),
      description: form.description.trim(),
      debit: isDebit ? Number(form.amount) : 0,
      credit: isDebit ? 0 : Number(form.amount),
      currency: form.currency,
      exchangeRateToYer: rate,
      referenceModule: existing?.referenceModule || 'manual',
      referenceId: existing?.referenceId,
      createdBy: existing?.createdBy || settings.operatorName,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    void matchedPredefined;
    await saveAccountingEntry(entry);
    notify(
      editingEntryId
        ? `تم تعديل ${entry.voucherType} رقم ${entry.voucherNumber}`
        : `تم حفظ ${entry.voucherType} رقم ${entry.voucherNumber}`
    );
    setEditingEntryId(null);
    setVoucherModalOpen(false);
    if (printAfter && canPrint) {
      setPrintRequest({
        kind: 'voucher',
        title: `${entry.voucherType} رقم ${entry.voucherNumber}`,
        recordId: entry.id,
      });
    }
  };

  const openEditVoucher = (entry: AccountingEntry) => {
    setEditingEntryId(entry.id);
    const cat = entry.expenseCategory || EXPENSE_CATEGORIES[0];
    const isPredefined = EXPENSE_CATEGORIES.includes(cat as (typeof EXPENSE_CATEGORIES)[number]);
    setForm({
      date: entry.date,
      branchId: entry.branchId,
      voucherType: entry.voucherType,
      expenseCategory: isPredefined ? cat : 'أخرى',
      customExpenseCategory: isPredefined ? '' : cat,
      accountPartyType: entry.accountPartyType,
      partyName: entry.partyName,
      description: entry.description,
      amount: entry.debit > 0 ? entry.debit : entry.credit,
      currency: entry.currency,
    });
    setVoucherModalOpen(true);
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitVoucher(false);
  };

  const handleExportExcel = async () => {
    try {
      const totalRows: Array<Array<string | number>> = enabledCurrencies
        .filter((cur) => cur === 'YER' || cur === 'YER_NEW' || scopedEntries.some((a) => a.currency === cur))
        .map((cur) => {
          const curEntries = scopedEntries.filter((a) => a.currency === cur);
          const sumDebit = curEntries.reduce((s, a) => s + a.debit, 0);
          const sumCredit = curEntries.reduce((s, a) => s + a.credit, 0);
          return [
            `الإجمالي (${cur})`,
            `عدد السندات: ${curEntries.length}`,
            '',
            '',
            '',
            '',
            '',
            `الصافي: ${sumDebit - sumCredit}`,
            sumDebit,
            sumCredit,
            cur,
            getExchangeRateToBaseYer(cur, exchangeRates),
          ];
        });

      const yerDebit = scopedEntries.reduce((s, a) => s + convertToYer(a.debit, a.currency, exchangeRates), 0);
      const yerCredit = scopedEntries.reduce((s, a) => s + convertToYer(a.credit, a.currency, exchangeRates), 0);
      totalRows.push([
        'الإجمالي الموحد (YER)',
        `إجمالي ${scopedEntries.length} قيد`,
        '',
        '',
        '',
        '',
        '',
        `الصافي المعادل: ${yerDebit - yerCredit}`,
        yerDebit,
        yerCredit,
        'YER',
        1,
      ]);

      await exportTableToExcelRTL(
        'السجلات-والسندات-المحاسبية.xlsx',
        'السندات والقيود',
        ['رقم السند', 'التاريخ', 'الفرع', 'النوع', 'تصنيف المصروف', 'الحساب/الطرف', 'البيان', 'مدين', 'دائن', 'العملة', 'سعر الصرف'],
        scopedEntries.map((a) => [
          a.voucherNumber,
          a.date,
          branches.find((b) => b.id === a.branchId)?.name || '',
          a.voucherType,
          a.expenseCategory || '—',
          a.partyName,
          a.description,
          a.debit,
          a.credit,
          a.currency,
          a.exchangeRateToYer,
        ]),
        {
          totalRows,
          title: 'سجل السندات والقيود المحاسبية',
          subtitle: `تاريخ الإصدار: ${todayISO()} — عدد السجلات: ${scopedEntries.length}`,
          footerNote: settings.printFooterNote,
        }
      );
      notify('تم تصدير السجلات المحاسبية إلى Excel');
    } catch {
      notify('تعذر تصدير ملف Excel', 'error');
    }
  };

  const handleExportStatementExcel = async () => {
    try {
      if (statementMode === 'customer' && customerStatement) {
        const headers = ['التاريخ', 'المصدر', 'المرجع', 'رقم السند', 'الفرع', 'البيان', 'عليه (مدين)', 'له (دائن)', 'العملة', 'الرصيد التراكمي'];
        const rows = customerStatement.transactions.map((t) => [
          t.date,
          t.source,
          t.reference,
          t.voucherNumber || '—',
          t.branchName,
          t.description,
          t.debit,
          t.credit,
          t.currency,
          t.runningBalance,
        ]);
        const totalRows: Array<Array<string | number>> = enabledCurrencies
          .filter((cur) => {
            const c = customerStatement.totalsByCurrency[cur];
            return c.debit !== 0 || c.credit !== 0;
          })
          .map((cur) => {
            const c = customerStatement.totalsByCurrency[cur];
            return [`الإجمالي (${cur})`, `${customerStatement.transactions.filter((r) => r.currency === cur).length} حركة`, '', '', '', '', c.debit, c.credit, cur, c.closingBalance];
          });
        await exportTableToExcelRTL(
          `كشف-حساب-عميل-${customerStatement.customerName}-${todayISO()}.xlsx`,
          'كشف حساب عميل',
          headers,
          rows,
          {
            totalRows,
            title: `كشف حساب العميل: ${customerStatement.customerName}`,
            subtitle: `الهاتف: ${customerStatement.phone || '—'} | الفترة: ${stmtStartDate} ← ${stmtEndDate}`,
            footerNote: settings.printFooterNote,
          }
        );
        notify('تم تصدير كشف حساب العميل إلى Excel');
        return;
      }

      if (statementMode === 'staff' && employeeStatement?.member) {
        const headers = ['التاريخ', 'المصدر', 'المرجع', 'رقم السند', 'الفرع', 'البيان', 'عليه (مدين)', 'له (دائن)', 'العملة', 'الرصيد التراكمي'];
        const rows = employeeStatement.transactions.map((t) => [
          t.date,
          t.source,
          t.reference,
          t.voucherNumber || '—',
          t.branchName,
          t.description,
          t.debit,
          t.credit,
          t.currency,
          t.runningBalance,
        ]);
        const totalRows: Array<Array<string | number>> = enabledCurrencies
          .filter((cur) => {
            const c = employeeStatement.totalsByCurrency[cur];
            return c.debit !== 0 || c.credit !== 0;
          })
          .map((cur) => {
            const c = employeeStatement.totalsByCurrency[cur];
            return [`الإجمالي (${cur})`, `${employeeStatement.transactions.filter((r) => r.currency === cur).length} حركة`, '', '', '', '', c.debit, c.credit, cur, c.closingBalance];
          });
        await exportTableToExcelRTL(
          `كشف-حساب-موظف-${employeeStatement.member.fullName}-${todayISO()}.xlsx`,
          'كشف حساب موظف',
          headers,
          rows,
          {
            totalRows,
            title: `كشف حساب الموظف / السائق: ${employeeStatement.member.fullName} (${employeeStatement.member.employeeCode})`,
            subtitle: `الفرع: ${employeeStatement.branchName} | الفترة: ${stmtStartDate} ← ${stmtEndDate}`,
            footerNote: settings.printFooterNote,
          }
        );
        notify('تم تصدير كشف حساب الموظف إلى Excel');
        return;
      }

      const headers = ['التاريخ', 'رقم السند', 'النوع', 'البيان', 'مدين', 'دائن', 'العملة', 'الرصيد التراكمي'];
      const rows = statementRows.map((row) => [
        row.date,
        row.voucherNumber,
        row.voucherType,
        row.description,
        row.debit,
        row.credit,
        row.currency,
        row.runningBalance,
      ]);
      await exportTableToExcelRTL(
        `كشف-حساب-${selectedPartyName || 'عام'}-${todayISO()}.xlsx`,
        'كشف الحساب',
        headers,
        rows,
        {
          title: `كشف حساب: ${selectedPartyName || 'عام'}`,
          subtitle: `تاريخ التصدير: ${todayISO()}`,
          footerNote: settings.printFooterNote,
        }
      );
      notify('تم تصدير كشف الحساب إلى Excel');
    } catch {
      notify('تعذر تصدير ملف Excel', 'error');
    }
  };

  const handleExportStatementWord = async () => {
    try {
      const r = normalizeExchangeRates(exchangeRates);
      if (statementMode === 'customer' && customerStatement) {
        const stmtTotalRows: Array<Array<string | number>> = enabledCurrencies
          .filter((cur) => {
            const c = customerStatement.totalsByCurrency[cur];
            return c.debit !== 0 || c.credit !== 0;
          })
          .map((cur) => {
            const c = customerStatement.totalsByCurrency[cur];
            const dec = cur === 'YER' || cur === 'YER_NEW' ? 0 : 2;
            return [
              `الإجمالي (${CURRENCY_LABELS[cur].short})`,
              '',
              '',
              '',
              formatNumber(c.debit, dec),
              formatNumber(c.credit, dec),
              cur,
              formatMoney(c.closingBalance, cur),
            ];
          });
        await exportReportToWordRTL(
          `كشف-حساب-عميل-${customerStatement.customerName}.docx`,
          `كشف حساب عميل تفصيلي: ${customerStatement.customerName}`,
          `الهاتف: ${customerStatement.phone || '—'} | الفترة: ${stmtStartDate} ← ${stmtEndDate}`,
          ['التاريخ', 'المصدر / المرجع', 'الفرع', 'البيان', 'عليه (مدين)', 'له (دائن)', 'العملة', 'الرصيد'],
          customerStatement.transactions.map((t) => {
            const dec = t.currency === 'YER' || t.currency === 'YER_NEW' ? 0 : 2;
            return [
              t.date,
              `${t.source} (${t.reference})`,
              t.branchName,
              t.description,
              formatNumber(t.debit, dec),
              formatNumber(t.credit, dec),
              CURRENCY_LABELS[t.currency].short,
              formatMoney(t.runningBalance, t.currency),
            ];
          }),
          undefined,
          {totalRows: stmtTotalRows, footerNote: settings.printFooterNote}
        );
        notify('تم تصدير كشف حساب العميل بصيغة Word');
        return;
      }

      if (statementMode === 'staff' && employeeStatement?.member) {
        const stmtTotalRows: Array<Array<string | number>> = enabledCurrencies
          .filter((cur) => {
            const c = employeeStatement.totalsByCurrency[cur];
            return c.debit !== 0 || c.credit !== 0;
          })
          .map((cur) => {
            const c = employeeStatement.totalsByCurrency[cur];
            const dec = cur === 'YER' || cur === 'YER_NEW' ? 0 : 2;
            return [
              `الإجمالي (${CURRENCY_LABELS[cur].short})`,
              '',
              '',
              '',
              formatNumber(c.debit, dec),
              formatNumber(c.credit, dec),
              cur,
              formatMoney(c.closingBalance, cur),
            ];
          });
        await exportReportToWordRTL(
          `كشف-حساب-موظف-${employeeStatement.member.fullName}.docx`,
          `كشف حساب الموظف/السائق: ${employeeStatement.member.fullName}`,
          `الكود: ${employeeStatement.member.employeeCode} | الفرع: ${employeeStatement.branchName} | الفترة: ${stmtStartDate} ← ${stmtEndDate}`,
          ['التاريخ', 'المصدر / المرجع', 'الفرع', 'البيان', 'عليه (مدين)', 'له (دائن)', 'العملة', 'الرصيد'],
          employeeStatement.transactions.map((t) => {
            const dec = t.currency === 'YER' || t.currency === 'YER_NEW' ? 0 : 2;
            return [
              t.date,
              `${t.source} (${t.reference})`,
              t.branchName,
              t.description,
              formatNumber(t.debit, dec),
              formatNumber(t.credit, dec),
              CURRENCY_LABELS[t.currency].short,
              formatMoney(t.runningBalance, t.currency),
            ];
          }),
          undefined,
          {totalRows: stmtTotalRows, footerNote: settings.printFooterNote}
        );
        notify('تم تصدير كشف حساب الموظف بصيغة Word');
        return;
      }

      const stmtTotalRows: Array<Array<string | number>> = enabledCurrencies
        .filter((cur) => cur === 'YER' || cur === 'YER_NEW' || statementRows.some((row) => row.currency === cur))
        .map((cur) => {
          const rowsCur = statementRows.filter((row) => row.currency === cur);
          const sumDebit = rowsCur.reduce((s, row) => s + row.debit, 0);
          const sumCredit = rowsCur.reduce((s, row) => s + row.credit, 0);
          const dec = cur === 'YER' || cur === 'YER_NEW' ? 0 : 2;
          return [
            `الإجمالي (${CURRENCY_LABELS[cur].short})`,
            `${rowsCur.length} حركة`,
            '',
            '',
            formatNumber(sumDebit, dec),
            formatNumber(sumCredit, dec),
            cur,
            formatMoney(sumDebit - sumCredit, cur),
          ];
        });

      await exportReportToWordRTL(
        `كشف-حساب-${selectedPartyName || 'عام'}.docx`,
        `كشف حساب تفصيلي: ${selectedPartyName || 'جميع الحسابات'}`,
        `تاريخ الكشف: ${todayISO()} — معادل قديم/جديد: 1 قديم = ${r.newPerOldRate} جديد | قديم: 1$=${r.USD} / 1ر.س=${r.SAR} | جديد: 1$=${r.usdNew} / 1ر.س=${r.sarNew}`,
        ['التاريخ', 'رقم السند', 'النوع', 'البيان', 'مدين', 'دائن', 'العملة', 'الرصيد التراكمي'],
        statementRows.map((row) => {
          const dec = row.currency === 'YER' || row.currency === 'YER_NEW' ? 0 : 2;
          return [
            row.date,
            row.voucherNumber,
            row.voucherType,
            row.description,
            formatNumber(row.debit, dec),
            formatNumber(row.credit, dec),
            CURRENCY_LABELS[row.currency].short,
            formatMoney(row.runningBalance, row.currency),
          ];
        }),
        undefined,
        {totalRows: stmtTotalRows, footerNote: settings.printFooterNote}
      );
      notify('تم تصدير كشف الحساب بصيغة Word');
    } catch {
      notify('تعذر تصدير ملف Word', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Exchange Rates Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            النظام المحاسبي وتعدد العملات ({enabledCurrencies.join(' / ')})
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            إدارة سندات القبض والصرف، قيود العهد والتسويات، كشوف الحسابات، وأرصدة الصناديق لكل عملة مفعّلة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="accounting" label="تعليمات المحاسبة" />
          {(enabledCurrencies.includes('YER_NEW') || enabledCurrencies.includes('USD') || enabledCurrencies.includes('SAR')) ? (
            <form onSubmit={handleSaveRates} className="flex flex-wrap items-end gap-2 bg-slate-50 border border-slate-200 rounded-md p-2.5 text-xs">
              {enabledCurrencies.includes('YER_NEW') && (
                <div>
                  <label className="block text-[10px] font-semibold text-[#1D4ED8] mb-0.5">1 قديم = X جديد</label>
                  <input
                    type="number"
                    min={0.1}
                    step="0.01"
                    disabled={!canManageAccounting}
                    value={newPerOldRate}
                    onChange={(e) => setNewPerOldRate(Number(e.target.value))}
                    className="w-20 h-8 rounded border border-blue-300 bg-white px-2 font-mono-num font-bold text-[#1D4ED8] disabled:opacity-70"
                  />
                </div>
              )}
              {enabledCurrencies.includes('USD') && (
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">USD (قديم)</label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    disabled={!canManageAccounting}
                    value={usdRate}
                    onChange={(e) => setUsdRate(Number(e.target.value))}
                    className="w-20 h-8 rounded border border-slate-300 bg-white px-2 font-mono-num font-bold disabled:opacity-70"
                  />
                </div>
              )}
              {enabledCurrencies.includes('USD') && enabledCurrencies.includes('YER_NEW') && (
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">USD (جديد)</label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    disabled={!canManageAccounting}
                    value={usdNewRate}
                    onChange={(e) => setUsdNewRate(Number(e.target.value))}
                    className="w-20 h-8 rounded border border-slate-300 bg-white px-2 font-mono-num font-bold disabled:opacity-70"
                  />
                </div>
              )}
              {enabledCurrencies.includes('SAR') && (
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">SAR (قديم)</label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    disabled={!canManageAccounting}
                    value={sarRate}
                    onChange={(e) => setSarRate(Number(e.target.value))}
                    className="w-20 h-8 rounded border border-slate-300 bg-white px-2 font-mono-num font-bold disabled:opacity-70"
                  />
                </div>
              )}
              {enabledCurrencies.includes('SAR') && enabledCurrencies.includes('YER_NEW') && (
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">SAR (جديد)</label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    disabled={!canManageAccounting}
                    value={sarNewRate}
                    onChange={(e) => setSarNewRate(Number(e.target.value))}
                    className="w-20 h-8 rounded border border-slate-300 bg-white px-2 font-mono-num font-bold disabled:opacity-70"
                  />
                </div>
              )}
              {canManageAccounting && (
                <button
                  type="submit"
                  className="h-8 px-3 rounded bg-[#0F2744] text-white font-semibold inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>اعتماد الصرف</span>
                </button>
              )}
            </form>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs text-slate-700 font-semibold">
              العملة النشطة: الريال اليمني (YER) — لتفعيل الطبعة الجديدة أو العملات الأجنبية توجه للإعدادات
            </div>
          )}
        </div>
      </div>

      {/* Sub-navigation + Actions */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md">
          <button
            onClick={() => setSubTab('vouchers')}
            className={`px-3 py-1.5 rounded text-xs font-semibold ${
              subTab === 'vouchers' ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            السندات والقيود ({scopedEntries.length})
          </button>
          <button
            onClick={() => setSubTab('statements')}
            className={`px-3 py-1.5 rounded text-xs font-semibold ${
              subTab === 'statements' ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            كشوف الحسابات
          </button>
          <button
            onClick={() => setSubTab('balances')}
            className={`px-3 py-1.5 rounded text-xs font-semibold ${
              subTab === 'balances' ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            ميزان حركة الصناديق والذمم
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={expenseCategoryFilter}
            onChange={(e) => setExpenseCategoryFilter(e.target.value)}
            className="h-9 rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold"
          >
            <option value="ALL">كل تصنيفات المصروفات</option>
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          {enabledCurrencies.length > 1 && (
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value)}
              className="h-9 rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold"
            >
              <option value="ALL">جميع العملات المفعّلة</option>
              {enabledCurrencies.map((cur) => (
                <option key={cur} value={cur}>
                  {CURRENCY_LABELS[cur].name} ({cur})
                </option>
              ))}
            </select>
          )}
          {canPrint && (
            <>
              <button
                type="button"
                onClick={() => void handleExportExcel()}
                className="h-9 px-3 rounded border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                تصدير Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'voucher',
                    title: 'نموذج سند قبض / صرف فارغ',
                  })
                }
                className="h-9 px-3 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>نموذج سند فارغ</span>
              </button>
              <button
                type="button"
                disabled={scopedEntries.length === 0}
                onClick={() =>
                  setPrintRequest({
                    kind: 'batch_print',
                    batchPrintType: 'vouchers',
                    title: `طباعة كافة السندات والقيود (${scopedEntries.length})`,
                    recordIds: scopedEntries.map((a) => a.id),
                  })
                }
                className="h-9 px-3 rounded border border-[#0F2744] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كل السندات</span>
              </button>
            </>
          )}
          {canManageAccounting && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="h-9 px-3 rounded border border-[#1D4ED8] bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>استيراد سندات (Excel)</span>
              </button>
              {enabledCurrencies.length > 1 && (
                <button
                  type="button"
                  onClick={handleOpenExchangeModal}
                  className="h-9 px-3 rounded border border-amber-400 bg-amber-50 hover:bg-amber-100 text-[#0F2744] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-amber-700" />
                  <span>مصارفة / تحويل عملة (قديم ↔ جديد)</span>
                </button>
              )}
              <button
                onClick={() => {
                  setEditingEntryId(null);
                  setForm({
                    date: todayISO(),
                    branchId: scope !== 'ALL' ? scope : branches[0]?.id || 'br-mrb-hq',
                    voucherType: 'سند قبض',
                    expenseCategory: EXPENSE_CATEGORIES[0],
                    customExpenseCategory: '',
                    accountPartyType: 'صندوق فرع',
                    partyName: '',
                    description: '',
                    amount: 0,
                    currency: defaultBranchCurrency,
                  });
                  setVoucherModalOpen(true);
                }}
                className="h-9 px-3 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>سند / قيد جديد</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* SubTab 1: Vouchers & Journal Entries */}
      {subTab === 'vouchers' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>رقم السند</th>
                  <th>التاريخ</th>
                  <th>الفرع</th>
                  <th>نوع السند</th>
                  <th>تصنيف المصروف</th>
                  <th>الحساب / الطرف</th>
                  <th>البيان</th>
                  <th>مدين (+)</th>
                  <th>دائن (−)</th>
                  <th>العملة / الصرف</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {scopedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="text-center py-8 text-slate-500">
                      لا توجد قيود أو سندات مسجلة في هذا النطاق.
                    </td>
                  </tr>
                ) : (
                  scopedEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="font-mono-num font-bold text-[#0F2744]">{entry.voucherNumber}</td>
                      <td className="font-mono-num">{entry.date}</td>
                      <td className="text-xs">
                        {branches.find((b) => b.id === entry.branchId)?.name || entry.branchId}
                      </td>
                      <td>
                        <StatusTag label={entry.voucherType} />
                      </td>
                      <td className="text-xs">
                        {entry.expenseCategory ? (
                          <StatusTag label={entry.expenseCategory} tone="amber" />
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td>
                        <div className="font-semibold">{entry.partyName}</div>
                        <div className="text-[11px] text-slate-500">{entry.accountPartyType}</div>
                      </td>
                      <td className="max-w-xs">{entry.description}</td>
                      <td className="font-mono-num font-bold text-[#1D4ED8]">
                        {entry.debit > 0 ? formatMoney(entry.debit, entry.currency) : '—'}
                      </td>
                      <td className="font-mono-num font-bold text-red-700">
                        {entry.credit > 0 ? formatMoney(entry.credit, entry.currency) : '—'}
                      </td>
                      <td className="font-mono-num text-xs">
                        <span className="font-bold">{CURRENCY_LABELS[entry.currency]?.short || entry.currency}</span>
                        {entry.currency !== 'YER' && (
                          <span className="text-slate-500"> ({Number(entry.exchangeRateToYer || 1).toFixed(entry.currency === 'YER_NEW' ? 4 : 0)})</span>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center gap-1">
                          {canPrint && (
                            <button
                              onClick={() =>
                                setPrintRequest({
                                  kind: 'voucher',
                                  title: `${entry.voucherType} رقم ${entry.voucherNumber}`,
                                  recordId: entry.id,
                                })
                              }
                              title="طباعة السند"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-[#0F2744]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManageAccounting && (
                            <button
                              type="button"
                              onClick={() => openEditVoucher(entry)}
                              title="تعديل بيانات السند"
                              className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => void deleteAccountingEntry(entry.id)}
                              title="حذف السند"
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
              {scopedEntries.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={7}>إجمالي السندات والقيود المعروضة ({scopedEntries.length} سجل)</td>
                    <td className="font-mono-num text-[#1D4ED8]">
                      {enabledCurrencies
                        .map((cur) => {
                          const d = scopedEntries.filter((a) => a.currency === cur).reduce((s, a) => s + a.debit, 0);
                          return d > 0 ? formatMoney(d, cur) : null;
                        })
                        .filter(Boolean)
                        .join(' | ') || '0'}
                    </td>
                    <td className="font-mono-num text-red-700">
                      {enabledCurrencies
                        .map((cur) => {
                          const c = scopedEntries.filter((a) => a.currency === cur).reduce((s, a) => s + a.credit, 0);
                          return c > 0 ? formatMoney(c, cur) : null;
                        })
                        .filter(Boolean)
                        .join(' | ') || '0'}
                    </td>
                    <td colSpan={2} className="font-mono-num">
                      {enabledCurrencies
                        .map((cur) => {
                          const net = scopedEntries
                            .filter((a) => a.currency === cur)
                            .reduce((s, a) => s + (a.debit - a.credit), 0);
                          return net !== 0 ? `صافي ${cur}: ${formatMoney(net, cur)}` : null;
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
      )}

      {/* SubTab 2: Comprehensive Account Statements (Customers, Staff/Drivers, General Accounts) */}
      {subTab === 'statements' && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          {/* Statement Mode Switcher + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-md">
              <button
                type="button"
                onClick={() => setStatementMode('customer')}
                className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 ${
                  statementMode === 'customer' ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>كشف حساب عميل ({customerDirectory.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatementMode('staff')}
                className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 ${
                  statementMode === 'staff' ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>كشف حساب موظف / سائق ({scopedStaffOptions.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatementMode('party')}
                className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 ${
                  statementMode === 'party' ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>الحسابات والصناديق العامة ({distinctParties.length})</span>
              </button>
            </div>

            {canPrint && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportStatementExcel()}
                  className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportStatementWord()}
                  className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Word
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPrintRequest({
                      kind: 'blank_form',
                      blankFormType: 'account_statement',
                      title: 'نموذج كشف حساب عميل / موظف فارغ للطباعة',
                    })
                  }
                  className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>نموذج كشف فارغ</span>
                </button>
                <button
                  type="button"
                  disabled={
                    (statementMode === 'customer' && !customerStatement) ||
                    (statementMode === 'staff' && !employeeStatement?.member) ||
                    (statementMode === 'party' && !selectedPartyName)
                  }
                  onClick={() => {
                    if (statementMode === 'customer' && customerStatement) {
                      setPrintRequest({
                        kind: 'account_statement',
                        statementMode: 'customer',
                        title: `كشف حساب العميل — ${customerStatement.customerName}`,
                        customerKey: customerStatement.customerKey,
                        startDate: stmtStartDate,
                        endDate: stmtEndDate,
                        branchScopeId: scope,
                        currencyScope: currencyFilter as 'ALL' | CurrencyCode,
                      });
                    } else if (statementMode === 'staff' && employeeStatement?.member) {
                      setPrintRequest({
                        kind: 'account_statement',
                        statementMode: 'staff',
                        title: `كشف حساب الموظف / السائق — ${employeeStatement.member.fullName}`,
                        selectedStaffId: employeeStatement.member.id,
                        startDate: stmtStartDate,
                        endDate: stmtEndDate,
                        branchScopeId: scope,
                        currencyScope: currencyFilter as 'ALL' | CurrencyCode,
                      });
                    } else {
                      setPrintRequest({
                        kind: 'account_statement',
                        statementMode: 'party',
                        title: `كشف حساب — ${selectedPartyName}`,
                        partyName: selectedPartyName,
                      });
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-[#0F2744] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة كشف الحساب</span>
                </button>
              </div>
            )}
          </div>

          {/* Selection & Date Range Controls */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
            {statementMode !== 'party' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {statementMode === 'customer' ? 'بحث بالاسم أو الهاتف' : 'بحث بالاسم أو الكود'}
                </label>
                <input
                  type="text"
                  value={statementSearch}
                  onChange={(e) => setStatementSearch(e.target.value)}
                  placeholder="ابحث..."
                  className="w-full h-9 rounded border border-slate-300 bg-white px-2.5"
                />
              </div>
            )}

            <div className={statementMode === 'party' ? 'md:col-span-2' : 'md:col-span-1'}>
              <label className="block font-semibold text-slate-700 mb-1">
                {statementMode === 'customer'
                  ? 'اختر العميل'
                  : statementMode === 'staff'
                  ? 'اختر الموظف / السائق'
                  : 'اختر الحساب / الطرف'}
              </label>
              {statementMode === 'customer' ? (
                <select
                  value={effectiveCustomerKey}
                  onChange={(e) => setSelectedCustomerKey(e.target.value)}
                  className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-semibold"
                >
                  {filteredCustomerDirectory.length === 0 ? (
                    <option value="">لا يوجد عملاء مطابقون</option>
                  ) : (
                    filteredCustomerDirectory.map((c) => (
                      <option key={c.customerKey} value={c.customerKey}>
                        {c.customerName} {c.phone ? `(${c.phone})` : ''} · {c.ticketsCount} تذكرة / {c.parcelsAsSenderCount + c.parcelsAsReceiverCount} طرد
                      </option>
                    ))
                  )}
                </select>
              ) : statementMode === 'staff' ? (
                <select
                  value={effectiveStaffId}
                  onChange={(e) => setSelectedStaffStmtId(e.target.value)}
                  className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-semibold"
                >
                  {scopedStaffOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} — {s.employeeCode} ({s.category})
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={selectedPartyName}
                  onChange={(e) => setPartyFilter(e.target.value)}
                  className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-semibold"
                >
                  {distinctParties.length === 0 ? (
                    <option value="">لا توجد حسابات مسجلة بعد</option>
                  ) : (
                    distinctParties.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name} ({p.type})
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">من تاريخ</label>
              <input
                type="date"
                value={stmtStartDate}
                onChange={(e) => setStmtStartDate(e.target.value)}
                disabled={statementMode === 'party'}
                className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-mono-num disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">إلى تاريخ</label>
              <input
                type="date"
                value={stmtEndDate}
                onChange={(e) => setStmtEndDate(e.target.value)}
                disabled={statementMode === 'party'}
                className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 font-mono-num disabled:bg-slate-100"
              />
            </div>
          </div>

          {/* MODE 1: CUSTOMER ACCOUNT STATEMENT */}
          {statementMode === 'customer' && (
            <>
              {customerStatement && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {enabledCurrencies
                    .filter(
                      (cur) =>
                        cur === 'YER_NEW' ||
                        customerStatement.totalsByCurrency[cur].debit !== 0 ||
                        customerStatement.totalsByCurrency[cur].credit !== 0
                    )
                    .map((cur) => {
                      const tot = customerStatement.totalsByCurrency[cur];
                      return (
                        <div key={cur} className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                          <div className="font-bold text-[#0F2744] flex items-center justify-between">
                            <span>ملخص {CURRENCY_LABELS[cur].short}</span>
                            <span className="font-mono-num text-[11px] text-slate-500">
                              {tot.ticketsCount} تذكرة · {tot.parcelsCount} طرد
                            </span>
                          </div>
                          <div className="flex justify-between font-mono-num">
                            <span className="text-slate-600">عليه (إجمالي الفواتير):</span>
                            <span className="font-bold">{formatMoney(tot.debit, cur)}</span>
                          </div>
                          <div className="flex justify-between font-mono-num">
                            <span className="text-slate-600">له (مدفوع + خصومات):</span>
                            <span className="font-bold text-[#1D4ED8]">{formatMoney(tot.credit, cur)}</span>
                          </div>
                          <div className="flex justify-between font-mono-num border-t border-slate-200 pt-1">
                            <span className="font-bold">الرصيد المتبقي:</span>
                            <span className={`font-bold ${tot.closingBalance > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>
                              {formatMoney(tot.closingBalance, cur)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>المصدر</th>
                      <th>المرجع / السند</th>
                      <th>الفرع</th>
                      <th>البيان التفصيلي</th>
                      <th>عليه (مدين)</th>
                      <th>له (دائن)</th>
                      <th>العملة</th>
                      <th>الرصيد التراكمي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!customerStatement || customerStatement.transactions.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="text-center py-8 text-slate-500">
                          لا توجد حركات تذاكر أو طرود أو سندات مسجلة لهذا العميل في الفترة المحددة.
                        </td>
                      </tr>
                    ) : (
                      customerStatement.transactions.map((t) => (
                        <tr key={t.id}>
                          <td className="font-mono-num">{t.date}</td>
                          <td>
                            <StatusTag
                              label={t.source}
                              tone={
                                t.source.includes('خصم')
                                  ? 'blue'
                                  : t.source.includes('تحصيل')
                                  ? 'navy'
                                  : 'amber'
                              }
                            />
                          </td>
                          <td className="font-mono-num">
                            <div className="font-bold text-[#0F2744]">{t.reference}</div>
                            {t.voucherNumber && <div className="text-[10px] text-[#1D4ED8]">{t.voucherNumber}</div>}
                          </td>
                          <td className="text-xs">{t.branchName}</td>
                          <td className="text-xs">{t.description}</td>
                          <td className="font-mono-num text-red-700 font-semibold">
                            {t.debit > 0 ? formatMoney(t.debit, t.currency) : '—'}
                          </td>
                          <td className="font-mono-num text-[#1D4ED8] font-semibold">
                            {t.credit > 0 ? formatMoney(t.credit, t.currency) : '—'}
                          </td>
                          <td className="font-mono-num font-bold">{t.currency}</td>
                          <td className="font-mono-num font-bold text-[#0F2744]">
                            {formatMoney(t.runningBalance, t.currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* MODE 2: EMPLOYEE / DRIVER ACCOUNT STATEMENT */}
          {statementMode === 'staff' && (
            <>
              {employeeStatement?.member && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {enabledCurrencies
                    .filter(
                      (cur) =>
                        cur === employeeStatement.member?.currency ||
                        employeeStatement.totalsByCurrency[cur].debit !== 0 ||
                        employeeStatement.totalsByCurrency[cur].credit !== 0
                    )
                    .map((cur) => {
                      const tot = employeeStatement.totalsByCurrency[cur];
                      return (
                        <div key={cur} className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                          <div className="font-bold text-[#0F2744] flex items-center justify-between">
                            <span>ملخص {CURRENCY_LABELS[cur].short}</span>
                            <span className="font-mono-num text-[11px] text-slate-500">
                              {employeeStatement.member?.employeeCode}
                            </span>
                          </div>
                          <div className="flex justify-between font-mono-num">
                            <span className="text-slate-600">له (مستحقات ومكافآت):</span>
                            <span className="font-bold text-[#1D4ED8]">{formatMoney(tot.credit, cur)}</span>
                          </div>
                          <div className="flex justify-between font-mono-num">
                            <span className="text-slate-600">عليه (مصروف/عهد/خصم):</span>
                            <span className="font-bold text-red-700">{formatMoney(tot.debit, cur)}</span>
                          </div>
                          <div className="flex justify-between font-mono-num border-t border-slate-200 pt-1">
                            <span className="font-bold">صافي الرصيد:</span>
                            <span className={`font-bold ${tot.closingBalance >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                              {formatMoney(tot.closingBalance, cur)}{' '}
                              {tot.closingBalance > 0 ? '(له)' : tot.closingBalance < 0 ? '(عليه)' : ''}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>المصدر</th>
                      <th>المرجع / السند</th>
                      <th>الفرع</th>
                      <th>البيان التفصيلي</th>
                      <th>عليه (مدين)</th>
                      <th>له (دائن)</th>
                      <th>العملة</th>
                      <th>الرصيد التراكمي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!employeeStatement || employeeStatement.transactions.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="text-center py-8 text-slate-500">
                          لا توجد حركات رواتب أو مكافآت أو عهد أو مخالفات مسجلة لهذا الموظف في الفترة المحددة.
                        </td>
                      </tr>
                    ) : (
                      employeeStatement.transactions.map((t) => (
                        <tr key={t.id}>
                          <td className="font-mono-num">{t.date}</td>
                          <td>
                            <StatusTag label={t.source} />
                          </td>
                          <td className="font-mono-num">
                            <div className="font-bold text-[#0F2744]">{t.reference}</div>
                            {t.voucherNumber && <div className="text-[10px] text-[#1D4ED8]">{t.voucherNumber}</div>}
                          </td>
                          <td className="text-xs">{t.branchName}</td>
                          <td className="text-xs">{t.description}</td>
                          <td className="font-mono-num text-red-700 font-semibold">
                            {t.debit > 0 ? formatMoney(t.debit, t.currency) : '—'}
                          </td>
                          <td className="font-mono-num text-[#1D4ED8] font-semibold">
                            {t.credit > 0 ? formatMoney(t.credit, t.currency) : '—'}
                          </td>
                          <td className="font-mono-num font-bold">{t.currency}</td>
                          <td className="font-mono-num font-bold text-[#0F2744]">
                            {formatMoney(t.runningBalance, t.currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* MODE 3: GENERAL ACCOUNTING PARTY STATEMENT */}
          {statementMode === 'party' && (
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>رقم السند</th>
                    <th>نوع القيد</th>
                    <th>البيان</th>
                    <th>مدين</th>
                    <th>دائن</th>
                    <th>العملة</th>
                    <th>الرصيد التراكمي للعملة</th>
                  </tr>
                </thead>
                <tbody>
                  {statementRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-8 text-slate-500">
                        لا توجد حركات مسجلة لهذا الحساب.
                      </td>
                    </tr>
                  ) : (
                    statementRows.map((row) => (
                      <tr key={row.id}>
                        <td className="font-mono-num">{row.date}</td>
                        <td className="font-mono-num font-semibold">{row.voucherNumber}</td>
                        <td>
                          <StatusTag label={row.voucherType} />
                        </td>
                        <td>{row.description}</td>
                        <td className="font-mono-num text-[#1D4ED8] font-semibold">
                          {row.debit > 0 ? formatMoney(row.debit, row.currency) : '—'}
                        </td>
                        <td className="font-mono-num text-red-700 font-semibold">
                          {row.credit > 0 ? formatMoney(row.credit, row.currency) : '—'}
                        </td>
                        <td className="font-mono-num font-bold">{row.currency}</td>
                        <td className="font-mono-num font-bold text-[#0F2744]">
                          {formatMoney(row.runningBalance, row.currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {statementRows.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={4}>إجمالي كشف الحساب ({statementRows.length} حركة)</td>
                      <td className="font-mono-num text-[#1D4ED8]">
                        {enabledCurrencies
                          .map((cur) => {
                            const d = statementRows.filter((r) => r.currency === cur).reduce((s, r) => s + r.debit, 0);
                            return d > 0 ? formatMoney(d, cur) : null;
                          })
                          .filter(Boolean)
                          .join(' | ') || '0'}
                      </td>
                      <td className="font-mono-num text-red-700">
                        {enabledCurrencies
                          .map((cur) => {
                            const c = statementRows.filter((r) => r.currency === cur).reduce((s, r) => s + r.credit, 0);
                            return c > 0 ? formatMoney(c, cur) : null;
                          })
                          .filter(Boolean)
                          .join(' | ') || '0'}
                      </td>
                      <td colSpan={2} className="font-mono-num">
                        {enabledCurrencies
                          .map((cur) => {
                            const rowsCur = statementRows.filter((r) => r.currency === cur);
                            if (rowsCur.length === 0) return null;
                            const net = rowsCur.reduce((s, r) => s + (r.debit - r.credit), 0);
                            return formatMoney(net, cur);
                          })
                          .filter(Boolean)
                          .join(' | ') || '0'}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      )}

      {/* SubTab 3: Multi-Currency Trial Balance Summary */}
      {subTab === 'balances' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#0F2744]" />
            <h2 className="font-display font-bold text-base text-[#0F2744]">
              ملخص حركة الصناديق والذمم (ميزان أرصدة مستقل لكل عملة)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>الحساب / الطرف</th>
                  <th>التصنيف</th>
                  {enabledCurrencies.map((cur) => (
                    <th key={cur}>صافي الرصيد ({CURRENCY_LABELS[cur].short})</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {partyBalances.length === 0 ? (
                  <tr>
                    <td colSpan={2 + enabledCurrencies.length} className="text-center py-8 text-slate-500">
                      لا توجد أرصدة حسابات أو سندات مسجلة حتى الآن.
                    </td>
                  </tr>
                ) : (
                  partyBalances.map((row) => (
                    <tr key={row.partyName}>
                      <td className="font-bold text-[#0F2744]">{row.partyName}</td>
                      <td className="text-xs text-slate-600">{row.partyType}</td>
                      {enabledCurrencies.map((cur) => {
                        const net = row.totals[cur].net;
                        return (
                          <td
                            key={cur}
                            className={`font-mono-num font-bold ${
                              net < 0 ? 'text-red-700' : net > 0 ? 'text-[#1D4ED8]' : 'text-slate-400'
                            }`}
                          >
                            {net === 0 ? '—' : formatMoney(net, cur)}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
              {partyBalances.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2}>إجمالي أرصدة الصناديق والذمم ({partyBalances.length} حساب)</td>
                    {enabledCurrencies.map((cur) => {
                      const net = partyBalances.reduce((s, r) => s + r.totals[cur].net, 0);
                      return (
                        <td
                          key={cur}
                          className={`font-mono-num ${
                            net < 0 ? 'text-red-700' : net > 0 ? 'text-[#1D4ED8]' : ''
                          }`}
                        >
                          {formatMoney(net, cur)}
                        </td>
                      );
                    })}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* New Voucher Modal */}
      {voucherModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateVoucher}
            className="bg-white border border-slate-300 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  {editingEntryId ? 'تعديل بيانات السند / القيد المحاسبي' : 'إصدار سند قبض / صرف / قيد محاسبي'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="voucher_modal" label="تعليمات" variant="dark" />
                <button type="button" onClick={() => setVoucherModalOpen(false)} className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">نوع السند / القيد</label>
                <select
                  value={form.voucherType}
                  onChange={(e) => setForm({...form, voucherType: e.target.value as VoucherType})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  <option value="سند قبض">سند قبض (+)</option>
                  <option value="سند صرف">سند صرف (−)</option>
                  <option value="قيد عهدة">قيد عهدة (−)</option>
                  <option value="قيد تسوية">قيد تسوية (+)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">التاريخ</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({...form, date: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الفرع</label>
                <select
                  value={form.branchId}
                  onChange={(e) => setForm({...form, branchId: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">تصنيف الحساب</label>
                <select
                  value={form.accountPartyType}
                  onChange={(e) => setForm({...form, accountPartyType: e.target.value as AccountPartyType})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  <option value="صندوق فرع">صندوق فرع</option>
                  <option value="سائق">سائق</option>
                  <option value="عميل/مرسل">عميل/مرسل</option>
                  <option value="مصروفات تشغيلية">مصروفات تشغيلية</option>
                  <option value="إيرادات تشغيلية">إيرادات تشغيلية</option>
                </select>
              </div>
              {(form.voucherType === 'سند صرف' || form.voucherType === 'قيد عهدة') && (
                <div className="sm:col-span-2 bg-amber-50/70 border border-amber-200 rounded-md p-2.5 space-y-2">
                  <label className="block font-semibold text-[#0F2744]">تصنيف المصروف للسند</label>
                  <select
                    value={form.expenseCategory}
                    onChange={(e) => setForm({...form, expenseCategory: e.target.value})}
                    className="w-full h-9 rounded border border-amber-300 bg-white px-2.5 font-semibold"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  {form.expenseCategory === 'أخرى' && (
                    <input
                      type="text"
                      value={form.customExpenseCategory}
                      onChange={(e) => setForm({...form, customExpenseCategory: e.target.value})}
                      placeholder="اكتب تصنيف المصروف المخصص..."
                      className="w-full h-8 rounded border border-amber-300 bg-white px-2.5"
                    />
                  )}
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">اسم الحساب / الطرف</label>
                <input
                  type="text"
                  required
                  value={form.partyName}
                  onChange={(e) => setForm({...form, partyName: e.target.value})}
                  placeholder="مثال: صندوق فرع مأرب / الإدارة العامة / اسم السائق / العميل"
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">البيان التفصيلي</label>
                <input
                  type="text"
                  required
                  value={form.description}
                  onChange={(e) => setForm({...form, description: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">المبلغ</label>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  required
                  value={form.amount}
                  onChange={(e) => setForm({...form, amount: Number(e.target.value)})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">العملة</label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({...form, currency: e.target.value as CurrencyCode})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {enabledCurrencies.map((cur) => (
                    <option key={cur} value={cur}>
                      {CURRENCY_LABELS[cur].name} ({cur})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setVoucherModalOpen(false)}
                className="px-4 py-2 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
              >
                اعتماد وحفظ السند
              </button>
              {canPrint && (
                <button
                  type="button"
                  onClick={() => void submitVoucher(true)}
                  className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>حفظ وطباعة السند</span>
                </button>
              )}
            </div>
            </div>
          </form>
        </div>
      )}

      {/* Inter-Currency Exchange / Clearing Modal */}
      {exchangeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handlePostExchangeVoucher}
            className="bg-white border border-slate-300 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-amber-300" />
                <h3 className="font-display font-bold text-base">
                  قيد مصارفة وتحويل بين العملات والطبعات (قديم ↔ جديد)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setExchangeModalOpen(false)}
                className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="bg-amber-50 border border-amber-200 rounded-md p-2.5 text-amber-950 leading-relaxed">
                يُصدر هذا الإجراء قيدين مرتبطين تلقائياً: <strong>سند صرف</strong> من العملة المسلّمة +{' '}
                <strong>سند قبض</strong> بالعملة المستلمة، للحفاظ على دقة صندوق كل عملة ومنع خلط طبعة عدن مع طبعة صنعاء.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">الفرع</label>
                  <select
                    value={exchangeForm.branchId}
                    onChange={(e) => {
                      const br = branches.find((b) => b.id === e.target.value);
                      setExchangeForm({
                        ...exchangeForm,
                        branchId: e.target.value,
                        partyName: br?.name || exchangeForm.partyName,
                      });
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={exchangeForm.date}
                    onChange={(e) => setExchangeForm({...exchangeForm, date: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">صرف من عملة</label>
                  <select
                    value={exchangeForm.fromCurrency}
                    onChange={(e) => {
                      const nextFrom = e.target.value as CurrencyCode;
                      const nextTo =
                        nextFrom === exchangeForm.toCurrency
                          ? enabledCurrencies.find((c) => c !== nextFrom) || 'YER'
                          : exchangeForm.toCurrency;
                      setExchangeForm({
                        ...exchangeForm,
                        fromCurrency: nextFrom,
                        toCurrency: nextTo,
                        toAmount: computeConvertedExchangeAmount(exchangeForm.fromAmount, nextFrom, nextTo),
                      });
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {enabledCurrencies.map((cur) => (
                      <option key={cur} value={cur}>
                        {CURRENCY_LABELS[cur].name} ({cur})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">المبلغ المصروف</label>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    required
                    value={exchangeForm.fromAmount || ''}
                    onChange={(e) => {
                      const amt = Number(e.target.value) || 0;
                      setExchangeForm({
                        ...exchangeForm,
                        fromAmount: amt,
                        toAmount: computeConvertedExchangeAmount(amt, exchangeForm.fromCurrency, exchangeForm.toCurrency),
                      });
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">قبض إلى عملة</label>
                  <select
                    value={exchangeForm.toCurrency}
                    onChange={(e) => {
                      const nextTo = e.target.value as CurrencyCode;
                      setExchangeForm({
                        ...exchangeForm,
                        toCurrency: nextTo,
                        toAmount: computeConvertedExchangeAmount(exchangeForm.fromAmount, exchangeForm.fromCurrency, nextTo),
                      });
                    }}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  >
                    {enabledCurrencies.map((cur) => (
                      <option key={cur} value={cur}>
                        {CURRENCY_LABELS[cur].name} ({cur})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    المبلغ المستلم (قابل للتعديل وفق سعر الصراف)
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    required
                    value={exchangeForm.toAmount || ''}
                    onChange={(e) => setExchangeForm({...exchangeForm, toAmount: Number(e.target.value) || 0})}
                    className="w-full h-9 rounded border border-blue-300 bg-blue-50/40 px-2.5 font-mono-num font-bold text-[#0F2744]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">حساب / صندوق المقاصة</label>
                  <input
                    type="text"
                    required
                    value={exchangeForm.partyName}
                    onChange={(e) => setExchangeForm({...exchangeForm, partyName: e.target.value})}
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">ملاحظة أو مرجع الصراف (اختياري)</label>
                  <input
                    type="text"
                    value={exchangeForm.note}
                    onChange={(e) => setExchangeForm({...exchangeForm, note: e.target.value})}
                    placeholder="مثال: مصارفة لدى النجم / الكريمي بسعر 3.05"
                    className="w-full h-9 rounded border border-slate-300 px-2.5"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setExchangeModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold"
                >
                  ترحيل قيد المصارفة المزدوج
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Excel Import Modal */}
      <ExcelImportModal<AccountingEntry>
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        title="استيراد السندات والقيود المحاسبية من Excel"
        subtitle="ارفع ملف سندات القبض والصرف والقيود المحاسبية من الكمبيوتر لاعتمادها في الدفتر مباشرة"
        templateFilename="نموذج-استيراد-السندات-المحاسبية.xlsx"
        templateSheetName="السندات والقيود"
        columns={[
          {key: 'voucherNumber', label: 'رقم السند', aliases: ['رقم القيد', 'voucher'], example: 'RV-2026-4001'},
          {key: 'date', label: 'التاريخ', aliases: ['تاريخ السند', 'date'], example: todayISO()},
          {key: 'branch', label: 'الفرع', aliases: ['اسم الفرع', 'branch'], required: true, example: branches[0]?.name || 'مأرب'},
          {key: 'voucherType', label: 'نوع السند', aliases: ['النوع', 'voucher type'], example: 'سند قبض'},
          {key: 'expenseCategory', label: 'تصنيف المصروف', aliases: ['بند المصروف', 'تصنيف السند'], example: 'وقود وديزل'},
          {key: 'accountPartyType', label: 'تصنيف الحساب', aliases: ['نوع الحساب', 'التصنيف', 'party type'], example: 'صندوق فرع'},
          {key: 'partyName', label: 'اسم الحساب / الطرف', aliases: ['الطرف', 'الحساب', 'party'], required: true, example: branches[0]?.name || 'صندوق فرع مأرب'},
          {key: 'description', label: 'البيان', aliases: ['الوصف', 'التفاصيل', 'description'], required: true, example: 'توريد نقدي وارد من مبيعات الفرع'},
          {key: 'debit', label: 'مدين', aliases: ['المدين', 'debit'], example: 150000},
          {key: 'credit', label: 'دائن', aliases: ['الدائن', 'credit'], example: 0},
          {key: 'currency', label: 'العملة', aliases: ['currency'], example: settings.defaultCurrency || 'YER_NEW'},
        ] satisfies ExcelColumnDef[]}
        previewHeaders={['رقم السند', 'التاريخ', 'النوع', 'الطرف', 'مدين', 'دائن', 'العملة']}
        renderPreviewCells={(a) => [
          a.voucherNumber,
          a.date,
          a.voucherType,
          a.partyName,
          formatMoney(a.debit, a.currency),
          formatMoney(a.credit, a.currency),
          a.currency,
        ]}
        parseRow={(cells, rowIndex) => {
          const errors: string[] = [];
          const partyName = normalizeExcelString(cells.partyName);
          const description = normalizeExcelString(cells.description);
          const debit = Math.max(0, parseExcelNumber(cells.debit, 0));
          const credit = Math.max(0, parseExcelNumber(cells.credit, 0));
          if (!partyName) errors.push('اسم الحساب / الطرف مطلوب');
          if (!description) errors.push('البيان مطلوب');
          if (debit <= 0 && credit <= 0) errors.push('يجب إدخال قيمة أكبر من صفر في عمود مدين أو دائن');
          if (errors.length > 0) return {errors};

          const br = resolveBranchByInput(cells.branch, branches, scope);
          const rawVType = normalizeExcelString(cells.voucherType) as VoucherType;
          const voucherType: VoucherType = (['سند قبض', 'سند صرف', 'قيد عهدة', 'قيد تسوية'] as VoucherType[]).includes(
            rawVType
          )
            ? rawVType
            : debit > 0
            ? 'سند قبض'
            : 'سند صرف';

          const rawPType = normalizeExcelString(cells.accountPartyType) as AccountPartyType;
          const allowedPTypes: AccountPartyType[] = [
            'صندوق فرع',
            'سائق',
            'موظف',
            'عميل/مرسل',
            'مصروفات تشغيلية',
            'إيرادات تشغيلية',
          ];
          const accountPartyType: AccountPartyType = allowedPTypes.includes(rawPType)
            ? rawPType
            : 'صندوق فرع';

          const cur = parseCurrencyCode(cells.currency, defaultBranchCurrency, enabledCurrencies);
          const rate = getExchangeRateToBaseYer(cur, exchangeRates);
          const nowIso = new Date().toISOString();

          return {
            errors: [],
            record: {
              id: generateId('ACC'),
              voucherNumber:
                normalizeExcelString(cells.voucherNumber) ||
                `JV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}-${rowIndex}`,
              date: parseExcelDateISO(cells.date),
              branchId: br?.id || branches[0]?.id || 'br-mrb-hq',
              voucherType,
              expenseCategory: normalizeExcelString(cells.expenseCategory) || undefined,
              accountPartyType,
              partyId: `party-imp-${rowIndex}-${Date.now()}`,
              partyName,
              description,
              debit,
              credit,
              currency: cur,
              exchangeRateToYer: rate,
              referenceModule: 'manual',
              createdBy: settings.operatorName,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          };
        }}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveAccountingEntry(rec);
          }
          notify(`تم استيراد وترحيل ${records.length} سند / قيد محاسبي بنجاح من Excel`);
        }}
      />
    </div>
  );
};
