import { join } from 'node:path';

type EmailAction = { link: string; label: string } | { code: string };
type AccountEmail = {
  language: 'vi' | 'en';
  title: string;
  greeting: string;
  description: string;
  instructions: string;
  footer: string;
  action: EmailAction;
};

function renderAccountEmail(content: AccountEmail, escape: (value: string) => string) {
  const { language, title, greeting, description, instructions, footer, action } = content;
  const actionHtml = 'link' in action
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td class="button" bgcolor="#da1e21" align="center" style="border-radius:9px;mso-padding-alt:13px 16px">
    <a href="${escape(action.link)}" style="display:block;padding:13px 16px;font:700 15px/20px Arial,sans-serif;color:#fff;text-decoration:none">${action.label}</a>
  </td></tr></table>`
    : `<p class="code" dir="ltr" style="margin:0;background-color:#fff1f2;border:1px solid #fecdd3;border-radius:9px;padding:12px 8px;text-align:center;font:bold 30px/1.4 Arial,sans-serif;letter-spacing:6px;color:#a11332">${escape(action.code)}</p>`;
  const html = `<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${title} · AptiMate</title><style>
@media (max-width: 600px) {
  .outer { padding: 24px 16px !important; }
  .inner { padding: 30px 24px !important; }
  h1 { font-size: 25px !important; }
}
@media (prefers-color-scheme: dark) {
  .page, .outer { background-color: #020617 !important; }
  .card { background-color: #0f172a !important; border-color: #243247 !important; }
  .rule { border-color: #243247 !important; }
  .title { color: #f8fafc !important; }
  .body { color: #cbd5e1 !important; }
  .foot { color: #94a3b8 !important; }
  .code { background-color: #321923 !important; border-color: #633143 !important; color: #fda4af !important; }
  .button { background-color: #e11d48 !important; }
  .logo-light { display: none !important; }
  .logo-dark { display: block !important; max-height: none !important; }
}
</style></head>
<body class="page" style="margin:0;background-color:#f7fafc;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td class="outer" align="center" style="padding:60px 16px;background-color:#f7fafc">
<table role="presentation" class="card" width="536" cellspacing="0" cellpadding="0" style="width:100%;max-width:536px;background-color:#fff;border:1px solid #e5e5e5;border-radius:14px">
<tr><td class="inner" align="left" style="padding:38px 44px">
  <div class="rule" style="padding-bottom:24px;border-bottom:1px solid #e5e5e5">
    <img class="logo-light" src="cid:aptimate-light" alt="AptiMate" width="84" style="display:block;border:0">
    <!--[if !mso]><!--><img class="logo-dark" src="cid:aptimate-dark" alt="AptiMate" width="84" style="display:none;max-height:0;overflow:hidden;mso-hide:all;border:0"><!--<![endif]-->
  </div>
  <h1 class="title" style="margin:26px 0 18px;font-size:30px;line-height:1.25;color:#131927">${title}</h1>
  <p class="title" style="margin:0 0 8px;font-size:15px;color:#131927;line-height:1.5"><strong>${escape(greeting)}</strong></p>
  <p class="body" style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#403738">${description}</p>
  ${actionHtml}
  <p class="body" style="margin:18px 0 22px;font-size:14px;line-height:1.55;color:#403738">${instructions}</p>
  <p class="foot rule" style="margin:0;padding-top:18px;border-top:1px solid #e5e5e5;color:#6b7280;font-size:13px;line-height:1.55">${footer}</p>
</td></tr></table></td></tr></table></body></html>`;
  return {
    subject: `AptiMate — ${title}`,
    text: [greeting, description, 'link' in action ? `${action.label}: ${action.link}` : action.code, instructions, footer].join('\n\n'),
    html,
    attachments: ['light', 'dark'].map(theme => ({
      filename: `aptimate-${theme}.png`,
      path: join(__dirname, '../../../../resources/email', `aptimate-${theme}.png`),
      cid: `aptimate-${theme}`,
    })),
  };
}

export function googleConfirmationEmail(link: string, firstName: string, social: boolean, escape: (value: string) => string) {
  return renderAccountEmail({
    language: 'vi',
    title: social ? 'Xác nhận đăng ký' : 'Xác nhận email của bạn',
    greeting: firstName ? `Chào ${firstName},` : 'Chào bạn,',
    description: social
      ? 'Bạn đã chọn Google để tạo tài khoản AptiMate. Xác nhận địa chỉ email để hoàn tất đăng ký.'
      : 'Mở liên kết dưới đây rồi chọn đúng tài khoản Google bạn đã dùng để đăng ký AptiMate.',
    action: { link, label: social ? 'Xác nhận' : 'Xác nhận email' },
    instructions: 'Mở liên kết trong trình duyệt đã đăng ký trong vòng 10 phút.',
    footer: 'Nếu bạn không yêu cầu đăng ký, bạn có thể bỏ qua thư này.',
  }, escape);
}

export function passwordResetEmail(otp: string, firstName: string, ttl: number, language: 'vi' | 'en', escape: (value: string) => string) {
  const vi = language === 'vi';
  return renderAccountEmail({
    language,
    title: vi ? 'Mã đặt lại mật khẩu' : 'Password reset code',
    greeting: vi ? `Chào ${firstName || 'bạn'},` : firstName ? `Hello ${firstName},` : 'Hello,',
    description: vi ? 'Dùng mã bên dưới để đặt lại mật khẩu AptiMate của bạn.' : 'Use the code below to reset your AptiMate password.',
    action: { code: otp },
    instructions: vi ? `Mã này có hiệu lực trong ${ttl} phút.` : `This code expires in ${ttl} minutes.`,
    footer: vi ? 'Nếu bạn không yêu cầu đặt lại mật khẩu, bạn có thể bỏ qua thư này.' : 'If you did not request a password reset, you can ignore this email.',
  }, escape);
}
