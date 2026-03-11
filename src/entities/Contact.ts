import { Contact } from "@prisma/client";

export class ContactEntity {
  static fullName(contact: Pick<Contact, "firstName" | "lastName">): string {
    return [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim();
  }
}
