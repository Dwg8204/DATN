import { SocialAuthController } from './controllers/social-auth.controller';
import { SocialAuthService } from './services/social-auth.service';
import { EnrollmentService } from './services/enrollment.service';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './controllers/auth.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { AuthRepository } from './repositories/auth.repository';
import { AuthService } from './services/auth.service';
import { MailService } from './services/mail.service';
import { PasswordResetService } from './services/password-reset.service';
import { PasswordService } from './services/password.service';
import { TokenService } from './services/token.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' }), JwtModule.register({})],
  controllers: [AuthController, SocialAuthController],
  providers: [EnrollmentService, SocialAuthService, AuthRepository, AuthService, PasswordService, TokenService, PasswordResetService, MailService, JwtStrategy, JwtAuthGuard, RolesGuard],
  exports: [JwtModule, JwtAuthGuard, RolesGuard, AuthRepository, PasswordService, MailService],
})
export class AuthModule {}
