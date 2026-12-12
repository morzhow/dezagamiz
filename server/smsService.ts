import crypto from 'node:crypto';

export const SMS_OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const SMS_OTP_MAX_ATTEMPTS = 5;
export const SMS_OTP_BURST_COOLDOWN_MS = 2000;

export interface SmsOtpRecord {
  codeHash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
  verifiedAt?: number;
}

export type SmsOtpVerifyErrorCode =
  | 'OTP_NOT_FOUND'
  | 'OTP_EXPIRED'
  | 'OTP_TOO_MANY_ATTEMPTS'
  | 'OTP_INVALID';

export interface VerifySmsOtpResult {
  ok: boolean;
  errorCode?: SmsOtpVerifyErrorCode;
  updatedRecord?: SmsOtpRecord;
}

function getOtpSecret(overrideSecret?: string): string {
  return (
    overrideSecret ||
    process.env.SMS_OTP_SECRET ||
    'dezagamiz-server-sms-otp-v1'
  );
}

export function generateServerSmsOtpCode(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function hashSmsOtpCode(
  phoneDigits: string,
  code: string,
  secret?: string,
): string {
  const cleanDigits = phoneDigits.replace(/\D/g, '');
  const cleanCode = code.trim();
  return crypto
    .createHmac('sha256', getOtpSecret(secret))
    .update(`${cleanDigits}:${cleanCode}`)
    .digest('hex');
}

export function createSmsOtpRecord(
  phoneDigits: string,
  code: string,
  nowMs: number = Date.now(),
  secret?: string,
): SmsOtpRecord {
  return {
    codeHash: hashSmsOtpCode(phoneDigits, code, secret),
    expiresAt: nowMs + SMS_OTP_TTL_MS,
    attempts: 0,
    lastSentAt: nowMs,
  };
}

export function verifySmsOtpRecord(
  record: SmsOtpRecord | undefined,
  phoneDigits: string,
  inputCode: string,
  nowMs: number = Date.now(),
  secret?: string,
): VerifySmsOtpResult {
  const trimmedCode = inputCode.trim();
  if (!record || !record.codeHash) {
    return { ok: false, errorCode: 'OTP_NOT_FOUND' };
  }
  if (nowMs > record.expiresAt) {
    return { ok: false, errorCode: 'OTP_EXPIRED', updatedRecord: record };
  }
  if (record.attempts >= SMS_OTP_MAX_ATTEMPTS) {
    return {
      ok: false,
      errorCode: 'OTP_TOO_MANY_ATTEMPTS',
      updatedRecord: record,
    };
  }
  if (!/^\d{4,6}$/.test(trimmedCode)) {
    return {
      ok: false,
      errorCode: 'OTP_INVALID',
      updatedRecord: { ...record, attempts: record.attempts + 1 },
    };
  }

  const expectedBuf = Buffer.from(record.codeHash, 'hex');
  const actualBuf = Buffer.from(
    hashSmsOtpCode(phoneDigits, trimmedCode, secret),
    'hex',
  );
  const matches =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!matches) {
    return {
      ok: false,
      errorCode: 'OTP_INVALID',
      updatedRecord: { ...record, attempts: record.attempts + 1 },
    };
  }

  return {
    ok: true,
    updatedRecord: {
      ...record,
      codeHash: '', // one-time consumption
      verifiedAt: nowMs,
    },
  };
}

export function maskPhoneForServerLog(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '+***';
  return `+${digits.slice(0, 5)}*****${digits.slice(-2)}`;
}

let cachedEskizToken: { token: string; obtainedAt: number } | null = null;

async function getEskizToken(email: string, password: string): Promise<string> {
  if (
    cachedEskizToken &&
    Date.now() - cachedEskizToken.obtainedAt < 20 * 24 * 60 * 60 * 1000
  ) {
    return cachedEskizToken.token;
  }

  const formData = new URLSearchParams();
  formData.set('email', email);
  formData.set('password', password);

  const loginRes = await fetch('https://notify.eskiz.uz/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formData.toString(),
  });
  const loginJson = (await loginRes.json().catch(() => ({}))) as {
    data?: { token?: string };
  };
  const token = loginJson?.data?.token;
  if (!loginRes.ok || !token) {
    throw new Error('ESKIZ_AUTH_FAILED');
  }
  cachedEskizToken = { token, obtainedAt: Date.now() };
  return token;
}

export async function dispatchSmsViaProvider(params: {
  phone: string;
  code: string;
}): Promise<{ provider: 'webhook' | 'eskiz' | 'server_local' }> {
  const digits = params.phone.replace(/\D/g, '');
  const formattedPhone = `+${digits}`;
  const message = `Veltrix: kod podtverzhdeniya ${params.code}`;

  const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const webhookToken = process.env.SMS_WEBHOOK_TOKEN?.trim();
    if (webhookToken) {
      headers.Authorization = `Bearer ${webhookToken}`;
    }
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone: formattedPhone,
        code: params.code,
        message,
      }),
    });
    if (!res.ok) {
      throw new Error(`SMS_WEBHOOK_ERROR_${res.status}`);
    }
    return { provider: 'webhook' };
  }

  const eskizEmail = process.env.ESKIZ_EMAIL?.trim();
  const eskizPassword = process.env.ESKIZ_PASSWORD?.trim();
  if (eskizEmail && eskizPassword) {
    const token = await getEskizToken(eskizEmail, eskizPassword);
    const body = new URLSearchParams();
    body.set('mobile_phone', digits);
    body.set('message', message);
    body.set('from', process.env.ESKIZ_FROM?.trim() || '4546');

    const sendRes = await fetch('https://notify.eskiz.uz/api/message/sms/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    if (!sendRes.ok) {
      throw new Error(`ESKIZ_SEND_ERROR_${sendRes.status}`);
    }
    return { provider: 'eskiz' };
  }

  // Server-local fallback when no external SMS gateway env vars are configured.
  // Intentionally never returns or echoes the OTP code to client responses.
  console.info(
    `[veltrix-sms] Server OTP dispatched for ${maskPhoneForServerLog(formattedPhone)}`,
  );
  return { provider: 'server_local' };
}
