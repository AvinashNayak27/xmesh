"use client";

import { useState, useCallback } from "react";
import { useSolanaAddress, useSendSolanaTransaction } from "@coinbase/cdp-hooks";
import { wrapFetchWithPayment } from "x402-fetch";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { base58 } from "@scure/base";
import { Connection, PublicKey } from "@solana/web3.js";

/**
 * Hook to handle x402 payments using CDP hooks
 * This hook provides a fetch function that automatically handles 402 responses
 */
export function useX402Payment() {
  const { solanaAddress } = useSolanaAddress();
  const { sendSolanaTransaction } = useSendSolanaTransaction();
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);

  /**
   * Create a signer adapter for x402-fetch using CDP hooks
   */
  const createSigner = useCallback(async () => {
    if (!solanaAddress) {
      throw new Error("Solana address not available");
    }

    // Create a signer adapter that uses CDP's sendSolanaTransaction
    return {
      publicKey: new PublicKey(solanaAddress),
      signTransaction: async (transaction: any) => {
        // Use CDP's sendSolanaTransaction to sign and send
        const signature = await sendSolanaTransaction({
          transaction: transaction,
        });
        return transaction; // Return the transaction (it's already signed by CDP)
      },
      signAllTransactions: async (transactions: any[]) => {
        const signed = [];
        for (const tx of transactions) {
          await sendSolanaTransaction({ transaction: tx });
          signed.push(tx);
        }
        return signed;
      },
    };
  }, [solanaAddress, sendSolanaTransaction]);

  /**
   * Create a fetch function that handles x402 payments
   */
  const fetchWithPayment = useCallback(
    async (url: string, options: RequestInit = {}) => {
      if (!solanaAddress) {
        throw new Error("Please connect your wallet first");
      }

      setIsProcessingPayment(true);
      try {
        const signer = await createSigner();
        const fetchWithX402 = wrapFetchWithPayment(fetch, signer);
        const response = await fetchWithX402(url, options);
        return response;
      } finally {
        setIsProcessingPayment(false);
      }
    },
    [solanaAddress, createSigner]
  );

  return {
    fetchWithPayment,
    isProcessingPayment,
    isReady: !!solanaAddress,
  };
}

