"use client";

import { CDPReactProvider } from "@coinbase/cdp-react";

export default function CDPProvider({ children }: { children: React.ReactNode }) {
  return (
    <CDPReactProvider
      config={{
        projectId: "83460180-c98a-4155-8443-60ccced26dc9",
        solana: {
          createOnLogin: true, // Automatically create Solana wallet on login
        },
        appName: "xMesh",
      }}
    >
      {children}
    </CDPReactProvider>
  );
}

