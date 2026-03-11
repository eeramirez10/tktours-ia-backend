import { z } from "zod";

export const InquiryStatusSchema = z.enum([
  "OPEN",
  "QUALIFIED",
  "QUOTED",
  "PENDING_CONFIRMATION",
  "READY_TO_CONTACT",
  "CONTACTED",
  "CLOSED",
]);

export const ProgramKeySchema = z.enum([
  "LONDON_EP",
  "FLAP",
  "SOL_LONDON",
  "OTTAWA_CARLETON",
  "UNDECIDED",
]);
