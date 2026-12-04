import type { Metadata } from "next";
import { RecordView } from "@/components/record-view";

export const metadata: Metadata = {
  title: "Track record",
  description: "Gapguard's verdict on every known Phoenix trader position before each event, checked against what the price did.",
};

export default function RecordPage() {
  return <RecordView />;
}
