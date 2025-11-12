"use client";

import { wrapFetchWithPayment, decodeXPaymentResponse } from "x402-fetch";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { base58 } from "@scure/base";

/**
 * Create a Solana signer from a private key (for use with x402-fetch)
 * This should be used with CDP hooks to get the signer
 */
export async function createSolanaSigner(privateKey: string) {
  // Decode the private key (assuming it's base58 encoded)
  const privateKeyBytes = base58.decode(privateKey);
  return await createKeyPairSignerFromBytes(privateKeyBytes);
}

/**
 * Create a wrapped fetch function that handles x402 payments automatically
 * This uses x402-fetch's wrapFetchWithPayment with a Solana signer
 */
export function createX402Fetch(signer: any) {
  return wrapFetchWithPayment(fetch, signer);
}

/**
 * Decode x402 payment response from headers
 */
export function decodePaymentResponse(paymentHeader: string | null) {
  if (!paymentHeader) return null;
  return decodeXPaymentResponse(paymentHeader);
}

