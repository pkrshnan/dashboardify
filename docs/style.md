# Code style

The rules live in code, and each one's message says what to do instead. `bun run check` runs them
all; `bun run format` fixes what it can. This page says where a rule lives and holds the few that
need judgement.

| Where | Holds |
| --- | --- |
| [`biome.json`](../biome.json) | Formatting, function size and complexity, naming, who may import what, `fetch` only in `web/api.ts`, no `<select>` |
| [`lint/`](../lint/main.ts) | Comments, the server's time zone, pure modules, browser-safe imports, palettes, test names, links in docs |
| `test/server/api/contract.test.ts` | Every proto service is registered, has REST paths and is in `api.md`; secrets are `INPUT_ONLY` |
| `test/settings/cache-schemas.test.ts` | A changed cache table bumps its `SCHEMA_VERSION` |
| `test/web/modules.test.ts`, `test/web/type-scale.test.ts` | Every page is routed; every font size is a token |
| `test/no-network.ts` | `fetch` throws in every test |
| `.github/workflows/ci.yml` | `src/gen/` matches `proto/` |
| `scripts/proof/description.ts` | A PR's description has Change, Why, How and Proof |

## Adding a rule

When a review finds something twice, encode it rather than writing it down. Take the first that
works: a type or API that makes the mistake impossible, a Biome rule, a rule in `lint/` (with a
case in `test/lint/`), a test. Write it here only when none can check it.

An exception goes in the rule's own list with its reason, never as a suppression in the file.

## Comments

Banned, except one line that gives a reason from outside this repo: a browser bug, another
service's behaviour, old data. `// why: Strava forgets the old refresh token once the new one is used`.
A file gets three, or one per 200 lines. Protos are the exception: their comments are the API's
documentation, and `buf lint` requires them.

Where a health constant comes from is in [health-metrics.md](health-metrics.md).

## Needs judgement

- **Name the intent.** Prefer `isEmptySection` over a bare `insertAt === idx + 1`, and
  `byDueThenTitle` over an inline sort callback.
- **Keep helpers close** to the code that uses them. Share one when it expresses a common rule,
  not to satisfy a size limit.
- **Web logic in `web/lib/`**, as pure functions. Components render.
- **Test at the public boundary.** Services through `useApi()` in `test/server/api/helpers.ts`,
  which gives each test its own vault and `DATA_PATH`; pure helpers directly. Name a test for what
  you can observe, and cover failures, persistence, retries, update masks and concurrency where
  they apply.
