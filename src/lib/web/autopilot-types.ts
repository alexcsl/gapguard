import type { Catalyst } from "@/lib/types";

/** How long before a catalyst Autopilot checks the position and sends the cut if it is still at risk. */
export const AUTOPILOT_LEAD_MINUTES = 60;

export type AutopilotStatus = "armed" | "sent" | "stood_down" | "cancelled" | "failed" | "expired";

export interface AutopilotOrder {
  symbol: string;
  sub: number;
  side: "long" | "short";
  cutPct: number;
  catalyst: { label: string; kind: Catalyst["kind"]; startsAt: string };
  fireFrom: string;
  armedAt: string;
  status: AutopilotStatus;
  note: string | null;
  signature: string | null;
  updatedAt: string;
}

export interface AutopilotRequest {
  wallet: string;
  symbol: string;
  sub: number;
  cutPct: number;
}

export type PrepareResponse =
  | { step: "create"; tx: string; rentSol: number }
  | { step: "sign"; armId: string; tx: string; order: AutopilotOrder; unitsConsumed: number | null };
