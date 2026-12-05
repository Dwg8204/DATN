import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { ApplicationError } from '../../../common/errors/application.error';
import { AuthRepository } from '../repositories/auth.repository';
import { AuthUser } from '../types/auth-user.type';
import { authHash, EnrollmentService, SocialIdentity } from './enrollment.service';
import { PasswordService } from './password.service';

export function safeOAuthReturn(value: unknown): string {
  // eslint-disable-next-line no-control-regex -- Reject ASCII control characters in OAuth return paths.
  return typeof value === 'string' && /^\/(?!\/)/.test(value) && !/[\\\r\n\x00-\x20]/.test(value)
    && !/%(?:2f|5c|0[ad])/i.test(value) && !value.startsWith('/api/') ? value.slice(0, 1000) : '/';
}
export function providerName(value: string): 'google' | 'facebook' {
  if (value !== 'google' && value !== 'facebook') throw new ApplicationError('OAUTH_PROVIDER_INVALID', 'Unknown provider.', 400);
  return value;
}

@Injectable()
export class SocialAuthService {
  private certificates: { expires: number; keys: Record<string, string> } | null = null;
  constructor(private readonly db: DataSource, private readonly config: ConfigService, private readonly jwt: JwtService,
    private readonly users: AuthRepository, private readonly passwords: PasswordService, private readonly enrollments: EnrollmentService) { }

  enabled(provider: string) {
    return String(this.config.get(`${provider.toUpperCase()}_AUTH_ENABLED`, false)) === 'true';
  }
  private settings(provider: 'google' | 'facebook') {
    if (!this.enabled(provider)) throw new ApplicationError('OAUTH_DISABLED', 'This sign-in method is unavailable.', 503);
    const prefix = provider.toUpperCase();
    const id = this.config.getOrThrow<string>(`${prefix}_${provider === 'google' ? 'CLIENT' : 'APP'}_ID`);
    const secret = this.config.getOrThrow<string>(`${prefix}_${provider === 'google' ? 'CLIENT' : 'APP'}_SECRET`);
    const redirect = this.config.getOrThrow<string>(`${prefix}_REDIRECT_URI`);
    const url = new URL(redirect);
    const production = this.config.get('app.env') === 'production';
    if (url.username || url.password || url.search || url.hash || url.pathname !== `/${this.config.get('app.apiPrefix', 'api/v1')}/auth/${provider}/callback`
      || (production && (url.protocol !== 'https:' || url.origin !== this.config.get('app.frontendOrigin')))
      || (!production && url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
      throw new ApplicationError('OAUTH_CONFIGURATION_INVALID', 'Provider callback is not configured correctly.', 503);
    return { id, secret, redirect };
  }
  private facebookBase() {
    return `https://graph.facebook.com/${this.config.getOrThrow<string>('FACEBOOK_GRAPH_API_VERSION')}`;
  }
  async start(rawProvider: string, returnPath: unknown, user?: AuthUser, registration?: { token: string; proof: string }) {
    const provider = providerName(rawProvider);
    const { id, redirect } = this.settings(provider);
    const state = randomBytes(32).toString('base64url'), browser = randomBytes(32).toString('base64url');
    const nonce = (registration ? 'gmail.' : '') + randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url');
    const loginHint = registration ? await this.enrollments.bindGoogleRegistration(registration.token, registration.proof, nonce) : undefined;
    await this.db.query('DELETE FROM auth_oauth_transactions WHERE expires_at<now()');
    await this.db.query(`INSERT INTO auth_oauth_transactions(state_hash,browser_hash,provider,nonce,verifier,return_path,link_user_id,link_auth_version,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '10 minutes')`,
      [authHash(state), authHash(browser), provider, nonce, verifier, safeOAuthReturn(returnPath), user?.id ?? null, user?.authVersion ?? null]);
    const url = new URL(provider === 'google' ? 'https://accounts.google.com/o/oauth2/v2/auth'
      : `https://www.facebook.com/${this.config.getOrThrow<string>('FACEBOOK_GRAPH_API_VERSION')}/dialog/oauth`);
    url.search = new URLSearchParams({
      client_id: id, redirect_uri: redirect, response_type: 'code', state,
      scope: provider === 'google' ? 'openid email profile' : 'public_profile,email',
      ...(provider === 'google' ? {
        nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256', ...(loginHint ? { login_hint: loginHint, prompt: 'consent' } : { prompt: 'select_account' })
      } : {})
    }).toString();
    return { url: url.href, browser };
  }

  async callback(rawProvider: string, state: string, browser: string, code?: string, enrollmentToken = '') {
    const provider = providerName(rawProvider);
    this.settings(provider);
    if (!state || !browser) throw new ApplicationError('OAUTH_STATE_INVALID', 'Sign-in expired. Please start again.', 400);
    const [tx] = await this.db.query(`WITH consumed AS (DELETE FROM auth_oauth_transactions WHERE state_hash=$1 AND browser_hash=$2
      AND provider=$3 AND expires_at>now() RETURNING *) SELECT * FROM consumed`, [authHash(state), authHash(browser), provider]);
    if (!tx) throw new ApplicationError('OAUTH_STATE_INVALID', 'Sign-in expired. Please start again.', 400);
    if (!code) throw new ApplicationError('OAUTH_CANCELLED', 'Sign-in was cancelled.', 400);
    const identity = await this.identity(provider, code, tx.verifier, tx.nonce);
    if (provider === 'google' && tx.nonce.startsWith('gmail.')) {
      const user = await this.enrollments.verify(enrollmentToken, '', undefined, { nonce: tx.nonce, identity });
      return { user, returnPath: '/' };
    }
    if (tx.link_user_id) {
      const user = await this.users.findAuthUserById(tx.link_user_id);
      if (!user || user.status !== 'ACTIVE' || user.authVersion !== tx.link_auth_version)
        throw new ApplicationError('ACCOUNT_UNAVAILABLE', 'Please sign in again.', 403);
      try {
        await this.db.transaction(async m => {
          const [locked] = await m.query('SELECT status,auth_version,deleted_at FROM users WHERE id=$1 FOR UPDATE', [user.id]);
          if (!locked || locked.deleted_at || locked.status !== 'ACTIVE' || locked.auth_version !== tx.link_auth_version)
            throw new ApplicationError('ACCOUNT_UNAVAILABLE', 'Please sign in again.', 403);
          if (provider === 'google') {
            const email = identity.email?.trim().toLowerCase();
            if (!email) throw new ApplicationError('LINK_EMAIL_UNAVAILABLE', 'Google email is required to link this account.', 400);
            const [owner] = await m.query('SELECT id FROM users WHERE lower(email)=$1 AND id<>$2 LIMIT 1', [email, user.id]);
            if (owner) throw new ApplicationError('LINK_EMAIL_IN_USE', 'This Google email belongs to another AptiMate account.', 409);
          }
          await m.query(`INSERT INTO user_auth_identities(user_id,provider,provider_subject,provider_email)
            VALUES($1,$2,$3,$4)`, [user.id, provider, identity.subject, identity.email ?? null]);
          await m.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,changes) VALUES($1,'AUTH_IDENTITY_LINKED','user',$1,$2)`, [user.id, JSON.stringify({ provider })]);
        });
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new ApplicationError('IDENTITY_ALREADY_LINKED', 'This provider account is already linked.', 409);
        throw e;
      }
      return { linked: true, returnPath: '/account/connections' };
    }
    const [linked] = await this.db.query('SELECT user_id FROM user_auth_identities WHERE provider=$1 AND provider_subject=$2', [provider, identity.subject]);
    if (linked) {
      const user = await this.users.findAuthUserById(linked.user_id);
      if (!user || user.status !== 'ACTIVE') throw new ApplicationError('ACCOUNT_UNAVAILABLE', 'This account is unavailable.', 403);
      await this.users.updateLastLogin(user.id);
      await this.db.query('UPDATE user_auth_identities SET last_login_at=now() WHERE provider=$1 AND provider_subject=$2', [provider, identity.subject]);
      return { user, returnPath: tx.return_path };
    }
    // Never attach to an existing account just because provider emails match.
    const token = await this.enrollments.create({ identity, firstName: identity.firstName, lastName: identity.lastName }, identity.email);
    return { enrollment: token, returnPath: '/auth/verify-email' };
  }

  async requirePassword(user: AuthUser, password: string) {
    const credential = await this.users.findCredentialByEmail(user.email);
    if (!credential?.passwordHash) throw new ApplicationError('SET_PASSWORD_REQUIRED', 'Set a password using email verification before managing linked accounts.', 400);
    if (!await this.passwords.verify(password, credential.passwordHash)) throw new ApplicationError('CURRENT_PASSWORD_INCORRECT', 'Current password is incorrect.', 400);
  }
  async identities(user: AuthUser) {
    const credential = await this.users.findCredentialByEmail(user.email);
    return {
      hasPassword: Boolean(credential?.passwordHash), identities: await this.db.query(
        'SELECT provider,created_at,last_login_at FROM user_auth_identities WHERE user_id=$1 ORDER BY provider', [user.id])
    };
  }
  async unlink(user: AuthUser, provider: string) {
    providerName(provider);
    await this.db.transaction(async m => {
      const [row] = await m.query('SELECT password_hash,status,deleted_at,auth_version FROM users WHERE id=$1 FOR UPDATE', [user.id]);
      if (!row || row.deleted_at || row.status !== 'ACTIVE' || row.auth_version !== user.authVersion) throw new ApplicationError('ACCOUNT_UNAVAILABLE', 'Please sign in again.', 403);
      if (!row.password_hash) throw new ApplicationError('SET_PASSWORD_REQUIRED', 'Set a password first.', 400);
      await m.query('DELETE FROM user_auth_identities WHERE user_id=$1 AND provider=$2', [user.id, provider]);
      await this.users.revokeAllRefreshTokens(user.id, m);
      await m.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,changes) VALUES($1,'AUTH_IDENTITY_UNLINKED','user',$1,$2)`, [user.id, JSON.stringify({ provider })]);
    });
  }

  private async json(url: string, init?: RequestInit): Promise<any> {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), redirect: 'error' });
      if (!response.ok) throw new Error('Provider rejected request');
      return await response.json();
    } catch { throw new ApplicationError('OAUTH_PROVIDER_FAILED', 'Provider sign-in failed. Please try again.', 502); }
  }
  private async identity(provider: 'google' | 'facebook', code: string, verifier: string, nonce: string): Promise<SocialIdentity> {
    const { id, secret, redirect } = this.settings(provider);
    if (provider === 'google') {
      const token = await this.json('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier })
      });
      if (typeof token.id_token !== 'string') throw new ApplicationError('OAUTH_TOKEN_INVALID', 'Invalid provider response.', 400);
      if (!this.certificates || this.certificates.expires < Date.now()) {
        this.certificates = { keys: await this.json('https://www.googleapis.com/oauth2/v1/certs'), expires: Date.now() + 300_000 };
      }
      try {
        const header = JSON.parse(Buffer.from(token.id_token.split('.')[0], 'base64url').toString());
        let key = this.certificates.keys[header.kid];
        if (!key) { this.certificates = { keys: await this.json('https://www.googleapis.com/oauth2/v1/certs'), expires: Date.now() + 300_000 }; key = this.certificates.keys[header.kid]; }
        if (!key || header.alg !== 'RS256') throw new Error('Invalid key');
        const claims = await this.jwt.verifyAsync(token.id_token, {
          publicKey: key, algorithms: ['RS256'], audience: id,
          issuer: ['https://accounts.google.com', 'accounts.google.com']
        });
        if (claims.nonce !== nonce || typeof claims.sub !== 'string' || !claims.sub || typeof claims.exp !== 'number' || (claims.azp && claims.azp !== id)) throw new Error('Invalid claims');
        return {
          provider, subject: claims.sub, emailVerified: claims.email_verified === true, email: typeof claims.email === 'string' ? claims.email : undefined,
          firstName: String(claims.given_name ?? '').slice(0, 100), lastName: String(claims.family_name ?? '').slice(0, 100)
        };
      } catch { throw new ApplicationError('OAUTH_TOKEN_INVALID', 'Invalid provider identity.', 400); }
    }
    const token = await this.json(`${this.facebookBase()}/oauth/access_token`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: id, client_secret: secret, redirect_uri: redirect, code })
    });
    if (typeof token.access_token !== 'string') throw new ApplicationError('OAUTH_TOKEN_INVALID', 'Invalid provider response.', 400);
    const debug = await this.json(`${this.facebookBase()}/debug_token?${new URLSearchParams({ input_token: token.access_token })}`,
      { headers: { Authorization: `Bearer ${id}|${secret}` } });
    if (!debug.data?.is_valid || debug.data.app_id !== id || typeof debug.data.user_id !== 'string' || !Number.isFinite(debug.data.expires_at) || debug.data.expires_at <= Date.now() / 1000)
      throw new ApplicationError('OAUTH_TOKEN_INVALID', 'Invalid provider identity.', 400);
    const profile = await this.json(`${this.facebookBase()}/me?${new URLSearchParams({
      fields: 'id,email,first_name,last_name',
      appsecret_proof: createHmac('sha256', secret).update(token.access_token).digest('hex')
    })}`, { headers: { Authorization: `Bearer ${token.access_token}` } });
    if (profile.id !== debug.data.user_id) throw new ApplicationError('OAUTH_TOKEN_INVALID', 'Invalid provider identity.', 400);
    return {
      provider, subject: profile.id, email: typeof profile.email === 'string' ? profile.email : undefined,
      firstName: String(profile.first_name ?? '').slice(0, 100), lastName: String(profile.last_name ?? '').slice(0, 100)
    };
  }
}
