import { config } from "./config.js";

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  actionUrl: string;
}

export interface EmailSendResult {
  delivered: boolean;
  devPreviewUrl?: string;
}

/**
 * Sends transactional email via Resend when RESEND_API_KEY is configured.
 * Otherwise logs cleanly in development and returns a preview URL so flows
 * remain testable end-to-end without third-party keys.
 */
export async function sendEmail(payload: EmailPayload): Promise<EmailSendResult> {
  if (config.resendApiKey) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      console.error("Failed to send email via Resend:", response.status, details);
      return { delivered: false };
    }
    return { delivered: true };
  }

  console.log(
    `[DEV EMAIL] To: ${payload.to} | Subject: ${payload.subject} | Link: ${payload.actionUrl}`
  );
  return {
    delivered: false,
    devPreviewUrl: config.isProd ? undefined : payload.actionUrl,
  };
}

export function buildVerificationEmail(to: string, displayName: string, rawToken: string): EmailPayload {
  const actionUrl = `${config.appUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
  return {
    to,
    subject: "Verify your Quest-o-gram email",
    actionUrl,
    text: `Hi ${displayName},\n\nWelcome to Quest-o-gram! Verify your email address by visiting:\n${actionUrl}\n\nThis link expires in 24 hours.`,
    html: `
      <div style="font-family: system-ui, sans-serif; color: #1f2b22; max-width: 520px; margin: 0 auto;">
        <h2 style="color: #214e34;">Verify your Quest-o-gram email</h2>
        <p>Hi ${escapeHtml(displayName)},</p>
        <p>Confirm your email address to complete your universal Quest-o-gram account setup.</p>
        <p style="margin: 24px 0;">
          <a href="${actionUrl}" style="background: #214e34; color: #ffffff; padding: 12px 20px; border-radius: 10px; text-decoration: none; font-weight: 600;">Verify Email</a>
        </p>
        <p style="font-size: 13px; color: #5c6b60;">Or copy this link: ${actionUrl}</p>
        <p style="font-size: 12px; color: #7a8a7e;">This link expires in 24 hours.</p>
      </div>
    `,
  };
}

export function buildPasswordResetEmail(to: string, displayName: string, rawToken: string): EmailPayload {
  const actionUrl = `${config.appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  return {
    to,
    subject: "Reset your Quest-o-gram password",
    actionUrl,
    text: `Hi ${displayName},\n\nWe received a request to reset your Quest-o-gram password. Visit:\n${actionUrl}\n\nThis link expires in 1 hour. If you didn't request this, ignore this email.`,
    html: `
      <div style="font-family: system-ui, sans-serif; color: #1f2b22; max-width: 520px; margin: 0 auto;">
        <h2 style="color: #214e34;">Reset your password</h2>
        <p>Hi ${escapeHtml(displayName)},</p>
        <p>Click below to choose a new password for your Quest-o-gram account.</p>
        <p style="margin: 24px 0;">
          <a href="${actionUrl}" style="background: #214e34; color: #ffffff; padding: 12px 20px; border-radius: 10px; text-decoration: none; font-weight: 600;">Reset Password</a>
        </p>
        <p style="font-size: 13px; color: #5c6b60;">Or copy this link: ${actionUrl}</p>
        <p style="font-size: 12px; color: #7a8a7e;">This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>
      </div>
    `,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
