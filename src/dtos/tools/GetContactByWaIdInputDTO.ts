import { z } from "zod";

export const GetContactByWaIdInputSchema = z
  .object({
    waId: z.string().min(1),
  })
  .strict();

export type GetContactByWaIdInputDTO = z.infer<typeof GetContactByWaIdInputSchema>;
