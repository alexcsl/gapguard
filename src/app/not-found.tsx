import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="space-y-4 pt-16">
      <p className="font-mono text-sm text-muted">404</p>
      <h1 className="text-3xl font-semibold tracking-tighter sm:text-4xl">This page does not exist</h1>
      <p className="max-w-xl text-sm text-muted text-pretty">Check the address, or start from a wallet or a market.</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/" className={buttonClass.primary}>
          Back to Gapguard
        </Link>
        <Link href="/board" className={buttonClass.secondary}>
          Markets
        </Link>
      </div>
    </div>
  );
}
