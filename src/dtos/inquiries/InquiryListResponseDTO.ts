export type InquiryListItemDTO = {
  id: string;
  waId: string;
  status: string;
  programKey: string;
  destination: string;
  studentAge: number | null;
  weeks: number | null;
  datesText: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InquiryListResponseDTO = {
  items: InquiryListItemDTO[];
};
