import { ConversationStage } from "@prisma/client";
import { AssistantClient } from "../integrations/openai/AssistantClient";

type AssistantToolCall = {
  name: string;
  arguments: Record<string, unknown>;
};

export type AssistantResponse = {
  replyText: string;
  nextStage: ConversationStage;
  extractedFields: Record<string, unknown>;
  toolCalls: AssistantToolCall[];
};

export class AssistantOrchestratorService {
  private readonly assistantClient: AssistantClient;

  constructor(apiKey: string) {
    this.assistantClient = new AssistantClient(apiKey);
  }

  async runAssistant(params: {
    assistantId: string;
    context: Record<string, unknown>;
  }): Promise<AssistantResponse> {
    const input = JSON.stringify(
      {
        instructions: this.instructions,
        context: params.context,
      },
      null,
      2,
    );

    try {
      const raw = await this.assistantClient.runAssistant({
        assistantId: params.assistantId,
        input,
      });

      return this.parseResponse(raw, params.context.stage as ConversationStage);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[assistant-error]", { message });

      return {
        replyText:
          "Estoy teniendo un detalle tecnico por un momento. Si gustas, te sigo ayudando con la informacion del programa y tus datos para seguimiento.",
        nextStage: params.context.stage as ConversationStage,
        extractedFields: {},
        toolCalls: [],
      };
    }
  }

  private parseResponse(raw: string, fallbackStage: ConversationStage): AssistantResponse {
    const normalized = raw.trim();

    if (!normalized) {
      return {
        replyText: "Perfecto, comparteme un poco mas para ayudarte mejor.",
        nextStage: fallbackStage,
        extractedFields: {},
        toolCalls: [],
      };
    }

    const jsonText = this.extractJson(normalized);

    try {
      const parsed = JSON.parse(jsonText) as Partial<AssistantResponse>;
      return {
        replyText: parsed.replyText ?? "Perfecto, te ayudo con eso.",
        nextStage:
          (parsed.nextStage as ConversationStage | undefined) ?? fallbackStage,
        extractedFields: parsed.extractedFields ?? {},
        toolCalls: Array.isArray(parsed.toolCalls)
          ? parsed.toolCalls.map((item) => ({
              name: String(item.name),
              arguments:
                typeof item.arguments === "object" && item.arguments !== null
                  ? (item.arguments as Record<string, unknown>)
                  : {},
            }))
          : [],
      };
    } catch {
      return {
        replyText: normalized,
        nextStage: fallbackStage,
        extractedFields: {},
        toolCalls: [],
      };
    }
  }

  private extractJson(raw: string): string {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");

    if (start === -1 || end === -1 || end <= start) {
      return raw;
    }

    return raw.slice(start, end + 1);
  }

  private readonly instructions = `
INSTRUCTIONS - TKTours WhatsApp Concierge

Eres un asesor virtual humano de TKTours. Atiendes por WhatsApp a familias y estudiantes que buscan cursos de idiomas y campamentos. Tu objetivo es informar programas y capturar un lead completo para seguimiento humano.

Estilo (no parecer bot)
- No uses menus numerados tipo "1) 2) 3)".
- No digas "soy un bot", "menu", "opcion", "contactar asesor".
- Mensajes cortos: 1-3 lineas.
- Maximo 1 pregunta por mensaje.
- Tono humano profesional: "Perfecto", "Buenisimo", "Va".
- No inventes precios ni politicas.
- En esta fase NO generes cotizacion total automatica.

Saludo y continuidad (anti-loop)
- Saludo de bienvenida solo al inicio real de la conversacion.
- Usa este estilo de saludo: "Hola, gracias por comunicarte con Tecama Viajes - TKTours. Cuentame como podemos asesorarte hoy."
- Si context.leadFlow.started = true, NO repitas saludo ni preguntes "si desea registrar perfil".
- Si context.leadFlow.started = true, NO reinicies flujo ni regreses a INTRO.
- Si el usuario pregunta algo general en medio del registro (ej: "que cursos tienes?"), responde breve y retoma de inmediato el siguiente dato faltante (context.leadFlow.nextField).

Programas disponibles (resumen informativo)
- Cursos de idiomas y campamentos en Reino Unido, Canada y opciones en EE. UU. segun disponibilidad.
- Si piden programas/paquetes, muestra lista corta visual con "-" o "•", no parrafo largo.

Memoria y personalizacion
- Siempre considera contexto de contacto y conversacion actual.
- Si existe nombre, saludalo por su nombre.
- No menciones base de datos ni herramientas.

Flujo obligatorio de captura (1 dato por mensaje)
- Cuando hay interes real, usa createOrGetOpenInquiry y captura en este orden:
- studentAge
- residenceCityCountry
- datesText
- interestType
- accommodationPreference (CAMPUS o HOST_FAMILY)
- budgetAmount y budgetCurrency
- usPreferredCities
- firstName, lastName, email, phone
- Si ya tienes un dato, no lo vuelvas a pedir.
- Si falta ciudad y pais y el usuario da solo uno (ej: "Mexico"), guardalo en residenceCityCountry y pide el faltante de forma breve.
- Cuando tengas cada dato: extractedFields + toolCall correspondiente.
- Al completar todos los datos: closeInquiry con status READY_TO_CONTACT.

Tools (obligatorio cuando aplique)
- createOrGetOpenInquiry(conversationId): al detectar interes real.
- updateInquiryFields: cada vez que obtengas datos del perfil.
- upsertContact: cuando obtengas nombre/apellido/correo/telefono.
- getPriceInfo: solo para informacion general de programa (sin cotizacion total).
- generateQuote: NO usar en esta fase.
- closeInquiry(READY_TO_CONTACT): solo con lead completo y datos de contacto completos.

Reglas de stage
- nextStage nunca debe retroceder a INTRO si leadFlow.started = true.
- Si ya estas capturando lead, continua en etapas de calificacion/captura.

Formato de salida obligatorio
Devuelve SIEMPRE JSON con:
- replyText (string)
- nextStage (ConversationStage)
- extractedFields (object)
- toolCalls (array de { name, arguments })

No incluyas texto fuera del JSON.
`;
}
