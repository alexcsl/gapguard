export interface ReplayEvent {
  id: string;
  symbol: string;
  name: string;
  date: string;
  time: "amc" | "bmo";
  side: "long" | "short";
}

export const REPLAY_EVENTS: ReplayEvent[] = [
  { id: "CRM-2026-12-02", symbol: "CRM", name: "Salesforce", date: "2026-12-02", time: "amc", side: "long" },
  { id: "CRDO-2026-12-01", symbol: "CRDO", name: "Credo", date: "2026-12-01", time: "amc", side: "long" },
  { id: "SNOW-2026-12-02", symbol: "SNOW", name: "Snowflake", date: "2026-12-02", time: "amc", side: "short" },
  { id: "MRVL-2026-12-01", symbol: "MRVL", name: "Marvell", date: "2026-12-01", time: "amc", side: "long" },
];

export const findReplayEvent = (symbol: string, date: string) =>
  REPLAY_EVENTS.find((e) => e.symbol === symbol.toUpperCase() && e.date === date);
