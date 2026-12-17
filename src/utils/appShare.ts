export const SHARED_PUBLIC_APP_URL =
  'https://ais-pre-xzn36q2e2evu5zs7izi5tc-891826515149.europe-west2.run.app/';

export function resolvePublicShareUrl(): string {
  let baseUrl = SHARED_PUBLIC_APP_URL;
  if (typeof window !== 'undefined') {
    const origin = window.location.origin || '';
    const isWorkspacePreview =
      origin.includes('ais-dev-') ||
      origin.includes('aistudio.google.com') ||
      origin.startsWith('file:');
    if (!isWorkspacePreview && (origin.startsWith('https://') || origin.startsWith('http://'))) {
      baseUrl = `${origin.replace(/\/$/, '')}/`;
    }
  }
  return baseUrl;
}

export async function shareAppViaSystem(options?: {
  title?: string;
  text?: string;
}): Promise<{ok: boolean; method: 'native' | 'clipboard' | 'manual'; url: string}> {
  const url = resolvePublicShareUrl();
  const title = options?.title || 'تطبيق سليم للنقل والطرود والمحاسبة';
  const text =
    options?.text ||
    'تطبيق سليم للنقل والطرود والحسابات — افتح التطبيق على الجوال أو الآيباد أو الكمبيوتر وسجّل الدخول بالاسم الأول من اسمك والمزامنة التلقائية مفعّلة.';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({title, text, url});
      return {ok: true, method: 'native', url};
    } catch {
      // Fall back to clipboard if share sheet dismissed or blocked in iframe
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      return {ok: true, method: 'clipboard', url};
    } catch {
      return {ok: false, method: 'manual', url};
    }
  }

  return {ok: false, method: 'manual', url};
}

function escapeHtmlSafe(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadPortableAppLauncher(options?: {
  companyName?: string;
  targetUrl?: string;
}): string {
  const company = escapeHtmlSafe(options?.companyName || 'سليم للنقل — نظام الإدارة والمحاسبة');
  const targetUrl = options?.targetUrl || resolvePublicShareUrl();
  const safeTargetUrl = escapeHtmlSafe(targetUrl);

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${company}</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0F2744; color: #0F172A; padding: 16px; }
    .card { width: 100%; max-width: 500px; background: #FFFFFF; border-radius: 16px; padding: 24px; box-shadow: 0 20px 50px rgba(0,0,0,0.35); border: 1px solid #CBD5E1; }
    .badge { display: inline-block; background: #EFF6FF; color: #1D4ED8; border: 1px solid #BFDBFE; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; margin-bottom: 10px; }
    h1 { margin: 0 0 8px; font-size: 20px; color: #0F2744; }
    p { margin: 0 0 14px; font-size: 13px; color: #475569; line-height: 1.7; }
    .btn { display: block; width: 100%; text-align: center; background: #1D4ED8; color: #FFFFFF; text-decoration: none; font-weight: 700; font-size: 14px; padding: 13px 16px; border-radius: 10px; margin-bottom: 12px; }
    .btn:hover { background: #1E40AF; }
    .tips { background: #F1F5F9; border-radius: 10px; padding: 12px; font-size: 12px; color: #334155; line-height: 1.8; }
    .tips strong { color: #0F2744; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">بطاقة تشغيل وتثبيت النظام المباشر — تحديثات تلقائية</div>
    <h1>${company}</h1>
    <p>هذه الحزمة المحمولة تتيح فتح تطبيق سليم للنقل مباشرة وتثبيته على الجوال والآيباد والكمبيوتر دون الحاجة لأي رابط دعوة؛ حيث يتزامن النظام تلقائياً لكل مستخدم ويحصل على كل التحديثات مباشرة.</p>
    <a class="btn" href="${safeTargetUrl}">فتح وتشغيل نظام سليم للنقل الآن</a>
    <div class="tips">
      <strong>خطوات التشغيل والتثبيت والتحديث التلقائي:</strong><br/>
      1. اضغط على الزر الأزرق أعلاه لفتح النظام في متصفح Chrome أو Edge أو Safari.<br/>
      2. سجّل الدخول بالاسم الأول (اسم المستخدم وكلمة المرور الأولية) أو برقم الجوال المسجل.<br/>
      3. من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية» ليعمل كتطبيق مستقل مع وصول أي تحديث جديد تلقائياً دون إعادة تنزيل.
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = 'سليم-للنقل-تشغيل-وتثبيت.html';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return targetUrl;
}
