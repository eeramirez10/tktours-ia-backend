export type InquiryDetailResponseDTO = {
  id: string;
  waId: string;
  status: string;
  programKey: string;
  destination: string;
  studentAge: number | null;
  weeks: number | null;
  datesText: string | null;
  lodgingType: string;
  airportTransfer: boolean | null;
  currency: string;
  notes: string | null;
  quote: {
    id: string;
    currency: string;
    subtotal: string;
    feesTotal: string;
    total: string;
    pricingSource: string;
    breakdown: unknown;
  } | null;
  createdAt: string;
  updatedAt: string;
};
