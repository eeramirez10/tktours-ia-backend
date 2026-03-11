import {
  Currency,
  Destination,
  Inquiry,
  InquiryStatus,
  LodgingType,
  ProgramKey,
} from "@prisma/client";
import { InquiryRepository } from "../repositories/InquiryRepository";
import { QuoteRepository } from "../repositories/QuoteRepository";
import { PricingService } from "./PricingService";

type LondonPackage = "EXPLORER" | "ADVENTURER" | "DISCOVERER";

type QuoteToolItem = {
  type: string;
  label: string;
  amount: number;
  meta?: Record<string, unknown>;
};

type QuoteToolSuccess = {
  ok: true;
  quote: {
    id: string;
    inquiryId: string;
    currency: Currency;
    subtotal: number;
    feesTotal: number;
    total: number;
    pricingSource: string;
    breakdown: unknown;
  };
  items: QuoteToolItem[];
};

type QuoteToolFailure = {
  ok: false;
  reason:
    | "MISSING_REQUIRED_FIELDS"
    | "NO_PRICE_FOUND"
    | "NO_AUTOMATIC_PRICING"
    | "INVALID_INPUT";
  missingFields?: string[];
};

export type GenerateQuoteToolResult = QuoteToolSuccess | QuoteToolFailure;

export class QuoteService {
  constructor(
    private readonly inquiryRepository = new InquiryRepository(),
    private readonly quoteRepository = new QuoteRepository(),
    private readonly pricingService = new PricingService(),
  ) {}

  async generateForInquiry(
    inquiryId: string,
    conversationContext?: Record<string, unknown> | null,
  ): Promise<GenerateQuoteToolResult> {
    const inquiry = await this.inquiryRepository.findById(inquiryId);

    if (!inquiry) {
      return { ok: false, reason: "INVALID_INPUT" };
    }

    if (inquiry.programKey === ProgramKey.OTTAWA_CARLETON) {
      await this.inquiryRepository.updateStatus(
        inquiry.id,
        InquiryStatus.PENDING_CONFIRMATION,
      );
      return { ok: false, reason: "NO_AUTOMATIC_PRICING" };
    }

    if (inquiry.programKey === ProgramKey.LONDON_EP) {
      return this.generateLondonEpQuote(inquiry, conversationContext ?? undefined);
    }

    if (inquiry.programKey === ProgramKey.FLAP) {
      return this.generateFlapQuote(inquiry);
    }

    if (inquiry.programKey === ProgramKey.SOL_LONDON) {
      return this.generateSolLondonEstimate(inquiry);
    }

    return {
      ok: false,
      reason: "MISSING_REQUIRED_FIELDS",
      missingFields: ["programKey"],
    };
  }

  private async generateLondonEpQuote(
    inquiry: Inquiry,
    conversationContext?: Record<string, unknown>,
  ): Promise<GenerateQuoteToolResult> {
    const missing: string[] = [];

    if (inquiry.weeks === null) {
      missing.push("weeks");
    }

    const pkg = this.detectLondonPackage(inquiry, conversationContext);
    if (!pkg) {
      missing.push("package");
    }

    if (
      inquiry.lodgingType !== LodgingType.RESIDENCE &&
      inquiry.lodgingType !== LodgingType.DAY_CAMP
    ) {
      missing.push("lodgingType");
    }

    if (missing.length > 0) {
      return {
        ok: false,
        reason: "MISSING_REQUIRED_FIELDS",
        missingFields: missing,
      };
    }

    if (![2, 3, 4].includes(inquiry.weeks!)) {
      return { ok: false, reason: "INVALID_INPUT", missingFields: ["weeks"] };
    }

    const table = await this.pricingService.getLatestPriceTable(ProgramKey.LONDON_EP);
    if (!table) {
      return { ok: false, reason: "NO_PRICE_FOUND" };
    }

    const mode = inquiry.lodgingType;

    const data = table.data as {
      fees: {
        registration_fee: number;
        airport_transfer_heathrow: number;
      };
      modes: Record<string, Record<string, Record<string, number>>>;
    };

    const weeksKey = String(inquiry.weeks);
    const base = data.modes?.[mode]?.[pkg!]?.[weeksKey];

    if (!base) {
      return { ok: false, reason: "NO_PRICE_FOUND" };
    }

    const registration = data.fees.registration_fee;
    const transfer = inquiry.airportTransfer ? data.fees.airport_transfer_heathrow : 0;

    const subtotal = base;
    const feesTotal = registration + transfer;
    const total = subtotal + feesTotal;

    const quote = await this.quoteRepository.upsertQuoteWithItems({
      inquiryId: inquiry.id,
      currency: Currency.GBP,
      subtotal,
      feesTotal,
      total,
      pricingSource: "BROCHURE_2026_EP",
      breakdown: {
        mode,
        package: pkg,
        weeks: inquiry.weeks,
        transferIncluded: Boolean(inquiry.airportTransfer),
      },
      items: [
        {
          type: "PROGRAM",
          label: `${pkg} ${inquiry.weeks} semanas`,
          amount: base,
          meta: { mode, package: pkg, weeks: inquiry.weeks },
        },
        {
          type: "REGISTRATION_FEE",
          label: "Registro",
          amount: registration,
          meta: {},
        },
        ...(transfer > 0
          ? [
              {
                type: "TRANSFER" as const,
                label: "Traslado Heathrow",
                amount: transfer,
                meta: {},
              },
            ]
          : []),
      ],
    });

    await this.inquiryRepository.updateFields(inquiry.id, {
      currency: Currency.GBP,
      status: InquiryStatus.QUOTED,
    });

    return {
      ok: true,
      quote: {
        id: quote.id,
        inquiryId: quote.inquiryId,
        currency: quote.currency,
        subtotal: Number(quote.subtotal),
        feesTotal: Number(quote.feesTotal),
        total: Number(quote.total),
        pricingSource: quote.pricingSource,
        breakdown: quote.breakdown,
      },
      items: quote.quoteItems.map((item) => ({
        type: item.type,
        label: item.label,
        amount: Number(item.amount),
        meta:
          item.meta && typeof item.meta === "object"
            ? (item.meta as Record<string, unknown>)
            : {},
      })),
    };
  }

  private async generateFlapQuote(inquiry: Inquiry): Promise<GenerateQuoteToolResult> {
    const missing: string[] = [];

    if (inquiry.weeks === null) {
      missing.push("weeks");
    }

    if (
      inquiry.destination !== Destination.MONTREAL &&
      inquiry.destination !== Destination.QUEBEC
    ) {
      missing.push("destination");
    }

    if (
      inquiry.lodgingType !== LodgingType.RESIDENCE &&
      inquiry.lodgingType !== LodgingType.HOMESTAY
    ) {
      missing.push("lodgingType");
    }

    if (missing.length > 0) {
      return {
        ok: false,
        reason: "MISSING_REQUIRED_FIELDS",
        missingFields: missing,
      };
    }

    if (!inquiry.weeks || inquiry.weeks < 2 || inquiry.weeks > 8) {
      return { ok: false, reason: "INVALID_INPUT", missingFields: ["weeks"] };
    }

    const table = await this.pricingService.getLatestPriceTable(ProgramKey.FLAP);
    if (!table) {
      return { ok: false, reason: "NO_PRICE_FOUND" };
    }

    const data = table.data as {
      fees: {
        registration_deposit_non_refundable: number;
        residence_security_deposit_refundable: number;
      };
      pricing: Record<string, Record<string, Record<string, number | null>>>;
    };

    const weeksKey = String(inquiry.weeks);
    const base =
      data.pricing?.[inquiry.destination]?.[inquiry.lodgingType]?.[weeksKey] ?? null;

    if (base === null) {
      return { ok: false, reason: "NO_PRICE_FOUND" };
    }

    const registration = data.fees.registration_deposit_non_refundable;
    const residenceDeposit =
      inquiry.lodgingType === LodgingType.RESIDENCE
        ? data.fees.residence_security_deposit_refundable
        : 0;

    const subtotal = base;
    const feesTotal = registration + residenceDeposit;
    const total = subtotal + feesTotal;

    const quote = await this.quoteRepository.upsertQuoteWithItems({
      inquiryId: inquiry.id,
      currency: Currency.CAD,
      subtotal,
      feesTotal,
      total,
      pricingSource: "BROCHURE_2026_FLAP",
      breakdown: {
        destination: inquiry.destination,
        lodgingType: inquiry.lodgingType,
        weeks: inquiry.weeks,
      },
      items: [
        {
          type: "PROGRAM",
          label: `${inquiry.destination} ${inquiry.lodgingType} ${inquiry.weeks} semanas`,
          amount: base,
          meta: {
            destination: inquiry.destination,
            lodgingType: inquiry.lodgingType,
            weeks: inquiry.weeks,
          },
        },
        {
          type: "DEPOSIT",
          label: "Deposito de inscripcion",
          amount: registration,
          meta: {},
        },
        ...(residenceDeposit > 0
          ? [
              {
                type: "DEPOSIT" as const,
                label: "Deposito seguridad residencia",
                amount: residenceDeposit,
                meta: {},
              },
            ]
          : []),
      ],
    });

    await this.inquiryRepository.updateFields(inquiry.id, {
      currency: Currency.CAD,
      status: InquiryStatus.QUOTED,
    });

    return {
      ok: true,
      quote: {
        id: quote.id,
        inquiryId: quote.inquiryId,
        currency: quote.currency,
        subtotal: Number(quote.subtotal),
        feesTotal: Number(quote.feesTotal),
        total: Number(quote.total),
        pricingSource: quote.pricingSource,
        breakdown: quote.breakdown,
      },
      items: quote.quoteItems.map((item) => ({
        type: item.type,
        label: item.label,
        amount: Number(item.amount),
        meta:
          item.meta && typeof item.meta === "object"
            ? (item.meta as Record<string, unknown>)
            : {},
      })),
    };
  }

  private async generateSolLondonEstimate(
    inquiry: Inquiry,
  ): Promise<GenerateQuoteToolResult> {
    if (!inquiry.weeks) {
      return {
        ok: false,
        reason: "MISSING_REQUIRED_FIELDS",
        missingFields: ["weeks"],
      };
    }

    const table = await this.pricingService.getLatestPriceTable(ProgramKey.SOL_LONDON);
    if (!table) {
      return { ok: false, reason: "NO_PRICE_FOUND" };
    }

    const data = table.data as {
      fees: { registration_fee: number };
      pricing: {
        GROUP: Record<string, number>;
        RESIDENCE_OR_DAY_PROGRAM: Record<string, number>;
      };
    };

    const weeksKey = String(inquiry.weeks);
    const base = data.pricing.RESIDENCE_OR_DAY_PROGRAM?.[weeksKey];

    if (!base) {
      return { ok: false, reason: "NO_PRICE_FOUND" };
    }

    const registration = data.fees.registration_fee;
    const subtotal = base;
    const feesTotal = registration;
    const total = subtotal + feesTotal;

    const quote = await this.quoteRepository.upsertQuoteWithItems({
      inquiryId: inquiry.id,
      currency: Currency.GBP,
      subtotal,
      feesTotal,
      total,
      pricingSource: "BROCHURE_SOL_2026",
      breakdown: {
        mode: "RESIDENCE_OR_DAY_PROGRAM",
        weeks: inquiry.weeks,
        estimate: true,
      },
      items: [
        {
          type: "PROGRAM",
          label: `SOL London estimado ${inquiry.weeks} semanas`,
          amount: base,
          meta: { estimate: true },
        },
        {
          type: "REGISTRATION_FEE",
          label: "Registro",
          amount: registration,
          meta: {},
        },
      ],
    });

    await this.inquiryRepository.updateFields(inquiry.id, {
      currency: Currency.GBP,
      status: InquiryStatus.QUOTED,
    });

    return {
      ok: true,
      quote: {
        id: quote.id,
        inquiryId: quote.inquiryId,
        currency: quote.currency,
        subtotal: Number(quote.subtotal),
        feesTotal: Number(quote.feesTotal),
        total: Number(quote.total),
        pricingSource: quote.pricingSource,
        breakdown: quote.breakdown,
      },
      items: quote.quoteItems.map((item) => ({
        type: item.type,
        label: item.label,
        amount: Number(item.amount),
        meta:
          item.meta && typeof item.meta === "object"
            ? (item.meta as Record<string, unknown>)
            : {},
      })),
    };
  }

  private detectLondonPackage(
    inquiry: Inquiry,
    context?: Record<string, unknown>,
  ): LondonPackage | null {
    const contextPackage = String(context?.package ?? "").toUpperCase();
    if (
      contextPackage === "EXPLORER" ||
      contextPackage === "ADVENTURER" ||
      contextPackage === "DISCOVERER"
    ) {
      return contextPackage;
    }

    const notes = (inquiry.notes ?? "").toUpperCase();
    if (notes.includes("EXPLORER")) {
      return "EXPLORER";
    }
    if (notes.includes("ADVENTURER")) {
      return "ADVENTURER";
    }
    if (notes.includes("DISCOVERER")) {
      return "DISCOVERER";
    }

    return null;
  }
}
