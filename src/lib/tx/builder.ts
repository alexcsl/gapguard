import {
  createPhoenixClient,
  symbol as toSymbol,
  type Authority,
  type OrderPacketMarketParams,
  type PhoenixClient,
  type PhoenixClientConfig,
} from "@ellipsis-labs/rise";
import type { TxBuilder } from "../contracts";
import type { BuiltTx, FixPlan, Position } from "../types";
import { CROSS_SUBACCOUNT_INDEX, collateralRoute, reduceOrderPacket, usdcToNative, type CollateralSource } from "./params";
import { getLatestBlockhash, simulateTransaction } from "./rpc";
import { compileUnsignedTx, type KitInstruction } from "./transaction";

export interface FlightOptions {
  builderAuthority: string;
  builderPdaIndex: number;
  builderSubaccountIndex: number;
}

export interface TxBuilderOptions {
  rpcUrl: string;
  apiUrl?: string;
  flight?: FlightOptions;
  traderPdaIndex?: number;
  isolatedCollateralSource?: CollateralSource;
  computeUnitLimit?: number;
}

export interface TxBuilderDeps {
  client?: Pick<PhoenixClient, "ixs" | "exchange" | "dispose">;
  fetch?: typeof fetch;
}

export interface GapguardTxBuilder extends TxBuilder {
  buildFixInstructions(p: Position, plan: FixPlan): Promise<KitInstruction[]>;
  dispose(): void;
}

export const DEFAULT_COMPUTE_UNIT_LIMIT = 1_400_000;

export function phoenixClientConfig(opts: TxBuilderOptions): PhoenixClientConfig {
  return {
    apiUrl: opts.apiUrl,
    rpcUrl: opts.rpcUrl,
    ws: false,
    exchangeMetadata: { stream: false },
    flight: opts.flight
      ? {
          builderAuthority: opts.flight.builderAuthority as Authority,
          builderPdaIndex: opts.flight.builderPdaIndex,
          builderSubaccountIndex: opts.flight.builderSubaccountIndex,
        }
      : undefined,
  };
}

export function createTxBuilder(opts: TxBuilderOptions, deps: TxBuilderDeps = {}): GapguardTxBuilder {
  const client = deps.client ?? createPhoenixClient(phoenixClientConfig(opts));
  const fetchImpl = deps.fetch ?? fetch;
  const traderPdaIndex = opts.traderPdaIndex ?? 0;

  const marketParams = async (sym: string): Promise<OrderPacketMarketParams> => {
    await client.exchange.ready();
    const market = client.exchange.market(sym);
    if (!market) throw new Error(`unknown Phoenix market ${sym}`);
    return { tickSize: market.tickSize, baseLotsDecimals: market.baseLotsDecimals };
  };

  const buildReduce = async (p: Position, plan: FixPlan): Promise<KitInstruction[]> => {
    const { packet, closesPosition } = reduceOrderPacket(p, plan, await marketParams(p.symbol));
    const authority = p.wallet as Authority;
    const ixs: KitInstruction[] = [
      await client.ixs.buildPlaceMarketOrder({
        authority,
        symbol: toSymbol(p.symbol),
        orderPacket: packet,
        traderPdaIndex,
        traderSubaccountIndex: p.subaccountIndex,
      }),
    ];
    if (closesPosition && p.subaccountIndex !== CROSS_SUBACCOUNT_INDEX) {
      ixs.push(
        await client.ixs.buildTransferCollateralChildToParent({
          authority,
          traderPdaIndex,
          childSubaccountIndex: p.subaccountIndex,
        }),
      );
    }
    return ixs;
  };

  const buildAddCollateral = async (p: Position, plan: FixPlan): Promise<KitInstruction[]> => {
    const amount = usdcToNative(plan.collateralDelta);
    const authority = p.wallet as Authority;
    const route = collateralRoute(p, opts.isolatedCollateralSource);
    const deposit = async (subaccountIndex: number) =>
      (
        await client.ixs.buildDepositIxs({
          authority,
          amount,
          feePayer: authority,
          traderPdaIndex,
          traderSubaccountIndex: subaccountIndex,
        })
      ).instructions;
    const transfer = (dstSubaccountIndex: number) =>
      client.ixs.buildTransferCollateral({
        authority,
        traderPdaIndex,
        srcSubaccountIndex: CROSS_SUBACCOUNT_INDEX,
        dstSubaccountIndex,
        amount,
      });
    switch (route.kind) {
      case "deposit":
        return [...(await deposit(route.subaccountIndex))];
      case "transfer":
        return [await transfer(route.dstSubaccountIndex)];
      case "deposit_then_transfer":
        return [...(await deposit(CROSS_SUBACCOUNT_INDEX)), await transfer(route.dstSubaccountIndex)];
    }
  };

  const buildFixInstructions = async (p: Position, plan: FixPlan): Promise<KitInstruction[]> => {
    switch (plan.kind) {
      case "reduce":
        return buildReduce(p, plan);
      case "add_collateral":
        return buildAddCollateral(p, plan);
      default:
        throw new Error(`fix kind "${plan.kind}" is not built by the Phoenix tx builder`);
    }
  };

  return {
    buildFixInstructions,
    async buildFix(p: Position, plan: FixPlan): Promise<BuiltTx> {
      const ixs = await buildFixInstructions(p, plan);
      const recentBlockhash = await getLatestBlockhash(opts.rpcUrl, fetchImpl);
      const base64 = compileUnsignedTx(ixs, {
        feePayer: p.wallet,
        recentBlockhash,
        computeUnitLimit: opts.computeUnitLimit ?? DEFAULT_COMPUTE_UNIT_LIMIT,
      });
      const simulation = await simulateTransaction(opts.rpcUrl, base64, fetchImpl);
      return { base64, simulation };
    },
    dispose: () => client.dispose(),
  };
}
