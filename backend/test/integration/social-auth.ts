import 'reflect-metadata';
import 'dotenv/config';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../../src/database/data-source-options';
import { CreateCoreSchema1760000001000 } from '../../src/database/migrations/1760000001000-CreateCoreSchema';
import { AddSocialAuthentication1760000028000 } from '../../src/database/migrations/1760000028000-AddSocialAuthentication';
import { EnrollmentService, authHash } from '../../src/features/auth/services/enrollment.service';
import { AuthRepository } from '../../src/features/auth/repositories/auth.repository';
import { SocialAuthService } from '../../src/features/auth/services/social-auth.service';
import { JwtService } from '@nestjs/jwt';
import { PasswordService } from '../../src/features/auth/services/password.service';

async function main() {
  const url=process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  assert.ok(url, 'A local database URL is required');
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname), 'This test only runs against a local database');
  const db=new DataSource({...createDataSourceOptions({...process.env,DATABASE_URL:url}),logging:false});
  await db.initialize(); const runner=db.createQueryRunner(); await runner.connect(); await runner.startTransaction();
  try {
    const schema=`social_test_${randomUUID().replaceAll('-','')}`;
    await runner.query(`CREATE SCHEMA "${schema}"`);
    await runner.query(`SET LOCAL search_path TO "${schema}",public`);
    // Existing enum/extension types are only read from public. All tables below are isolated and rolled back.
    await new CreateCoreSchema1760000001000().up(runner);
    await runner.query(`ALTER TABLE users ADD COLUMN auth_version integer NOT NULL DEFAULT 0;
      CREATE TABLE audit_logs(actor_id uuid,action text,entity_type text,entity_id uuid,changes jsonb);
      INSERT INTO roles(code,name) VALUES('STUDENT','Student'),('ADMIN','Admin');`);
    const migration=new AddSocialAuthentication1760000028000();
    await migration.up(runner);
    const isolated={query:(sql:string,args?:any[])=>runner.query(sql,args),transaction:async(cb:any)=>{
      await runner.startTransaction();
      try {const result=await cb(isolated);await runner.commitTransaction();return result;}
      catch(e){await runner.rollbackTransaction();throw e;}
    }};
    const config=new ConfigService({auth:{refreshSecret:'test-only-secret',passwordHashRounds:10},
      app:{env:'production',frontendOrigin:'https://aptimate.online',apiPrefix:'api/v1'},
      GOOGLE_AUTH_ENABLED:true,GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',
      GOOGLE_REDIRECT_URI:'https://aptimate.online/api/v1/auth/google/callback'});
    const passwords=new PasswordService(config); const repo=new AuthRepository(isolated as any);
    let lastOtp=''; let sends=0;
    let emailLink = '';
    const mail={async sendGoogleRegistrationLink(_email:string,url:string){emailLink=url;},assertConfigured(){},async sendRegistrationOtp(_email:string,_name:string,otp:string){lastOtp=otp;sends++;}};
    const enroll=new EnrollmentService(isolated as any,config,passwords,mail as any,repo);
    const dto={email:'new@example.invalid',firstName:'Test',lastName:'Learner',password:'ValidPassword1!',confirmPassword:'ValidPassword1!'};
    const token=await enroll.register(dto);
    assert.equal(await repo.findCredentialByEmail(dto.email),null,'No user before verification');
    const [pending]=await runner.query('SELECT otp_hash,payload FROM auth_enrollments WHERE token_hash=$1',[authHash(token)]);
    assert.notEqual(pending.otp_hash,lastOtp);assert.notEqual(pending.payload.passwordHash,dto.password);
    const correct=lastOtp;
    await assert.rejects(enroll.verify(token,correct==='000000'?'999999':'000000'));
    assert.equal((await runner.query('SELECT failures FROM auth_enrollments WHERE token_hash=$1',[authHash(token)]))[0].failures,1);
    const user=await enroll.verify(token,correct);
    assert.equal(user.role,'STUDENT');assert.equal(user.status,'ACTIVE');
    assert.ok(await passwords.verify(dto.password,(await repo.findCredentialByEmail(dto.email))!.passwordHash));
    assert.equal((await runner.query('SELECT email_verification_source FROM users WHERE id=$1',[user.id]))[0].email_verification_source,'EMAIL_OTP');
    await assert.rejects(enroll.verify(token,correct),'OTP must be single-use');
    await assert.rejects(enroll.register(dto),'Duplicate email must not replace user');
    const social=await enroll.create({identity:{provider:'facebook',subject:'fb-1',firstName:'Test',lastName:'User'},firstName:'Test',lastName:'User'});
    await assert.rejects(enroll.send(social,{email:dto.email,firstName:'Test',lastName:'User',password:dto.password}),'No auto-link existing email');
    const socialEmail='social@example.invalid';
    await enroll.send(social,{email:socialEmail,firstName:'Test',lastName:'User',password:dto.password});
    const socialOtp=lastOtp;
    await assert.rejects(enroll.send(social,{email:socialEmail,firstName:'Test',lastName:'User',password:dto.password}),'Resend cooldown');
    await assert.rejects(enroll.verify(social,socialOtp,'Different1!'));
    const socialUser=await enroll.verify(social,socialOtp,dto.password);
    assert.ok(await passwords.verify(dto.password,(await repo.findCredentialByEmail(socialEmail))!.passwordHash));
    assert.equal((await runner.query('SELECT user_id FROM user_auth_identities WHERE provider_subject=$1',['fb-1']))[0].user_id,socialUser.id);
    const locked=await enroll.register({...dto,email:'locked@example.invalid'});const lockedOtp=lastOtp;
    for(let i=0;i<5;i++)await assert.rejects(enroll.verify(locked,lockedOtp==='111111'?'222222':'111111'));
    await assert.rejects(enroll.verify(locked,lockedOtp),'Correct OTP must not bypass lockout');
    await runner.startTransaction();
    await runner.query("UPDATE users SET password_hash=NULL WHERE id=$1",[socialUser.id]);
    try {await assert.rejects(migration.down(runner),/Passwordless accounts exist/);}finally{await runner.rollbackTransaction();}
    const oauth=new SocialAuthService(isolated as any,config,new JwtService(),repo,passwords,enroll);
    (oauth as any).identity=async()=>({provider:'google',subject:'google-test-sub',email:dto.email,firstName:'Test',lastName:'User'});
    await oauth.requirePassword(user,dto.password);
    const flow=await oauth.start('google','/',user);
    const state=new URL(flow.url).searchParams.get('state')!;
    await oauth.callback('google',state,flow.browser,'fixture-code');
    assert.equal((await runner.query('SELECT user_id FROM user_auth_identities WHERE provider_subject=$1',['google-test-sub']))[0].user_id,user.id);
    await assert.rejects(oauth.callback('google',state,flow.browser,'fixture-code'),'OAuth callback single use');
    await oauth.unlink(user,'google');
    assert.equal((await runner.query('SELECT count(*)::int AS n FROM audit_logs'))[0].n,2);
    assert.equal((await repo.findAuthUserById(user.id))!.authVersion,1);
    assert.equal(sends,3);
    const gmail = 'aptimate-fixture@gmail.com';
    const registration = await enroll.register({...dto, email:gmail});
    const proof = new URLSearchParams(new URL(emailLink).hash.slice(1)).get('gmail')!;
    assert.ok(proof);
    await assert.rejects(enroll.verify(registration, proof));
    await assert.rejects(oauth.start('google','/',undefined,{token:'other-browser',proof}));
    const identity = {provider:'google', subject:'google-gmail', email:gmail, emailVerified:true, firstName:'Test',lastName:'User'};
    const complete = async (email:string, verified:boolean) => {
      const begin = await oauth.start('google','/',undefined,{token:registration,proof});
      (oauth as any).identity = async () => ({...identity,email,emailVerified:verified});
      return oauth.callback('google',new URL(begin.url).searchParams.get('state')!,begin.browser,'fixture',registration);
    };
    await assert.rejects(complete('other@gmail.com',true));
    await assert.rejects(complete(gmail,false));
    assert.equal(await repo.findCredentialByEmail(gmail),null);
    const completed = await complete(gmail,true);
    assert.ok(completed.user);
    const [linked] = await runner.query('SELECT user_id FROM user_auth_identities WHERE provider_subject=$1',[identity.subject]);
    assert.equal(linked.user_id,completed.user.id);
    assert.ok(await passwords.verify(dto.password,(await repo.findCredentialByEmail(gmail))!.passwordHash));
    await assert.rejects(complete(gmail,true));
    console.log('PASS: isolated migration, pending registration, hashed OTP/password, lockout, replay, duplicate email, social completion, no automatic linking, resend cooldown and rollback guard.');
  } finally {await runner.rollbackTransaction();await runner.release();await db.destroy();}
}
main().catch(error=>{console.error('Social auth DB test failed:', error?.message);process.exitCode=1;});
