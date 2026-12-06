import { ConfigService } from '@nestjs/config';
import { EnrollmentService } from './enrollment.service';

describe('Email enrollment validation',()=>{
  function setup(){
    const query=jest.fn(); const db={query,transaction:jest.fn(async cb=>cb({query}))};
    const mail={assertConfigured:jest.fn(),sendRegistrationOtp:jest.fn(),sendGoogleRegistrationLink:jest.fn()};
    const users={findAuthUserById:jest.fn().mockResolvedValue({id:'new',role:'STUDENT'}),findCredentialByEmail:jest.fn()};
    const service=new EnrollmentService(db as any,new ConfigService({auth:{refreshSecret:'test-secret'},app:{frontendOrigin:'http://localhost:5173'},GOOGLE_AUTH_ENABLED:true}),{assertConfirmation:jest.fn(),hash:jest.fn().mockResolvedValue('stored-hash')} as any,mail as any,users as any);
    return {service,db,query,mail,users};
  }
  it('binds a Google confirmation link to the selected mailbox and creates the linked user only on confirmation', async () => {
    const {service,query,mail}=setup();
    const email='learner@gmail.com';
    const identity={provider:'google',subject:'subject-1',email,emailVerified:true};
    const row={payload:{identity},email,sends:0,failures:0};
    const details={email,firstName:'Test',lastName:'User',password:'StrongPass1!'};
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([row]);
    await expect(service.send('browser',{...details,email:'another@gmail.com'})).rejects.toMatchObject({code:'GMAIL_ACCOUNT_MISMATCH'});
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([row]).mockResolvedValueOnce([{total:0}])
      .mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await service.send('browser',details);
    const [to,url]=mail.sendGoogleRegistrationLink.mock.calls[0];
    expect(to).toBe(email);
    expect(mail.sendRegistrationOtp).not.toHaveBeenCalled();
    const proof=new URLSearchParams(new URL(url).hash.slice(1)).get('confirm')!;
    expect(proof).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [,,payload,hash]=query.mock.calls.at(-1)![1];
    query.mockResolvedValueOnce([{...row,payload:JSON.parse(payload),otp_hash:hash,otp_expires_at:new Date(Date.now()+60000)}])
      .mockResolvedValueOnce([{id:'new'}]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await expect(service.verify('browser',proof)).resolves.toMatchObject({id:'new'});
    expect(query.mock.calls.at(-2)![1]).toEqual(['new','google','subject-1',email]);
  });
  it('resends the Google link after reload using the already bound profile and password', async () => {
    const {service,query,mail}=setup();
    const email='student@gmail.com';
    const payload={firstName:'First',lastName:'Last',identity:{provider:'google',email},googleEmailLink:true,passwordHash:'original'};
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{email,payload,otp_hash:'old',sends:1,failures:0}])
      .mockResolvedValueOnce([{total:1}]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await service.send('browser',{email,firstName:'Changed',lastName:'Name'});
    expect(JSON.parse(query.mock.calls.at(-1)![1][2])).toEqual(payload);
    expect(mail.sendGoogleRegistrationLink).toHaveBeenCalledWith(email,expect.stringContaining('#confirm='),true,'First');
  });
  it('restores the previous Google link when email delivery fails', async () => {
    const {service,query,mail}=setup();
    const email='student@gmail.com';
    const expiry=new Date(Date.now()+60_000);
    const payload={identity:{provider:'google',email},googleEmailLink:true,passwordHash:'original'};
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{email,payload,otp_hash:'old',otp_expires_at:expiry,sends:1,failures:0}])
      .mockResolvedValueOnce([{total:1}]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    mail.sendGoogleRegistrationLink.mockRejectedValueOnce(new Error('SMTP unavailable'));
    await expect(service.send('browser',{email,firstName:'Test',lastName:'User'})).rejects.toThrow('SMTP unavailable');
    const [,args]=query.mock.calls.at(-1)!;
    expect(args.slice(2)).toEqual(['old',expiry]);
    expect(args[1]).toBe(query.mock.calls.at(-2)![1][3]);
  });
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
