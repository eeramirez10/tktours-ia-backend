import OpenAI from "openai";

export class AssistantClient {
  readonly client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({ apiKey });
  }

  async runAssistant(params: {
    assistantId: string;
    input: string;
  }): Promise<string> {
    const thread = await this.client.beta.threads.create();

    await this.client.beta.threads.messages.create(thread.id, {
      role: "user",
      content: params.input,
    });

    const completedRun = await this.client.beta.threads.runs.createAndPoll(thread.id, {
      assistant_id: params.assistantId,
      // We execute tools in our backend (ToolRouter) from assistant JSON output.
      // Disable native Assistant tool-calling lifecycle to avoid `requires_action`.
      tool_choice: "none",
    });

    if (completedRun.status !== "completed") {
      const lastError =
        completedRun.last_error?.message ??
        completedRun.incomplete_details?.reason ??
        "Unknown assistant run error";

      throw new Error(
        `Assistant run finished with status: ${completedRun.status}. ${lastError}`,
      );
    }

    const messages = await this.client.beta.threads.messages.list(thread.id, {
      order: "desc",
      limit: 20,
    });

    const assistantMessage = messages.data.find((message) => message.role === "assistant");
    if (!assistantMessage) {
      return "";
    }

    for (const content of assistantMessage.content) {
      if (content.type === "text") {
        return content.text.value;
      }
    }

    return "";
  }
}
