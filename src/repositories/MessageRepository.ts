import { Message, MessageDirection, MessageProvider } from "@prisma/client";
import { prisma } from "../prisma";

export class MessageRepository {
  async create(params: {
    conversationId: string;
    direction: MessageDirection;
    text: string;
    providerMessageId?: string;
  }): Promise<Message> {
    return prisma.message.create({
      data: {
        conversationId: params.conversationId,
        direction: params.direction,
        text: params.text,
        provider: MessageProvider.TWILIO,
        providerMessageId: params.providerMessageId,
      },
    });
  }

  async listRecent(conversationId: string, limit = 10): Promise<Message[]> {
    return prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }
}
