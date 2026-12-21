import { lazy, Suspense, type ComponentProps } from "react";
import { skeletonWords } from "../../copy/memory";
import { useView } from "../../copy/view";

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

// What shows while a section's code is fetched: its place and shape, so nothing jumps when it
// arrives, and a sentence for a screen reader.
function Placeholder({ kind }: { kind: "block" | "pair" }) {
  const words = skeletonWords(useView())[kind];
  return (
    <section
      className={`${kind === "block" ? "memory-block" : "pair-compare"} glass memory-skeleton`}
      aria-busy="true"
      data-testid="memory-skeleton"
    >
      <p className="sr-only" role="status">
        {words}
      </p>
      <div className="skeleton" />
      <div className="skeleton" />
      <div className="skeleton" />
    </section>
  );
}

export function MemoryBlockLazy(props: ComponentProps<typeof Block>) {
  return (
    <Suspense fallback={<Placeholder kind="block" />}>
      <Block {...props} />
    </Suspense>
  );
}

export function PairCompareLazy(props: ComponentProps<typeof Compare>) {
  return (
    <Suspense fallback={<Placeholder kind="pair" />}>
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
