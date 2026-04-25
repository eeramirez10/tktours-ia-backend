import {
  NotificationChannel,
  NotificationEvent,
  NotificationEventType,
  NotificationStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "../prisma";

export class NotificationRepository {
  async getEnabledChannels(): Promise<NotificationChannel[]> {
    return prisma.notificationChannel.findMany({
      where: { isEnabled: true },
    });
  }

  async createEventIfNotExists(params: {
    eventType: NotificationEventType;
    inquiryId: string;
    quoteId?: string;
    payload: Prisma.InputJsonValue;
  }): Promise<NotificationEvent | null> {
    const existing = await prisma.notificationEvent.findUnique({
      where: {
        eventType_inquiryId: {
          eventType: params.eventType,
          inquiryId: params.inquiryId,
        },
      },
    });

    if (existing) {
      return null;
    }

    return prisma.notificationEvent.create({
      data: {
        eventType: params.eventType,
        inquiryId: params.inquiryId,
        quoteId: params.quoteId,
        payload: params.payload,
      },
    });
  }

  async markSent(
    id: string,
    providerMessageId?: string,
  ): Promise<NotificationEvent> {
    return prisma.notificationEvent.update({
      where: { id },
      data: {
        status: NotificationStatus.SENT,
        attempts: { increment: 1 },
        providerMessageId,
        lastError: null,
      },
    });
  }

  async markFailed(id: string, errorMessage: string): Promise<NotificationEvent> {
    return prisma.notificationEvent.update({
      where: { id },
      data: {
        status: NotificationStatus.FAILED,
        attempts: { increment: 1 },
        lastError: errorMessage,
      },
    });
  }
}
