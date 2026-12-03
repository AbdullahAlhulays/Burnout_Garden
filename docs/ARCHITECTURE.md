# Architecture and engineering decisions

Burnout Garden is a browser-first reflection app with one optional serverless AI route. It does not train a model, diagnose burnout, or predict clinical risk.

```mermaid
flowchart LR
  UI[React interface] --> Scoring[Bounded response scoring]
  Scoring --> Garden[Canvas garden and weekly charts]
  UI <--> Store[Browser localStorage]
  UI -->|Explicit opt-in: 12 averages| API[Vercel /api/chat]
  API -->|Atomic request reservation| Budget[Upstash Redis]
  Budget -->|Budget available| Gemini[Gemini structured output]
  API -->|Validated suggestions or local fallback| UI
```

## Browser behavior

- The existing storage keys are retained. The obsolete presentation reset is removed so opening the app cannot reset earned puzzle points.
- Check-ins are keyed by the browser's local calendar date. Updating today's entry replaces it; a weekly view includes dates in the current seven-calendar-day window, not the last seven rows.
- The reflection score is the mean of the twelve 0–5 responses, scaled to 0–100. Tree health uses the inverse. Category scores are simple group averages. These are interface heuristics, not validated health assessments.
- Invalid stored dates and malformed puzzle records are filtered. Corrupt or blocked storage is not silently overwritten: the app keeps new changes in session memory, displays a warning, and offers a JSON export.
- Puzzle answers are deterministic by local date and length. Repeated-letter feedback consumes each answer letter once; completed daily games cannot award points twice.
- The canvas resizes only when dimensions change, caps pixel density, pauses offscreen/in background tabs, and stops decorative motion for reduced-motion preferences. Weekly Chart.js code is loaded only when needed.
- Modal controls contain keyboard focus, support Escape and restore focus. Navigation uses URL hashes so reload and browser history retain the chosen view.

## Optional AI boundary

The default experience uses deterministic local suggestions. A capability GET sends no journal content; the app sends averages only after the person presses **Share averages & ask AI**.

The POST route accepts only the twelve recognized integer scores (0–100). Extra fields and arbitrary prompt strings are rejected. JSON bodies are limited to 4 KiB, including streamed bodies. Allowed browser origins are configured explicitly; an origin check is not authentication.

AI requires an explicit enable flag, a server-only Gemini key and a configured durable Upstash limiter. Missing configuration, unknown hosting/IP trust, limiter failure or invalid output fails closed. There is no in-memory-only limiter and no unmetered provider fallback.

One Redis `EVAL` atomically checks and reserves both limits before calling Gemini: three attempts per IP per ten-minute fixed window, and fifty attempts globally per UTC day in the shared Redis namespace. Attempts still count if the provider fails. Network addresses are keyed with HMAC and a daily salt context, not stored in plaintext. Do not add an untrusted proxy in front of the supported Vercel IP boundary without reviewing the trust model.

Redis calls time out after two seconds; provider calls after eight. Output is constrained with JSON Schema, then validated again locally. There is no automatic paid retry. Provider errors, keys, raw addresses and submitted scores are neither logged by this code nor returned in errors. Hosting/provider infrastructure can retain its own request metadata under its own policies.

## Validation scope

`npm run check` runs isolated Node tests and a production build. Tests cover scoring boundaries, local dates, calendar filtering, preservation of stored rewards, corrupt/quota-limited storage, puzzle duplicate-letter behavior, request validation, shared-budget gating, provider failures and output validation. Providers are mocked; tests do not spend API quota.

Local browser verification covers desktop/mobile layout, a complete synthetic check-in, commitments, saved results, weekly charts, puzzle validation and modal controls. The export payload is covered by isolated storage tests; an automated browser download check could not be completed. Live provider quality and Redis service configuration require a separate configured integration check; no real journal should be used for that check.
