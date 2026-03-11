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
          stage: conversation.stage,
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
      const quoteIntent = this.isQuoteIntent(text);

      const shouldEnsureInquiry =
        Object.keys(assistantResponse.extractedFields).length > 0 ||
        Object.keys(fallbackInquiryFields).length > 0 ||
        quoteIntent ||
        assistantResponse.toolCalls.some((toolCall) =>
          ["createOrGetOpenInquiry", "updateInquiryFields", "generateQuote", "closeInquiry"].includes(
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

      if (quoteIntent && state.inquiryId) {
        const quoteToolResult = await this.deps.toolRouterService.executeTool(
          "generateQuote",
          { inquiryId: state.inquiryId },
          state,
        );
        this.logToolFailure(quoteToolResult);

        state = quoteToolResult.state;

        const summary = this.extractQuoteSummaryFromToolResult(quoteToolResult.result);
        if (summary) {
          autoQuoteSummary = summary;
        }
      }

      let inquiry: Inquiry | null = null;

      if (state.inquiryId) {
        inquiry = await this.deps.inquiryService.refreshDerivedStatus(state.inquiryId);
      }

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

      await this.deps.conversationService.updateStage(conversation.id, nextStage);

      const replyText = autoQuoteSummary
        ? `${assistantResponse.replyText}\n${autoQuoteSummary}`.trim()
        : assistantResponse.replyText;

      const outgoing = await this.deps.twilioMessagingService.send(waId, replyText);

      await this.deps.conversationService.saveOutgoingMessage(
        conversation.id,
        replyText,
        outgoing.sid,
      );

      const freshContact = await this.deps.contactService.getByWaId(waId);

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

  private isQuoteIntent(text: string): boolean {
    return /\b(precio|precios|costo|costos|cu[aá]nto|cotiz|quote|presupuesto)\b/i.test(
      text,
    );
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
}
