# CLAUDE.md

Guidance for working in this repository: what it is for, the rules a change must keep, and how work
moves through the backlog.

This repository is the Clavia SDK for Next.js App Router applications: the npm package `@clavia-auth/next`. It is one of the three Clavia SDKs
([core](https://github.com/clavia-auth/clavia-js-core), [Next.js](https://github.com/clavia-auth/clavia-js-next),
[Effect](https://github.com/clavia-auth/clavia-js-effect)) for applications that sign people in with
[Clavia](https://github.com/clavia-auth/clavia), an OAuth 2.1 / OpenID Connect authorization server.

**Status: slices 3 and 4.** The SDKs are designed in clavia#224 (`docs/design/sdks.md` in clavia). Sign-in is here
(slice 3): `createClavia`, `routes()`, `session()`, `requireSession()`, `accessToken()` and `proxy()`; and slice 4:
back-channel logout through `routes()`, and `fetch()` with step-up; then `idToken()` (clavia#333). On `@clavia-auth/core` 0.9. DPoP follows in its
own slice.

## Working agreements

- **Work goes through the backlog and pull requests.** Claude takes an issue, works on a branch, commits, pushes
  and opens a pull request, then merges it itself, squashed, once every required check is green, unless the
  maintainer said to wait for their review. Claude never approves, pushes to `main` or bypasses a ruleset
  (`--admin`); a design's pull request is the maintainer's to merge, and a release tag waits for their go. The
  steps are skills in `.claude/skills/`: `ticket-pick`, `ticket-work`, `ticket-review`, `ticket-triage`,
  `ticket-design`, `ticket-release`; `CONTRIBUTING.md` describes the board they move issues on.
- **No attribution trailer or signature** in commit messages or pull request bodies.
- The design in clavia's `docs/design/sdks.md` is the source of truth for the public surface; a change to it
  goes through that document first.

## What it covers

- **A backend for frontend**: sign-in, the callback and sign-out as route handlers; tokens never reach the browser, only an opaque session handle in an `HttpOnly` cookie.
- **Server components and route handlers** read the session and call APIs with a fresh access token.
- **Refresh serialised across processes**, because server components render in parallel and Clavia's refresh tokens rotate with no grace period.
- **Back-channel logout** ends the application's sessions when Clavia ends the person's.
- **Step-up** (RFC 9470) when an API asks for a stronger sign-in.

## Layout

- `src/index.ts` is `@clavia-auth/next`; `src/clavia.ts` holds `createClavia` and what it returns, `src/options.ts`
  the options and the `CLAVIA_*` environment defaults (the core reads no environment; this package does).
- **Several issuers**: with `issuerFor`, `createClavia` stands on the core's `createClaviaPerIssuer`, and the request
  the core reads carries the browser's `Host` (`atHost()` in `src/clavia.ts`), for routes and server components alike:
  that host chooses the issuer. `perIssuerOptions` refuses `issuer` and `appUrl` beside it.
- `examples/app/` is a Next.js 16 application on the package as built (`npm run build`, then
  `npx next build examples/app`); `test/e2e/` drives it with Chromium against Clavia's stack (`test/e2e/README.md`),
  run by `npm run e2e`, not by `npm run check`. `test/e2e/compose.override.yaml`, merged into the stack, lets Clavia
  reach the example's back-channel logout URI on this machine (`app.clavia.test`), through an https door the test
  opens (`test/e2e/support/example.ts`).
- The package runs inside Next.js's bundler: it imports `next/headers`, `next/navigation` and `next/server` by
  their bare names (`moduleResolution: Bundler`). With `.js`, Next.js cannot rewrite `next/navigation` for a route
  handler, and its build fails.
- `server-only` guards every module: in the unit tests it is aliased to an empty module (`vitest.config.ts`).
- Releasing is `docs/RELEASING.md`: a tag publishes on npm with provenance.

## Rules

- **Standards only.** OpenID Connect Core and Discovery, RFC 9126 (PAR), RFC 9449 (DPoP), RFC 9068 (JWT access
  tokens), RFC 7662 (introspection), RFC 9470 (step-up), Back-Channel Logout 1.0. The SDK configures itself from
  the issuer and works with any conformant server; cite the section a non-obvious decision follows.
- **Built on `@clavia-auth/core`** (clavia-js-core): protocol logic lives there, never here. This package adapts it to Next.js (cookies, route handlers, server components, the Edge and Node runtimes).
- **Tokens stay on the server.** Nothing an SDK user writes can hand an access or refresh token to the browser by accident.
- **Clavia's security invariants hold on the client side too**: PKCE (S256) always; redirect URIs and issuers
  compared exactly; a refresh token used once; secrets and tokens never logged.
- **Depends on**: clavia-js-core.
- **Versions of its own.** `@clavia-auth/next` follows Semantic Versioning apart from Clavia and the other SDKs
  (`sdks.md` §2, _Versions_); each release states the `@clavia-auth/core` range it supports and the Clavia releases
  it is tested against (**ticket-release**); a milestone names a Clavia release, not this package's version.
- Document every public export, with an example; a breaking change is a minor version before 1.0, a major one
  after.

## Definition of done

1. The behaviour is covered by tests, including the refusals.
2. `npm run check` and `npm run build` are green.
3. Public exports are documented.
4. This file is updated when a rule or the scope changes.
