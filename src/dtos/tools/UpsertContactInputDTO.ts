import { z } from "zod";

export const UpsertContactInputSchema = z
  .object({
    waId: z.string().min(1),
    firstName: z.string().min(1).optional(),
    lastName: z.string().min(1).optional(),
    email: z.string().email().optional(),
    phone: z.string().min(5).optional(),
  })
  .strict()
  .refine(
    (input) =>
      Boolean(input.firstName) ||
      Boolean(input.lastName) ||
      Boolean(input.email) ||
      Boolean(input.phone),
    {
      message: "At least one contact field is required",
    },
  );

export type UpsertContactInputDTO = z.infer<typeof UpsertContactInputSchema>;
