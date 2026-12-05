import { PublicKey } from "@solana/web3.js";
import type { FixPlan, Position } from "@/lib/types";
import { ACTION_HEADERS, CUT_CHOICES, actionError, actionJson, fixActionPath } from "@/lib/web/actions";
import { explainSimulation } from "@/lib/web/explain";
import { signedPct } from "@/lib/web/format";
import { loadWalletPositions, parseWallet, scanOne, toHttpError, txBuilder } from "@/lib/web/server";
import { rateLimit } from "@/lib/web/guard";
import { countUsage } from "@/lib/web/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface Target {
  wallet: string;
  symbol: string;
  sub: number | undefined;
  cut: number | null;
}

function parseTarget(url: URL): Target {
  const wallet = parseWallet(url.searchParams.get("wallet"));
  const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase();
  const subRaw = url.searchParams.get("sub");
  const cutRaw = url.searchParams.get("cut");
  const cut = cutRaw === null ? null : Number(cutRaw);
  if (!symbol) throw new Error("Missing symbol.");
  if (cut !== null && !(cut > 0 && cut <= 100)) throw new Error("cut must be between 1 and 100.");
  return { wallet, symbol, sub: subRaw === null ? undefined : Number(subRaw), cut };
}

async function findPosition(t: Target): Promise<Position> {
  const positions = (await loadWalletPositions(t.wallet)).filter(
    (p) => p.symbol === t.symbol && (t.sub === undefined || p.subaccountIndex === t.sub),
  );
  if (positions.length === 0) throw new Error(`No open ${t.symbol} position for this wallet on Phoenix.`);
  return positions[0];
}

function reducePlan(position: Position, cut: number): FixPlan {
  return {
    kind: "reduce",
    description: cut >= 100 ? "Close position" : `Cut size ${cut}%`,
    sizeDelta: -position.size * (cut / 100),
    collateralDelta: 0,
    newDistanceToLiq: null,
    newHitRate: null,
  };
}

export function OPTIONS() {
  return new Response(null, { headers: ACTION_HEADERS });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  try {
    const t = parseTarget(url);
    const position = await findPosition(t);
    const scan = await scanOne(position, 14);
    const worst = scan.worst;
    const side = position.size > 0 ? "long" : "short";
    const title = `Gapguard: ${t.symbol} ${side} ${position.leverage.toFixed(1)}x`;
    const parts: string[] = [];
    if (worst) {
      parts.push(`${worst.catalyst.label}.`);
      parts.push(...worst.reasons.filter((r) => !r.startsWith(worst.catalyst.label)).slice(0, 2).map((r) => `${r}.`));
    }
    for (const f of scan.fixes.filter((f) => f.kind === "reduce").slice(0, 1)) {
      if (f.newDistanceToLiq !== null) parts.push(`${f.description} moves liquidation to ${signedPct(-Math.sign(position.size) * f.newDistanceToLiq)}.`);
    }
    parts.push("Reduce-only order on Phoenix, signed by you.");
    const actions = CUT_CHOICES.map((cut) => ({
      type: "transaction",
      label: cut >= 100 ? "Close" : `Cut ${cut}%`,
      href: fixActionPath(t.wallet, t.symbol, position.subaccountIndex, cut),
    }));
    return actionJson({
      type: "action",
      icon: new URL(`/api/actions/icon?symbol=${encodeURIComponent(t.symbol)}&level=${worst?.level ?? "safe"}`, url.origin).toString(),
      title,
      description: parts.join(" "),
      label: "Cut size",
      links: { actions },
    });
  } catch (e) {
    return actionError(toHttpError(e).message);
  }
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  try {
    await rateLimit(req, "blink_fix", 60);
    const t = parseTarget(url);
    const body = (await req.json().catch(() => null)) as { account?: string } | null;
    let account: string;
    try {
      account = new PublicKey(body?.account ?? "").toBase58();
    } catch {
      return actionError("Missing or invalid account.");
    }
    if (account !== t.wallet) {
      return actionError(`This fix is for wallet ${t.wallet.slice(0, 4)}...${t.wallet.slice(-4)}. Connect that wallet to sign it.`, 403);
    }
    const position = await findPosition(t);
    const plan = reducePlan(position, t.cut ?? 50);
    const built = await txBuilder().buildFix(position, plan);
    if (!built.simulation.ok) {
      const ex = explainSimulation(built.simulation);
      return actionError(`${ex.headline}. ${ex.detail}`, 422);
    }
    countUsage("blink_builds");
    return actionJson({
      type: "transaction",
      transaction: built.base64,
      message: `${plan.description} of ${t.symbol}: reduce-only market order on Phoenix.`,
    });
  } catch (e) {
    return actionError(toHttpError(e).message, 500);
  }
}
