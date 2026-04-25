import {
  Inquiry,
  NotificationChannelType,
  NotificationEventType,
  Quote,
} from "@prisma/client";
import { NotificationRepository } from "../repositories/NotificationRepository";
import { TwilioMessagingService } from "./TwilioMessagingService";

export class NotificationService {
  constructor(
    private readonly notificationRepository = new NotificationRepository(),
    private readonly twilioMessagingService?: TwilioMessagingService,
    private readonly adminEmailTo?: string,
  ) {}

  async emitEvent(params: {
    eventType: NotificationEventType;
    inquiry: Inquiry;
    quote?: Quote | null;
    contactName?: string | null;
    contactText?: string | null;
  }): Promise<void> {
    const payload = {
      inquiryId: params.inquiry.id,
      status: params.inquiry.status,
      programKey: params.inquiry.programKey,
      residenceCityCountry: params.inquiry.residenceCityCountry,
      weeks: params.inquiry.weeks,
      datesText: params.inquiry.datesText,
      interestType: params.inquiry.interestType,
      accommodationPreference: params.inquiry.accommodationPreference,
      budgetAmount: params.inquiry.budgetAmount?.toString() ?? null,
      budgetCurrency: params.inquiry.budgetCurrency,
      usPreferredCities: params.inquiry.usPreferredCities,
      contactName: params.contactName,
      contactText: params.contactText,
      quoteTotal: params.quote?.total?.toString() ?? null,
    };

    const event = await this.notificationRepository.createEventIfNotExists({
      eventType: params.eventType,
      inquiryId: params.inquiry.id,
      quoteId: params.quote?.id,
      payload,
    });

    if (!event) {
      return;
    }

    const channels = await this.notificationRepository.getEnabledChannels();
    let wasSent = false;
    let providerMessageId: string | undefined;
    let lastError: string | undefined;

    for (const channel of channels) {
      try {
        if (channel.type === NotificationChannelType.WHATSAPP) {
          if (!this.twilioMessagingService) {
            throw new Error("TwilioMessagingService is not configured");
          }

          const content = this.buildWhatsappMessage(
            params.eventType,
            params.inquiry,
            params.contactName,
            params.contactText,
          );

          const sent = await this.twilioMessagingService.send(channel.target, content);
          wasSent = true;
          providerMessageId = sent.sid;
          continue;
        }

        if (channel.type === NotificationChannelType.EMAIL) {
          if (!this.adminEmailTo) {
            throw new Error("Email target is not configured");
          }

          wasSent = true;
          providerMessageId = providerMessageId ?? "email-pending-impl";
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }
    }

    if (wasSent) {
      await this.notificationRepository.markSent(event.id, providerMessageId);
      return;
    }

    if (lastError) {
      await this.notificationRepository.markFailed(event.id, lastError);
    }
  }

  private buildWhatsappMessage(
    eventType: NotificationEventType,
    inquiry: Inquiry,
    contactName?: string | null,
    contactText?: string | null,
  ): string {
    const statusLabel = eventType;
    const name = contactName || inquiry.waId;
    const weeks = inquiry.weeks ? `${inquiry.weeks} semanas` : "sin semanas";
    const dates = inquiry.datesText ?? "sin fechas";
    const residence = inquiry.residenceCityCountry ?? "sin residencia";
    const interest = inquiry.interestType ?? "sin interes";
    const accommodation = inquiry.accommodationPreference ?? "sin alojamiento";
    const budget =
      inquiry.budgetAmount !== null
        ? `${inquiry.budgetAmount.toString()} ${inquiry.budgetCurrency ?? ""}`.trim()
        : "sin presupuesto";
    const usCities =
      Array.isArray(inquiry.usPreferredCities) && inquiry.usPreferredCities.length > 0
        ? inquiry.usPreferredCities.join(", ")
        : "sin ciudades";

    return [
      `TKTours - Nueva solicitud ${statusLabel}`,
      `Cliente: ${name}`,
      `Programa: ${inquiry.programKey} ${weeks} - ${dates}`,
      `Residencia: ${residence}`,
      `Interes: ${interest}`,
      `Alojamiento: ${accommodation}`,
      `Presupuesto: ${budget}`,
      `Ciudades USA: ${usCities}`,
      `Contacto: ${contactText ?? "sin contacto"}`,
      `ID: ${inquiry.id}`,
    ].join("\n");
  }
}
