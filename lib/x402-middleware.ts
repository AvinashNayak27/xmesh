import { NextRequest, NextResponse } from "next/server";
import { facilitator } from "@coinbase/x402";

// Recipient address for payments
const RECIPIENT_ADDRESS = "KvzogGnRG6Z5Kaf2AELSXSBbMwXNiwrR2HZgE69dMxD";
const PRICE_USDC = "0.01"; // 0.01 USDC per request

/**
 * x402 Payment Middleware for Next.js
 * Checks for payment header and verifies payment before allowing request
 */
export async function x402PaymentMiddleware(
  request: NextRequest,
  handler: (req: NextRequest) => Promise<NextResponse>
): Promise<NextResponse> {
  // Check if payment header exists
  const paymentHeader = request.headers.get("x-payment");
  
  if (!paymentHeader) {
    // Return 402 Payment Required with payment instructions
    return NextResponse.json(
      {
        error: "Payment Required",
        message: "This endpoint requires payment",
        payment: {
          recipient: RECIPIENT_ADDRESS,
          amount: PRICE_USDC,
          currency: "USDC",
          network: "solana-mainnet",
          description: "Session generation fee",
        },
      },
      {
        status: 402,
        headers: {
          "X-Payment-Required": "true",
          "X-Payment-Recipient": RECIPIENT_ADDRESS,
          "X-Payment-Amount": PRICE_USDC,
          "X-Payment-Currency": "USDC",
          "X-Payment-Network": "solana-mainnet",
        },
      }
    );
  }

  try {
    // Verify payment using facilitator API
    const facilitatorUrl = facilitator.url || "https://api.cdp.coinbase.com/platform/v2/x402";
    const verifyResponse = await fetch(`${facilitatorUrl}/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        payment: paymentHeader,
        network: "solana-mainnet",
      }),
    });

    if (!verifyResponse.ok) {
      return NextResponse.json(
        {
          error: "Invalid Payment",
          message: "Payment verification failed",
        },
        { status: 402 }
      );
    }

    const verification = await verifyResponse.json();

    // Payment verified, proceed with handler
    return await handler(request);
  } catch (error: any) {
    console.error("Payment verification error:", error);
    return NextResponse.json(
      {
        error: "Payment Verification Failed",
        message: error.message || "Failed to verify payment",
      },
      { status: 500 }
    );
  }
}

