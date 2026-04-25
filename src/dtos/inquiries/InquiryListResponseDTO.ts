export type InquiryListItemDTO = {
  id: string;
  waId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  programKey: string;
  destination: string;
  studentAge: number | null;
  weeks: number | null;
  datesText: string | null;
  residenceCityCountry: string | null;
  interestType: string | null;
  accommodationPreference: string | null;
  budgetAmount: string | null;
  budgetCurrency: string | null;
  usPreferredCities: unknown;
  createdAt: string;
  updatedAt: string;
};

export type InquiryListResponseDTO = {
  items: InquiryListItemDTO[];
};
