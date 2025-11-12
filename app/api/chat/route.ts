import { NextRequest, NextResponse } from "next/server";
import { OpenAIClientService } from "@/lib/openai-client";
import { MCPClientService, defaultMCPConfig } from "@/lib/mcp-client";

// Singleton instances
let openAIService: OpenAIClientService | null = null;
let mcpService: MCPClientService | null = null;

function getOpenAIService() {
  if (!openAIService) {
    openAIService = new OpenAIClientService();
  }
  return openAIService;
}

function getMCPService() {
  if (!mcpService) {
    mcpService = new MCPClientService(defaultMCPConfig);
  }
  return mcpService;
}

/**
 * Helper to list tools from HTTP-based MCP server
 */
async function listToolsHTTP(server: string, baseUrl: string): Promise<any[]> {
  const response = await fetch(`${baseUrl}/api/mcp?action=tools&server=${server}`);
  const data = await response.json();
  return data.success ? data.data : [];
}

/**
 * Helper to call tool on HTTP-based MCP server
 */
async function callToolHTTP(
  server: string,
  toolName: string,
  args: Record<string, unknown>,
  baseUrl: string
): Promise<any> {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "call-tool",
      server,
      tool: toolName,
      arguments: args,
    }),
  });
  const data = await response.json();
  if (!data.success) {
    throw new Error(data.error || "Failed to call tool");
  }
  return data.data;
}

/**
 * POST /api/chat - Chat with OpenAI using MCP tools
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { message, server = "reclaim-protocol", model = "gpt-4o" } = body;

    if (!message) {
      return NextResponse.json(
        { success: false, error: "Message is required" },
        { status: 400 }
      );
    }

    // Check for OpenAI API key
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        {
          success: false,
          error: "OPENAI_API_KEY environment variable is not set",
        },
        { status: 500 }
      );
    }

    const mcpClient = getMCPService();
    const openAIClient = getOpenAIService();

    // Get base URL for HTTP requests
    const baseUrl = request.nextUrl.origin;

    // Get available tools from MCP server
    let mcpTools: any[];
    if (server === "reclaim-protocol") {
      // Use HTTP API for reclaim-protocol server
      mcpTools = await listToolsHTTP(server, baseUrl);
    } else {
      // Use stdio MCP client for other servers
      mcpTools = await mcpClient.listTools(server);
    }

    // Process message with OpenAI and MCP tools
    const systemPrompt = `You are a helpful assistant that helps users interact with the Reclaim Protocol MCP server for proof generation and verification.

Available tools:
1. get_provider_by_name - Find a provider by name (e.g., "GitHub UserName", "Gmail Account")
2. generate_session - Generate a proof request session for a provider ID. Returns a requestUrl (for QR code) and sessionId.
3. fetch_session_details - Check the status of a session by sessionId

WORKFLOW:
1. When user asks for a provider (e.g., "GitHub username provider"):
   - Use get_provider_by_name to find the provider
   - Return the provider ID and ask: "Would you like me to generate a verification session for this provider?"

2. When user confirms (says "yes", "generate", "create session", etc.):
   - Use generate_session with the providerId
   - The tool will return a requestUrl and sessionId
   - Inform the user that a QR code has been generated and they should scan it to complete verification
   - Tell them they can ask to check the session status after completing the verification

3. When user asks to check status (e.g., "check status", "is it done", "verify session"):
   - Use fetch_session_details with the sessionId from the previous generate_session call
   - Check the status field: "PROOF_SUBMITTED" or "MOBILE_SUBMITTED" means success

4. When user wants full proof:
   - Return the complete session details including all proof data

Always be helpful and guide users through the verification process step by step.`;

    const response = await openAIClient.processWithMCPTools(
      message,
      mcpTools,
      systemPrompt
    );

    // Handle response - processWithMCPTools returns non-streaming by default
    const responseData = response as any;
    let currentMessage = responseData.choices?.[0]?.message;
    const conversationHistory: Array<{
      role: "user" | "assistant" | "system" | "tool";
      content: string | null;
      tool_call_id?: string;
      name?: string;
      tool_calls?: any[];
    }> = [];

    // Add system prompt if it exists
    if (systemPrompt) {
      conversationHistory.push({
        role: "system",
        content: systemPrompt,
      });
    }

    // Add user message
    conversationHistory.push({
      role: "user",
      content: message,
    });

    // Maximum iterations to prevent infinite loops
    const maxIterations = 10;
    let iterations = 0;
    const allToolCalls: any[] = [];
    const allToolResults: any[] = [];

    // Chain tool calls until we get a final response
    while (iterations < maxIterations) {
      iterations++;

      // If current message has tool calls, execute them
      const toolCalls = currentMessage?.tool_calls || [];
      
      if (toolCalls.length === 0) {
        // No more tool calls, we have the final response
        break;
      }

      // Add assistant message with tool calls to history
      const assistantMsg: any = {
        role: "assistant",
        content: currentMessage?.content || null,
      };
      // Only include tool_calls if they exist and are not empty
      if (currentMessage?.tool_calls && currentMessage.tool_calls.length > 0) {
        assistantMsg.tool_calls = currentMessage.tool_calls;
      }
      conversationHistory.push(assistantMsg);

      // Execute all tool calls
      const toolResults: any[] = [];
      for (const toolCall of toolCalls) {
        try {
          // Handle both standard and custom tool call types
          const toolCallFunction = 'function' in toolCall ? toolCall.function : null;
          if (!toolCallFunction) continue;

          const toolName = toolCallFunction.name;
          const toolArgs = JSON.parse(toolCallFunction.arguments || "{}");

          console.log(`[Iteration ${iterations}] Calling tool: ${toolName} with args:`, toolArgs);
          // Call tool via HTTP for reclaim-protocol, or stdio for other servers
          let result: any;
          if (server === "reclaim-protocol") {
            result = await callToolHTTP(server, toolName, toolArgs, baseUrl);
          } else {
            result = await mcpClient.callTool(server, toolName, toolArgs);
          }
          console.log(`[Iteration ${iterations}] Tool result for ${toolName}:`, result);
          
          // Format the tool result properly
          let content: string;
          if (result.content) {
            // If result has content array (MCP format)
            if (Array.isArray(result.content)) {
              content = result.content.map((item: any) => {
                if (typeof item === 'string') return item;
                if (item.text) return item.text;
                return JSON.stringify(item);
              }).join('\n');
            } else if (typeof result.content === 'string') {
              content = result.content;
            } else {
              content = JSON.stringify(result.content);
            }
          } else {
            // Fallback to stringifying the whole result
            content = JSON.stringify(result, null, 2);
          }

          const toolResult = {
            tool_call_id: toolCall.id,
            role: "tool" as const,
            name: toolName,
            content: content,
          };

          toolResults.push(toolResult);
          allToolCalls.push(toolCall);
          allToolResults.push(toolResult);
        } catch (error: any) {
          console.error(`[Iteration ${iterations}] Error calling tool:`, error);
          const toolCallFunction = 'function' in toolCall ? toolCall.function : null;
          const toolName = toolCallFunction?.name || 'unknown';
          const toolResult = {
            tool_call_id: toolCall.id,
            role: "tool" as const,
            name: toolName,
            content: JSON.stringify({ error: error.message }),
          };
          toolResults.push(toolResult);
          allToolCalls.push(toolCall);
          allToolResults.push(toolResult);
        }
      }

      // Add tool results to conversation history
      conversationHistory.push(...toolResults);

      // Get follow-up response from OpenAI
      try {
        console.log(`[Iteration ${iterations}] Sending follow-up request with ${conversationHistory.length} messages`);
        const openAITools = openAIClient.convertMCPToolsToOpenAI(mcpTools);
        
        // Always allow tool calls - don't restrict them after getting results
        // The model should decide if more tools are needed
        const followUpResponse = await openAIClient.chatCompletion(
          conversationHistory as any,
          openAITools,
          model,
          true, // allowToolCalls = true - always allow
          false // stream = false
        );

        // Handle response - should be non-streaming ChatCompletion
        const responseData = followUpResponse as any;
        if (responseData.choices) {
          currentMessage = responseData.choices[0]?.message;
        } else {
          console.error("Unexpected response type in non-streaming context");
          break;
        }
        const hasToolCalls = currentMessage?.tool_calls && currentMessage.tool_calls.length > 0;
        const hasContent = currentMessage?.content && currentMessage.content.trim().length > 0;
        
        console.log(`[Iteration ${iterations}] Follow-up response:`, {
          hasContent: hasContent,
          hasToolCalls: hasToolCalls,
          contentPreview: currentMessage?.content?.substring(0, 150) || 'No content',
          toolCallsCount: currentMessage?.tool_calls?.length || 0,
          toolCallNames: currentMessage?.tool_calls?.map((tc: any) => {
            const func = 'function' in tc ? tc.function : null;
            return func?.name || 'unknown';
          }) || []
        });
        
        // PRIORITY: If response has tool calls, ALWAYS continue the loop (even if it also has content)
        // The model should be calling tools, not giving partial answers
        if (hasToolCalls) {
          console.log(`[Iteration ${iterations}] Response has ${currentMessage?.tool_calls?.length} tool call(s), continuing chain...`);
          continue;
        }

        // Check if the user's query requires more information
        // If we only got an address but user asked for orders, we need to continue
        const userQueryLower = message.toLowerCase();
        const needsOrders = userQueryLower.includes('order') && !userQueryLower.includes('address');
        const hasAddressData = allToolResults.some(tr => tr.name === 'get_saved_addresses_for_user');
        const hasOrdersData = allToolResults.some(tr => tr.name === 'get_orders_for_user');
        
        // If user asked for orders but we only have address, we need to call get_orders_for_user
        if (needsOrders && hasAddressData && !hasOrdersData && iterations < maxIterations - 1) {
          console.log(`[Iteration ${iterations}] User asked for orders but we only have address. Need to call get_orders_for_user`);
          // Don't break - let the next iteration handle it if model doesn't call it
          // For now, we'll break but log a warning
          console.warn(`[Iteration ${iterations}] WARNING: Should have called get_orders_for_user but model didn't`);
        }

        // If we have content and no tool calls, check if it's a complete answer
        if (hasContent && !hasToolCalls) {
          // If user asked for orders but we don't have order data, the answer is incomplete
          if (needsOrders && !hasOrdersData) {
            console.warn(`[Iteration ${iterations}] WARNING: User asked for orders but response doesn't have order data. May be incomplete.`);
            // Still break - the model should have called the tool, but we can't force it
          }
          console.log(`[Iteration ${iterations}] Final response received (has content, no tool calls)`);
          break;
        }

        // If no content and no tool calls, something went wrong
        if (!hasContent && !hasToolCalls) {
          console.warn(`[Iteration ${iterations}] No content and no tool calls, stopping`);
          break;
        }
      } catch (error: any) {
        console.error(`[Iteration ${iterations}] Error generating follow-up response:`, error);
        // Fall back to showing tool results if follow-up fails
        currentMessage = {
          role: "assistant",
          content: `I've retrieved the information. Here are the results:\n\n${toolResults.map(r => `**${r.name}**: ${r.content}`).join('\n\n')}`,
        } as any;
        break;
      }
    }

    // Final response
    let finalResponse = currentMessage;
    
    // Ensure we have content
    if (!finalResponse?.content) {
      console.warn('Final response has no content, using tool results');
      finalResponse = {
        role: "assistant",
        content: `I've completed the requested operations. Here are the results:\n\n${allToolResults.map(r => `**${r.name}**: ${r.content}`).join('\n\n')}`,
      } as any;
    }

    if (iterations >= maxIterations) {
      console.warn(`Reached maximum iterations (${maxIterations}), stopping tool call chain`);
    }

    return NextResponse.json({
      success: true,
      data: {
        message: finalResponse?.content || "No response generated",
        toolCalls: allToolCalls.length > 0 ? allToolCalls : undefined,
        toolResults: allToolResults.length > 0 ? allToolResults : undefined,
        iterations: iterations,
      },
    });
  } catch (error: any) {
    console.error("Chat API Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to process chat message",
      },
      { status: 500 }
    );
  }
}

