import { Router } from "express";
import { TwilioWebhookController } from "../controllers/TwilioWebhookController";

export function createTwilioRoutes(
  twilioWebhookController: TwilioWebhookController,
): Router {
  const router = Router();

  router.post("/whatsapp", twilioWebhookController.handleIncoming);

  return router;
}
