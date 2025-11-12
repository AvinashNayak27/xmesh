import OpenAI from "openai";

/**
 * OpenAI Client Service
 * Handles OpenAI API interactions and tool calling
 */
export class OpenAIClientService {
  private client: OpenAI;

  constructor(apiKey?: string) {
    this.client = new OpenAI({
      apiKey: apiKey || process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Convert MCP tools to OpenAI function definitions
   */
  convertMCPToolsToOpenAI(mcpTools: Array<{
    name: string;
    description?: string;
    inputSchema?: {
      type: string;
      properties?: Record<string, any>;
      required?: string[];
    };
  }>) {
    return mcpTools.map((tool) => ({
      type: "function" as const,
      function: {
        name: tool.name,
        description: tool.description || `Tool: ${tool.name}`,
        parameters: tool.inputSchema || {
          type: "object",
          properties: {},
        },
      },
    }));
  }

  /**
   * Create a chat completion with tool support
   */
  async chatCompletion(
    messages: Array<{
      role: "user" | "assistant" | "system" | "tool";
      content: string | null;
      tool_call_id?: string;
      name?: string;
    }>,
    tools?: Array<{
      type: "function";
      function: {
        name: string;
        description: string;
        parameters: any;
      };
    }>,
    model: string = "gpt-4o",
    allowToolCalls: boolean = true,
    stream: boolean = false
  ) {
    // Only prevent tool calls if explicitly requested
    const toolChoice = allowToolCalls ? (tools ? "auto" : undefined) : "none";

    const response = await this.client.chat.completions.create({
      model,
      messages: messages as any,
      tools: tools,
      tool_choice: toolChoice,
      stream: stream,
    });

    return response;
  }

  /**
   * Process a message with MCP tools
   */
  async processWithMCPTools(
    userMessage: string,
    mcpTools: Array<{
      name: string;
      description?: string;
      inputSchema?: any;
    }>,
    systemPrompt?: string
  ) {
    const messages: Array<{
      role: "user" | "assistant" | "system";
      content: string;
    }> = [];

    if (systemPrompt) {
      messages.push({
        role: "system",
        content: systemPrompt,
      });
    }

    messages.push({
      role: "user",
      content: userMessage,
    });

    const openAITools = this.convertMCPToolsToOpenAI(mcpTools);

    const response = await this.chatCompletion(messages, openAITools);

    return response;
  }
}

