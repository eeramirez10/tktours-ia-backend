import { Router } from "express";
import { ConversationAdminController } from "../controllers/ConversationAdminController";
import { InquiryAdminController } from "../controllers/InquiryAdminController";

export function createAdminRoutes(
  inquiryAdminController: InquiryAdminController,
  conversationAdminController: ConversationAdminController,
): Router {
  const router = Router();

  router.get("/inquiries", inquiryAdminController.list);
  router.get("/inquiries/:id", inquiryAdminController.detail);
  router.post("/inquiries/:id/status", inquiryAdminController.updateStatus);
  router.post("/inquiries/:id/notes", inquiryAdminController.updateNotes);
  router.get("/conversations", conversationAdminController.list);
  router.get("/conversations/:id", conversationAdminController.detail);

  return router;
}
