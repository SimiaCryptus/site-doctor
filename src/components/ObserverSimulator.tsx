import React, { useState } from "react";
import { Bot, Eye, Globe, Search, Share2, ShieldAlert } from "lucide-react";
import type { ObserverPersona, ObserverView } from "../types";

interface Props {
  observers: ObserverView[];
}

const PERSONA_ICONS: Record<ObserverPersona, React.ReactNode> = {
  search_engine: <Search className="h-4 w-4" />,
  social_platform: <Share2 className="h-4 w-4" />,
  ai_crawler: <Bot className="h-4 w-4" />,
  privacy_inspector: <ShieldAlert className="h-4 w-4" />,
  ordinary_visitor: <Globe className="h-4 w-4" />,
};

export const ObserverSimulator: React.FC<Props> = ({ observers }) => {
  const [selected, setSelected] = useState<ObserverPersona>("search_engine");
  const active = observers.find((o) => o.persona === selected) ?? observers[0];

  if (!active) return null;

  return (
    <section className="sd-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Eye className="h-5 w-5" style={{ color: "var(--accent)" }} />
          <div>
            <h2 className="text-base font-semibold">External Observer Simulator</h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Select an external perspective to inspect how it discovers and interprets this page.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {observers.map((o) => {
          const isSelected = o.persona === active.persona;
          return (
            <button
              key={o.persona}
              type="button"
              onClick={() => setSelected(o.persona)}
              className={`sd-pill inline-flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs font-medium transition ${
                isSelected ? "border-sky-400 bg-sky-500/20 text-sky-300" : "hover:opacity-80"
              }`}
            >
              {PERSONA_ICONS[o.persona]}
              <span>{o.label}</span>
            </button>
          );
        })}
      </div>

      <div
        className="mt-4 rounded-xl border p-4"
        style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="text-xs uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {active.agent_name}
            </span>
            <h3 className="mt-0.5 text-base font-semibold">{active.verdict}</h3>
          </div>
        </div>

        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {active.highlights.map(([k, v]) => (
            <div
              key={k}
              className="rounded-lg border p-3"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              <dt className="text-[11px] font-medium uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                {k}
              </dt>
              <dd className="mt-1 break-words text-xs font-medium">{v}</dd>
            </div>
          ))}
        </dl>

        {active.content_preview && (
          <div className="mt-4">
            <div className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
              Extracted Agent-Readable Text Preview
            </div>
            <pre
              className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border p-3 text-xs"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              {active.content_preview || "(No visible static body text — content may require JS hydration)"}
            </pre>
          </div>
        )}

        {active.notes.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs" style={{ color: "var(--text-muted)" }}>
            {active.notes.map((n, i) => (
              <li key={i}>• {n}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
