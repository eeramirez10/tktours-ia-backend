import { z } from "zod";

export const CreateOrGetOpenInquiryInputSchema = z
  .object({
    conversationId: z.string().uuid(),
  })
  .strict();

export type CreateOrGetOpenInquiryInputDTO = z.infer<
  typeof CreateOrGetOpenInquiryInputSchema
>;
