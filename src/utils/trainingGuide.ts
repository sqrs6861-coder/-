import type {Branch, StaffMember, UserAccount} from '../types/erp';
import {ROLE_LABELS} from '../db/seedData';
import {getFirstNameCredential} from './passwordUtils';
import {todayISO} from './formatters';

function escapeHtml(val: string): string {
  return (val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export interface TrainingSection {
  number: string;
  title: string;
  audience: string;
  steps: string[];
  practicalDrill: string;
}

export const TRAINING_CURRICULUM_SECTIONS: TrainingSection[] = [
  {
    number: '01',
    title: 'بوابة الدخول والأمان وتفعيل البصمة',
    audience: 'جميع المستخدمين (17 موظفاً وإدارياً)',
    steps: [
      'افتح التطبيق على الجوال أو الآيباد أو الكمبيوتر — ستظهر واجهة الدخول الموحدة.',
      'أدخل «الاسم الأول» في خانة اسم المستخدم (مثال: طلال، زياد، شفيق، عبدالله) أو رقم الجوال المسجل، وأدخل الاسم الأول نفسه ككلمة مرور عند الدخول لأول مرة.',
      'بمجرد الدخول الأول، يطلب منك النظام فوراً تعيين كلمة مرور شخصية جديدة لحسابك، وتنحدّث حالتك تلقائياً لدى الإدارة.',
      'من زر حسابك في الشريط العلوي، اضغط «تفعيل البصمة» لتسجيل بصمة الإصبع أو الوجه (FaceID / Windows Hello) للدخول السريع في المرات القادمة.',
      'إذا نسيت كلمة المرور، يمكن للمدير أو من يمتلك صلاحية «إدارة المستخدمين» إعادة كلمة المرور إلى الاسم الأول فوراً من قائمة المستخدمين.',
    ],
    practicalDrill:
      'تمرين 1: سجّل الدخول بالاسم الأول، غيّر كلمة المرور إلى كلمة شخصية، فعّل بصمة الجهاز، ثم نفّذ تسجيل خروج وأعد الدخول بالبصمة.',
  },
  {
    number: '02',
    title: 'المزامنة التلقائية الشاملة والعمل دون إنترنت (Offline-First)',
    audience: 'مديرو الفروع · أمناء الصناديق · الموظفون الميدانيون',
    steps: [
      'يعمل النظام بكامل طاقته حتى لو انقطع الإنترنت؛ إذ تحفظ كافة السندات والتذاكر والطرود محلياً فوراً.',
      'بمجرد تسجيل الدخول أو إضافة أي سجل أو تسجيل الخروج، تتم المزامنة تلقائياً لجميع المستخدمين المصرح لهم في النظام دون الحاجة لأي روابط أو أكواد دعوة.',
      'جميع الإضافات والتعديلات وعمليات الدخول والخروج تُوثق آلياً في «سجل رقابة المالك» مع اسم الموظف ورقم الجوال والفرع والوقت الدقيق.',
    ],
    practicalDrill:
      'تمرين 2: أضف حجزاً أو طرداً تجريبياً وراقب تغير طابور المزامنة إلى (0 عملية) وتحديث تاريخ آخر مزامنة تلقائياً.',
  },
  {
    number: '03',
    title: 'تشغيل الرحلات وحجز الركاب والحجز العام + فصل سندات القبض',
    audience: 'حركة النقل (طلال) · مكتب الفرع والصندوق (زياد) · فروع عدن/شبوة/نجد قسيم/تعز',
    steps: [
      'الحجز المربوط برحلة: اختر الرحلة والمقعد وأدخل بيانات الراكب، ثم اختر طريقة الدفع: «نقدي بالكامل» أو «عند الركوب أو النزول» أو «تحويل» أو «آجل».',
      'الحجز العام حسب الوجهة: يُسجل لأي وجهة ويظهر تلقائياً لجميع الفروع المعنية حتى يتم إلحاقه برحلة فعلية عند التفويج.',
      'عند اختيار الدفع عند الركوب وجزء عند النزول: يصدر «سند قبض الركوب» بالمبلغ المدفوع أثناء الركوب فقط، ولا يظهر فيه مبلغ النزول.',
      'عند وصول الراكب أو تحصيل المتبقي في فرع الوصول: اضغط «تأكيد نزول الراكب» أو «سند قبض المتبقي» ليُقطع سند قبض مستقل برقم مختلف يحتوي على المبلغ المتبقي المقبوض عند النزول فقط.',
    ],
    practicalDrill:
      'تمرين 3: أصدر تذكرة أجرة 15,000 ريال (مدفوع عند الركوب 5,000 والمتبقي 10,000)، اطبع «سند قبض الركوب» وتأكد من ظهور 5,000 فقط، ثم اضغط «سند قبض المتبقي» وتأكد من صدور سند منفصل بمبلغ 10,000 فقط.',
  },
  {
    number: '04',
    title: 'إدارة الطرود والرسائل والنقاط المؤقتة + فصل سندات الإرسال والاستلام',
    audience: 'رسائل صادر (حسين) · الوارد (رياض) · موظفو الصادر والوارد بالفروع',
    steps: [
      'تسجيل طرد/رسالة صادر: أدخل بيانات المرسل والمستلم وفرعي الإرسال والاستلام والأجرة ونوع الطرد.',
      'عند الدفع الجزئي (دفعة عند الإرسال + متبقي عند الاستلام / أو قيمة بضاعة COD): يقطع النظام «سند قبض الإرسال» بالمبلغ المقبوض وقت الإرسال فقط.',
      'تأكيد الوصول والنقاط المؤقتة: عند وصول الحافلة يؤكد فرع الاستلام الوصول؛ وإذا كانت النقطة مغلقة يوثّق السائق التسليم لنقطة مؤقتة مع اسم المسؤول وهاتفه.',
      'عند تسليم الطرد أو تحصيل المتبقي: يقطع النظام «سند قبض المتبقي عند الاستلام» بمبلغ المتبقي المقبوض فعلياً عند التسليم فقط، منفصلاً تماماً عن سند الإرسال.',
    ],
    practicalDrill:
      'تمرين 4: أنشئ بوليصة طرد بأجرة 10,000 (مدفوع عند الإرسال 3,000 ومتبقي عند الاستلام 7,000)، اطبع سند الإرسال (3,000) ثم نفّذ التسليم واطبع سند الاستلام (7,000).',
  },
  {
    number: '05',
    title: 'عهد السائقين والتسوية اليومية للفروع وتعدد العملات',
    audience: 'الصندوق · المحاسب العام (نبيل) · إدارة المركز الرئيسي · المدير العام',
    steps: [
      'كل سائق رحلة تُفتح له «عهدة سائق» بالسلفة الافتتاحية ويُسجل فيها مصاريف الطريق والمحصلات النقدية حتى إقفالها وترحيلها.',
      'يدعم النظام 4 عملات مفصولة محاسبياً: الريال الجديد (عدن/مأرب/شبوة)، الريال القديم (صنعاء/الشمال)، الريال السعودي، والدولار مع معامل مقاصة موثق.',
      'بنهاية اليوم، يعد أمين الصندوق «التسوية اليومية للفرع» ويرفق رقم سند التوريد، لتصل فوراً للمحاسب والإدارة للاعتماد والمطابقة.',
    ],
    practicalDrill:
      'تمرين 5: افتح عهدة لسائق وأضف بند ديزل، ثم افتح «التسوية اليومية» واطلع على فصل العملات تلقائياً.',
  },
  {
    number: '06',
    title: 'البحث الشامل، التنبيهات الذكية، والتقارير الختامية',
    audience: 'المراقبون · المحاسبة · مديرو الفروع · القيادة العليا',
    steps: [
      'تظهر التنبيهات الذكية تلقائياً عند فتح النظام لكل مستخدم بحسب دوره (تذاكر حجز عام بانتظار التسكين، طرود قادمة، عهد مفتوحة، تسويات بانتظار الاعتماد، وعقود قريبة الانتهاء).',
      'البحث الشامل يغطي الفترة بالكامل بمجرد كتابة أي جزء من اسم العميل، رقم الجوال، رقم التذكرة، أو رقم الطرد.',
      'مركز التقارير يتيح استخراج 12 نوعاً من التقارير والطباعة بصيغة A4 أو الحراري 80mm أو التصدير إلى Excel وWord وPDF.',
    ],
    practicalDrill:
      'تمرين 6: استخدم البحث الشامل لإيجاد تذكرة برقم الجوال، ثم اطبع التقرير اليومي الشامل.',
  },
  {
    number: '07',
    title: 'تثبيت التطبيق على الجوال والآيباد والكمبيوتر والتحديث المباشر',
    audience: 'الإدارة التقنية · جميع موظفي الفروع',
    steps: [
      'يُثبت التطبيق مباشرة من المتصفح على الأندرويد والآيفون/الآيباد والكمبيوتر عبر زر «تثبيت التطبيق» ليظهر بأيقونة مستقلة على الشاشة الرئيسية.',
      'تصل جميع التحديثات البرمجية والتحسينات مباشرة وتلقائياً إلى كل الأجهزة المثبتة دون الحاجة لحذف التطبيق أو إعادة تنزيله، مع الاحتفاظ الكامل بالبيانات.',
      'للمشاريع المكتبية والأصلية: يتضمن المشروع إعدادات Capacitor لإخراج حزمة APK وإعدادات Electron لإخراج حزمة EXE متصلة بالتحديث الحي.',
    ],
    practicalDrill:
      'تمرين 7: ثبّت التطبيق على جهاز العمل الفعلي وتحقق من زر «فحص التحديثات» من القائمة الجانبية.',
  },
];

export async function exportTrainingProjectWordRTL(params: {
  companyName: string;
  companySubtitle?: string;
  branches: Branch[];
  users: UserAccount[];
  staff?: StaffMember[];
}): Promise<void> {
  const docx = await import('docx');
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    HeadingLevel,
    ImageRun,
    Packer,
    PageBreak,
    PageNumber,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = docx;

  let logoBytes: Uint8Array | null = null;
  try {
    const res = await fetch('/salim-emblem.jpg');
    if (res.ok) {
      logoBytes = new Uint8Array(await res.arrayBuffer());
    }
  } catch {
    logoBytes = null;
  }

  const branchName = (branchId: string) =>
    branchId === 'ALL'
      ? 'الإدارة العامة والمركز الرئيسي (كافة الفروع)'
      : params.branches.find((b) => b.id === branchId)?.name || branchId;

  const cellBorder = {
    top: {style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1'},
    bottom: {style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1'},
    left: {style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1'},
    right: {style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1'},
  };

  const makeRtlParagraph = (
    text: string,
    opts?: {bold?: boolean; size?: number; color?: string; spaceAfter?: number; alignCenter?: boolean}
  ) =>
    new Paragraph({
      bidirectional: true,
      alignment: opts?.alignCenter ? AlignmentType.CENTER : AlignmentType.RIGHT,
      spacing: {after: opts?.spaceAfter ?? 120},
      children: [
        new TextRun({
          text,
          bold: opts?.bold,
          size: opts?.size ?? 22,
          color: opts?.color || '0F172A',
          font: 'Cairo',
          rightToLeft: true,
        }),
      ],
    });

  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [];

  if (logoBytes) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: {after: 140},
        children: [
          new ImageRun({
            data: logoBytes,
            transformation: {width: 96, height: 96},
            type: 'jpg',
          }),
        ],
      })
    );
  }

  children.push(
    makeRtlParagraph(params.companyName || 'سليم للنقل الداخلي والطرود', {
      bold: true,
      size: 36,
      color: '0F2744',
      alignCenter: true,
      spaceAfter: 80,
    }),
    makeRtlParagraph('ملف مشروع التدريب والتأهيل الشامل لجميع المستخدمين', {
      bold: true,
      size: 28,
      color: '1D4ED8',
      alignCenter: true,
      spaceAfter: 100,
    }),
    makeRtlParagraph(`تاريخ الإصدار المعتمد: ${todayISO()} · عدد الفروع: ${params.branches.length} · عدد الحسابات: ${params.users.length}`, {
      size: 20,
      color: '475569',
      alignCenter: true,
      spaceAfter: 240,
    })
  );

  // Quick Credentials & Roles Table
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
      spacing: {before: 120, after: 140},
      children: [
        new TextRun({
          text: 'أولاً: مصفوفة المتدربين وبيانات الدخول الأولية (الاسم الأول + الجوال + النطاق)',
          bold: true,
          size: 26,
          color: '0F2744',
          font: 'Cairo',
          rightToLeft: true,
        }),
      ],
    }),
    makeRtlParagraph(
      'يعتمد النظام اسم الموظف الأول كاسم مستخدم وكلمة مرور أولية عند الدخول الأول، مع إلزامه بتعيين كلمة مرور شخصية مباشرة وإتاحة تسجيل البصمة وتحديث أرقام الجوالات عبر الإدارة.',
      {size: 20, color: '334155', spaceAfter: 140}
    )
  );

  const rosterHeaders = [
    'الرقم الوظيفي',
    'الاسم الكامل',
    'اسم الدخول / المرور الأولية',
    'رقم الجوال المسجل',
    'الدور الوظيفي',
    'الفرع / النطاق',
  ];

  const headerRow = new TableRow({
    tableHeader: true,
    children: rosterHeaders.map(
      (h) =>
        new TableCell({
          borders: cellBorder,
          shading: {type: ShadingType.SOLID, color: '0F2744'},
          margins: {top: 100, bottom: 100, left: 100, right: 100},
          children: [
            new Paragraph({
              bidirectional: true,
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: h,
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  font: 'Cairo',
                  rightToLeft: true,
                }),
              ],
            }),
          ],
        })
    ),
  });

  const userRows = params.users.map(
    (u, idx) =>
      new TableRow({
        children: [
          u.employeeCode || '—',
          u.fullName,
          u.username || getFirstNameCredential(u.fullName),
          u.phone || '—',
          u.jobTitle || ROLE_LABELS[u.role],
          branchName(u.assignedBranchId),
        ].map(
          (val) =>
            new TableCell({
              borders: cellBorder,
              shading: idx % 2 === 1 ? {type: ShadingType.SOLID, color: 'F8FAFC'} : undefined,
              margins: {top: 80, bottom: 80, left: 90, right: 90},
              children: [
                new Paragraph({
                  bidirectional: true,
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: String(val),
                      size: 18,
                      color: '0F172A',
                      font: 'Cairo',
                      rightToLeft: true,
                    }),
                  ],
                }),
              ],
            })
        ),
      })
  );

  children.push(
    new Table({
      width: {size: 100, type: WidthType.PERCENTAGE},
      visuallyRightToLeft: true,
      rows: [headerRow, ...userRows],
    })
  );

  children.push(new Paragraph({children: [new PageBreak()]}));

  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
      spacing: {before: 80, after: 160},
      children: [
        new TextRun({
          text: 'ثانياً: الوحدات التدريبية التفصيلية والتمارين التطبيقية',
          bold: true,
          size: 28,
          color: '0F2744',
          font: 'Cairo',
          rightToLeft: true,
        }),
      ],
    })
  );

  for (const sec of TRAINING_CURRICULUM_SECTIONS) {
    children.push(
      new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        spacing: {before: 180, after: 80},
        children: [
          new TextRun({
            text: `الوحدة (${sec.number}): ${sec.title}`,
            bold: true,
            size: 24,
            color: '0F2744',
            font: 'Cairo',
            rightToLeft: true,
          }),
        ],
      }),
      makeRtlParagraph(`الفئة المستهدفة: ${sec.audience}`, {
        bold: true,
        size: 19,
        color: '1D4ED8',
        spaceAfter: 90,
      })
    );

    sec.steps.forEach((step, idx) => {
      children.push(
        makeRtlParagraph(`${idx + 1}. ${step}`, {
          size: 20,
          color: '1E293B',
          spaceAfter: 70,
        })
      );
    });

    children.push(
      makeRtlParagraph(`التطبيق العملي المطلوب: ${sec.practicalDrill}`, {
        bold: true,
        size: 20,
        color: '92400E',
        spaceAfter: 160,
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {top: 900, right: 900, bottom: 900, left: 900},
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                bidirectional: true,
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: `${params.companyName} — مشروع التدريب المعتمد لجميع المستخدمين`,
                    size: 16,
                    color: '64748B',
                    font: 'Cairo',
                    rightToLeft: true,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                bidirectional: true,
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({text: 'صفحة ', size: 16, color: '64748B', font: 'Cairo', rightToLeft: true}),
                  new TextRun({children: [PageNumber.CURRENT], size: 16, color: '0F2744', bold: true}),
                  new TextRun({text: ' من ', size: 16, color: '64748B', font: 'Cairo', rightToLeft: true}),
                  new TextRun({children: [PageNumber.TOTAL_PAGES], size: 16, color: '0F2744', bold: true}),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `مشروع-التدريب-الشامل-سليم-للنقل-${todayISO()}.docx`);
}

export function downloadTrainingProjectHtml(params: {
  companyName: string;
  companySubtitle?: string;
  branches: Branch[];
  users: UserAccount[];
  staff?: StaffMember[];
}): void {
  const branchName = (branchId: string) =>
    branchId === 'ALL'
      ? 'الإدارة العامة والمركز الرئيسي (كافة الفروع)'
      : params.branches.find((b) => b.id === branchId)?.name || branchId;

  const userRowsHtml = params.users
    .map(
      (u) => `<tr>
        <td class="mono">${escapeHtml(u.employeeCode || '—')}</td>
        <td><strong>${escapeHtml(u.fullName)}</strong></td>
        <td class="mono badge">${escapeHtml(u.username || getFirstNameCredential(u.fullName))}</td>
        <td class="mono">${escapeHtml(u.phone || '—')}</td>
        <td>${escapeHtml(u.jobTitle || ROLE_LABELS[u.role])}</td>
        <td>${escapeHtml(branchName(u.assignedBranchId))}</td>
        <td>${escapeHtml(u.responsibilities || 'تنفيذ مهام الدور التشغيلي المعتمد')}</td>
      </tr>`
    )
    .join('');

  const sectionsHtml = TRAINING_CURRICULUM_SECTIONS.map(
    (sec) => `<section class="module-card">
      <div class="module-head">
        <span class="num">${escapeHtml(sec.number)}</span>
        <div>
          <h2>${escapeHtml(sec.title)}</h2>
          <div class="aud">الفئة المستهدفة: ${escapeHtml(sec.audience)}</div>
        </div>
      </div>
      <ol>
        ${sec.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
      </ol>
      <div class="drill"><strong>التطبيق العملي:</strong> ${escapeHtml(sec.practicalDrill)}</div>
    </section>`
  ).join('');

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ملف مشروع التدريب — ${escapeHtml(params.companyName)}</title>
  <style>
    * { box-sizing: border-box; font-family: 'Cairo', 'Segoe UI', Tahoma, sans-serif; }
    body { margin: 0; background: #F4F6F9; color: #0F172A; padding: 20px; line-height: 1.7; }
    .container { max-width: 1080px; margin: 0 auto; space-y: 20px; }
    .cover { background: #0F2744; color: #fff; border-radius: 14px; padding: 28px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
    .cover h1 { margin: 0 0 6px; font-size: 24px; }
    .cover p { margin: 0; color: #BFDBFE; font-size: 13px; }
    .print-btn { background: #1D4ED8; color: #fff; border: 0; border-radius: 8px; padding: 10px 18px; font-weight: 700; cursor: pointer; font-size: 13px; }
    .panel { background: #fff; border: 1px solid #CBD5E1; border-radius: 12px; padding: 20px; margin-bottom: 20px; overflow-x: auto; }
    h2 { margin: 0 0 8px; color: #0F2744; font-size: 18px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 10px; }
    th { background: #0F2744; color: #fff; padding: 9px 8px; border: 1px solid #1E3A5F; text-align: right; white-space: nowrap; }
    td { padding: 8px; border: 1px solid #CBD5E1; vertical-align: top; }
    tr:nth-child(even) td { background: #F8FAFC; }
    .mono { font-family: ui-monospace, Consolas, monospace; font-weight: 700; }
    .badge { color: #1D4ED8; }
    .module-card { background: #fff; border: 1px solid #CBD5E1; border-radius: 12px; padding: 18px 20px; margin-bottom: 16px; page-break-inside: avoid; }
    .module-head { display: flex; align-items: center; gap: 12px; border-bottom: 1px solid #E2E8F0; padding-bottom: 10px; margin-bottom: 10px; }
    .num { background: #0F2744; color: #fff; font-weight: 800; font-size: 15px; width: 38px; height: 38px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .aud { font-size: 12px; color: #1D4ED8; font-weight: 700; }
    ol { margin: 0 0 12px; padding-right: 20px; font-size: 13px; }
    ol li { margin-bottom: 6px; }
    .drill { background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 8px; padding: 10px 12px; font-size: 12px; color: #78350F; }
    @media print { .no-print { display: none !important; } body { background: #fff; padding: 0; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="cover">
      <div>
        <h1>${escapeHtml(params.companyName)} — ملف مشروع التدريب الشامل</h1>
        <p>دليل التشغيل الميداني والمحاسبي لجميع المستخدمين (${params.users.length} موظفاً · ${params.branches.length} فروع ونقاط) — تاريخ ${todayISO()}</p>
      </div>
      <button class="print-btn no-print" onclick="window.print()">طباعة الدليل / حفظ PDF</button>
    </div>

    <div class="panel">
      <h2>جدول بيانات الدخول الأولية ومهام المتدربين</h2>
      <p style="font-size:13px;color:#475569;margin:0 0 8px;">اسم المستخدم وكلمة المرور الأولية عند الدخول لأول مرة هي <strong>الاسم الأول للموظف</strong> (أو رقم الجوال المسجل مع الاسم الأول ككلمة مرور)، ثم يُطلب استبدالها بكلمة مرور خاصة وتفعيل البصمة.</p>
      <table>
        <thead>
          <tr>
            <th>الكود</th>
            <th>الاسم الكامل</th>
            <th>اسم الدخول / المرور الأولية</th>
            <th>الجوال</th>
            <th>المسمى الوظيفي</th>
            <th>الفرع</th>
            <th>المسؤوليات والمهام التدريبية</th>
          </tr>
        </thead>
        <tbody>${userRowsHtml}</tbody>
      </table>
    </div>

    ${sectionsHtml}
  </div>
</body>
</html>`;

  const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
  triggerDownload(blob, `دليل-التدريب-التفاعلي-سليم-للنقل-${todayISO()}.html`);
}
