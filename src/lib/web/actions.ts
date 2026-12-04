/** Solana Actions spec headers, so Blink clients (dial.to, Solflare, Phantom) can call these routes. */
export const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": SOLANA_MAINNET,
};

export const CUT_CHOICES = [25, 50, 100] as const;

export function actionJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: ACTION_HEADERS });
}

export function actionError(message: string, status = 400): Response {
  return actionJson({ message }, status);
}

export function fixActionPath(wallet: string, symbol: string, subaccountIndex?: number, cut?: number): string {
  const q = new URLSearchParams({ wallet, symbol });
  if (subaccountIndex !== undefined) q.set("sub", String(subaccountIndex));
  if (cut !== undefined) q.set("cut", String(cut));
  return `/api/actions/fix?${q}`;
}

/** dial.to renders any Solana Action URL as a Blink that any wallet can sign. */
export function blinkUrl(appUrl: string, wallet: string, symbol: string, subaccountIndex?: number): string {
  const action = `${appUrl.replace(/\/+$/, "")}${fixActionPath(wallet, symbol, subaccountIndex)}`;
  return `https://dial.to/?action=${encodeURIComponent(`solana-action:${action}`)}&cluster=mainnet`;
}

/** Solflare universal link that opens a Gapguard fix page inside Solflare's wallet browser. */
export function solflareUrl(targetUrl: string): string {
  let ref = targetUrl;
  try {
    ref = new URL(targetUrl).origin;
  } catch {
    // keep targetUrl when relative
  }
  return `https://solflare.com/ul/v1/browse/${encodeURIComponent(targetUrl)}?ref=${encodeURIComponent(ref)}`;
}
