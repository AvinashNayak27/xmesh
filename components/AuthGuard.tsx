"use client";

import { useIsSignedIn } from "@coinbase/cdp-hooks";
import Auth from "./Auth";
import { ReactNode } from "react";

export default function AuthGuard({ children }: { children: ReactNode }) {
  const { isSignedIn, isLoading } = useIsSignedIn();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return <Auth />;
  }

  return <>{children}</>;
}

