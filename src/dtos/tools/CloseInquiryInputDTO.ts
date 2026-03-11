import { z } from "zod";

export const CloseInquiryInputSchema = z
  .object({
    inquiryId: z.string().uuid(),
    status: z.enum(["READY_TO_CONTACT", "CLOSED"]),
  })
  .strict();

export type CloseInquiryInputDTO = z.infer<typeof CloseInquiryInputSchema>;
