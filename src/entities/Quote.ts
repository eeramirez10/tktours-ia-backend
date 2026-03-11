import { Quote } from "@prisma/client";

export class QuoteEntity {
  static totalAsNumber(quote: Quote): number {
    return Number(quote.total);
  }
}
