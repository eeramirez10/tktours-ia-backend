import { ZodTypeAny } from "zod";

export function parseDto<TSchema extends ZodTypeAny>(
  schema: TSchema,
  payload: unknown,
): ReturnType<TSchema["parse"]> {
  return schema.parse(payload);
}
