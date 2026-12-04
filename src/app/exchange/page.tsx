import type { Metadata } from "next";
import { ExchangeView } from "@/components/exchange-view";

export const metadata: Metadata = {
  title: "Phoenix gap exposure",
  description: "How much open Phoenix trader notional faces earnings, weekend closes and macro releases in the next 7 days.",
};

export default function ExchangePage() {
  return <ExchangeView />;
}
