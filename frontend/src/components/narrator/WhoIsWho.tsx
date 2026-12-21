import { NARRATOR } from "../../copy/narrator";
import { ROLE_IDS, wordsFor } from "../../copy/words";
import { useView } from "../../copy/view";
import { ROLE_ICON } from "./roleIcons";

// "Who's who": the five players of the story and what each one does, one line each. The Referee
// says it once: a program, not an AI, so it cannot be talked into a verdict.
export function WhoIsWho({ onClose }: { onClose: () => void }) {
  const words = wordsFor(useView());
  return (
    <section
      className="who"
      aria-label={NARRATOR.whoIsTitle}
      data-testid="who-is-who"
    >
      <header>
        <h3>{NARRATOR.whoIsTitle}</h3>
        <button type="button" className="link-button" onClick={onClose}>
          {NARRATOR.close}
        </button>
      </header>
      <p className="who-lead">{NARRATOR.whoIsLead}</p>
      <dl>
        {ROLE_IDS.map((id) => {
          const Icon = ROLE_ICON[id];
          const role = words.role(id);
          return (
            <div key={id} data-role={id}>
              <dt>
                <Icon size={16} aria-hidden="true" />
                {role.name.charAt(0).toUpperCase() + role.name.slice(1)}
              </dt>
              <dd>{role.job}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
