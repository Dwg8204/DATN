import { ConfigService } from '@nestjs/config';
import { EnrollmentService } from './enrollment.service';

describe('Email enrollment validation',()=>{
  function setup(){
    const query=jest.fn(); const db={query,transaction:jest.fn(async cb=>cb({query}))};
    const mail={assertConfigured:jest.fn(),sendRegistrationOtp:jest.fn()};
    const users={findAuthUserById:jest.fn().mockResolvedValue({id:'new',role:'STUDENT'}),findCredentialByEmail:jest.fn()};
    const service=new EnrollmentService(db as any,new ConfigService({auth:{refreshSecret:'test-secret'}}),{} as any,mail as any,users as any);
    return {service,db,query,mail,users};
  }
  it('commits failed OTP attempts instead of rolling them back',async()=>{
    const {service,query,db}=setup();
    query.mockResolvedValueOnce([{email:'student@example.org',payload:{firstName:'Test',lastName:'Student'},otp_hash:'different',failures:0,otp_expires_at:new Date(Date.now()+60000)}]).mockResolvedValueOnce([]);
    await expect(service.verify('cookie','123456')).rejects.toMatchObject({code:'OTP_INVALID_OR_EXPIRED'});
    expect(query.mock.calls[1][0]).toContain('failures=failures+1');
    expect(db.transaction).toHaveReturned();
  });
  it.each([null,{otp_hash:'hash',failures:5,otp_expires_at:new Date(Date.now()+60000)},
    {otp_hash:'hash',failures:0,otp_expires_at:new Date(0)}])('does not create users for expired/locked enrollment',async row=>{
    const {service,query}=setup();query.mockResolvedValueOnce(row?[row]:[]);
    await expect(service.verify('cookie','123456')).rejects.toMatchObject({code:'OTP_INVALID_OR_EXPIRED'});
    expect(query).toHaveBeenCalledTimes(1);
  });
  it('refuses collision with an existing email, without sending OTP',async()=>{
    const {service,query,mail}=setup();
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{payload:{identity:{}},email:'a@example.com',sends:0,failures:0}])
      .mockResolvedValueOnce([{total:0,recent:null}]).mockResolvedValueOnce([{id:'existing'}]);
    await expect(service.send('token',{email:'a@example.com',firstName:'A',lastName:'B'})).rejects.toMatchObject({code:'EMAIL_ALREADY_EXISTS'});
    expect(mail.sendRegistrationOtp).not.toHaveBeenCalled();
  });
  it('does not permit changing email after sending a code',async()=>{
    const {service,query}=setup();query.mockResolvedValueOnce([]).mockResolvedValueOnce([{payload:{identity:{}},email:'a@example.com',sends:1,failures:0}]);
    await expect(service.send('token',{email:'b@example.com',firstName:'A',lastName:'B'})).rejects.toMatchObject({code:'ENROLLMENT_EMAIL_MISMATCH'});
  });
});
