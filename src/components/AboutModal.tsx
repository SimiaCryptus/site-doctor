import React, { useEffect, useRef, useState } from "react";
import { Copy, Check, X } from "lucide-react";
import type { EngineCapabilities } from "../engine/client";

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  capabilities: EngineCapabilities | null;
  theme: string;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  open,
  onClose,
  capabilities,
  theme,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [logLevel, setLogLevel] = useState<string>(
    () => localStorage.getItem("sitedr:logLevel") || "info",
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  const handleLogChange = (val: string) => {
    setLogLevel(val);
    localStorage.setItem("sitedr:logLevel", val);
  };

  const handleCopyDiagnostics = async () => {
    const bundle = {
      app: "Site Doctor",
      version: "0.1.0",
      mode: capabilities?.mode ?? "initializing",
      capabilities,
      theme,
      logLevel,
      userAgent: navigator.userAgent,
      timestamp: new Date().toISOString(),
    };
    await navigator.clipboard.writeText(JSON.stringify(bundle, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="about-modal-title"
      className="sd-card m-auto w-full max-w-lg p-6 text-left shadow-2xl"
      style={{ color: "var(--text)" }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <img src="./favicon.svg" alt="Site Doctor" className="h-10 w-10 rounded-lg" />
          <div>
            <h2 id="about-modal-title" className="text-lg font-bold">Site Doctor</h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              v0.1.0 · MIT OR Apache-2.0 · SimiaCryptus
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close About dialog"
          className="cursor-pointer rounded p-1 hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-4 text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
        A local-first website visibility, identity, exposure, and compatibility inspector—built
        as a debugger for how search engines, social platforms, AI crawlers, privacy auditors,
        and mobile visitors see your site.
      </p>

      <div
        className="mt-4 rounded-lg border p-3 text-xs"
        style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
      >
        <strong>Privacy &amp; Local-First:</strong> Runs 100% locally in your browser via{" "}
        <code>sitedr.wasm</code> or via your own local Rust <code>sitedr serve</code> binary.
        No pages or reports are uploaded to Cognotik servers.
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
        <a
          href="https://tools.cognotik.com"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:opacity-80"
        >
          Cognotik Tools Portal ↗
        </a>
        <a
          href="https://tools.cognotik.com/companion/site-doctor/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:opacity-80"
        >
          Portal Companion Page ↗
        </a>
        <a
          href="https://github.com/SimiaCryptus/site-doctor"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:opacity-80"
        >
          Source Code (GitHub) ↗
        </a>
        <a
          href="https://github.com/SimiaCryptus/site-doctor/issues"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:opacity-80"
        >
          Report an Issue ↗
        </a>
      </div>

      <div
        className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs"
        style={{ borderColor: "var(--border)" }}
      >
        <label className="flex items-center gap-2">
          <span style={{ color: "var(--text-muted)" }}>Log Level:</span>
          <select
            value={logLevel}
            onChange={(e) => handleLogChange(e.target.value)}
            className="sd-input px-2 py-1 text-xs"
          >
            <option value="silent">silent</option>
            <option value="error">error</option>
            <option value="warn">warn</option>
            <option value="info">info</option>
            <option value="debug">debug</option>
          </select>
        </label>

        <button
          type="button"
          onClick={handleCopyDiagnostics}
          className="sd-pill inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 font-medium hover:opacity-80"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? "Copied!" : "Copy Diagnostics"}</span>
        </button>
      </div>
    </dialog>
  );
};
