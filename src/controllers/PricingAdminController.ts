import { ProgramKey } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { PricingService } from "../services/PricingService";

const paramsSchema = z.object({
  programKey: z.nativeEnum(ProgramKey),
});

export class PricingAdminController {
  constructor(private readonly pricingService = new PricingService()) {}

  list = async (_req: Request, res: Response): Promise<void> => {
    const items = await this.pricingService.listPriceTables();
    res.json({
      items: items.map((item) => ({
        id: item.id,
        programKey: item.programKey,
        currency: item.currency,
        data: item.data,
        effectiveFrom: item.effectiveFrom.toISOString(),
        sourceName: item.sourceName,
        createdAt: item.createdAt.toISOString(),
      })),
    });
  };

  byProgram = async (req: Request, res: Response): Promise<void> => {
    const { programKey } = paramsSchema.parse(req.params);
    const table = await this.pricingService.getLatestPriceTable(programKey);

    if (!table) {
      res.status(404).json({ message: "Pricing table not found" });
      return;
    }

    res.json({
      id: table.id,
      programKey: table.programKey,
      currency: table.currency,
      data: table.data,
      effectiveFrom: table.effectiveFrom.toISOString(),
      sourceName: table.sourceName,
      createdAt: table.createdAt.toISOString(),
    });
  };
}
