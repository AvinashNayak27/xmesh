"use client";

import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import QRCodeDisplay from "./QRCodeDisplay";

interface Message {
  role: "user" | "assistant";
  content: string;
  toolCalls?: any[];
  toolResults?: any[];
  iterations?: number;
  requestUrl?: string;
  sessionId?: string;
  showQuickResponse?: boolean;
}

export default function MCPChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [serverInfo, setServerInfo] = useState<any>(null);
  const [streamingMessage, setStreamingMessage] = useState<string>("");
  const [currentToolCalls, setCurrentToolCalls] = useState<any[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchServerInfo();
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingMessage]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const fetchServerInfo = async () => {
    try {
      const response = await fetch("/api/mcp?action=info&server=reclaim-protocol");
      const data = await response.json();
      if (data.success) {
        setServerInfo(data.data);
      }
    } catch (error) {
      console.error("Failed to fetch server info:", error);
    }
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMessage: Message = {
      role: "user",
      content: input,
    };

    const userInput = input;
    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);
    setStreamingMessage("");
    setCurrentToolCalls([]);

    try {
      // Build conversation history for context
      // Include both tool calls and tool results to maintain proper message flow
      const conversationHistory: any[] = [];
      messages.forEach((msg) => {
        conversationHistory.push({
          role: msg.role,
          content: msg.content,
          toolCalls: msg.toolCalls,
        });
        // If assistant message has tool calls, add tool results after it
        if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0 && msg.toolResults) {
          msg.toolResults.forEach((toolResult: any) => {
            conversationHistory.push({
              role: "tool",
              tool_call_id: toolResult.tool_call_id,
              name: toolResult.name,
              content: toolResult.content,
            });
          });
        }
      });

      const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
          body: JSON.stringify({
          message: userInput,
          server: "reclaim-protocol",
          conversationHistory: conversationHistory,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulatedContent = "";
      let finalToolCalls: any[] = [];
      let finalToolResults: any[] = [];
      let finalIterations = 0;

      if (!reader) {
        throw new Error("No response body");
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));

              switch (data.type) {
                case "content":
                  accumulatedContent += data.content;
                  setStreamingMessage(accumulatedContent);
                  break;

                case "tool_call":
                  setCurrentToolCalls(data.toolCalls || []);
                  finalToolCalls = [...finalToolCalls, ...(data.toolCalls || [])];
                  break;

                case "tool_executing":
                  // Tool is being executed, you could show a loading indicator here
                  break;

                case "complete":
                  // Final message received
                  // Extract requestUrl and sessionId from tool results
                  let requestUrl: string | undefined;
                  let sessionId: string | undefined;
                  
                  if (data.toolResults || finalToolResults) {
                    const allToolResults = data.toolResults || finalToolResults;
                    for (const result of allToolResults) {
                      try {
                        const content = typeof result.content === 'string' 
                          ? JSON.parse(result.content) 
                          : result.content;
                        
                        if (content.requestUrl) {
                          requestUrl = content.requestUrl;
                        }
                        if (content.sessionId) {
                          sessionId = content.sessionId;
                        }
                        // Also check in nested structures
                        if (content.data?.requestUrl) {
                          requestUrl = content.data.requestUrl;
                        }
                        if (content.data?.sessionId) {
                          sessionId = content.data.sessionId;
                        }
                      } catch (e) {
                        // Ignore parse errors
                      }
                    }
                  }
                  
                  const finalContent = data.message || accumulatedContent;
                  const assistantMessage: Message = {
                    role: "assistant",
                    content: finalContent,
                    toolCalls: data.toolCalls || finalToolCalls,
                    toolResults: data.toolResults || finalToolResults,
                    iterations: data.iterations || finalIterations,
                    requestUrl,
                    sessionId,
                    showQuickResponse: shouldShowQuickResponse(finalContent),
                  };
                  setMessages((prev) => [...prev, assistantMessage]);
                  setStreamingMessage("");
                  setCurrentToolCalls([]);
                  break;

                case "error":
                  throw new Error(data.error || "Unknown error");
              }
            } catch (e) {
              console.error("Error parsing SSE data:", e);
            }
          }
        }
      }
    } catch (error: any) {
      const errorMessage: Message = {
        role: "assistant",
        content: `Error: ${error.message}`,
      };
      setMessages((prev) => [...prev, errorMessage]);
      setStreamingMessage("");
      setCurrentToolCalls([]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Check if message should show quick response buttons
  const shouldShowQuickResponse = (content: string): boolean => {
    const lowerContent = content.toLowerCase();
    // Check for verification session generation question
    // Matches: "Would you like me to generate a verification session for this provider?"
    if ((lowerContent.includes("would you like") || lowerContent.includes("do you want")) && 
        (lowerContent.includes("generate") || lowerContent.includes("create")) &&
        (lowerContent.includes("verification session") || lowerContent.includes("session") || lowerContent.includes("provider"))) {
      return true;
    }
    // Check for active session question
    // Matches: "An active session already exists. Do you want me to create a new one?"
    if ((lowerContent.includes("active session") || lowerContent.includes("session already exists") || lowerContent.includes("session already")) && 
        (lowerContent.includes("create a new one") || lowerContent.includes("create new") || lowerContent.includes("new one") || lowerContent.includes("new session"))) {
      return true;
    }
    return false;
  };

  // Handle quick response button click
  const handleQuickResponse = async (response: "yes" | "no") => {
    if (loading) return;
    
    const userMessage: Message = {
      role: "user",
      content: response,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);
    setStreamingMessage("");
    setCurrentToolCalls([]);

    try {
      // Build conversation history for context
      const conversationHistory: any[] = [];
      messages.forEach((msg) => {
        conversationHistory.push({
          role: msg.role,
          content: msg.content,
          toolCalls: msg.toolCalls,
        });
        // If assistant message has tool calls, add tool results after it
        if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0 && msg.toolResults) {
          msg.toolResults.forEach((toolResult: any) => {
            conversationHistory.push({
              role: "tool",
              tool_call_id: toolResult.tool_call_id,
              name: toolResult.name,
              content: toolResult.content,
            });
          });
        }
      });

      const responseStream = await fetch("/api/chat/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: response,
          server: "reclaim-protocol",
          conversationHistory: conversationHistory,
        }),
      });

      if (!responseStream.ok) {
        throw new Error(`HTTP error! status: ${responseStream.status}`);
      }

      const reader = responseStream.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulatedContent = "";
      let finalToolCalls: any[] = [];
      let finalToolResults: any[] = [];
      let finalIterations = 0;

      if (!reader) {
        throw new Error("No response body");
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));

              switch (data.type) {
                case "content":
                  accumulatedContent += data.content;
                  setStreamingMessage(accumulatedContent);
                  break;

                case "tool_call":
                  setCurrentToolCalls(data.toolCalls || []);
                  finalToolCalls = [...finalToolCalls, ...(data.toolCalls || [])];
                  break;

                case "tool_executing":
                  break;

                case "complete":
                  let requestUrl: string | undefined;
                  let sessionId: string | undefined;
                  
                  if (data.toolResults || finalToolResults) {
                    const allToolResults = data.toolResults || finalToolResults;
                    for (const result of allToolResults) {
                      try {
                        const content = typeof result.content === 'string' 
                          ? JSON.parse(result.content) 
                          : result.content;
                        
                        if (content.requestUrl) {
                          requestUrl = content.requestUrl;
                        }
                        if (content.sessionId) {
                          sessionId = content.sessionId;
                        }
                        if (content.data?.requestUrl) {
                          requestUrl = content.data.requestUrl;
                        }
                        if (content.data?.sessionId) {
                          sessionId = content.data.sessionId;
                        }
                      } catch (e) {
                        // Ignore parse errors
                      }
                    }
                  }
                  
                  const assistantMessage: Message = {
                    role: "assistant",
                    content: data.message || accumulatedContent,
                    toolCalls: data.toolCalls || finalToolCalls,
                    toolResults: data.toolResults || finalToolResults,
                    iterations: data.iterations || finalIterations,
                    requestUrl,
                    sessionId,
                    showQuickResponse: shouldShowQuickResponse(data.message || accumulatedContent),
                  };
                  setMessages((prev) => [...prev, assistantMessage]);
                  setStreamingMessage("");
                  setCurrentToolCalls([]);
                  break;

                case "error":
                  throw new Error(data.error || "Unknown error");
              }
            } catch (e) {
              console.error("Error parsing SSE data:", e);
            }
          }
        }
      }
    } catch (error: any) {
      const errorMessage: Message = {
        role: "assistant",
        content: `Error: ${error.message}`,
      };
      setMessages((prev) => [...prev, errorMessage]);
      setStreamingMessage("");
      setCurrentToolCalls([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full max-w-4xl mx-auto">
      {/* Server Info Panel */}
      {serverInfo && (
        <div className="mb-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
          <h3 className="font-semibold text-blue-900 dark:text-blue-100 mb-2">
            Connected to: {serverInfo.name}
          </h3>
          <div className="text-sm text-blue-700 dark:text-blue-300">
            <p>
              <strong>Available Tools:</strong> {serverInfo.tools?.length || 0}
            </p>
            <p>
              <strong>Available Resources:</strong>{" "}
              {serverInfo.resources?.length || 0}
            </p>
          </div>
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto mb-4 space-y-4 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg">
        {messages.length === 0 && (
          <div className="text-center text-gray-500 dark:text-gray-400 py-8">
            <p className="text-lg font-medium mb-2">
              Welcome to xMesh
            </p>
            <p className="text-sm">
              Try asking: "Get GitHub username provider" or "List all providers"
            </p>
          </div>
        )}

        {messages.map((message, index) => (
          <div
            key={index}
            className={`flex ${
              message.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`max-w-[80%] rounded-lg p-3 ${
                message.role === "user"
                  ? "bg-blue-600 text-white"
                  : "bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-200 dark:border-gray-700"
              }`}
            >
              {message.role === "user" ? (
                <div className="whitespace-pre-wrap">{message.content}</div>
              ) : (
                <>
                  <div className="markdown-content">
                    <ReactMarkdown
                      components={{
                        img: ({ node, ...props }) => (
                          <img
                            {...props}
                            className="max-w-full h-auto rounded-lg my-2"
                            alt={props.alt || ""}
                          />
                        ),
                        ul: ({ node, ...props }) => (
                          <ul className="list-disc list-inside my-2 space-y-1" {...props} />
                        ),
                        ol: ({ node, ...props }) => (
                          <ol className="list-decimal list-inside my-2 space-y-1" {...props} />
                        ),
                        li: ({ node, ...props }) => (
                          <li className="ml-4" {...props} />
                        ),
                        p: ({ node, ...props }) => (
                          <p className="my-2 leading-relaxed" {...props} />
                        ),
                        h1: ({ node, ...props }) => (
                          <h1 className="text-2xl font-bold my-3" {...props} />
                        ),
                        h2: ({ node, ...props }) => (
                          <h2 className="text-xl font-bold my-2" {...props} />
                        ),
                        h3: ({ node, ...props }) => (
                          <h3 className="text-lg font-semibold my-2" {...props} />
                        ),
                        h4: ({ node, ...props }) => (
                          <h4 className="text-base font-semibold my-1" {...props} />
                        ),
                        strong: ({ node, ...props }) => (
                          <strong className="font-semibold" {...props} />
                        ),
                        em: ({ node, ...props }) => (
                          <em className="italic" {...props} />
                        ),
                        a: ({ node, ...props }) => (
                          <a
                            className="text-blue-600 dark:text-blue-400 hover:underline"
                            target="_blank"
                            rel="noopener noreferrer"
                            {...props}
                          />
                        ),
                        code: ({ node, inline, ...props }: any) =>
                          inline ? (
                            <code
                              className="bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded text-sm font-mono"
                              {...props}
                            />
                          ) : (
                            <code
                              className="block bg-gray-100 dark:bg-gray-700 p-2 rounded text-sm font-mono overflow-x-auto"
                              {...props}
                            />
                          ),
                        pre: ({ node, ...props }) => (
                          <pre className="bg-gray-100 dark:bg-gray-700 p-2 rounded text-sm font-mono overflow-x-auto my-2" {...props} />
                        ),
                        hr: ({ node, ...props }) => (
                          <hr className="my-4 border-gray-300 dark:border-gray-600" {...props} />
                        ),
                        blockquote: ({ node, ...props }) => (
                          <blockquote
                            className="border-l-4 border-gray-300 dark:border-gray-600 pl-4 italic my-2"
                            {...props}
                          />
                        ),
                      }}
                    >
                      {typeof message.content === 'string' ? message.content : String(message.content || '')}
                    </ReactMarkdown>
                    {message.requestUrl && (
                      <div className="mt-4">
                        <QRCodeDisplay url={message.requestUrl} alt="Verification QR Code" />
                      </div>
                    )}
                  </div>
                  {/* Quick Response Buttons */}
                  {message.showQuickResponse && !loading && (
                    <div className="mt-3 pt-3 border-t border-gray-300 dark:border-gray-600 flex gap-2">
                      <button
                        onClick={() => handleQuickResponse("yes")}
                        disabled={loading}
                        className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm font-medium"
                      >
                        Yes
                      </button>
                      <button
                        onClick={() => handleQuickResponse("no")}
                        disabled={loading}
                        className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm font-medium"
                      >
                        No
                      </button>
                    </div>
                  )}
                </>
              )}
              {message.toolCalls && message.toolCalls.length > 0 && (
                <div className="mt-2 pt-2 border-t border-gray-300 dark:border-gray-600">
                  <p className="text-xs font-semibold mb-1">
                    Tool Calls {message.iterations && message.iterations > 1 ? `(${message.iterations} iterations)` : ''}:
                  </p>
                  {message.toolCalls.map((toolCall, idx) => {
                    const toolCallFunction = 'function' in toolCall ? toolCall.function : null;
                    const toolName = toolCallFunction?.name || 'unknown';
                    return (
                      <div key={idx} className="text-xs opacity-80">
                        • {toolName}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Streaming message */}
        {streamingMessage && (
          <div className="flex justify-start">
            <div className="max-w-[80%] rounded-lg p-3 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-200 dark:border-gray-700">
              <div className="markdown-content">
                <ReactMarkdown
                  components={{
                    img: ({ node, ...props }) => (
                      <img
                        {...props}
                        className="max-w-full h-auto rounded-lg my-2"
                        alt={props.alt || ""}
                      />
                    ),
                    ul: ({ node, ...props }) => (
                      <ul className="list-disc list-inside my-2 space-y-1" {...props} />
                    ),
                    ol: ({ node, ...props }) => (
                      <ol className="list-decimal list-inside my-2 space-y-1" {...props} />
                    ),
                    li: ({ node, ...props }) => (
                      <li className="ml-4" {...props} />
                    ),
                    p: ({ node, ...props }) => (
                      <p className="my-2 leading-relaxed" {...props} />
                    ),
                    h1: ({ node, ...props }) => (
                      <h1 className="text-2xl font-bold my-3" {...props} />
                    ),
                    h2: ({ node, ...props }) => (
                      <h2 className="text-xl font-bold my-2" {...props} />
                    ),
                    h3: ({ node, ...props }) => (
                      <h3 className="text-lg font-semibold my-2" {...props} />
                    ),
                    h4: ({ node, ...props }) => (
                      <h4 className="text-base font-semibold my-1" {...props} />
                    ),
                    strong: ({ node, ...props }) => (
                      <strong className="font-semibold" {...props} />
                    ),
                    em: ({ node, ...props }) => (
                      <em className="italic" {...props} />
                    ),
                    a: ({ node, ...props }) => (
                      <a
                        className="text-blue-600 dark:text-blue-400 hover:underline"
                        target="_blank"
                        rel="noopener noreferrer"
                        {...props}
                      />
                    ),
                    code: ({ node, inline, ...props }: any) =>
                      inline ? (
                        <code
                          className="bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded text-sm font-mono"
                          {...props}
                        />
                      ) : (
                        <code
                          className="block bg-gray-100 dark:bg-gray-700 p-2 rounded text-sm font-mono overflow-x-auto"
                          {...props}
                        />
                      ),
                    pre: ({ node, ...props }) => (
                      <pre className="bg-gray-100 dark:bg-gray-700 p-2 rounded text-sm font-mono overflow-x-auto my-2" {...props} />
                    ),
                    hr: ({ node, ...props }) => (
                      <hr className="my-4 border-gray-300 dark:border-gray-600" {...props} />
                    ),
                    blockquote: ({ node, ...props }) => (
                      <blockquote
                        className="border-l-4 border-gray-300 dark:border-gray-600 pl-4 italic my-2"
                        {...props}
                      />
                    ),
                  }}
                >
                  {typeof streamingMessage === 'string' ? streamingMessage : String(streamingMessage || '')}
                </ReactMarkdown>
                <span className="animate-pulse inline-block ml-1">▊</span>
              </div>
              {currentToolCalls.length > 0 && (
                <div className="mt-2 pt-2 border-t border-gray-300 dark:border-gray-600">
                  <p className="text-xs font-semibold mb-1">Tool Calls:</p>
                  {currentToolCalls.map((toolCall, idx) => {
                    const toolCallFunction = 'function' in toolCall ? toolCall.function : null;
                    const toolName = toolCallFunction?.name || 'unknown';
                    return (
                      <div key={idx} className="text-xs opacity-80">
                        • {toolName} <span className="text-blue-500">(executing...)</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-white dark:bg-gray-800 rounded-lg p-3 border border-gray-200 dark:border-gray-700">
              <div className="flex space-x-2">
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0.2s" }}></div>
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0.4s" }}></div>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyPress={handleKeyPress}
          placeholder="Type your message..."
          disabled={loading}
          className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
        />
        <button
          onClick={handleSend}
          disabled={loading || !input.trim()}
          className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          Send
        </button>
      </div>
    </div>
  );
}

