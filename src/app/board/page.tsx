import type { Metadata } from "next";
import { BoardView } from "@/components/board-view";

export const metadata: Metadata = {
  title: "Markets: gap risk for Phoenix stock and commodity perps",
  description: "Next earnings and weekend closes for every Phoenix equity and commodity perp, with the leverage that survived every past gap.",
};

export default function BoardPage() {
  return <BoardView />;
}
