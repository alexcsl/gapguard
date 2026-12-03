import type { Metadata } from "next";
import { MarketView } from "@/components/market-view";

type Props = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  const title = `${symbol} gap risk on Phoenix`;
  const description = `How often ${symbol} has moved far enough at earnings and weekend closes to liquidate a leveraged Phoenix position.`;
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default async function MarketPage({ params }: Props) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  return <MarketView symbol={symbol} />;
}
