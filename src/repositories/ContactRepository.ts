import { Contact } from "@prisma/client";
import { prisma } from "../prisma";

export type UpsertContactInput = {
  waId: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
};

export class ContactRepository {
  async findById(id: string): Promise<Contact | null> {
    return prisma.contact.findUnique({ where: { id } });
  }

  async findByWaId(waId: string): Promise<Contact | null> {
    return prisma.contact.findUnique({ where: { waId } });
  }

  async upsertByWaId(input: UpsertContactInput): Promise<Contact> {
    return prisma.contact.upsert({
      where: { waId: input.waId },
      create: {
        waId: input.waId,
        firstName: input.firstName ?? null,
        lastName: input.lastName ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
      },
      update: {
        firstName: input.firstName ?? undefined,
        lastName: input.lastName ?? undefined,
        email: input.email ?? undefined,
        phone: input.phone ?? undefined,
      },
    });
  }
}
