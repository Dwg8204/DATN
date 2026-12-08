import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { firstMutationRow } from '../database/mutation-result';
import { AiError } from './ai-error';

// Standard Flash-Lite text generation, in USD per million tokens (including thinking).
function cost(input: number, output: number) {
  return Math.ceil((input * 0.30 + output * 2.50) * 100) / 100_000_000;
}

@Injectable()
export class WritingGeminiBudget {
  constructor(private readonly db: DataSource, private readonly config: ConfigService) { }

  async reserve(input: number, output: number): Promise<string> {
    const cap = Number(this.config.get('WRITING_AI_DAILY_BUDGET_USD', 1));
    if (!(Number.isFinite(cap) && cap > 0 && Number.isSafeInteger(input) && input > 0 &&
      Number.isSafeInteger(output) && output > 0)) throw new AiError('WRITING_BUDGET_UNAVAILABLE');
    return this.db.transaction(async manager => {
      await manager.query("SELECT pg_advisory_xact_lock(hashtext('writing_gemini_monthly_budget'))");
      const rows = await manager.query(`INSERT INTO writing_ai_costs(reserved_usd)
        SELECT $1::numeric WHERE $1::numeric + (
          SELECT COALESCE(sum(COALESCE(charged_usd,reserved_usd)),0) FROM writing_ai_costs
          WHERE created_at >= date_trunc('day',now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh'
        ) <= $2::numeric RETURNING id`, [cost(input, output), cap]);
      if (!rows.length) throw new AiError('WRITING_BUDGET_EXCEEDED');
      return firstMutationRow<{ id: string }>(rows).id;
    });
  }

  async settle(id: string, usage?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }) {
    const input = usage?.promptTokenCount, output = usage?.candidatesTokenCount, thoughts = usage?.thoughtsTokenCount ?? 0;
    // Keep the full reservation when a request or its accounting cannot be confirmed.
    if (![input, output, thoughts].every(n => Number.isSafeInteger(n) && n! >= 0) || !input) return;
    await this.db.query('UPDATE writing_ai_costs SET charged_usd=$2 WHERE id=$1 AND charged_usd IS NULL',
      [id, cost(input, output! + thoughts)]);
  }
}
