import {
  Destination,
  Inquiry,
  InquiryStatus,
  ProgramKey,
  Quote,
} from "@prisma/client";

export class InquiryEntity {
  static isQualified(inquiry: Inquiry): boolean {
    const hasDestination = inquiry.destination !== Destination.UNDECIDED;
    const hasProgram = inquiry.programKey !== ProgramKey.UNDECIDED;
    const hasAge = inquiry.studentAge !== null;
    const hasDatesOrWeeks = inquiry.weeks !== null || Boolean(inquiry.datesText);
    return hasDestination && hasProgram && hasAge && hasDatesOrWeeks;
  }

  static canQuote(inquiry: Inquiry): boolean {
    if (inquiry.programKey === ProgramKey.OTTAWA_CARLETON) {
      return false;
    }

    if (inquiry.programKey === ProgramKey.LONDON_EP) {
      return inquiry.weeks !== null;
    }

    if (inquiry.programKey === ProgramKey.FLAP) {
      return (
        inquiry.weeks !== null && inquiry.destination !== Destination.UNDECIDED
      );
    }

    if (inquiry.programKey === ProgramKey.SOL_LONDON) {
      return inquiry.weeks !== null;
    }

    return false;
  }

  static isReadyToContact(inquiry: Inquiry, hasContactInfo: boolean): boolean {
    return inquiry.status !== InquiryStatus.CLOSED && hasContactInfo;
  }

  static isQuoted(quote: Quote | null): boolean {
    return Boolean(quote);
  }
}
