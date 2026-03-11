import { z } from "zod";

export const UpdateConversationStageInputSchema = z
  .object({
    conversationId: z.string().uuid(),
    stage: z.enum([
      "INTRO",
      "QUALIFY_AGE",
      "QUALIFY_DESTINATION",
      "QUALIFY_WEEKS",
      "QUALIFY_DATES",
      "QUALIFY_LODGING",
      "QUALIFY_TRANSFER",
      "CAPTURE_NAME",
      "CAPTURE_EMAIL",
      "CAPTURE_PHONE",
      "SUMMARY_CLOSE",
    ]),
  })
  .strict();

export type UpdateConversationStageInputDTO = z.infer<
  typeof UpdateConversationStageInputSchema
>;
