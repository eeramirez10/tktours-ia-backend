# TKTours Backend (WhatsApp IA + Twilio Sandbox)

Backend en Node.js + TypeScript con Prisma/PostgreSQL para recibir mensajes de WhatsApp (Twilio Sandbox), gestionar conversaciones e inquiries, y generar cotizaciones automáticas para programas soportados.

## Stack

- Node.js + TypeScript
- Express
- Prisma + PostgreSQL
- Twilio SDK (WhatsApp)
- OpenAI (assistant_id)
- Zod
- dotenv
- pino

## Requisitos

- Node.js 20+
- PostgreSQL

## Variables de entorno

Copia `.env.example` a `.env` y completa:

- `PORT`
- `DATABASE_URL`
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_WHATSAPP_FROM`
- `ADMIN_WHATSAPP_TO`
- `OPENAI_API_KEY`
- `OPENAI_ASSISTANT_ID`
- `OPENAI_ASSISTANT_NAME` (opcional)
- `OPENAI_ASSISTANT_MODEL` (opcional)
- `ADMIN_EMAIL_TO` (opcional)

## Setup

```bash
npm install
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
npm run assistant:sync
npm run dev
```

## Sincronizar Assistant OpenAI

Ejecuta:

```bash
npm run assistant:sync
```

Este comando:
- Crea o actualiza el Assistant sin duplicarlo.
- Sincroniza prompt desde `src/integrations/openai/assistant.instructions.md`.
- Registra functions desde `src/integrations/openai/assistant.tools.ts`.
- Guarda/actualiza `OPENAI_ASSISTANT_ID` en `.env`.
- Genera registro local en `src/integrations/openai/assistant.sync.json`.

## Endpoints

### Webhook Twilio

- `POST /webhooks/twilio/whatsapp`

### Admin Inquiries

- `GET /api/inquiries?status=&programKey=&q=&from=&to=`
- `GET /api/inquiries/:id`
- `POST /api/inquiries/:id/status`
- `POST /api/inquiries/:id/notes`

### Pricing

- `GET /api/pricing`
- `GET /api/pricing/:programKey`

## Notas

- `QuoteService` implementa reglas para `LONDON_EP`, `FLAP`, `SOL_LONDON` (estimado) y `OTTAWA_CARLETON` como `PENDING_CONFIRMATION`.
- `NotificationService` deduplica eventos por `eventType + inquiryId`.
- El assistant debe responder en JSON con `replyText`, `nextStage`, `extractedFields`, `toolCalls`.
- El backend ejecuta tools mediante `AssistantToolRouterService` con validacion Zod por tool (`src/dtos/tools/*`).
