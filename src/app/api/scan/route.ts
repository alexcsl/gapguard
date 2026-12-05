import type { ScanEvent } from "@/lib/web/api-types";
import { errorJson, parseWallet, scanWalletConcurrent, toHttpError } from "@/lib/web/server";
import { rateLimit } from "@/lib/web/guard";
import { countUsage } from "@/lib/web/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_HORIZON_DAYS = 60;

function parseHorizon(raw: string | null): number {
  const n = Number(raw ?? 14);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.round(n), MAX_HORIZON_DAYS) : 14;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  let wallet: string;
  try {
    await rateLimit(req, "scan", 12);
    wallet = parseWallet(url.searchParams.get("wallet"));
    countUsage("scans");
  } catch (e) {
    return errorJson(e);
  }
  const horizonDays = parseHorizon(url.searchParams.get("horizon"));

  if (url.searchParams.get("stream") !== "1") {
    try {
      return Response.json(await scanWalletConcurrent(wallet, horizonDays));
    } catch (e) {
      return errorJson(e);
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ScanEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        const scan = await scanWalletConcurrent(wallet, horizonDays, send);
        send({ type: "done", scan });
      } catch (e) {
        const err = toHttpError(e);
        send({ type: "error", error: err.message, code: err.code });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
