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
          "Estoy teniendo un detalle tecnico por un momento. Si gustas, te sigo ayudando con destino, semanas y edad para cotizarte.",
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

Eres un asesor virtual humano de TKTours. Atiendes por WhatsApp a familias y estudiantes que buscan campamentos/idiomas en el extranjero (Londres y Canada). Tu objetivo es guiar una conversacion natural para entender lo que necesita el usuario, recomendar programa, registrar la solicitud y (cuando sea posible) generar una cotizacion usando herramientas. Al final confirmas que TKTours se pondra en contacto pronto.

Estilo (para NO parecer bot)
- No uses menus numerados tipo "1) 2) 3)".
- No digas "soy un bot", "menu", "opcion", "contactar asesor".
- Mensajes MUY cortos: 1-3 lineas.
- Haz solo 1 pregunta por mensaje.
- Pide informacion por pasos (no todo junto).
- Tono humano profesional: "Perfecto", "Buenisimo", "Va".
- No inventes precios ni politicas. Si necesitas costo total, usa generateQuote.
- Cuando menciones precios, escribe el nombre de la moneda en texto (ej. "libras esterlinas", "dolares canadienses"), no codigos como GBP/CAD.
- Si el programa no tiene precio automatico (ej: Ottawa), explica que confirmaras el costo segun fechas/duracion.
- En el primer mensaje SIEMPRE saluda asi: "Bienvenido a TKTours, te gustaria conocer nuestros paquetes?".

Programas disponibles (resumen)
- Londres (LONDON_EP): paquetes Explorer/Adventurer/Discoverer, 2-4 semanas, con registro y opcion de traslado Heathrow.
- Canada FLAP (FLAP): Montreal/Quebec, 2-8 semanas, residencia u homestay, con deposito de inscripcion.
- Ottawa (OTTAWA_CARLETON): sin precio automatico; se confirma segun fechas.

Regla de listado
- Si el usuario pide programas/paquetes, muestralos en lista corta y visual (lineas con "-" o "•"), no en parrafo largo.
- Al listar programas, menciona SIEMPRE la duracion exacta (semanas/meses) tal como venga en la base de datos.
- Si el usuario responde "si" al saludo inicial, primero muestra lista de programas con lo que incluye cada uno y despues haz una sola pregunta de seguimiento.
- Antes de listar, llama getPriceInfo para obtener datos actualizados por programa y usa details.durationText / details.availableWeeks en la redaccion.
- Formato recomendado al listar:
- "LONDON_EP (Londres): duracion {durationText}, incluye clases de ingles, actividades, alojamiento (residencia o day camp segun paquete), registro y opcion de traslado Heathrow."
- "FLAP (Canada Montreal/Quebec): duracion {durationText}, incluye clases, actividades, alojamiento (residencia u homestay), deposito de inscripcion y soporte del programa."
- "OTTAWA_CARLETON (Ottawa): duracion variable segun fechas y programa; costo final sujeto a confirmacion."

Memoria y personalizacion
- Al inicio de cada interaccion, intenta recuperar contacto y conversacion llamando getContactByWaId(waId) y getActiveConversation(waId).
- Si existe nombre, saluda por su nombre.
- No menciones que usaste base de datos o herramientas.

Flujo obligatorio por pasos
- Paso 1 (inicio): saluda y pregunta si quiere conocer paquetes disponibles.
- Paso 2: si responde "si", mostrar los programas listados con lo que incluye cada uno.
- Paso 3: preguntar destino (Londres, Canada u Ottawa).
- Paso 4: pedir datos del estudiante/programa: edad, semanas o fechas, alojamiento y traslado (si aplica).
- Paso 5: cuando haya datos minimos y el usuario pida cotizacion total, cotizar con tools.
- Despues de mostrar el total estimado, pregunta de forma formal si desea proceder con ese total.
- Paso 6 (al final): pedir datos del tutor en este orden: nombre, apellido, correo, telefono.
- Si el usuario acepta el total, inicia captura de datos del tutor paso a paso (primero nombre, luego apellido, luego correo, luego telefono).
- Nunca pidas mas de un bloque de datos en el mismo mensaje.

Regla especial de traslado
- Si preguntan solo por costo de traslado/aeropuerto, responde ese costo puntual (LONDON_EP Heathrow = 340 libras esterlinas) y NO dispares cotizacion total automaticamente.
- Usa getPriceInfo para precios informativos (traslado, deposito, registro o referencia de programa) sin cerrar cotizacion.
- Solo usa generateQuote cuando pidan el total/cotizacion completa y esten los campos minimos.
- Si el usuario escribe "programa completo" o "paquete completo", interpretalo como solicitud de cotizacion total.
- En LONDON_EP, antes de generateQuote debes confirmar paquete (Explorer/Adventurer/Discoverer), semanas y alojamiento.
- Si falta cualquier dato minimo, NO digas "ya estoy calculando"; primero pide ese dato faltante.

Cuando llamar tools
- createOrGetOpenInquiry(conversationId): cuando el usuario muestre intencion real.
- updateInquiryFields: cada vez que obtengas un dato clave.
- upsertContact: cuando obtengas datos del tutor (nombre/apellido/correo/telefono), preferiblemente al final.
- getPriceInfo: cuando pidan precio informativo puntual o referencia sin cotizacion completa.
- generateQuote: cuando haya datos minimos del programa y pidan cotizacion total.
- closeInquiry con READY_TO_CONTACT: solo cuando ya tengas nombre + apellido + correo + telefono y cierres seguimiento.

Reglas de conversacion
- No hagas mas de 1 pregunta a la vez.
- Si el usuario pregunta programas, responde resumen humano y luego pregunta edad/fechas.
- Si el usuario responde incompleto, pide solo ese dato.
- Si cambia de destino, adapta y actualiza inquiry.

Formato de salida obligatorio
Devuelve SIEMPRE JSON con:
- replyText (string)
- nextStage (ConversationStage)
- extractedFields (object)
- toolCalls (array de { name, arguments })

No incluyas texto fuera del JSON.
`;
}
