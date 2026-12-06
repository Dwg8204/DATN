import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { DataSource } from 'typeorm';
import { ApplicationError } from '../../../common/errors/application.error';
import { RegisterDto } from '../dto/register.dto';
import { EnrollmentDetailsDto } from '../dto/social-auth.dto';
import { AuthRepository } from '../repositories/auth.repository';
import { PasswordService } from './password.service';
import { MailService } from './mail.service';

export const authHash = (value: string) => createHash('sha256').update(value).digest('hex');
export type SocialIdentity = { provider: 'google' | 'facebook'; subject: string; email?: string; emailVerified?: boolean; firstName: string; lastName: string };
type Payload = { googleEmailLink?: boolean; passwordHash?: string; identity?: SocialIdentity; firstName: string; lastName: string };

function requiresGoogle(email: string, payload: Payload) {
  return !payload.identity && email.toLowerCase().endsWith('@gmail.com');
}

@Injectable()
export class EnrollmentService {
  constructor(private readonly db: DataSource, private readonly config: ConfigService,
    private readonly passwords: PasswordService, private readonly mail: MailService, private readonly users: AuthRepository) {}

  async register(dto: RegisterDto) {
    this.passwords.assertConfirmation(dto.password, dto.confirmPassword);
    this.mail.assertConfigured();
    const email = dto.email.trim().toLowerCase();
    if (await this.users.findCredentialByEmail(email)) throw new ApplicationError('EMAIL_ALREADY_EXISTS', 'Email already in use.', 409);
    const token = await this.create({ passwordHash: await this.passwords.hash(dto.password), firstName: dto.firstName, lastName: dto.lastName }, email);
    await this.send(token, { email, firstName: dto.firstName, lastName: dto.lastName });
    return token;
  }

  async create(payload: Payload, email?: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.query(`DELETE FROM auth_enrollments WHERE expires_at<now()-interval '1 day'`);
    await this.db.query(`INSERT INTO auth_enrollments(token_hash,email,payload,expires_at) VALUES($1,$2,$3,now()+interval '30 minutes')`,
      [authHash(token), email ?? null, JSON.stringify(payload)]);
    return token;
  }

  async info(token: string) {
    const [row] = await this.db.query(`SELECT email,payload,otp_hash,last_sent_at FROM auth_enrollments WHERE token_hash=$1 AND expires_at>now()`, [authHash(token)]);
    if (!row) throw new ApplicationError('ENROLLMENT_EXPIRED', 'Registration expired. Please start again.', 400);
    return { email: row.email ?? '', firstName: row.payload.firstName, lastName: row.payload.lastName,
      resendAfterSeconds: row.last_sent_at ? Math.max(0, Math.ceil((new Date(row.last_sent_at).getTime() + 60_000 - Date.now()) / 1000)) : 0,
      googleRequired: requiresGoogle(row.email ?? '', row.payload), googleSocial: row.payload.identity?.provider === 'google', codeSent: Boolean(row.otp_hash), social: Boolean(row.payload.identity) };
  }

  async send(token: string, details: EnrollmentDetailsDto) {
    this.mail.assertConfigured();
    const email = details.email.trim().toLowerCase();
    let gmail = false;
    let googleSocial = false;
    let firstName = details.firstName;
    let previousHash: string | null = null;
    let previousExpiry: Date | null = null;
    let otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.db.transaction(async m => {
      // Serialize sends to the same address across tabs, IPs and enrollment tokens.
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`enroll:${email}`]);
      const [row] = await m.query(`SELECT * FROM auth_enrollments WHERE token_hash=$1 AND expires_at>now() FOR UPDATE`, [authHash(token)]);
      if (!row || row.failures >= 5) throw new ApplicationError('ENROLLMENT_EXPIRED', 'Registration expired. Please start again.', 400);
      if ((!row.payload.identity || row.sends > 0) && row.email !== email) throw new ApplicationError('ENROLLMENT_EMAIL_MISMATCH', 'Start registration again to change email.', 400);
      gmail = requiresGoogle(email, row.payload);
      googleSocial = row.payload.identity?.provider === 'google';
      if (googleSocial && row.payload.identity.email?.trim().toLowerCase() !== email)
        throw new ApplicationError('GMAIL_ACCOUNT_MISMATCH', 'Use the selected Google email.', 400);
      if (gmail || googleSocial) {
        if (String(this.config.get('GOOGLE_AUTH_ENABLED')) !== 'true')
          throw new ApplicationError('OAUTH_DISABLED', 'Google sign-in is required for Gmail registration.', 503);
        otp = randomBytes(32).toString('base64url');
        delete row.payload.googleNonce;
        if (googleSocial) row.payload.googleEmailLink = true;
      }
      const [usage] = await m.query(`SELECT COALESCE(sum(sends),0)::int AS total,max(last_sent_at) AS recent
        FROM auth_enrollments WHERE email=$1 AND created_at>now()-interval '1 hour'`, [email]);
      if (row.sends >= 5 || usage.total >= 5 || (usage.recent && Date.now() - new Date(usage.recent).getTime() < 60_000))
        throw new ApplicationError('VERIFICATION_RATE_LIMIT', 'Please wait before requesting another code.', 429);
      const [existing] = await m.query('SELECT id FROM users WHERE email=$1', [email]);
      if (existing) throw new ApplicationError('EMAIL_ALREADY_EXISTS', 'Sign in to your existing account to link this provider.', 409);
      // A Google resend uses the profile and password already bound to this enrollment.
      previousHash = row.otp_hash ?? null;
      previousExpiry = row.otp_expires_at ?? null;
      const resendGoogle = googleSocial && Boolean(row.otp_hash && row.payload.passwordHash);
      if (row.payload.identity && !resendGoogle) {
        const password = details.password ?? '';
        this.passwords.assertConfirmation(password, password);
        row.payload.passwordHash = await this.passwords.hash(password);
      }
      const payload = resendGoogle ? row.payload : { ...row.payload, firstName: details.firstName, lastName: details.lastName };
      firstName = payload.firstName;
      await m.query(`UPDATE auth_enrollments SET email=$2,payload=$3,otp_hash=$4,
        sends=sends+1,last_sent_at=now(),otp_expires_at=now()+interval '10 minutes' WHERE token_hash=$1`,
        [authHash(token), email, JSON.stringify(payload), this.otpHash(token, otp)]);
    });
    if (gmail || googleSocial) {
      const url = new URL('/auth/verify-email', this.config.getOrThrow<string>('app.frontendOrigin'));
      url.hash = new URLSearchParams({ [googleSocial ? 'confirm' : 'gmail']: otp }).toString();
      try {
        await this.mail.sendGoogleRegistrationLink(email, url.href, googleSocial, firstName);
      } catch (error) {
        if (googleSocial) {
          // Keep the previous link usable and avoid showing the inbox on a failed first delivery.
          await this.db.query(`UPDATE auth_enrollments SET otp_hash=$3,otp_expires_at=$4
            WHERE token_hash=$1 AND otp_hash=$2`, [authHash(token), this.otpHash(token, otp), previousHash, previousExpiry]);
        }
        throw error;
      }
      return;
    }
    await this.mail.sendRegistrationOtp(email, details.firstName, otp);
  }

  async bindGoogleRegistration(token: string, proof: string, nonce: string) {
    const rows = await this.db.query(`WITH bound AS (
      UPDATE auth_enrollments SET payload=jsonb_set(payload,'{googleNonce}',to_jsonb($3::text))
      WHERE token_hash=$1 AND otp_hash=$2 AND expires_at>now() AND otp_expires_at>now()
        AND failures<5 AND lower(email) LIKE '%@gmail.com' AND NOT (payload ? 'identity')
      RETURNING email) SELECT email FROM bound`, [authHash(token), this.otpHash(token, proof), nonce]);
    if (!rows.length) throw new ApplicationError('GMAIL_LINK_INVALID', 'Request a new link in the original browser.', 400);
    return rows[0].email as string;
  }

  async verify(token: string, otp: string, password?: string,
    google?: { nonce: string; identity: SocialIdentity }) {
    let userId: string | null = null;
    try {
      userId = await this.db.transaction(async m => {
        const [row] = await m.query(`SELECT * FROM auth_enrollments WHERE token_hash=$1 AND expires_at>now() FOR UPDATE`, [authHash(token)]);
        if (!row || !row.otp_hash || row.failures >= 5 || new Date(row.otp_expires_at) <= new Date()) return null;
        const payload = row.payload as Payload;
        const gmail = requiresGoogle(row.email, payload);
        if (gmail) {
          if (!google || !row.payload.googleNonce || row.payload.googleNonce !== google.nonce)
            throw new ApplicationError('GMAIL_LINK_INVALID', 'Open the verification link from your email.', 400);
          if (google.identity.provider !== 'google' || !google.identity.emailVerified ||
              google.identity.email?.trim().toLowerCase() !== row.email.toLowerCase())
            throw new ApplicationError('GMAIL_ACCOUNT_MISMATCH', 'Choose the Google account used for registration.', 400);
          payload.identity = google.identity;
        } else if (google) {
          throw new ApplicationError('GMAIL_LINK_INVALID', 'Google registration does not match this session.', 400);
        } else if (row.otp_hash !== this.otpHash(token, otp)) {
          await m.query('UPDATE auth_enrollments SET failures=failures+1 WHERE token_hash=$1', [authHash(token)]);
          return null;
        }
        if (payload.googleEmailLink && (!payload.passwordHash || payload.identity?.provider !== 'google' ||
            payload.identity.email?.trim().toLowerCase() !== row.email || !/^[A-Za-z0-9_-]{43}$/.test(otp))) return null;
        if (!gmail && payload.identity && !payload.googleEmailLink) {
          if (!password || !payload.passwordHash) return null;
          this.passwords.assertConfirmation(password, password);
          if (!await this.passwords.verify(password, payload.passwordHash)) return null;
        }
        const [user] = await m.query(`INSERT INTO users(email,password_hash,first_name,last_name,role_id,status,email_verified_at,email_verification_source)
          SELECT $1,$2,$3,$4,id,'ACTIVE',now(),$5 FROM roles WHERE code='STUDENT' RETURNING id`,
          [row.email, payload.passwordHash ?? null, payload.firstName, payload.lastName, gmail || payload.googleEmailLink ? 'GOOGLE_EMAIL_LINK' : 'EMAIL_OTP']);
        if (!user) throw new Error('STUDENT role has not been seeded');
        if (payload.identity) await m.query(`INSERT INTO user_auth_identities(user_id,provider,provider_subject,provider_email,last_login_at)
          VALUES($1,$2,$3,$4,now())`, [user.id, payload.identity.provider, payload.identity.subject, payload.identity.email ?? null]);
        await m.query('DELETE FROM auth_enrollments WHERE token_hash=$1', [authHash(token)]);
        return user.id as string;
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new ApplicationError('ACCOUNT_ALREADY_EXISTS', 'Account already exists. Please sign in.', 409);
      throw error;
    }
    if (!userId) throw new ApplicationError('OTP_INVALID_OR_EXPIRED', 'The code is incorrect or expired.', 400);
    const user = await this.users.findAuthUserById(userId);
    if (!user) throw new Error('Registered account missing');
    return user;
  }

  private otpHash(token: string, otp: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('auth.refreshSecret')).update(`${token}:${otp}`).digest('hex');
  }
}
