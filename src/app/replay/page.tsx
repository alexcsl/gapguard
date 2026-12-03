import type { Metadata } from "next";
import { Suspense } from "react";
import { ReplayView } from "@/components/replay-view";

export const metadata: Metadata = { title: "Replay" };

export default function ReplayPage() {
  return (
    <Suspense>
      <ReplayView />
    </Suspense>
  );
}
