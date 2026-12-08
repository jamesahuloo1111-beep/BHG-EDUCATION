import nodemailer from 'nodemailer';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

export function isEmailDeliveryConfigured(): boolean {
  return isResendConfigured() || isSmtpConfigured();
}

export function getEmailSenderAddress(): string {
  return (
    process.env.SMTP_FROM?.trim() ||
    process.env.RESEND_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    'B.H.G Education Consult <no-reply@bhgeduconsult.com>'
  );
}

export async function sendPasswordResetEmail(params: {
  toEmail: string;
  recipientName: string;
  roleLabel: 'Student' | 'Teacher';
  code: string;
  resetUrl: string;
}): Promise<{ delivered: boolean; provider?: 'resend' | 'smtp'; error?: string }> {
  const from = getEmailSenderAddress();
  const subject = 'B.H.G Education Consult — Password Recovery Code';

  const safeName = escapeHtml(params.recipientName || 'Learner');
  const safeRole = escapeHtml(params.roleLabel);
  const safeCode = escapeHtml(params.code);
  const safeResetUrl = escapeHtml(params.resetUrl);

  const textBody = [
    `Hello ${params.recipientName},`,
    '',
    `We received a request to reset the password for your B.H.G Education Consult ${params.roleLabel} account.`,
    '',
    `Your one-time 6-digit recovery code is: ${params.code}`,
    'This code expires in 15 minutes and can only be used once.',
    '',
    `Or open the direct reset link below:`,
    params.resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this message.',
    '',
    'B.H.G Education Consult — Nationwide, Ghana',
  ].join('\n');

  const htmlBody = `
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; color: #162447; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 28px;">
      <p style="font-family: Arial, sans-serif; font-size: 11px; font-weight: bold; letter-spacing: 0.18em; text-transform: uppercase; color: #B4832E; margin: 0 0 8px;">
        B.H.G Education Consult · ${safeRole} Portal
      </p>
      <h1 style="font-size: 22px; margin: 0 0 16px; color: #162447;">Password Recovery</h1>
      <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; margin: 0 0 16px;">
        Hello ${safeName}, we received a request to reset the password for your ${safeRole} account.
      </p>
      <div style="background: #F9F8F5; border: 1px solid #d4af37; border-radius: 10px; padding: 16px; text-align: center; margin: 20px 0;">
        <p style="font-family: Arial, sans-serif; font-size: 12px; color: #475569; margin: 0 0 6px;">
          One-Time 6-Digit Recovery Code (expires in 15 minutes)
        </p>
        <p style="font-family: monospace; font-size: 28px; font-weight: bold; letter-spacing: 0.25em; margin: 0; color: #162447;">
          ${safeCode}
        </p>
      </div>
      <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; margin: 0 0 18px;">
        You can enter this 6-digit code in the portal or click the direct recovery button below:
      </p>
      <p style="margin: 0 0 24px;">
        <a href="${safeResetUrl}" style="display: inline-block; font-family: Arial, sans-serif; background: #162447; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 22px; border-radius: 8px;">
          Reset Account Password
        </a>
      </p>
      <p style="font-family: Arial, sans-serif; font-size: 12px; color: #64748b; line-height: 1.5; margin: 0;">
        If you did not request a password reset, please ignore this email. Your existing password remains unchanged.
      </p>
    </div>
  `;

  if (isResendConfigured()) {
    try {
      const apiKey = process.env.RESEND_API_KEY!.trim();
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [params.toEmail],
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        return { delivered: false, provider: 'resend', error: `Resend HTTP ${resp.status}: ${errText}` };
      }
      return { delivered: true, provider: 'resend' };
    } catch (err) {
      return {
        delivered: false,
        provider: 'resend',
        error: err instanceof Error ? err.message : 'Resend request failed.',
      };
    }
  }

  if (isSmtpConfigured()) {
    try {
      const port = Number(process.env.SMTP_PORT || '587') || 587;
      const secure = port === 465 || process.env.SMTP_SECURE === 'true';
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST!.trim(),
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER!.trim(),
          pass: process.env.SMTP_PASS!.trim(),
        },
      });
      await transporter.sendMail({
        from,
        to: params.toEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });
      return { delivered: true, provider: 'smtp' };
    } catch (err) {
      return {
        delivered: false,
        provider: 'smtp',
        error: err instanceof Error ? err.message : 'SMTP delivery failed.',
      };
    }
  }

  return { delivered: false, error: 'Email delivery provider is not configured.' };
}
