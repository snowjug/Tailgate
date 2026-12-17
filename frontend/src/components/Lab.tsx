import { lazy, Suspense } from "react";
import { ScreenLoading } from "./ScreenLoading";

const LabScreen = lazy(() => import("./lab/LabScreen"));

// The Lab loads on demand and reads everything from /api/evidence (or from the exported
// evidence in the static build).
export const Lab = () => (
  <Suspense fallback={<ScreenLoading />}>
    <LabScreen />
  </Suspense>
);
