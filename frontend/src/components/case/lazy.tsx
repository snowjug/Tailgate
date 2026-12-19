import { lazy, Suspense, type ComponentProps } from "react";

// The Case report is read after a run, not to start one: it loads the first time it is asked for,
// like the "What changed" sheet.
const Sheet = lazy(() =>
  import("./CaseReportSheet").then((module) => ({
    default: module.CaseReportSheet,
  })),
);

export function CaseReportSheetLazy(props: ComponentProps<typeof Sheet>) {
  return (
    <Suspense fallback={null}>
      <Sheet {...props} />
    </Suspense>
  );
}
