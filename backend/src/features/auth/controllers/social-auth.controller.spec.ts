import { ConfigService } from '@nestjs/config';
import { requireAuthOrigin } from './social-auth.controller';
import { setSessionCookies } from '../services/auth-session-cookie';
import { AuthController } from './auth.controller';

describe('Registration and OAuth HTTP boundary',()=>{
  const config=new ConfigService({app:{env:'production',frontendOrigin:'https://aptimate.online',apiPrefix:'api/v1'},auth:{refreshTtlDays:7}});
  it.each([undefined,'null','https://evil.example'])('rejects an untrusted origin %s',origin=>{
    expect(()=>requireAuthOrigin({get:()=>origin} as any,config)).toThrow();
  });
  it('register returns only pending status and scoped enrollment cookie',async()=>{
    const enroll={register:jest.fn().mockResolvedValue('opaque-pending-token')};
    const controller=new AuthController({} as any,{} as any,{} as any,config,enroll as any);
    const response={cookie:jest.fn()};
    const result=await controller.register({} as any,{get:()=> 'https://aptimate.online'} as any,response as any);
    expect(result).toEqual({verificationRequired:true});
    expect(response.cookie).toHaveBeenCalledTimes(1);
    expect(response.cookie).toHaveBeenCalledWith('aptimate_enrollment','opaque-pending-token',expect.objectContaining({httpOnly:true,secure:true,sameSite:'lax',path:'/api/v1/auth'}));
    expect(JSON.stringify(result)).not.toContain('token');
  });
  it('issues existing production cookie contract without exposing tokens',()=>{
    const response={cookie:jest.fn()};
    setSessionCookies(response as any,config,{accessToken:'access',refreshToken:'refresh',expiresIn:900});
    expect(response.cookie).toHaveBeenNthCalledWith(1,'aptimate_access_token','access',expect.objectContaining({path:'/api/v1',secure:true,httpOnly:true}));
    expect(response.cookie).toHaveBeenNthCalledWith(2,'aptimate_refresh_token','refresh',expect.objectContaining({path:'/api/v1/auth',secure:true,httpOnly:true}));
  });
});
