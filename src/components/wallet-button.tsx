"use client";

import dynamic from "next/dynamic";

export const WalletButton = dynamic(
  async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  {
    ssr: false,
    loading: () => <span className="inline-block h-10 w-[117px] rounded-lg border border-border-strong bg-surface-2" aria-hidden />,
  },
);
