import {
  CloudOff,
  KeyRound,
  Lock,
  LockOpen,
  Orbit,
  PackageOpen,
  Play,
  RefreshCw,
  ServerOff,
} from "lucide-react";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { fromRecording } from "../lib/bank";
import { opsOf, opsState, type StepTarget } from "../lib/memoryOps";
import type { RunView } from "../lib/runView";
import { useBank } from "../session/useBank";
import { Constellation } from "./vault/Constellation";
import { ConstellationList } from "./vault/ConstellationList";
import { describeSelection } from "./vault/details";
import { Drawer } from "./vault/Drawer";
import { OpsStrip } from "./vault/OpsStrip";
import { VaultHeader, type SceneMode } from "./vault/VaultHeader";
import { VaultSkeleton, VaultState } from "./vault/VaultState";

interface Props {
  replay: boolean;
  online: boolean;
  // The backend has not answered yet: it is not known to be offline, so the Vault does not say so.
  checking?: boolean;
  // The Pages build: there is no backend to read a live bank from, only recordings.
  staticPage?: boolean;
  view: RunView | null;
  views: (RunView | null)[];
  onRecorded: () => void;
  onStudio: () => void;
  // Without it the drawer simply offers no link into the Arena or the Battle Room.
  onOpenStep?: (target: StepTarget) => void;
}

export function Vault({
  replay,
  online,
  checking = false,
  staticPage = false,
  view,
  views,
  onRecorded,
  onStudio,
  onOpenStep,
}: Props) {
  const live = !replay && online;
  const settled = view
    ? ["completed", "failed", "interrupted"].includes(view.phase)
    : false;
  const { state, refresh } = useBank(live, `${view?.id ?? ""}:${settled}`);
  const recorded = useMemo(() => fromRecording(views), [views]);
  const rows = useMemo(() => opsOf(view?.events ?? []), [view]);
  const [mode, setMode] = useState<SceneMode>("constellation");
  const [selection, setSelection] = useState<string | null>(null);
  // How far the map is raised so the node being read stays above the sheet.
  const [lift, setLift] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  const data = replay
    ? recorded
    : state.phase === "ready" || state.phase === "loading"
      ? state.data
      : null;
  const bank = replay
    ? recorded.bank
    : state.phase === "ready"
      ? state.bank
      : null;

  const open = useCallback((key: string, element: Element) => {
    opener.current = element;
    setSelection(key);
  }, []);
  const close = useCallback(() => {
    const target =
      (selection &&
        root.current?.querySelector(`[data-opener="${selection}"]`)) ||
      opener.current;
    opener.current = null;
    setSelection(null);
    if (target instanceof HTMLElement || target instanceof SVGElement)
      target.focus({ preventScroll: true });
  }, [selection]);
  const openPlain = useCallback((key: string) => setSelection(key), []);

  // The sheet covers the lower part of the screen, so the map rises until the node is above it.
  useLayoutEffect(() => {
    if (!selection) return setLift(0);
    const node = root.current?.querySelector(`[data-opener="${selection}"]`);
    const sheet = document.querySelector<HTMLElement>(
      '[data-testid="vault-drawer"]',
    );
    if (!node || !sheet) return;
    const bottom = node.getBoundingClientRect().bottom + lift;
    const clear = window.innerHeight - sheet.offsetHeight - 16;
    setLift(Math.max(0, bottom - clear));
    // Only a new selection moves the map; the lift it causes must not feed back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && selection) {
      event.stopPropagation();
      close();
    }
  };

  const described = selection
    ? describeSelection(selection, {
        data,
        bank,
        rows,
        view,
        onSelect: openPlain,
        onOpenStep,
      })
    : null;

  const directive = data?.directives[0];
  // The sheet is outside the page shell, which stacks above the rail and the dock; .vault keeps its
  // styles and tokens.
  const sheet = described
    ? createPortal(
        <div className="vault v-portal">
          <div className="v-scrim" aria-hidden="true" onClick={close} />
          <Drawer
            selection={selection ?? ""}
            title={described.title}
            icon={described.icon}
            tone={described.tone}
            onClose={close}
          >
            {described.body}
          </Drawer>
        </div>,
        document.body,
      )
    : null;
  const stage = (() => {
    if (replay && !recorded.lessons.length)
      return (
        <VaultState
          icon={Orbit}
          title="No lessons yet"
          action={{ label: "Replay the story", onClick: onRecorded }}
        />
      );
    if (!replay && checking && !online) return <VaultSkeleton />;
    if (!replay && !online)
      return staticPage ? (
        <VaultState
          icon={Orbit}
          title="No lessons yet"
          note="No live bank on this page"
          action={{
            label: "Open recorded demo",
            onClick: onRecorded,
            icon: Play,
          }}
        />
      ) : (
        <VaultState
          icon={CloudOff}
          title="Backend offline"
          action={{
            label: "Open recorded demo",
            onClick: onRecorded,
            icon: Play,
          }}
        />
      );
    if (!replay && state.phase === "loading" && !data) return <VaultSkeleton />;
    if (!replay && state.phase === "unavailable")
      return (
        <VaultState
          icon={KeyRound}
          title="Memory not configured"
          action={{
            label: "How to enable",
            onClick: () => setSelection("howto:unconfigured"),
          }}
          secondary={{ label: "Watch demo", onClick: onRecorded, icon: Play }}
        />
      );
    if (!replay && state.phase === "failed")
      return (
        <VaultState
          icon={ServerOff}
          tone="rose"
          title="Hindsight did not answer"
          note="Nothing invented"
          action={{ label: "Try again", onClick: refresh, icon: RefreshCw }}
          secondary={{ label: "Watch demo", onClick: onRecorded, icon: Play }}
        />
      );
    if (!data)
      return (
        <VaultState
          icon={PackageOpen}
          title="No bank yet"
          action={{
            label: "Run with Memory ON",
            onClick: onStudio,
            icon: Play,
          }}
          info={{
            label: "Why there is no bank",
            onClick: () => setSelection("howto:nobank"),
          }}
        />
      );
    if (!data.lessons.length)
      return (
        <VaultState
          icon={Orbit}
          title="No lessons yet"
          action={{
            label: "Run with Memory ON",
            onClick: onStudio,
            icon: Play,
          }}
        />
      );
    return mode === "list" ? (
      <ConstellationList data={data} selected={selection} onOpen={open} />
    ) : (
      <Constellation
        data={data}
        selected={selection}
        onOpen={open}
        lift={lift}
      />
    );
  })();

  return (
    <div className="vault" ref={root} onKeyDown={onKeyDown}>
      <VaultHeader
        data={data}
        bank={bank}
        provenance={
          replay ? "recorded" : state.phase === "ready" ? "live" : null
        }
        source={view?.source ?? null}
        refreshing={state.phase === "ready" && state.refreshing}
        mode={mode}
        onMode={setMode}
        onAbout={() => setSelection("about")}
        onReads={() => setSelection("reads")}
        onRefresh={live ? refresh : null}
      />
      <OpsStrip
        rows={rows}
        state={opsState(view, rows)}
        view={view}
        origin={replay ? "recorded" : "live"}
        selected={selection}
        onOpen={open}
        onRecorded={onRecorded}
      />
      <div className="v-stage">
        <div className="v-scene">
          {stage}
          {data && data.origin === "live" && (
            <button
              type="button"
              className="v-lock"
              data-opener="lock"
              aria-label="Directive and missions"
              title="Directive and missions"
              onClick={(event) => open("lock", event.currentTarget)}
            >
              {directive ? (
                <Lock size={16} aria-hidden="true" />
              ) : (
                <LockOpen size={16} aria-hidden="true" />
              )}
              <code>{directive ? directive.name : "no directive"}</code>
            </button>
          )}
        </div>
      </div>
      {sheet}
    </div>
  );
}
