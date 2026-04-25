import {
  Contact,
  Inquiry,
  InquiryStatus,
  Prisma,
  ProgramKey,
  Quote,
} from "@prisma/client";
import { prisma } from "../prisma";

export type InquiryFilters = {
  status?: InquiryStatus;
  programKey?: ProgramKey;
  q?: string;
  from?: Date;
  to?: Date;
};

export type InquiryWithRelations = Inquiry & {
  quote: Quote | null;
  contact: Contact | null;
};

export class InquiryRepository {
  async createOpen(params: {
    conversationId: string;
    waId: string;
    contactId?: string | null;
  }): Promise<Inquiry> {
    return prisma.inquiry.create({
      data: {
        conversationId: params.conversationId,
        waId: params.waId,
        contactId: params.contactId ?? null,
      },
    });
  }

  async findOpenByConversationId(
    conversationId: string,
  ): Promise<InquiryWithRelations | null> {
    return prisma.inquiry.findFirst({
      where: {
        conversationId,
        status: {
          in: [
            InquiryStatus.OPEN,
            InquiryStatus.QUALIFIED,
            InquiryStatus.QUOTED,
            InquiryStatus.PENDING_CONFIRMATION,
            InquiryStatus.READY_TO_CONTACT,
            InquiryStatus.CONTACTED,
          ],
        },
      },
      include: {
        quote: true,
        contact: true,
      },
      orderBy: {
        updatedAt: "desc",
      },
    });
  }

  async findById(id: string): Promise<InquiryWithRelations | null> {
    return prisma.inquiry.findUnique({
      where: { id },
      include: {
        quote: true,
        contact: true,
      },
    });
  }

  async list(filters: InquiryFilters): Promise<InquiryWithRelations[]> {
    const where: Prisma.InquiryWhereInput = {
      status: filters.status,
      programKey: filters.programKey,
      createdAt: {
        gte: filters.from,
        lte: filters.to,
      },
    };

    if (filters.q) {
      where.OR = [
        { waId: { contains: filters.q, mode: "insensitive" } },
        { notes: { contains: filters.q, mode: "insensitive" } },
        { residenceCityCountry: { contains: filters.q, mode: "insensitive" } },
        { interestType: { contains: filters.q, mode: "insensitive" } },
      ];
    }

    return prisma.inquiry.findMany({
      where,
      include: {
        quote: true,
        contact: true,
      },
      orderBy: {
        updatedAt: "desc",
      },
    });
  }

  async updateFields(
    inquiryId: string,
    fields: Prisma.InquiryUpdateInput,
  ): Promise<Inquiry> {
    return prisma.inquiry.update({
      where: { id: inquiryId },
      data: fields,
    });
  }

  async updateStatus(inquiryId: string, status: InquiryStatus): Promise<Inquiry> {
    return prisma.inquiry.update({
      where: { id: inquiryId },
      data: { status },
    });
  }
}
