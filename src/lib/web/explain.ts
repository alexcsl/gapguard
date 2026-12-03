import {
  EMBER_PROGRAM_ADDRESS,
  FLAME_PROGRAM_ADDRESS,
  FLICKER_PROGRAM_ADDRESS,
  PHOENIX_PROGRAM_ADDRESS,
  SPL_TOKEN_PROGRAM_ADDRESS,
  decodeProgramError,
} from "@ellipsis-labs/rise";
import type { BuiltTx } from "@/lib/types";
import type { SimulationExplanation } from "./api-types";

const PROGRAM_NAMES: Record<string, string> = {
  [PHOENIX_PROGRAM_ADDRESS]: "Phoenix",
  [EMBER_PROGRAM_ADDRESS]: "Ember",
  [FLAME_PROGRAM_ADDRESS]: "Flame",
  [FLICKER_PROGRAM_ADDRESS]: "Flicker",
  [SPL_TOKEN_PROGRAM_ADDRESS]: "SPL Token",
  ComputeBudget111111111111111111111111111111: "Compute Budget",
};

const PLAIN: Record<string, string> = {
  "Ember:6028": "Not enough USDC in the wallet to deposit this amount.",
  "SPL Token:1": "Not enough USDC in the wallet to deposit this amount.",
};

const TX_ERRORS: Record<string, string> = {
  AccountNotFound: "The wallet has no SOL to pay the network fee.",
  InsufficientFundsForFee: "The wallet has no SOL to pay the network fee.",
  BlockhashNotFound: "The transaction expired before simulation. Simulate again.",
  InsufficientFundsForRent: "The wallet needs a little more SOL to cover account rent.",
};

const FAILED = /^Program (\w+) failed: custom program error: (0x[0-9a-f]+)/i;

function readableName(name: string): string {
  return name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
}

function keyLogLine(logs: string[], failed: boolean): string | null {
  const body = logs
    .filter((l) => l.startsWith("Program log:") && !l.startsWith("Program log: Instruction:"))
    .map((l) => l.slice("Program log: ".length));
  if (failed) {
    const error = body.find((l) => /error|insufficient|fail/i.test(l));
    if (error) return error;
    return logs.find((l) => / failed: /.test(l)) ?? null;
  }
  return body.find((l) => l.startsWith("Phoenix")) ?? body.at(-1) ?? null;
}

export function explainSimulation(sim: BuiltTx["simulation"]): SimulationExplanation {
  const keyLog = keyLogLine(sim.logs, !sim.ok);
  if (sim.ok) {
    return { headline: "Simulation passed", detail: "The transaction executes on mainnet as built.", keyLog, program: null, errorName: null };
  }
  const failure = sim.logs.map((l) => FAILED.exec(l)).find((m) => m !== null);
  if (failure) {
    const [, address, hex] = failure;
    const code = parseInt(hex, 16);
    const program = PROGRAM_NAMES[address] ?? `${address.slice(0, 4)}...${address.slice(-4)}`;
    const decoded = decodeProgramError(address as Parameters<typeof decodeProgramError>[0], code);
    const plain = PLAIN[`${program}:${code}`];
    const detail = plain ?? (decoded ? `${decoded.message} (${readableName(decoded.name)}).` : `${program} rejected the transaction.`);
    return {
      headline: `${program} error ${code}`,
      detail,
      keyLog,
      program,
      errorName: decoded?.name ?? null,
    };
  }
  const known = Object.keys(TX_ERRORS).find((k) => sim.error?.includes(k));
  return {
    headline: "Simulation failed",
    detail: known ? TX_ERRORS[known] : sim.error ?? "The RPC returned no error detail.",
    keyLog,
    program: null,
    errorName: known ?? null,
  };
}
