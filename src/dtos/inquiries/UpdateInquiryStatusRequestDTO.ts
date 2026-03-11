import { z } from "zod";
import { InquiryStatusSchema } from "./InquiriesCommon";

export const UpdateInquiryStatusRequestSchema = z.object({
  status: InquiryStatusSchema,
});

export type UpdateInquiryStatusRequestDTO = z.infer<
  typeof UpdateInquiryStatusRequestSchema
>;
