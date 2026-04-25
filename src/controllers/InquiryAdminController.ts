import { InquiryStatus, ProgramKey } from "@prisma/client";
import { Request, Response } from "express";
import { z } from "zod";
import { UpdateInquiryStatusRequestSchema } from "../dtos/inquiries/UpdateInquiryStatusRequestDTO";
import { InquiryService } from "../services/InquiryService";

const listQuerySchema = z.object({
  status: z.nativeEnum(InquiryStatus).optional(),
  programKey: z.nativeEnum(ProgramKey).optional(),
  q: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

const updateNotesSchema = z.object({
  notes: z.string().min(1),
});

export class InquiryAdminController {
  constructor(private readonly inquiryService = new InquiryService()) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const query = listQuerySchema.parse(req.query);
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;

    const items = await this.inquiryService.list({
      status: query.status,
      programKey: query.programKey,
      q: query.q,
      from: from && !Number.isNaN(from.getTime()) ? from : undefined,
      to: to && !Number.isNaN(to.getTime()) ? to : undefined,
    });

    res.json({
      items: items.map((item) => ({
        id: item.id,
        waId: item.waId,
        firstName: item.contact?.firstName ?? null,
        lastName: item.contact?.lastName ?? null,
        email: item.contact?.email ?? null,
        phone: item.contact?.phone ?? null,
        status: item.status,
        programKey: item.programKey,
        destination: item.destination,
        studentAge: item.studentAge,
        weeks: item.weeks,
        datesText: item.datesText,
        residenceCityCountry: item.residenceCityCountry,
        interestType: item.interestType,
        accommodationPreference: item.accommodationPreference,
        budgetAmount: item.budgetAmount?.toString() ?? null,
        budgetCurrency: item.budgetCurrency,
        usPreferredCities: item.usPreferredCities,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      })),
    });
  };

  detail = async (req: Request, res: Response): Promise<void> => {
    const inquiry = await this.inquiryService.getById(req.params.id);

    if (!inquiry) {
      res.status(404).json({ message: "Inquiry not found" });
      return;
    }

    res.json({
      id: inquiry.id,
      waId: inquiry.waId,
      firstName: inquiry.contact?.firstName ?? null,
      lastName: inquiry.contact?.lastName ?? null,
      email: inquiry.contact?.email ?? null,
      phone: inquiry.contact?.phone ?? null,
      status: inquiry.status,
      programKey: inquiry.programKey,
      destination: inquiry.destination,
      studentAge: inquiry.studentAge,
      weeks: inquiry.weeks,
      datesText: inquiry.datesText,
      lodgingType: inquiry.lodgingType,
      airportTransfer: inquiry.airportTransfer,
      currency: inquiry.currency,
      residenceCityCountry: inquiry.residenceCityCountry,
      interestType: inquiry.interestType,
      accommodationPreference: inquiry.accommodationPreference,
      budgetAmount: inquiry.budgetAmount?.toString() ?? null,
      budgetCurrency: inquiry.budgetCurrency,
      usPreferredCities: inquiry.usPreferredCities,
      notes: inquiry.notes,
      quote: inquiry.quote
        ? {
            id: inquiry.quote.id,
            currency: inquiry.quote.currency,
            subtotal: inquiry.quote.subtotal.toString(),
            feesTotal: inquiry.quote.feesTotal.toString(),
            total: inquiry.quote.total.toString(),
            pricingSource: inquiry.quote.pricingSource,
            breakdown: inquiry.quote.breakdown,
          }
        : null,
      createdAt: inquiry.createdAt.toISOString(),
      updatedAt: inquiry.updatedAt.toISOString(),
    });
  };

  updateStatus = async (req: Request, res: Response): Promise<void> => {
    const dto = UpdateInquiryStatusRequestSchema.parse(req.body);
    const updated = await this.inquiryService.updateStatus(req.params.id, dto.status);
    res.json({ id: updated.id, status: updated.status });
  };

  updateNotes = async (req: Request, res: Response): Promise<void> => {
    const dto = updateNotesSchema.parse(req.body);
    const updated = await this.inquiryService.updateInquiryFields(req.params.id, {
      notes: dto.notes,
    });
    res.json({ id: updated.id, notes: updated.notes });
  };
}
