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

  static isLeadComplete(inquiry: Inquiry): boolean {
    const hasAge = inquiry.studentAge !== null;
    const hasResidence = Boolean(inquiry.residenceCityCountry);
    const hasDates = Boolean(inquiry.datesText) || inquiry.weeks !== null;
    const hasInterest = Boolean(inquiry.interestType);
    const hasAccommodation = Boolean(
      inquiry.accommodationPreference &&
        inquiry.accommodationPreference !== "UNDECIDED",
    );
    const hasBudget = Boolean(
      inquiry.budgetAmount !== null && inquiry.budgetCurrency,
    );
    const hasUsCities =
      Array.isArray(inquiry.usPreferredCities) &&
      inquiry.usPreferredCities.length > 0;

    return (
      hasAge &&
      hasResidence &&
      hasDates &&
      hasInterest &&
      hasAccommodation &&
      hasBudget &&
      hasUsCities
    );
  }

  static isQuoted(quote: Quote | null): boolean {
    return Boolean(quote);
  }
}
