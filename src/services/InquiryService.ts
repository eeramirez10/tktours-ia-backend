import {
  Currency,
  Inquiry,
  InquiryStatus,
  LodgingType,
  Prisma,
  ProgramKey,
} from "@prisma/client";
import { InquiryEntity } from "../entities/Inquiry";
import { ContactRepository } from "../repositories/ContactRepository";
import { ConversationRepository } from "../repositories/ConversationRepository";
import { InquiryRepository } from "../repositories/InquiryRepository";
import { ToolError } from "../utils/ToolError";

type UpdateFieldsInput = {
  inquiryId: string;
  fields: {
    programKey?: ProgramKey | "LONDON_EP" | "FLAP" | "SOL_LONDON" | "OTTAWA_CARLETON" | "UNDECIDED";
    destination?: import("@prisma/client").Destination | "LONDON" | "OTTAWA" | "MONTREAL" | "QUEBEC" | "UNDECIDED";
    studentAge?: number;
    weeks?: number;
    datesText?: string;
    lodgingType?: LodgingType | "RESIDENCE" | "HOMESTAY" | "DAY_CAMP" | "UNDECIDED";
    airportTransfer?: boolean;
    currency?: Currency | "GBP" | "CAD" | "NONE";
    status?: InquiryStatus | "OPEN" | "QUALIFIED" | "QUOTED" | "PENDING_CONFIRMATION" | "READY_TO_CONTACT" | "CONTACTED" | "CLOSED";
    notes?: string;
    package?: "EXPLORER" | "ADVENTURER" | "DISCOVERER";
    city?: "MONTREAL" | "QUEBEC";
    contactId?: string;
  };
};

export class InquiryService {
  constructor(
    private readonly inquiryRepository = new InquiryRepository(),
    private readonly conversationRepository = new ConversationRepository(),
    private readonly contactRepository = new ContactRepository(),
  ) {}

  async getOpenByConversationId(conversationId: string) {
    return this.inquiryRepository.findOpenByConversationId(conversationId);
  }

  async createOrGetOpenByConversation(
    conversationId: string,
  ): Promise<{ inquiry: Inquiry; wasCreated: boolean }> {
    const existing = await this.inquiryRepository.findOpenByConversationId(
      conversationId,
    );

    if (existing) {
      return { inquiry: existing, wasCreated: false };
    }

    const conversation = await this.conversationRepository.findById(conversationId);

    if (!conversation) {
      throw new ToolError("NOT_FOUND", "Conversation not found", {
        conversationId,
      });
    }

    const created = await this.inquiryRepository.createOpen({
      conversationId,
      waId: conversation.waId,
    });

    return { inquiry: created, wasCreated: true };
  }

  async createOrGetOpenInquiry(params: {
    conversationId: string;
    waId: string;
    contactId?: string | null;
  }): Promise<{ inquiry: Inquiry; wasCreated: boolean }> {
    const existing = await this.inquiryRepository.findOpenByConversationId(
      params.conversationId,
    );

    if (existing) {
      return { inquiry: existing, wasCreated: false };
    }

    const created = await this.inquiryRepository.createOpen(params);
    return { inquiry: created, wasCreated: true };
  }

  async updateFields(input: UpdateFieldsInput): Promise<{
    inquiryId: string;
    updated: true;
    snapshot: Record<string, unknown>;
  }> {
    const patch: Prisma.InquiryUpdateInput = {};

    if (input.fields.programKey) {
      patch.programKey = input.fields.programKey as ProgramKey;
      if (input.fields.programKey === ProgramKey.LONDON_EP || input.fields.programKey === "LONDON_EP") {
        patch.currency = Currency.GBP;
      }
      if (input.fields.programKey === ProgramKey.FLAP || input.fields.programKey === "FLAP") {
        patch.currency = Currency.CAD;
      }
      if (
        input.fields.programKey === ProgramKey.OTTAWA_CARLETON ||
        input.fields.programKey === "OTTAWA_CARLETON"
      ) {
        patch.currency = Currency.NONE;
      }
    }

    if (input.fields.city) {
      patch.destination = input.fields.city as import("@prisma/client").Destination;
    }

    if (input.fields.destination) {
      patch.destination = input.fields.destination as import("@prisma/client").Destination;
    }

    if (typeof input.fields.studentAge === "number") {
      patch.studentAge = input.fields.studentAge;
    }

    if (typeof input.fields.weeks === "number") {
      patch.weeks = input.fields.weeks;
    }

    if (typeof input.fields.datesText === "string") {
      patch.datesText = input.fields.datesText;
    }

    if (input.fields.lodgingType) {
      patch.lodgingType = input.fields.lodgingType as LodgingType;
    }

    if (typeof input.fields.airportTransfer === "boolean") {
      patch.airportTransfer = input.fields.airportTransfer;
    }

    if (input.fields.currency) {
      patch.currency = input.fields.currency as Currency;
    }

    if (input.fields.status) {
      patch.status = input.fields.status as InquiryStatus;
    }

    if (typeof input.fields.notes === "string") {
      patch.notes = input.fields.notes;
    }

    if (input.fields.package) {
      const current = await this.inquiryRepository.findById(input.inquiryId);
      const baseNotes =
        typeof patch.notes === "string" ? patch.notes : (current?.notes ?? "");
      const nextPackage = `package:${input.fields.package}`;
      patch.notes = [baseNotes, nextPackage].filter(Boolean).join(" ").trim();
    }

    if (input.fields.contactId) {
      patch.contactId = input.fields.contactId;
    }

    const updated = await this.inquiryRepository.updateFields(input.inquiryId, patch);

    return {
      inquiryId: updated.id,
      updated: true,
      snapshot: {
        id: updated.id,
        status: updated.status,
        programKey: updated.programKey,
        destination: updated.destination,
        studentAge: updated.studentAge,
        weeks: updated.weeks,
        lodgingType: updated.lodgingType,
        airportTransfer: updated.airportTransfer,
        currency: updated.currency,
        notes: updated.notes,
      },
    };
  }

  async updateInquiryFields(
    inquiryId: string,
    fields: Prisma.InquiryUpdateInput,
  ): Promise<Inquiry> {
    return this.inquiryRepository.updateFields(inquiryId, fields);
  }

  async closeOrReadyToContact(
    inquiryId: string,
    status: InquiryStatus.READY_TO_CONTACT | InquiryStatus.CLOSED,
  ): Promise<{ inquiryId: string; status: InquiryStatus }> {
    const inquiry = await this.inquiryRepository.findById(inquiryId);

    if (!inquiry) {
      throw new ToolError("NOT_FOUND", "Inquiry not found", { inquiryId });
    }

    if (status === InquiryStatus.READY_TO_CONTACT) {
      const contact = inquiry.contactId
        ? await this.contactRepository.findById(inquiry.contactId)
        : await this.contactRepository.findByWaId(inquiry.waId);

      const hasFirstName = Boolean(contact?.firstName);
      const hasLastName = Boolean(contact?.lastName);
      const hasEmail = Boolean(contact?.email);
      const hasPhone = Boolean(contact?.phone);

      if (!contact || !hasFirstName || !hasLastName || !hasEmail || !hasPhone) {
        throw new ToolError(
          "MISSING_REQUIRED_FIELDS",
          "Contact firstName, lastName, email and phone are required",
          {
            inquiryId,
            hasContact: Boolean(contact),
            hasFirstName,
            hasLastName,
            hasEmail,
            hasPhone,
          },
        );
      }

      if (!inquiry.contactId) {
        await this.inquiryRepository.updateFields(inquiry.id, { contactId: contact.id });
      }
    }

    const updated = await this.inquiryRepository.updateStatus(inquiryId, status);
    return { inquiryId: updated.id, status: updated.status };
  }

  async closeInquiry(inquiryId: string, status: InquiryStatus): Promise<Inquiry> {
    return this.inquiryRepository.updateStatus(inquiryId, status);
  }

  async updateStatus(inquiryId: string, status: InquiryStatus): Promise<Inquiry> {
    return this.inquiryRepository.updateStatus(inquiryId, status);
  }

  async getById(inquiryId: string) {
    return this.inquiryRepository.findById(inquiryId);
  }

  async list(filters: {
    status?: InquiryStatus;
    programKey?: import("@prisma/client").ProgramKey;
    q?: string;
    from?: Date;
    to?: Date;
  }) {
    return this.inquiryRepository.list(filters);
  }

  async refreshDerivedStatus(inquiryId: string): Promise<Inquiry> {
    const inquiry = await this.inquiryRepository.findById(inquiryId);

    if (!inquiry) {
      throw new ToolError("NOT_FOUND", "Inquiry not found", { inquiryId });
    }

    let status = inquiry.status;

    if (InquiryEntity.isQualified(inquiry) && status === InquiryStatus.OPEN) {
      status = InquiryStatus.QUALIFIED;
    }

    if (inquiry.programKey === ProgramKey.OTTAWA_CARLETON) {
      status = InquiryStatus.PENDING_CONFIRMATION;
    }

    return this.inquiryRepository.updateStatus(inquiry.id, status);
  }
}
