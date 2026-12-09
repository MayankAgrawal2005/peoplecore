import { env } from '../config/env';
import { logger } from '../config/logger';
import { prisma } from '../config/prisma';

export interface EmailSendParams {
  organizationId?: string | null;
  toEmail: string;
  toName?: string;
  subject: string;
  templateName: string;
  htmlContent: string;
}

export interface EmailSendResult {
  status: 'SENT' | 'DELIVERY_FAILED' | 'UNCONFIGURED';
  providerMsgId?: string;
  errorMessage?: string;
}

export function buildEmailTemplate(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body style="font-family:Inter,Arial,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:#0f766e;color:#ffffff;padding:20px 24px;">
      <h1 style="margin:0;font-size:20px;font-weight:700;">PeopleCore HRMS</h1>
    </div>
    <div style="padding:24px;line-height:1.6;font-size:15px;">
      <h2 style="margin-top:0;color:#0f172a;font-size:18px;">${title}</h2>
      ${bodyHtml}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;">
      <p style="font-size:12px;color:#64748b;margin:0;">
        This is an automated message from PeopleCore. Please do not reply directly unless configured.
      </p>
    </div>
  </div>
</body>
</html>`;
}

export async function sendTransactionalEmail(params: EmailSendParams): Promise<EmailSendResult> {
  if (!env.BREVO_API_KEY) {
    logger.warn(
      { templateName: params.templateName },
      'Brevo API key not configured; email not sent to external provider'
    );
    await prisma.emailDeliveryLog.create({
      data: {
        organizationId: params.organizationId ?? null,
        recipientEmail: params.toEmail,
        templateName: params.templateName,
        provider: 'brevo',
        status: 'DELIVERY_FAILED',
        errorMessage: 'BREVO_API_KEY is not configured',
      },
    });
    await prisma.integrationEvent.create({
      data: {
        organizationId: params.organizationId ?? null,
        provider: 'brevo',
        eventType: params.templateName,
        status: 'FAILED',
        failureReason: 'BREVO_API_KEY is not configured',
      },
    });
    return { status: 'UNCONFIGURED', errorMessage: 'Email provider is not configured' };
  }

  let lastError = 'Unknown error';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.BREVO_API_KEY,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: env.EMAIL_FROM_NAME, email: env.EMAIL_FROM },
          to: [{ email: params.toEmail, name: params.toName || params.toEmail }],
          replyTo: { email: env.EMAIL_REPLY_TO },
          subject: params.subject,
          htmlContent: params.htmlContent,
        }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.ok) {
        const data = (await response.json()) as { messageId?: string };
        await prisma.emailDeliveryLog.create({
          data: {
            organizationId: params.organizationId ?? null,
            recipientEmail: params.toEmail,
            templateName: params.templateName,
            provider: 'brevo',
            status: 'SENT',
            providerMsgId: data.messageId ?? null,
            retryCount: attempt - 1,
          },
        });
        await prisma.integrationEvent.create({
          data: {
            organizationId: params.organizationId ?? null,
            provider: 'brevo',
            eventType: params.templateName,
            status: 'SUCCESS',
            retryCount: attempt - 1,
          },
        });
        return { status: 'SENT', providerMsgId: data.messageId };
      }

      lastError = `Brevo HTTP ${response.status}`;
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : 'Network error';
    }
  }

  await prisma.emailDeliveryLog.create({
    data: {
      organizationId: params.organizationId ?? null,
      recipientEmail: params.toEmail,
      templateName: params.templateName,
      provider: 'brevo',
      status: 'DELIVERY_FAILED',
      retryCount: 1,
      errorMessage: lastError,
    },
  });
  await prisma.integrationEvent.create({
    data: {
      organizationId: params.organizationId ?? null,
      provider: 'brevo',
      eventType: params.templateName,
      status: 'FAILED',
      retryCount: 1,
      failureReason: lastError,
    },
  });

  return { status: 'DELIVERY_FAILED', errorMessage: lastError };
}
