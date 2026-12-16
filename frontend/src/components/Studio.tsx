import { ArrowRight, ShoppingBag, Ticket, Sparkles } from "lucide-react";
import { useState } from "react";
import type { Decision, Domain, Health } from "../types";

const scenarios: Record<Domain, string> = {
  ecommerce:
    "Launch a festival flash sale on our existing payment and inventory infrastructure. Protect the customer experience when demand spikes.",
  ticketing:
    "Launch a ticket-booking platform that holds seats while customers complete payment. Prevent double bookings and inconsistent payments.",
};

interface Props {
  health: Health | null;
  busy: boolean;
  onLaunch: (decision: Decision) => void;
  onReplay: (domain: Domain) => void;
}

export function Studio({ health, busy, onLaunch, onReplay }: Props) {
  const [domain, setDomain] = useState<Domain>("ecommerce");
  const [decision, setDecision] = useState(scenarios.ecommerce);
  const [objectives, setObjectives] = useState(
    "Maximize successful orders while keeping payment and allocation states consistent.",
  );
  const [constraints, setConstraints] = useState(
    "Prefer existing infrastructure. Every recommendation must survive an executable test.",
  );
  const [provider, setProvider] = useState<"scripted" | "groq">("scripted");
  const [memory, setMemory] = useState(false);

  function chooseDomain(value: Domain) {
    setDomain(value);
    setDecision(scenarios[value]);
  }

  return (
    <div className="studio-grid">
      <form
        className="panel decision-form"
        onSubmit={(event) => {
          event.preventDefault();
          onLaunch({
            decision,
            domain,
            objectives,
            constraints,
            provider,
            memory,
            seed: 42,
            max_rounds: 3,
            tests_per_round: 2,
          });
        }}
      >
        <div className="panel-heading">
          <div className="icon-tile cyan">
            <Sparkles size={20} />
          </div>
          <div>
            <h2>Put your next move to the test.</h2>
            <p>A decision is a starting point. Not a guarantee.</p>
          </div>
        </div>
        <label className="field-label">CHOOSE YOUR WORLD</label>
        <div className="domain-options">
          <button
            type="button"
            aria-pressed={domain === "ecommerce"}
            onClick={() => chooseDomain("ecommerce")}
            className={
              domain === "ecommerce" ? "domain-card selected" : "domain-card"
            }
          >
            <ShoppingBag size={21} />
            <span>
              E-commerce<small>Operation Flash Sale</small>
            </span>
            <i />
          </button>
          <button
            type="button"
            aria-pressed={domain === "ticketing"}
            onClick={() => chooseDomain("ticketing")}
            className={
              domain === "ticketing" ? "domain-card selected" : "domain-card"
            }
          >
            <Ticket size={21} />
            <span>
              Ticket booking<small>The reservation dilemma</small>
            </span>
            <i />
          </button>
        </div>
        <label htmlFor="decision">THE DECISION</label>
        <textarea
          id="decision"
          value={decision}
          minLength={8}
          maxLength={4000}
          required
          onChange={(event) => setDecision(event.target.value)}
          rows={4}
        />
        <div className="field-grid">
          <div>
            <label htmlFor="objectives">WHAT SUCCESS LOOKS LIKE</label>
            <textarea
              id="objectives"
              value={objectives}
              maxLength={2000}
              onChange={(event) => setObjectives(event.target.value)}
              rows={4}
            />
          </div>
          <div>
            <label htmlFor="constraints">GUARDRAILS & CONSTRAINTS</label>
            <textarea
              id="constraints"
              value={constraints}
              maxLength={2000}
              onChange={(event) => setConstraints(event.target.value)}
              rows={4}
            />
          </div>
        </div>
        <div className="settings-row">
          <div>
            <label htmlFor="provider">REASONING PROVIDER</label>
            <select
              id="provider"
              value={provider}
              onChange={(event) =>
                setProvider(event.target.value as "scripted" | "groq")
              }
            >
              <option value="scripted">Scripted · offline fixture</option>
              <option value="groq" disabled={!health?.real_model_configured}>
                Groq · real model
                {!health?.real_model_configured ? " (key needed)" : ""}
              </option>
            </select>
          </div>
          <label className="memory-toggle">
            <input
              type="checkbox"
              checked={memory}
              disabled={!health?.memory_configured}
              onChange={(event) => setMemory(event.target.checked)}
            />
            <span>
              <b>Hindsight memory</b>
              <small>
                {health?.memory_configured
                  ? "Recall verified experience"
                  : "Not connected in offline replay"}
              </small>
            </span>
          </label>
        </div>
        <div className="form-footer">
          <span>Hypotheses in. Executable evidence out.</span>
          <button className="primary" type="submit" disabled={busy || !health}>
            {busy ? "Simulation running…" : "Enter the arena"}
            <ArrowRight size={17} />
          </button>
        </div>
        {!health && (
          <p className="notice">
            Backend unavailable. The recorded replay below works entirely
            offline.
          </p>
        )}
      </form>
      <aside className="studio-aside">
        <div className="panel adversary-card">
          <span className="eyebrow rose-text">
            YOUR PLAN HAS A WORTHY OPPONENT
          </span>
          <div className="orbital">
            <span className="orbit orbit-one" />
            <span className="orbit orbit-two" />
            <span className="orbit-center">N</span>
            <i className="satellite" />
          </div>
          <h2>
            Meet your
            <br />
            <span className="rose-text">best worst-case.</span>
          </h2>
          <p>
            Nemesis challenges the plan. The Verifier executes the attack. Only
            the proof becomes a lesson.
          </p>
          <div className="role-line">
            <span className="dot rose-bg" />
            Nemesis<span>CHALLENGE</span>
          </div>
          <div className="role-line">
            <span className="dot emerald-bg" />
            Verifier<span>PROVE</span>
          </div>
          <div className="role-line">
            <span className="dot violet-bg" />
            Hindsight<span>REMEMBER</span>
          </div>
        </div>
        <div className="panel replay-card">
          <span className="eyebrow">DON’T START FROM A BLANK PAGE</span>
          <h3>Watch the Flash Sale unfold.</h3>
          <p>
            A replay of an actual deterministic run, with authored, scripted
            agent responses.
          </p>
          <button
            className="text-button"
            type="button"
            onClick={() => onReplay(domain)}
          >
            Explore recorded replay <ArrowRight size={16} />
          </button>
          <span className="fixture-label">SCRIPTED · NOT MODEL OUTPUT</span>
        </div>
      </aside>
    </div>
  );
}
