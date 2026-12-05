import type { FixPlan } from "@/lib/types";
import type { FixRequest, FixResponse } from "@/lib/web/api-types";
import { explainSimulation } from "@/lib/web/explain";
import { HttpError, SOLANA_RPC_URL, errorJson, loadWalletPositions, parseWallet, scanOne, txBuilder } from "@/lib/web/server";
import { rateLimit } from "@/lib/web/guard";
import { countUsage } from "@/lib/web/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FIX_KINDS = new Set<FixPlan["kind"]>(["reduce", "add_collateral"]);

function parseBody(body: unknown): FixRequest {
  const b = body as Partial<FixRequest> | null;
  const plan = b?.plan;
  if (
    !b ||
    typeof b.symbol !== "string" ||
    !plan ||
    !FIX_KINDS.has(plan.kind) ||
    !Number.isFinite(plan.sizeDelta) ||
    !Number.isFinite(plan.collateralDelta)
  ) {
    throw new HttpError(400, "Send { wallet, symbol, plan: { kind, sizeDelta, collateralDelta } }.", "invalid_body");
  }
  const subaccountIndex = Number.isInteger(b.subaccountIndex) ? b.subaccountIndex : undefined;
  return { wallet: parseWallet(b.wallet), symbol: b.symbol.toUpperCase(), subaccountIndex, plan };
}

function matches(requested: FixRequest["plan"], candidate: FixPlan, size: number): boolean {
  if (requested.kind !== candidate.kind) return false;
  if (candidate.kind === "reduce") return Math.abs(requested.sizeDelta / size - candidate.sizeDelta / size) < 0.02;
  const tolerance = Math.max(1, candidate.collateralDelta * 0.05);
  return Math.abs(requested.collateralDelta - candidate.collateralDelta) <= tolerance;
}

// Reduce-only orders can never add risk, so a cut the scan did not propose is still built, sized from the live position.
function manualReduce(requested: FixRequest["plan"], size: number): FixPlan | undefined {
  if (requested.kind !== "reduce" || size === 0) return undefined;
  const fraction = -requested.sizeDelta / size;
  if (!(fraction > 0 && fraction <= 1)) return undefined;
  return {
    kind: "reduce",
    description: `Cut size ${Math.round(fraction * 100)}%`,
    sizeDelta: -size * fraction,
    collateralDelta: 0,
    newDistanceToLiq: null,
    newHitRate: null,
  };
}

export async function POST(req: Request) {
  try {
    await rateLimit(req, "fix", 20);
    const body = parseBody(await req.json().catch(() => null));
    const positions = (await loadWalletPositions(body.wallet)).filter(
      (p) => p.symbol === body.symbol && (body.subaccountIndex === undefined || p.subaccountIndex === body.subaccountIndex),
    );
    if (positions.length === 0) {
      throw new HttpError(404, `This wallet has no open ${body.symbol} position on Phoenix.`, "no_position");
    }
    if (positions.length > 1 && body.subaccountIndex === undefined) {
      throw new HttpError(400, `This wallet holds ${body.symbol} in several subaccounts. Send subaccountIndex.`, "ambiguous_position");
    }
    const position = positions[0];
    const scan = await scanOne(position, 14);
    const plan = scan.fixes.find((f) => matches(body.plan, f, position.size)) ?? manualReduce(body.plan, position.size);
    if (!plan) {
      throw new HttpError(
        409,
        "That fix no longer matches the position. Refresh the scan to get current fixes.",
        "plan_not_found",
      );
    }
    let built;
    try {
      built = await txBuilder().buildFix(position, plan);
    } catch (e) {
      throw new HttpError(422, e instanceof Error ? e.message : String(e), "build_failed");
    }
    const rpc = new URL(SOLANA_RPC_URL).host;
    const explanation = explainSimulation(built.simulation);
    countUsage("fix_simulations");
    return Response.json({ ...built, plan, position, rpc, explanation } satisfies FixResponse);
  } catch (e) {
    return errorJson(e);
  }
}
