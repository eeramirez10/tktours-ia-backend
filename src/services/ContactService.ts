import { Contact } from "@prisma/client";
import { ContactRepository } from "../repositories/ContactRepository";

type UpsertInput = {
  waId: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
};

export class ContactService {
  constructor(private readonly contactRepository = new ContactRepository()) {}

  async getByWaId(waId: string): Promise<{
    exists: boolean;
    contact: {
      id: string;
      waId: string;
      firstName: string | null;
      lastName: string | null;
      email: string | null;
      phone: string | null;
    } | null;
  }> {
    const contact = await this.contactRepository.findByWaId(waId);

    if (!contact) {
      return { exists: false, contact: null };
    }

    return {
      exists: true,
      contact: this.toSafeContact(contact),
    };
  }

  async upsert(input: UpsertInput): Promise<{
    contact: {
      id: string;
      waId: string;
      firstName: string | null;
      lastName: string | null;
      email: string | null;
      phone: string | null;
    };
  }> {
    const normalizedEmail = input.email?.trim().toLowerCase();
    const normalizedPhone = input.phone
      ? this.normalizeToE164(input.phone)
      : undefined;

    const contact = await this.contactRepository.upsertByWaId({
      waId: input.waId,
      firstName: input.firstName?.trim(),
      lastName: input.lastName?.trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
    });

    return {
      contact: this.toSafeContact(contact),
    };
  }

  private normalizeToE164(phone: string): string {
    const trimmed = phone.trim();
    const clean = trimmed.replace(/[^\d+]/g, "");

    if (clean.startsWith("+")) {
      return clean;
    }

    if (/^\d{10}$/.test(clean)) {
      return `+1${clean}`;
    }

    return `+${clean}`;
  }

  private toSafeContact(contact: Contact) {
    return {
      id: contact.id,
      waId: contact.waId,
      firstName: contact.firstName,
      lastName: contact.lastName,
      email: contact.email,
      phone: contact.phone,
    };
  }
}
