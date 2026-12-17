import { lazy, Suspense, type FC } from "react";
import type { Health } from "../types";
import { LabSkeleton } from "./lab/LabSkeleton";

const LabScreen = lazy(() => import("./lab/LabScreen"));

// The Lab loads on demand. App still passes the health it already has, but the Lab reads
// everything from /api/evidence.
export const Lab: FC<{ health: Health | null }> = () => (
  <Suspense fallback={<LabSkeleton />}>
    <LabScreen />
  </Suspense>
);
