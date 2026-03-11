import { z } from "zod";

export const GetPriceInfoInputSchema = z
  .object({
    programKey: z
      .enum(["LONDON_EP", "FLAP", "SOL_LONDON", "OTTAWA_CARLETON"])
      .optional(),
    destination: z
      .enum(["LONDON", "OTTAWA", "MONTREAL", "QUEBEC", "UNDECIDED"])
      .optional(),
    city: z.enum(["MONTREAL", "QUEBEC"]).optional(),
    lodgingType: z
      .enum(["RESIDENCE", "HOMESTAY", "DAY_CAMP", "UNDECIDED"])
      .optional(),
    mode: z.enum(["RESIDENCE", "DAY_CAMP"]).optional(),
    package: z.enum(["EXPLORER", "ADVENTURER", "DISCOVERER"]).optional(),
    weeks: z.number().int().min(1).max(12).optional(),
    airportTransfer: z.boolean().optional(),
    item: z
      .enum(["PROGRAM", "TRANSFER", "REGISTRATION_FEE", "DEPOSIT", "ALL"])
      .optional(),
    inquiryId: z.string().uuid().optional(),
  })
  .strict();

export type GetPriceInfoInputDTO = z.infer<typeof GetPriceInfoInputSchema>;
