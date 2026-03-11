import "dotenv/config";
import {
  Currency,
  NotificationChannelType,
  PrismaClient,
  ProgramKey,
} from "@prisma/client";

const prisma = new PrismaClient();

const PRICE_TABLES = [
  {
    programKey: ProgramKey.LONDON_EP,
    currency: Currency.GBP,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
    sourceName: "EP_NOBRAND_LONDON.pdf (Individuales 2026)",
    data: {
      fees: {
        registration_fee: 200,
        airport_transfer_heathrow: 340,
      },
      modes: {
        RESIDENCE: {
          EXPLORER: { "2": 2380, "3": 3570, "4": 4760 },
          ADVENTURER: { "2": 2460, "3": 3690, "4": 4920 },
          DISCOVERER: { "2": 2510, "3": 3765, "4": 5020 },
        },
        DAY_CAMP: {
          EXPLORER: { "2": 1090, "3": 1635, "4": 2180 },
          ADVENTURER: { "2": 1170, "3": 1755, "4": 2340 },
          DISCOVERER: { "2": 1220, "3": 1830, "4": 2440 },
        },
      },
      notes: {
        age_range: "13-17",
        season_dates_text: "29 de junio al 17 de agosto 2026",
      },
    },
  },
  {
    programKey: ProgramKey.FLAP,
    currency: Currency.CAD,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
    sourceName: "BLI CAMP BROCHURE 2026 (1).pdf (Inversion FLAP 2026)",
    data: {
      fees: {
        registration_deposit_non_refundable: 380,
        residence_security_deposit_refundable: 250,
      },
      pricing: {
        MONTREAL: {
          RESIDENCE: {
            "2": 5308,
            "3": 7334,
            "4": 9209,
            "5": 10238,
            "6": 12017,
            "7": 13225,
            "8": 14112,
            EXTRA_DAY: 441,
          },
          HOMESTAY: {
            "2": 3948,
            "3": 5471,
            "4": 7082,
            "5": 8306,
            "6": 9702,
            "7": 10542,
            "8": 11876,
            EXTRA_DAY: 441,
          },
        },
        QUEBEC: {
          HOMESTAY: {
            "2": 3780,
            "3": 4820,
            "4": 6038,
            "5": 7403,
            "6": 8946,
            "7": null,
            "8": null,
            EXTRA_DAY: 483,
          },
        },
      },
      notes: {
        program_duration: "2 a 8 semanas",
        age_rules: {
          MONTREAL_RESIDENCE: "8+",
          HOMESTAY: "12+",
        },
      },
    },
  },
  {
    programKey: ProgramKey.SOL_LONDON,
    currency: Currency.GBP,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
    sourceName: "Sol Camps London Brochure.pdf",
    data: {
      fees: {
        registration_fee: 200,
      },
      pricing: {
        GROUP: { "2": 3579, "3": 5347, "4": 7100 },
        RESIDENCE_OR_DAY_PROGRAM: { "2": 1769, "3": 2595, "4": 3420 },
      },
      notes: {
        pricing_mode_note:
          "Confirmar si aplica individual vs grupo; usar como estimado en prototipo.",
      },
    },
  },
];

async function upsertPriceTables(): Promise<void> {
  for (const row of PRICE_TABLES) {
    const existing = await prisma.priceTable.findFirst({
      where: {
        programKey: row.programKey,
        effectiveFrom: row.effectiveFrom,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (existing) {
      await prisma.priceTable.update({
        where: { id: existing.id },
        data: {
          currency: row.currency,
          sourceName: row.sourceName,
          data: row.data,
        },
      });
    } else {
      await prisma.priceTable.create({
        data: row,
      });
    }
  }
}

async function upsertNotificationChannel(): Promise<void> {
  const target = process.env.ADMIN_WHATSAPP_TO;

  if (!target) {
    return;
  }

  const existing = await prisma.notificationChannel.findFirst({
    where: {
      type: NotificationChannelType.WHATSAPP,
      target,
    },
  });

  if (existing) {
    await prisma.notificationChannel.update({
      where: { id: existing.id },
      data: {
        name: "Admin WhatsApp",
        isEnabled: true,
      },
    });
    return;
  }

  await prisma.notificationChannel.create({
    data: {
      name: "Admin WhatsApp",
      type: NotificationChannelType.WHATSAPP,
      target,
      isEnabled: true,
    },
  });
}

async function main(): Promise<void> {
  await upsertPriceTables();
  await upsertNotificationChannel();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
