import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { TokenPair } from './token.service';

export function setSessionCookies(response: Response, config: ConfigService, pair: TokenPair) {
  const path = `/${config.get<string>('app.apiPrefix', 'api/v1')}`;
  const options = { httpOnly: true, secure: config.get('app.env') === 'production', sameSite: 'lax' as const };
  response.cookie('aptimate_access_token', pair.accessToken, { ...options, path, maxAge: pair.expiresIn * 1000 });
  response.cookie('aptimate_refresh_token', pair.refreshToken, { ...options, path: `${path}/auth`,
    maxAge: config.get<number>('auth.refreshTtlDays', 7) * 86_400_000 });
}
