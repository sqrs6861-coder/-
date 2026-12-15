import React from 'react';

type Tone = 'navy' | 'blue' | 'amber' | 'crimson' | 'slate';

const TONE_CLASSES: Record<Tone, string> = {
  navy: 'bg-[#0F2744] text-white border-[#0F2744]',
  blue: 'bg-blue-50 text-blue-800 border-blue-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  crimson: 'bg-red-50 text-red-800 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-300',
};

const STATUS_TONE_MAP: Record<string, Tone> = {
  // Trips
  'مجدولة': 'slate',
  'قيد الانطلاق': 'amber',
  'في الطريق': 'blue',
  'مكتملة': 'navy',
  'ملغاة': 'crimson',
  // Tickets
  'مؤكد': 'blue',
  'راكب': 'navy',
  'متخلف': 'amber',
  'ملغي': 'crimson',
  'حجز عام': 'amber',
  // Parcels
  'مستلم': 'slate',
  'واصل للفرع': 'amber',
  'واصل لنقطة مؤقتة': 'amber',
  'جاهز للتسليم': 'blue',
  'تم التسليم': 'navy',
  'مرتجع/معلق': 'crimson',
  // Payment
  'مدفوع مسبقاً': 'blue',
  'الدفع عند الاستلام': 'amber',
  'نقدي': 'navy',
  'تحويل': 'blue',
  'حوالة': 'blue',
  'آجل': 'amber',
  // Custody
  'مفتوحة': 'amber',
  'قيد التسوية': 'blue',
  'مغلقة ومرحلة': 'navy',
  // Settlement review
  'قيد المراجعة': 'amber',
  'معتمد ومطابق': 'navy',
  'يوجد فرق للتسوية': 'crimson',
  // Vouchers
  'سند قبض': 'blue',
  'سند صرف': 'crimson',
  'قيد عهدة': 'amber',
  'قيد تسوية': 'navy',
  // Contracts & Points
  'ساري': 'navy',
  'مجدد': 'blue',
  'منتهي': 'amber',
  'منهي': 'crimson',
  'نقطة مغلقة': 'crimson',
  'مفتوحة للخدمة': 'blue',
};

export const StatusTag: React.FC<{label: string; tone?: Tone}> = ({label, tone}) => {
  const resolvedTone = tone || STATUS_TONE_MAP[label] || 'slate';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded border whitespace-nowrap ${TONE_CLASSES[resolvedTone]}`}
    >
      {label}
    </span>
  );
};
