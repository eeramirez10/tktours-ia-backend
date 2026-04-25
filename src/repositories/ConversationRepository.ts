import {
  Contact,
  Conversation,
  ConversationStage,
  ConversationStatus,
  Inquiry,
  Message,
  Prisma,
} from "@prisma/client";
import { prisma } from "../prisma";

export type ConversationAdminSummary = Conversation & {
  messages: Message[];
  inquiries: Array<(Inquiry & { contact: Contact | null })>;
};

export class ConversationRepository {
  async findById(id: string): Promise<Conversation | null> {
    return prisma.conversation.findUnique({
      where: { id },
    });
  }

  async findActiveByWaId(waId: string): Promise<Conversation | null> {
    return prisma.conversation.findFirst({
      where: {
        waId,
        status: ConversationStatus.ACTIVE,
      },
      orderBy: { updatedAt: "desc" },
    });
  }

  async createActive(waId: string): Promise<Conversation> {
    return prisma.conversation.create({
      data: {
        waId,
        status: ConversationStatus.ACTIVE,
        context: {},
      },
    });
  }

  async updateStage(
    conversationId: string,
    stage: ConversationStage,
  ): Promise<Conversation> {
    return prisma.conversation.update({
      where: { id: conversationId },
      data: {
        stage,
      },
    });
  }

  async updateContext(
    conversationId: string,
    context: Prisma.JsonValue | null | undefined,
  ): Promise<Conversation> {
    const nextContext =
      context === undefined ? undefined : context === null ? Prisma.JsonNull : context;

    return prisma.conversation.update({
      where: { id: conversationId },
      data: { context: nextContext },
    });
  }

  async touch(conversationId: string): Promise<Conversation> {
    return prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });
  }

  async listForAdmin(): Promise<ConversationAdminSummary[]> {
    return prisma.conversation.findMany({
      include: {
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        inquiries: {
          orderBy: { updatedAt: "desc" },
          take: 1,
          include: {
            contact: true,
          },
        },
      },
      orderBy: { lastMessageAt: "desc" },
    });
  }

  async findForAdminById(conversationId: string): Promise<ConversationAdminSummary | null> {
    return prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
        },
        inquiries: {
          orderBy: { updatedAt: "desc" },
          take: 1,
          include: {
            contact: true,
          },
        },
      },
    });
  }
}
