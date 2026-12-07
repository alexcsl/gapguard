import { PublicKey } from "@solana/web3.js";
import type { Metadata } from "next";
import Link from "next/link";
import { Dashboard } from "@/components/dashboard";
import { buttonClass, Panel } from "@/components/ui";
import { shortAddress } from "@/lib/web/format";

type Props = {
  params: Promise<{ wallet: string }>;
  searchParams: Promise<{ symbol?: string | string[] }>;
};

function parse(raw: string): string | null {
  try {
    const value = decodeURIComponent(raw).trim();
    if (value.length < 32 || value.length > 44) return null;
    return new PublicKey(value).toBase58();
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { wallet } = await params;
  const parsed = parse(wallet);
  return { title: parsed ? `Wallet ${shortAddress(parsed)}` : "Invalid wallet" };
}

export default async function WalletPage({ params, searchParams }: Props) {
  const [{ wallet }, query] = await Promise.all([params, searchParams]);
  const parsed = parse(wallet);
  const symbol = typeof query.symbol === "string" ? query.symbol : null;

  if (!parsed) {
    return (
      <Panel className="mt-10 space-y-3 p-6">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">That is not a Solana wallet address</h1>
        <p className="break-all font-mono text-sm text-muted">{wallet}</p>
        <Link href="/" className={buttonClass.secondary}>
          Enter another address
        </Link>
      </Panel>
    );
  }

  return <Dashboard key={parsed} wallet={parsed} initialSymbol={symbol} />;
}
