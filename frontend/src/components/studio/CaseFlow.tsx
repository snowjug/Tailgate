import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import {
  answerOf,
  assumptionsProblem,
  assumptionsToSend,
  caseLimits,
  casePrivacy,
  decisionForCase,
  expiresInMinutes,
  suggestedValues,
  type Given,
} from "../../lib/cases";
import { describeError, type FriendlyError } from "../../lib/errors";
import { pairBlock, type MemoryChoice } from "../../lib/memoryModes";
import { modelLabel, quotaOf } from "../../lib/providers";
import type { CaseAnalysis, Decision, Health, RealProvider } from "../../types";
import { CaseCard } from "./CaseCard";
import { CaseComposer, type Agents } from "./CaseComposer";
import { CaseQuestions } from "./CaseQuestions";

type Stage = "write" | "reading" | "questions" | "card";

// A reading that takes longer than this is a model thinking, and the page says so.
const SLOW_MS = 8_000;

// Your own case, from the text to the card: write it, have it read once, answer a few optional
// questions, see what would be proved and what cannot be, then start. The text and the choice of
// agents live in the Home (so picking a world and coming back loses neither); the rest lives here.
export function CaseFlow({
  health,
  text,
  onText,
  agents,
  onAgents,
  real,
  realModels,
  realDisabled,
  realTitle,
  busy,
  onStart,
  onPickWorld,
}: {
  health: Health | null;
  text: string;
  onText: (value: string) => void;
  agents: Agents;
  onAgents: (value: Agents) => void;
  real: RealProvider | null;
  realModels: string[];
  realDisabled: boolean;
  realTitle: string;
  busy: boolean;
  onStart: (decision: Decision, pair: boolean) => void;
  onPickWorld: () => void;
}) {
  const limits = caseLimits(health);
  const [stage, setStage] = useState<Stage>("write");
  const [analysis, setAnalysis] = useState<CaseAnalysis | null>(null);
  const [given, setGiven] = useState<Record<string, Given>>({});
  // What was typed in each assumption box (the analyst's proposals start there), as text.
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<FriendlyError | null>(null);
  const [slow, setSlow] = useState(false);
  const [chosenMemory, setChosenMemory] = useState<MemoryChoice | null>(null);
  // Back at the text from a later screen: its button is gone, so the text takes the focus.
  const [returned, setReturned] = useState(false);
  // Only the latest reading may land: editing the case or leaving the gate drops an older one.
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );
  useEffect(() => {
    if (stage !== "reading") return;
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [stage]);

  const provider = agents === "real" && real ? real : "scripted";
  const analyze = useCallback(() => {
    const mine = ++latest.current;
    setProblem(null);
    setStage("reading");
    api
      .analyzeCase(text.trim(), provider)
      .then((reading) => {
        if (latest.current !== mine) return;
        setAnalysis(reading);
        setGiven({});
        setValues(suggestedValues(reading));
        setChosenMemory(null);
        setStage(reading.questions.length ? "questions" : "card");
      })
      .catch((error: unknown) => {
        if (latest.current !== mine) return;
        setProblem(describeError(error, "run"));
        setStage("write");
      });
  }, [provider, text]);

  const edit = () => {
    latest.current += 1;
    setProblem(null);
    setReturned(true);
    setStage("write");
  };

  const memoryReady = health?.memory_configured === true;
  const remaining =
    provider !== "scripted" && real
      ? (quotaOf(health, real)?.remaining ?? null)
      : null;
  const pairWhy = pairBlock(health, {
    real: provider !== "scripted",
    remaining,
  });
  const memoryWhy = memoryReady ? "" : "No Hindsight key on this server.";
  const wanted = chosenMemory ?? (memoryReady ? "on" : "off");
  const memory: MemoryChoice = !memoryReady
    ? "off"
    : wanted === "both" && pairWhy
      ? "on"
      : wanted;

  function start() {
    if (!analysis) return;
    if (assumptionsProblem(analysis, values)) return;
    if (expiresInMinutes(analysis, Date.now()) <= 0) {
      setProblem(
        describeError(
          new ApiError(410, "The reading expired.", "case_gone"),
          "run",
        ),
      );
      setReturned(true);
      setStage("write");
      return;
    }
    const answers = analysis.questions.flatMap((question) => {
      const answer = answerOf(given[question.id]);
      return answer ? [{ id: question.id, answer }] : [];
    });
    onStart(
      decisionForCase(
        analysis,
        answers,
        memory === "on",
        assumptionsToSend(analysis, values),
      ),
      memory === "both",
    );
  }

  if (stage === "questions" && analysis)
    return (
      <CaseQuestions
        analysis={analysis}
        limits={limits}
        given={given}
        onGiven={(id, value) => setGiven((all) => ({ ...all, [id]: value }))}
        onContinue={() => setStage("card")}
        onSkip={() => {
          setGiven({});
          setStage("card");
        }}
      />
    );
  if (stage === "card" && analysis)
    return (
      <CaseCard
        analysis={analysis}
        answered={
          analysis.questions.filter(
            (question) => answerOf(given[question.id]) !== "",
          ).length
        }
        health={health}
        values={values}
        onValue={(knob, text) => setValues((all) => ({ ...all, [knob]: text }))}
        memory={memory}
        memoryReasons={{
          on: memoryWhy,
          both: memoryWhy || pairWhy || undefined,
        }}
        onMemory={setChosenMemory}
        busy={busy}
        onStart={start}
        onEdit={edit}
        onPickWorld={onPickWorld}
      />
    );
  return (
    <CaseComposer
      text={text}
      onText={onText}
      limits={limits}
      agents={agents}
      onAgents={onAgents}
      realName={real ? modelLabel(real, realModels.slice(0, 1)) : null}
      realDisabled={realDisabled}
      realTitle={realTitle}
      privacy={casePrivacy(health, provider)}
      reading={stage === "reading"}
      slow={slow}
      problem={problem}
      returned={returned}
      onAnalyze={analyze}
    />
  );
}
