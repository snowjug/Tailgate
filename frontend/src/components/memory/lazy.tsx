import { lazy, Suspense, type ComponentProps } from "react";

// The memory block, the pair comparison and the "What changed" sheet are read after a run, not to
// start one: each loads when it is first shown, like the graph and the Vault.
const Block = lazy(() =>
  import("./MemoryBlockFor").then((module) => ({
    default: module.MemoryBlockFor,
  })),
);
const Compare = lazy(() =>
  import("./PairCompare").then((module) => ({ default: module.PairCompare })),
);
const Sheet = lazy(() =>
  import("./ChangesSheet").then((module) => ({ default: module.ChangesSheet })),
);

export function MemoryBlockLazy(props: ComponentProps<typeof Block>) {
  return (
    <Suspense fallback={null}>
      <Block {...props} />
    </Suspense>
  );
}

export function PairCompareLazy(props: ComponentProps<typeof Compare>) {
  return (
    <Suspense fallback={null}>
      <Compare {...props} />
    </Suspense>
  );
}

export function ChangesSheetLazy(props: ComponentProps<typeof Sheet>) {
  return (
    <Suspense fallback={null}>
      <Sheet {...props} />
    </Suspense>
  );
}
