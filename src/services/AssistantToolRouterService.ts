import { ZodError } from "zod";
import { CloseInquiryInputSchema } from "../dtos/tools/CloseInquiryInputDTO";
import { CreateOrGetOpenInquiryInputSchema } from "../dtos/tools/CreateOrGetOpenInquiryInputDTO";
import { GenerateQuoteInputSchema } from "../dtos/tools/GenerateQuoteInputDTO";
import { GetActiveConversationInputSchema } from "../dtos/tools/GetActiveConversationInputDTO";
import { GetContactByWaIdInputSchema } from "../dtos/tools/GetContactByWaIdInputDTO";
import { GetPriceInfoInputSchema } from "../dtos/tools/GetPriceInfoInputDTO";
import { UpdateConversationStageInputSchema } from "../dtos/tools/UpdateConversationStageInputDTO";
import { UpdateInquiryFieldsInputSchema } from "../dtos/tools/UpdateInquiryFieldsInputDTO";
import { UpsertContactInputSchema } from "../dtos/tools/UpsertContactInputDTO";
import { ContactService } from "./ContactService";
import { ConversationService } from "./ConversationService";
import { InquiryService } from "./InquiryService";
import { PricingService } from "./PricingService";
import { QuoteService } from "./QuoteService";
import { ToolError } from "../utils/ToolError";

type ToolExecutionState = {
  waId: string;
  conversationId: string;
  inquiryId?: string;
};

type ToolExecutionResponse = {
  ok: boolean;
  toolName: string;
  result?: unknown;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  state: ToolExecutionState;
  inquiryCreated?: boolean;
};

export class AssistantToolRouterService {
  constructor(
    private readonly contactService = new ContactService(),
    private readonly conversationService = new ConversationService(),
    private readonly inquiryService = new InquiryService(),
    private readonly pricingService = new PricingService(),
    private readonly quoteService = new QuoteService(),
  ) {}

  async executeTool(
    name: string,
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    try {
      switch (name) {
        case "getContactByWaId":
          return await this.handleGetContactByWaId(args, state);

        case "upsertContact":
          return await this.handleUpsertContact(args, state);

        case "getActiveConversation":
          return await this.handleGetActiveConversation(args, state);

        case "updateConversationStage":
          return await this.handleUpdateConversationStage(args, state);

        case "createOrGetOpenInquiry":
          return await this.handleCreateOrGetOpenInquiry(args, state);

        case "updateInquiryFields":
          return await this.handleUpdateInquiryFields(args, state);

        case "generateQuote":
          return await this.handleGenerateQuote(args, state);

        case "getPriceInfo":
          return await this.handleGetPriceInfo(args, state);

        case "closeInquiry":
          return await this.handleCloseInquiry(args, state);

        default:
          return {
            ok: false,
            toolName: name,
            error: {
              code: "INVALID_INPUT",
              message: `Unknown tool: ${name}`,
            },
            state,
          };
      }
    } catch (error) {
      if (error instanceof ZodError) {
        return {
          ok: false,
          toolName: name,
          error: {
            code: "INVALID_INPUT",
            message: "Tool arguments validation failed",
            details: { issues: error.issues },
          },
          state,
        };
      }

      if (error instanceof ToolError) {
        return {
          ok: false,
          toolName: name,
          error: {
            code: error.code,
            message: error.message,
            details: error.details,
          },
          state,
        };
      }

      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        toolName: name,
        error: {
          code: "INVALID_INPUT",
          message,
        },
        state,
      };
    }
  }

  private async handleGetContactByWaId(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const input = GetContactByWaIdInputSchema.parse(
      this.normalizeGetContactByWaIdArgs(args, state),
    );
    const result = await this.contactService.getByWaId(input.waId);

    return {
      ok: true,
      toolName: "getContactByWaId",
      result,
      state,
    };
  }

  private async handleUpsertContact(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const input = UpsertContactInputSchema.parse(
      this.normalizeUpsertContactArgs(args, state),
    );
    const result = await this.contactService.upsert(input);

    let inquiryId = state.inquiryId;
    if (!inquiryId) {
      const openInquiry = await this.inquiryService.getOpenByConversationId(
        state.conversationId,
      );
      inquiryId = openInquiry?.id;
    }

    if (inquiryId) {
      await this.inquiryService.updateFields({
        inquiryId,
        fields: {
          contactId: result.contact.id,
        },
      });
    }

    return {
      ok: true,
      toolName: "upsertContact",
      result,
      state: {
        ...state,
        inquiryId: inquiryId ?? state.inquiryId,
      },
    };
  }

  private async handleGetActiveConversation(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const input = GetActiveConversationInputSchema.parse(
      this.normalizeGetActiveConversationArgs(args, state),
    );
    const conversation = await this.conversationService.getOrCreateActive(input.waId);

    const nextState: ToolExecutionState = {
      ...state,
      waId: input.waId,
      conversationId: conversation.id,
    };

    return {
      ok: true,
      toolName: "getActiveConversation",
      result: {
        conversation: {
          id: conversation.id,
          waId: conversation.waId,
          status: conversation.status,
          stage: conversation.stage,
          context: conversation.context ?? {},
          lastMessageAt: conversation.lastMessageAt.toISOString(),
        },
      },
      state: nextState,
    };
  }

  private async handleUpdateConversationStage(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const input = UpdateConversationStageInputSchema.parse(
      this.normalizeUpdateConversationStageArgs(args, state),
    );

    const updated = await this.conversationService.updateStage(
      input.conversationId,
      input.stage,
    );

    return {
      ok: true,
      toolName: "updateConversationStage",
      result: {
        conversationId: updated.id,
        stage: updated.stage,
      },
      state,
    };
  }

  private async handleCreateOrGetOpenInquiry(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const input = CreateOrGetOpenInquiryInputSchema.parse(
      this.normalizeCreateOrGetOpenInquiryArgs(args, state),
    );

    const result = await this.inquiryService.createOrGetOpenByConversation(
      input.conversationId,
    );

    const nextState: ToolExecutionState = {
      ...state,
      conversationId: input.conversationId,
      inquiryId: result.inquiry.id,
    };

    return {
      ok: true,
      toolName: "createOrGetOpenInquiry",
      inquiryCreated: result.wasCreated,
      result: {
        inquiry: {
          id: result.inquiry.id,
          conversationId: result.inquiry.conversationId,
          status: result.inquiry.status,
          programKey: result.inquiry.programKey,
          destination: result.inquiry.destination,
        },
      },
      state: nextState,
    };
  }

  private async handleUpdateInquiryFields(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const normalizedArgs = this.normalizeUpdateInquiryArgs(args, state);
    let nextState = { ...state };

    if (!normalizedArgs.inquiryId) {
      const createResult = await this.inquiryService.createOrGetOpenByConversation(
        state.conversationId,
      );
      normalizedArgs.inquiryId = createResult.inquiry.id;
      nextState = { ...state, inquiryId: createResult.inquiry.id };
    }

    const fields =
      typeof normalizedArgs.fields === "object" && normalizedArgs.fields !== null
        ? (normalizedArgs.fields as Record<string, unknown>)
        : {};

    if (Object.keys(fields).length === 0) {
      return {
        ok: true,
        toolName: "updateInquiryFields",
        result: {
          skipped: true,
          reason: "NO_VALID_FIELDS",
        },
        state: nextState,
      };
    }

    let parsed = UpdateInquiryFieldsInputSchema.safeParse(normalizedArgs);
    if (!parsed.success) {
      const sanitizedFields = this.sanitizeInquiryFields(fields);
      if (Object.keys(sanitizedFields).length === 0) {
        return {
          ok: true,
          toolName: "updateInquiryFields",
          result: {
            skipped: true,
            reason: "INVALID_FIELDS_AFTER_SANITIZE",
            issues: parsed.error.issues,
          },
          state: nextState,
        };
      }

      parsed = UpdateInquiryFieldsInputSchema.safeParse({
        ...normalizedArgs,
        fields: sanitizedFields,
      });

      if (!parsed.success) {
        return {
          ok: true,
          toolName: "updateInquiryFields",
          result: {
            skipped: true,
            reason: "INVALID_FIELDS_AFTER_RETRY",
            issues: parsed.error.issues,
          },
          state: nextState,
        };
      }
    }

    const input = parsed.data;

    const result = await this.inquiryService.updateFields({
      inquiryId: input.inquiryId,
      fields: input.fields,
    });

    return {
      ok: true,
      toolName: "updateInquiryFields",
      result,
      state: {
        ...nextState,
        inquiryId: input.inquiryId,
      },
    };
  }

  private async handleGenerateQuote(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const normalizedArgs = this.normalizeInquiryIdArgs(args, state);
    const input = GenerateQuoteInputSchema.parse(normalizedArgs);

    const result = await this.quoteService.generateForInquiry(input.inquiryId);

    return {
      ok: true,
      toolName: "generateQuote",
      result,
      state: {
        ...state,
        inquiryId: input.inquiryId,
      },
    };
  }

  private async handleGetPriceInfo(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const normalizedArgs = this.normalizeGetPriceInfoArgs(args, state);
    let enrichedArgs = { ...normalizedArgs };

    const inquiryId =
      typeof enrichedArgs.inquiryId === "string" ? enrichedArgs.inquiryId : state.inquiryId;

    if (inquiryId) {
      const inquiry = await this.inquiryService.getById(inquiryId);
      if (inquiry) {
        enrichedArgs = {
          ...enrichedArgs,
          inquiryId,
          programKey:
            typeof enrichedArgs.programKey === "string"
              ? enrichedArgs.programKey
              : inquiry.programKey,
          destination:
            typeof enrichedArgs.destination === "string"
              ? enrichedArgs.destination
              : inquiry.destination,
          city:
            typeof enrichedArgs.city === "string"
              ? enrichedArgs.city
              : inquiry.destination === "MONTREAL" || inquiry.destination === "QUEBEC"
                ? inquiry.destination
                : undefined,
          lodgingType:
            typeof enrichedArgs.lodgingType === "string"
              ? enrichedArgs.lodgingType
              : inquiry.lodgingType,
          weeks:
            typeof enrichedArgs.weeks === "number" ? enrichedArgs.weeks : inquiry.weeks ?? undefined,
          airportTransfer:
            typeof enrichedArgs.airportTransfer === "boolean"
              ? enrichedArgs.airportTransfer
              : inquiry.airportTransfer ?? undefined,
          package:
            typeof enrichedArgs.package === "string"
              ? enrichedArgs.package
              : this.extractPackageFromNotes(inquiry.notes),
        };
      }
    }

    const input = GetPriceInfoInputSchema.parse(enrichedArgs);
    const result = await this.pricingService.getPriceInfo(input);

    return {
      ok: true,
      toolName: "getPriceInfo",
      result,
      state: {
        ...state,
        inquiryId,
      },
    };
  }

  private async handleCloseInquiry(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Promise<ToolExecutionResponse> {
    const normalizedArgs = this.normalizeInquiryIdArgs(args, state, true);
    const input = CloseInquiryInputSchema.parse(normalizedArgs);

    const result = await this.inquiryService.closeOrReadyToContact(
      input.inquiryId,
      input.status === "READY_TO_CONTACT" ? "READY_TO_CONTACT" : "CLOSED",
    );

    return {
      ok: true,
      toolName: "closeInquiry",
      result,
      state: {
        ...state,
        inquiryId: input.inquiryId,
      },
    };
  }

  private normalizeUpdateInquiryArgs(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Record<string, unknown> {
    const normalizeFields = (value: unknown): Record<string, unknown> => {
      if (typeof value !== "object" || value === null) {
        return {};
      }

      const inputFields = value as Record<string, unknown>;
      const fieldAliases: Record<string, string> = {
        destino: "destination",
        ciudad: "city",
        ciudad_pais_residencia: "residenceCityCountry",
        ciudadPaisResidencia: "residenceCityCountry",
        residencia: "residenceCityCountry",
        programa: "programKey",
        edad: "studentAge",
        semanas: "weeks",
        fechas: "datesText",
        fechasAproximadas: "datesText",
        tipoCurso: "interestType",
        tipoInteres: "interestType",
        interes: "interestType",
        alojamiento: "lodgingType",
        preferenciaAlojamiento: "accommodationPreference",
        traslado: "airportTransfer",
        paquete: "package",
        presupuesto: "budgetAmount",
        monedaPresupuesto: "budgetCurrency",
        ciudadesUsa: "usPreferredCities",
        ciudadesEEUU: "usPreferredCities",
        ciudadesInteresUsa: "usPreferredCities",
      };
      const allowedFields = new Set([
        "programKey",
        "destination",
        "studentAge",
        "weeks",
        "datesText",
        "lodgingType",
        "airportTransfer",
        "currency",
        "status",
        "notes",
        "package",
        "city",
        "residenceCityCountry",
        "interestType",
        "accommodationPreference",
        "budgetAmount",
        "budgetCurrency",
        "usPreferredCities",
      ]);
      const fields: Record<string, unknown> = {};
      for (const [key, rawValue] of Object.entries(inputFields)) {
        const mappedKey = fieldAliases[key] ?? key;
        if (allowedFields.has(mappedKey)) {
          fields[mappedKey] = rawValue;
        }
      }

      const uppercaseFields = [
        "programKey",
        "destination",
        "lodgingType",
        "currency",
        "status",
        "package",
        "city",
        "accommodationPreference",
        "budgetCurrency",
      ] as const;

      for (const key of uppercaseFields) {
        const fieldValue = fields[key];
        if (typeof fieldValue === "string") {
          fields[key] = fieldValue.trim().toUpperCase();
        }
      }

      if (typeof fields.studentAge === "string") {
        const parsedAge = Number.parseInt(fields.studentAge, 10);
        if (!Number.isNaN(parsedAge)) {
          fields.studentAge = parsedAge;
        }
      }

      if (typeof fields.weeks === "string") {
        const parsedWeeks = Number.parseInt(fields.weeks, 10);
        if (!Number.isNaN(parsedWeeks)) {
          fields.weeks = parsedWeeks;
        }
      }

      if (typeof fields.airportTransfer === "string") {
        const normalized = fields.airportTransfer.trim().toLowerCase();
        if (["true", "1", "si", "yes"].includes(normalized)) {
          fields.airportTransfer = true;
        }
        if (["false", "0", "no"].includes(normalized)) {
          fields.airportTransfer = false;
        }
      }

      if (typeof fields.accommodationPreference === "string") {
        const normalized = fields.accommodationPreference.trim().toLowerCase();
        if (["campus", "residencia", "camp"].includes(normalized)) {
          fields.accommodationPreference = "CAMPUS";
        } else if (
          ["host_family", "familia", "familia anfitriona", "homestay"].includes(
            normalized,
          )
        ) {
          fields.accommodationPreference = "HOST_FAMILY";
        } else if (normalized === "undecided") {
          fields.accommodationPreference = "UNDECIDED";
        }
      }

      if (typeof fields.budgetAmount === "string") {
        const budgetText = fields.budgetAmount;
        const raw = budgetText.replace(/[^0-9.]/g, "");
        const parsedBudget = Number.parseFloat(raw);
        if (!Number.isNaN(parsedBudget)) {
          fields.budgetAmount = parsedBudget;
        }
        if (
          typeof fields.budgetCurrency !== "string" &&
          budgetText.includes("$")
        ) {
          fields.budgetCurrency = "MXN";
        }
      }

      if (typeof fields.budgetCurrency === "string") {
        const currencyText = fields.budgetCurrency.trim().toLowerCase();
        if (["mxn", "peso", "pesos", "mexico", "mexicano"].includes(currencyText)) {
          fields.budgetCurrency = "MXN";
        } else if (
          ["usd", "dolar", "dolares", "dólar", "dólares"].includes(currencyText)
        ) {
          fields.budgetCurrency = "USD";
        } else if (
          ["cad", "canadian", "canada", "dolar canadiense"].includes(currencyText)
        ) {
          fields.budgetCurrency = "CAD";
        } else if (
          ["gbp", "libra", "libras", "libras esterlinas"].includes(currencyText)
        ) {
          fields.budgetCurrency = "GBP";
        } else if (currencyText === "none") {
          fields.budgetCurrency = "NONE";
        }
      }

      if (typeof fields.usPreferredCities === "string") {
        const cities = fields.usPreferredCities
          .split(/[;,]/)
          .map((value) => value.trim())
          .filter(Boolean);
        fields.usPreferredCities = cities;
      }

      if (
        Array.isArray(fields.usPreferredCities) &&
        fields.usPreferredCities.every((item) => typeof item !== "string")
      ) {
        delete fields.usPreferredCities;
      }

      return fields;
    };

    if (typeof args.fields === "object" && args.fields !== null) {
      return {
        inquiryId: state.inquiryId ?? args.inquiryId ?? args.inquiry_id,
        fields: normalizeFields(args.fields),
      };
    }

    const { inquiryId, ...fields } = args;
    return {
      inquiryId: state.inquiryId ?? inquiryId ?? args.inquiry_id,
      fields: normalizeFields(fields),
    };
  }

  private sanitizeInquiryFields(
    fields: Record<string, unknown>,
  ): Record<string, unknown> {
    const sanitized: Record<string, unknown> = {};

    const enumSet = {
      programKey: new Set(["LONDON_EP", "FLAP", "SOL_LONDON", "OTTAWA_CARLETON", "UNDECIDED"]),
      destination: new Set(["LONDON", "OTTAWA", "MONTREAL", "QUEBEC", "UNDECIDED"]),
      lodgingType: new Set(["RESIDENCE", "HOMESTAY", "DAY_CAMP", "UNDECIDED"]),
      currency: new Set(["GBP", "CAD", "NONE"]),
      status: new Set([
        "OPEN",
        "QUALIFIED",
        "QUOTED",
        "PENDING_CONFIRMATION",
        "READY_TO_CONTACT",
        "CONTACTED",
        "CLOSED",
      ]),
      package: new Set(["EXPLORER", "ADVENTURER", "DISCOVERER"]),
      city: new Set(["MONTREAL", "QUEBEC"]),
      accommodationPreference: new Set(["CAMPUS", "HOST_FAMILY", "UNDECIDED"]),
      budgetCurrency: new Set(["MXN", "USD", "CAD", "GBP", "NONE"]),
    } as const;

    const copyIfEnum = (
      key: keyof typeof enumSet,
      value: unknown,
    ): void => {
      if (typeof value !== "string") {
        return;
      }
      const normalized = value.trim().toUpperCase();
      if (enumSet[key].has(normalized)) {
        sanitized[key] = normalized;
      }
    };

    copyIfEnum("programKey", fields.programKey);
    copyIfEnum("destination", fields.destination);
    copyIfEnum("lodgingType", fields.lodgingType);
    copyIfEnum("currency", fields.currency);
    copyIfEnum("status", fields.status);
    copyIfEnum("package", fields.package);
    copyIfEnum("city", fields.city);
    copyIfEnum("accommodationPreference", fields.accommodationPreference);
    copyIfEnum("budgetCurrency", fields.budgetCurrency);

    if (typeof fields.studentAge === "number" && Number.isInteger(fields.studentAge)) {
      sanitized.studentAge = fields.studentAge;
    }
    if (typeof fields.weeks === "number" && Number.isInteger(fields.weeks)) {
      sanitized.weeks = fields.weeks;
    }
    if (typeof fields.airportTransfer === "boolean") {
      sanitized.airportTransfer = fields.airportTransfer;
    }
    if (typeof fields.budgetAmount === "number" && Number.isFinite(fields.budgetAmount)) {
      sanitized.budgetAmount = fields.budgetAmount;
    }

    const copyStringField = (key: string, minLength = 1): void => {
      const value = fields[key];
      if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed.length >= minLength) {
          sanitized[key] = trimmed;
        }
      }
    };

    copyStringField("datesText", 1);
    copyStringField("notes", 1);
    copyStringField("residenceCityCountry", 2);
    copyStringField("interestType", 2);

    if (
      Array.isArray(fields.usPreferredCities) &&
      fields.usPreferredCities.every((item) => typeof item === "string")
    ) {
      const cities = fields.usPreferredCities
        .map((item) => item.trim())
        .filter((item) => item.length >= 2);
      if (cities.length > 0) {
        sanitized.usPreferredCities = cities;
      }
    }

    return sanitized;
  }

  private normalizeUpsertContactArgs(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Record<string, unknown> {
    const aliases: Record<string, string> = {
      nombre: "firstName",
      apellido: "lastName",
      correo: "email",
      telefono: "phone",
      celular: "phone",
      movil: "phone",
    };

    const normalized: Record<string, unknown> = {
      waId: args.waId ?? state.waId,
    };

    for (const [key, value] of Object.entries(args)) {
      const mapped = aliases[key] ?? key;
      if (["waId", "firstName", "lastName", "email", "phone"].includes(mapped)) {
        normalized[mapped] = value;
      }
    }

    return normalized;
  }

  private normalizeInquiryIdArgs(
    args: Record<string, unknown>,
    state: ToolExecutionState,
    includeStatus = false,
  ): Record<string, unknown> {
    if (includeStatus) {
      const normalizedStatus =
        typeof args.status === "string" ? args.status.toUpperCase() : args.status;

      return {
        inquiryId: args.inquiryId ?? args.inquiry_id ?? state.inquiryId,
        status: normalizedStatus,
      };
    }

    return {
      inquiryId: args.inquiryId ?? args.inquiry_id ?? state.inquiryId,
    };
  }

  private normalizeGetPriceInfoArgs(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Record<string, unknown> {
    const aliases: Record<string, string> = {
      destino: "destination",
      ciudad: "city",
      programa: "programKey",
      semanas: "weeks",
      alojamiento: "lodgingType",
      traslado: "airportTransfer",
      paquete: "package",
      concepto: "item",
    };

    const allowedKeys = new Set([
      "programKey",
      "destination",
      "city",
      "lodgingType",
      "mode",
      "package",
      "weeks",
      "airportTransfer",
      "item",
      "inquiryId",
    ]);

    const normalized: Record<string, unknown> = {
      inquiryId: args.inquiryId ?? args.inquiry_id ?? state.inquiryId,
    };

    for (const [key, value] of Object.entries(args)) {
      const mappedKey = aliases[key] ?? key;
      if (!allowedKeys.has(mappedKey)) {
        continue;
      }

      normalized[mappedKey] = value;
    }

    const uppercaseKeys = [
      "programKey",
      "destination",
      "city",
      "lodgingType",
      "mode",
      "package",
      "item",
    ] as const;

    for (const key of uppercaseKeys) {
      const value = normalized[key];
      if (typeof value === "string") {
        normalized[key] = value.trim().toUpperCase();
      }
    }

    if (typeof normalized.weeks === "string") {
      const parsedWeeks = Number.parseInt(normalized.weeks, 10);
      if (!Number.isNaN(parsedWeeks)) {
        normalized.weeks = parsedWeeks;
      }
    }

    if (typeof normalized.airportTransfer === "string") {
      const transferText = normalized.airportTransfer.toLowerCase();
      if (["true", "1", "si", "yes"].includes(transferText)) {
        normalized.airportTransfer = true;
      }
      if (["false", "0", "no"].includes(transferText)) {
        normalized.airportTransfer = false;
      }
    }

    return normalized;
  }

  private normalizeGetContactByWaIdArgs(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Record<string, unknown> {
    return {
      waId: args.waId ?? args.wa_id ?? state.waId,
    };
  }

  private normalizeGetActiveConversationArgs(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Record<string, unknown> {
    return {
      waId: args.waId ?? args.wa_id ?? state.waId,
    };
  }

  private normalizeUpdateConversationStageArgs(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Record<string, unknown> {
    const rawStage = args.stage ?? args.nextStage ?? args.next_stage;
    const normalizedStage =
      typeof rawStage === "string" ? rawStage.trim().toUpperCase() : rawStage;

    return {
      conversationId:
        args.conversationId ?? args.conversation_id ?? state.conversationId,
      stage: normalizedStage,
    };
  }

  private normalizeCreateOrGetOpenInquiryArgs(
    args: Record<string, unknown>,
    state: ToolExecutionState,
  ): Record<string, unknown> {
    const conversationIdAlias =
      args.conversationId ?? args.conversation_id ?? args.conversationID;

    return {
      conversationId:
        typeof state.conversationId === "string" && state.conversationId.trim().length > 0
          ? state.conversationId
          : conversationIdAlias,
    };
  }

  private extractPackageFromNotes(
    notes?: string | null,
  ): "EXPLORER" | "ADVENTURER" | "DISCOVERER" | undefined {
    const upper = (notes ?? "").toUpperCase();
    if (upper.includes("EXPLORER")) {
      return "EXPLORER";
    }
    if (upper.includes("ADVENTURER")) {
      return "ADVENTURER";
    }
    if (upper.includes("DISCOVERER")) {
      return "DISCOVERER";
    }
    return undefined;
  }
}
