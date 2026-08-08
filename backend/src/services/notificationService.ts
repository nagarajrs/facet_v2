/**
 * src/services/notificationService.ts
 *
 * Sends emails (AWS SES) and SMS (AWS SNS) for document workflow events.
 * In development (NODE_ENV != "production") all messages are logged to the
 * console instead of actually sent — no AWS credentials required locally.
 */

import { SendEmailCommand } from "@aws-sdk/client-ses";
import { PublishCommand } from "@aws-sdk/client-sns";
import { sesClient, snsClient } from "../config/ses";
import { env } from "../config/env";

const isDev = env.NODE_ENV !== "production";
const FROM = env.SES_FROM_EMAIL;
const APP_URL = env.TENANT_APP_URL;

// ── Internal helpers ──────────────────────────────────────────────────────────

async function sendEmail(to: string, subject: string, body: string): Promise<void> {
  if (isDev) {
    console.log(`[EMAIL] To: ${to}\nSubject: ${subject}\n${body}\n`);
    return;
  }
  try {
    await sesClient.send(new SendEmailCommand({
      Source: FROM,
      Destination: { ToAddresses: [to] },
      Message: {
        Subject: { Data: subject },
        Body: { Text: { Data: body } },
      },
    }));
  } catch (err) {
    console.error("[SES] Failed to send email:", err);
  }
}

async function sendSms(mobile: string, message: string): Promise<void> {
  if (isDev) {
    console.log(`[SMS] To: ${mobile}\n${message}\n`);
    return;
  }
  try {
    await snsClient.send(new PublishCommand({
      PhoneNumber: mobile,
      Message: message,
      MessageAttributes: {
        "AWS.SNS.SMS.SMSType": { DataType: "String", StringValue: "Transactional" },
        "AWS.SNS.SMS.SenderID": { DataType: "String", StringValue: env.SNS_SENDER_ID },
      },
    }));
  } catch (err) {
    console.error("[SNS] Failed to send SMS:", err);
  }
}

// ── Public notification functions ─────────────────────────────────────────────

export async function notifyApprovalRequested(
  approverEmail: string,
  approverName: string,
  fileName: string,
  projectName: string,
  stage: string,
  fileDetailUrl: string
): Promise<void> {
  const subject = `[Archline] Approval Required — ${fileName}`;
  const body = `Hi ${approverName},

A document requires your approval.

Project : ${projectName}
File    : ${fileName}
Stage   : ${stage}

Please review and approve or reject the document:
${fileDetailUrl}

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(approverEmail, subject, body);
}

export async function notifyRejected(
  uploaderEmail: string,
  uploaderName: string,
  fileName: string,
  projectName: string,
  rejectedByName: string,
  stage: string,
  comment: string,
  fileDetailUrl: string
): Promise<void> {
  const subject = `[Archline] Document Rejected — ${fileName}`;
  const body = `Hi ${uploaderName},

Your document was rejected.

Project  : ${projectName}
File     : ${fileName}
Rejected : ${rejectedByName} (${stage} stage)
Comment  : ${comment}

Please address the comments and upload a new version:
${fileDetailUrl}

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(uploaderEmail, subject, body);
}

export async function notifyApproved(
  recipientEmail: string,
  recipientName: string,
  fileName: string,
  projectName: string,
  fileDetailUrl: string
): Promise<void> {
  const subject = `[Archline] Document Approved — ${fileName}`;
  const body = `Hi ${recipientName},

Good news! The following document has been fully approved.

Project : ${projectName}
File    : ${fileName}

View the document:
${fileDetailUrl}

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(recipientEmail, subject, body);
}

export async function notifyPmActionRequired(
  pmEmail: string,
  pmName: string,
  fileName: string,
  projectName: string,
  fileDetailUrl: string
): Promise<void> {
  const subject = `[Archline] Senior Architect Approved — ${fileName}`;
  const body = `Hi ${pmName},

The Senior Architect has approved the document. Your action is required.

Project : ${projectName}
File    : ${fileName}

You may now share the document with the consultant (if needed) or directly with the client:
${fileDetailUrl}

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(pmEmail, subject, body);
}

export async function notifyConsultantApproved(
  pmEmail: string,
  pmName: string,
  fileName: string,
  projectName: string,
  fileDetailUrl: string
): Promise<void> {
  const subject = `[Archline] Consultant Approved — ${fileName}`;
  const body = `Hi ${pmName},

The consultant has approved the document.

Project : ${projectName}
File    : ${fileName}

You may now share it with the client:
${fileDetailUrl}

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(pmEmail, subject, body);
}

export async function sendMagicLinkEmail(
  recipientEmail: string,
  recipientName: string,
  fileName: string,
  projectName: string,
  token: string,
  role: "Consultant" | "Client"
): Promise<void> {
  const reviewUrl = `${APP_URL}/review/${token}`;
  const subject = `[Archline] Document Review Request — ${fileName}`;
  const body = `Hi ${recipientName},

You have been invited to review a document as ${role}.

Project : ${projectName}
File    : ${fileName}

Click the link below to review and approve or reject the document.
This link expires in 1 hour.

${reviewUrl}

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(recipientEmail, subject, body);
}

export async function sendMagicLinkSms(
  mobile: string,
  fileName: string,
  token: string
): Promise<void> {
  const reviewUrl = `${APP_URL}/review/${token}`;
  const message = `Archline: Review requested for "${fileName}". Link expires in 1 hr: ${reviewUrl}`;
  await sendSms(mobile, message);
}

// ── Password reset ────────────────────────────────────────────────────────────

export async function sendPasswordResetEmail(
  recipientEmail: string,
  recipientName: string,
  token: string
): Promise<void> {
  const resetUrl = `${APP_URL}/reset-password/${token}`;
  const subject = `[Archline] Reset your password`;
  const body = `Hi ${recipientName},

We received a request to reset your Archline password.

Click the link below to choose a new password. This link expires in 1 hour
and can only be used once.

${resetUrl}

If you didn't request this, you can safely ignore this email — your
password will not be changed.

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(recipientEmail, subject, body);
}

// ── Tenant deletion lifecycle ──────────────────────────────────────────────────

export async function notifyDeletionScheduled(
  adminEmail: string,
  adminName: string,
  tenantName: string,
  purgeDate: Date
): Promise<void> {
  const subject = `[Archline] ${tenantName} scheduled for deletion`;
  const body = `Hi ${adminName},

Your Archline workspace, "${tenantName}", has been scheduled for deletion.

Your data will be permanently purged on: ${purgeDate.toDateString()}

If this was unexpected or you'd like to keep your workspace, contact your
Xovo Systems account representative before that date to cancel the deletion.

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(adminEmail, subject, body);
}

export async function notifyDeletionScheduledInternal(
  tenantName: string,
  tenantSlug: string,
  purgeDate: Date
): Promise<void> {
  const subject = `[Archline] Deletion scheduled — ${tenantName} (${tenantSlug})`;
  const body = `Tenant "${tenantName}" (slug: ${tenantSlug}) was scheduled for deletion.

Scheduled purge date: ${purgeDate.toDateString()}

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(env.INTERNAL_ALERTS_EMAIL, subject, body);
}

export async function notifyDeletionWarning(
  adminEmail: string,
  adminName: string,
  tenantName: string,
  daysRemaining: number
): Promise<void> {
  const subject = `[Archline] ${daysRemaining} days left before ${tenantName} is deleted`;
  const body = `Hi ${adminName},

This is a reminder that your Archline workspace, "${tenantName}", is
scheduled for permanent deletion in ${daysRemaining} day(s).

Contact your Xovo Systems account representative before then if you'd
like to cancel the deletion and keep your workspace.

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(adminEmail, subject, body);
}

export async function notifyDeletionWarningInternal(
  tenantName: string,
  tenantSlug: string,
  daysRemaining: number
): Promise<void> {
  const subject = `[Archline] ${daysRemaining} days left — ${tenantName} (${tenantSlug})`;
  const body = `Tenant "${tenantName}" (slug: ${tenantSlug}) has ${daysRemaining} day(s) left before scheduled purge.

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(env.INTERNAL_ALERTS_EMAIL, subject, body);
}

export async function notifyDeletionCancelled(
  adminEmail: string,
  adminName: string,
  tenantName: string
): Promise<void> {
  const subject = `[Archline] Deletion cancelled for ${tenantName}`;
  const body = `Hi ${adminName},

The scheduled deletion for your Archline workspace, "${tenantName}", has
been cancelled. Your workspace remains suspended — contact your Xovo
Systems account representative to reactivate it.

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(adminEmail, subject, body);
}

export async function notifyReadyToPurge(
  tenantName: string,
  tenantSlug: string
): Promise<void> {
  const subject = `[Archline] Ready to purge — ${tenantName} (${tenantSlug})`;
  const body = `Tenant "${tenantName}" (slug: ${tenantSlug}) has completed its 30-day
deletion grace period and is now ready to be permanently purged.

Review and confirm the purge in the admin console.

This is an automated message from Archline by Xovo Systems.`;
  await sendEmail(env.INTERNAL_ALERTS_EMAIL, subject, body);
}
