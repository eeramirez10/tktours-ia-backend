import { z } from "zod";

export const GetActiveConversationInputSchema = z
  .object({
    waId: z.string().min(1),
  })
  .strict();

export type GetActiveConversationInputDTO = z.infer<
  typeof GetActiveConversationInputSchema
>;
