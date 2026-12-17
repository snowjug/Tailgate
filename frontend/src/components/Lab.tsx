import { lazy, Suspense, type FC } from "react";
import type { Health } from "../types";
import { ScreenLoading } from "./ScreenLoading";

const LabScreen = lazy(() => import("./lab/LabScreen"));

// The Lab loads on demand. App still passes the health it already has, but the Lab reads
// everything from /api/evidence (or from the exported evidence in the static build).
export const Lab: FC<{ health: Health | null }> = () => (
  <Suspense fallback={<ScreenLoading />}>
    <LabScreen />
  </Suspense>
);
