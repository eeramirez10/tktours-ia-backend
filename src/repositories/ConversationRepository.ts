import {
  Conversation,
  ConversationStage,
  ConversationStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "../prisma";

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
    context: Prisma.JsonValue,
  ): Promise<Conversation> {
    return prisma.conversation.update({
      where: { id: conversationId },
      data: { context },
    });
  }

  async touch(conversationId: string): Promise<Conversation> {
    return prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });
  }
}
