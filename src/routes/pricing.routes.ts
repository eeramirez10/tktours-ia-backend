import { Router } from "express";
import { PricingAdminController } from "../controllers/PricingAdminController";

export function createPricingRoutes(
  pricingAdminController: PricingAdminController,
): Router {
  const router = Router();

  router.get("/pricing", pricingAdminController.list);
  router.get("/pricing/:programKey", pricingAdminController.byProgram);

  return router;
}
