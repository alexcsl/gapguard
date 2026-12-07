import type { Metadata } from "next";
import { Suspense } from "react";
import { ReplayView } from "@/components/replay-view";
import { Panel, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Replay" };

function ReplayFallback() {
  return (
    <div className="space-y-5 pt-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tighter sm:text-4xl">Replay an earnings gap</h1>
        <p className="max-w-2xl text-sm text-muted">
          A simulated 10x position opened at the last Phoenix mark before the report, played through the hourly mark price.
          Compare the original with the fixes Gapguard would have offered before the close.
        </p>
      </div>
      <Panel className="space-y-3 p-4">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-72 w-full" />
      </Panel>
    </div>
  );
}

export default function ReplayPage() {
  return (
    <Suspense fallback={<ReplayFallback />}>
      <ReplayView />
    </Suspense>
  );
}
