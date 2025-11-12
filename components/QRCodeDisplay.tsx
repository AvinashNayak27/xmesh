"use client";

import { useState, useEffect } from "react";
import Image from "next/image";

interface QRCodeDisplayProps {
  url: string;
  alt?: string;
}

export default function QRCodeDisplay({ url, alt = "QR Code" }: QRCodeDisplayProps) {
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const generateQRCode = async () => {
      try {
        setLoading(true);
        const response = await fetch(`/api/qrcode?url=${encodeURIComponent(url)}`);
        const data = await response.json();
        
        if (data.success) {
          setQrCodeDataUrl(data.qrCode);
        } else {
          setError(data.error || "Failed to generate QR code");
        }
      } catch (err: any) {
        setError(err.message || "Failed to generate QR code");
      } finally {
        setLoading(false);
      }
    };

    if (url) {
      generateQRCode();
    }
  }, [url]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-4 bg-gray-100 dark:bg-gray-800 rounded-lg">
        <div className="text-sm text-gray-500 dark:text-gray-400">Generating QR code...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-200 dark:border-red-800">
        <p className="text-sm text-red-600 dark:text-red-400">Error: {error}</p>
      </div>
    );
  }

  if (!qrCodeDataUrl) {
    return null;
  }

  return (
    <div className="flex flex-col items-center p-4 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
      <Image
        src={qrCodeDataUrl}
        alt={alt}
        width={300}
        height={300}
        className="rounded-lg"
      />
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400 text-center max-w-xs break-all">
        Scan to verify
      </p>
    </div>
  );
}

