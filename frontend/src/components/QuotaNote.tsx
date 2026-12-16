import { Gauge } from "lucide-react";
import { quotaDetail, quotaLine } from "../lib/quota";
import type { Quota } from "../types";

// The server only learns the quota from Groq's response headers, so this is an estimate.
export function QuotaNote({ quota }: { quota: Quota | null | undefined }) {
  const line = quotaLine(quota);
  if (!line) return null;
  return (
    <p className="quota-note" title={quotaDetail(quota) ?? undefined}>
      <Gauge size={14} aria-hidden="true" />
      <span>
        {line} <span className="estimate">(estimate)</span>
      </span>
      <span className="sr-only">. {quotaDetail(quota)}</span>
    </p>
  );
}
