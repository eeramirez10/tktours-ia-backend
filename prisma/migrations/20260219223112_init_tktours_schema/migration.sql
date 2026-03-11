-- CreateEnum
CREATE TYPE "ConversationStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "ConversationStage" AS ENUM ('INTRO', 'QUALIFY_AGE', 'QUALIFY_DESTINATION', 'QUALIFY_WEEKS', 'QUALIFY_DATES', 'QUALIFY_LODGING', 'QUALIFY_TRANSFER', 'CAPTURE_NAME', 'CAPTURE_EMAIL', 'CAPTURE_PHONE', 'SUMMARY_CLOSE');

-- CreateEnum
CREATE TYPE "ProgramKey" AS ENUM ('LONDON_EP', 'FLAP', 'SOL_LONDON', 'OTTAWA_CARLETON', 'UNDECIDED');

-- CreateEnum
CREATE TYPE "Destination" AS ENUM ('LONDON', 'OTTAWA', 'MONTREAL', 'QUEBEC', 'UNDECIDED');

-- CreateEnum
CREATE TYPE "LodgingType" AS ENUM ('RESIDENCE', 'HOMESTAY', 'DAY_CAMP', 'UNDECIDED');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('GBP', 'CAD', 'NONE');

-- CreateEnum
CREATE TYPE "InquiryStatus" AS ENUM ('OPEN', 'QUALIFIED', 'QUOTED', 'PENDING_CONFIRMATION', 'READY_TO_CONTACT', 'CONTACTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "NotificationChannelType" AS ENUM ('WHATSAPP', 'EMAIL');

-- CreateEnum
CREATE TYPE "NotificationEventType" AS ENUM ('NEW_INQUIRY', 'QUALIFIED_INQUIRY', 'QUOTE_GENERATED', 'READY_TO_CONTACT');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "MessageDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "MessageProvider" AS ENUM ('TWILIO');

-- CreateEnum
CREATE TYPE "QuoteItemType" AS ENUM ('PROGRAM', 'REGISTRATION_FEE', 'TRANSFER', 'DEPOSIT', 'EXTRA');

-- CreateTable
CREATE TABLE "contacts" (
    "id" UUID NOT NULL,
    "waId" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "waId" TEXT NOT NULL,
    "status" "ConversationStatus" NOT NULL DEFAULT 'ACTIVE',
    "stage" "ConversationStage" NOT NULL DEFAULT 'INTRO',
    "context" JSONB,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "direction" "MessageDirection" NOT NULL,
    "text" TEXT NOT NULL,
    "provider" "MessageProvider" NOT NULL,
    "providerMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inquiries" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "contactId" UUID,
    "waId" TEXT NOT NULL,
    "programKey" "ProgramKey" NOT NULL DEFAULT 'UNDECIDED',
    "destination" "Destination" NOT NULL DEFAULT 'UNDECIDED',
    "studentAge" INTEGER,
    "weeks" INTEGER,
    "datesText" TEXT,
    "lodgingType" "LodgingType" NOT NULL DEFAULT 'UNDECIDED',
    "airportTransfer" BOOLEAN,
    "currency" "Currency" NOT NULL DEFAULT 'NONE',
    "status" "InquiryStatus" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL,
    "inquiryId" UUID NOT NULL,
    "currency" "Currency" NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "feesTotal" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "pricingSource" TEXT NOT NULL,
    "breakdown" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quoteItems" (
    "id" UUID NOT NULL,
    "quoteId" UUID NOT NULL,
    "type" "QuoteItemType" NOT NULL,
    "label" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quoteItems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "priceTables" (
    "id" UUID NOT NULL,
    "programKey" "ProgramKey" NOT NULL,
    "currency" "Currency" NOT NULL,
    "data" JSONB NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "sourceName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "priceTables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificationChannels" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "NotificationChannelType" NOT NULL,
    "target" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificationChannels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificationEvents" (
    "id" UUID NOT NULL,
    "eventType" "NotificationEventType" NOT NULL,
    "inquiryId" UUID NOT NULL,
    "quoteId" UUID,
    "payload" JSONB NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "providerMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notificationEvents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "contacts_waId_key" ON "contacts"("waId");

-- CreateIndex
CREATE INDEX "conversations_waId_idx" ON "conversations"("waId");

-- CreateIndex
CREATE INDEX "conversations_waId_status_idx" ON "conversations"("waId", "status");

-- CreateIndex
CREATE INDEX "messages_conversationId_createdAt_idx" ON "messages"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "inquiries_conversationId_idx" ON "inquiries"("conversationId");

-- CreateIndex
CREATE INDEX "inquiries_waId_idx" ON "inquiries"("waId");

-- CreateIndex
CREATE INDEX "inquiries_status_idx" ON "inquiries"("status");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_inquiryId_key" ON "quotes"("inquiryId");

-- CreateIndex
CREATE INDEX "quoteItems_quoteId_idx" ON "quoteItems"("quoteId");

-- CreateIndex
CREATE INDEX "priceTables_programKey_effectiveFrom_idx" ON "priceTables"("programKey", "effectiveFrom");

-- CreateIndex
CREATE INDEX "notificationEvents_status_idx" ON "notificationEvents"("status");

-- CreateIndex
CREATE UNIQUE INDEX "notificationEvents_eventType_inquiryId_key" ON "notificationEvents"("eventType", "inquiryId");

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "inquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quoteItems" ADD CONSTRAINT "quoteItems_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificationEvents" ADD CONSTRAINT "notificationEvents_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "inquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificationEvents" ADD CONSTRAINT "notificationEvents_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
