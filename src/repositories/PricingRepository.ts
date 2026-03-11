import { PriceTable, ProgramKey } from "@prisma/client";
import { prisma } from "../prisma";

export class PricingRepository {
  async listAll(): Promise<PriceTable[]> {
    return prisma.priceTable.findMany({
      orderBy: [{ programKey: "asc" }, { effectiveFrom: "desc" }],
    });
  }

  async findLatestByProgramKey(programKey: ProgramKey): Promise<PriceTable | null> {
    return prisma.priceTable.findFirst({
      where: { programKey },
      orderBy: { effectiveFrom: "desc" },
    });
  }
}
