import {PERMISSION_LABELS, REGULATORY_CONTROLS, ROLE_LABELS} from '../db/seedData';
import type {Branch, EmploymentContract, PermissionKey, StaffMember, UserAccount} from '../types/erp';
import {addYearsToDateISO, formatMoney} from './formatters';

function summarizeCapabilities(perms: PermissionKey[]): string {
  const readList: string[] = [];
  if (perms.includes('view_dashboard')) readList.push('لوحة المتابعة');
  if (perms.includes('view_daily_report')) readList.push('التقرير اليومي');
  if (perms.includes('view_reports')) readList.push('التقارير');
  if (perms.includes('view_search')) readList.push('البحث الشامل');

  const writeList: string[] = [];
  if (perms.includes('manage_trips')) writeList.push('إدخال وتعديل الرحلات والركاب');
  if (perms.includes('manage_parcels')) writeList.push('إدخال وتعديل الطرود والاستلام');
  if (perms.includes('manage_custody')) writeList.push('إدخال عهد السائقين');
  if (perms.includes('manage_accounting')) writeList.push('القيود والسندات');
  if (perms.includes('manage_settlements')) writeList.push('إقفال التسوية اليومية');
  if (perms.includes('manage_hr_contracts')) writeList.push('إدارة الموظفين والعقود');
  if (perms.includes('manage_violations')) writeList.push('رصد ومعالجة المخالفات');
  if (perms.includes('manage_branches')) writeList.push('إدارة الفروع');

  const reviewApproveList: string[] = [];
  if (perms.includes('close_custody')) reviewApproveList.push('إغلاق وترحيل العهد');
  if (perms.includes('approve_settlements')) reviewApproveList.push('الاعتماد المالي الأعلى للتسويات');
  if (perms.includes('manage_users')) reviewApproveList.push('إدارة الحسابات والصلاحيات');
  if (perms.includes('manage_settings')) reviewApproveList.push('إعدادات النظام');
  if (perms.includes('delete_records')) reviewApproveList.push('حذف السجلات');

  const lines: string[] = [];
  if (readList.length > 0) lines.push(`• صلاحية القراءة والاطلاع: ${readList.join('، ')}.`);
  if (writeList.length > 0) lines.push(`• صلاحية الإدخال والتعديل: ${writeList.join('، ')}.`);
  if (reviewApproveList.length > 0) {
    lines.push(`• صلاحية المراجعة والاعتماد: ${reviewApproveList.join('، ')}.`);
  } else {
    lines.push('• الاعتماد والحذف النهائي: مقصور على القيادة والإدارة العليا ولا يُسمح بالتجاوز دون تفويض رسمي.');
  }
  if (perms.includes('export_print')) {
    lines.push('• الطباعة والتصدير: مصرح بطباعة وتصدير الكشوفات والسندات المسموح بها.');
  }
  return lines.join('\n');
}

function buildRoleRegulatoryClauses(member: StaffMember, linkedUser?: UserAccount): string {
  const role = linkedUser?.role;
  const specific: string[] = [
    `1. ${REGULATORY_CONTROLS[1].title}: ${REGULATORY_CONTROLS[1].description}`,
    `2. ${REGULATORY_CONTROLS[3].title}: ${REGULATORY_CONTROLS[3].description}`,
  ];

  if (role === 'branch_cashier' || role === 'accountant' || role === 'branch_manager') {
    specific.unshift(`0. ${REGULATORY_CONTROLS[0].title}: ${REGULATORY_CONTROLS[0].description}`);
  }
  if (role === 'data_entry') {
    specific.push(
      '3. ضوابط إدخال البيانات: الالتزام بدقة التقييد وعدم محاولة حذف القيود المرحّلة أو المعتمدة أو تجاوز نطاق الفرع المعين.'
    );
  }
  if (role === 'dispatch_clerk' || role === 'inbound_clerk' || role === 'parcel_officer') {
    specific.push(
      '3. ضوابط الطرود والأمانات: منع استلام أو تمرير أي طرد غير مقيد في النظام أو غير مستوفٍ للرسوم، واشتراط إثبات الهوية والسند عند التسليم.'
    );
  }
  if (role === 'transport_manager' || member.category === 'سائق') {
    specific.push(
      '3. ضوابط السلامة المرورية والتفويج: الالتزام بالطاقة الاستيعابية والأوزان النظامية وجدول الرحلات والتوثيق الفوري لأي طارئ أو نقل أثناء الطريق.'
    );
  }
  if (role === 'hq_admin' || role === 'exec_management') {
    specific.push(
      '3. الحوكمة والرقابة العليا: ممارسة الرقابة الشاملة على الفروع واعتماد التسويات والقرارات الاستراتيجية بما يضمن نزاهة العمل وحماية أصول المنشأة.'
    );
  }
  return specific.join('\n');
}

export function buildDynamicContractForMember(
  member: StaffMember,
  linkedUser: UserAccount | undefined,
  branch: Branch | undefined,
  existingContractsCount: number,
  options?: {
    contractId?: string;
    contractNumber?: string;
    startDate?: string;
    endDate?: string;
  }
): EmploymentContract {
  const start = options?.startDate ?? '';
  const end = options?.endDate ?? (start ? addYearsToDateISO(start, 1) : '');
  const nowIso = new Date().toISOString();

  const branchLabel =
    linkedUser?.assignedBranchId === 'ALL'
      ? 'الإدارة العامة والمركز الرئيسي (كافة الفروع)'
      : branch?.name || 'الفرع المعين بالنظام';

  const jobTitle = linkedUser?.jobTitle || member.jobTitle || member.category;
  const department = linkedUser?.department || branchLabel;
  const responsibilities =
    linkedUser?.responsibilities?.trim() ||
    member.notes?.trim() ||
    `أداء مهام (${jobTitle}) في (${branchLabel}) وفق اللوائح المعتمدة لدى سليم للنقل الداخلي والطرود.`;

  const perms = linkedUser?.permissions || [];
  const permissionsSummary = linkedUser
    ? `الدور المعتمد في النظام: ${ROLE_LABELS[linkedUser.role]} | اسم الحساب: (${linkedUser.username})\n${summarizeCapabilities(perms)}`
    : member.category === 'سائق'
    ? '• السائق الميداني: استلام الرحلات وكشف الركاب والطرود وعهدة الطريق وفق توجيهات إدارة الحركة والفرع.'
    : '• الموظف التنفيذي: العمل ضمن النطاق الإداري المحدد في النظام تحت إشراف مدير الفرع والإدارة.';

  const regulatoryClauses = buildRoleRegulatoryClauses(member, linkedUser);
  const confidentialityClause = `${REGULATORY_CONTROLS[2].title}: ${REGULATORY_CONTROLS[2].description} كما يلتزم الطرف الثاني بحفظ سرية حساب الدخول وكلمة المرور الشخصية الخاصة به (${linkedUser?.username || member.employeeCode}) وعدم مشاركتها مع أي طرف أو استخدام حساب موظف آخر تحت طائلة المساءلة النظامية والإدارية.`;

  const durationClause =
    start && end
      ? `2. مدة هذا العقد سنة ميلادية واحدة محددة المدة تبدأ من ${start} وتنتهي في ${end}، ويتجدد سنوياً بموافقة الطرفين.`
      : '2. مدة هذا العقد سنة ميلادية واحدة محددة المدة تبدأ وتنتهي وفق التواريخ المعتمدة والمثبتة يدوياً في بيانات العقد، ويتجدد سنوياً بموافقة الطرفين.';

  const terms = [
    `1. يتولى الطرف الثاني مهام (${jobTitle}) ضمن (${department}) وفق المسؤوليات والصلاحيات المعتمدة في هذا العقد ونظام المنشأة.`,
    durationClause,
    member.monthlySalary > 0
      ? `3. يستحق الطرف الثاني الراتب الشهري المتفق عليه وقدره ${formatMoney(member.monthlySalary, member.currency)} في نهاية كل شهر ميلادي.`
      : '3. تُنظم المستحقات والمكافآت الإدارية وفق لوائح القيادة العليا والموازنات المعتمدة للمنشأة.',
    '4. يلتزم الطرف الثاني بالضوابط الرقابية والالتزامات النظامية المذكورة أعلاه، وبحفظ سرية البيانات وأمن حسابه الإلكتروني وعدم تجاوز صلاحياته دون تفويض خطي.',
  ].join('\n');

  const contractNumber =
    options?.contractNumber ||
    `CNT-${new Date().getFullYear()}-${String(existingContractsCount + 1).padStart(3, '0')}`;

  return {
    id: options?.contractId || `cnt-${member.id}`,
    contractNumber,
    staffId: member.id,
    staffName: member.fullName,
    branchId: member.branchId,
    contractTitle:
      member.category === 'سائق'
        ? `عقد تشغيل وقيادة محدد المدة — ${jobTitle}`
        : `عقد عمل إداري وتشغيلي محدد المدة — ${jobTitle}`,
    startDate: start,
    endDate: end,
    durationMonths: 12,
    autoRenewAnnual: true,
    renewalCount: 0,
    agreedSalary: member.monthlySalary,
    currency: member.currency,
    jobTitle,
    department,
    responsibilities,
    permissionsSummary,
    regulatoryClauses,
    confidentialityClause,
    terms,
    status: 'ساري',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function exportSingleContractToWordRTL(
  contract: EmploymentContract,
  member: StaffMember | undefined,
  branch: Branch | undefined,
  companyName: string
): Promise<void> {
  const {AlignmentType, BorderStyle, Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType} =
    await import('docx');
  const borderStyle = {style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1'};

  const makeRow = (label: string, value: string) =>
    new TableRow({
      children: [
        new TableCell({
          shading: {fill: 'F1F5F9'},
          borders: {top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle},
          children: [
            new Paragraph({
              bidirectional: true,
              alignment: AlignmentType.RIGHT,
              children: [new TextRun({text: label, bold: true, color: '0F2744', size: 20, rightToLeft: true})],
            }),
          ],
        }),
        new TableCell({
          borders: {top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle},
          children: [
            new Paragraph({
              bidirectional: true,
              alignment: AlignmentType.RIGHT,
              children: [new TextRun({text: value, color: '0F172A', size: 20, rightToLeft: true})],
            }),
          ],
        }),
      ],
    });

  const makeSection = (heading: string, body: string) => [
    new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
      spacing: {before: 180, after: 60},
      children: [new TextRun({text: heading, bold: true, color: '0F2744', size: 22, rightToLeft: true})],
    }),
    ...body.split('\n').map(
      (line) =>
        new Paragraph({
          bidirectional: true,
          alignment: AlignmentType.RIGHT,
          spacing: {after: 50},
          children: [new TextRun({text: line, color: '1E293B', size: 19, rightToLeft: true})],
        })
    ),
  ];

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing: {after: 60},
            children: [new TextRun({text: 'بسم الله الرحمن الرحيم', color: '475569', size: 18, rightToLeft: true})],
          }),
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing: {after: 80},
            children: [new TextRun({text: companyName, bold: true, color: '0F2744', size: 28, rightToLeft: true})],
          }),
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing: {after: 180},
            children: [
              new TextRun({
                text: `${contract.contractTitle} — رقم (${contract.contractNumber})`,
                bold: true,
                color: '1D4ED8',
                size: 24,
                rightToLeft: true,
              }),
            ],
          }),
          new Table({
            width: {size: 100, type: WidthType.PERCENTAGE},
            visuallyRightToLeft: true,
            rows: [
              makeRow('الطرف الأول (المؤسسة)', companyName),
              makeRow('الطرف الثاني (المتعاقد)', contract.staffName),
              makeRow('الرقم الوظيفي / المسمى', `${member?.employeeCode || '—'} — ${contract.jobTitle || member?.jobTitle || '—'}`),
              makeRow('الفرع / الموقع الإداري', contract.department || branch?.name || '—'),
              makeRow('رقم البطاقة الشخصية / الهاتف', `${member?.nationalIdNumber || '—'} | ${member?.phone || '—'}`),
              makeRow(
                'مدة العقد',
                contract.startDate && contract.endDate
                  ? `${contract.startDate} إلى ${contract.endDate} (${contract.durationMonths} شهراً)`
                  : `غير محدد بعد (${contract.durationMonths} شهراً)`
              ),
              makeRow('الراتب الشهري المتفق عليه', formatMoney(contract.agreedSalary, contract.currency)),
            ],
          }),
          ...(contract.responsibilities
            ? makeSection('أولاً: المسؤوليات والمهام الوظيفية:', contract.responsibilities)
            : []),
          ...(contract.permissionsSummary
            ? makeSection('ثانياً: الصلاحيات المعتمدة في النظام:', contract.permissionsSummary)
            : []),
          ...(contract.regulatoryClauses
            ? makeSection('ثالثاً: الضوابط والالتزامات النظامية والرقابية:', contract.regulatoryClauses)
            : []),
          ...(contract.confidentialityClause
            ? makeSection('رابعاً: سرية البيانات وأمن الحساب الشخصي:', contract.confidentialityClause)
            : []),
          ...makeSection('خامساً: الشروط التعاقدية والأحكام العامة:', contract.terms),
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing: {before: 320},
            children: [
              new TextRun({
                text: `توقيع الطرف الأول (${companyName}): ______________   |   توقيع الطرف الثاني (${contract.staffName}): ______________`,
                color: '334155',
                size: 18,
                rightToLeft: true,
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `عقد-${contract.contractNumber}-${contract.staffName}.docx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function getPermissionRoleAccessSummary(perms: PermissionKey[]): Array<{label: string; active: boolean}> {
  return [
    {label: 'قراءة', active: perms.includes('view_reports') || perms.includes('view_daily_report')},
    {label: 'إدخال/تعديل', active: perms.includes('manage_trips') || perms.includes('manage_parcels') || perms.includes('manage_accounting')},
    {label: 'مراجعة', active: perms.includes('manage_settlements') || perms.includes('close_custody') || perms.includes('manage_violations')},
    {label: 'اعتماد', active: perms.includes('approve_settlements') || perms.includes('manage_users')},
  ];
}

export function getPermissionTitleList(perms: PermissionKey[]): string[] {
  return perms.map((p) => PERMISSION_LABELS[p] || p);
}
