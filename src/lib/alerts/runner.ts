import type { PhoenixDataClient } from "../phoenix";
import { levelRank, scanPositions, type PositionScan, type WalletScan } from "../scan";
import type { AlertStore } from "../store/types";
import type { RiskLevel, Subscription } from "../types";
import { formatAlert, shortWallet, type AlertMessage } from "./format";
import { NEAR_LIQ_KIND, NEAR_LIQ_MUTE_MS, planAlerts } from "./schedule";

export type Log = (msg: string) => void;

export interface Sender {
  send(chatId: string, msg: AlertMessage): Promise<void>;
}

export interface TickDeps {
  data: PhoenixDataClient;
  store: AlertStore;
  appUrl: string;
  log: Log;
  /** null prints messages instead of sending and records nothing. */
  sender: Sender | null;
  now?: () => Date;
  forceLevel?: RiskLevel;
  forceLeadMinutes?: number;
  extraSubscriptions?: Subscription[];
  /** Wallets not started by this time are left for the next tick. */
  deadline?: number;
  concurrency?: number;
}

export interface TickResult {
  wallets: number;
  failed: number;
  sent: number;
  /** Wallets left for the next tick because the time budget ran out. */
  deferred: number;
}

/** Rotates which wallet goes first, so a budget cut never starves the same wallets twice in a row. */
const TICK_MS = 5 * 60_000;

export const muteData = (alertId: number) => `mute:${alertId}`;

export function renderPlain(msg: AlertMessage): string {
  const text = msg.text
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
  const buttons = msg.buttons.map((b) => `[${b.text}${b.url ? ` -> ${b.url}` : ""}]`).join(" ");
  return `${text}\n${buttons}`;
}

const shorten = (s: string, max = 240) => (s.length > max ? `${s.slice(0, max)}...` : s);

/** Like scanWallet, but a failing position is logged and dropped instead of failing the whole wallet. */
export async function scanWalletResilient(
  data: PhoenixDataClient,
  wallet: string,
  now: Date,
  log: Log,
  deadline?: number,
): Promise<{ scan: WalletScan; failedSymbols: string[] }> {
  const positions = (await data.loadPositions(wallet)).sort(
    (a, b) => Math.abs(b.size * b.markPrice) - Math.abs(a.size * a.markPrice),
  );
  const scans: PositionScan[] = [];
  const failedSymbols: string[] = [];
  for (const p of positions) {
    if (deadline !== undefined && Date.now() > deadline) {
      log(`scan ${shortWallet(wallet)} stopped at the time budget, ${positions.length - scans.length - failedSymbols.length} positions left for the next tick`);
      break;
    }
    try {
      scans.push(...(await scanPositions(data, [p], { now })));
    } catch (err) {
      failedSymbols.push(p.symbol);
      log(`scan ${shortWallet(wallet)} ${p.symbol} failed, skipping this tick: ${shorten((err as Error).message)}`);
    }
  }
  scans.sort((a, b) => {
    const la = a.worst ? levelRank(a.worst.level) : -1;
    const lb = b.worst ? levelRank(b.worst.level) : -1;
    if (la !== lb) return lb - la;
    return (a.worst?.distanceToLiq ?? Infinity) - (b.worst?.distanceToLiq ?? Infinity);
  });
  return { scan: { wallet, scannedAt: now.toISOString(), horizonDays: 14, positions: scans }, failedSymbols };
}

export async function runTick(deps: TickDeps): Promise<TickResult> {
  const now = deps.now?.() ?? new Date();
  const subs = [...(await deps.store.subscriptions()), ...(deps.extraSubscriptions ?? [])];
  const byWallet = new Map<string, Subscription[]>();
  for (const s of subs) byWallet.set(s.wallet, [...(byWallet.get(s.wallet) ?? []), s]);

  const result: TickResult = { wallets: byWallet.size, failed: 0, sent: 0, deferred: 0 };
  const entries = [...byWallet];
  const offset = entries.length ? Math.floor(now.getTime() / TICK_MS) % entries.length : 0;
  const queue = [...entries.slice(offset), ...entries.slice(0, offset)];
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      if (deps.deadline !== undefined && Date.now() > deps.deadline) {
        result.deferred += queue.length + 1;
        queue.length = 0;
        return;
      }
      await alertWallet(deps, now, item[0], item[1], result);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, deps.concurrency ?? 1) }, worker));
  return result;
}

async function alertWallet(deps: TickDeps, now: Date, wallet: string, walletSubs: Subscription[], result: TickResult): Promise<void> {
  let scan: WalletScan;
  try {
    const res = await scanWalletResilient(deps.data, wallet, now, deps.log, deps.deadline);
    scan = res.scan;
    if (res.failedSymbols.length) result.failed++;
  } catch (err) {
    result.failed++;
    deps.log(`scan ${shortWallet(wallet)} failed, skipping this tick: ${shorten((err as Error).message)}`);
    return;
  }
  for (const sub of walletSubs) {
    const planned = planAlerts(
      scan,
      {
        chatId: sub.telegramChatId,
        leadMinutes: deps.forceLeadMinutes ?? sub.leadTimeMinutes,
        minLevel: sub.minLevel,
        now,
        forceLevel: deps.forceLevel,
      },
      await deps.store.ledger(sub.telegramChatId, wallet),
    );
    for (const p of planned) {
      const render = (id: number) =>
        formatAlert(p.assessment, { now, appUrl: deps.appUrl, fix: p.fix, reason: p.reason, muteData: muteData(id) });
      if (!deps.sender) {
        deps.log(`[dry-run] to chat ${sub.telegramChatId}:\n${renderPlain(render(0))}\n`);
        result.sent++;
        continue;
      }
      const id = await deps.store.recordAlert(p.key, p.level, now);
      try {
        await deps.sender.send(sub.telegramChatId, render(id));
        result.sent++;
      } catch (err) {
        await deps.store.deleteAlert(id);
        deps.log(`send to chat ${sub.telegramChatId} failed: ${(err as Error).message}`);
      }
    }
  }
}

export async function muteAlert(store: AlertStore, alertId: number, chatId: string, now = new Date()): Promise<boolean> {
  const alert = await store.alertById(alertId);
  if (!alert || alert.chatId !== chatId) return false;
  const expires = alert.kind === NEAR_LIQ_KIND ? new Date(now.getTime() + NEAR_LIQ_MUTE_MS) : null;
  await store.mute(alert, expires, now);
  return true;
}
