import type {UserAccount} from '../types/erp';

const BIOMETRIC_STORE_KEY = 'salim_biometric_passkeys_v1';

export interface BiometricPasskeyEntry {
  userId: string;
  credentialIdB64: string;
  fullName: string;
  username: string;
  phone: string;
  enrolledAt: string;
  deviceLabel: string;
}

export type EnrolledBiometricCredential = BiometricPasskeyEntry;

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'جهاز النظام';
  const ua = navigator.userAgent;
  if (/iPad/i.test(ua)) return 'آيباد (TouchID / FaceID)';
  if (/iPhone/i.test(ua)) return 'آيفون (FaceID / TouchID)';
  if (/Android/i.test(ua)) return 'أندرويد (بصمة الإصبع)';
  if (/Windows/i.test(ua)) return 'كمبيوتر Windows Hello';
  if (/Mac/i.test(ua)) return 'ماك TouchID';
  return 'متصفح مدعوم بالبصمة';
}

export function isBiometricWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(
      navigator.credentials &&
        typeof navigator.credentials.create === 'function' &&
        typeof navigator.credentials.get === 'function'
    )
  );
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (!isBiometricWebAuthnSupported()) return false;
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function getEnrolledBiometrics(): BiometricPasskeyEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(BIOMETRIC_STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveEnrolledBiometrics(list: BiometricPasskeyEntry[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BIOMETRIC_STORE_KEY, JSON.stringify(list));
    }
  } catch {
    // Ignore storage restriction
  }
}

export function removeUserBiometric(userId: string): void {
  const filtered = getEnrolledBiometrics().filter((item) => item.userId !== userId);
  saveEnrolledBiometrics(filtered);
}

export async function enrollUserBiometric(user: UserAccount): Promise<{
  ok: boolean;
  entry?: BiometricPasskeyEntry;
  error?: string;
}> {
  if (!isBiometricWebAuthnSupported()) {
    return {
      ok: false,
      error: 'المتصفح الحالي أو نافذة العرض لا يدعمان تسجيل البصمة (افتح التطبيق مباشرة على المتصفح أو كتطبيق مثبت)',
    };
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userHandle = new TextEncoder().encode(user.id);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'سليم للنقل الداخلي والطرود',
        },
        user: {
          id: userHandle,
          name: user.phone || user.username || user.id,
          displayName: user.fullName,
        },
        pubKeyCredParams: [
          {type: 'public-key', alg: -7},
          {type: 'public-key', alg: -257},
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'preferred',
          residentKey: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return {ok: false, error: 'تم إلغاء تسجيل البصمة قبل إتمامه'};
    }

    const entry: BiometricPasskeyEntry = {
      userId: user.id,
      credentialIdB64: bufferToBase64Url(credential.rawId),
      fullName: user.fullName,
      username: user.username,
      phone: user.phone,
      enrolledAt: new Date().toISOString(),
      deviceLabel: detectDeviceLabel(),
    };

    const existing = getEnrolledBiometrics().filter((item) => item.userId !== user.id);
    saveEnrolledBiometrics([entry, ...existing]);
    return {ok: true, entry};
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('notallowed') || msg.toLowerCase().includes('permission')) {
      return {
        ok: false,
        error: 'تعذر تفعيل البصمة داخل إطار المعاينة — ثبت التطبيق أو افتحه مباشرة في Chrome/Safari ثم فعّل البصمة',
      };
    }
    return {ok: false, error: 'تعذر تسجيل البصمة على هذا الجهاز — تأكد من تفعيل قفل الشاشة/البصمة في الجهاز'};
  }
}

export async function authenticateWithBiometric(targetUserId?: string): Promise<{
  ok: boolean;
  userId?: string;
  error?: string;
}> {
  if (!isBiometricWebAuthnSupported()) {
    return {ok: false, error: 'الدخول بالبصمة غير مدعوم في هذه النافذة — افتح التطبيق مباشرة على جهازك'};
  }

  const enrolled = getEnrolledBiometrics();
  const candidates = targetUserId
    ? enrolled.filter((e) => e.userId === targetUserId)
    : enrolled;

  if (candidates.length === 0) {
    return {
      ok: false,
      error: 'لم يتم تسجيل بصمة لأي حساب على هذا الجهاز بعد — ادخل أولاً بكلمة المرور ثم فعّل البصمة من حسابك',
    };
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: candidates.map((c) => ({
          id: base64UrlToUint8Array(c.credentialIdB64) as unknown as BufferSource,
          type: 'public-key' as const,
        })),
        userVerification: 'preferred',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return {ok: false, error: 'تم إلغاء التحقق بالبصمة'};
    }

    const matchedB64 = bufferToBase64Url(assertion.rawId);
    const matched = candidates.find((c) => c.credentialIdB64 === matchedB64) || candidates[0];
    return {ok: true, userId: matched.userId};
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('notallowed')) {
      return {ok: false, error: 'لم تكتمل عملية التحقق بالبصمة — حاول مجدداً أو ادخل بكلمة المرور'};
    }
    return {ok: false, error: 'تعذر التحقق من البصمة على هذا الجهاز'};
  }
}
