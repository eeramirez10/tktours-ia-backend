import {
  Currency,
  Destination,
  LodgingType,
  PriceTable,
  ProgramKey,
} from "@prisma/client";
import { PricingRepository } from "../repositories/PricingRepository";

type GetPriceInfoInput = {
  programKey?: ProgramKey | "LONDON_EP" | "FLAP" | "SOL_LONDON" | "OTTAWA_CARLETON";
  destination?: Destination | "LONDON" | "OTTAWA" | "MONTREAL" | "QUEBEC" | "UNDECIDED";
  city?: "MONTREAL" | "QUEBEC";
  lodgingType?: LodgingType | "RESIDENCE" | "HOMESTAY" | "DAY_CAMP" | "UNDECIDED";
  mode?: "RESIDENCE" | "DAY_CAMP";
  package?: "EXPLORER" | "ADVENTURER" | "DISCOVERER";
  weeks?: number;
  airportTransfer?: boolean;
  item?: "PROGRAM" | "TRANSFER" | "REGISTRATION_FEE" | "DEPOSIT" | "ALL";
};

type PriceInfoSuccess = {
  ok: true;
  priceInfo: {
    programKey: string;
    currency: Currency;
    message: string;
    details: Record<string, unknown>;
  };
};

type PriceInfoFailure = {
  ok: false;
  reason: "MISSING_REQUIRED_FIELDS" | "NO_PRICE_FOUND" | "NO_AUTOMATIC_PRICING";
  message: string;
};

export type PriceInfoResult = PriceInfoSuccess | PriceInfoFailure;

export class PricingService {
  constructor(private readonly pricingRepository = new PricingRepository()) {}

  async listPriceTables(): Promise<PriceTable[]> {
    return this.pricingRepository.listAll();
  }

  async getLatestPriceTable(programKey: ProgramKey): Promise<PriceTable | null> {
    return this.pricingRepository.findLatestByProgramKey(programKey);
  }

  async getPriceInfo(input: GetPriceInfoInput): Promise<PriceInfoResult> {
    const programKey = input.programKey as ProgramKey | undefined;

    if (!programKey) {
      return {
        ok: false,
        reason: "MISSING_REQUIRED_FIELDS",
        message: "Necesito saber el programa para darte precio informativo.",
      };
    }

    if (programKey === ProgramKey.OTTAWA_CARLETON) {
      return {
        ok: false,
        reason: "NO_AUTOMATIC_PRICING",
        message:
          "Ottawa no tiene precio automatico; se confirma segun fechas y duracion.",
      };
    }

    if (programKey === ProgramKey.LONDON_EP) {
      return this.getLondonEpInfo(input);
    }

    if (programKey === ProgramKey.FLAP) {
      return this.getFlapInfo(input);
    }

    if (programKey === ProgramKey.SOL_LONDON) {
      return this.getSolLondonInfo(input);
    }

    return {
      ok: false,
      reason: "NO_PRICE_FOUND",
      message: "No encontre informacion de precio para ese programa.",
    };
  }

  private async getLondonEpInfo(input: GetPriceInfoInput): Promise<PriceInfoResult> {
    const table = await this.getLatestPriceTable(ProgramKey.LONDON_EP);
    if (!table) {
      return {
        ok: false,
        reason: "NO_PRICE_FOUND",
        message: "No hay tabla de precios de London EP disponible.",
      };
    }

    const data = table.data as {
      fees: {
        registration_fee: number;
        airport_transfer_heathrow: number;
      };
      modes: Record<string, Record<string, Record<string, number>>>;
    };

    const transferPrice = data.fees.airport_transfer_heathrow;
    const registrationFee = data.fees.registration_fee;
    const notes =
      (table.data as { notes?: { age_range?: string; season_dates_text?: string } }).notes ??
      {};
    const availableWeeks = this.extractLondonWeeks(data.modes);
    const durationText = this.formatWeeksRange(availableWeeks) ?? "2 a 4 semanas";

    if (input.item === "TRANSFER") {
      return {
        ok: true,
        priceInfo: {
          programKey: ProgramKey.LONDON_EP,
          currency: Currency.GBP,
          message: `El traslado de aeropuerto (Heathrow) es ${this.formatMoney(transferPrice, Currency.GBP)}. Duracion del programa: ${durationText}.`,
          details: {
            transfer: transferPrice,
            durationText,
            source: table.sourceName,
          },
        },
      };
    }

    const mode = input.mode ?? (input.lodgingType === "DAY_CAMP" ? "DAY_CAMP" : "RESIDENCE");
    const pkg = input.package;

    if (pkg && input.weeks) {
      const base = data.modes?.[mode]?.[pkg]?.[String(input.weeks)];
      if (!base) {
        return {
          ok: false,
          reason: "NO_PRICE_FOUND",
          message: "No hay precio para esa combinacion en London EP.",
        };
      }

      const transfer = input.airportTransfer ? transferPrice : 0;
      const totalInformative = base + registrationFee + transfer;

      return {
        ok: true,
        priceInfo: {
          programKey: ProgramKey.LONDON_EP,
          currency: Currency.GBP,
          message: `Precio informativo London EP (${input.weeks} semanas): programa ${this.formatMoney(base, Currency.GBP)}, registro ${this.formatMoney(registrationFee, Currency.GBP)}${transfer ? `, traslado ${this.formatMoney(transfer, Currency.GBP)}` : ""}.`,
          details: {
            baseProgram: base,
            registrationFee,
            transfer,
            totalInformative,
            weeks: input.weeks,
            durationText,
            package: pkg,
            mode,
            seasonDatesText: notes.season_dates_text ?? null,
            ageRange: notes.age_range ?? null,
            source: table.sourceName,
          },
        },
      };
    }

    return {
      ok: true,
      priceInfo: {
        programKey: ProgramKey.LONDON_EP,
        currency: Currency.GBP,
        message:
          `London EP dura ${durationText}${notes.season_dates_text ? ` (${notes.season_dates_text})` : ""}. Registro ${this.formatMoney(registrationFee, Currency.GBP)} y traslado Heathrow ${this.formatMoney(transferPrice, Currency.GBP)}. Para base del programa necesito paquete y semanas.`,
        details: {
          registrationFee,
          transfer: transferPrice,
          durationText,
          availableWeeks,
          packages: this.extractLondonPackages(data.modes),
          modes: Object.keys(data.modes ?? {}),
          seasonDatesText: notes.season_dates_text ?? null,
          ageRange: notes.age_range ?? null,
          source: table.sourceName,
        },
      },
    };
  }

  private async getFlapInfo(input: GetPriceInfoInput): Promise<PriceInfoResult> {
    const table = await this.getLatestPriceTable(ProgramKey.FLAP);
    if (!table) {
      return {
        ok: false,
        reason: "NO_PRICE_FOUND",
        message: "No hay tabla de precios de FLAP disponible.",
      };
    }

    const data = table.data as {
      fees: {
        registration_deposit_non_refundable: number;
        residence_security_deposit_refundable: number;
      };
      pricing: Record<string, Record<string, Record<string, number | null>>>;
    };

    const registrationDeposit = data.fees.registration_deposit_non_refundable;
    const residenceDeposit = data.fees.residence_security_deposit_refundable;
    const availableWeeks = this.extractFlapWeeks(data.pricing);
    const notes =
      (table.data as {
        notes?: {
          program_duration?: string;
          age_rules?: Record<string, string>;
        };
      }).notes ?? {};
    const durationText =
      notes.program_duration ??
      this.formatWeeksRange(availableWeeks) ??
      "2 a 8 semanas";

    if (input.item === "DEPOSIT") {
      return {
        ok: true,
        priceInfo: {
          programKey: ProgramKey.FLAP,
          currency: Currency.CAD,
          message: `En FLAP el deposito de inscripcion es ${this.formatMoney(registrationDeposit, Currency.CAD)} y deposito de residencia ${this.formatMoney(residenceDeposit, Currency.CAD)} (si aplica residencia). Duracion del programa: ${durationText}.`,
          details: {
            registrationDeposit,
            residenceDeposit,
            durationText,
            ageRules: notes.age_rules ?? {},
            source: table.sourceName,
          },
        },
      };
    }

    const city = input.city ?? (input.destination === "MONTREAL" || input.destination === "QUEBEC" ? input.destination : undefined);
    const lodging = input.lodgingType;

    if (city && lodging && input.weeks) {
      const base = data.pricing?.[city]?.[lodging]?.[String(input.weeks)] ?? null;
      if (base === null) {
        return {
          ok: false,
          reason: "NO_PRICE_FOUND",
          message: "No hay precio para esa combinacion en FLAP.",
        };
      }

      const residenceFee = lodging === "RESIDENCE" ? residenceDeposit : 0;
      const totalInformative = base + registrationDeposit + residenceFee;

      return {
        ok: true,
        priceInfo: {
          programKey: ProgramKey.FLAP,
          currency: Currency.CAD,
          message: `Precio informativo FLAP (${input.weeks} semanas): programa ${this.formatMoney(base, Currency.CAD)}, deposito inscripcion ${this.formatMoney(registrationDeposit, Currency.CAD)}${residenceFee ? `, deposito residencia ${this.formatMoney(residenceFee, Currency.CAD)}` : ""}.`,
          details: {
            baseProgram: base,
            registrationDeposit,
            residenceDeposit: residenceFee,
            totalInformative,
            city,
            lodgingType: lodging,
            weeks: input.weeks,
            durationText,
            ageRules: notes.age_rules ?? {},
            source: table.sourceName,
          },
        },
      };
    }

    return {
      ok: true,
      priceInfo: {
        programKey: ProgramKey.FLAP,
        currency: Currency.CAD,
        message:
          `FLAP dura ${durationText}. Deposito de inscripcion ${this.formatMoney(registrationDeposit, Currency.CAD)} y deposito de residencia ${this.formatMoney(residenceDeposit, Currency.CAD)} (si aplica). Para base del programa necesito ciudad, alojamiento y semanas.`,
        details: {
          registrationDeposit,
          residenceDeposit,
          durationText,
          availableWeeks,
          cities: ["MONTREAL", "QUEBEC"],
          lodgingTypes: ["RESIDENCE", "HOMESTAY"],
          ageRules: notes.age_rules ?? {},
          source: table.sourceName,
        },
      },
    };
  }

  private async getSolLondonInfo(input: GetPriceInfoInput): Promise<PriceInfoResult> {
    const table = await this.getLatestPriceTable(ProgramKey.SOL_LONDON);
    if (!table) {
      return {
        ok: false,
        reason: "NO_PRICE_FOUND",
        message: "No hay tabla de precios de SOL London disponible.",
      };
    }

    const data = table.data as {
      fees: { registration_fee: number };
      pricing: {
        GROUP: Record<string, number>;
        RESIDENCE_OR_DAY_PROGRAM: Record<string, number>;
      };
    };

    const registrationFee = data.fees.registration_fee;
    const availableWeeks = this.extractSimpleWeeks([
      data.pricing.GROUP,
      data.pricing.RESIDENCE_OR_DAY_PROGRAM,
    ]);
    const durationText = this.formatWeeksRange(availableWeeks) ?? "2 a 4 semanas";

    if (input.weeks) {
      const base = data.pricing.RESIDENCE_OR_DAY_PROGRAM?.[String(input.weeks)];
      if (!base) {
        return {
          ok: false,
          reason: "NO_PRICE_FOUND",
          message: "No hay precio para esa duracion en SOL London.",
        };
      }

      return {
        ok: true,
        priceInfo: {
          programKey: ProgramKey.SOL_LONDON,
          currency: Currency.GBP,
          message: `Precio informativo SOL London: programa ${this.formatMoney(base, Currency.GBP)} + registro ${this.formatMoney(registrationFee, Currency.GBP)}.`,
          details: {
            baseProgram: base,
            registrationFee,
            totalInformative: base + registrationFee,
            weeks: input.weeks,
            durationText,
            source: table.sourceName,
          },
        },
      };
    }

    return {
      ok: true,
      priceInfo: {
        programKey: ProgramKey.SOL_LONDON,
        currency: Currency.GBP,
        message: `SOL London dura ${durationText}. Registro ${this.formatMoney(registrationFee, Currency.GBP)}. Para base de programa necesito semanas.`,
        details: {
          registrationFee,
          durationText,
          availableWeeks,
          source: table.sourceName,
        },
      },
    };
  }

  private extractLondonWeeks(
    modes: Record<string, Record<string, Record<string, number>>>,
  ): number[] {
    const weeks = new Set<number>();
    for (const packageMap of Object.values(modes ?? {})) {
      for (const weekMap of Object.values(packageMap ?? {})) {
        for (const key of Object.keys(weekMap ?? {})) {
          const parsed = Number.parseInt(key, 10);
          if (!Number.isNaN(parsed)) {
            weeks.add(parsed);
          }
        }
      }
    }
    return Array.from(weeks).sort((a, b) => a - b);
  }

  private extractLondonPackages(
    modes: Record<string, Record<string, Record<string, number>>>,
  ): string[] {
    const packages = new Set<string>();
    for (const packageMap of Object.values(modes ?? {})) {
      for (const pkg of Object.keys(packageMap ?? {})) {
        packages.add(pkg);
      }
    }
    return Array.from(packages);
  }

  private extractFlapWeeks(
    pricing: Record<string, Record<string, Record<string, number | null>>>,
  ): number[] {
    const weeks = new Set<number>();
    for (const lodgingMap of Object.values(pricing ?? {})) {
      for (const weekMap of Object.values(lodgingMap ?? {})) {
        for (const [key, value] of Object.entries(weekMap ?? {})) {
          if (key === "EXTRA_DAY" || value === null) {
            continue;
          }
          const parsed = Number.parseInt(key, 10);
          if (!Number.isNaN(parsed)) {
            weeks.add(parsed);
          }
        }
      }
    }
    return Array.from(weeks).sort((a, b) => a - b);
  }

  private extractSimpleWeeks(
    sources: Array<Record<string, number>>,
  ): number[] {
    const weeks = new Set<number>();
    for (const source of sources) {
      for (const key of Object.keys(source ?? {})) {
        const parsed = Number.parseInt(key, 10);
        if (!Number.isNaN(parsed)) {
          weeks.add(parsed);
        }
      }
    }
    return Array.from(weeks).sort((a, b) => a - b);
  }

  private formatWeeksRange(weeks: number[]): string | null {
    if (!weeks.length) {
      return null;
    }

    if (weeks.length === 1) {
      return `${weeks[0]} semana${weeks[0] === 1 ? "" : "s"}`;
    }

    return `${weeks[0]} a ${weeks[weeks.length - 1]} semanas`;
  }

  private formatMoney(amount: number, currency: Currency): string {
    const currencyLabel = this.currencyLabel(currency);
    return `${amount} ${currencyLabel}`;
  }

  private currencyLabel(currency: Currency): string {
    if (currency === Currency.GBP) {
      return "libras esterlinas";
    }

    if (currency === Currency.CAD) {
      return "dolares canadienses";
    }

    return "moneda local";
  }
}
