import { NextRequest, NextResponse } from "next/server";
import { MCPClientService, defaultMCPConfig } from "@/lib/mcp-client";

// Singleton instance of MCP client service
let mcpService: MCPClientService | null = null;

function getMCPService() {
  if (!mcpService) {
    mcpService = new MCPClientService(defaultMCPConfig);
  }
  return mcpService;
}

/**
 * Proxy request to Reclaim Protocol server
 */
async function proxyToReclaimServer(
  request: NextRequest,
  action?: string | null,
  method: "GET" | "POST" = "GET",
  body?: any
): Promise<NextResponse> {
  const baseUrl = request.nextUrl.origin;
  const serverUrl = new URL("/api/server", baseUrl);
  
  if (action && method === "GET") {
    serverUrl.searchParams.set("action", action);
  }

  const options: RequestInit = {
    method,
    headers: {
      "Content-Type": "application/json",
    },
  };

  // Forward x402 payment header if present
  const x402PaymentHeader = request.headers.get("x-payment");
  if (x402PaymentHeader) {
    (options.headers as Record<string, string>)["x-payment"] = x402PaymentHeader;
  }

  if (method === "POST" && body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(serverUrl.toString(), options);
  
  // Handle 402 Payment Required responses
  if (response.status === 402) {
    const paymentData = await response.json();
    return NextResponse.json(
      {
        success: false,
        error: "Payment Required",
        paymentRequired: true,
        payment: paymentData.payment || {
          recipient: response.headers.get("X-Payment-Recipient"),
          amount: response.headers.get("X-Payment-Amount"),
          currency: response.headers.get("X-Payment-Currency"),
          network: response.headers.get("X-Payment-Network"),
        },
      },
      { status: 402 }
    );
  }
  
  const data = await response.json();
  
  // Convert server response to MCP format
  if (method === "GET" && action === "tools") {
    return NextResponse.json({ success: true, data: data.tools || [] });
  } else if (method === "GET" && action === "info") {
    return NextResponse.json({ success: true, data });
  } else if (method === "POST") {
    // Convert tool result to MCP format
    if (data.content) {
      return NextResponse.json({
        success: true,
        data: {
          content: data.content,
        },
      });
    }
    return NextResponse.json({ success: true, data });
  }
  
  return NextResponse.json({ success: true, data });
}

/**
 * GET /api/mcp - Get server information
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const serverName = searchParams.get("server") || "reclaim-protocol";
    const action = searchParams.get("action");

    // Handle Reclaim Protocol server via HTTP
    if (serverName === "reclaim-protocol") {
      return await proxyToReclaimServer(request, action, "GET");
    }

    // Handle other servers via MCP client service
    const service = getMCPService();

    switch (action) {
      case "info":
        const info = await service.getServerInfo(serverName);
        return NextResponse.json({ success: true, data: info });

      case "tools":
        const tools = await service.listTools(serverName);
        return NextResponse.json({ success: true, data: tools });

      case "resources":
        const resources = await service.listResources(serverName);
        return NextResponse.json({ success: true, data: resources });

      default:
        const serverInfo = await service.getServerInfo(serverName);
        return NextResponse.json({ success: true, data: serverInfo });
    }
  } catch (error: any) {
    console.error("MCP API Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to connect to MCP server",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/mcp - Execute MCP operations
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, server = "reclaim-protocol", tool, arguments: args, resource } = body;

    // Handle Reclaim Protocol server via HTTP
    if (server === "reclaim-protocol") {
      if (action === "call-tool") {
        if (!tool) {
          return NextResponse.json(
            { success: false, error: "Tool name is required" },
            { status: 400 }
          );
        }
        return await proxyToReclaimServer(request, null, "POST", {
          tool,
          arguments: args || {},
        });
      }
      return NextResponse.json(
        { success: false, error: "Invalid action for reclaim-protocol server" },
        { status: 400 }
      );
    }

    // Handle other servers via MCP client service
    const service = getMCPService();

    switch (action) {
      case "call-tool":
        if (!tool) {
          return NextResponse.json(
            { success: false, error: "Tool name is required" },
            { status: 400 }
          );
        }
        const toolResult = await service.callTool(server, tool, args || {});
        return NextResponse.json({ success: true, data: toolResult });

      case "read-resource":
        if (!resource) {
          return NextResponse.json(
            { success: false, error: "Resource URI is required" },
            { status: 400 }
          );
        }
        const resourceResult = await service.readResource(server, resource);
        return NextResponse.json({ success: true, data: resourceResult });

      default:
        return NextResponse.json(
          { success: false, error: "Invalid action" },
          { status: 400 }
        );
    }
  } catch (error: any) {
    console.error("MCP API Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to execute MCP operation",
      },
      { status: 500 }
    );
  }
}

