import * as Joi from "joi";
import { PlanRetrieval } from "../types/personalization.type";

type Lesson = NonNullable<PlanRetrieval["lesson"]>;
const schema = Joi.object({
  version: Joi.string().valid("cycle-lesson-v1").required(),
  chunkId: Joi.string().uuid().required(),
  title: Joi.string().required(),
}).required();

export function readCycleLesson(value: unknown): Lesson {
  Joi.assert(value, schema, { convert: false });
  return value as Lesson;
}
