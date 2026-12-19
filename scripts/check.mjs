#!/usr/bin/env node
/**
 * Unified fail-at-end quality gate for Site Doctor (Rust + WASM + Web + Tests).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const steps = [
  {
    name: "Rust workspace unit & integration tests",
    cmd: "cargo",
    args: ["test", "--workspace"],
  },
  {
    name: "Build sitedr-wasm (wasm32-unknown-unknown)",
    cmd: "cargo",
    args: ["build", "--release", "--target", "wasm32-unknown-unknown", "-p", "sitedr-wasm"],
    after: () => {
      fs.copyFileSync(
        path.join(root, "target/wasm32-unknown-unknown/release/sitedr_wasm.wasm"),
        path.join(root, "public/sitedr.wasm"),
      );
    },
  },
  {
    name: "TypeScript typecheck",
    cmd: "npm",
    args: ["run", "typecheck"],
  },
  {
    name: "Vitest WASM parity & unit tests",
    cmd: "npm",
    args: ["test"],
  },
  {
    name: "Build standalone PWA (dist/)",
    cmd: "npm",
    args: ["run", "build"],
  },
  {
    name: "Build embedded server UI (dist-server/)",
    cmd: "npm",
    args: ["run", "build:server"],
  },
];

let failures = 0;
for (const step of steps) {
  console.log(`\n==> ${step.name}`);
  const res = spawnSync(step.cmd, step.args, { cwd: root, stdio: "inherit" });
  if (res.status !== 0) {
    console.error(`FAILED: ${step.name}`);
    failures++;
  } else if (step.after) {
    step.after();
  }
}

if (failures > 0) {
  console.error(`\nQuality gate finished with ${failures} failure(s).`);
  process.exit(1);
}
console.log("\nAll Site Doctor quality gates passed.");
