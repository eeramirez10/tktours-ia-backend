import { Prisma, Quote, QuoteItem } from "@prisma/client";
import { prisma } from "../prisma";

export type UpsertQuoteInput = {
  inquiryId: string;
  currency: "GBP" | "CAD";
  subtotal: number;
  feesTotal: number;
  total: number;
  pricingSource: string;
  breakdown: Prisma.InputJsonValue | null;
  items: Array<{
    type: "PROGRAM" | "REGISTRATION_FEE" | "TRANSFER" | "DEPOSIT" | "EXTRA";
    label: string;
    amount: number;
    meta?: Prisma.InputJsonValue | null;
  }>;
};

export class QuoteRepository {
  async upsertQuoteWithItems(
    input: UpsertQuoteInput,
  ): Promise<Quote & { quoteItems: QuoteItem[] }> {
    return prisma.$transaction(async (tx) => {
      const quote = await tx.quote.upsert({
        where: {
          inquiryId: input.inquiryId,
        },
        create: {
          inquiryId: input.inquiryId,
          currency: input.currency,
          subtotal: input.subtotal,
          feesTotal: input.feesTotal,
          total: input.total,
          pricingSource: input.pricingSource,
          breakdown: input.breakdown ?? Prisma.JsonNull,
        },
        update: {
          currency: input.currency,
          subtotal: input.subtotal,
          feesTotal: input.feesTotal,
          total: input.total,
          pricingSource: input.pricingSource,
          breakdown: input.breakdown ?? Prisma.JsonNull,
        },
      });

      await tx.quoteItem.deleteMany({
        where: { quoteId: quote.id },
      });

      await tx.quoteItem.createMany({
        data: input.items.map((item) => ({
          quoteId: quote.id,
          type: item.type,
          label: item.label,
          amount: item.amount,
          meta: item.meta ?? Prisma.JsonNull,
        })),
      });

      return tx.quote.findUniqueOrThrow({
        where: { id: quote.id },
        include: { quoteItems: true },
      });
    });
  }
}
