import "dotenv/config";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import OpenAI from "openai";
import { assistantFunctionTools } from "../integrations/openai/assistant.tools";

type SyncMetadata = {
  app: string;
  assistant_key: string;
  sync_hash: string;
  instructions_hash: string;
  tools_hash: string;
};

type AssistantRecord = {
  assistantId: string;
  assistantName: string;
  model: string;
  generatedAt: string;
  instructionsPath: string;
  instructionsHash: string;
  toolsHash: string;
  toolNames: string[];
  metadata: SyncMetadata;
};

class AssistantSyncService {
  private readonly rootDir = process.cwd();
  private readonly envPath = path.resolve(this.rootDir, ".env");
  private readonly instructionsPath = path.resolve(
    this.rootDir,
    "src/integrations/openai/assistant.instructions.md",
  );
  private readonly recordPath = path.resolve(
    this.rootDir,
    "src/integrations/openai/assistant.sync.json",
  );
  private readonly assistantName =
    process.env.OPENAI_ASSISTANT_NAME?.trim() || "TKTours WhatsApp Concierge";
  private readonly model = process.env.OPENAI_ASSISTANT_MODEL?.trim() || "gpt-4.1-mini";

  private readonly metadataBase = {
    app: "tktours-backend",
    assistant_key: "whatsapp_concierge",
  };

  private readonly client: OpenAI;

  constructor() {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required to sync the assistant");
    }
    this.client = new OpenAI({ apiKey });
  }

  async run(): Promise<void> {
    const instructions = await this.readInstructions();
    const instructionsHash = this.sha256(instructions);
    const toolsHash = this.sha256(JSON.stringify(assistantFunctionTools));
    const syncHash = this.sha256(
      JSON.stringify({
        instructionsHash,
        toolsHash,
        assistantName: this.assistantName,
        model: this.model,
      }),
    );

    const metadata: SyncMetadata = {
      ...this.metadataBase,
      sync_hash: syncHash,
      instructions_hash: instructionsHash,
      tools_hash: toolsHash,
    };

    const envAssistantId = process.env.OPENAI_ASSISTANT_ID?.trim();
    const existing = await this.resolveAssistant(envAssistantId);

    const syncedAssistant = existing
      ? await this.updateAssistant(existing.id, instructions, metadata)
      : await this.createAssistant(instructions, metadata);

    await this.upsertEnvValue("OPENAI_ASSISTANT_ID", syncedAssistant.id);

    const record: AssistantRecord = {
      assistantId: syncedAssistant.id,
      assistantName: this.assistantName,
      model: this.model,
      generatedAt: new Date().toISOString(),
      instructionsPath: "src/integrations/openai/assistant.instructions.md",
      instructionsHash,
      toolsHash,
      toolNames: assistantFunctionTools.map((item) => item.function.name),
      metadata,
    };

    await fs.writeFile(this.recordPath, `${JSON.stringify(record, null, 2)}\n`, "utf8");

    console.log("[assistant-sync] synchronized", {
      assistantId: syncedAssistant.id,
      assistantName: this.assistantName,
      model: this.model,
      reused: Boolean(existing),
      instructionsHash,
      toolsHash,
      envUpdated: true,
    });
  }

  private async readInstructions(): Promise<string> {
    return fs.readFile(this.instructionsPath, "utf8");
  }

  private sha256(value: string): string {
    return crypto.createHash("sha256").update(value).digest("hex");
  }

  private async resolveAssistant(assistantId?: string) {
    if (assistantId) {
      const byId = await this.tryGetById(assistantId);
      if (byId) {
        return byId;
      }
    }

    return this.findExistingByMetadataOrName();
  }

  private async tryGetById(assistantId: string) {
    try {
      return await this.client.beta.assistants.retrieve(assistantId);
    } catch (error) {
      const status = this.getStatusCode(error);
      if (status === 404) {
        console.warn(
          `[assistant-sync] OPENAI_ASSISTANT_ID=${assistantId} not found, searching reusable assistant`,
        );
        return null;
      }
      throw error;
    }
  }

  private async findExistingByMetadataOrName() {
    let after: string | undefined;

    while (true) {
      const page = await this.client.beta.assistants.list({
        limit: 100,
        order: "desc",
        after,
      });

      const byMetadata = page.data.find(
        (assistant) =>
          assistant.metadata?.app === this.metadataBase.app &&
          assistant.metadata?.assistant_key === this.metadataBase.assistant_key,
      );

      if (byMetadata) {
        return byMetadata;
      }

      const byName = page.data.find((assistant) => assistant.name === this.assistantName);
      if (byName) {
        return byName;
      }

      const lastAssistantId = page.data.at(-1)?.id;
      if (!page.has_more || !lastAssistantId) {
        return null;
      }

      after = lastAssistantId;
    }
  }

  private async createAssistant(instructions: string, metadata: SyncMetadata) {
    console.log("[assistant-sync] creating assistant");
    return this.client.beta.assistants.create({
      name: this.assistantName,
      model: this.model,
      instructions,
      tools: assistantFunctionTools,
      metadata,
    });
  }

  private async updateAssistant(
    assistantId: string,
    instructions: string,
    metadata: SyncMetadata,
  ) {
    console.log("[assistant-sync] updating assistant", { assistantId });
    return this.client.beta.assistants.update(assistantId, {
      name: this.assistantName,
      model: this.model,
      instructions,
      tools: assistantFunctionTools,
      metadata,
    });
  }

  private async upsertEnvValue(key: string, value: string): Promise<void> {
    let envContent = "";
    try {
      envContent = await fs.readFile(this.envPath, "utf8");
    } catch {
      envContent = "";
    }

    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escapedKey}=.*$`, "m");
    const nextLine = `${key}=${value}`;

    let nextContent: string;
    if (pattern.test(envContent)) {
      nextContent = envContent.replace(pattern, nextLine);
    } else {
      const suffix = envContent.endsWith("\n") || envContent.length === 0 ? "" : "\n";
      nextContent = `${envContent}${suffix}${nextLine}\n`;
    }

    await fs.writeFile(this.envPath, nextContent, "utf8");
  }

  private getStatusCode(error: unknown): number | undefined {
    if (typeof error !== "object" || error === null) {
      return undefined;
    }

    const maybeStatus = (error as { status?: unknown }).status;
    return typeof maybeStatus === "number" ? maybeStatus : undefined;
  }
}

async function main() {
  const service = new AssistantSyncService();
  await service.run();
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error("[assistant-sync] failed", { message });
  process.exit(1);
});
