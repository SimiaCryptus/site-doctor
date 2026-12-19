# Site Doctor — Embedding & CI Integration

## CI/CD Gate (GitHub Actions)

```yaml
- name: Run Site Doctor audit
  run: |
    sitedr audit https://staging.example.com \
      --max-pages 100 \
      --format sarif \
      --out sitedr.sarif \
      --fail-on error
```

## Regression Diffing

```bash
sitedr audit https://example.com --format json --out baseline.sitedr.json
# ... after deploy ...
sitedr audit https://example.com --format json --out current.sitedr.json
sitedr diff baseline.sitedr.json current.sitedr.json --fail-on-regressions
```

## Embedding `sitedr.wasm` in Web Apps

Load `sitedr.wasm` with `SitedrWasmBridge.load("./sitedr.wasm")` from `src/engine/wasmBridge.ts` to run social preview resolution, RFC 9309 `robots.txt` testing, or full HTML diagnostics offline in any browser or Node.js process.
