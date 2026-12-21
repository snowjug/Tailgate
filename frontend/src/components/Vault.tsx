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
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { vaultWords } from "../copy/vault";
import { fill } from "../copy/template";
import { useView } from "../copy/view";
import { fromRecording } from "../lib/bank";
import { opsOf, opsState, type StepTarget } from "../lib/memoryOps";
import type { RunView } from "../lib/runView";
import { useBank, type BankScope } from "../session/useBank";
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
  const lang = useView();
  const plain = lang === "plain";
  const words = vaultWords(lang);
  const live = !replay && online;
  const settled = view
    ? ["completed", "failed", "interrupted"].includes(view.phase)
    : false;
  // Mine draws the visitor's own bank; the shared one is the default for everyone.
  const [scope, setScope] = useState<BankScope>("curated");
  const {
    state,
    refresh,
    visitor: known,
  } = useBank(live, `${view?.id ?? ""}:${settled}`, scope);
  const visitor = live ? known : null;
  const recorded = useMemo(() => fromRecording(views), [views]);
  const rows = useMemo(() => opsOf(view?.events ?? []), [view]);
  const [mode, setMode] = useState<SceneMode>("constellation");
  const [selection, setSelection] = useState<string | null>(null);
  // How far the map is raised so the node being read stays above the sheet.
  const [lift, setLift] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  // A server that stops offering a bank of their own takes the visitor back to the shared one.
  useEffect(() => {
    if (scope === "own" && known && known.mode !== "per-visitor")
      setScope("curated");
  }, [scope, known]);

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
        lang,
        onSelect: openPlain,
        onOpenStep,
      })
    : null;

  const directive = data?.directives[0];
  // The sheet is outside the page shell, which stacks above the rail and the dock; .vault keeps its
  // styles and tokens.
  const sheet = described
    ? createPortal(
        <div className="vault v-portal" data-view={lang}>
          <div className="v-scrim" aria-hidden="true" onClick={close} />
          <Drawer
            selection={selection ?? ""}
            title={described.title}
            icon={described.icon}
            tone={described.tone}
            technical={plain && described.technical}
            onClose={close}
          >
            {described.body}
          </Drawer>
        </div>,
        document.body,
      )
    : null;
  const howTo = (kind: string) => () => setSelection(`howto:${kind}`);
  // The button says what it shows (the name of the rule), so its name begins with what is said on
  // it: a name that leaves out the visible words fails a person who speaks to the page.
  const lockName = plain
    ? words.lock.label
    : `${words.lock.label}: ${directive ? directive.name : words.lock.none}`;
  const states = words.states;
  const stage = (() => {
    if (replay && !recorded.lessons.length) {
      // A saved example that finished and saved lessons: the Results said so, so this says why
      // the notebook is not here to look at.
      const saved = plain
        ? views.reduce(
            (sum, item) =>
              sum + (item?.phase === "completed" ? item.retained.length : 0),
            0,
          )
        : 0;
      return (
        <VaultState
          icon={Orbit}
          words={
            saved > 0
              ? {
                  ...states.replaySaved,
                  text: fill(states.replaySaved.text, { n: saved }),
                }
              : states.replayEmpty
          }
          onAction={onRecorded}
        />
      );
    }
    if (!replay && checking && !online) return <VaultSkeleton />;
    if (!replay && !online)
      return (
        <VaultState
          icon={staticPage ? Orbit : CloudOff}
          words={staticPage ? states.staticPage : states.offline}
          onAction={onRecorded}
          actionIcon={Play}
        />
      );
    if (!replay && state.phase === "loading" && !data) return <VaultSkeleton />;
    if (!replay && state.phase === "unavailable")
      return scope === "own" ? (
        <VaultState
          icon={KeyRound}
          words={states.unavailableOwn}
          onAction={() => setScope("curated")}
        />
      ) : (
        <VaultState
          icon={KeyRound}
          words={states.unavailable}
          onAction={plain ? onRecorded : howTo("unconfigured")}
          actionIcon={plain ? Play : undefined}
          onSecondary={onRecorded}
          secondaryIcon={Play}
          onInfo={howTo("unconfigured")}
        />
      );
    if (!replay && state.phase === "failed")
      return (
        <VaultState
          icon={ServerOff}
          tone="rose"
          words={states.failed}
          onAction={refresh}
          actionIcon={RefreshCw}
          onSecondary={onRecorded}
          secondaryIcon={Play}
        />
      );
    if (!data)
      return scope === "own" ? (
        <VaultState
          icon={PackageOpen}
          words={states.emptyOwn}
          onAction={onStudio}
          actionIcon={Play}
        />
      ) : (
        <VaultState
          icon={PackageOpen}
          words={states.noBank}
          onAction={onStudio}
          actionIcon={Play}
          onInfo={howTo("nobank")}
        />
      );
    if (!data.lessons.length)
      return (
        <VaultState
          icon={Orbit}
          words={scope === "own" ? states.emptyOwn : states.empty}
          onAction={onStudio}
          actionIcon={Play}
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
    <div className="vault" ref={root} onKeyDown={onKeyDown} data-view={lang}>
      <VaultHeader
        // A saved example that left no lessons to look at shows no totals in Plain: three zeros would
        // read as an empty notebook beside the Results, which said lessons were saved.
        data={plain && replay && !recorded.lessons.length ? null : data}
        bank={bank}
        provenance={
          replay ? "recorded" : state.phase === "ready" ? "live" : null
        }
        source={view?.source ?? null}
        refreshing={state.phase === "ready" && state.refreshing}
        loading={
          !replay && (live ? state.phase === "loading" : checking && !online)
        }
        mode={mode}
        onMode={setMode}
        scope={scope}
        visitor={visitor}
        onScope={setScope}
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
          {plain && data && data.lessons.length > 0 && (
            <p className="v-hint">
              {mode === "list" ? words.hintList : words.hint}
            </p>
          )}
          {stage}
          {data && data.origin === "live" && (
            <button
              type="button"
              className="v-lock"
              data-opener="lock"
              aria-label={lockName}
              title={lockName}
              onClick={(event) => open("lock", event.currentTarget)}
            >
              {directive ? (
                <Lock size={16} aria-hidden="true" />
              ) : (
                <LockOpen size={16} aria-hidden="true" />
              )}
              {plain ? (
                <span className="v-lock-text">{words.lock.label}</span>
              ) : (
                <code>{directive ? directive.name : words.lock.none}</code>
              )}
            </button>
          )}
        </div>
      </div>
      {sheet}
    </div>
  );
}
