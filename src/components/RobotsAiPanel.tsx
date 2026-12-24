import React, { useEffect, useState } from "react";
import { Bot, CheckCircle2, FileText, ShieldAlert, XCircle } from "lucide-react";
import type { EngineClient } from "../engine/client";
import type { AiAgentsReport, RobotsEvaluation, RobotsReport } from "../types";

interface Props {
  engine: EngineClient;
  robots: RobotsReport;
  aiAgents: AiAgentsReport;
}

const PRESET_AGENTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "PerplexityBot",
  "Google-Extended",
  "Googlebot",
  "Bingbot",
  "Twitterbot",
  "Discordbot",
  "Slackbot-LinkExpanding",
];

export const RobotsAiPanel: React.FC<Props> = ({ engine, robots, aiAgents }) => {
  const [rawRobots, setRawRobots] = useState(robots.raw);
  const [agent, setAgent] = useState("GPTBot");
  const [testPath, setTestPath] = useState("/articles/getting-started");
  const [evalResult, setEvalResult] = useState<RobotsEvaluation | null>(null);

  useEffect(() => {
    setRawRobots(robots.raw);
  }, [robots.raw]);

  useEffect(() => {
    let active = true;
    engine
      .evaluateRobots(rawRobots, agent, testPath)
      .then((res) => {
        if (active) setEvalResult(res.evaluation);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [engine, rawRobots, agent, testPath]);

  const lines = rawRobots.split("\n");

  return (
    <div className="min-w-0 space-y-6">
      {/* Interactive Robots.txt Simulator */}
      <section className="sd-card min-w-0 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Interactive Robots &amp; Crawler Policy Tester</h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              RFC 9309 longest-match evaluator: select a crawler and enter any path to see the exact winning rule and line number.
            </p>
          </div>
          <span className="sd-pill px-2.5 py-0.5 text-[11px] font-medium">Established Standard · RFC 9309</span>
        </div>

        <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-3">
          <label className="block min-w-0 text-xs">
            <span className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
              Crawler User-Agent
            </span>
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value)}
              className="sd-input w-full px-3 py-2 text-xs"
            >
              {PRESET_AGENTS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>

          <label className="block min-w-0 text-xs sm:col-span-2">
            <span className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
              Target URL or Path
            </span>
            <input
              type="text"
              value={testPath}
              onChange={(e) => setTestPath(e.target.value)}
              className="sd-input w-full px-3 py-2 text-xs"
              placeholder="/articles/example"
            />
          </label>
        </div>

        {evalResult && (
          <div
            className={`mt-4 flex items-start gap-3 rounded-lg border p-3 text-xs ${
              evalResult.allowed
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/40 bg-rose-500/10 text-rose-300"
            }`}
          >
            {evalResult.allowed ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-semibold">
                {evalResult.allowed ? "ALLOWED" : "DISALLOWED"} for <code>{evalResult.user_agent}</code> on{" "}
                <code>{evalResult.url_path}</code>
              </div>
              <div className="mt-0.5 opacity-90">{evalResult.reason}</div>
            </div>
          </div>
        )}

        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <div className="mb-1 text-xs font-medium" style={{ color: "var(--text-muted)" }}>
              Editable robots.txt
            </div>
            <textarea
              value={rawRobots}
              onChange={(e) => setRawRobots(e.target.value)}
              rows={11}
              placeholder={
                robots.present
                  ? ""
                  : "No robots.txt found on this site (HTTP 404 or unavailable). Paste or draft rules here to test."
              }
              className="sd-input w-full p-3 font-mono text-xs"
            />
          </div>
          <div className="min-w-0">
            <div className="mb-1 text-xs font-medium" style={{ color: "var(--text-muted)" }}>
              Line-Numbered Rule Match Highlight
            </div>
            <div
              className="max-h-60 overflow-y-auto rounded-lg border p-2 font-mono text-xs"
              style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
            >
              {lines.map((line, idx) => {
                const ln = idx + 1;
                const isMatched = evalResult?.matched_line === ln;
                return (
                  <div
                    key={ln}
                    className={`flex gap-3 rounded px-2 py-0.5 ${
                      isMatched ? "bg-sky-500/25 font-semibold text-sky-200" : ""
                    }`}
                  >
                    <span className="w-6 shrink-0 select-none text-right opacity-50">{ln}</span>
                    <span className="break-all">{line || " "}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* AI Crawler Matrix */}
      <section className="sd-card min-w-0 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5" style={{ color: "var(--accent)" }} />
            <div>
              <h2 className="text-base font-semibold">AI &amp; External Crawler Policy Matrix</h2>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Distinguishes AI model training bots from AI search/citation bots, user-triggered fetchers, and social preview bots.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
                <th className="py-2 pr-3">Crawler</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Root Policy</th>
                <th className="py-2 pr-3">Matched Rule</th>
                <th className="py-2">Role</th>
              </tr>
            </thead>
            <tbody>
              {aiAgents.crawler_matrix.map((row) => (
                <tr key={row.agent} className="border-b" style={{ borderColor: "var(--border)" }}>
                  <td className="py-2 pr-3 font-mono font-semibold">{row.agent}</td>
                  <td className="py-2 pr-3">
                    <span className="sd-pill px-2 py-0.5 text-[10px]">
                      {row.category.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`font-semibold ${
                        row.allowed_root ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {row.allowed_root ? "Allowed" : "Disallowed"}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {row.matched_rule ? `${row.matched_rule} (L${row.matched_line})` : "default allow"}
                  </td>
                  <td className="py-2" style={{ color: "var(--text-muted)" }}>
                    {row.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {aiAgents.sensitive_robots_paths.length > 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>Advisory vs. Authorization Warning:</strong> <code>robots.txt</code> advertises potentially sensitive paths:{" "}
              <code>{aiAgents.sensitive_robots_paths.join(", ")}</code>. Use real authentication instead of relying on Disallow.
            </div>
          </div>
        )}
      </section>

      {/* llms.txt Inspector */}
      <section className="sd-card min-w-0 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5" style={{ color: "var(--accent)" }} />
            <div>
              <h2 className="text-base font-semibold">/llms.txt Discovery Inspector</h2>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Machine-readable Markdown roadmap for AI agents (<code>llmstxt.org</code>).
              </p>
            </div>
          </div>
          <span className="sd-pill px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
            Emerging Convention
          </span>
        </div>

        {aiAgents.llms_txt.present ? (
          <div className="mt-4 space-y-3 text-xs">
            <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
              <div className="text-sm font-semibold">{aiAgents.llms_txt.title || "(Untitled)"}</div>
              {aiAgents.llms_txt.summary && (
                <p className="mt-1" style={{ color: "var(--text-muted)" }}>
                  {aiAgents.llms_txt.summary}
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-3 text-[11px]" style={{ color: "var(--text-muted)" }}>
                <span>Estimated tokens: ~{aiAgents.llms_txt.estimated_tokens}</span>
                <span>Links: {aiAgents.llms_txt.links.length}</span>
                <span>llms-full.txt: {aiAgents.llms_txt.llms_full_present ? "Present" : "Not present"}</span>
              </div>
            </div>
            <ul className="space-y-1.5">
              {aiAgents.llms_txt.links.map((l, i) => (
                <li
                  key={i}
                  className="flex flex-wrap items-baseline justify-between gap-2 rounded border px-3 py-2"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div>
                    <span className="font-semibold">{l.title}</span>{" "}
                    <span style={{ color: "var(--text-muted)" }}>({l.section})</span>
                    {l.description && (
                      <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                        {l.description}
                      </div>
                    )}
                  </div>
                  <code className="text-[11px] text-sky-400">{l.url}</code>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
            No <code>/llms.txt</code> file was found on this site.
          </p>
        )}
      </section>
    </div>
  );
};
