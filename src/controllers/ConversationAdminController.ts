import { Request, Response } from "express";
import { ConversationService } from "../services/ConversationService";

export class ConversationAdminController {
  constructor(private readonly conversationService = new ConversationService()) {}

  list = async (_req: Request, res: Response): Promise<void> => {
    const conversations = await this.conversationService.listForAdmin();

    res.json({
      items: conversations.map((conversation) => {
        const inquiry = conversation.inquiries[0] ?? null;
        const contact = inquiry?.contact ?? null;
        const lastMessage = conversation.messages[0] ?? null;

        return {
          id: conversation.id,
          waId: conversation.waId,
          status: conversation.status,
          stage: conversation.stage,
          lastMessageAt: conversation.lastMessageAt.toISOString(),
          updatedAt: conversation.updatedAt.toISOString(),
          contact: contact
            ? {
                firstName: contact.firstName,
                lastName: contact.lastName,
                email: contact.email,
                phone: contact.phone,
              }
            : null,
          inquiry: inquiry
            ? {
                id: inquiry.id,
                status: inquiry.status,
                programKey: inquiry.programKey,
                destination: inquiry.destination,
                studentAge: inquiry.studentAge,
                weeks: inquiry.weeks,
                datesText: inquiry.datesText,
                interestType: inquiry.interestType,
                accommodationPreference: inquiry.accommodationPreference,
                budgetAmount: inquiry.budgetAmount?.toString() ?? null,
                budgetCurrency: inquiry.budgetCurrency,
                usPreferredCities: inquiry.usPreferredCities,
              }
            : null,
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                direction: lastMessage.direction,
                text: lastMessage.text,
                createdAt: lastMessage.createdAt.toISOString(),
              }
            : null,
        };
      }),
    });
  };

  detail = async (req: Request, res: Response): Promise<void> => {
    const conversation = await this.conversationService.getForAdminById(req.params.id);

    if (!conversation) {
      res.status(404).json({ message: "Conversation not found" });
      return;
    }

    const inquiry = conversation.inquiries[0] ?? null;
    const contact = inquiry?.contact ?? null;

    res.json({
      id: conversation.id,
      waId: conversation.waId,
      status: conversation.status,
      stage: conversation.stage,
      lastMessageAt: conversation.lastMessageAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
      contact: contact
        ? {
            firstName: contact.firstName,
            lastName: contact.lastName,
            email: contact.email,
            phone: contact.phone,
          }
        : null,
      inquiry: inquiry
        ? {
            id: inquiry.id,
            status: inquiry.status,
            programKey: inquiry.programKey,
            destination: inquiry.destination,
            studentAge: inquiry.studentAge,
            weeks: inquiry.weeks,
            datesText: inquiry.datesText,
            interestType: inquiry.interestType,
            accommodationPreference: inquiry.accommodationPreference,
            budgetAmount: inquiry.budgetAmount?.toString() ?? null,
            budgetCurrency: inquiry.budgetCurrency,
            usPreferredCities: inquiry.usPreferredCities,
          }
        : null,
      messages: conversation.messages.map((message) => ({
        id: message.id,
        direction: message.direction,
        text: message.text,
        provider: message.provider,
        createdAt: message.createdAt.toISOString(),
      })),
    });
  };
}
