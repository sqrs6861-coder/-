import React from 'react';
import type {
  AccountingEntry,
  BatchPrintType,
  BlankFormType,
  BonusRecord,
  Branch,
  CurrencyCode,
  DriverCustody,
  EmploymentContract,
  Parcel,
  PayrollSheet,
  StaffMember,
  TicketBooking,
  Trip,
  ViolationRecord,
  DailySettlement,
} from '../types/erp';
import {buildDynamicContractForMember} from '../utils/contractTemplates';
import {CURRENCIES} from '../utils/closingCalculations';
import {
  CURRENCY_LABELS,
  formatDayAndDateAr,
  formatMoney,
  formatNumber,
  formatPaymentDetailLabel,
} from '../utils/formatters';

interface BlankTemplateParams {
  blankType: BlankFormType;
  paperMode: 'A4' | '80mm';
}

const CURRENCY_CHECK_LINE = '☐ YER جديد    ☐ YER قديم    ☐ SAR    ☐ USD';

export function renderBlankFormTemplate({blankType, paperMode}: BlankTemplateParams): React.ReactNode {
  switch (blankType) {
    case 'parcel_waybill': {
      if (paperMode === '80mm') {
        return (
          <div className="space-y-2.5 text-xs border border-slate-400 p-3">
            <div className="text-center border-b border-dashed border-slate-400 pb-2">
              <div className="font-bold text-sm text-[#0F2744]">نموذج بوليصة طرد وسند قبض (فارغ)</div>
              <div className="mt-1">رقم التتبع: ______________________</div>
              <div className="mt-1">سند الرسالة/الطرد: _________________</div>
              <div className="mt-1">سند القبض: _______________________</div>
            </div>
            <div className="space-y-1.5 border-b border-dashed border-slate-400 pb-2">
              <div><strong>من فرع:</strong> ________________________</div>
              <div><strong>إلى فرع:</strong> ________________________</div>
              <div><strong>المرسل:</strong> ________________________</div>
              <div><strong>الهاتف:</strong> _________________________</div>
              <div><strong>المستلم:</strong> _______________________</div>
              <div><strong>الهاتف:</strong> _________________________</div>
              <div><strong>النوع/العدد:</strong> _____________________</div>
            </div>
            <div className="space-y-1.5">
              <div><strong>الأجرة:</strong> ______________ العملة: ______</div>
              <div><strong>التحصيل (COD):</strong> _________________</div>
              <div><strong>الدفع:</strong> ☐ نقدي  ☐ تحويل  ☐ عند الاستلام</div>
              <div className="pt-2">توقيع الموظف: ____________ المرسل: ____________</div>
            </div>
          </div>
        );
      }

      return (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-3 border-2 border-[#0F2744] bg-slate-50 p-3 rounded">
            <div>
              <div className="text-slate-600 font-semibold">رقم التتبع / البوليصة</div>
              <div className="mt-2 border-b border-dashed border-slate-400 h-5" />
            </div>
            <div>
              <div className="text-slate-600 font-semibold">رقم سند الرسالة / الطرد</div>
              <div className="mt-2 border-b border-dashed border-slate-400 h-5" />
            </div>
            <div>
              <div className="text-slate-600 font-semibold">رقم سند القبض</div>
              <div className="mt-2 border-b border-dashed border-slate-400 h-5" />
            </div>
          </div>

          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={2}>بيانات المرسل وفرع الإرسال</th>
                <th colSpan={2}>بيانات المستلم وفرع الاستلام</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50 w-28">فرع الإرسال</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50 w-28">فرع الاستلام</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">اسم المرسل</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">اسم المستلم</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">هاتف المرسل</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">هاتف المستلم</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">التاريخ</td>
                <td className="h-8">____ / ____ / 202__ م</td>
                <td className="font-semibold bg-slate-50">رقم الرحلة</td>
                <td className="h-8" />
              </tr>
            </tbody>
          </table>

          <table className="erp-table">
            <thead>
              <tr>
                <th>نوع الطرد</th>
                <th>الوصف والملاحظات</th>
                <th>العدد</th>
                <th>الوزن (كجم)</th>
                <th>أجرة النقل</th>
                <th>مبلغ التحصيل (COD)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="h-12" />
                <td className="h-12" />
                <td className="h-12" />
                <td className="h-12" />
                <td className="h-12" />
                <td className="h-12" />
              </tr>
            </tbody>
          </table>

          <div className="border border-slate-300 bg-slate-50 p-3 rounded space-y-2">
            <div><strong>العملة المعتمدة:</strong> {CURRENCY_CHECK_LINE}</div>
            <div><strong>طريقة وحالة الدفع:</strong> ☐ مدفوع مسبقاً (نقدي)    ☐ تحويل بنكي/صرافة (المرجع: ______________)    ☐ الدفع عند الاستلام    ☐ آجل</div>
            <div><strong>المبلغ المدفوع عند الإرسال:</strong> __________________   |   <strong>المبلغ المتبقي عند الاستلام:</strong> __________________</div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">توقيع موظف الاستلام</div>
            <div className="border-t border-slate-400 pt-2">توقيع المرسل</div>
            <div className="border-t border-slate-400 pt-2">توقيع المستلم عند التسليم</div>
          </div>
        </div>
      );
    }

    case 'ticket': {
      if (paperMode === '80mm') {
        return (
          <div className="space-y-2.5 text-xs border border-slate-400 p-3">
            <div className="text-center border-b border-dashed border-slate-400 pb-2">
              <div className="font-bold text-sm text-[#0F2744]">تذكرة سفر راكب (نموذج فارغ)</div>
              <div className="mt-1">رقم التذكرة: _____________________</div>
              <div className="mt-1">رقم الرحلة: ______________________</div>
            </div>
            <div className="space-y-1.5 border-b border-dashed border-slate-400 pb-2">
              <div><strong>الراكب:</strong> ________________________</div>
              <div><strong>الهاتف / الهوية:</strong> _________________</div>
              <div><strong>الوجهة:</strong> ________________________</div>
              <div><strong>رقم المقعد:</strong> ______ <strong>التاريخ:</strong> __________</div>
            </div>
            <div className="space-y-1.5">
              <div><strong>الأجرة:</strong> ______________ <strong>العملة:</strong> ______</div>
              <div><strong>الدفع:</strong> ☐ نقدي  ☐ تحويل  ☐ آجل</div>
              <div className="pt-2">توقيع المكتب: _____________________</div>
            </div>
          </div>
        );
      }

      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>تذكرة سفر وإيصال حجز راكب — نموذج ورقي فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رقم التذكرة</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">نوع الحجز</td>
                <td>☐ مرتبط برحلة    ☐ حجز عام حسب الوجهة</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">رقم الرحلة</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">خط السير / الوجهة</td>
                <td className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">تاريخ ووقت الانطلاق</td>
                <td>____ / ____ / 202__ · ____:____</td>
                <td className="font-semibold bg-slate-50">الحافلة واللوحة</td>
                <td className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">اسم الراكب الكامل</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">رقم المقعد</td>
                <td className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">هاتف الراكب</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">رقم الهوية / الجواز</td>
                <td className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">قيمة التذكرة والعملة</td>
                <td>المبلغ: ______________ | {CURRENCY_CHECK_LINE}</td>
                <td className="font-semibold bg-slate-50">مكتب الإصدار</td>
                <td className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">طريقة الدفع</td>
                <td colSpan={3}>☐ نقدي بالكامل   ☐ عند الركوب/النزول (المدفوع: _________ المتبقي: _________)   ☐ تحويل (المرجع: _________)   ☐ آجل</td>
              </tr>
            </tbody>
          </table>
          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">توقيع موظف المكتب</div>
            <div className="border-t border-slate-400 pt-2">توقيع الراكب</div>
            <div className="border-t border-slate-400 pt-2">اعتماد مشرف الحركة</div>
          </div>
        </div>
      );
    }

    case 'trip_manifest':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رقم الرحلة</td>
                <td className="w-32 h-8" />
                <td className="font-semibold bg-slate-50">خط السير</td>
                <td className="w-40 h-8" />
                <td className="font-semibold bg-slate-50">تاريخ ووقت الانطلاق</td>
                <td>____ / ____ / 202__ · ____:____</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">المركبة / اللوحة</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">السائق</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">هاتف السائق</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">فرع الانطلاق</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">فرع الوصول</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">العملة المعتمدة</td>
                <td>{CURRENCY_CHECK_LINE}</td>
              </tr>
            </tbody>
          </table>

          <div className="font-display font-bold text-sm text-[#0F2744]">أولاً: كشف الركاب والتذاكر (فارغ للتعبئة اليدوية)</div>
          <table className="erp-table">
            <thead>
              <tr>
                <th>م</th>
                <th>رقم التذكرة</th>
                <th>المقعد</th>
                <th>اسم الراكب</th>
                <th>الهاتف</th>
                <th>فرع الحجز</th>
                <th>الأجرة</th>
                <th>الدفع / المرجع</th>
                <th>ملاحظات</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({length: 12}, (_, i) => (
                <tr key={i}>
                  <td className="font-mono-num text-center h-7">{i + 1}</td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
          </table>

          <div className="font-display font-bold text-sm text-[#0F2744]">ثانياً: كشف الطرود المحمّلة على الرحلة</div>
          <table className="erp-table">
            <thead>
              <tr>
                <th>م</th>
                <th>رقم البوليصة / السند</th>
                <th>من ← إلى</th>
                <th>المرسل / المستلم</th>
                <th>النوع والعدد</th>
                <th>الأجرة</th>
                <th>تحصيل COD</th>
                <th>حالة الدفع</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({length: 6}, (_, i) => (
                <tr key={i}>
                  <td className="font-mono-num text-center h-7">{i + 1}</td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
          </table>

          <div className="grid grid-cols-4 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">مشرف الحركة والرحلات</div>
            <div className="border-t border-slate-400 pt-2">موظف الطرود والشحن</div>
            <div className="border-t border-slate-400 pt-2">أمين الصندوق</div>
            <div className="border-t border-slate-400 pt-2">توقيع السائق بالاستلام</div>
          </div>
        </div>
      );

    case 'custody_sheet':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>سند وكشف عهدة سائق مالية — نموذج فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رقم العهدة</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">التاريخ</td>
                <td>____ / ____ / 202__ م</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">اسم السائق</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">رقم الهاتف</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الفرع الصارف</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">رقم الرحلة المرتبطة</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">مبلغ العهدة الافتتاحي</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">العملة المعتمدة</td>
                <td>{CURRENCY_CHECK_LINE}</td>
              </tr>
            </tbody>
          </table>

          <table className="erp-table">
            <thead>
              <tr>
                <th>م</th>
                <th>التاريخ</th>
                <th>النوع (تحصيل / مصروف)</th>
                <th>البند</th>
                <th>البيان التفصيلي</th>
                <th>رقم السند/الفاتورة</th>
                <th>المبلغ</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({length: 10}, (_, i) => (
                <tr key={i}>
                  <td className="font-mono-num text-center h-7">{i + 1}</td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>إجمالي المحصلات (+): ________________</td>
                <td colSpan={2}>إجمالي المصروفات (−): ________________</td>
                <td>صافي الذمة: ________________</td>
              </tr>
            </tfoot>
          </table>

          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">توقيع السائق المستلم للعهدة</div>
            <div className="border-t border-slate-400 pt-2">أمين الصندوق / المحاسب</div>
            <div className="border-t border-slate-400 pt-2">اعتماد مدير الفرع / المركز</div>
          </div>
        </div>
      );

    case 'settlement_report':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>نموذج إقفال وتسوية صندوق فرع يومي (فارغ)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رقم التسوية</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">التاريخ</td>
                <td>____ / ____ / 202__ م</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الفرع / المكتب</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">المُعد / أمين الصندوق</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">مرجع التوريد / الحوالة</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">البنك / الصرافة المستلمة</td>
                <td className="h-8" />
              </tr>
            </tbody>
          </table>

          <table className="erp-table">
            <thead>
              <tr>
                <th>العملة</th>
                <th>إيراد التذاكر</th>
                <th>إيراد الطرود</th>
                <th>مصروفات الفرع</th>
                <th>الصافي المتوقع</th>
                <th>المبلغ المورد فعلياً</th>
                <th>الفارق (+ / −)</th>
              </tr>
            </thead>
            <tbody>
              {(['ريال يمني جديد (YER_NEW)', 'ريال يمني قديم (YER)', 'ريال سعودي (SAR)', 'دولار أمريكي (USD)'] as const).map((label) => (
                <tr key={label}>
                  <td className="font-semibold h-9">{label}</td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border border-slate-300 rounded p-3 space-y-2">
            <div><strong>نتيجة المراجعة والمطابقة في المركز الرئيسي:</strong> ☐ معتمد ومطابق    ☐ يوجد فرق للتسوية    ☐ قيد المراجعة</div>
            <div><strong>ملاحظات المراجع والمحاسب العام:</strong> _______________________________________________________________________</div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">أمين صندوق الفرع / المُعد</div>
            <div className="border-t border-slate-400 pt-2">المحاسب العام للمركز</div>
            <div className="border-t border-slate-400 pt-2">اعتماد الإدارة التنفيذية</div>
          </div>
        </div>
      );

    case 'voucher':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>سند مالي رسمي (☐ سند قبض   ☐ سند صرف   ☐ قيد عهدة   ☐ قيد تسوية) — نموذج فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رقم السند</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">التاريخ</td>
                <td>____ / ____ / 202__ م</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الفرع</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">تصنيف الحساب</td>
                <td>☐ صندوق فرع  ☐ سائق  ☐ موظف  ☐ عميل/مرسل  ☐ إيرادات  ☐ مصروفات</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الطرف / المستفيد / المودع</td>
                <td colSpan={3} className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">تصنيف المصروف (لسند الصرف)</td>
                <td colSpan={3}>☐ وقود وديزل  ☐ صيانة وإصلاح  ☐ رواتب وأجور  ☐ إيجارات  ☐ ضيافة  ☐ قرطاسية واتصالات  ☐ أخرى: ____________</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">المبلغ رقماً</td>
                <td className="h-10" />
                <td className="font-semibold bg-slate-50">العملة</td>
                <td>{CURRENCY_CHECK_LINE}</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">المبلغ كتابةً</td>
                <td colSpan={3} className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">البيان التفصيلي (وذلك عن)</td>
                <td colSpan={3} className="h-16" />
              </tr>
            </tbody>
          </table>

          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">إعداد / أمين الصندوق</div>
            <div className="border-t border-slate-400 pt-2">توقيع المستلم / المودع</div>
            <div className="border-t border-slate-400 pt-2">اعتماد الإدارة المالية</div>
          </div>
        </div>
      );

    case 'employment_contract':
      return (
        <div className="space-y-4 text-xs leading-relaxed">
          <div className="text-center border border-[#0F2744] bg-slate-50 p-3 rounded">
            <div className="font-display font-bold text-base text-[#0F2744]">نموذج عقد عمل وتكليف وظيفي — سليم للنقل الداخلي والطرود (فارغ)</div>
            <div className="text-slate-600 mt-1">رقم العقد: ___________________   |   تاريخ التحرير: ____ / ____ / 202__ م   |   الفرع: ___________________</div>
          </div>

          <div className="border border-slate-300 rounded p-3 space-y-2">
            <div><strong>الطرف الأول:</strong> شركة/منشأة سليم للنقل الداخلي والطرود، ويمثلها الإدارة العامة.</div>
            <div><strong>الطرف الثاني:</strong> الاسم الكامل: _______________________________________ | الرقم الوظيفي: _____________</div>
            <div>رقم الهوية/الجواز: ________________________ | الهاتف: __________________ | المسمى الوظيفي: _______________________</div>
            <div>القسم/الإدارة: _______________________ | الراتب الشهري المتفق عليه: _________________ ({CURRENCY_CHECK_LINE})</div>
            <div>تاريخ المباشرة: ____ / ____ / 202__ م | تاريخ الانتهاء: ____ / ____ / 202__ م | مدة العقد: ______ شهراً | تجديد تلقائي: ☐ نعم ☐ لا</div>
          </div>

          <div className="border border-slate-300 rounded p-3 space-y-2">
            <div className="font-bold text-[#0F2744]">أولاً: المهام والمسؤوليات الوظيفية:</div>
            <div className="border-b border-dashed border-slate-300 h-6" />
            <div className="border-b border-dashed border-slate-300 h-6" />
            <div className="border-b border-dashed border-slate-300 h-6" />
            <div className="font-bold text-[#0F2744] pt-2">ثانياً: الضوابط النظامية وسرية البيانات والصلاحيات:</div>
            <p className="text-slate-700">
              يلتزم الطرف الثاني بالعمل وفق هيكل الصلاحيات المعتمد، وعدم مشاركة بيانات الدخول أو استخدام حساب الغير، وتوثيق كافة العمليات والسندات والمحصلات في النظام الرسمي فور حدوثها، والمحافظة على سرية بيانات العملاء والعقود والأرصدة المالية، والالتزام بلائحة المخالفات والجزاءات المعتمدة لدى منشأة سليم للنقل.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-6 pt-6 text-center">
            <div className="border border-slate-300 rounded p-3">
              <div className="font-bold text-[#0F2744]">توقيع الطرف الأول (الإدارة العامة / المدير العام)</div>
              <div className="mt-6 border-t border-slate-400 pt-2">الاسم والتوقيع</div>
            </div>
            <div className="border border-slate-300 rounded p-3">
              <div className="font-bold text-[#0F2744]">توقيع الطرف الثاني (الموظف / السائق)</div>
              <div className="mt-6 border-t border-slate-400 pt-2">الاسم والتوقيع والبصمة</div>
            </div>
          </div>
        </div>
      );

    case 'violation_notice':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>محضر رصد مخالفة تشغيلية / إدارية وإشعار جزاء — نموذج فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رقم المخالفة</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">تاريخ الواقعة</td>
                <td>____ / ____ / 202__ م</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">اسم الموظف / السائق</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">الفئة / الفرع</td>
                <td>☐ سائق   ☐ موظف   | الفرع: ______________</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">تصنيف المخالفة</td>
                <td colSpan={3}>☐ رحلة وتشغيل   ☐ طرود وتسليم   ☐ عهدة مالية   ☐ تسوية وعجز فرع   ☐ إدارية وانضباط</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">درجة الجزاء</td>
                <td colSpan={3}>☐ تنبيه إداري   ☐ إنذار كتابي   ☐ خصم مالي   ☐ إيقاف مؤقت   ☐ إحالة للتحقيق</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">مبلغ الغرامة/الخصم</td>
                <td>_______________________</td>
                <td className="font-semibold bg-slate-50">العملة</td>
                <td>{CURRENCY_CHECK_LINE}</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">عنوان المخالفة والمرجع</td>
                <td colSpan={3} className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الوصف والتفاصيل</td>
                <td colSpan={3} className="h-16" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الإجراء المتخذ والتوجيه</td>
                <td colSpan={3} className="h-12" />
              </tr>
            </tbody>
          </table>

          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">راصد المخالفة / المشرف</div>
            <div className="border-t border-slate-400 pt-2">توقيع الموظف / السائق بالعلم</div>
            <div className="border-t border-slate-400 pt-2">اعتماد الإدارة والمحاسبة</div>
          </div>
        </div>
      );

    case 'daily_report':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>التقرير اليومي الشامل والإقفال المالي والتشغيلي — نموذج فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">التاريخ</td>
                <td>____ / ____ / 202__ م</td>
                <td className="font-semibold bg-slate-50">نطاق الفرع</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">عدد الرحلات / الركاب</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">عدد الطرود / العهد</td>
                <td className="h-8" />
              </tr>
            </tbody>
          </table>

          <table className="erp-table">
            <thead>
              <tr>
                <th>العملة</th>
                <th>إيراد التذاكر</th>
                <th>إيراد الطرود</th>
                <th>مصروفات الفرع</th>
                <th>صافي العهد</th>
                <th>الصافي النقدي المطلوب</th>
                <th>المبلغ المورد</th>
                <th>الفارق</th>
              </tr>
            </thead>
            <tbody>
              {(['ريال يمني جديد', 'ريال يمني قديم', 'ريال سعودي', 'دولار أمريكي'] as const).map((lbl) => (
                <tr key={lbl}>
                  <td className="font-semibold h-9">{lbl}</td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border border-slate-300 rounded p-3 space-y-2">
            <div className="font-bold text-[#0F2744]">ملاحظات الإقفال اليومي والمطابقة:</div>
            <div className="border-b border-dashed border-slate-300 h-6" />
            <div className="border-b border-dashed border-slate-300 h-6" />
          </div>

          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">أمين الصندوق / مُعد التقرير</div>
            <div className="border-t border-slate-400 pt-2">المحاسب العام للمركز</div>
            <div className="border-t border-slate-400 pt-2">اعتماد الإدارة العليا</div>
          </div>
        </div>
      );

    case 'bonus_voucher':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>قرار وسند اعتماد وصرف مكافأة وحافز تشجيعي — نموذج فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رقم السند / القرار</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">التاريخ / الشهر</td>
                <td>____ / ____ / 202__ م (شهر: ________)</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الموظف / السائق</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">الرقم الوظيفي / الفرع</td>
                <td className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">نوع المكافأة</td>
                <td colSpan={3}>☐ حافز أداء   ☐ مكافأة التزام   ☐ بدل رحلات إضافية   ☐ مكافأة استثنائية   ☐ عيدية/أخرى</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">المبلغ والعملة</td>
                <td>_______________________</td>
                <td className="font-semibold bg-slate-50">العملة</td>
                <td>{CURRENCY_CHECK_LINE}</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">آلية الصرف</td>
                <td colSpan={3}>☐ صرف فوري بسند صرف   ☐ ترحيل وإدراج في كشف الراتب الشهري</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">المبرر والبيان</td>
                <td colSpan={3} className="h-14" />
              </tr>
            </tbody>
          </table>
          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">الشؤون الإدارية والموارد البشرية</div>
            <div className="border-t border-slate-400 pt-2">توقيع المستفيد بالاستلام</div>
            <div className="border-t border-slate-400 pt-2">اعتماد الإدارة العامة والمالية</div>
          </div>
        </div>
      );

    case 'payroll_sheet':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>كشف استحقاق وصرف المرتبات الشهرية — نموذج فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رقم الكشف</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">الشهر / الفترة</td>
                <td>________ / 202__ م</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الفرع / النطاق</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">العملة</td>
                <td>{CURRENCY_CHECK_LINE}</td>
              </tr>
            </tbody>
          </table>
          <table className="erp-table">
            <thead>
              <tr>
                <th>م</th>
                <th>الرقم الوظيفي</th>
                <th>الاسم الكامل</th>
                <th>الراتب الأساسي</th>
                <th>المكافآت (+)</th>
                <th>البدلات (+)</th>
                <th>الجزاءات (−)</th>
                <th>سلف/أخرى (−)</th>
                <th>الصافي المستحق</th>
                <th>التوقيع</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({length: 10}, (_, i) => (
                <tr key={i}>
                  <td className="font-mono-num text-center h-8">{i + 1}</td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>الإجمالي العام للكشف</td>
                <td />
                <td />
                <td />
                <td />
                <td />
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">إعداد الموارد البشرية</div>
            <div className="border-t border-slate-400 pt-2">مراجعة الحسابات والرقابة</div>
            <div className="border-t border-slate-400 pt-2">اعتماد المدير العام</div>
          </div>
        </div>
      );

    case 'account_statement':
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>كشف حساب تفصيلي (عميل / موظف / سائق) — نموذج فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">الاسم / الحساب</td>
                <td className="h-8" />
                <td className="font-semibold bg-slate-50">رقم الهاتف / الكود</td>
                <td className="h-8" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">الفترة من — إلى</td>
                <td>____/____/202__ إلى ____/____/202__</td>
                <td className="font-semibold bg-slate-50">العملة</td>
                <td>{CURRENCY_CHECK_LINE}</td>
              </tr>
            </tbody>
          </table>
          <table className="erp-table">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>المصدر / السند</th>
                <th>المرجع</th>
                <th>البيان التفصيلي</th>
                <th>مدين (+)</th>
                <th>دائن (−)</th>
                <th>الرصيد</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({length: 12}, (_, i) => (
                <tr key={i}>
                  <td className="h-7" />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>الإجمالي والرصيد الختامي</td>
                <td />
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">المحاسب المختص</div>
            <div className="border-t border-slate-400 pt-2">توقيع صاحب الحساب بالمطابقة</div>
            <div className="border-t border-slate-400 pt-2">اعتماد الرقابة المالية</div>
          </div>
        </div>
      );

    case 'branch_record':
    default:
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th colSpan={4}>بطاقة تسجيل / تقييم فرع ونقطة استلام — نموذج فارغ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold bg-slate-50">رمز الفرع</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">اسم الفرع / النقطة</td>
                <td className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">المدينة / المحافظة</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">نوع الموقع</td>
                <td>☐ مركز رئيسي   ☐ فرع   ☐ نقطة استلام</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">المسؤول / مدير الفرع</td>
                <td className="h-9" />
                <td className="font-semibold bg-slate-50">رقم الهاتف</td>
                <td className="h-9" />
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">العملة الافتراضية</td>
                <td>{CURRENCY_CHECK_LINE}</td>
                <td className="font-semibold bg-slate-50">الحالة التشغيلية</td>
                <td>☐ نشط ومفتوح   ☐ نقطة مغلقة مؤقتاً</td>
              </tr>
              <tr>
                <td className="font-semibold bg-slate-50">العنوان التفصيلي</td>
                <td colSpan={3} className="h-12" />
              </tr>
            </tbody>
          </table>

          <div className="grid grid-cols-2 gap-4 pt-6 text-center">
            <div className="border-t border-slate-400 pt-2">مدير الفرع / المسؤول</div>
            <div className="border-t border-slate-400 pt-2">اعتماد الإدارة العامة والعمليات</div>
          </div>
        </div>
      );
  }
}

interface BatchPrintData {
  batchType: BatchPrintType;
  recordIds?: string[];
  branches: Branch[];
  trips: Trip[];
  bookings: TicketBooking[];
  parcels: Parcel[];
  custodies: DriverCustody[];
  settlements: DailySettlement[];
  accounting: AccountingEntry[];
  staff: StaffMember[];
  contracts: EmploymentContract[];
  violations: ViolationRecord[];
  bonuses?: BonusRecord[];
  payrolls?: PayrollSheet[];
}

export function renderBatchPrintDocument(data: BatchPrintData): React.ReactNode {
  const {batchType, recordIds, branches, trips, bookings, parcels, custodies, settlements, accounting, staff, contracts, violations, bonuses = [], payrolls = []} = data;
  const getBranchName = (id?: string) => branches.find((b) => b.id === id)?.name || id || '—';
  const filterByIds = <T extends {id: string}>(list: T[]): T[] => {
    if (!recordIds || recordIds.length === 0) return list;
    const set = new Set(recordIds);
    return list.filter((item) => set.has(item.id));
  };

  switch (batchType) {
    case 'parcels': {
      const list = filterByIds(parcels);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد طرود محددة للطباعة.</p>;
      return (
        <div className="space-y-4 text-xs">
          {list.map((parcel, idx) => (
            <div
              key={parcel.id}
              className={`border-2 border-[#0F2744] rounded-lg p-3 space-y-2.5 bg-white ${
                idx > 0 && idx % 2 === 0 ? 'print-page-break' : ''
              }`}
              style={{breakInside: 'avoid'}}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 px-3 py-2 rounded border border-slate-300">
                <div className="font-bold text-[#0F2744]">
                  بوليصة رقم #{idx + 1}: <span className="font-mono-num">{parcel.trackingNumber}</span>
                  {parcel.parcelVoucherNumber && (
                    <span className="mr-2 font-mono-num text-[11px]">(سند طرد: {parcel.parcelVoucherNumber})</span>
                  )}
                  {parcel.receiptVoucherNumber && (
                    <span className="mr-2 font-mono-num text-[11px] text-[#1D4ED8]">(سند قبض: {parcel.receiptVoucherNumber})</span>
                  )}
                </div>
                <div className="font-mono-num font-semibold text-slate-600">
                  {formatDayAndDateAr(parcel.createdAt)} — {parcel.status}
                </div>
              </div>
              <table className="erp-table">
                <tbody>
                  <tr>
                    <td className="font-semibold bg-slate-50">من فرع</td>
                    <td>{getBranchName(parcel.senderBranchId)}</td>
                    <td className="font-semibold bg-slate-50">إلى فرع</td>
                    <td>{getBranchName(parcel.receiverBranchId)}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold bg-slate-50">المرسل</td>
                    <td className="font-bold">{parcel.senderName} ({parcel.senderPhone})</td>
                    <td className="font-semibold bg-slate-50">المستلم</td>
                    <td className="font-bold">{parcel.receiverName} ({parcel.receiverPhone})</td>
                  </tr>
                  <tr>
                    <td className="font-semibold bg-slate-50">المحتوى</td>
                    <td>{parcel.parcelType} ({parcel.quantity} قطعة / {parcel.weightKg} كجم)</td>
                    <td className="font-semibold bg-slate-50">الأجرة / التحصيل</td>
                    <td className="font-mono-num font-bold">
                      {formatMoney(parcel.shippingFee, parcel.currency)}
                      {parcel.codAmount > 0 ? ` + COD ${formatMoney(parcel.codAmount, parcel.currency)}` : ''} — {parcel.paymentType}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="grid grid-cols-3 gap-4 pt-3 text-center text-[11px]">
                <div className="border-t border-slate-300 pt-1">توقيع الموظف</div>
                <div className="border-t border-slate-300 pt-1">توقيع المرسل</div>
                <div className="border-t border-slate-300 pt-1">توقيع المستلم</div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    case 'tickets': {
      const list = filterByIds(bookings);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد تذاكر للطباعة.</p>;
      return (
        <div className="space-y-3 text-xs">
          {list.map((t, idx) => {
            const trip = t.tripId ? trips.find((x) => x.id === t.tripId) : undefined;
            const routeText = trip
              ? trip.routeLabel
              : `${getBranchName(t.originBranchId || t.branchId)} ← ${getBranchName(t.destinationBranchId)}`;
            return (
              <div
                key={t.id}
                className="border-2 border-[#0F2744] rounded-lg p-3 space-y-2 bg-white"
                style={{breakInside: 'avoid'}}
              >
                <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 rounded border border-slate-300">
                  <span className="font-bold text-[#0F2744]">
                    #{idx + 1} · {t.bookingType === 'general' ? 'حجز عام' : 'تذكرة راكب'} — <span className="font-mono-num">{t.ticketNumber}</span>
                  </span>
                  <span className="font-bold text-[#1D4ED8]">{t.status}</span>
                </div>
                <table className="erp-table">
                  <tbody>
                    <tr>
                      <td className="font-semibold bg-slate-50">الراكب</td>
                      <td className="font-bold">{t.passengerName} ({t.passengerPhone})</td>
                      <td className="font-semibold bg-slate-50">المقعد / الرحلة</td>
                      <td className="font-mono-num">{t.seatNumber ? `مقعد #${t.seatNumber}` : 'حجز عام'} · {trip?.tripNumber || 'غير محدد'}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold bg-slate-50">المسار / الوجهة</td>
                      <td>{routeText}</td>
                      <td className="font-semibold bg-slate-50">الأجرة والدفع</td>
                      <td className="font-mono-num font-bold">
                        {formatMoney(t.fareAmount, t.currency)} — {formatPaymentDetailLabel({
                          paymentMethod: t.paymentMethod,
                          cashPaymentMode: t.cashPaymentMode,
                          paidNowAmount: t.paidNowAmount,
                          remainingAmount: t.remainingAmount,
                          currency: t.currency,
                        })}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      );
    }

    case 'trips': {
      const list = filterByIds(trips);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد رحلات للطباعة.</p>;
      return (
        <div className="space-y-4 text-xs">
          {list.map((trip, idx) => {
            const tripTkts = bookings.filter((b) => b.tripId === trip.id && b.status !== 'ملغي');
            const tripPrcs = parcels.filter((p) => p.tripId === trip.id);
            const tRev = tripTkts.reduce((s, b) => s + b.fareAmount, 0);
            const pRev = tripPrcs.reduce((s, p) => s + p.shippingFee, 0);
            return (
              <div
                key={trip.id}
                className={`border-2 border-[#0F2744] rounded-lg p-3 space-y-2.5 bg-white ${
                  idx > 0 && idx % 2 === 0 ? 'print-page-break' : ''
                }`}
                style={{breakInside: 'avoid'}}
              >
                <div className="flex flex-wrap items-center justify-between bg-[#0F2744] text-white px-3 py-2 rounded">
                  <span className="font-bold">كشف رحلة #{idx + 1}: {trip.tripNumber} — {trip.routeLabel}</span>
                  <span className="font-mono-num">{trip.departureDate} · {trip.departureTime} ({trip.status})</span>
                </div>
                <table className="erp-table">
                  <tbody>
                    <tr>
                      <td className="font-semibold bg-slate-50">السائق</td>
                      <td className="font-bold">{trip.driverName} ({trip.driverPhone})</td>
                      <td className="font-semibold bg-slate-50">المركبة</td>
                      <td>{trip.vehicleCode} ({trip.vehiclePlate})</td>
                    </tr>
                    <tr>
                      <td className="font-semibold bg-slate-50">الركاب / المقاعد</td>
                      <td className="font-mono-num font-bold">{tripTkts.length} / {trip.totalSeats} (تذاكر: {formatMoney(tRev, trip.currency)})</td>
                      <td className="font-semibold bg-slate-50">الطرود المحملة</td>
                      <td className="font-mono-num font-bold">{tripPrcs.length} طرد (أجور: {formatMoney(pRev, trip.currency)})</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      );
    }

    case 'custodies': {
      const list = filterByIds(custodies);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد عهد للطباعة.</p>;
      return (
        <div className="space-y-4 text-xs">
          {list.map((c, idx) => (
            <div
              key={c.id}
              className="border-2 border-[#0F2744] rounded-lg p-3 space-y-2 bg-white"
              style={{breakInside: 'avoid'}}
            >
              <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 rounded border border-slate-300">
                <span className="font-bold text-[#0F2744]">
                  #{idx + 1} · عهدة <span className="font-mono-num">{c.custodyNumber}</span> — {c.driverName}
                </span>
                <span className="font-bold">{c.status}</span>
              </div>
              <table className="erp-table">
                <tbody>
                  <tr>
                    <td className="font-semibold bg-slate-50">الفرع</td>
                    <td>{getBranchName(c.branchId)}</td>
                    <td className="font-semibold bg-slate-50">العهدة الافتتاحية</td>
                    <td className="font-mono-num font-bold">{formatMoney(c.openingAdvance, c.currency)}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold bg-slate-50">المحصلات / المصروفات</td>
                    <td className="font-mono-num">
                      محصل: {formatMoney(c.collectedAmount, c.currency)} | مصروف: {formatMoney(c.approvedExpenses, c.currency)}
                    </td>
                    <td className="font-semibold bg-slate-50">صافي الذمة</td>
                    <td className="font-mono-num font-bold text-[#1D4ED8]">{formatMoney(c.netBalance, c.currency)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
        </div>
      );
    }

    case 'settlements': {
      const list = filterByIds(settlements);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد تسويات للطباعة.</p>;
      return (
        <div className="space-y-4 text-xs">
          {list.map((s, idx) => (
            <div
              key={s.id}
              className="border-2 border-[#0F2744] rounded-lg p-3 space-y-2 bg-white"
              style={{breakInside: 'avoid'}}
            >
              <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 rounded border border-slate-300">
                <span className="font-bold text-[#0F2744]">
                  #{idx + 1} · تسوية <span className="font-mono-num">{s.settlementNumber}</span> — {getBranchName(s.branchId)} ({s.date})
                </span>
                <span className="font-bold">{s.reviewStatus}</span>
              </div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>العملة</th>
                    <th>تذاكر</th>
                    <th>طرود</th>
                    <th>مصروفات</th>
                    <th>الصافي المتوقع</th>
                    <th>المورد فعلياً</th>
                    <th>الفارق</th>
                  </tr>
                </thead>
                <tbody>
                  {s.currencyTotals.map((ct) => (
                    <tr key={ct.currency}>
                      <td className="font-semibold">{CURRENCY_LABELS[ct.currency].short}</td>
                      <td className="font-mono-num">{formatMoney(ct.ticketRevenue, ct.currency)}</td>
                      <td className="font-mono-num">{formatMoney(ct.parcelRevenue, ct.currency)}</td>
                      <td className="font-mono-num">{formatMoney(ct.branchExpenses, ct.currency)}</td>
                      <td className="font-mono-num font-bold">{formatMoney(ct.expectedNet, ct.currency)}</td>
                      <td className="font-mono-num font-bold">{formatMoney(ct.remittedAmount, ct.currency)}</td>
                      <td className="font-mono-num font-bold">{formatMoney(ct.variance, ct.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      );
    }

    case 'vouchers': {
      const list = filterByIds(accounting);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد سندات للطباعة.</p>;
      return (
        <div className="space-y-3 text-xs">
          {list.map((v, idx) => {
            const amount = v.debit > 0 ? v.debit : v.credit;
            return (
              <div
                key={v.id}
                className="border border-[#0F2744] rounded-lg p-3 space-y-2 bg-white"
                style={{breakInside: 'avoid'}}
              >
                <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 rounded border border-slate-300">
                  <span className="font-bold text-[#0F2744]">
                    #{idx + 1} · {v.voucherType} — رقم <span className="font-mono-num">{v.voucherNumber}</span>
                  </span>
                  <span className="font-mono-num font-semibold">{v.date} — {getBranchName(v.branchId)}</span>
                </div>
                <table className="erp-table">
                  <tbody>
                    <tr>
                      <td className="font-semibold bg-slate-50 w-28">الطرف / الحساب</td>
                      <td className="font-bold">{v.partyName} ({v.accountPartyType})</td>
                      <td className="font-semibold bg-slate-50 w-24">المبلغ</td>
                      <td className="font-mono-num font-bold text-[#0F2744]">{formatMoney(amount, v.currency)}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold bg-slate-50">البيان</td>
                      <td colSpan={3}>{v.description}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="grid grid-cols-3 gap-4 pt-3 text-center text-[10px]">
                  <div className="border-t border-slate-300 pt-1">المُعد ({v.createdBy})</div>
                  <div className="border-t border-slate-300 pt-1">المستلم / المودع</div>
                  <div className="border-t border-slate-300 pt-1">الاعتماد المالي</div>
                </div>
              </div>
            );
          })}
          <table className="erp-table">
            <tfoot>
              {CURRENCIES.filter((cur) => list.some((a) => a.currency === cur)).map((cur) => {
                const sub = list.filter((a) => a.currency === cur);
                const d = sub.reduce((s, a) => s + a.debit, 0);
                const c = sub.reduce((s, a) => s + a.credit, 0);
                return (
                  <tr key={cur}>
                    <td>إجمالي السندات ({CURRENCY_LABELS[cur].name} — {sub.length} سند)</td>
                    <td className="font-mono-num">مدين: {formatMoney(d, cur)}</td>
                    <td className="font-mono-num">دائن: {formatMoney(c, cur)}</td>
                    <td className="font-mono-num">الصافي: {formatMoney(d - c, cur)}</td>
                  </tr>
                );
              })}
            </tfoot>
          </table>
        </div>
      );
    }

    case 'contracts': {
      const list = filterByIds(contracts);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد عقود عمل للطباعة.</p>;
      return (
        <div className="space-y-6 text-xs">
          {list.map((c, idx) => {
            const member = staff.find((s) => s.id === c.staffId);
            const branchObj = branches.find((b) => b.id === c.branchId);
            const brName = branchObj?.name || c.branchId || '—';
            const dynamic = member
              ? buildDynamicContractForMember(member, undefined, branchObj, contracts.length, {
                  contractId: c.id,
                  contractNumber: c.contractNumber,
                })
              : undefined;
            const jobTitle = c.jobTitle || member?.jobTitle || dynamic?.jobTitle || 'موظف تشغيلي';
            return (
              <div
                key={c.id}
                className={`border-2 border-[#0F2744] rounded-lg p-4 space-y-3 bg-white ${
                  idx < list.length - 1 ? 'print-page-break' : ''
                }`}
              >
                <div className="text-center bg-slate-100 border border-slate-300 rounded p-2.5">
                  <div className="font-display font-bold text-sm text-[#0F2744]">
                    عقد رقم {c.contractNumber} — {c.contractTitle}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    الطرف الثاني: {c.staffName} ({jobTitle}) — {brName} · الحالة: {c.status}
                  </div>
                </div>
                <table className="erp-table">
                  <tbody>
                    <tr>
                      <td className="font-semibold bg-slate-50">تاريخ البداية</td>
                      <td className="font-mono-num">{c.startDate || 'غير محدد'}</td>
                      <td className="font-semibold bg-slate-50">تاريخ النهاية</td>
                      <td className="font-mono-num">{c.endDate || 'غير محدد'}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold bg-slate-50">الراتب المتفق عليه</td>
                      <td className="font-mono-num font-bold">{formatMoney(c.agreedSalary, c.currency)}</td>
                      <td className="font-semibold bg-slate-50">المدة / التجديد</td>
                      <td>{c.durationMonths} شهر ({c.autoRenewAnnual ? 'تجديد تلقائي' : 'محدد المدة'})</td>
                    </tr>
                  </tbody>
                </table>
                <div className="border border-slate-300 rounded p-2.5 space-y-1.5 leading-relaxed">
                  <div><strong>المسؤوليات:</strong> {c.responsibilities || dynamic?.responsibilities || '—'}</div>
                  <div><strong>الشروط والالتزامات:</strong> {c.terms}</div>
                </div>
                <div className="grid grid-cols-2 gap-6 pt-4 text-center">
                  <div className="border-t border-slate-400 pt-2">توقيع الطرف الأول (الإدارة العامة)</div>
                  <div className="border-t border-slate-400 pt-2">توقيع الطرف الثاني ({c.staffName})</div>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    case 'staff': {
      const list = filterByIds(staff);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد ملفات موظفين للطباعة.</p>;
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th>م</th>
                <th>الرقم الوظيفي</th>
                <th>الاسم الكامل</th>
                <th>الفئة</th>
                <th>المسمى الوظيفي</th>
                <th>الفرع</th>
                <th>الهاتف</th>
                <th>الهوية / الرخصة</th>
                <th>الراتب الشهري</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {list.map((s, idx) => (
                <tr key={s.id}>
                  <td className="font-mono-num">{idx + 1}</td>
                  <td className="font-mono-num font-bold">{s.employeeCode}</td>
                  <td className="font-bold">{s.fullName}</td>
                  <td>{s.category}</td>
                  <td>{s.jobTitle}</td>
                  <td>{getBranchName(s.branchId)}</td>
                  <td className="font-mono-num">{s.phone}</td>
                  <td className="font-mono-num">{s.nationalIdNumber || s.licenseNumber || '—'}</td>
                  <td className="font-mono-num font-bold">{formatMoney(s.monthlySalary, s.currency)}</td>
                  <td>{s.isActive ? 'نشط' : 'موقوف'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {CURRENCIES.filter((cur) => list.some((s) => s.currency === cur)).map((cur) => {
                const sub = list.filter((s) => s.currency === cur);
                return (
                  <tr key={cur}>
                    <td colSpan={8}>إجمالي رواتب الكوادر ({CURRENCY_LABELS[cur].name} — {sub.length} موظف/سائق)</td>
                    <td colSpan={2} className="font-mono-num font-bold">
                      {formatMoney(sub.reduce((sum, s) => sum + s.monthlySalary, 0), cur)}
                    </td>
                  </tr>
                );
              })}
            </tfoot>
          </table>
        </div>
      );
    }

    case 'violations': {
      const list = filterByIds(violations);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد مخالفات للطباعة.</p>;
      return (
        <div className="space-y-3 text-xs">
          {list.map((v, idx) => (
            <div
              key={v.id}
              className="border-2 border-[#0F2744] rounded-lg p-3 space-y-2 bg-white"
              style={{breakInside: 'avoid'}}
            >
              <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 rounded border border-slate-300">
                <span className="font-bold text-[#0F2744]">
                  #{idx + 1} · مخالفة <span className="font-mono-num">{v.violationNumber}</span> — {v.staffName} ({v.staffCategory})
                </span>
                <span className="font-bold text-red-700">{v.severity} · {v.status}</span>
              </div>
              <table className="erp-table">
                <tbody>
                  <tr>
                    <td className="font-semibold bg-slate-50">التاريخ / الفرع</td>
                    <td>{v.date} — {getBranchName(v.branchId)}</td>
                    <td className="font-semibold bg-slate-50">مبلغ الغرامة/الخصم</td>
                    <td className="font-mono-num font-bold text-red-700">
                      {v.penaltyAmount > 0 ? formatMoney(v.penaltyAmount, v.currency) : 'بدون خصم مالي'}
                    </td>
                  </tr>
                  <tr>
                    <td className="font-semibold bg-slate-50">الموضوع والوصف</td>
                    <td colSpan={3}><strong>{v.title}:</strong> {v.description}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
          <table className="erp-table">
            <tfoot>
              {CURRENCIES.filter((cur) => list.some((v) => v.currency === cur)).map((cur) => {
                const sub = list.filter((v) => v.currency === cur);
                return (
                  <tr key={cur}>
                    <td>إجمالي المخالفات ({CURRENCY_LABELS[cur].name} — {sub.length} مخالفة)</td>
                    <td className="font-mono-num font-bold text-red-700">
                      {formatMoney(sub.reduce((s, v) => s + (v.penaltyAmount || 0), 0), cur)}
                    </td>
                  </tr>
                );
              })}
            </tfoot>
          </table>
        </div>
      );
    }

    case 'bonuses': {
      const list = filterByIds(bonuses);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد مكافآت محددة للطباعة.</p>;
      return (
        <div className="space-y-3 text-xs">
          {list.map((b, idx) => (
            <div
              key={b.id}
              className="border-2 border-[#0F2744] rounded-lg p-3 space-y-2 bg-white"
              style={{breakInside: 'avoid'}}
            >
              <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 rounded border border-slate-300">
                <span className="font-bold text-[#0F2744]">
                  #{idx + 1} · سند مكافأة <span className="font-mono-num">{b.bonusNumber}</span> — {b.staffName}
                </span>
                <span className="font-mono-num font-bold text-emerald-700">
                  {formatMoney(b.amount, b.currency)} · {b.status}
                </span>
              </div>
              <table className="erp-table">
                <tbody>
                  <tr>
                    <td className="font-semibold bg-slate-50">التاريخ / الشهر</td>
                    <td className="font-mono-num">{b.date} ({b.month}) — {getBranchName(b.branchId)}</td>
                    <td className="font-semibold bg-slate-50">نوع المكافأة وآلية الصرف</td>
                    <td>{b.bonusType} · {b.disbursementMode}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold bg-slate-50">المبرر</td>
                    <td colSpan={3}>{b.reason}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
        </div>
      );
    }

    case 'payrolls': {
      const list = filterByIds(payrolls);
      if (list.length === 0) return <p className="text-center py-6 text-slate-500">لا توجد كشوفات مرتبات للطباعة.</p>;
      return (
        <div className="space-y-5 text-xs">
          {list.map((sheet, idx) => (
            <div
              key={sheet.id}
              className={`border-2 border-[#0F2744] rounded-lg p-3 space-y-2.5 bg-white ${
                idx < list.length - 1 ? 'print-page-break' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between bg-[#0F2744] text-white px-3 py-2 rounded">
                <span className="font-bold">
                  كشف #{idx + 1}: {sheet.payrollNumber} — {sheet.title} ({sheet.month})
                </span>
                <span className="font-semibold">{sheet.status}</span>
              </div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>م</th>
                    <th>الموظف / السائق</th>
                    <th>الفرع</th>
                    <th>الأساسي</th>
                    <th>مكافآت (+)</th>
                    <th>بدلات (+)</th>
                    <th>جزاءات (−)</th>
                    <th>سلف/أخرى (−)</th>
                    <th>الصافي</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.lines.map((l, li) => (
                    <tr key={l.staffId}>
                      <td className="font-mono-num">{li + 1}</td>
                      <td className="font-bold">{l.staffName}</td>
                      <td>{l.branchName}</td>
                      <td className="font-mono-num">{formatMoney(l.baseSalary, l.currency)}</td>
                      <td className="font-mono-num text-emerald-700">{formatMoney(l.approvedBonuses, l.currency)}</td>
                      <td className="font-mono-num">{formatMoney(l.overtimeOrAllowance, l.currency)}</td>
                      <td className="font-mono-num text-red-700">{formatMoney(l.approvedPenalties, l.currency)}</td>
                      <td className="font-mono-num text-red-700">{formatMoney(l.advancesOrOtherDeductions, l.currency)}</td>
                      <td className="font-mono-num font-bold text-[#0F2744]">{formatMoney(l.netSalary, l.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      );
    }

    case 'branches':
    default: {
      const list = filterByIds(branches);
      return (
        <div className="space-y-4 text-xs">
          <table className="erp-table">
            <thead>
              <tr>
                <th>م</th>
                <th>الرمز</th>
                <th>اسم الفرع / الإدارة</th>
                <th>المدينة</th>
                <th>المدير / المسؤول</th>
                <th>الهاتف</th>
                <th>العملة الافتراضية</th>
                <th>الحالة التشغيلية</th>
              </tr>
            </thead>
            <tbody>
              {list.map((b, idx) => (
                <tr key={b.id}>
                  <td className="font-mono-num">{idx + 1}</td>
                  <td className="font-mono-num font-bold">{b.code}</td>
                  <td className="font-bold">{b.name}</td>
                  <td>{b.city}</td>
                  <td>{b.managerName}</td>
                  <td className="font-mono-num">{b.phone}</td>
                  <td className="font-semibold">{CURRENCY_LABELS[b.defaultCurrency || 'YER_NEW'].short}</td>
                  <td>{b.isPointClosed ? `مغلقة (${b.closedReason || ''})` : b.isActive ? 'نشط' : 'موقوف'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={8}>إجمالي الفروع والنقاط المعتمدة: {list.length} فرع/نقطة</td>
              </tr>
            </tfoot>
          </table>
        </div>
      );
    }
  }
}
