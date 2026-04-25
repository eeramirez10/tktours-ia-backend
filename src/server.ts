import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import pino from "pino";
import pinoHttp from "pino-http";
import { env } from "./config/env";
import { InquiryAdminController } from "./controllers/InquiryAdminController";
import { ConversationAdminController } from "./controllers/ConversationAdminController";
import { PricingAdminController } from "./controllers/PricingAdminController";
import { TwilioWebhookController } from "./controllers/TwilioWebhookController";
import { AssistantOrchestratorService } from "./services/AssistantOrchestratorService";
import { AssistantToolRouterService } from "./services/AssistantToolRouterService";
import { ContactService } from "./services/ContactService";
import { ConversationService } from "./services/ConversationService";
import { InquiryService } from "./services/InquiryService";
import { NotificationService } from "./services/NotificationService";
import { TwilioMessagingService } from "./services/TwilioMessagingService";
import { createAdminRoutes } from "./routes/admin.routes";
import { createPricingRoutes } from "./routes/pricing.routes";
import { createTwilioRoutes } from "./routes/twilio.routes";
import cors from 'cors'

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const app = express();

app.use(
  pinoHttp({
    logger,
  }),
);

app.use(cors())

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const contactService = new ContactService();
const conversationService = new ConversationService();
const inquiryService = new InquiryService();
const toolRouterService = new AssistantToolRouterService(
  contactService,
  conversationService,
  inquiryService,
);

const twilioMessagingService = new TwilioMessagingService(
  env.TWILIO_ACCOUNT_SID,
  env.TWILIO_AUTH_TOKEN,
  env.TWILIO_WHATSAPP_FROM,
);

const notificationService = new NotificationService(
  undefined,
  twilioMessagingService,
  env.ADMIN_EMAIL_TO,
);

const assistantService = new AssistantOrchestratorService(env.OPENAI_API_KEY);

const twilioWebhookController = new TwilioWebhookController({
  contactService,
  conversationService,
  assistantService,
  toolRouterService,
  inquiryService,
  notificationService,
  twilioMessagingService,
  openAiAssistantId: env.OPENAI_ASSISTANT_ID,
});

const inquiryAdminController = new InquiryAdminController(inquiryService);
const conversationAdminController = new ConversationAdminController(
  conversationService,
);
const pricingAdminController = new PricingAdminController();

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/webhooks/twilio", createTwilioRoutes(twilioWebhookController));
app.use("/api", createAdminRoutes(inquiryAdminController, conversationAdminController));
app.use("/api", createPricingRoutes(pricingAdminController));

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  logger.error(error);

  if (error instanceof Error) {
    res.status(400).json({ message: error.message });
    return;
  }

  res.status(500).json({ message: "Unexpected error" });
});

const port = Number(env.PORT);
app.listen(port, () => {
  logger.info({ port }, "TKTours backend listening");
});
