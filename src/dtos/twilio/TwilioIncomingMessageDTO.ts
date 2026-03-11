import { z } from "zod";

export const TwilioIncomingMessageSchema = z.object({
  From: z.string().min(1),
  Body: z.string().default(""),
  MessageSid: z.string().optional(),
});

export type TwilioIncomingMessageDTO = z.infer<typeof TwilioIncomingMessageSchema>;
