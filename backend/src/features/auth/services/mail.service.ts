import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { Transporter } from 'nodemailer';
import { ApplicationError } from '../../../common/errors/application.error';
import { basename, join } from 'node:path';

type NotificationEmailAttachment = {
  name: string;
  mimeType: string;
  url: string;
  publicId: string;
};

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;

  constructor(private readonly config: ConfigService) {
    const user = config.get<string>('smtp.user');
    const password = config.get<string>('smtp.password');
    this.transporter = config.get<boolean>('smtp.enabled', false) ? nodemailer.createTransport({
      host: config.getOrThrow<string>('smtp.host'), port: config.get<number>('smtp.port', 587),
      secure: config.get<boolean>('smtp.secure', false),
      pool: true,
      maxConnections: 2,
      maxMessages: 100,
      connectionTimeout: config.get<number>('smtp.connectionTimeoutMs', 5000),
      greetingTimeout: config.get<number>('smtp.greetingTimeoutMs', 5000),
      socketTimeout: config.get<number>('smtp.socketTimeoutMs', 10000),
      ...(user && password ? { auth: { user, pass: password } } : {}),
    }) : null;
  }

  assertConfigured(): void {
    if (!this.transporter) throw new ApplicationError('EMAIL_SERVICE_DISABLED', 'Email delivery is not configured. Please contact an administrator.', 503);
  }

  async sendGoogleRegistrationLink(to: string, link: string, googleSocial = false): Promise<void> {
    this.assertConfigured();
    const label = googleSocial ? 'Xác nhận' : 'Xác nhận email';
    try {
      await this.transporter!.sendMail({ from: this.config.getOrThrow<string>('smtp.from'), to,
        subject: 'AptiMate — ' + label,
        text: label + ': ' + link + '\nMở trong trình duyệt đã đăng ký trong vòng 10 phút. Nếu không yêu cầu, hãy bỏ qua thư.',
        html: '<p>Mở liên kết trong trình duyệt đã đăng ký trong vòng 10 phút.</p><p><a href="' +
          this.escape(link) + '" style="display:inline-block;padding:12px 20px;background:#bc1934;color:white;border-radius:6px">' + label + '</a></p><p>Nếu không yêu cầu đăng ký, hãy bỏ qua thư này.</p>' });
    } catch {
      throw new ApplicationError('EMAIL_DELIVERY_FAILED', 'Unable to send verification email.', 503);
    }
  }

  async sendRegistrationOtp(to: string, firstName: string, otp: string): Promise<void> {
    this.assertConfigured();
    try {
      await this.transporter!.sendMail({ from: this.config.getOrThrow<string>('smtp.from'), to,
        subject: 'AptiMate — Verify your email / Xác minh email',
        text: `Hello ${firstName}, your AptiMate registration code is ${otp}. It expires in 10 minutes.\nMã xác minh đăng ký AptiMate của bạn: ${otp}. Có hiệu lực 10 phút. Nếu không yêu cầu, hãy bỏ qua thư này.` });
    } catch {
      this.logger.error('Registration email delivery failed.');
      throw new ApplicationError('EMAIL_DELIVERY_FAILED', 'Unable to send verification email. Please try again later.', 503);
    }
  }

  async sendPasswordResetOtp(to: string, firstName: string, otp: string, ttlMinutes: number): Promise<void> {
    this.assertConfigured();
    const transporter = this.transporter;
    if (!transporter) throw new ApplicationError('EMAIL_SERVICE_DISABLED', 'Password reset emails are temporarily unavailable. Please try again later.', 503);
    try {
      await transporter.sendMail({
      from: this.config.getOrThrow<string>('smtp.from'), to, subject: 'AptiMate password reset code',
      text: `Hello ${firstName}, your AptiMate password reset code is ${otp}. It expires in ${ttlMinutes} minutes.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto"><h2 style="color:#e41e2b">AptiMate</h2><p>Hello ${this.escape(firstName)},</p><p>Use this code to reset your password:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px;color:#e41e2b">${otp}</p><p>This code expires in ${ttlMinutes} minutes. If you did not request it, you can ignore this email.</p></div>`,
      });
    } catch {
      this.logger.error('SMTP delivery failed while sending a password reset code.');
      throw new ApplicationError('EMAIL_DELIVERY_FAILED', 'We could not send the verification code. Please try again in a few minutes.', 503);
    }
  }

  async sendNotificationEmail(
    recipients: string[],
    subject: string,
    content: string,
    attachment?: NotificationEmailAttachment,
    learningReminder = false,
  ): Promise<void> {
    this.assertConfigured();
    const transporter = this.transporter;
    if (!transporter) throw new ApplicationError('EMAIL_SERVICE_DISABLED', 'Email delivery is not configured.', 503);
    if (recipients.length === 0) return;
    try {
      const mailAttachments = attachment ? [{
        filename: attachment.name,
        contentType: attachment.mimeType,
        path: attachment.publicId.startsWith('local:notification-attachments/')
          ? join(process.cwd(), 'uploads', 'notification-attachments', basename(attachment.publicId))
          : attachment.url,
      }] : undefined;
      const origin = this.config.get<string>('app.frontendOrigin');
      const reminderLinks = learningReminder && origin ? {
        study: new URL('/profile/dashboard', origin).href,
        settings: new URL('/profile?disableReminderEmail=1#learning-preferences', origin).href,
      } : null;
      const footerText = reminderLinks ? `\n\nLộ trình hôm nay: ${reminderLinks.study}\nTắt email nhắc học: ${reminderLinks.settings}` : '';
      const footerHtml = reminderLinks ? `<p><a href="${this.escape(reminderLinks.study)}">Mở lộ trình hôm nay</a></p><p><a href="${this.escape(reminderLinks.settings)}">Tắt email nhắc học</a></p>` : '';
      await Promise.all(recipients.map(to => transporter.sendMail({
          from: this.config.getOrThrow<string>('smtp.from'),
          to,
          subject,
          text: content + footerText,
          html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#222"><h2 style="color:#e41e2b">AptiMate</h2><div style="white-space:pre-wrap;line-height:1.6">${this.escape(content)}</div>${footerHtml}</div>`,
          attachments: mailAttachments,
        })));
    } catch {
      this.logger.error('SMTP delivery failed while sending a notification email.');
      throw new ApplicationError('EMAIL_DELIVERY_FAILED', 'The notification email could not be delivered. Please check the SMTP configuration and try again.', 503);
    }
  }

  async sendLearningReportEmail(
    to: string,
    reports: Array<{ headline: string; summary: string; actionPath: string }>,
  ): Promise<void> {
    this.assertConfigured();
    if (!reports.length) return;
    const origin = this.config.get<string>('app.frontendOrigin');
    if (!origin) throw new ApplicationError('REPORT_EMAIL_ORIGIN_REQUIRED', 'Report email links are not configured.', 503);
    const settings = new URL('/profile?disableReportEmail=1#learning-preferences', origin).href;
    const entries = reports.map(report => {
      if (!/^\/profile\/reports\/[0-9a-f-]{36}$/i.test(report.actionPath))
        throw new ApplicationError('REPORT_EMAIL_LINK_INVALID', 'Report link is invalid.', 503);
      return { ...report, url: new URL(report.actionPath, origin).href };
    });
    try {
      await this.transporter!.sendMail({
        from: this.config.getOrThrow<string>('smtp.from'), to,
        subject: entries.length === 1 ? entries[0].headline : 'Báo cáo học tập của bạn trên AptiMate',
        text: entries.map(r => `${r.headline}\n${r.summary}\nXem báo cáo: ${r.url}`).join('\n\n') + `\n\nTắt email báo cáo: ${settings}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#222"><h2 style="color:#e41e2b">AptiMate</h2>${
          entries.map(r => `<section><h3>${this.escape(r.headline)}</h3><p style="white-space:pre-line">${this.escape(r.summary)}</p><p><a href="${this.escape(r.url)}">Xem báo cáo học tập</a></p></section>`).join('')
        }<p><a href="${this.escape(settings)}">Tắt email báo cáo</a></p></div>`,
      });
    } catch {
      this.logger.error('SMTP delivery failed while sending a learning report.');
      throw new ApplicationError('EMAIL_DELIVERY_FAILED', 'The learning report email could not be delivered.', 503);
    }
  }

  private escape(value: string): string {
    return value.replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char] ?? char);
  }
}
