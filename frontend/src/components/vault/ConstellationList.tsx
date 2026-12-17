import { BookOpen, Repeat2, Sparkles } from "lucide-react";
import type { BankObservation } from "../../types";
import type { VaultData } from "../../lib/bank";
import {
  lessonKey,
  observationKey,
  observationsByClass,
} from "../../lib/constellation";
import { classGlyph, compareClasses, domainGlyph } from "../../lib/glyphs";

interface Props {
  data: VaultData;
  selected: string | null;
  onOpen: (key: string, opener: Element) => void;
}

// The same bank as a plain list, grouped by failure class, for keyboards and screen readers.
export function ConstellationList({ data, selected, onOpen }: Props) {
  const { byClass, loose } = observationsByClass(data);
  const classes = [...new Set(data.lessons.map((l) => l.failureClass))].sort(
    compareClasses,
  );

  const observationRows = (items: BankObservation[]) => (
    <details className="v-more">
      <summary>
        <Sparkles size={16} aria-hidden="true" />
        Observations <span className="v-count">{items.length}</span>
      </summary>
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
        const { icon: Icon, label } = classGlyph(failureClass);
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
                const { icon: Domain, label: domain } = domainGlyph(
                  lesson.domain,
                );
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
                      <span className="v-row-text">{lesson.text}</span>
                      <span className="chip" title={domain}>
                        <Domain size={14} aria-hidden="true" />
                        <span className="sr-only">{domain}</span>
                      </span>
                      {lesson.reuse.length > 0 && (
                        <span className="chip violet">
                          <Repeat2 size={14} aria-hidden="true" />
                          {lesson.reuse.length}
                          <span className="sr-only"> reuses</span>
                        </span>
                      )}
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
        <section aria-label="Unlinked observations">
          <h3>
            <Sparkles size={18} aria-hidden="true" />
            Unlinked
          </h3>
          {observationRows(loose)}
        </section>
      )}
    </div>
  );
}
