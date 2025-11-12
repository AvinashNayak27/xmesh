"use client";

import { useState, useRef, useEffect } from "react";
import {
  useSendSolanaTransaction,
  useSolanaAddress,
  useSignOut,
  useCurrentUser,
} from "@coinbase/cdp-hooks";
import { Connection, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";

const CASH_TOKEN_MINT = "CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH";
const MAINNET_RPC = "https://solana-mainnet.g.alchemy.com/v2/9s046LcfdUwh0urkN2qJoGZPOmF1-pq2";

export default function UserProfile() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"deposit" | "withdraw">("deposit");
  const [withdrawAddress, setWithdrawAddress] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [copied, setCopied] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [cashBalance, setCashBalance] = useState<number | null>(null);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);

  const { solanaAddress } = useSolanaAddress();
  const { signOut } = useSignOut();
  const { sendSolanaTransaction } = useSendSolanaTransaction();
  const { currentUser } = useCurrentUser();

  // Close popup when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Fetch balances when solanaAddress changes
  useEffect(() => {
    const fetchBalances = async () => {
      if (!solanaAddress) {
        setSolBalance(null);
        setCashBalance(null);
        return;
      }

      setLoadingBalances(true);
      try {
        const connection = new Connection(MAINNET_RPC, "confirmed");
        const publicKey = new PublicKey(solanaAddress);

        // Fetch SOL balance
        const solBalanceLamports = await connection.getBalance(publicKey);
        setSolBalance(solBalanceLamports / 1e9); // Convert lamports to SOL

        // Fetch CASH token balance
        const cashMint = new PublicKey(CASH_TOKEN_MINT);
        const tokenAccounts = await connection.getParsedTokenAccountsByOwner(publicKey, {
          mint: cashMint,
        });

        if (tokenAccounts.value.length > 0) {
          const tokenAccount = tokenAccounts.value[0];
          const tokenAmount = tokenAccount.account.data.parsed.info.tokenAmount;
          setCashBalance(Number(tokenAmount.uiAmount) || 0);
        } else {
          setCashBalance(0);
        }
      } catch (error) {
        console.error("Error fetching balances:", error);
        setSolBalance(null);
        setCashBalance(null);
      } finally {
        setLoadingBalances(false);
      }
    };

    fetchBalances();
    // Refresh balances every 10 seconds
    const interval = setInterval(fetchBalances, 10000);
    return () => clearInterval(interval);
  }, [solanaAddress]);

  const handleSignOut = async () => {
    try {
      await signOut();
      window.location.reload();
    } catch (error) {
      console.error("Sign out failed:", error);
    }
  };

  const handleCopyAddress = async () => {
    if (solanaAddress) {
      try {
        await navigator.clipboard.writeText(solanaAddress);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (error) {
        console.error("Failed to copy address:", error);
      }
    }
  };

  const createSolanaTransaction = async (
    fromAddress: string,
    toAddress: string,
    amountInSol: number
  ): Promise<string> => {
    try {
      // Connect to Solana mainnet
      const connection = new Connection(MAINNET_RPC, "confirmed");
      
      const fromPubkey = new PublicKey(fromAddress);
      const toPubkey = new PublicKey(toAddress);
      const amountInLamports = amountInSol * 1e9; // Convert SOL to lamports

      // Create transaction
      const transaction = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey,
          toPubkey,
          lamports: amountInLamports,
        })
      );

      // Get recent blockhash
      const { blockhash } = await connection.getLatestBlockhash();
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = fromPubkey;

      // Serialize transaction to base64
      const serialized = transaction.serialize({
        requireAllSignatures: false,
        verifySignatures: false,
      });

      return serialized.toString("base64");
    } catch (error) {
      console.error("Error creating transaction:", error);
      throw error;
    }
  };

  const handleWithdraw = async () => {
    if (!solanaAddress || !withdrawAddress || !withdrawAmount) {
      alert("Please fill in all fields");
      return;
    }

    try {
      const amount = parseFloat(withdrawAmount);
      if (isNaN(amount) || amount <= 0) {
        alert("Please enter a valid amount");
        return;
      }

      // Validate Solana address
      try {
        new PublicKey(withdrawAddress);
      } catch {
        alert("Invalid Solana address");
        return;
      }

      setIsPending(true);

      // Create and send transaction
      const transactionBase64 = await createSolanaTransaction(
        solanaAddress,
        withdrawAddress,
        amount
      );

      const result = await sendSolanaTransaction({
        solanaAccount: solanaAddress,
        network: "solana",
        transaction: transactionBase64,
      });

      alert(`Transaction successful! Signature: ${result.transactionSignature}`);
      setWithdrawAddress("");
      setWithdrawAmount("");
    } catch (error: any) {
      console.error("Withdraw error:", error);
      alert(`Transaction failed: ${error.message || "Unknown error"}`);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="relative" ref={popupRef}>
      {/* Profile Icon Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-center w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-700 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors"
        aria-label="User profile"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
          />
        </svg>
      </button>

      {/* Popup Modal */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div className="fixed inset-0 bg-black bg-opacity-25 z-40" />
          
          {/* Popup Content */}
          <div className="absolute right-0 top-12 w-96 bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 z-50 overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                User Profile
              </h3>
              <button
                onClick={() => setIsOpen(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors focus:outline-none focus:ring-2 focus:ring-gray-500 rounded p-1"
                aria-label="Close"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {/* User Details */}
            <div className="p-4 space-y-4">
              {/* Email */}
              <div>
                <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                  Email
                </label>
                <p className="mt-1 text-sm text-gray-900 dark:text-gray-100 break-all">
                  {currentUser?.email || "Not available"}
                </p>
              </div>

              {/* Wallet Address */}
              <div>
                <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                  Solana Wallet Address
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <p className="text-xs text-gray-900 dark:text-gray-100 font-mono break-all flex-1">
                    {solanaAddress || "Loading..."}
                  </p>
                  {solanaAddress && (
                    <button
                      onClick={handleCopyAddress}
                      className="px-2 py-1 text-xs bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                    >
                      {copied ? "Copied!" : "Copy"}
                    </button>
                  )}
                </div>
              </div>

              {/* Balances */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                  Balances
                </label>
                <div className="space-y-2">
                  <div className="flex items-center justify-between p-2 bg-gray-50 dark:bg-gray-700/50 rounded">
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">SOL</span>
                    <span className="text-sm text-gray-900 dark:text-gray-100 font-mono">
                      {loadingBalances ? (
                        <span className="text-gray-400">Loading...</span>
                      ) : solBalance !== null ? (
                        solBalance.toFixed(4)
                      ) : (
                        "—"
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-2 bg-gray-50 dark:bg-gray-700/50 rounded">
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">CASH</span>
                    <span className="text-sm text-gray-900 dark:text-gray-100 font-mono">
                      {loadingBalances ? (
                        <span className="text-gray-400">Loading...</span>
                      ) : cashBalance !== null ? (
                        cashBalance.toFixed(4)
                      ) : (
                        "—"
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tabs for Deposit/Withdraw */}
              <div className="flex border-b border-gray-200 dark:border-gray-700">
                <button
                  onClick={() => setActiveTab("deposit")}
                  className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
                    activeTab === "deposit"
                      ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-400"
                      : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                  }`}
                >
                  Deposit
                </button>
                <button
                  onClick={() => setActiveTab("withdraw")}
                  className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
                    activeTab === "withdraw"
                      ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-400"
                      : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                  }`}
                >
                  Withdraw
                </button>
              </div>

              {/* Deposit Tab */}
              {activeTab === "deposit" && (
                <div className="space-y-4 pt-4">
                  <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
                    <p className="text-sm text-blue-900 dark:text-blue-100 mb-3">
                      Send SOL to this address to deposit funds:
                    </p>
                    {solanaAddress ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-mono text-blue-700 dark:text-blue-300 break-all flex-1">
                            {solanaAddress}
                          </p>
                          <button
                            onClick={handleCopyAddress}
                            className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
                          >
                            {copied ? "Copied!" : "Copy"}
                          </button>
                        </div>
                        <p className="text-xs text-blue-600 dark:text-blue-400">
                          Make sure you're sending to the Solana network
                        </p>
                      </div>
                    ) : (
                      <p className="text-sm text-blue-700 dark:text-blue-300">
                        Loading wallet address...
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Withdraw Tab */}
              {activeTab === "withdraw" && (
                <div className="space-y-4 pt-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Recipient Address
                    </label>
                    <input
                      type="text"
                      value={withdrawAddress}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setWithdrawAddress(e.target.value)}
                      placeholder="Enter Solana address"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Amount (SOL)
                    </label>
                    <input
                      type="number"
                      value={withdrawAmount}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setWithdrawAmount(e.target.value)}
                      placeholder="0.0"
                      step="0.000000001"
                      min="0"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    onClick={handleWithdraw}
                    disabled={!solanaAddress || !withdrawAddress || !withdrawAmount || isPending}
                    className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
                  >
                    {isPending ? "Sending transaction..." : "Send Transaction"}
                  </button>
                </div>
              )}
            </div>

            {/* Footer with Logout */}
            <div className="p-4 border-t border-gray-200 dark:border-gray-700">
              <button
                onClick={handleSignOut}
                className="w-full px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 transition-colors font-medium"
              >
                Logout
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

