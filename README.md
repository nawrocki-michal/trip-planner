# Trip Planner

**Plan a trip by chatting with Claude, get a personal trip app you can send to your friends.**

**[Live demo: a ski trip to Kronplatz](https://trip-planner-web-5xf.pages.dev/t/kronplatz-2027-przyklad)** · [Landing page with all six demo trips](https://trip-planner-web-5xf.pages.dev/) · [![CI](https://github.com/nawrocki-michal/trip-planner/actions/workflows/ci.yml/badge.svg)](https://github.com/nawrocki-michal/trip-planner/actions/workflows/ci.yml)

<sub>Open the demo on your phone: it installs to the home screen and works offline.</sub>

Trip Planner is an [MCP](https://modelcontextprotocol.io) server for Claude. You type _“Plan with Trip Planner”_, answer a short form right in the chat, and a few minutes later you have a mobile trip app under a permanent link: a day-by-day plan with A/B/C options for every day, a pre-trip checklist with the traps people forget (vignettes, insurance, bookings), food tips for your diet, phrases, the route, and accommodation, flight and activity ideas within your budget. It works offline on the phone and every fact links to its source.

<p align="center">
  <img src="docs/screenshots/claude-form.png" alt="The Trip Planner form inside a Claude conversation" width="520"><br>
  <em>The interview happens in a form inside the Claude conversation.</em>
</p>

<p align="center">
  <img src="docs/screenshots/app-plan.png" alt="Day plan with A/B/C options" width="230">
  <img src="docs/screenshots/app-offers.png" alt="Accommodation, flight and activity ideas within the budget" width="230">
  <img src="docs/screenshots/app-plan-dark.png" alt="City trip in dark mode" width="230"><br>
  <em>The published trip app: a day with options, ideas within the budget, dark mode.</em>
</p>

<!-- Video walkthrough: put a GIF or a Loom link here, e.g.
<p align="center"><a href="https://www.loom.com/share/…"><img src="docs/screenshots/walkthrough.gif" alt="From “Plan with Trip Planner” to a published trip app" width="520"></a></p>
-->

## The problem

Planning a trip today means hours spread over a week: saved TikToks and Instagram reels, a notes app, twenty browser tabs, a group chat where nobody can find anything, and a spreadsheet that no one opens on the phone. Then, on the spot, the plan does not fit the weather or the mood, and the small traps (the Austrian vignette bought online only works after 18 days; you need ski liability insurance in Italy) surface too late.

## What Trip Planner does about it

- **Saves time.** One conversation of roughly 5–10 minutes replaces an evening of research and copy-pasting. Claude researches the facts with sources; you only answer questions.
- **Easy for everyone.** No app to install and no account to set up beyond Claude: one sentence in the chat, then a form with buttons. “Not sure” is always an option – the planner assumes a sensible default and never asks the same question twice.
- **A real app, not a wall of text.** The result is a fast mobile web app (PWA) with tabs that depend on your trip: coeliac disease adds a food tab and phrases, travelling by car adds the route, no booked hotel adds accommodation ideas.
- **Flexible days.** Every day has options A/B/C (good weather, bad weather, take it easy), so the decision stays with you in the morning.
- **Made to share.** One link for the whole group, with a link preview image for WhatsApp and Messenger. Updates keep the same link.

## How it works

```
You: "Plan with Trip Planner"
  └─ start_trip ──► the form (MCP Apps widget) asks: where, when, who, what kind of trip
       └─ each round is saved by the form itself (update_brief) – no chat messages
            └─ "Generate plan" ──► Claude researches facts with sources and writes the plan
                 (get_planning_context → save_itinerary → save_module …), the form shows progress
                 └─ preview inside the same form ──► "Publish" ──► permanent link + message to copy
```

The server leads the conversation (every tool result ends with exactly one _NEXT STEP_ for the model), validates everything Claude writes against a schema and renders the app itself – the model never writes HTML or code.

## Use the plan as data

Not every conversation needs an app. `export_plan` returns the whole trip as validated JSON (schema: [`docs/plan.schema.json`](docs/plan.schema.json)): dates, party, budget, days with A/B/C options, flight, stay and activity ideas with prices as numbers, tickets, the checklist and sources.

Two parts are written for the next agent, not for a person:

- **`assumptions`**: what the planner assumed instead of hearing it from the user, so another agent knows what to confirm first.
- **`next_actions`**: what is left to do, each marked `requires_approval` when it costs money or needs personal data.

Start a trip with `output: "plan"` when an agent, not a person, drives the conversation, for example an AI employee in Slack planning a team offsite. The agent then gets the plan as data and a private preview of the trip app in one go: the summary goes to the channel, people open the link, and publishing stays a separate decision.

## Designing the agent's harness

The interesting part is not the model, it's everything around it:

- **The server leads, the model follows.** Every tool result ends with exactly one NEXT STEP, so the agent never has to guess what to do next.
- **Model output is untrusted.** Everything Claude writes is validated against a Zod schema, and validation errors are written for the model so it can fix them itself. The model never writes HTML or code; the server renders the app.
- **Facts need sources.** Every fact in the trip app links to where it came from.
- **The user decides as little as possible.** "Not sure" is always an answer: the planner assumes a sensible default and never asks the same question twice. Questions and trap rules live in YAML, not code.
- **Tested as a whole.** An end-to-end test walks the full path against the real server, from the interview to the published link, in one window with exactly one chat message. Over 100 tests in total, plus pixel-level visual tests against the original prototype.

## Architecture

| Path                                              | What it is                                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/mcp-server`                                 | MCP server (TypeScript SDK v2, Express): onboarding, planning, publishing and places tools, OAuth resource server, Postgres or in-memory storage |
| `apps/widgets`                                    | MCP Apps widgets: the interview form (with progress, preview and publishing), brief card, places review and map                                  |
| `apps/renderer`                                   | The trip app (framework-free SPA + PWA, ~11 kB gzip JS), landing page, Cloudflare Pages functions                                                |
| `packages/schema`                                 | Zod 4 – the single source of truth: `TripDocument`, modules, the brief, validation errors written for the model                                  |
| `packages/onboarding`                             | Question engine, trap rules and inference; questions and rules are YAML data, not code                                                           |
| `packages/publish`                                | Publishing versions, the edge handler, Open Graph images (satori + resvg), cookie-free analytics                                                 |
| `packages/i18n`, `packages/theme`, `packages/dom` | English texts, theme tokens and CSS, a safe DOM builder with no `innerHTML`                                                                      |
| `fixtures/`                                       | Six demo trips (Kronplatz, Lisbon, Naples, Makarska, Tatra Mountains, Maldives)                                                                  |

Design choices worth noting: schema-first data, untrusted model output (no `innerHTML`, a restricted rich-text format with https-only links), sources required for facts, theme palettes checked for WCAG contrast, dark mode, safe areas and `prefers-reduced-motion` in the app.

## Run it yourself

You need **Node.js 24+** and **pnpm** (`corepack enable`). Everything below runs locally; no accounts are needed for steps 1 and 2.

```bash
git clone <this repo> trip-planner && cd trip-planner
pnpm install
cp .env.example .env          # works as is: in-memory storage, local dev token
```

### 1. See the trip apps (2 minutes)

```bash
pnpm --filter @trip-planner/renderer dev
```

Open <http://localhost:5173/t/kronplatz-2027> on your phone-sized browser window. Other demos: `lizbona-2027`, `neapol-2027`, `makarska-2027`, `tatry-2027`, `malediwy-2027`. The landing page is at <http://localhost:5173/>.

### 2. Run the MCP server locally

```bash
pnpm --filter @trip-planner/widgets build     # the forms the server serves
pnpm --filter @trip-planner/mcp-server dev    # http://localhost:8787/mcp
```

Talk to it with the bearer token from `.env` (`DEV_TOKEN`):

- **Claude Code:**
  `claude mcp add --transport http trip-planner http://localhost:8787/mcp --header "Authorization: Bearer local-dev-token-change-me"` – then say _“Plan with Trip Planner”_. Claude Code has no widgets, so it answers the questions in the chat.
- **MCP Inspector:** `npx @modelcontextprotocol/inspector`, transport _Streamable HTTP_, URL `http://localhost:8787/mcp`, header `Authorization: Bearer local-dev-token-change-me`.

Published trips land in `.data/blobs` and open at `http://localhost:5173/t/<slug>`.

### 3. The full experience in claude.ai (with the form)

claude.ai only connects to servers on a public HTTPS address with OAuth, so you need a free [WorkOS AuthKit](https://workos.com/docs/authkit) project and a tunnel.

1. **WorkOS:** create a project, enable AuthKit, then in _Connect → Configuration_ turn on **Dynamic Client Registration** and **Client ID Metadata Document**. Note your AuthKit domain (`https://<something>.authkit.app`).
2. **Tunnels** (two terminals, [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)):
   `cloudflared tunnel --url http://localhost:8787` (MCP server) and `cloudflared tunnel --url http://localhost:5173` (trip apps).
3. **`.env`:**

   ```
   AUTH_MODE=oauth
   AUTH_ISSUER=https://<something>.authkit.app
   AUTH_JWKS_URL=https://<something>.authkit.app/oauth2/jwks
   MCP_URL=https://<mcp-tunnel>.trycloudflare.com/mcp
   ALLOWED_HOSTS=<mcp-tunnel>.trycloudflare.com
   APP_ORIGIN=https://<app-tunnel>.trycloudflare.com
   ```
4. In WorkOS add an MCP **resource indicator** equal to `MCP_URL` (dashboard, or `npx workos api /user_management/authkit_oauth_resources -X POST -d '{"uri":"<MCP_URL>"}'`).
5. Start the renderer and the MCP server (steps 1–2), then in claude.ai: **Settings → Connectors → Add custom connector** → `MCP_URL` → _Connect_ and sign in.
6. New chat: _“Plan with Trip Planner”_.

Quick tunnels get a new address after a restart or when the computer sleeps – repeat steps 2–5 then. For a stable setup use a named Cloudflare tunnel with your own domain, or deploy (`Dockerfile`, `fly.toml`, `apps/renderer/wrangler.toml`; notes in `docs/deploy.md`).

### Tests

```bash
pnpm lint && pnpm typecheck
pnpm test                                          # unit + MCP integration (in-memory)
TEST_DATABASE_URL=postgres://localhost:5432/trip_planner_test pnpm test   # + Postgres
pnpm --filter @trip-planner/widgets test:e2e       # the whole flow in one form, in a test MCP Apps host
pnpm test:visual                                   # trip app vs. the original HTML prototype, PWA, landing
```

`pnpm test:visual` starts its own renderer server – stop `pnpm --filter @trip-planner/renderer dev` first (Vite allows one dev server per project).

The end-to-end test walks the full path against the real server: the interview with “not sure” answers, “Generate plan” whose chat message the host drops, Claude writing the plan, the preview and publishing – all in one window, with exactly one chat message.

## What is still to do

This is a working prototype built as a personal project, not a hosted service.

- **One manual step in claude.ai:** after _Generate plan_ claude.ai places the message in the chat box and waits for Enter (a host safety rule for messages coming from widgets). The form says so and shows a fallback.
- **The demo of the trip app is online, a hosted MCP server is not yet:** the [demo](https://trip-planner-web-5xf.pages.dev/) serves six published example trips (Cloudflare Pages + Supabase). To plan your own trip in Claude you run the MCP server yourself (local, tunnel or deploy).
- **Hardening before a public MCP deployment:** rate limiting per user, generic auth error messages, a data-deletion flow (GDPR). The trip apps and landing already ship a strict Content-Security-Policy (no inline scripts or styles).
- **Inspiration import is basic:** TikTok's oEmbed no longer returns the description, author or thumbnail, so the author comes from the link (share links are resolved) and the description is pasted by the user and attached to the same video; no video analysis.
- **Prices and opening hours are researched by the model:** they carry sources, but they are estimates – check before booking.
- **Built around travellers from Poland:** budgets are in PLN and “abroad” is judged from Poland; making the home country configurable is the next step.
- **Internal notes are in Polish:** `CLAUDE.md`, `ROADMAP.md` and `docs/` are the original working documents; the product itself is in English.
- **Legal pages:** the demo has short terms and privacy pages of its own (no accounts, cookieless statistics). Templates for running the full service are in `docs/legal/` and need legal review.

## License

[MIT](LICENSE) © 2026 Michał Nawrocki. Built with [Claude Code](https://claude.com/claude-code).
