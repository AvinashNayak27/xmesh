import { NextRequest } from "next/server";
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
 * POST /api/chat/stream - Stream chat with OpenAI using MCP tools
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { message, server = "reclaim-protocol", model = "gpt-4o", conversationHistory = [] } = body;

    if (!message) {
      return new Response(
        JSON.stringify({ success: false, error: "Message is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Check for OpenAI API key
    if (!process.env.OPENAI_API_KEY) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "OPENAI_API_KEY environment variable is not set",
        }),
        { status: 500, headers: { "Content-Type": "application/json" } }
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
   - Show the extracted parameters and ask: "Would you like to see the full proof details?"

4. When user wants full proof:
   - Return the complete session details including all proof data

Always be helpful and guide users through the verification process step by step.`;

    // Build conversation history from previous messages
    const messages: Array<{
      role: "user" | "assistant" | "system" | "tool";
      content: string | null;
      tool_call_id?: string;
      name?: string;
      tool_calls?: any[];
    }> = [];

    // Add system prompt
    messages.push({
      role: "system",
      content: systemPrompt,
    });

    // Add conversation history if provided
    // IMPORTANT: If assistant message has tool_calls, we must also have tool results for all of them
    if (conversationHistory && conversationHistory.length > 0) {
      let lastAssistantMessage: any = null;
      
      conversationHistory.forEach((msg: any, index: number) => {
        if (msg.role === "user") {
          messages.push({
            role: "user",
            content: msg.content,
          });
          lastAssistantMessage = null; // Reset when we see a user message
        } else if (msg.role === "assistant") {
          // Check if next messages contain tool results for this assistant's tool calls
          const assistantMsg: any = {
            role: "assistant",
            content: msg.content || null,
          };
          
          // Only include tool_calls if they exist, are not empty, AND we have corresponding tool results
          if (msg.toolCalls && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
            // Check if the next message(s) contain tool results
            const toolCallIds = msg.toolCalls.map((tc: any) => tc.id || ('function' in tc ? tc.function?.name : null));
            const nextMessages = conversationHistory.slice(index + 1);
            const hasToolResults = nextMessages.some((nextMsg: any) => 
              nextMsg.role === "tool" && toolCallIds.includes(nextMsg.tool_call_id)
            );
            
            // Only include tool_calls if we have tool results (or if it's the last message, we'll handle it)
            if (hasToolResults || index === conversationHistory.length - 1) {
              assistantMsg.tool_calls = msg.toolCalls;
            } else {
              // Don't include tool_calls if we don't have results - OpenAI will reject it
              console.warn(`Skipping tool_calls for assistant message at index ${index} - no tool results found`);
            }
          }
          
          messages.push(assistantMsg);
          lastAssistantMessage = assistantMsg;
        } else if (msg.role === "tool") {
          // Add tool messages - these are responses to tool calls
          messages.push({
            role: "tool",
            tool_call_id: msg.tool_call_id || msg.toolCallId,
            name: msg.name,
            content: msg.content || msg.text || JSON.stringify(msg),
          });
        }
      });
    }

    // Add current user message
    messages.push({
      role: "user",
      content: message,
    });

    // Maximum iterations to prevent infinite loops
    const maxIterations = 10;
    let iterations = 0;
    const allToolCalls: any[] = [];
    const allToolResults: any[] = [];

    // Create a readable stream
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          let currentMessage: any = null;

          // Chain tool calls until we get a final response
          while (iterations < maxIterations) {
            iterations++;

            // Get response from OpenAI
            const openAITools = openAIClient.convertMCPToolsToOpenAI(mcpTools);
            
            // Don't stream during tool call iterations, only stream the final response
            const shouldStream = false; // We'll handle streaming manually for final response
            
            const response = await openAIClient.chatCompletion(
              messages as any,
              openAITools,
              model,
              true, // allowToolCalls
              shouldStream
            );

            // Get the message from response
            currentMessage = (response as any).choices?.[0]?.message;

            // If current message has tool calls, execute them
            const toolCalls = currentMessage?.tool_calls || [];

            if (toolCalls.length === 0) {
              // No more tool calls, stream the final response
              if (currentMessage?.content) {
                // Stream the final content character by character for better UX
                const finalContent = currentMessage.content;
                for (let i = 0; i < finalContent.length; i++) {
                  controller.enqueue(
                    encoder.encode(
                      `data: ${JSON.stringify({
                        type: "content",
                        content: finalContent[i],
                      })}\n\n`
                    )
                  );
                  // Small delay for smoother streaming effect
                  await new Promise(resolve => setTimeout(resolve, 10));
                }
                
                // Send completion message
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({
                      type: "complete",
                      message: finalContent,
                      toolCalls: allToolCalls,
                      toolResults: allToolResults,
                      iterations: iterations,
                    })}\n\n`
                  )
                );
              }
              break;
            }

            // Send tool call notification
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "tool_call",
                  toolCalls: toolCalls,
                  iteration: iterations,
                })}\n\n`
              )
            );

            // Add assistant message with tool calls to history
            // IMPORTANT: Only add if we have tool calls - OpenAI requires tool responses after
            const assistantMsg: any = {
              role: "assistant",
              content: currentMessage?.content || null,
            };
            // Only include tool_calls if they exist and are not empty
            if (currentMessage?.tool_calls && currentMessage.tool_calls.length > 0) {
              assistantMsg.tool_calls = currentMessage.tool_calls;
              messages.push(assistantMsg);
            } else {
              // If no tool calls, just add the assistant message without tool_calls
              messages.push(assistantMsg);
            }

            // Execute all tool calls - MUST execute all of them before next OpenAI call
            // CRITICAL: Every tool_call_id in the assistant message MUST have a corresponding tool result
            const toolResults: any[] = [];
            for (const toolCall of toolCalls) {
              let toolResult: any;
              
              try {
                const toolCallFunction = "function" in toolCall ? toolCall.function : null;
                
                // If tool call is invalid, still create an error result
                if (!toolCallFunction) {
                  toolResult = {
                    tool_call_id: toolCall.id,
                    role: "tool" as const,
                    name: "unknown",
                    content: JSON.stringify({ error: "Invalid tool call: missing function" }),
                  };
                  toolResults.push(toolResult);
                  allToolCalls.push(toolCall);
                  allToolResults.push(toolResult);
                  messages.push(toolResult);
                  continue;
                }

                const toolName = toolCallFunction.name;
                const toolArgs = JSON.parse(toolCallFunction.arguments || "{}");

                // Send tool execution start
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({
                      type: "tool_executing",
                      toolName: toolName,
                    })}\n\n`
                  )
                );

                // Call tool via HTTP for reclaim-protocol, or stdio for other servers
                let result: any;
                if (server === "reclaim-protocol") {
                  result = await callToolHTTP(server, toolName, toolArgs, baseUrl);
                } else {
                  result = await mcpClient.callTool(server, toolName, toolArgs);
                }

                // Format the tool result
                let content: string;
                if (result.content) {
                  if (Array.isArray(result.content)) {
                    content = result.content
                      .map((item: any) => {
                        if (typeof item === "string") return item;
                        if (item.text) return item.text;
                        return JSON.stringify(item);
                      })
                      .join("\n");
                  } else if (typeof result.content === "string") {
                    content = result.content;
                  } else {
                    content = JSON.stringify(result.content);
                  }
                } else {
                  content = JSON.stringify(result, null, 2);
                }

                toolResult = {
                  tool_call_id: toolCall.id,
                  role: "tool" as const,
                  name: toolName,
                  content: content,
                };
              } catch (error: any) {
                // Always create a tool result, even on error
                const toolCallFunction = "function" in toolCall ? toolCall.function : null;
                const toolName = toolCallFunction?.name || "unknown";
                toolResult = {
                  tool_call_id: toolCall.id,
                  role: "tool" as const,
                  name: toolName,
                  content: JSON.stringify({ error: error.message }),
                };
              }

              // Ensure we always add the tool result
              toolResults.push(toolResult);
              allToolCalls.push(toolCall);
              allToolResults.push(toolResult);
              messages.push(toolResult);
            }
            // Verify all tool calls have responses
            const toolCallIds = toolCalls.map((tc: any) => tc.id);
            const toolResultIds = toolResults.map((tr: any) => tr.tool_call_id);
            const missingIds = toolCallIds.filter((id: string) => !toolResultIds.includes(id));
            
            if (missingIds.length > 0) {
              console.error(`[Iteration ${iterations}] CRITICAL: Missing tool results for IDs:`, missingIds);
              // Add error responses for any missing tool calls
              for (const missingId of missingIds) {
                const toolCall = toolCalls.find((tc: any) => tc.id === missingId);
                const errorResult = {
                  tool_call_id: missingId,
                  role: "tool" as const,
                  name: toolCall ? ('function' in toolCall ? toolCall.function?.name : 'unknown') : 'unknown',
                  content: JSON.stringify({ error: "Tool result was not generated" }),
                };
                messages.push(errorResult);
                toolResults.push(errorResult);
              }
            }

            // If no more tool calls after executing, continue to get final response
            // The next iteration will generate the final streaming response
          }

          controller.close();
        } catch (error: any) {
          console.error("Stream error:", error);
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: "error",
                error: error.message || "Failed to process chat message",
              })}\n\n`
            )
          );
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error: any) {
    console.error("Chat Stream API Error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message || "Failed to process chat message",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

