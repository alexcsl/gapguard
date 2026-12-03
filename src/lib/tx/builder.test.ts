import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  OrderFlags,
  PHOENIX_PROGRAM_ADDRESS,
  Side,
  createPhoenixClient,
  getPlaceMarketOrderDecoder,
  getTransferCollateralDecoder,
} from "@ellipsis-labs/rise";
import { VersionedTransaction } from "@solana/web3.js";
import exchange from "./__fixtures__/exchange-snapshot.json";
import type { FixPlan, Position } from "../types";
import { createTxBuilder, phoenixClientConfig, type GapguardTxBuilder, type TxBuilderOptions } from "./builder";
import type { KitInstruction } from "./transaction";

const WALLET = "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";
const BUILDER = "Vote111111111111111111111111111111111111111";
const API = "https://api.test";
const RPC = "https://rpc.test";

const position = (over: Partial<Position> = {}): Position => ({
  wallet: WALLET,
  subaccountIndex: 0,
  symbol: "ORCL",
  assetClass: "equities",
  size: 0.03,
  entryPrice: 108.45,
  markPrice: 108.45,
  collateral: 75,
  leverage: 5,
  maxLeverage: 10,
  maintenanceMargin: 1,
  liquidationPrice: null,
  ...over,
});

const plan = (over: Partial<FixPlan>): FixPlan => ({
  kind: "reduce",
  description: "",
  sizeDelta: 0,
  collateralDelta: 0,
  newDistanceToLiq: null,
  newHitRate: null,
  ...over,
});

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

const accountAddresses = (ix: KitInstruction) => (ix.accounts ?? []).map((a) => a.address);

const decodeOrder = (ix: KitInstruction) => getPlaceMarketOrderDecoder().decode(Uint8Array.from(ix.data ?? []));

describe("tx builder (offline)", () => {
  const builders: GapguardTxBuilder[] = [];
  const make = (flight?: TxBuilderOptions["flight"], rpcFetch?: typeof fetch) => {
    const opts: TxBuilderOptions = { rpcUrl: RPC, apiUrl: API, flight };
    const client = createPhoenixClient({ ...phoenixClientConfig(opts), exchangeMetadata: { stream: false, rpc: { enabled: false } } });
    const b = createTxBuilder(opts, { client, fetch: rpcFetch });
    builders.push(b);
    return b;
  };

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url === `${API}/v1/exchange/snapshot`) return json(exchange);
        return new Response("offline", { status: 503 });
      }),
    );
  });

  afterEach(() => {
    builders.splice(0).forEach((b) => b.dispose());
    vi.unstubAllGlobals();
  });

  it("reduce long: one Phoenix market order, Ask, reduce-only, sized in lots, wallet signs", async () => {
    const ixs = await make().buildFixInstructions(position({ size: 0.03 }), plan({ sizeDelta: -0.01 }));
    expect(ixs).toHaveLength(1);
    const [ix] = ixs;
    expect(ix.programAddress).toBe(PHOENIX_PROGRAM_ADDRESS);
    const signer = ix.accounts?.find((a) => a.address === WALLET);
    expect(signer && (signer.role & 0b10) !== 0).toBe(true);
    const packet = decodeOrder(ix);
    expect(packet.side).toBe(Side.Ask);
    expect(packet.orderFlags & OrderFlags.ReduceOnly).toBe(OrderFlags.ReduceOnly);
    expect(packet.numBaseLots).toBe(BigInt(10));
    expect(packet.priceInTicks).toBeNull();
  });

  it("reduce short: Bid side, reduce-only", async () => {
    const ixs = await make().buildFixInstructions(position({ size: -0.5 }), plan({ sizeDelta: 0.25 }));
    const packet = decodeOrder(ixs[0]);
    expect(packet.side).toBe(Side.Bid);
    expect(packet.orderFlags).toBe(OrderFlags.ReduceOnly);
    expect(packet.numBaseLots).toBe(BigInt(250));
  });

  it("targets the isolated subaccount and sweeps collateral back on a full close", async () => {
    const b = make();
    const cross = await b.buildFixInstructions(position({ subaccountIndex: 0 }), plan({ sizeDelta: -0.03 }));
    const isolated = await b.buildFixInstructions(position({ subaccountIndex: 4 }), plan({ sizeDelta: -0.03 }));
    const partial = await b.buildFixInstructions(position({ subaccountIndex: 4 }), plan({ sizeDelta: -0.01 }));
    expect(cross).toHaveLength(1);
    expect(isolated).toHaveLength(2);
    expect(partial).toHaveLength(1);
    expect(accountAddresses(isolated[0])).not.toEqual(accountAddresses(cross[0]));
  });

  it("add_collateral on cross: wallet USDC deposit flow with the native amount", async () => {
    const ixs = await make().buildFixInstructions(position(), plan({ kind: "add_collateral", collateralDelta: 2.5 }));
    expect(ixs).toHaveLength(3);
    const deposit = ixs[2];
    expect(deposit.programAddress).toBe(PHOENIX_PROGRAM_ADDRESS);
    const data = Uint8Array.from(deposit.data ?? []);
    const amount = new DataView(data.buffer).getBigUint64(data.length - 8, true);
    expect(amount).toBe(BigInt(2_500_000));
  });

  it("add_collateral on isolated: transfer from cross subaccount", async () => {
    const ixs = await make().buildFixInstructions(position({ subaccountIndex: 7 }), plan({ kind: "add_collateral", collateralDelta: 1 }));
    expect(ixs).toHaveLength(1);
    expect(ixs[0].programAddress).toBe(PHOENIX_PROGRAM_ADDRESS);
    expect(getTransferCollateralDecoder().decode(Uint8Array.from(ixs[0].data ?? []))).toBe(BigInt(1_000_000));
  });

  it("flight off by default, wraps the order when configured", async () => {
    const flight = { builderAuthority: BUILDER, builderPdaIndex: 0, builderSubaccountIndex: 0 };
    const [plain] = await make().buildFixInstructions(position(), plan({ sizeDelta: -0.01 }));
    const [wrapped] = await make(flight).buildFixInstructions(position(), plan({ sizeDelta: -0.01 }));
    expect(plain.programAddress).toBe(PHOENIX_PROGRAM_ADDRESS);
    expect(wrapped.programAddress).not.toBe(PHOENIX_PROGRAM_ADDRESS);
    expect(accountAddresses(wrapped)).toContain(PHOENIX_PROGRAM_ADDRESS);
    expect(accountAddresses(wrapped)).toContain(WALLET);
  });

  it("flight leaves collateral instructions unwrapped", async () => {
    const flight = { builderAuthority: BUILDER, builderPdaIndex: 0, builderSubaccountIndex: 0 };
    const ixs = await make(flight).buildFixInstructions(position({ subaccountIndex: 3 }), plan({ kind: "add_collateral", collateralDelta: 1 }));
    expect(ixs[0].programAddress).toBe(PHOENIX_PROGRAM_ADDRESS);
  });

  it("rejects hedge plans", async () => {
    await expect(make().buildFixInstructions(position(), plan({ kind: "hedge" }))).rejects.toThrow(/hedge/);
  });

  it("buildFix compiles an unsigned v0 tx paid by the wallet and reports the simulation", async () => {
    const rpc = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const { method } = JSON.parse(String(init?.body));
      if (method === "getLatestBlockhash") return json({ result: { value: { blockhash: "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k" } } });
      return json({ result: { value: { err: null, logs: ["Program log: ok"], unitsConsumed: 1234 } } });
    });
    const b = make(undefined, rpc as typeof fetch);
    const built = await b.buildFix(position(), plan({ sizeDelta: -0.01 }));
    const tx = VersionedTransaction.deserialize(Buffer.from(built.base64, "base64"));
    expect(tx.message.staticAccountKeys[0].toBase58()).toBe(WALLET);
    expect(tx.signatures.every((s) => s.every((byte) => byte === 0))).toBe(true);
    expect(built.simulation).toEqual({ ok: true, logs: ["Program log: ok"], error: null, unitsConsumed: 1234 });
    const simCall = rpc.mock.calls.find(([, init]) => JSON.parse(String(init?.body)).method === "simulateTransaction");
    expect(JSON.parse(String(simCall?.[1]?.body)).params[1]).toMatchObject({ sigVerify: false, replaceRecentBlockhash: true, encoding: "base64" });
  });
});
