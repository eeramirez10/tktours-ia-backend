import { z } from "zod";

const programKeySchema = z.enum([
  "LONDON_EP",
  "FLAP",
  "SOL_LONDON",
  "OTTAWA_CARLETON",
  "UNDECIDED",
]);

const destinationSchema = z.enum([
  "LONDON",
  "OTTAWA",
  "MONTREAL",
  "QUEBEC",
  "UNDECIDED",
]);

const lodgingTypeSchema = z.enum([
  "RESIDENCE",
  "HOMESTAY",
  "DAY_CAMP",
  "UNDECIDED",
]);

const currencySchema = z.enum(["GBP", "CAD", "NONE"]);

const inquiryStatusSchema = z.enum([
  "OPEN",
  "QUALIFIED",
  "QUOTED",
  "PENDING_CONFIRMATION",
  "READY_TO_CONTACT",
  "CONTACTED",
  "CLOSED",
]);

const accommodationPreferenceSchema = z.enum([
  "CAMPUS",
  "HOST_FAMILY",
  "UNDECIDED",
]);

const budgetCurrencySchema = z.enum(["MXN", "USD", "CAD", "GBP", "NONE"]);

export const InquiryFieldsSchema = z
  .object({
    programKey: programKeySchema.optional(),
    destination: destinationSchema.optional(),
    studentAge: z.number().int().min(5).max(70).optional(),
    weeks: z.number().int().min(1).max(12).optional(),
    datesText: z.string().min(1).optional(),
    lodgingType: lodgingTypeSchema.optional(),
    airportTransfer: z.boolean().optional(),
    currency: currencySchema.optional(),
    status: inquiryStatusSchema.optional(),
    notes: z.string().optional(),
    package: z.enum(["EXPLORER", "ADVENTURER", "DISCOVERER"]).optional(),
    city: z.enum(["MONTREAL", "QUEBEC"]).optional(),
    residenceCityCountry: z.string().min(2).max(160).optional(),
    interestType: z.string().min(2).max(160).optional(),
    accommodationPreference: accommodationPreferenceSchema.optional(),
    budgetAmount: z.number().positive().max(100000000).optional(),
    budgetCurrency: budgetCurrencySchema.optional(),
    usPreferredCities: z.array(z.string().min(2).max(80)).max(10).optional(),
  })
  .strict()
  .refine((fields) => Object.keys(fields).length > 0, {
    message: "At least one field is required",
  });

export const UpdateInquiryFieldsInputSchema = z
  .object({
    inquiryId: z.string().uuid(),
    fields: InquiryFieldsSchema,
  })
  .strict();

export type UpdateInquiryFieldsInputDTO = z.infer<
  typeof UpdateInquiryFieldsInputSchema
>;
