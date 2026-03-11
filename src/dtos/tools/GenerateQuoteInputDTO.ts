import { z } from "zod";

export const GenerateQuoteInputSchema = z
  .object({
    inquiryId: z.string().uuid(),
  })
  .strict();

export type GenerateQuoteInputDTO = z.infer<typeof GenerateQuoteInputSchema>;
