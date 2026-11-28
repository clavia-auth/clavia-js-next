# CLAUDE.md

Guidance for working in this repository: what it is for, the rules a change must keep, and how work
moves through the backlog.

This repository is the Clavia SDK for Next.js App Router applications: the npm package `@clavia-auth/next`. It is one of the three Clavia SDKs
([core](https://github.com/clavia-auth/clavia-js-core), [Next.js](https://github.com/clavia-auth/clavia-js-next),
[Effect](https://github.com/clavia-auth/clavia-js-effect)) for applications that sign people in with
[Clavia](https://github.com/clavia-auth/clavia), an OAuth 2.1 / OpenID Connect authorization server.

**Status: planned.** The SDKs are designed in clavia#224 (`docs/design/sdks.md` in clavia). Until that design
is agreed, this repository holds its setup only; the toolchain (package, TypeScript, tests, CI) arrives with the
first slice.

## Working agreements

- **Work goes through the backlog and pull requests.** Claude takes an issue, works on a branch, commits,
  pushes and opens a pull request; the maintainer reviews and merges. Claude never merges, approves, or pushes
  to `main`. The steps are skills in `.claude/skills/`: `ticket-pick`, `ticket-work`, `ticket-review`,
  `ticket-triage`, `ticket-design`, `ticket-release`; `CONTRIBUTING.md` describes the board they move issues on.
- **No attribution trailer or signature** in commit messages or pull request bodies.
- The design in clavia's `docs/design/sdks.md` is the source of truth for the public surface; a change to it
  goes through that document first.

## What it covers

- **A backend for frontend**: sign-in, the callback and sign-out as route handlers; tokens never reach the browser, only an opaque session handle in an `HttpOnly` cookie.
- **Server components and route handlers** read the session and call APIs with a fresh access token.
- **Refresh serialised across processes**, because server components render in parallel and Clavia's refresh tokens rotate with no grace period.
- **Back-channel logout** ends the application's sessions when Clavia ends the person's.
- **Step-up** (RFC 9470) when an API asks for a stronger sign-in.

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
