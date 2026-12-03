# Burnout Garden

A quiet daily ritual: reflect on your day, grow an animated garden, and enjoy a daily word puzzle.

[Live demo](https://burnout-garden-5sl5.vercel.app/) · [Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md)

![Build and test](https://github.com/AbdullahAlhulays/Burnout_Garden/actions/workflows/ci.yml/badge.svg)

![Burnout Garden home](docs/screenshots/home.jpg)

## What it does

- **Daily reflection:** twelve short questions with deliberate answer selection, local-date saving, and same-day editing.
- **A living garden:** an animated canvas tree reflects response intensity; puzzle points unlock decorative garden tiers.
- **Weekly patterns:** locally bundled, lazy-loaded charts show check-ins from the last seven calendar days, with readable recorded values and local suggestions.
- **Leaf Letter:** a daily four- or five-letter puzzle with repeated-letter scoring, saved progress, and one reward per day.
- **A breathing break:** a timed overlay that can be dismissed with the keyboard.
- **Local-first data:** no account, analytics integration or server-side journal. Download a JSON copy; blocked/corrupt storage falls back to a clearly labeled session-only mode.
- **Optional AI suggestions:** explicit opt-in, bounded structured input/output, shared rate and daily request limits, timeouts, and safe local fallbacks.

The reflection score is a simple summary of self-reported responses, not a validated burnout assessment or a medical diagnosis. The garden's core score is rule based; the optional Gemini integration generates suggestions and does not train a model.

## Run locally

Use Node.js 24 (or a supported version >=22.12).

```sh
npm ci --ignore-scripts
npm run dev
```

The development server includes the API capability route. All core features work without API credentials, and local suggestions are available by default.

```sh
npm test          # isolated tests; no paid provider calls
npm run build    # production output in dist/
npm run check    # tests and build
npm audit        # check resolved dependency advisories
```

## Optional AI setup

Keep AI disabled unless you deliberately configure its server-side budget controls. On Vercel, set the following environment variables for the existing project and redeploy:

| Variable | Purpose |
| --- | --- |
| `AI_RECOMMENDATIONS_ENABLED` | Set to `true` only after configuring the limiter and provider. Default behavior is local suggestions. |
| `GEMINI_API_KEY` | Server-side Gemini key; never use a `VITE_` prefix. |
| `UPSTASH_REDIS_REST_URL` | HTTPS REST origin of a dedicated Upstash Redis database. |
| `UPSTASH_REDIS_REST_TOKEN` | Server-side token with permission to run the atomic budget script. |
| `APP_ORIGINS` | Exact comma-separated browser origins. Defaults preserve the two existing Vercel project URLs. Add a custom/preview origin deliberately. |

The current Vercel deployment boundary supplies the trusted forwarding header. Other hosting/proxy setups fail closed until their client-address trust is reviewed. Do not substitute an arbitrary request header or an in-memory counter.

Limits are three attempted AI requests per network address per ten-minute fixed window and fifty globally per UTC day in the shared Redis namespace. Failed attempts consume the reservation. Redis failure, missing configuration or invalid provider output never falls back to an unmetered paid call. When AI is enabled, users see the disclosure before choosing to share their twelve weekly averages with Google Gemini. Redis retains short-lived keyed address hashes for abuse prevention; this code does not store the raw address.

See the [architecture notes](docs/ARCHITECTURE.md) for input validation, timeout behavior, privacy boundaries and verification limits. The local mock-based tests do not certify a live Gemini model or Redis deployment.

## Screenshots

Screenshots are captured from the running app; recorded values are synthetic examples entered for verification.

| Weekly reflection | Mobile layout |
| --- | --- |
| ![Weekly charts](docs/screenshots/weekly.jpg) | ![Mobile home](docs/screenshots/mobile.jpg) |

## Stack and structure

React 18, JavaScript modules, Vite, Tailwind CSS, Canvas 2D, Chart.js, Node.js serverless functions, and Node's built-in test runner. Optional services: Gemini and Upstash Redis.

```text
src/components/    Garden, check-in, charts, puzzle and overlays
src/data/          Questions, bounded scoring, word lists and garden tiers
src/hooks/         Modal focus and keyboard behavior
src/utils/         Storage, date handling, local suggestions and puzzle rules
api/chat.js        Vercel function entry point
lib/               Validated, budget-gated optional AI handler
tests/             Domain, storage and API regression tests
docs/              Architecture and genuine app screenshots
```

## Deployment and data

The repository name and existing Vercel project URLs are retained. Pushes continue through the existing hosting integration; GitHub Actions checks tests/build/dependency advisories without production credentials. `vercel.json` adds response security headers and does not redirect or replace the current routes.

Existing browser storage keys are retained. Saving a check-in keeps the most recent thirty entries; puzzle history and settings remain in that browser until its data is cleared. There is no cloud backup or cross-device synchronization. Shared browser profiles may expose local data to other device users. Export your journal before clearing browser storage.

## Attribution and license

Maintained by [Abdullah Alhulays](https://github.com/AbdullahAlhulays). This is the enhanced project; the original `burnout-garden` repository is preserved as an archived legacy version. Source is available under the existing [MIT license](LICENSE).
