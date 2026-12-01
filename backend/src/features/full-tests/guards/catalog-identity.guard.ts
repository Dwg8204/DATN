import { ExecutionContext } from '@nestjs/common';

import { Injectable } from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';

@Injectable()
export class CatalogIdentityGuard extends JwtAuthGuard {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    if (!req.cookies?.aptimate_access_token && !req.headers.authorization)
      return true;
    return super.canActivate(context);
  }
}
