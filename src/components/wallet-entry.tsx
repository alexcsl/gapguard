"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { shortAddress } from "@/lib/web/format";
import { buttonClass, focusRing } from "./ui";
import { WalletButton } from "./wallet-button";

function validAddress(value: string): string | null {
  try {
    const v = value.trim();
    if (v.length < 32 || v.length > 44) return null;
    return new PublicKey(v).toBase58();
  } catch {
    return null;
  }
}

export function WalletEntry() {
  const router = useRouter();
  const { publicKey } = useWallet();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputId = useId();
  const errorId = useId();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const address = validAddress(value);
    if (!address) {
      setError("Enter a Solana wallet address (32 to 44 base58 characters).");
      return;
    }
    setError(null);
    setPending(true);
    router.push(`/w/${address}`);
  };

  const connected = publicKey?.toBase58();

  return (
    <div className="space-y-4">
      <form onSubmit={submit} noValidate className="space-y-2">
        <label htmlFor={inputId} className="block text-sm font-medium">
          Wallet address
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={inputId}
            name="wallet"
            type="text"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Paste any Phoenix trader's address"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={`h-11 w-full min-w-0 shrink-0 sm:flex-1 sm:shrink rounded-lg border bg-bg px-3 font-mono text-sm placeholder:text-faint ${error ? "border-danger" : "border-border-control"} ${focusRing}`}
          />
          <button type="submit" className={`${buttonClass.primary} h-11`} disabled={pending}>
            {pending ? "Opening..." : "Check positions"}
          </button>
        </div>
        {error ? (
          <p id={errorId} className="text-sm text-danger">
            {error}
          </p>
        ) : (
          <p className="text-sm text-muted">Read only. Any address works, nothing is signed.</p>
        )}
      </form>
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        {connected ? (
          <button type="button" className={buttonClass.secondary} onClick={() => router.push(`/w/${connected}`)}>
            Check connected wallet <span className="font-mono text-muted">{shortAddress(connected)}</span>
          </button>
        ) : (
          <>
            <WalletButton />
            <span className="text-sm text-muted">Connect to sign fixes from your own wallet.</span>
          </>
        )}
      </div>
    </div>
  );
}
