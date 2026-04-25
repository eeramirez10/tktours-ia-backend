import {
  ConversationStage,
  Inquiry,
  InquiryStatus,
  NotificationEventType,
} from "@prisma/client";
import { Request, Response } from "express";
import { TwilioIncomingMessageSchema } from "../dtos/twilio/TwilioIncomingMessageDTO";
import { AssistantOrchestratorService } from "../services/AssistantOrchestratorService";
import { AssistantToolRouterService } from "../services/AssistantToolRouterService";
import { ContactService } from "../services/ContactService";
import { ConversationService } from "../services/ConversationService";
import { InquiryService } from "../services/InquiryService";
import { NotificationService } from "../services/NotificationService";
import { TwilioMessagingService } from "../services/TwilioMessagingService";
import { normalizeWaId, sanitizeText } from "../utils/sanitize";

type Dependencies = {
  contactService: ContactService;
  conversationService: ConversationService;
  assistantService: AssistantOrchestratorService;
  toolRouterService: AssistantToolRouterService;
  inquiryService: InquiryService;
  notificationService: NotificationService;
  twilioMessagingService: TwilioMessagingService;
  openAiAssistantId: string;
};

export class TwilioWebhookController {
  constructor(private readonly deps: Dependencies) {}

  handleIncoming = async (req: Request, res: Response) => {
    let waId = "";
    let conversationId: string | null = null;
    try {
      const dto = TwilioIncomingMessageSchema.parse(req.body);

      waId = normalizeWaId(dto.From);
      const text = sanitizeText(dto.Body ?? "");

      const conversation = await this.deps.conversationService.getOrCreateActive(waId);
      conversationId = conversation.id;
      const contactResult = await this.deps.contactService.getByWaId(waId);

      await this.deps.conversationService.saveIncomingMessage(
        conversation.id,
        text,
        dto.MessageSid,
      );

      const existingInquiry = await this.deps.inquiryService.getOpenByConversationId(
        conversation.id,
      );
      const previousStatus = existingInquiry?.status ?? InquiryStatus.OPEN;
      const leadFlow = this.buildLeadFlow(existingInquiry, contactResult.contact ?? null);

      const recentMessages = await this.deps.conversationService.listRecentMessages(
        conversation.id,
        8,
      );

      const assistantResponse = await this.deps.assistantService.runAssistant({
        assistantId: this.deps.openAiAssistantId,
        context: {
          companyName: "TKTours",
          waId,
          contactName: contactResult.contact?.firstName ?? null,
          contact: contactResult.contact
            ? {
                firstName: contactResult.contact.firstName,
                lastName: contactResult.contact.lastName,
                email: contactResult.contact.email,
                phone: contactResult.contact.phone,
              }
            : null,
          stage: conversation.stage,
          leadFlow,
          inquiry: existingInquiry
            ? {
                id: existingInquiry.id,
                programKey: existingInquiry.programKey,
                destination: existingInquiry.destination,
                studentAge: existingInquiry.studentAge,
                weeks: existingInquiry.weeks,
                datesText: existingInquiry.datesText,
                lodgingType: existingInquiry.lodgingType,
                airportTransfer: existingInquiry.airportTransfer,
                currency: existingInquiry.currency,
                residenceCityCountry: existingInquiry.residenceCityCountry,
                interestType: existingInquiry.interestType,
                accommodationPreference: existingInquiry.accommodationPreference,
                budgetAmount: existingInquiry.budgetAmount?.toString() ?? null,
                budgetCurrency: existingInquiry.budgetCurrency,
                usPreferredCities: existingInquiry.usPreferredCities,
                status: existingInquiry.status,
                notes: existingInquiry.notes,
              }
            : null,
          messages: recentMessages.map((item) => ({
            direction: item.direction,
            text: item.text,
            createdAt: item.createdAt.toISOString(),
          })),
        },
      });

      let state: { waId: string; conversationId: string; inquiryId?: string } = {
        waId,
        conversationId: conversation.id,
        inquiryId: existingInquiry?.id,
      };

      let inquiryCreated = false;
      const assistantContactFields = this.extractContactFieldsFromPayload(
        assistantResponse.extractedFields,
      );
      const fallbackContactFields = this.extractContactFields(text);
      const inferredContactFields = {
        ...assistantContactFields,
        ...fallbackContactFields,
      };
      const fallbackInquiryFields = this.extractInquiryFields(text);

      const shouldEnsureInquiry =
        Object.keys(assistantResponse.extractedFields).length > 0 ||
        Object.keys(fallbackInquiryFields).length > 0 ||
        assistantResponse.toolCalls.some((toolCall) =>
          [
            "createOrGetOpenInquiry",
            "updateInquiryFields",
            "getPriceInfo",
            "generateQuote",
            "closeInquiry",
          ].includes(
            toolCall.name,
          ),
        );

      if (!state.inquiryId && shouldEnsureInquiry) {
        const createResult = await this.deps.toolRouterService.executeTool(
          "createOrGetOpenInquiry",
          { conversationId: conversation.id },
          state,
        );
        this.logToolFailure(createResult);
        state = createResult.state;
        inquiryCreated = inquiryCreated || Boolean(createResult.inquiryCreated);
      }

      if (Object.keys(inferredContactFields).length > 0) {
        const upsertResult = await this.deps.toolRouterService.executeTool(
          "upsertContact",
          {
            waId,
            ...inferredContactFields,
          },
          state,
        );
        this.logToolFailure(upsertResult);
      }

      const mergedExtractedFields = {
        ...(typeof assistantResponse.extractedFields === "object" &&
        assistantResponse.extractedFields !== null
          ? assistantResponse.extractedFields
          : {}),
        ...fallbackInquiryFields,
      };

      if (state.inquiryId && Object.keys(mergedExtractedFields).length > 0) {
        const updateResult = await this.deps.toolRouterService.executeTool(
          "updateInquiryFields",
          {
            inquiryId: state.inquiryId,
            fields: mergedExtractedFields,
          },
          state,
        );
        this.logToolFailure(updateResult);
        state = updateResult.state;
      }

      let autoQuoteSummary: string | null = null;
      for (const toolCall of assistantResponse.toolCalls) {
        const toolResult = await this.deps.toolRouterService.executeTool(
          toolCall.name,
          toolCall.arguments,
          state,
        );
        this.logToolFailure(toolResult);

        state = toolResult.state;
        inquiryCreated = inquiryCreated || Boolean(toolResult.inquiryCreated);

        const summary = this.extractQuoteSummaryFromToolResult(toolResult.result);
        if (summary) {
          autoQuoteSummary = summary;
        }
      }

      let inquiry: Inquiry | null = null;

      if (state.inquiryId) {
        inquiry = await this.deps.inquiryService.refreshDerivedStatus(state.inquiryId);
      }

      const freshContact = await this.deps.contactService.getByWaId(waId);
      const effectiveInquiry = inquiry ?? existingInquiry;
      const postLeadFlow = this.buildLeadFlow(
        effectiveInquiry,
        freshContact.contact ?? null,
      );

      if (!existingInquiry && inquiry && inquiryCreated) {
        await this.deps.notificationService.emitEvent({
          eventType: NotificationEventType.NEW_INQUIRY,
          inquiry,
          contactName: contactResult.contact?.firstName ?? null,
          contactText: this.contactText(
            contactResult.contact?.email,
            contactResult.contact?.phone,
          ),
        });
      }

      const nextStage = Object.values(ConversationStage).includes(
        assistantResponse.nextStage,
      )
        ? assistantResponse.nextStage
        : conversation.stage;
      const resolvedStage = this.resolveNextStage(
        conversation.stage,
        nextStage,
        leadFlow.started,
      );

      await this.deps.conversationService.updateStage(conversation.id, resolvedStage);

      const replyText = autoQuoteSummary
        ? `${assistantResponse.replyText}\n${autoQuoteSummary}`.trim()
        : assistantResponse.replyText;
      const guardedReplyText = this.resolveReplyTextForLeadFlow(
        replyText,
        postLeadFlow,
      );

      const outgoing = await this.deps.twilioMessagingService.send(waId, guardedReplyText);

      await this.deps.conversationService.saveOutgoingMessage(
        conversation.id,
        guardedReplyText,
        outgoing.sid,
      );

      if (inquiry && (existingInquiry || inquiryCreated)) {
        await this.handleStatusNotifications(
          previousStatus,
          inquiry,
          freshContact.contact?.firstName ?? null,
          freshContact.contact?.email,
          freshContact.contact?.phone,
        );
      }

      res.status(200).json({ ok: true, message: "received" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[webhook-error]", { message, error });

      if (waId) {
        try {
          const fallbackReply =
            "Perdon, tuvimos un detalle tecnico. Ya puedes volver a escribirme y te sigo ayudando.";
          const outgoing = await this.deps.twilioMessagingService.send(waId, fallbackReply);
          if (conversationId) {
            await this.deps.conversationService.saveOutgoingMessage(
              conversationId,
              fallbackReply,
              outgoing.sid,
            );
          }
        } catch (sendError) {
          const sendMessage =
            sendError instanceof Error ? sendError.message : String(sendError);
          console.error("[webhook-fallback-send-error]", { message: sendMessage });
        }
      }

      res.status(200).json({ ok: true, message: "received" });
    }
  };

  private async handleStatusNotifications(
    previousStatus: InquiryStatus,
    inquiry: Inquiry,
    contactFirstName?: string | null,
    email?: string | null,
    phone?: string | null,
  ): Promise<void> {
    const contactName = contactFirstName ?? null;
    const contactText = this.contactText(email, phone);

    if (previousStatus !== InquiryStatus.QUALIFIED && inquiry.status === InquiryStatus.QUALIFIED) {
      await this.deps.notificationService.emitEvent({
        eventType: NotificationEventType.QUALIFIED_INQUIRY,
        inquiry,
        contactName,
        contactText,
      });
    }

    const inquiryDetail = await this.deps.inquiryService.getById(inquiry.id);
    const hasQuote = Boolean(inquiryDetail?.quote);

    if (previousStatus !== InquiryStatus.QUOTED && hasQuote) {
      await this.deps.notificationService.emitEvent({
        eventType: NotificationEventType.QUOTE_GENERATED,
        inquiry,
        quote: inquiryDetail?.quote ?? null,
        contactName,
        contactText,
      });
    }

    if (
      previousStatus !== InquiryStatus.READY_TO_CONTACT &&
      inquiry.status === InquiryStatus.READY_TO_CONTACT
    ) {
      await this.deps.notificationService.emitEvent({
        eventType: NotificationEventType.READY_TO_CONTACT,
        inquiry,
        contactName,
        contactText,
      });
    }
  }

  private contactText(email?: string | null, phone?: string | null): string | null {
    return email ?? phone ?? null;
  }

  private extractContactFields(text: string): Record<string, unknown> {
    const fields: Record<string, unknown> = {};
    const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (emailMatch) {
      fields.email = emailMatch[0].toLowerCase();
    }

    const phoneMatch = text.match(/(?:\+?\d[\d\s\-()]{7,}\d)/);
    if (phoneMatch) {
      fields.phone = phoneMatch[0].replace(/\s+/g, "");
    }

    const namePatterns = [
      /\bmi nombre es\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]+)(?:\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]+))?/i,
      /\bme llamo\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]+)(?:\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]+))?/i,
      /\bsoy\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]+)(?:\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]+))?/i,
    ];

    for (const pattern of namePatterns) {
      const match = text.match(pattern);
      if (match) {
        fields.firstName = match[1];
        if (match[2]) {
          fields.lastName = match[2];
        }
        break;
      }
    }

    return fields;
  }

  private extractContactFieldsFromPayload(payload: unknown): Record<string, unknown> {
    if (typeof payload !== "object" || payload === null) {
      return {};
    }

    const source = payload as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    const firstName =
      source.firstName ??
      source.first_name ??
      source.nombre ??
      source.name ??
      undefined;
    const lastName =
      source.lastName ?? source.last_name ?? source.apellido ?? undefined;
    const email = source.email ?? source.correo ?? undefined;
    const phone =
      source.phone ??
      source.telefono ??
      source.celular ??
      source.movil ??
      undefined;

    if (typeof firstName === "string" && firstName.trim().length > 0) {
      result.firstName = firstName.trim();
    }
    if (typeof lastName === "string" && lastName.trim().length > 0) {
      result.lastName = lastName.trim();
    }
    if (typeof email === "string" && email.trim().length > 0) {
      result.email = email.trim();
    }
    if (typeof phone === "string" && phone.trim().length > 0) {
      result.phone = phone.trim();
    }

    return result;
  }

  private extractInquiryFields(text: string): Record<string, unknown> {
    const fields: Record<string, unknown> = {};
    const lower = text.toLowerCase();

    if (lower.includes("london") || lower.includes("londres")) {
      fields.destination = "LONDON";
      fields.programKey = "LONDON_EP";
    }
    if (lower.includes("ottawa")) {
      fields.destination = "OTTAWA";
      fields.programKey = "OTTAWA_CARLETON";
    }
    if (lower.includes("montreal")) {
      fields.destination = "MONTREAL";
      fields.city = "MONTREAL";
      fields.programKey = "FLAP";
    }
    if (lower.includes("quebec")) {
      fields.destination = "QUEBEC";
      fields.city = "QUEBEC";
      fields.programKey = "FLAP";
    }
    if (lower.includes("flap")) {
      fields.programKey = "FLAP";
    }
    if (lower.includes("explorer")) {
      fields.package = "EXPLORER";
    }
    if (lower.includes("adventurer")) {
      fields.package = "ADVENTURER";
    }
    if (lower.includes("discoverer")) {
      fields.package = "DISCOVERER";
    }
    if (lower.includes("residencia") || lower.includes("residence")) {
      fields.lodgingType = "RESIDENCE";
    }
    if (lower.includes("homestay") || lower.includes("familia")) {
      fields.lodgingType = "HOMESTAY";
    }
    if (lower.includes("day camp") || lower.includes("campamento de dia")) {
      fields.lodgingType = "DAY_CAMP";
    }

    if (
      lower.includes("campus") ||
      lower.includes("en campus") ||
      lower.includes("alojamiento en campus")
    ) {
      fields.accommodationPreference = "CAMPUS";
    }

    if (
      lower.includes("familia anfitriona") ||
      lower.includes("host family") ||
      lower.includes("homestay")
    ) {
      fields.accommodationPreference = "HOST_FAMILY";
    }

    const weeksMatch = text.match(/(\d{1,2})\s*(?:semanas|semana|weeks|week)/i);
    if (weeksMatch) {
      fields.weeks = Number.parseInt(weeksMatch[1], 10);
    }

    const ageMatch =
      text.match(/(\d{1,2})\s*(?:años|anos|year|years)/i) ??
      text.match(/\bedad\s*(?:de)?\s*(\d{1,2})/i) ??
      text.match(/\btiene\s*(\d{1,2})/i);
    if (ageMatch) {
      fields.studentAge = Number.parseInt(ageMatch[1], 10);
    }

    const datesMatch =
      text.match(
        /(?:fechas?(?:\s+aproximadas?)?(?:\s+en\s+que\s+te\s+gustaria\s+hacer\s+el\s+curso)?\s*[:\-]?\s*)(.+)$/i,
      ) ??
      text.match(/(?:del|de)\s+.+\s+(?:al|a)\s+.+/i);
    if (datesMatch && typeof datesMatch[1] === "string") {
      fields.datesText = datesMatch[1].trim();
    }

    const residenceMatch = text.match(
      /(?:ciudad\s+y\s+pais\s+de\s+residencia|ciudad\s+y\s+pa[ií]s\s+de\s+residencia|residencia)\s*[:\-]?\s*(.+)$/i,
    );
    if (residenceMatch) {
      fields.residenceCityCountry = residenceMatch[1].trim();
    }

    const interestMatch = text.match(
      /(?:tipo\s+de\s+curso|tema\s+de\s+inter[eé]s|inter[eé]s)\s*[:\-]?\s*(.+)$/i,
    );
    if (interestMatch) {
      fields.interestType = interestMatch[1].trim();
    }

    const budgetMatch = text.match(
      /(?:presupuesto(?:\s+aproximado)?(?:\s+que\s+tienes\s+disponible)?)\s*[:\-]?\s*([$]?\s?[\d,]+(?:\.\d{1,2})?)/i,
    );
    if (budgetMatch) {
      const raw = budgetMatch[1].replace(/[^0-9.]/g, "");
      const budget = Number.parseFloat(raw);
      if (!Number.isNaN(budget)) {
        fields.budgetAmount = budget;
      }

      if (budgetMatch[1].includes("$")) {
        fields.budgetCurrency = "MXN";
      }
    }

    const usCitiesMatch = text.match(
      /(?:alguna\s+ciudad\s+en\s+ee\.?\s?uu\.?\s+que\s+te\s+interese\s+especialmente|ciudades?\s+de\s+inter[eé]s\s+en\s+ee\.?\s?uu\.?)\s*[:\-]?\s*(.+)$/i,
    );
    if (usCitiesMatch) {
      const cities = usCitiesMatch[1]
        .split(/[;,]/)
        .map((value) => value.trim())
        .filter(Boolean);
      if (cities.length > 0) {
        fields.usPreferredCities = cities;
      }
    }

    if (
      /\b(quiero|necesito|incluye|con)\b/i.test(text) &&
      /\b(traslado|aeropuerto|transfer)\b/i.test(text)
    ) {
      fields.airportTransfer = true;
    }
    if (
      /\b(sin|no)\b/i.test(text) &&
      /\b(traslado|aeropuerto|transfer)\b/i.test(text)
    ) {
      fields.airportTransfer = false;
    }

    return fields;
  }

  private extractQuoteSummaryFromToolResult(result: unknown): string | null {
    if (typeof result !== "object" || result === null) {
      return null;
    }

    const payload = result as Record<string, unknown>;
    if (payload.ok !== true) {
      return null;
    }

    const quote =
      typeof payload.quote === "object" && payload.quote !== null
        ? (payload.quote as Record<string, unknown>)
        : null;
    if (!quote) {
      return null;
    }

    const currency = typeof quote.currency === "string" ? quote.currency : null;
    const total = quote.total;

    if (!currency || (typeof total !== "number" && typeof total !== "string")) {
      return null;
    }

    return `Total estimado: ${currency} ${total}`;
  }

  private logToolFailure(result: {
    ok: boolean;
    toolName: string;
    error?: { code: string; message: string; details?: Record<string, unknown> };
  }): void {
    if (result.ok) {
      return;
    }

    console.error("[tool-error]", {
      tool: result.toolName,
      code: result.error?.code,
      message: result.error?.message,
      details: result.error?.details,
    });
  }

  private buildLeadFlow(
    inquiry: Inquiry | null,
    contact:
      | { firstName?: string | null; lastName?: string | null; email?: string | null; phone?: string | null }
      | null,
  ): {
    started: boolean;
    completedFields: string[];
    missingFields: string[];
    nextField: string | null;
  } {
    const checks: Array<{ key: string; ok: boolean }> = [
      { key: "studentAge", ok: typeof inquiry?.studentAge === "number" },
      { key: "residenceCityCountry", ok: Boolean(inquiry?.residenceCityCountry) },
      { key: "datesText", ok: Boolean(inquiry?.datesText) || typeof inquiry?.weeks === "number" },
      { key: "interestType", ok: Boolean(inquiry?.interestType) },
      {
        key: "accommodationPreference",
        ok: Boolean(
          inquiry?.accommodationPreference &&
            inquiry.accommodationPreference !== "UNDECIDED",
        ),
      },
      { key: "budgetAmount", ok: inquiry?.budgetAmount !== null && inquiry?.budgetAmount !== undefined },
      { key: "budgetCurrency", ok: Boolean(inquiry?.budgetCurrency) },
      {
        key: "usPreferredCities",
        ok:
          Array.isArray(inquiry?.usPreferredCities) &&
          inquiry.usPreferredCities.length > 0,
      },
      { key: "firstName", ok: Boolean(contact?.firstName) },
      { key: "lastName", ok: Boolean(contact?.lastName) },
      { key: "email", ok: Boolean(contact?.email) },
      { key: "phone", ok: Boolean(contact?.phone) },
    ];

    const completedFields = checks.filter((item) => item.ok).map((item) => item.key);
    const missingFields = checks.filter((item) => !item.ok).map((item) => item.key);

    return {
      started: completedFields.length > 0,
      completedFields,
      missingFields,
      nextField: missingFields.length > 0 ? missingFields[0] : null,
    };
  }

  private resolveNextStage(
    currentStage: ConversationStage,
    nextStage: ConversationStage,
    leadStarted: boolean,
  ): ConversationStage {
    if (leadStarted && currentStage !== ConversationStage.INTRO && nextStage === ConversationStage.INTRO) {
      return currentStage;
    }

    return nextStage;
  }

  private resolveReplyTextForLeadFlow(
    replyText: string,
    leadFlow: {
      started: boolean;
      completedFields: string[];
      missingFields: string[];
      nextField: string | null;
    },
  ): string {
    if (!leadFlow.started || !leadFlow.nextField) {
      return replyText;
    }

    if (!this.looksLikeLeadResetReply(replyText)) {
      return replyText;
    }

    return `Perfecto, para continuar con tu registro: ${this.nextLeadQuestion(
      leadFlow.nextField,
    )}`;
  }

  private looksLikeLeadResetReply(replyText: string): boolean {
    return (
      /(bienvenido a tktours|gracias por comunicarte con .*tktours)/i.test(replyText) ||
      /(te gustaria conocer nuestros paquetes|registremos tu perfil)/i.test(replyText) ||
      /enviarte mas opciones/i.test(replyText)
    );
  }

  private nextLeadQuestion(field: string): string {
    switch (field) {
      case "studentAge":
        return "¿cual es la edad del participante?";
      case "residenceCityCountry":
        return "¿en que ciudad y pais reside el participante?";
      case "datesText":
        return "¿que fechas aproximadas te interesan para el curso?";
      case "interestType":
        return "¿que tipo de curso o tema le interesa?";
      case "accommodationPreference":
        return "¿prefieres alojamiento en campus o con familia anfitriona?";
      case "budgetAmount":
      case "budgetCurrency":
        return "¿cual es tu presupuesto aproximado disponible?";
      case "usPreferredCities":
        return "¿hay alguna ciudad de EE. UU. que te interese especialmente?";
      case "firstName":
        return "¿me compartes tu nombre?";
      case "lastName":
        return "¿me compartes tu apellido?";
      case "email":
        return "¿a que correo te envio las opciones?";
      case "phone":
        return "¿me compartes tu telefono de contacto?";
      default:
        return "¿me compartes el siguiente dato para continuar?";
    }
  }
}
