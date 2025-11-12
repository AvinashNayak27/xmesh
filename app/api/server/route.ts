import { NextRequest, NextResponse } from "next/server";

interface Provider {
  providerId: string;
  name: string;
  description: string;
  logoUrl: string;
  isVerified: boolean;
  overseerUid: string | null;
  overseerNote: string | null;
}

interface ProvidersResponse {
  message: string;
  providers: Provider[];
}

/**
 * Fetch verified providers from Reclaim Protocol API
 */
async function fetchProviders(): Promise<Provider[]> {
  try {
    const response = await fetch("https://api.reclaimprotocol.org/api/providers/verified");
    if (!response.ok) {
      throw new Error(`Failed to fetch providers: ${response.statusText}`);
    }
    const data: ProvidersResponse = await response.json();
    return data.providers || [];
  } catch (error: any) {
    console.error("Error fetching providers:", error);
    throw new Error(`Failed to fetch providers: ${error.message}`);
  }
}

/**
 * Find provider by name (case-insensitive partial match)
 */
function findProviderByName(providers: Provider[], name: string): Provider | null {
  const searchName = name.toLowerCase().trim();
  return (
    providers.find(
      (p) =>
        p.name.toLowerCase().includes(searchName) ||
        searchName.includes(p.name.toLowerCase())
    ) || null
  );
}

/**
 * GET /api/server - MCP server info and tools
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action");

    switch (action) {
      case "info":
        return NextResponse.json({
          name: "reclaim-protocol",
          version: "1.0.0",
          description: "Reclaim Protocol MCP Server",
          tools: [
            {
              name: "list_providers",
              description: "List all verified providers from Reclaim Protocol",
            },
            {
              name: "get_provider_by_name",
              description: "Get provider information by name (e.g., 'GitHub UserName')",
            },
            {
              name: "generate_session",
              description: "Generate a proof request session for a provider ID",
            },
            {
              name: "fetch_session_details",
              description: "Fetch session details by session ID",
            }
          ],
        });

      case "tools":
        return NextResponse.json({
          tools: [
            {
              name: "list_providers",
              description: "List all verified providers from Reclaim Protocol API",
              inputSchema: {
                type: "object",
                properties: {},
              },
            },
            {
              name: "get_provider_by_name",
              description:
                "Get provider information by searching for a provider name. Use this when user asks for a specific provider like 'GitHub username provider' or 'Gmail account'.",
              inputSchema: {
                type: "object",
                properties: {
                  name: {
                    type: "string",
                    description: "The name of the provider to search for (e.g., 'GitHub UserName', 'Gmail Account')",
                  },
                },
                required: ["name"],
              },
            },
            {
              name: "generate_session",
              description:
                "Generate a proof request session for a provider. This creates a session that the user can complete to generate a proof. Returns a requestUrl (for QR code) and sessionId.",
              inputSchema: {
                type: "object",
                properties: {
                  providerId: {
                    type: "string",
                    description: "The provider ID to generate a session for",
                  },
                },
                required: ["providerId"],
              },
            },
            {
              name: "fetch_session_details",
              description:
                "Fetch the details of a session by its sessionId. Use this to check the status of a proof generation session.",
              inputSchema: {
                type: "object",
                properties: {
                  sessionId: {
                    type: "string",
                    description: "The session ID to fetch details for",
                  },
                },
                required: ["sessionId"],
              },
            }
          ],
        });

      default:
        return NextResponse.json({
          name: "reclaim-protocol",
          version: "1.0.0",
          description: "Reclaim Protocol MCP Server",
        });
    }
  } catch (error: any) {
    console.error("MCP Server Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to process request",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/server - Execute MCP tools
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { tool, arguments: args } = body;

    if (!tool) {
      return NextResponse.json(
        { success: false, error: "Tool name is required" },
        { status: 400 }
      );
    }

    // Fetch providers once for all tools
    const providers = await fetchProviders();

    switch (tool) {
      case "list_providers":
        return NextResponse.json({
          success: true,
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  message: "Verified providers fetched successfully",
                  providers: providers.map((p) => ({
                    providerId: p.providerId,
                    name: p.name,
                    description: p.description,
                    logoUrl: p.logoUrl,
                    isVerified: p.isVerified,
                  })),
                },
                null,
                2
              ),
            },
          ],
        });

      case "get_provider_by_name": {
        const providerName = args?.name;
        if (!providerName) {
          return NextResponse.json(
            {
              success: false,
              error: "Provider name is required",
            },
            { status: 400 }
          );
        }

        const provider = findProviderByName(providers, providerName);
        if (!provider) {
          return NextResponse.json({
            success: true,
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    error: `Provider '${providerName}' not found`,
                    availableProviders: providers.map((p) => p.name),
                  },
                  null,
                  2
                ),
              },
            ],
          });
        }

        return NextResponse.json({
          success: true,
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  providerId: provider.providerId,
                  name: provider.name,
                  description: provider.description,
                  logoUrl: provider.logoUrl,
                  isVerified: provider.isVerified,
                },
                null,
                2
              ),
            },
          ],
        });
      }

      case "generate_session": {
        const providerId = args?.providerId;
        if (!providerId) {
          return NextResponse.json(
            {
              success: false,
              error: "Provider ID is required",
            },
            { status: 400 }
          );
        }

        try {
          // Call the new /api/reclaim/generate endpoint
          const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 
            (request.headers.get('host') ? `http://${request.headers.get('host')}` : 'http://localhost:3000');
          
          // Forward x402 payment header if present
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
          };
          
          const x402PaymentHeader = request.headers.get('x-payment');
          if (x402PaymentHeader) {
            headers['x-payment'] = x402PaymentHeader;
          }
          
          const generateResponse = await fetch(`${baseUrl}/api/reclaim/generate`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ providerId }),
          });

          const generateData = await generateResponse.json();

          if (!generateData.success) {
            return NextResponse.json(
              {
                success: false,
                error: generateData.error || "Failed to generate session",
              },
              { status: generateResponse.status }
            );
          }

          return NextResponse.json({
            success: true,
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    sessionId: generateData.sessionId,
                    requestUrl: generateData.requestUrl,
                    providerId: generateData.providerId,
                    message: "Session generated successfully. Use the requestUrl to generate a QR code for the user to scan.",
                  },
                  null,
                  2
                ),
              },
            ],
          });
        } catch (error: any) {
          console.error("Error generating session:", error);
          return NextResponse.json(
            {
              success: false,
              error: error.message || "Failed to generate session",
            },
            { status: 500 }
          );
        }
      }

      case "fetch_session_details": {
        const sessionId = args?.sessionId;
        if (!sessionId) {
          return NextResponse.json(
            {
              success: false,
              error: "Session ID is required",
            },
            { status: 400 }
          );
        }

        try {
          const response = await fetch(
            `https://api.reclaimprotocol.org/api/sdk/session/${sessionId}`
          );

          if (!response.ok) {
            throw new Error(`Failed to fetch session: ${response.statusText}`);
          }

          const data = await response.json();

          return NextResponse.json({
            success: true,
            content: [
              {
                type: "text",
                text: JSON.stringify(data, null, 2),
              },
            ],
          });
        } catch (error: any) {
          console.error("Error fetching session details:", error);
          return NextResponse.json(
            {
              success: false,
              error: error.message || "Failed to fetch session details",
            },
            { status: 500 }
          );
        }
      }

      default:
        return NextResponse.json(
          {
            success: false,
            error: `Unknown tool: ${tool}`,
          },
          { status: 400 }
        );
    }
  } catch (error: any) {
    console.error("MCP Server Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to execute tool",
      },
      { status: 500 }
    );
  }
}

