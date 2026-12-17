import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  Building2,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Edit3,
  FileDown,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Ticket,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {useErp} from '../context/ErpContext';
import {normalizeSyncBaseUrl} from '../db/indexedDb';
import {usePWAInstall, usePWAUpdate} from '../hooks/usePWA';
import type {Branch, BranchType, CurrencyCode} from '../types/erp';
import {
  normalizeExcelString,
  normalizeHeaderText,
  parseCurrencyCode,
  type ExcelColumnDef,
} from '../utils/excelImporter';
import {downloadJsonFile, exportTableToExcelRTL} from '../utils/exporters';
import {downloadPortableAppLauncher, resolvePublicShareUrl, shareAppViaSystem} from '../utils/appShare';
import {CURRENCY_LABELS, DEFAULT_APPROVED_BANKS, formatDateTimeAr, generateId, normalizeExchangeRates, todayISO} from '../utils/formatters';
import {ExcelImportModal} from './ExcelImportModal';
import {NumericInput} from './NumericInput';
import {PWAInstallButton} from './PWAInstallControl';
import {StatusTag} from './StatusBadge';
import {StepHelpButton} from './StepHelp';

const BRANCH_IMPORT_COLUMNS: ExcelColumnDef[] = [
  {key: 'code', label: 'الكود التعريفي', aliases: ['الكود', 'code'], example: 'PT-MRB-09'},
  {key: 'name', label: 'الاسم الرسمي', aliases: ['اسم الفرع', 'الفرع', 'name'], required: true, example: 'نقطة العبر للاستلام'},
  {key: 'type', label: 'النوع', aliases: ['type'], example: 'نقطة استلام'},
  {key: 'city', label: 'المدينة', aliases: ['المحافظة', 'city'], required: true, example: 'مأرب'},
  {key: 'defaultCurrency', label: 'العملة الافتراضية', aliases: ['العملة', 'currency'], example: 'YER_NEW'},
  {key: 'managerName', label: 'المسؤول المباشر', aliases: ['المسؤول', 'المدير'], example: 'ناصر مثنى'},
  {key: 'phone', label: 'الهاتف', aliases: ['رقم الهاتف', 'الجوال', 'phone'], example: '777456123'},
  {key: 'address', label: 'العنوان', aliases: ['الموقع', 'address'], example: 'منفذ العبر — الشارع العام'},
  {key: 'isActive', label: 'الحالة', aliases: ['الحالة التشغيلية'], example: 'نشط'},
];

export const BranchesView: React.FC = () => {
  const {branches, enabledCurrencies, settings, hasPermission, saveBranch, toggleBranchPointClosed, deleteBranch, setPrintRequest, notify} = useErp();
  const canManageBranches = hasPermission('manage_branches');
  const canDelete = hasPermission('delete_records');
  const canPrint = hasPermission('export_print');
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    city: 'مأرب',
    type: 'pickup_point' as BranchType,
    defaultCurrency: (settings.defaultCurrency || 'YER_NEW') as CurrencyCode,
    phone: '',
    managerName: '',
    address: '',
    isActive: true,
    isPointClosed: false,
    closedReason: '',
  });

  const openNew = () => {
    setEditingId(null);
    setForm({
      code: `PT-${branches.length + 1}`,
      name: '',
      city: 'مأرب',
      type: 'pickup_point',
      defaultCurrency: settings.defaultCurrency || 'YER_NEW',
      phone: '',
      managerName: '',
      address: '',
      isActive: true,
      isPointClosed: false,
      closedReason: '',
    });
    setModalOpen(true);
  };

  const openEdit = (b: Branch) => {
    setEditingId(b.id);
    setForm({
      code: b.code,
      name: b.name,
      city: b.city,
      type: b.type,
      defaultCurrency: b.defaultCurrency || settings.defaultCurrency || 'YER_NEW',
      phone: b.phone,
      managerName: b.managerName,
      address: b.address,
      isActive: b.isActive,
      isPointClosed: !!b.isPointClosed,
      closedReason: b.closedReason || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) {
      notify('يرجى إدخال اسم وكود الفرع أو نقطة الاستلام', 'warning');
      return;
    }
    const branch: Branch = {
      id: editingId || generateId('BR'),
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      city: form.city.trim(),
      type: form.type,
      defaultCurrency: form.defaultCurrency,
      phone: form.phone.trim(),
      managerName: form.managerName.trim(),
      address: form.address.trim(),
      isActive: form.isActive,
      isPointClosed: form.isPointClosed,
      closedReason: form.isPointClosed ? form.closedReason.trim() || 'مغلق مؤقتاً' : undefined,
      updatedAt: new Date().toISOString(),
    };
    await saveBranch(branch);
    setModalOpen(false);
  };

  const handleExportExcel = async () => {
    await exportTableToExcelRTL(
      `فروع-ونقاط-سليم-للنقل-${todayISO()}.xlsx`,
      'الفروع والنقاط',
      ['الكود', 'الاسم الرسمي', 'النوع', 'المدينة', 'العملة الافتراضية', 'المسؤول المباشر', 'الهاتف', 'العنوان', 'الحالة التشغيلية', 'حالة النقطة'],
      branches.map((b) => [
        b.code,
        b.name,
        b.type === 'hq' ? 'مركز رئيسي' : b.type === 'branch' ? 'فرع إقليمي' : 'نقطة استلام',
        b.city,
        CURRENCY_LABELS[b.defaultCurrency || 'YER_NEW'].name,
        b.managerName,
        b.phone,
        b.address,
        b.isActive ? 'نشط' : 'متوقف',
        b.isPointClosed ? 'نقطة مغلقة' : 'مفتوحة للخدمة',
      ]),
      {
        title: 'دليل الفروع ونقاط استلام وتسليم الطرود',
        subtitle: `تاريخ الإصدار: ${todayISO()} — عدد الفروع والنقاط: ${branches.length}`,
        footerNote: settings.printFooterNote,
        totalRows: [
          [
            'الإجمالي',
            `${branches.length} جهة / فرع`,
            `إدارة عامة: ${branches.filter((b) => b.type === 'hq').length} | فروع: ${branches.filter((b) => b.type === 'branch').length} | نقاط: ${branches.filter((b) => b.type === 'pickup_point').length}`,
            '',
            '',
            '',
            '',
            '',
            `النشطة: ${branches.filter((b) => b.isActive).length}`,
            `المغلقة: ${branches.filter((b) => b.isPointClosed).length}`,
          ],
        ],
      }
    );
    notify('تم تصدير قائمة الفروع والنقاط إلى Excel');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            إدارة الفروع ونقاط استلام وتسليم الطرود
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            الإدارة العامة والمركز الرئيسي (مستقلة)، وفروع التشغيل: مأرب، شبوة، عدن، نجد قسيم، وتعز المدينة، مع مرونة إضافة أي فرع أو نقطة خدمة جديدة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="branches" label="تعليمات الصفحة" />
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F2744]" />
            <span>تصدير Excel</span>
          </button>
          {canPrint && (
            <>
              <button
                type="button"
                onClick={() =>
                  setPrintRequest({
                    kind: 'blank_form',
                    blankFormType: 'branch_record',
                    title: 'نموذج تسجيل فرع / نقطة خدمة فارغ',
                  })
                }
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>نموذج فرع فارغ</span>
              </button>
              <button
                type="button"
                disabled={branches.length === 0}
                onClick={() =>
                  setPrintRequest({
                    kind: 'batch_print',
                    batchPrintType: 'branches',
                    title: `طباعة دليل الفروع والنقاط (${branches.length})`,
                    recordIds: branches.map((b) => b.id),
                  })
                }
                className="px-3 py-2 rounded-md border border-[#0F2744] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كل الفروع</span>
              </button>
            </>
          )}
          {canManageBranches && (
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
                onClick={openNew}
                className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة فرع أو نقطة جديدة</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>الكود</th>
                <th>الاسم الرسمي</th>
                <th>النوع</th>
                <th>المدينة</th>
                <th>العملة الافتراضية</th>
                <th>المسؤول المباشر</th>
                <th>الهاتف</th>
                <th>العنوان</th>
                <th>الحالة التشغيلية</th>
                <th>استلام النقطة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => {
                const brCurrency = b.defaultCurrency || settings.defaultCurrency || 'YER_NEW';
                return (
                <tr key={b.id}>
                  <td className="font-mono-num font-bold text-[#0F2744]">{b.code}</td>
                  <td className="font-semibold">{b.name}</td>
                  <td>
                    <StatusTag
                      label={
                        b.type === 'hq' ? 'مركز رئيسي' : b.type === 'branch' ? 'فرع إقليمي' : 'نقطة استلام'
                      }
                      tone={b.type === 'hq' ? 'navy' : b.type === 'branch' ? 'blue' : 'slate'}
                    />
                  </td>
                  <td>{b.city}</td>
                  <td>
                    <StatusTag
                      label={CURRENCY_LABELS[brCurrency].short}
                      tone={brCurrency === 'YER' ? 'amber' : 'blue'}
                    />
                  </td>
                  <td>{b.managerName}</td>
                  <td className="font-mono-num">{b.phone}</td>
                  <td className="text-xs text-slate-600">{b.address}</td>
                  <td>
                    <StatusTag
                      label={b.isActive ? 'نشط' : 'متوقف'}
                      tone={b.isActive ? 'blue' : 'crimson'}
                    />
                  </td>
                  <td>
                    <div className="space-y-1">
                      <StatusTag
                        label={b.isPointClosed ? 'نقطة مغلقة' : 'مفتوحة للخدمة'}
                        tone={b.isPointClosed ? 'amber' : 'blue'}
                      />
                      {b.isPointClosed && b.closedReason && (
                        <div className="text-[10px] text-amber-800">{b.closedReason}</div>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="flex items-center gap-1">
                      {canManageBranches && b.type !== 'hq' && (
                        <button
                          type="button"
                          onClick={() =>
                            void toggleBranchPointClosed(
                              b.id,
                              !b.isPointClosed,
                              !b.isPointClosed ? b.closedReason || 'خارج أوقات الدوام / مغلق مؤقتاً' : undefined
                            )
                          }
                          title={b.isPointClosed ? 'إعادة فتح النقطة' : 'تعيين النقطة كمغلقة'}
                          className={`px-2 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 ${
                            b.isPointClosed
                              ? 'border-blue-300 bg-blue-50 text-[#1D4ED8]'
                              : 'border-amber-300 bg-amber-50 text-amber-900'
                          }`}
                        >
                          {b.isPointClosed ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          <span>{b.isPointClosed ? 'فتح' : 'إغلاق'}</span>
                        </button>
                      )}
                      {canManageBranches && (
                        <button
                          onClick={() => openEdit(b)}
                          className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {b.type !== 'hq' && canDelete && (
                        <button
                          onClick={() => void deleteBranch(b.id)}
                          className="p-1.5 rounded border border-slate-200 hover:bg-red-50 text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={8}>إجمالي الفروع ونقاط الاستلام: {branches.length}</td>
                <td className="font-mono-num">نشطة: {branches.filter((b) => b.isActive).length}</td>
                <td className="font-mono-num">مغلقة: {branches.filter((b) => b.isPointClosed).length}</td>
                <td>—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-300 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0F2744] text-white px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-300" />
                <h3 className="font-display font-bold text-base">
                  {editingId ? 'تعديل بيانات الفرع / النقطة' : 'إضافة فرع أو نقطة استلام جديدة'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <StepHelpButton guideKey="branch_modal" label="تعليمات" variant="dark" />
                <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-[#1E3A5F] text-slate-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الكود التعريفي</label>
                <input
                  type="text"
                  required
                  value={form.code}
                  onChange={(e) => setForm({...form, code: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">النوع</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({...form, type: e.target.value as BranchType})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  <option value="branch">فرع إقليمي</option>
                  <option value="pickup_point">نقطة استلام وتسليم طرود</option>
                  <option value="hq">مركز رئيسي</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">الاسم الرسمي</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({...form, name: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">المدينة / المحافظة</label>
                <input
                  type="text"
                  required
                  value={form.city}
                  onChange={(e) => setForm({...form, city: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">المسؤول المباشر</label>
                <input
                  type="text"
                  required
                  value={form.managerName}
                  onChange={(e) => setForm({...form, managerName: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">رقم الهاتف</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({...form, phone: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">العنوان</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({...form, address: e.target.value})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  العملة التشغيلية الافتراضية للفرع (شمال قديم / جنوب جديد)
                </label>
                <select
                  value={form.defaultCurrency}
                  onChange={(e) => setForm({...form, defaultCurrency: e.target.value as CurrencyCode})}
                  className="w-full h-9 rounded border border-slate-300 px-2.5"
                >
                  {(['YER_NEW', 'YER', 'SAR', 'USD'] as CurrencyCode[]).map((cur) => (
                    <option key={cur} value={cur}>
                      {CURRENCY_LABELS[cur].name} ({cur})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 bg-amber-50 border border-amber-200 rounded-md p-2.5 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-amber-950">
                  <input
                    type="checkbox"
                    checked={form.isPointClosed}
                    onChange={(e) => setForm({...form, isPointClosed: e.target.checked})}
                  />
                  <span>تعيين النقطة كمغلقة حالياً (يُظهر تنبيهاً في واجهة السائق لتسليم الطرود إلى نقطة مؤقتة)</span>
                </label>
                {form.isPointClosed && (
                  <input
                    type="text"
                    value={form.closedReason}
                    onChange={(e) => setForm({...form, closedReason: e.target.value})}
                    placeholder="سبب الإغلاق أو المواعيد (مثال: مغلق للصيانة / خارج أوقات الدوام)"
                    className="w-full h-8 rounded border border-amber-300 bg-white px-2.5 text-xs"
                  />
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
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
                حفظ الفرع / النقطة
              </button>
            </div>
            </div>
          </form>
        </div>
      )}

      <ExcelImportModal<Branch>
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        title="استيراد الفروع ونقاط الاستلام من Excel"
        subtitle="أضف فروعاً ونقاط استلام وتسليم متعددة من ملف Excel من جهاز الكمبيوتر"
        templateFilename={`نموذج-استيراد-الفروع-${todayISO()}.xlsx`}
        templateSheetName="الفروع والنقاط"
        columns={BRANCH_IMPORT_COLUMNS}
        parseRow={(cells, rowIndex) => {
          const name = normalizeExcelString(cells.name);
          const city = normalizeExcelString(cells.city);
          const errors: string[] = [];
          if (!name) errors.push('الاسم الرسمي مطلوب');
          if (!city) errors.push('المدينة مطلوبة');
          const rawCode = normalizeExcelString(cells.code).toUpperCase();
          const typeNorm = normalizeHeaderText(normalizeExcelString(cells.type));
          const type: BranchType = typeNorm.includes('رئيس') || typeNorm === 'hq'
            ? 'hq'
            : typeNorm.includes('فرع') || typeNorm === 'branch'
            ? 'branch'
            : 'pickup_point';
          const activeRaw = normalizeHeaderText(normalizeExcelString(cells.isActive));
          const isActive = !(activeRaw.includes('متوقف') || activeRaw === 'no' || activeRaw === '0');
          const defaultCurrency = parseCurrencyCode(
            cells.defaultCurrency,
            settings.defaultCurrency || 'YER_NEW',
            enabledCurrencies
          );
          return {
            errors,
            record: {
              id: generateId('BR'),
              code: rawCode || `PT-${branches.length + rowIndex}`,
              name,
              city,
              type,
              defaultCurrency,
              phone: normalizeExcelString(cells.phone),
              managerName: normalizeExcelString(cells.managerName) || 'مسؤول الفرع',
              address: normalizeExcelString(cells.address) || city,
              isActive,
              isPointClosed: false,
              updatedAt: new Date().toISOString(),
            },
          };
        }}
        previewHeaders={['الكود', 'الاسم الرسمي', 'النوع', 'المدينة', 'المسؤول', 'الهاتف']}
        renderPreviewCells={(b) => [
          b.code,
          b.name,
          b.type === 'hq' ? 'مركز رئيسي' : b.type === 'branch' ? 'فرع إقليمي' : 'نقطة استلام',
          b.city,
          b.managerName,
          b.phone || '—',
        ]}
        onConfirmImport={async (records) => {
          for (const rec of records) {
            await saveBranch(rec, true);
          }
          notify(`تم استيراد ${records.length} فرع/نقطة خدمة من Excel بنجاح`);
        }}
      />
    </div>
  );
};

export const SyncBackupView: React.FC = () => {
  const {
    isOnline,
    isSyncing,
    syncQueue,
    settings,
    enabledCurrencies,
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
    users,
    hasPermission,
    exchangeRates,
    syncNow,
    updateSettings,
    updateExchangeRates,
    importSnapshot,
    zeroSystemData,
    resetDemoData,
    rebuildOrgDirectory,
    setPrintRequest,
    notify,
    cloudAuthReady,
    cloudUser,
    cloudWorkspace,
    cloudMember,
    cloudMembers,
    cloudInvites,
    cloudInviteCodes,
    pendingInviteCode,
    cloudConnecting,
    cloudError,
    connectCloudGoogle,
    disconnectCloudGoogle,
    joinCloudWorkspaceById,
    joinCloudWithInviteCode,
    createCloudInviteCode,
    toggleCloudInviteCode,
    deleteCloudInviteCode,
    inviteCloudEmail,
    revokeCloudInvite,
    removeCloudMember,
    pushFullLocalToCloud,
  } = useErp();

  const canManageSettings = hasPermission('manage_settings');
  const canManageUsers = hasPermission('manage_users');
  const canPrint = hasPermission('export_print');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [companyNameInput, setCompanyNameInput] = useState(settings.companyName);
  const [companySubtitleInput, setCompanySubtitleInput] = useState(settings.companySubtitle);
  const [operatorInput, setOperatorInput] = useState(settings.operatorName);
  const [deviceInput, setDeviceInput] = useState(settings.deviceId);
  const [enabledCurrenciesInput, setEnabledCurrenciesInput] = useState<CurrencyCode[]>(enabledCurrencies);
  const [defaultCurrencyInput, setDefaultCurrencyInput] = useState<CurrencyCode>(settings.defaultCurrency || 'YER_NEW');
  const [approvedBanksInput, setApprovedBanksInput] = useState<string[]>(
    settings.approvedBanks && settings.approvedBanks.length > 0 ? settings.approvedBanks : DEFAULT_APPROVED_BANKS
  );
  const [newBankName, setNewBankName] = useState('');
  const [printerFormatInput, setPrinterFormatInput] = useState<'A4' | '80mm'>(settings.printerFormat || 'A4');
  const [autoPrintInput, setAutoPrintInput] = useState<boolean>(!!settings.autoPrintOnOpen);
  const [printFooterInput, setPrintFooterInput] = useState(settings.printFooterNote || '');
  const [customUrlInput, setCustomUrlInput] = useState(settings.customSyncUrl || '');
  const normRates = normalizeExchangeRates(exchangeRates);
  const [usdRateInput, setUsdRateInput] = useState(normRates.USD);
  const [sarRateInput, setSarRateInput] = useState(normRates.SAR);
  const [usdNewInput, setUsdNewInput] = useState(normRates.usdNew);
  const [sarNewInput, setSarNewInput] = useState(normRates.sarNew);
  const [newPerOldRateInput, setNewPerOldRateInput] = useState(normRates.newPerOldRate);
  const [serverHealthMsg, setServerHealthMsg] = useState<string>('');
  const [testingHealth, setTestingHealth] = useState(false);
  const [zeroConfirmOpen, setZeroConfirmOpen] = useState(false);
  const [resetCurrenciesOnZero, setResetCurrenciesOnZero] = useState(true);
  const [inviteEmailInput, setInviteEmailInput] = useState('');
  const [inviteRoleInput, setInviteRoleInput] = useState<'member' | 'admin'>('member');
  const [inviteBranchInput, setInviteBranchInput] = useState('ALL');
  const [joinWorkspaceInput, setJoinWorkspaceInput] = useState('');
  const [inviteCodeJoinInput, setInviteCodeJoinInput] = useState(pendingInviteCode || '');
  const [customInviteCodeInput, setCustomInviteCodeInput] = useState('');
  const [codeRoleInput, setCodeRoleInput] = useState<'member' | 'admin'>('member');
  const [codeBranchInput, setCodeBranchInput] = useState('ALL');
  const [codeMaxUsesInput, setCodeMaxUsesInput] = useState(25);
  const {isInstalled} = usePWAInstall();
  const {
    appVersion,
    needRefresh,
    checkingUpdate,
    lastCheckedAt,
    updateStatusNote,
    checkForUpdates,
    applyUpdate,
  } = usePWAUpdate();

  useEffect(() => {
    setCompanyNameInput(settings.companyName);
    setCompanySubtitleInput(settings.companySubtitle);
    setOperatorInput(settings.operatorName);
    setDeviceInput(settings.deviceId);
    setEnabledCurrenciesInput(enabledCurrencies);
    setDefaultCurrencyInput(enabledCurrencies.includes(settings.defaultCurrency) ? settings.defaultCurrency : 'YER_NEW');
    setApprovedBanksInput(
      settings.approvedBanks && settings.approvedBanks.length > 0 ? settings.approvedBanks : DEFAULT_APPROVED_BANKS
    );
    setPrinterFormatInput(settings.printerFormat || 'A4');
    setAutoPrintInput(!!settings.autoPrintOnOpen);
    setPrintFooterInput(settings.printFooterNote || '');
    setCustomUrlInput(settings.customSyncUrl || '');
  }, [settings, enabledCurrencies]);

  useEffect(() => {
    const r = normalizeExchangeRates(exchangeRates);
    setUsdRateInput(r.USD);
    setSarRateInput(r.SAR);
    setUsdNewInput(r.usdNew);
    setSarNewInput(r.sarNew);
    setNewPerOldRateInput(r.newPerOldRate);
  }, [exchangeRates]);

  const handleAddApprovedBank = () => {
    const trimmed = newBankName.trim();
    if (!trimmed) return;
    if (approvedBanksInput.includes(trimmed)) {
      notify('هذا البنك / شركة الصرافة مضافة مسبقاً', 'warning');
      return;
    }
    setApprovedBanksInput((prev) => [...prev, trimmed]);
    setNewBankName('');
  };

  const toggleOptionalCurrency = (cur: 'YER_NEW' | 'SAR' | 'USD') => {
    setEnabledCurrenciesInput((prev) => {
      const exists = prev.includes(cur);
      const next: CurrencyCode[] = exists
        ? prev.filter((c) => c !== cur)
        : (['YER_NEW', 'YER', 'SAR', 'USD'] as CurrencyCode[]).filter((c) => c === cur || prev.includes(c));
      if (!next.includes('YER')) next.push('YER');
      if (!next.includes(defaultCurrencyInput)) {
        setDefaultCurrencyInput(next.includes('YER_NEW') ? 'YER_NEW' : 'YER');
      }
      return next;
    });
  };

  const handleDownloadBackup = () => {
    downloadJsonFile(`salim-transport-backup-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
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
      users: users.map((u) => ({...u, pinCode: ''})),
      exchangeRates,
      settings,
    });
    notify('تم تنزيل ملف النسخة الاحتياطية الكاملة بنجاح');
  };

  const handleUploadBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await importSnapshot(parsed);
    } catch {
      notify('ملف النسخة الاحتياطية غير صالح', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) {
      notify('لا تملك صلاحية تعديل إعدادات النظام', 'warning');
      return;
    }
    const safeEnabled: CurrencyCode[] = (['YER_NEW', 'YER', 'SAR', 'USD'] as CurrencyCode[]).filter(
      (c) => c === 'YER' || enabledCurrenciesInput.includes(c)
    );
    const safeDefault = safeEnabled.includes(defaultCurrencyInput)
      ? defaultCurrencyInput
      : safeEnabled.includes('YER_NEW')
      ? 'YER_NEW'
      : 'YER';

    await updateSettings({
      companyName: companyNameInput.trim() || settings.companyName,
      companySubtitle: companySubtitleInput.trim() || settings.companySubtitle,
      operatorName: operatorInput.trim() || settings.operatorName,
      deviceId: deviceInput.trim() || settings.deviceId,
      enabledCurrencies: safeEnabled,
      defaultCurrency: safeDefault,
      approvedBanks: approvedBanksInput.length > 0 ? approvedBanksInput : DEFAULT_APPROVED_BANKS,
      printerFormat: printerFormatInput,
      autoPrintOnOpen: autoPrintInput,
      printFooterNote: printFooterInput.trim(),
      customSyncUrl: normalizeSyncBaseUrl(customUrlInput) || undefined,
    });
    if (usdRateInput > 0 && sarRateInput > 0 && newPerOldRateInput > 0) {
      await updateExchangeRates(Number(usdRateInput), Number(sarRateInput), {
        usdNew: Number(usdNewInput) > 0 ? Number(usdNewInput) : undefined,
        sarNew: Number(sarNewInput) > 0 ? Number(sarNewInput) : undefined,
        newPerOldRate: Number(newPerOldRateInput) > 0 ? Number(newPerOldRateInput) : undefined,
      });
    }
  };

  const handleConfirmZeroSystem = async () => {
    await zeroSystemData({resetCurrenciesToYerOnly: resetCurrenciesOnZero});
    setZeroConfirmOpen(false);
  };

  const handleTestServerHealth = async () => {
    setTestingHealth(true);
    try {
      const base = normalizeSyncBaseUrl(customUrlInput);
      const res = await fetch(`${base}/api/health`, {cache: 'no-store'});
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.status === 404 || !contentType.includes('application/json')) {
        setServerHealthMsg(
          'هذا الرابط لا يوفّر خادم مزامنة محلي (/api) — يُرجى استخدام المزامنة السحابية المجانية بحساب Google أو كود الدعوة'
        );
        notify('هذا الاستضافة لا تتضمن خادم محلي — استخدم المزامنة السحابية المجانية بالأسفل', 'warning');
      } else if (!res.ok) {
        setServerHealthMsg(`تعذر الاتصال بالخادم (رمز الحالة ${res.status})`);
        notify('تعذر التحقق من خادم المزامنة', 'warning');
      } else {
        const data = (await res.json()) as {ok: boolean; server?: string; version?: number; totalRecords?: number};
        setServerHealthMsg(
          data.ok
            ? `الخادم متصل وجاهز (${data.server || 'central'} · إصدار ${data.version ?? 1} · ${data.totalRecords ?? 0} سجل مشترك)`
            : 'استجابة غير متوقعة من الخادم'
        );
        notify('تم التحقق من جاهزية خادم المزامنة بنجاح');
      }
    } catch {
      setServerHealthMsg('لا يمكن الوصول للخادم حالياً — النظام مستمر في وضع العمل دون إنترنت');
      notify('تعذر الوصول للخادم — العمل المحلي مستمر', 'warning');
    } finally {
      setTestingHealth(false);
    }
  };

  const handleCopyShareUrl = async () => {
    const shareUrl = resolvePublicShareUrl();
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      notify('تم نسخ رابط التطبيق العام المستقل بنجاح — يمكنك فتحه وتثبيته على أي جهاز');
    } catch {
      notify(`رابط التطبيق العام: ${shareUrl}`);
    }
  };

  const handleShareAcrossApps = async (inviteCode?: string) => {
    const result = await shareAppViaSystem({inviteCode});
    if (result.method === 'native') {
      notify('تم فتح نافذة المشاركة لإرسال التطبيق عبر أي تطبيق تواصل على جهازك');
    } else if (result.method === 'clipboard') {
      notify('تم نسخ رسالة ورابط التشغيل المستقل للحافظة لإرساله عبر واتساب أو تيليجرام');
    } else {
      notify(`رابط التشغيل المباشر: ${result.url}`);
    }
  };

  const handleDownloadPortableCard = (inviteCode?: string) => {
    downloadPortableAppLauncher({
      companyName: settings.companyName,
      inviteCode,
    });
    notify('تم تنزيل بطاقة التشغيل المحمولة (.html) — يمكنك إرسالها كملف عبر أي تطبيق وفتحها وتثبيتها مباشرة');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-xl text-[#0F2744]">
            إعدادات النظام والعملات والطابعة والتصفير والمزامنة
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            ضبط العملات المعتمدة (الريال اليمني افتراضياً مع إتاحة السعودي والدولار عند الطلب)، تصفير النظام، الطابعة، والمزامنة مع مأرب.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StepHelpButton guideKey="sync" label="تعليمات الإعدادات" />
          {canPrint && (
            <button
              onClick={() =>
                setPrintRequest({
                  kind: 'printer_test',
                  title: 'نموذج فحص الطابعة وجودة المخرجات',
                })
              }
              className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>فحص الطابعة (صفحة اختبار)</span>
            </button>
          )}
          <button
            onClick={() => void syncNow()}
            disabled={isSyncing}
            className="px-4 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'جاري المزامنة...' : 'مزامنة السجلات المعلقة الآن'}</span>
          </button>
        </div>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>حالة الاتصال وخادم المزامنة</span>
            {isOnline ? <Cloud className="w-4 h-4 text-[#1D4ED8]" /> : <CloudOff className="w-4 h-4 text-red-700" />}
          </div>
          <div className={`font-display font-bold text-base ${isOnline ? 'text-[#0F2744]' : 'text-red-700'}`}>
            {isOnline ? 'متصل — المزامنة التلقائية مفعّلة' : 'غير متصل — وضع العمل المحلي'}
          </div>
          <div className="text-xs text-slate-600">
            آخر مزامنة ناجحة:{' '}
            <span className="font-mono-num">
              {settings.lastSyncedAt ? formatDateTimeAr(settings.lastSyncedAt) : 'لم تُنفذ بعد'}
            </span>
          </div>
          <div className="text-[11px] text-emerald-700 font-semibold">
            تتم المزامنة السحابية تلقائياً عند كل تسجيل دخول وخروج أو تغيير كلمة مرور.
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleTestServerHealth()}
              disabled={testingHealth}
              className="px-3 py-1.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800"
            >
              {testingHealth ? 'جاري الفحص...' : 'فحص اتصال خادم المزامنة'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShareUrl()}
              className="px-3 py-1.5 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span>نسخ رابط التشغيل المستقل</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShareAcrossApps()}
              className="px-3 py-1.5 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 inline-flex items-center gap-1"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>مشاركة عبر التطبيقات</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadPortableCard()}
              className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1"
            >
              <FileDown className="w-3.5 h-3.5 text-[#0F2744]" />
              <span>تنزيل حزمة محمولة (ملف بدون رابط)</span>
            </button>
          </div>
          {serverHealthMsg && <div className="text-[11px] font-semibold text-[#1D4ED8]">{serverHealthMsg}</div>}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
          <div className="text-xs text-slate-500">طابور المزامنة المعلق (IndexedDB Outbox)</div>
          <div className="font-mono-num font-bold text-2xl text-amber-800">{syncQueue.length} عملية</div>
          <div className="text-xs text-slate-600">
            تُحفظ كافة العمليات محلياً على الجهاز فوراً وتُرفع تلقائياً عند توفر الاتصال.
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
          <div className="text-xs text-slate-500">تصفير النظام والنسخ الاحتياطي</div>
          <div className="text-[11px] text-slate-600 font-mono-num">
            الرحلات: {trips.length} · التذاكر: {bookings.length} · الطرود: {parcels.length} · القيود: {accounting.length} · الموظفون: {staff.length} · العقود: {contracts.length}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              onClick={handleDownloadBackup}
              className="px-3 py-1.5 rounded bg-[#0F2744] text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>نسخة احتياطية JSON</span>
            </button>
            {canManageSettings && (
              <>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>استعادة من ملف</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  onChange={(e) => void handleUploadBackup(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => setZeroConfirmOpen(true)}
                  className="px-3 py-1.5 rounded border border-red-300 bg-red-50 text-xs font-bold text-red-800 hover:bg-red-100 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>تصفير النظام (بدء نظيف)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void resetDemoData()}
                  className="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>تحميل بيانات تجريبية</span>
                </button>
                {canManageUsers && (
                  <button
                    type="button"
                    onClick={() => void rebuildOrgDirectory()}
                    className="px-3 py-1.5 rounded border border-blue-300 bg-blue-50 text-xs font-bold text-[#0F2744] hover:bg-blue-100 inline-flex items-center gap-1"
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span>تحديث الهيكل المعتمد (17 موظفاً)</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Device Free Cloud Sync (Invite Code, Unified Email & Independent Emails) */}
      <div className="bg-white border-2 border-[#0F2744] rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#1D4ED8]" />
              <h2 className="font-display font-bold text-base text-[#0F2744]">
                المزامنة السحابية المجانية بين الأجهزة (بكود دعوة أو بريد موحّد / مستقل)
              </h2>
              <StatusTag label="مجانية 100%" tone="navy" />
              <StatusTag
                label={cloudUser ? 'متصل بالسحابة الفورية' : cloudAuthReady ? 'جاهز للربط المجاني' : 'جاري التهيئة...'}
                tone={cloudUser ? 'blue' : 'amber'}
              />
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              تعمل المزامنة السحابية مجاناً بالكامل دون اشتراكات: أنشئ <strong>كود دعوة</strong> قصيراً (مثل <span className="font-mono-num font-bold">SLM-4829</span>) من الجهاز الرئيسي، وأرسله لأي جهاز فرع أو جوال للانضمام فوراً بأي حساب Google مجاني — أو استخدم نفس البريد الموحّد على كل الأجهزة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!cloudUser ? (
              <button
                type="button"
                disabled={cloudConnecting}
                onClick={() => void connectCloudGoogle()}
                className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{cloudConnecting ? 'جاري الربط...' : 'تفعيل المزامنة المجانية (Google)'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void pushFullLocalToCloud()}
                  className="px-3.5 py-2 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>رفع ومطابقة النسخة الكاملة للسحابة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void disconnectCloudGoogle()}
                  className="px-3 py-2 rounded-md border border-red-300 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>فصل الحساب</span>
                </button>
              </>
            )}
          </div>
        </div>

        {cloudError && (
          <div className="bg-red-50 border border-red-300 rounded-md p-3 text-xs text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div className="break-words">{cloudError}</div>
          </div>
        )}

        {!cloudUser && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-display font-bold text-xs text-[#0F2744] flex items-center gap-1.5">
                <Ticket className="w-4 h-4 text-[#1D4ED8]" />
                <span>هل لديك كود دعوة من المركز الرئيسي؟ انضم فوراً مجاناً</span>
              </div>
              <p className="text-[11px] text-slate-600">
                أدخل كود الدعوة المرسل لك (مثل <span className="font-mono-num font-bold">SLM-4829</span>) ثم اضغط انضمام ليتم ربط الجهاز ومزامنة كافة البيانات تلقائياً.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="text"
                value={inviteCodeJoinInput}
                onChange={(e) => setInviteCodeJoinInput(e.target.value.toUpperCase())}
                placeholder="مثال: SLM-4829"
                dir="ltr"
                className="h-9 w-44 rounded-md border border-slate-300 bg-white px-3 text-xs font-mono-num font-bold uppercase text-center"
              />
              <button
                type="button"
                disabled={cloudConnecting || inviteCodeJoinInput.trim().length < 4}
                onClick={async () => {
                  const ok = await joinCloudWithInviteCode(inviteCodeJoinInput);
                  if (ok) setInviteCodeJoinInput('');
                }}
                className="h-9 px-4 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>انضمام بكود الدعوة</span>
              </button>
            </div>
          </div>
        )}

        {cloudUser && cloudWorkspace && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1">
                <div className="text-slate-500">الحساب السحابي المتصل على هذا الجهاز</div>
                <div className="font-bold text-[#0F2744] font-mono-num flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>{cloudUser.email}</span>
                </div>
                <div className="text-[11px] text-slate-600">
                  الصلاحية السحابية:{' '}
                  <strong>
                    {cloudMember?.role === 'owner' ? 'مالك ومسؤول مركزي' : cloudMember?.role === 'admin' ? 'مشرف مزامنة' : 'جهاز فرع مصرح له'}
                  </strong>
                </div>
              </div>

              <div className="bg-blue-50/50 border border-blue-200 rounded-md p-3 space-y-1.5">
                <div className="text-[#0F2744] font-semibold flex items-center gap-1">
                  <Ticket className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>الربط والانضمام بكود دعوة مجاني</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={inviteCodeJoinInput}
                    onChange={(e) => setInviteCodeJoinInput(e.target.value.toUpperCase())}
                    placeholder="أدخل كود الدعوة (SLM-XXXX)..."
                    dir="ltr"
                    className="h-8 flex-1 rounded border border-slate-300 bg-white px-2 text-xs font-mono-num font-bold uppercase"
                  />
                  <button
                    type="button"
                    disabled={cloudConnecting || inviteCodeJoinInput.trim().length < 4}
                    onClick={async () => {
                      const ok = await joinCloudWithInviteCode(inviteCodeJoinInput);
                      if (ok) setInviteCodeJoinInput('');
                    }}
                    className="h-8 px-3 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    انضمام
                  </button>
                </div>
                <div className="text-[11px] text-slate-600">
                  أو عبر Workspace ID:{' '}
                  <span className="font-mono-num font-semibold">{cloudWorkspace.workspaceId}</span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1.5">
                <div className="text-slate-500 font-semibold flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>الانضمام بمعرّف المساحة (اختياري)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={joinWorkspaceInput}
                    onChange={(e) => setJoinWorkspaceInput(e.target.value)}
                    placeholder="أدخل Workspace ID..."
                    className="h-8 flex-1 rounded border border-slate-300 bg-white px-2 text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    disabled={cloudConnecting || !joinWorkspaceInput.trim()}
                    onClick={async () => {
                      const ok = await joinCloudWorkspaceById(joinWorkspaceInput);
                      if (ok) setJoinWorkspaceInput('');
                    }}
                    className="h-8 px-3 rounded bg-[#0F2744] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    ربط
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span className="truncate">المالك: <span className="font-mono-num">{cloudWorkspace.ownerEmail}</span></span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(cloudWorkspace.workspaceId);
                        notify('تم نسخ معرّف مساحة العمل السحابية');
                      } catch {
                        notify(cloudWorkspace.workspaceId);
                      }
                    }}
                    className="text-[#1D4ED8] hover:underline font-semibold shrink-0 mr-2"
                  >
                    نسخ ID
                  </button>
                </div>
              </div>
            </div>

            {(cloudMember?.role === 'owner' || cloudMember?.role === 'admin') && (
              <div className="space-y-4">
                {/* Free Shareable Invite Codes Generator & Manager */}
                <div className="border-2 border-blue-200 rounded-lg p-4 space-y-3 bg-blue-50/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-display font-bold text-xs text-[#0F2744] flex items-center gap-1.5">
                      <Ticket className="w-4 h-4 text-[#1D4ED8]" />
                      <span>أكواد الدعوة المجانية لمشاركة المزامنة مع أي جهاز ({cloudInviteCodes.length})</span>
                    </div>
                    <span className="text-[11px] text-slate-600">
                      أنشئ كوداً قصيراً وشاركه مع الفروع أو الموظفين دون الحاجة لإدخال إيميلاتهم مسبقاً
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
                    <input
                      type="text"
                      value={customInviteCodeInput}
                      onChange={(e) => setCustomInviteCodeInput(e.target.value.toUpperCase())}
                      placeholder="كود مخصص اختياري (مثل MARIB-26) أو تلقائي"
                      dir="ltr"
                      className="h-8 rounded border border-slate-300 bg-white px-2.5 font-mono-num sm:col-span-2"
                    />
                    <select
                      value={codeRoleInput}
                      onChange={(e) => setCodeRoleInput(e.target.value as 'member' | 'admin')}
                      className="h-8 rounded border border-slate-300 bg-white px-2"
                    >
                      <option value="member">صلاحية جهاز فرع</option>
                      <option value="admin">صلاحية مشرف مزامنة</option>
                    </select>
                    <select
                      value={codeBranchInput}
                      onChange={(e) => setCodeBranchInput(e.target.value)}
                      className="h-8 rounded border border-slate-300 bg-white px-2"
                    >
                      <option value="ALL">كافة الفروع ونقاط الاستلام</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5">
                      <NumericInput
                        min={1}
                        max={500}
                        value={codeMaxUsesInput}
                        onValueChange={(val) => setCodeMaxUsesInput(Math.max(1, Math.min(500, val || 1)))}
                        title="الحد الأقصى لعدد الأجهزة"
                        className="h-8 w-16 rounded border border-slate-300 bg-white px-2 text-center font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const created = await createCloudInviteCode({
                            customCode: customInviteCodeInput,
                            role: codeRoleInput,
                            branchScopeId: codeBranchInput,
                            maxUses: codeMaxUsesInput,
                          });
                          if (created) setCustomInviteCodeInput('');
                        }}
                        className="h-8 flex-1 px-3 rounded bg-[#1D4ED8] hover:bg-blue-700 text-white font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إنشاء كود</span>
                      </button>
                    </div>
                  </div>

                  {cloudInviteCodes.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {cloudInviteCodes.map((c) => {
                        const inviteLink = resolvePublicShareUrl(c.code);
                        return (
                          <div
                            key={c.codeKey}
                            className="bg-white border border-slate-200 rounded-md p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="font-mono-num font-bold text-sm text-[#0F2744] tracking-wider">
                                  {c.code}
                                </span>
                                <StatusTag label={c.active ? 'نشط' : 'موقوف'} tone={c.active ? 'blue' : 'crimson'} />
                                <span className="font-mono-num text-slate-600">
                                  ({c.usedCount}/{c.maxUses} جهاز)
                                </span>
                              </div>
                              <div className="text-slate-500">
                                {c.role === 'admin' ? 'مشرف مزامنة' : 'جهاز فرع'} ·{' '}
                                {c.branchScopeId === 'ALL' ? 'كافة الفروع' : branches.find((b) => b.id === c.branchScopeId)?.name || c.branchScopeId}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(c.code);
                                    notify(`تم نسخ كود الدعوة (${c.code})`);
                                  } catch {
                                    notify(c.code);
                                  }
                                }}
                                className="px-2 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 font-semibold inline-flex items-center gap-1"
                              >
                                <Copy className="w-3 h-3" />
                                <span>نسخ الكود</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(inviteLink);
                                    notify(`تم نسخ رابط الدعوة المباشر للكود (${c.code})`);
                                  } catch {
                                    notify(inviteLink);
                                  }
                                }}
                                className="px-2 py-1 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#0F2744] font-semibold inline-flex items-center gap-1"
                              >
                                <Link2 className="w-3 h-3 text-[#1D4ED8]" />
                                <span>رابط مباشر</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleShareAcrossApps(c.code)}
                                className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold inline-flex items-center gap-1"
                              >
                                <Share2 className="w-3 h-3 text-emerald-700" />
                                <span>مشاركة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadPortableCard(c.code)}
                                className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2744] font-semibold inline-flex items-center gap-1"
                              >
                                <FileDown className="w-3 h-3" />
                                <span>حزمة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void toggleCloudInviteCode(c.codeKey, !c.active)}
                                className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-50 font-semibold"
                              >
                                {c.active ? 'إيقاف' : 'تفعيل'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteCloudInviteCode(c.codeKey)}
                                className="px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 font-semibold"
                              >
                                حذف
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                  {/* Authorize Independent Google Emails */}
                  <div className="border border-slate-200 rounded-lg p-3.5 space-y-3 bg-slate-50/70">
                    <div className="font-display font-bold text-xs text-[#0F2744] flex items-center gap-1.5">
                      <Mail className="w-4 h-4 text-[#1D4ED8]" />
                      <span>أو تصريح إيميلات Google محددة ({cloudInvites.length})</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <input
                        type="email"
                        value={inviteEmailInput}
                        onChange={(e) => setInviteEmailInput(e.target.value)}
                        placeholder="branch@gmail.com"
                        className="h-8 rounded border border-slate-300 bg-white px-2.5 font-mono-num sm:col-span-2"
                      />
                      <select
                        value={inviteRoleInput}
                        onChange={(e) => setInviteRoleInput(e.target.value as 'member' | 'admin')}
                        className="h-8 rounded border border-slate-300 bg-white px-2"
                      >
                        <option value="member">جهاز فرع (عضو)</option>
                        <option value="admin">مشرف مزامنة</option>
                      </select>
                      <select
                        value={inviteBranchInput}
                        onChange={(e) => setInviteBranchInput(e.target.value)}
                        className="h-8 rounded border border-slate-300 bg-white px-2 sm:col-span-2"
                      >
                        <option value="ALL">كافة الفروع ونقاط الاستلام</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!inviteEmailInput.trim()}
                        onClick={async () => {
                          const ok = await inviteCloudEmail(inviteEmailInput, inviteRoleInput, inviteBranchInput);
                          if (ok) setInviteEmailInput('');
                        }}
                        className="h-8 px-3 rounded bg-[#0F2744] hover:bg-[#16365D] text-white font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>تصريح بالبريد</span>
                      </button>
                    </div>

                    {cloudInvites.length > 0 && (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {cloudInvites.map((inv) => (
                          <div
                            key={inv.emailKey}
                            className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded px-2.5 py-1.5 text-[11px]"
                          >
                            <div>
                              <span className="font-mono-num font-bold text-[#0F2744]">{inv.email}</span>
                              <span className="text-slate-500 mr-2">
                                ({inv.role === 'admin' ? 'مشرف' : 'فرع'} ·{' '}
                                {inv.branchScopeId === 'ALL' ? 'الكل' : branches.find((b) => b.id === inv.branchScopeId)?.name || inv.branchScopeId})
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void revokeCloudInvite(inv.emailKey)}
                              className="text-red-700 hover:underline font-semibold"
                            >
                              إلغاء
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Connected Cloud Devices / Accounts */}
                  <div className="border border-slate-200 rounded-lg p-3.5 space-y-2.5 bg-slate-50">
                    <div className="font-display font-bold text-xs text-[#0F2744] flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#1D4ED8]" />
                      <span>الأجهزة والحسابات النشطة ضمن هذه المساحة ({cloudMembers.length})</span>
                    </div>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto text-[11px]">
                      {cloudMembers.map((m) => (
                        <div
                          key={m.uid}
                          className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded px-2.5 py-1.5"
                        >
                          <div>
                            <div className="font-bold text-[#0F2744]">
                              {m.displayName} <span className="font-mono-num font-normal text-slate-600">({m.email})</span>
                            </div>
                            <div className="text-slate-500">
                              الدور: {m.role === 'owner' ? 'المالك' : m.role === 'admin' ? 'مشرف' : 'عضو'} · النطاق:{' '}
                              {m.branchScopeId === 'ALL' ? 'كافة الفروع' : branches.find((b) => b.id === m.branchScopeId)?.name || m.branchScopeId}
                            </div>
                          </div>
                          {m.role !== 'owner' && cloudMember?.role === 'owner' && (
                            <button
                              type="button"
                              onClick={() => void removeCloudMember(m.uid)}
                              className="px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 font-semibold"
                            >
                              إيقاف فوري
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Installed PWA Update & Version Control Panel */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display font-bold text-sm text-[#0F2744]">
              تحديثات التطبيق المثبت وإصدار النسخة (PWA)
            </h2>
            <StatusTag
              label={isInstalled ? 'يعمل كتطبيق مستقل مثبّت' : 'يعمل عبر المتصفح'}
              tone={isInstalled ? 'blue' : 'slate'}
            />
            <span className="font-mono-num text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
              الإصدار: {appVersion}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            يتيح هذا القسم جلب أي تعديلات أو تحديثات جديدة للنظام بعد تثبيته على الكمبيوتر أو الجوال مع الاحتفاظ الكامل بالبيانات والقيود المحلية.
          </p>
          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-3">
            {lastCheckedAt && (
              <span>
                آخر فحص: <span className="font-mono-num">{formatDateTimeAr(lastCheckedAt)}</span>
              </span>
            )}
            {updateStatusNote && <span className="font-semibold text-[#1D4ED8]">{updateStatusNote}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isInstalled && <PWAInstallButton variant="card" />}
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={async () => {
              const res = await checkForUpdates();
              if (res === 'updated') {
                notify('يتوفر تحديث جديد — اضغط «تطبيق التحديث الآن»');
              } else if (res === 'up_to_date') {
                notify('التطبيق المثبت محدث بآخر نسخة');
              } else if (res === 'offline') {
                notify('أنت غير متصل — يمكنك فحص التحديثات فور عودة الشبكة', 'warning');
              }
            }}
            className="px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F2744] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#1D4ED8] ${checkingUpdate ? 'animate-spin' : ''}`} />
            <span>{checkingUpdate ? 'جاري الفحص...' : 'التحقق من وجود تحديثات'}</span>
          </button>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className={`px-4 py-2 rounded-md text-xs font-bold inline-flex items-center gap-1.5 ${
              needRefresh
                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                : 'bg-[#0F2744] hover:bg-[#16365D] text-white'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{needRefresh ? 'تطبيق التحديث الآن' : 'تحديث وإعادة تنشيط النسخة'}</span>
          </button>
        </div>
      </div>

      {/* Comprehensive System, Currencies, Printer & Exchange Rates Form */}
      <form
        onSubmit={handleSaveSystemSettings}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-5"
      >
        <h2 className="font-display font-bold text-base text-[#0F2744] border-b border-slate-200 pb-2">
          إعدادات العملات المعتمدة والنظام العام والطابعة
        </h2>

        {/* Currency Activation Section */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-display font-bold text-sm text-[#0F2744]">
                تفعيل العملات في العمليات والتقارير (دعم انقسام العملة: قديم صنعاء / جديد عدن)
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                يُفصل الريال القديم (YER) عن الريال الجديد (YER_NEW) محاسبياً في الصناديق والقيود دون خلط، مع إمكانية إضافة السعودي والدولار ومعادلة المقاصة.
              </p>
            </div>
            <div className="text-xs font-bold text-[#1D4ED8]">
              المفعّل حالياً: {enabledCurrenciesInput.map((c) => CURRENCY_LABELS[c].short).join(' · ')}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="bg-white border-2 border-[#0F2744] rounded-md px-3 py-2.5 flex items-center justify-between">
              <div>
                <div className="font-bold text-[#0F2744]">ريال يمني قديم (YER)</div>
                <div className="text-[11px] text-slate-500">طبعة صنعاء/الشمال (المرجع الموحّد)</div>
              </div>
              <input type="checkbox" checked readOnly className="pointer-events-none" />
            </div>

            <label className="bg-white border border-slate-300 hover:border-[#1D4ED8] rounded-md px-3 py-2.5 flex items-center justify-between cursor-pointer">
              <div>
                <div className="font-bold text-[#0F2744]">ريال يمني جديد (YER_NEW)</div>
                <div className="text-[11px] text-slate-500">طبعة عدن/مأرب/شبوة (مستقل محاسبياً)</div>
              </div>
              <input
                type="checkbox"
                checked={enabledCurrenciesInput.includes('YER_NEW')}
                onChange={() => toggleOptionalCurrency('YER_NEW')}
              />
            </label>

            <label className="bg-white border border-slate-300 hover:border-[#1D4ED8] rounded-md px-3 py-2.5 flex items-center justify-between cursor-pointer">
              <div>
                <div className="font-bold text-[#0F2744]">الريال السعودي (SAR)</div>
                <div className="text-[11px] text-slate-500">إظهارها في التذاكر والطرود والعهد والتقارير</div>
              </div>
              <input
                type="checkbox"
                checked={enabledCurrenciesInput.includes('SAR')}
                onChange={() => toggleOptionalCurrency('SAR')}
              />
            </label>

            <label className="bg-white border border-slate-300 hover:border-[#1D4ED8] rounded-md px-3 py-2.5 flex items-center justify-between cursor-pointer">
              <div>
                <div className="font-bold text-[#0F2744]">الدولار الأمريكي (USD)</div>
                <div className="text-[11px] text-slate-500">إظهارها في التذاكر والطرود والعهد والتقارير</div>
              </div>
              <input
                type="checkbox"
                checked={enabledCurrenciesInput.includes('USD')}
                onChange={() => toggleOptionalCurrency('USD')}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">الاسم الرسمي في الترويسة</label>
            <input
              type="text"
              value={companyNameInput}
              onChange={(e) => setCompanyNameInput(e.target.value)}
              className="w-full h-9 rounded border border-slate-300 px-2.5"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">الوصف الفرعي / الفروع</label>
            <input
              type="text"
              value={companySubtitleInput}
              onChange={(e) => setCompanySubtitleInput(e.target.value)}
              className="w-full h-9 rounded border border-slate-300 px-2.5"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">اسم الموظف / المحاسب المسؤول</label>
            <input
              type="text"
              value={operatorInput}
              onChange={(e) => setOperatorInput(e.target.value)}
              className="w-full h-9 rounded border border-slate-300 px-2.5"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">تنسيق الطباعة الافتراضي</label>
            <select
              value={printerFormatInput}
              onChange={(e) => setPrinterFormatInput(e.target.value as 'A4' | '80mm')}
              className="w-full h-9 rounded border border-slate-300 px-2.5"
            >
              <option value="A4">ورق رسمي A4 (للتقارير والكشوفات والسندات)</option>
              <option value="80mm">طابعة حرارية 80mm (للتذاكر وإيصالات الطرود)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">العملة التشغيلية الافتراضية</label>
            <select
              value={defaultCurrencyInput}
              onChange={(e) => setDefaultCurrencyInput(e.target.value as CurrencyCode)}
              className="w-full h-9 rounded border border-slate-300 px-2.5"
            >
              {enabledCurrenciesInput.map((cur) => (
                <option key={cur} value={cur}>
                  {CURRENCY_LABELS[cur].name} ({cur})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">معرف الجهاز / المحطة</label>
            <input
              type="text"
              value={deviceInput}
              onChange={(e) => setDeviceInput(e.target.value)}
              className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
            />
          </div>

          {enabledCurrenciesInput.includes('YER_NEW') && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                معامل التحويل والمقاصة (1 ر.ي قديم = X جديد)
              </label>
              <NumericInput
                min={0.1}
                step="0.01"
                value={newPerOldRateInput}
                onValueChange={setNewPerOldRateInput}
                className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-[#1D4ED8] text-right"
              />
            </div>
          )}
          {enabledCurrenciesInput.includes('USD') && (
            <>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">سعر الدولار مقابل القديم (USD → YER)</label>
                <NumericInput
                  min={1}
                  step="any"
                  value={usdRateInput}
                  onValueChange={setUsdRateInput}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-right"
                />
              </div>
              {enabledCurrenciesInput.includes('YER_NEW') && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">سعر الدولار مقابل الجديد (USD → YER_NEW)</label>
                  <NumericInput
                    min={1}
                    step="any"
                    value={usdNewInput}
                    onValueChange={setUsdNewInput}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-right"
                  />
                </div>
              )}
            </>
          )}
          {enabledCurrenciesInput.includes('SAR') && (
            <>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">سعر السعودي مقابل القديم (SAR → YER)</label>
                <NumericInput
                  min={1}
                  step="any"
                  value={sarRateInput}
                  onValueChange={setSarRateInput}
                  className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-right"
                />
              </div>
              {enabledCurrenciesInput.includes('YER_NEW') && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">سعر السعودي مقابل الجديد (SAR → YER_NEW)</label>
                  <NumericInput
                    min={1}
                    step="any"
                    value={sarNewInput}
                    onValueChange={setSarNewInput}
                    className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num font-bold text-right"
                  />
                </div>
              )}
            </>
          )}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">رابط خادم المزامنة المخصص (اختياري)</label>
            <input
              type="url"
              value={customUrlInput}
              onChange={(e) => setCustomUrlInput(e.target.value)}
              placeholder="الافتراضي: خادم النظام المدمج"
              className="w-full h-9 rounded border border-slate-300 px-2.5 font-mono-num"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block font-semibold text-slate-700 mb-1">تذييل المستندات المطبوعة</label>
            <input
              type="text"
              value={printFooterInput}
              onChange={(e) => setPrintFooterInput(e.target.value)}
              className="w-full h-9 rounded border border-slate-300 px-2.5"
            />
          </div>

          <div className="md:col-span-3 flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5">
            <input
              id="auto-print-toggle"
              type="checkbox"
              checked={autoPrintInput}
              onChange={(e) => setAutoPrintInput(e.target.checked)}
            />
            <label htmlFor="auto-print-toggle" className="text-xs font-semibold text-[#0F2744] cursor-pointer">
              تفعيل التحويل التلقائي لمربع طباعة الطابعة فور فتح أي نموذج طباعة (تذاكر / بوالص / سندات)
            </label>
          </div>

          <div className="md:col-span-3 bg-blue-50/60 border border-blue-200 rounded-lg p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-display font-bold text-sm text-[#0F2744]">
                  البنوك وشركات الصرافة المعتمدة لخيار التحويل
                </div>
                <p className="text-[11px] text-slate-600">
                  تظهر هذه القائمة في نوافذ الحجز والطرود عند اختيار الدفع بطريقة «تحويل ← بنك معتمد».
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newBankName}
                  onChange={(e) => setNewBankName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddApprovedBank();
                    }
                  }}
                  placeholder="أضف اسم بنك أو شركة صرافة..."
                  className="h-8 w-52 rounded border border-slate-300 bg-white px-2.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddApprovedBank}
                  className="h-8 px-3 rounded bg-[#0F2744] text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {approvedBanksInput.map((bank) => (
                <span
                  key={bank}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-300 bg-white text-xs font-semibold text-[#0F2744]"
                >
                  <span>{bank}</span>
                  {approvedBanksInput.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setApprovedBanksInput((prev) => prev.filter((b) => b !== bank))}
                      className="text-red-600 hover:text-red-800"
                      title="إزالة"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
        {canManageSettings && (
          <div className="flex justify-end pt-2 border-t border-slate-200">
            <button
              type="submit"
              className="px-5 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold"
            >
              حفظ إعدادات العملات والنظام والطابعة
            </button>
          </div>
        )}
      </form>

      {/* Pending Outbox Queue Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 font-display font-bold text-sm text-[#0F2744]">
          سجل العمليات المعلقة للمزامنة ({syncQueue.length})
        </div>
        <div className="overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>معرف المزامنة</th>
                <th>الوحدة / الجدول</th>
                <th>العملية</th>
                <th>معرف السجل</th>
                <th>تاريخ التسجيل المحلي</th>
              </tr>
            </thead>
            <tbody>
              {syncQueue.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-6 text-slate-500">
                    لا توجد عمليات معلقة — كافة السجلات المحلية متطابقة مع الخادم.
                  </td>
                </tr>
              ) : (
                syncQueue.map((item) => (
                  <tr key={item.id}>
                    <td className="font-mono-num text-xs">{item.id}</td>
                    <td className="font-semibold">{item.collection}</td>
                    <td>
                      <StatusTag
                        label={item.operation === 'upsert' ? 'إضافة/تحديث' : 'حذف'}
                        tone={item.operation === 'upsert' ? 'blue' : 'crimson'}
                      />
                    </td>
                    <td className="font-mono-num">{item.recordId}</td>
                    <td className="font-mono-num text-xs">{formatDateTimeAr(item.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Zero-Out System Confirmation Modal */}
      {zeroConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-red-300 rounded-xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="bg-red-800 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-200" />
                <h3 className="font-display font-bold text-base">تأكيد تصفير النظام (بدء تشغيل نظيف)</h3>
              </div>
              <button
                type="button"
                onClick={() => setZeroConfirmOpen(false)}
                className="p-1 rounded hover:bg-white/10 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-700 leading-relaxed">
                سيقوم هذا الإجراء بمسح كافة السجلات التشغيلية والمحاسبية الحالية (الرحلات، التذاكر، الطرود، عهد السائقين، التسويات اليومية، والقيود والسندات) لبدء العمل من الصفر، مع{' '}
                <strong>الإبقاء على الفروع وحسابات المستخدمين والصلاحيات</strong>.
              </p>
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetCurrenciesOnZero}
                  onChange={(e) => setResetCurrenciesOnZero(e.target.checked)}
                />
                <span className="font-semibold text-[#0F2744]">
                  إعادة تعيين العملة التشغيلية إلى الريال اليمني (YER) فقط بعد التصفير
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setZeroConfirmOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 font-semibold hover:bg-slate-50"
                >
                  تراجع
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmZeroSystem()}
                  className="px-4 py-2 rounded-md bg-red-700 hover:bg-red-800 text-white font-bold"
                >
                  تأكيد تصفير النظام الآن
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
