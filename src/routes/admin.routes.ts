import { Router } from "express";
import { InquiryAdminController } from "../controllers/InquiryAdminController";

export function createAdminRoutes(
  inquiryAdminController: InquiryAdminController,
): Router {
  const router = Router();

  router.get("/inquiries", inquiryAdminController.list);
  router.get("/inquiries/:id", inquiryAdminController.detail);
  router.post("/inquiries/:id/status", inquiryAdminController.updateStatus);
  router.post("/inquiries/:id/notes", inquiryAdminController.updateNotes);

  return router;
}
