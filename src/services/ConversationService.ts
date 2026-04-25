import { Conversation, ConversationStage, MessageDirection, Prisma } from "@prisma/client";
import { ConversationEntity } from "../entities/Conversation";
import { ConversationRepository } from "../repositories/ConversationRepository";
import { MessageRepository } from "../repositories/MessageRepository";

export class ConversationService {
  constructor(
    private readonly conversationRepository = new ConversationRepository(),
    private readonly messageRepository = new MessageRepository(),
  ) {}

  async getOrCreateActiveConversation(waId: string): Promise<Conversation> {
    const existing = await this.conversationRepository.findActiveByWaId(waId);

    if (existing) {
      return existing;
    }

    return this.conversationRepository.createActive(waId);
  }

  async getOrCreateActive(waId: string): Promise<Conversation> {
    return this.getOrCreateActiveConversation(waId);
  }

  async getById(conversationId: string): Promise<Conversation | null> {
    return this.conversationRepository.findById(conversationId);
  }

  async updateStage(
    conversationId: string,
    stage: ConversationStage,
  ): Promise<Conversation> {
    return this.conversationRepository.updateStage(conversationId, stage);
  }

  async remember(
    conversationId: string,
    context: Prisma.JsonValue | null | undefined,
    key: string,
    value: unknown,
  ): Promise<Conversation> {
    const merged = ConversationEntity.remember(context, key, value);
    return this.conversationRepository.updateContext(conversationId, merged);
  }

  async saveIncomingMessage(
    conversationId: string,
    text: string,
    providerMessageId?: string,
  ) {
    await this.messageRepository.create({
      conversationId,
      direction: MessageDirection.IN,
      text,
      providerMessageId,
    });
    await this.conversationRepository.touch(conversationId);
  }

  async saveOutgoingMessage(
    conversationId: string,
    text: string,
    providerMessageId?: string,
  ) {
    await this.messageRepository.create({
      conversationId,
      direction: MessageDirection.OUT,
      text,
      providerMessageId,
    });
    await this.conversationRepository.touch(conversationId);
  }

  async listRecentMessages(conversationId: string, limit = 10) {
    const items = await this.messageRepository.listRecent(conversationId, limit);
    return items.reverse();
  }

  async listForAdmin() {
    return this.conversationRepository.listForAdmin();
  }

  async getForAdminById(conversationId: string) {
    return this.conversationRepository.findForAdminById(conversationId);
  }
}
