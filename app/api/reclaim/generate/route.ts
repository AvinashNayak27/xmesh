import { NextRequest, NextResponse } from "next/server";
import { ReclaimProofRequest } from "@reclaimprotocol/js-sdk";
import { x402PaymentMiddleware } from "@/lib/x402-middleware";

/**
 * POST /api/reclaim/generate - Generate a proof request session
 * Returns the request URL for generating a QR code
 * Requires x402 payment of 0.01 USDC on Solana
 */
export async function POST(request: NextRequest) {
  return x402PaymentMiddleware(request, async (req: NextRequest) => {
    try {
      const body = await req.json();
      const { providerId } = body;

    console.log("providerId", providerId);

    if (!providerId) {
      return NextResponse.json(
        {
          success: false,
          error: "Provider ID is required",
        },
        { status: 400 }
      );
    }

    // Check for required environment variables
    if (!process.env.RECLAIM_APP_ID || !process.env.RECLAIM_APP_SECRET) {
      return NextResponse.json(
        {
          success: false,
          error: "RECLAIM_APP_ID and RECLAIM_APP_SECRET must be set in environment variables",
        },
        { status: 500 }
      );
    }

    // Initialize Reclaim Proof Request
    const reclaimProofRequest = await ReclaimProofRequest.init(
      process.env.RECLAIM_APP_ID,
      process.env.RECLAIM_APP_SECRET,
      providerId
    );

    // Get request URL
    const requestUrl = await reclaimProofRequest.getRequestUrl();

    // Extract session ID from the request URL or config
    // The requestUrl might be a reclaim:// URL, so we'll try to parse it or extract from config
    let sessionId: string | null = null;
    
    // Try to extract from URL (handle both http and reclaim protocols)
    try {
      // Replace reclaim:// with https:// temporarily for parsing
      const parseableUrl = requestUrl.replace(/^reclaim:\/\//, 'https://');
      const urlObj = new URL(parseableUrl);
      sessionId = urlObj.searchParams.get('sessionId') || urlObj.searchParams.get('session') || null;
    } catch (e) {
      // URL parsing failed, will try config below
    }
    
    // If not found in URL, try to extract from config
    if (!sessionId) {
      try {
        const reclaimProofRequestConfig = reclaimProofRequest.toJsonString();
        const configObj = JSON.parse(reclaimProofRequestConfig);
        sessionId = configObj.sessionId || configObj.session?.sessionId || configObj.sessionId || null;
      } catch (e2) {
        console.error("Failed to extract sessionId from config:", e2);
      }
    }
    
    // If still not found, try regex on requestUrl
    if (!sessionId && requestUrl) {
      const sessionIdMatch = requestUrl.match(/[?&](?:sessionId|session)=([^&]+)/);
      if (sessionIdMatch) {
        sessionId = sessionIdMatch[1];
      }
    }

      return NextResponse.json({
        success: true,
        requestUrl: requestUrl,
        sessionId: sessionId,
        providerId: providerId,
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
  });
}

