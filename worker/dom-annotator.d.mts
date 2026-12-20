import type { Page } from "playwright";

export interface ViewportConfig {
  id: string;
  label: string;
  width: number;
  height: number;
  isMobile: boolean;
}

export interface DomThresholds {
  minPx?: number;
  maxParentPct?: number;
  maxInlineText?: number;
}

export interface AnnotatedDomResult {
  html: string;
  scrollWidth: number;
  scrollHeight: number;
  clientWidth: number;
  clientHeight: number;
  overflowPx: number;
  annotatedElementCount: number;
  totalElementCount: number;
}

export declare const DEFAULT_VIEWPORTS: ViewportConfig[];
export declare const DEFAULT_DOM_THRESHOLDS: Required<DomThresholds>;
export declare function parseViewportsSpec(spec?: string | null): ViewportConfig[];
export declare function captureAnnotatedDom(
  page: Page,
  viewport: ViewportConfig,
  thresholds?: DomThresholds,
): Promise<AnnotatedDomResult>;

