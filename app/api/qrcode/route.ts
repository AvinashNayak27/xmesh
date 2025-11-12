import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";

/**
 * GET /api/qrcode - Generate QR code from URL
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const url = searchParams.get("url");

    if (!url) {
      return NextResponse.json(
        { success: false, error: "URL parameter is required" },
        { status: 400 }
      );
    }

    // Generate QR code as data URL
    const qrCodeDataUrl = await QRCode.toDataURL(url, {
      width: 300,
      margin: 2,
      color: {
        dark: "#000000",
        light: "#FFFFFF",
      },
    });

    return NextResponse.json({
      success: true,
      qrCode: qrCodeDataUrl,
    });
  } catch (error: any) {
    console.error("Error generating QR code:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to generate QR code",
      },
      { status: 500 }
    );
  }
}

