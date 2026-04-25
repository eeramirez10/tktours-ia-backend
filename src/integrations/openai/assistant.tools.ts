export type AssistantFunctionTool = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export const assistantFunctionTools: AssistantFunctionTool[] = [
  {
    type: "function",
    function: {
      name: "getContactByWaId",
      description:
        "Recupera memoria del contacto por su WhatsApp ID para personalizar saludo y seguimiento.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          waId: { type: "string" },
        },
        required: ["waId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "upsertContact",
      description: "Crea o actualiza datos de contacto (nombre, apellido, correo y telefono).",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          waId: { type: "string" },
          firstName: { type: "string" },
          lastName: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
        },
        required: ["waId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getActiveConversation",
      description: "Obtiene o crea la conversacion activa del usuario.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          waId: { type: "string" },
        },
        required: ["waId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "updateConversationStage",
      description: "Actualiza el stage actual de la conversacion.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          conversationId: { type: "string" },
          stage: { type: "string" },
        },
        required: ["conversationId", "stage"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createOrGetOpenInquiry",
      description: "Obtiene o crea una inquiry abierta para la conversacion activa.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          conversationId: { type: "string" },
        },
        required: ["conversationId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "updateInquiryFields",
      description: "Actualiza campos clave de la inquiry conforme se detectan datos en la conversacion.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          inquiryId: { type: "string" },
          fields: {
            type: "object",
            additionalProperties: true,
          },
        },
        required: ["fields"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getPriceInfo",
      description: "Consulta informacion de precios y conceptos sin generar cotizacion final.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          inquiryId: { type: "string" },
          programKey: { type: "string" },
          destination: { type: "string" },
          city: { type: "string" },
          lodgingType: { type: "string" },
          mode: { type: "string" },
          package: { type: "string" },
          weeks: { type: "number" },
          airportTransfer: { type: "boolean" },
          item: { type: "string" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generateQuote",
      description: "Genera cotizacion automatica cuando el caso cumple requisitos minimos.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          inquiryId: { type: "string" },
        },
        required: ["inquiryId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "closeInquiry",
      description: "Cierra inquiry o marca como READY_TO_CONTACT cuando el lead esta completo.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          inquiryId: { type: "string" },
          status: { type: "string", enum: ["READY_TO_CONTACT", "CLOSED"] },
        },
        required: ["inquiryId", "status"],
      },
    },
  },
];
