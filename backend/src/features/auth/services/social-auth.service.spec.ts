import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { generateKeyPairSync } from 'node:crypto';
import { SocialAuthService, safeOAuthReturn } from './social-auth.service';
import { authHash } from './enrollment.service';

describe('Social authentication boundaries', () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKey = keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const jwt = new JwtService();
  function setup() {
    const config = new ConfigService({ app: { env: 'production', frontendOrigin: 'https://aptimate.online', apiPrefix: 'api/v1' },
      GOOGLE_AUTH_ENABLED: true, GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_REDIRECT_URI: 'https://aptimate.online/api/v1/auth/google/callback',
      FACEBOOK_AUTH_ENABLED: true, FACEBOOK_APP_ID: '123', FACEBOOK_APP_SECRET: 'secret', FACEBOOK_GRAPH_API_VERSION: 'v27.0',
      FACEBOOK_REDIRECT_URI: 'https://aptimate.online/api/v1/auth/facebook/callback' });
    const db = { query: jest.fn() };
    const users = { findAuthUserById: jest.fn(), findCredentialByEmail: jest.fn(), updateLastLogin: jest.fn() };
    const enrollments = { bindGoogleRegistration: jest.fn(), create: jest.fn().mockResolvedValue('pending') };
    const service = new SocialAuthService(db as any, config, jwt, users as any, {} as any, enrollments as any);
    return { service, db, users, enrollments, config };
  }
  afterEach(() => jest.restoreAllMocks());
  it.each(['https://evil.test', '//evil.test', '/\\evil.test', '/%2fevil.test', '/api/v1/auth/logout', '/\n'])('rejects external/unsafe return paths: %s', path => {
    expect(safeOAuthReturn(path)).toBe('/');
  });
  it('requests consent for the Gmail bound to the email link, and account selection for ordinary sign-in', async () => {
    const {service, enrollments} = setup();
    enrollments.bindGoogleRegistration.mockResolvedValue('learner@gmail.com');
    const registration = await service.start('google', '/', undefined, { token: 'cookie', proof: 'proof' });
    const params = new URL(registration.url).searchParams;
    expect(params.get('login_hint')).toBe('learner@gmail.com');
    expect(params.get('prompt')).toBe('consent');
    const login = new URL((await service.start('google', '/')).url).searchParams;
    expect(login.get('prompt')).toBe('select_account');
    expect(login.has('login_hint')).toBe(false);
  });
  it('preserves an internal destination', () => expect(safeOAuthReturn('/profile/history?skill=writing')).toBe('/profile/history?skill=writing'));
  it('binds state to browser and provider before calling providers', async () => {
    const {service,db}=setup(); db.query.mockResolvedValue([]);
    const fetcher=jest.spyOn(global,'fetch');
    await expect(service.callback('google','state','other-browser','code')).rejects.toMatchObject({code:'OAUTH_STATE_INVALID'});
    expect(db.query.mock.calls[0][1]).toEqual([authHash('state'),authHash('other-browser'),'google']);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('does not auto-link a new identity by matching email', async () => {
    const {service,db,users,enrollments}=setup();
    db.query.mockResolvedValueOnce([{verifier:'v',nonce:'n',return_path:'/'}]).mockResolvedValueOnce([]);
    jest.spyOn(service as any,'identity').mockResolvedValue({provider:'google',subject:'subject',email:'existing@example.com',firstName:'A',lastName:'B'});
    await expect(service.callback('google','state','browser','code')).resolves.toMatchObject({enrollment:'pending'});
    expect(users.findCredentialByEmail).not.toHaveBeenCalled(); expect(enrollments.create).toHaveBeenCalled();
  });
  it('rejects a banned linked account', async () => {
    const {service,db,users}=setup();
    db.query.mockResolvedValueOnce([{verifier:'v',nonce:'n',return_path:'/'}]).mockResolvedValueOnce([{user_id:'u'}]);
    jest.spyOn(service as any,'identity').mockResolvedValue({provider:'google',subject:'s'});
    users.findAuthUserById.mockResolvedValue({id:'u',status:'BANNED'});
    await expect(service.callback('google','state','browser','code')).rejects.toMatchObject({code:'ACCOUNT_UNAVAILABLE'});
  });
  it.each(['valid','wrong-audience','wrong-nonce','expired','wrong-signature'])('validates Google signed ID tokens: %s', async kind => {
    const {service}=setup();
    const other=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'}).toString();
    const token=await jwt.signAsync({sub:'google-sub',nonce:kind==='wrong-nonce'?'bad':'nonce',email:'person@gmail.com'},
      {privateKey:kind==='wrong-signature'?other:privateKey,algorithm:'RS256',keyid:'key',issuer:'https://accounts.google.com',audience:kind==='wrong-audience'?'other':'client',expiresIn:kind==='expired'?-60:60});
    jest.spyOn(global,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({id_token:token}),{status:200}))
      .mockResolvedValueOnce(new Response(JSON.stringify({key:publicKey}),{status:200}));
    const result=(service as any).identity('google','code','verifier','nonce');
    if(kind==='valid') await expect(result).resolves.toMatchObject({subject:'google-sub'});
    else await expect(result).rejects.toMatchObject({code:'OAUTH_TOKEN_INVALID'});
  });
  it('rejects Facebook tokens belonging to a different app', async()=>{
    const {service}=setup();
    jest.spyOn(global,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({access_token:'token'}),{status:200}))
      .mockResolvedValueOnce(new Response(JSON.stringify({data:{is_valid:true,app_id:'other',user_id:'u',expires_at:Date.now()/1000+1000}}),{status:200}));
    await expect((service as any).identity('facebook','code','','')).rejects.toMatchObject({code:'OAUTH_TOKEN_INVALID'});
  });
  it('allows Facebook without email to enter completion, never invents an email',async()=>{
    const {service}=setup();
    jest.spyOn(global,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({access_token:'token'}),{status:200}))
      .mockResolvedValueOnce(new Response(JSON.stringify({data:{is_valid:true,app_id:'123',user_id:'u',expires_at:Date.now()/1000+1000}}),{status:200}))
      .mockResolvedValueOnce(new Response(JSON.stringify({id:'u',first_name:'Test'}),{status:200}));
    await expect((service as any).identity('facebook','code','','')).resolves.toMatchObject({subject:'u',email:undefined});
  });
});
