import { z } from "zod";

const envSchema = z.object({
  PORT: z.string().default("3000"),
  DATABASE_URL: z.string().min(1),
  TWILIO_ACCOUNT_SID: z.string().min(1),
  TWILIO_AUTH_TOKEN: z.string().min(1),
  TWILIO_WHATSAPP_FROM: z.string().min(1),
  ADMIN_WHATSAPP_TO: z.string().optional(),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_ASSISTANT_ID: z.string().min(1),
  ADMIN_EMAIL_TO: z.string().optional(),
});

export const env = envSchema.parse(process.env);
