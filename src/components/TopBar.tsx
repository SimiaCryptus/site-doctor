import React from "react";
import {
  ExternalLink,
  HelpCircle,
  Moon,
  Sun,
  BookOpen,
  Cpu,
  Globe,
  Download,
  Home,
} from "lucide-react";
import type { EngineCapabilities } from "../engine/client";

interface TopBarProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  capabilities: EngineCapabilities | null;
  onOpenAbout: () => void;
  onInstallPwa?: () => void;
  canInstallPwa: boolean;
  isHome?: boolean;
  onGoHome?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  theme,
  onToggleTheme,
  capabilities,
  onOpenAbout,
  onInstallPwa,
  canInstallPwa,
  isHome,
  onGoHome,
}) => {
  const isLocal = capabilities?.mode === "local-rust";

  return (
    <header
      className="topbar sticky top-0 z-30 border-b px-4 py-2.5 backdrop-blur"
      style={{
        background: "color-mix(in srgb, var(--surface) 92%, transparent)",
        borderColor: "var(--border)",
      }}
    >
      <div className="mx-auto flex min-w-0 max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onGoHome}
            className="flex cursor-pointer items-center gap-3 text-left hover:opacity-90"
            title="Site Doctor Home & Demo Reports"
          >
            <img src="./favicon.svg" alt="Site Doctor logo" className="h-7 w-7 rounded-md" />
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold tracking-tight">Site Doctor</span>
              <span
                className="hidden text-xs sm:inline"
                style={{ color: "var(--text-muted)" }}
              >
                Website Visibility, Identity &amp; Exposure Inspector
              </span>
            </div>
          </button>
          {!isHome && onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              className="sd-pill inline-flex cursor-pointer items-center gap-1 px-2.5 py-0.5 text-xs font-medium hover:opacity-80"
              style={{ color: "var(--accent)" }}
            >
              <Home className="h-3 w-3" />
              Demos
            </button>
          )}
          <a
            href="https://tools.cognotik.com"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="All Cognotik Tools"
            className="sd-pill inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium hover:opacity-80"
            style={{ color: "var(--text-muted)" }}
          >
            Cognotik Tools <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className="sd-pill inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
            title={
              isLocal
                ? "Connected to local Rust sitedr server (unrestricted crawling, TLS cert & optional browser worker)"
                : "Running 100% client-side via sitedr.wasm (paste HTML, inspect snapshots, or launch `sitedr serve` locally)"
            }
          >
            {isLocal ? (
              <>
                <Cpu className="h-3.5 w-3.5" style={{ color: "var(--ok)" }} />
                <span>Local Rust Agent</span>
              </>
            ) : (
              <>
                <Globe className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                <span>Standalone WASM</span>
              </>
            )}
          </span>

          <details className="relative">
            <summary className="sd-pill inline-flex cursor-pointer list-none items-center gap-1 px-2.5 py-1 text-xs font-medium hover:opacity-80">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Docs</span>
            </summary>
            <div
              className="sd-card absolute right-0 mt-2 w-52 p-2 shadow-xl"
              style={{ zIndex: 50 }}
            >
              <a
                href="https://github.com/SimiaCryptus/site-doctor/blob/main/docs/model.md"
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded px-2.5 py-1.5 text-xs hover:bg-white/10"
              >
                Model &amp; Diagnostics
              </a>
              <a
                href="https://github.com/SimiaCryptus/site-doctor/blob/main/docs/format.md"
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded px-2.5 py-1.5 text-xs hover:bg-white/10"
              >
                Format &amp; Worker Protocol
              </a>
              <a
                href="https://github.com/SimiaCryptus/site-doctor/blob/main/docs/architecture.md"
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded px-2.5 py-1.5 text-xs hover:bg-white/10"
              >
                Architecture
              </a>
              <a
                href="https://github.com/SimiaCryptus/site-doctor/blob/main/docs/onboarding.md"
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded px-2.5 py-1.5 text-xs hover:bg-white/10"
              >
                Agent Onboarding
              </a>
            </div>
          </details>

          {canInstallPwa && onInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="sd-pill inline-flex cursor-pointer items-center gap-1 px-2.5 py-1 text-xs font-medium"
              style={{ color: "var(--accent)" }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="sd-pill inline-flex cursor-pointer items-center p-1.5 hover:opacity-80"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenAbout}
            aria-label="About Site Doctor"
            className="sd-pill inline-flex cursor-pointer items-center gap-1 px-2.5 py-1 text-xs font-medium hover:opacity-80"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">About</span>
          </button>
        </div>
      </div>
    </header>
  );
};
