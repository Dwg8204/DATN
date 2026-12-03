import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSocialAuthentication1760000028000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
      ALTER TABLE users ADD COLUMN email_verification_source varchar(30);
      CREATE TABLE user_auth_identities (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider varchar(12) NOT NULL CHECK(provider IN ('google','facebook')),
        provider_subject text NOT NULL, provider_email text,
        created_at timestamptz NOT NULL DEFAULT now(), last_login_at timestamptz,
        UNIQUE(provider,provider_subject), UNIQUE(user_id,provider)
      );
      CREATE TABLE auth_oauth_transactions (
        state_hash text PRIMARY KEY, browser_hash text NOT NULL,
        provider varchar(12) NOT NULL, nonce text NOT NULL, verifier text NOT NULL,
        return_path text NOT NULL, link_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
        link_auth_version integer, expires_at timestamptz NOT NULL
      );
      CREATE INDEX auth_oauth_expiry_idx ON auth_oauth_transactions(expires_at);
      CREATE TABLE auth_enrollments (
        token_hash text PRIMARY KEY, email citext, payload jsonb NOT NULL,
        otp_hash text, failures integer NOT NULL DEFAULT 0, sends integer NOT NULL DEFAULT 0,
        last_sent_at timestamptz, otp_expires_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL
      );
      CREATE INDEX auth_enrollments_email_idx ON auth_enrollments(email,created_at);
      CREATE INDEX auth_enrollments_expiry_idx ON auth_enrollments(expires_at);`);
  }
  async down(q: QueryRunner): Promise<void> {
    // Refuse a destructive rollback once passwordless users exist.
    await q.query(`DO $$ BEGIN IF EXISTS(SELECT 1 FROM users WHERE password_hash IS NULL)
      THEN RAISE EXCEPTION 'Passwordless accounts exist; disable providers instead of rolling back'; END IF; END $$;`);
    await q.query(`DROP TABLE auth_enrollments; DROP TABLE auth_oauth_transactions;
      DROP TABLE user_auth_identities; ALTER TABLE users DROP COLUMN email_verification_source;
      ALTER TABLE users ALTER COLUMN password_hash SET NOT NULL;`);
  }
}
