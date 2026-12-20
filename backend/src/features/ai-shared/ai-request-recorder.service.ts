import { Injectable } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { DataSource } from "typeorm";
import { GeminiGenerationInput, GeminiUsage } from "./gemini.types";

import { AiProviderError } from './ai-provider.error';

// Same standard text rates as Writing. Count cached input at full price for budgeting.
export type BudgetScope = 'CHATBOT' | 'PERSONALIZATION' | 'EMBEDDING';
const textRates = { input: 0.30, output: 2.50 };
const rates = { CHATBOT: textRates, PERSONALIZATION: textRates, EMBEDDING: { input: 0.15, output: 0 } };
function cost(scope: BudgetScope, input: number, output: number) {
  return Math.ceil((input * rates[scope].input + output * rates[scope].output) * 100) / 100_000_000;
}

@Injectable()
export class AiRequestRecorder {
  constructor(private readonly db: DataSource) {}

  async start(
    input: {
      model: string;
      context: Omit<GeminiGenerationInput["context"], "userId"> & {
        userId: string | null;
      };
    },
    request: unknown,
    provider = "gemini",
    paid = false,
  ): Promise<string> {
    const id = randomUUID();
    const { context, model } = input;
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(request))
      .digest("hex");
    await this.db.query(
      `INSERT INTO ai_requests(
      id,user_id,purpose,provider,model,chat_message_id,idempotency_key,
      request_fingerprint,config_snapshot,status,pricing_snapshot,currency,started_at)
      VALUES($1,$2,$3,$8,$4,$5,$1,$6,$7,'RUNNING',$9,'USD',now())`,
      [
        id,
        context.userId,
        context.purpose,
        model,
        context.chatMessageId ?? null,
        fingerprint,
        JSON.stringify({ promptVersion: context.promptVersion, model }),
        provider,
        JSON.stringify({ tier: provider === "gemini" ? (paid ? "PAID" : "FREE") : "UNPRICED" }),
      ],
    );
    return id;
  }

  async reserve(id: string, scope: BudgetScope, limit: number, input: number, output: number) {
    if (!Number.isFinite(limit) || limit <= 0 || !Number.isSafeInteger(input) ||
        input <= 0 || !Number.isSafeInteger(output) || output < 0 || (scope !== 'EMBEDDING' && output === 0))
      throw new AiProviderError('CONFIG_INVALID');
    const reserved = cost(scope, input, output);
    await this.db.transaction(async manager => {
      const lock = scope === 'CHATBOT' ? 'aptimate_paid_chat_daily' : 'aptimate_daily_' + scope;
      await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lock]);
      const rows = await manager.query(
        `WITH reservation AS (
           UPDATE ai_requests SET pricing_snapshot=$2::jsonb, started_at=statement_timestamp()
           WHERE id=$1 AND status='RUNNING' AND NOT (pricing_snapshot ? 'reserved')
             AND $3::numeric + (
               SELECT COALESCE(sum(COALESCE(actual_cost, (pricing_snapshot->>'reserved')::numeric)),0)
               FROM ai_requests WHERE pricing_snapshot->>'tier'='PAID'
               AND (pricing_snapshot->>'scope'=$5 OR ($5='CHATBOT' AND purpose='CHAT'))
               AND started_at >= date_trunc('day',statement_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')
                 AT TIME ZONE 'Asia/Ho_Chi_Minh'
             ) <= $4::numeric
           RETURNING id
         ) SELECT id FROM reservation`,
        [id, JSON.stringify({ tier: 'PAID', reserved, scope, ...rates[scope] }), reserved, limit, scope],
      );
      if (!rows.length) throw new AiProviderError('QUOTA');
    });
  }

  async settle(id: string, scope: BudgetScope, usage: GeminiUsage) {
    const input = usage.promptTokenCount;
    const output = scope === 'EMBEDDING' ? 0 : usage.candidatesTokenCount;
    const thoughts = usage.thoughtsTokenCount ?? 0;
    // Unknown usage keeps the reservation, including on interrupted calls.
    if (!input || output == null || ![input, output, thoughts].every(n => Number.isSafeInteger(n) && n >= 0))
      return null;
    const amount = cost(scope, input, output + thoughts);
    await this.db.query(
      `UPDATE ai_requests SET actual_cost=$2,input_tokens=$3,output_tokens=$4,
       reasoning_tokens=$5,cached_input_tokens=$6 WHERE id=$1`,
      [id, amount, input, output, thoughts, usage.cachedContentTokenCount ?? null],
    );
    return amount;
  }

  async complete(
    id: string,
    usage: GeminiUsage,
    actualCost: number | null = 0,
  ) {
    await this.db.query(
      `UPDATE ai_requests SET status='COMPLETED',completed_at=now(),
      input_tokens=$2,output_tokens=$3,cached_input_tokens=$4,reasoning_tokens=$5,actual_cost=$6 WHERE id=$1`,
      [
        id,
        usage.promptTokenCount ?? null,
        usage.candidatesTokenCount ?? null,
        usage.cachedContentTokenCount ?? null,
        usage.thoughtsTokenCount ?? null,
        actualCost,
      ],
    );
  }

  async validation(
    id: string,
    attempt: number,
    valid: boolean,
    issues: string[] = [],
  ) {
    // Only validator codes and counters; never retain model text or learner answers.
    await this.db.query(
      `UPDATE ai_requests SET config_snapshot=jsonb_set(COALESCE(config_snapshot,'{}'::jsonb),'{validation}',$2::jsonb) WHERE id=$1`,
      [
        id,
        JSON.stringify({
          attempt,
          valid,
          issues: issues
            .filter((v) => /^[A-Z][A-Z0-9_]{0,79}$/.test(v))
            .slice(0, 20),
        }),
      ],
    );
  }
  async fail(id: string, code: string) {
    await this.db.query(
      "UPDATE ai_requests SET status='FAILED',error_code=$2,completed_at=now() WHERE id=$1",
      [id, code],
    );
  }
}
