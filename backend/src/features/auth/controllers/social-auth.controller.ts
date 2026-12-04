import { Body, Controller, Delete, Get, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { ApplicationError } from '../../../common/errors/application.error';
import { CurrentUser } from '../decorators/current-user.decorator';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { AuthUser } from '../types/auth-user.type';
import { EnrollmentDetailsDto, VerifyEnrollmentDto } from '../dto/social-auth.dto';
import { EnrollmentService } from '../services/enrollment.service';
import { providerName, SocialAuthService } from '../services/social-auth.service';
import { TokenService } from '../services/token.service';
import { setSessionCookies } from '../services/auth-session-cookie';

export function requireAuthOrigin(request: Request, config: ConfigService) {
  const expected = config.get<string>('app.frontendOrigin');
  if (!expected || request.get('origin') !== expected)
    throw new ApplicationError('ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.', 403);
}
export function temporaryAuthCookie(response: Response, config: ConfigService, name: string, value: string, maxAge = 30 * 60_000) {
  response.cookie(name, value, { httpOnly: true, secure: config.get('app.env') === 'production', sameSite: 'lax',
    path: `/${config.get('app.apiPrefix', 'api/v1')}/auth`, maxAge });
}

@Controller('auth')
export class SocialAuthController {
  constructor(private readonly social: SocialAuthService, private readonly enrollments: EnrollmentService,
    private readonly tokens: TokenService, private readonly config: ConfigService) {}

  @Get('providers') providers() { return { google: this.social.enabled('google'), facebook: this.social.enabled('facebook'), supportEmail: this.config.get('AUTH_SUPPORT_EMAIL', '') }; }

  @Get('registration')
  info(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    return this.enrollments.info(req.cookies?.aptimate_enrollment ?? '');
  }
  @Post('registration/google')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async startGoogleRegistration(@Body('proof') proof: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    requireAuthOrigin(req, this.config);
    if (typeof proof !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(proof))
      throw new ApplicationError('GMAIL_LINK_INVALID', 'Invalid registration link.', 400);
    const result = await this.social.start('google', '/', undefined, { token: req.cookies?.aptimate_enrollment ?? '', proof });
    temporaryAuthCookie(res, this.config, 'aptimate_oauth_google', 'gmail.' + result.browser, 600_000);
    res.setHeader('Cache-Control', 'no-store');
    return { url: result.url };
  }

  @Post('registration/send-code')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async send(@Body() dto: EnrollmentDetailsDto, @Req() req: Request) {
    requireAuthOrigin(req, this.config);
    await this.enrollments.send(req.cookies?.aptimate_enrollment ?? '', dto);
    return { verificationRequired: true };
  }
  @Post('registration/verify')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verify(@Body() dto: VerifyEnrollmentDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    requireAuthOrigin(req, this.config);
    const user = await this.enrollments.verify(req.cookies?.aptimate_enrollment ?? '', dto.otp, dto.password);
    const pair = await this.tokens.issue(user, { userAgent: req.get('user-agent'), ipAddress: req.ip });
    setSessionCookies(res, this.config, pair);
    temporaryAuthCookie(res, this.config, 'aptimate_enrollment', '', 0);
    const { authVersion, ...profile } = user;
    return { profile, expiresIn: pair.expiresIn };
  }
  @Get('identities') @UseGuards(JwtAuthGuard)
  identities(@CurrentUser() user: AuthUser, @Res({passthrough: true}) res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    return this.social.identities(user);
  }
  @Post('identities/:provider/link') @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async link(@Param('provider') provider: string, @CurrentUser() user: AuthUser,
    @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    requireAuthOrigin(req, this.config);
    providerName(provider);
    const result = await this.social.start(provider, '/account/connections', user);
    temporaryAuthCookie(res, this.config, `aptimate_oauth_${provider}`, 'link.' + result.browser, 600_000);
    return { url: result.url };
  }
  @Delete('identities/:provider') @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async unlink(@Param('provider') provider: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    requireAuthOrigin(req, this.config);
    await this.social.unlink(user, provider);
    return { signedOut: true };
  }
  @Get(':provider/start')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async start(@Param('provider') provider: string, @Query('returnTo') returnTo: string, @Res() res: Response) {
    const result = await this.social.start(provider, returnTo);
    temporaryAuthCookie(res, this.config, `aptimate_oauth_${provider}`, result.browser, 600_000);
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(result.url);
  }
  @Get(':provider/callback')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async callback(@Param('provider') provider: string, @Query('state') state: string, @Query('code') code: string,
    @Req() req: Request, @Res() res: Response) {
    const origin = this.config.getOrThrow<string>('app.frontendOrigin');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const browserCookie = req.cookies?.[`aptimate_oauth_${provider}`] ?? '';
    const linking = browserCookie.startsWith('link.');
    const gmail = browserCookie.startsWith('gmail.');
    try {
      providerName(provider);
      const result = await this.social.callback(provider, typeof state === 'string' ? state : '',
        gmail ? browserCookie.slice(6) : linking ? browserCookie.slice(5) : browserCookie,
        typeof code === 'string' ? code : undefined, ...(gmail ? [req.cookies?.aptimate_enrollment ?? ''] : []));
      temporaryAuthCookie(res, this.config, `aptimate_oauth_${provider}`, '', 0);
      if (result.enrollment) temporaryAuthCookie(res, this.config, 'aptimate_enrollment', result.enrollment);
      if (result.user) {
        const pair = await this.tokens.issue(result.user, { userAgent: req.get('user-agent'), ipAddress: req.ip });
        setSessionCookies(res, this.config, pair);
      }
      const path = result.enrollment ? '/auth/verify-email' : result.linked ? '/account/connections'
        : `/auth/complete?returnTo=${encodeURIComponent(result.returnPath)}`;
      res.redirect(new URL(path, origin).href);
    } catch (e) {
      const error = e instanceof ApplicationError ? e.code : 'OAUTH_PROVIDER_FAILED';
      const path = linking ? '/account/connections' : '/auth/complete';
      res.redirect(new URL(`${path}?error=${encodeURIComponent(error)}`, origin).href);
    }
  }
}
