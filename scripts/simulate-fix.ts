import { readFileSync } from "node:fs";
import { createTxBuilder } from "../src/lib/tx";
import type { FixPlan, Position } from "../src/lib/types";

const WALLET = "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";
const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const API_URL = process.env.PHOENIX_API_URL ?? "https://perp-api.phoenix.trade";
const SYMBOL = process.env.FIX_SYMBOL ?? "ORCL";
const REDUCE_UNITS = Number(process.env.REDUCE_UNITS ?? "1");
const ADD_USDC = Number(process.env.ADD_USDC ?? "1");

interface FixturePosition {
  symbol: string;
  basePositionLots: string;
  entryPriceUsd: string;
}

interface FixtureSubaccount {
  subaccountIndex: number;
  collateral: string;
  positions?: FixturePosition[];
}

interface FixtureMarket {
  symbol: string;
  baseLotsDecimals: number;
  leverageTiers: { maxLeverage: number }[];
  metadata?: { assetClass?: Position["assetClass"] };
}

type TraderState = { snapshot: { subaccounts: FixtureSubaccount[] } };

const readJson = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;

async function loadState(): Promise<{ state: TraderState; source: string }> {
  const url = `${API_URL}/v1/trader/state/${WALLET}`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { state: (await res.json()) as TraderState, source: url };
  } catch (e) {
    console.log(`live trader state unavailable (${e instanceof Error ? e.message : String(e)}), using fixture`);
    return { state: readJson<TraderState>("../fixtures/trader-state.json"), source: "fixtures/trader-state.json" };
  }
}

function findPosition(state: TraderState, match: (sub: FixtureSubaccount, p: FixturePosition) => boolean): Position | null {
  const markets = readJson<FixtureMarket[]>("../fixtures/markets.json");
  for (const sub of state.snapshot.subaccounts) {
    for (const fp of sub.positions ?? []) {
      if (!match(sub, fp) || Number(fp.basePositionLots) === 0) continue;
      const market = markets.find((m) => m.symbol === fp.symbol);
      if (!market) continue;
      const size = Number(fp.basePositionLots) / 10 ** market.baseLotsDecimals;
      const entryPrice = Number(fp.entryPriceUsd);
      return {
        wallet: WALLET,
        subaccountIndex: sub.subaccountIndex,
        symbol: fp.symbol,
        assetClass: market.metadata?.assetClass ?? "equities",
      size,
      entryPrice,
      markPrice: entryPrice,
      collateral: Number(sub.collateral) / 1e6,
      leverage: 0,
      maxLeverage: market.leverageTiers[0]?.maxLeverage ?? 1,
        maintenanceMargin: 0,
        liquidationPrice: null,
      };
    }
  }
  return null;
}

function plan(kind: FixPlan["kind"], sizeDelta: number, collateralDelta: number): FixPlan {
  return { kind, description: `${kind} (simulate-fix)`, sizeDelta, collateralDelta, newDistanceToLiq: null, newHitRate: null };
}

const describe = (p: Position) => `${p.symbol} size=${p.size} subaccount=${p.subaccountIndex}`;

async function run() {
  const { state, source } = await loadState();
  const position = findPosition(state, (_, p) => p.symbol === SYMBOL);
  if (!position) throw new Error(`wallet holds no ${SYMBOL} position (${source})`);
  const isolated = findPosition(state, (sub) => sub.subaccountIndex > 0);
  console.log(`rpc: ${RPC_URL}`);
  console.log(`trader state: ${source}`);
  console.log(`wallet: ${WALLET}`);

  const builderAuthority = process.env.FLIGHT_BUILDER_AUTHORITY?.trim();
  console.log(`flight: ${builderAuthority ?? "off"}`);
  const builder = createTxBuilder({
    rpcUrl: RPC_URL,
    apiUrl: API_URL,
    flight: builderAuthority ? { builderAuthority, builderPdaIndex: 0, builderSubaccountIndex: 0 } : undefined,
  });
  const cases: [string, Position, FixPlan][] = [
    [`reduce ${REDUCE_UNITS} ${SYMBOL}`, position, plan("reduce", -Math.sign(position.size) * REDUCE_UNITS, 0)],
    [`add_collateral ${ADD_USDC} USDC`, position, plan("add_collateral", 0, ADD_USDC)],
  ];
  if (isolated) {
    cases.push([`add_collateral ${ADD_USDC} USDC (isolated)`, isolated, plan("add_collateral", 0, ADD_USDC)]);
  }
  try {
    for (const [label, pos, p] of cases) {
      console.log(`\n=== ${label}: ${describe(pos)} ===`);
      try {
        const built = await builder.buildFix(pos, p);
        console.log(`tx bytes: ${Buffer.from(built.base64, "base64").length}`);
        console.log(`ok: ${built.simulation.ok}`);
        console.log(`error: ${built.simulation.error}`);
        console.log(`unitsConsumed: ${built.simulation.unitsConsumed}`);
        console.log("logs:");
        for (const line of built.simulation.logs) console.log(`  ${line}`);
      } catch (e) {
        console.log(`build failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    builder.dispose();
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
