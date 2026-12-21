import { BookOpen, Repeat2, Sparkles } from "lucide-react";
import { usedLine, vaultWords } from "../../copy/vault";
import { useView } from "../../copy/view";
import type { BankObservation } from "../../types";
import type { VaultData } from "../../lib/bank";
import {
  lessonKey,
  observationKey,
  observationsByClass,
} from "../../lib/constellation";
import { formatWhen } from "../../lib/format";
import { classGlyph, compareClasses, domainGlyph } from "../../lib/glyphs";
import { classLabel, lessonSentence, situationLabel, testLabel } from "./words";

interface Props {
  data: VaultData;
  selected: string | null;
  onOpen: (key: string, opener: Element) => void;
}

// The same bank as a plain list, grouped by failure class, for keyboards and screen readers.
export function ConstellationList({ data, selected, onOpen }: Props) {
  const view = useView();
  const plain = view === "plain";
  const words = vaultWords(view);
  const { byClass, loose } = observationsByClass(data);
  const classes = [...new Set(data.lessons.map((l) => l.failureClass))].sort(
    compareClasses,
  );

  // What an AI wrote stays in a block that says so: it is a guess, and it was not tested.
  const observationRows = (items: BankObservation[]) => (
    <details className="v-more" data-ai-notes={plain ? "true" : undefined}>
      <summary>
        <Sparkles size={16} aria-hidden="true" />
        {words.listLessons.patterns}{" "}
        <span className="v-count">{items.length}</span>
      </summary>
      {plain && <p className="v-ai-lead">{words.tip.pattern}</p>}
      <ul>
        {items.map((item) => {
          const key = observationKey(item.id);
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`v-row v-row-observation${selected === key ? " is-selected" : ""}`}
                aria-pressed={selected === key}
                data-opener={key}
                onClick={(event) => onOpen(key, event.currentTarget)}
              >
                <Sparkles size={16} aria-hidden="true" />
                <span className="v-row-text">{item.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );

  return (
    <div className="v-list" data-testid="vault-list">
      {classes.map((failureClass) => {
        const { icon: Icon } = classGlyph(failureClass);
        const label = classLabel(view, failureClass);
        const lessons = data.lessons.filter(
          (lesson) => lesson.failureClass === failureClass,
        );
        const observations = byClass.get(failureClass) ?? [];
        return (
          <section key={failureClass} aria-label={label}>
            <h3>
              <Icon size={18} aria-hidden="true" />
              {label}
              <span className="v-count">{lessons.length}</span>
            </h3>
            <ul>
              {lessons.map((lesson) => {
                const { icon: Domain } = domainGlyph(lesson.domain);
                const place = situationLabel(view, lesson.domain);
                const key = lessonKey(lesson.id);
                return (
                  <li key={lesson.id}>
                    <button
                      type="button"
                      className={`v-row v-row-lesson${selected === key ? " is-selected" : ""}`}
                      aria-pressed={selected === key}
                      data-opener={key}
                      onClick={(event) => onOpen(key, event.currentTarget)}
                    >
                      <BookOpen size={16} aria-hidden="true" />
                      {plain ? (
                        <span className="v-row-main">
                          <span className="v-row-text">
                            {lessonSentence(view, lesson)}
                          </span>
                          <span className="v-row-meta">
                            <Domain size={14} aria-hidden="true" />
                            {[
                              place,
                              lesson.testId && testLabel(view, lesson.testId),
                              formatWhen(lesson.createdAt),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      ) : (
                        <span className="v-row-text">{lesson.text}</span>
                      )}
                      {!plain && (
                        <span className="chip" title={place}>
                          <Domain size={14} aria-hidden="true" />
                          <span className="sr-only">{place}</span>
                        </span>
                      )}
                      {lesson.reuse.length > 0 &&
                        (plain ? (
                          <span className="chip violet">
                            <Repeat2 size={14} aria-hidden="true" />
                            {usedLine(lesson.reuse.length)}
                          </span>
                        ) : (
                          <span className="chip violet">
                            <Repeat2 size={14} aria-hidden="true" />
                            {lesson.reuse.length}
                            <span className="sr-only"> reuses</span>
                          </span>
                        ))}
                    </button>
                  </li>
                );
              })}
            </ul>
            {observations.length > 0 && observationRows(observations)}
          </section>
        );
      })}
      {loose.length > 0 && (
        <section aria-label={words.listLessons.looseLabel}>
          <h3>
            <Sparkles size={18} aria-hidden="true" />
            {words.listLessons.loose}
          </h3>
          {observationRows(loose)}
        </section>
      )}
    </div>
  );
}
