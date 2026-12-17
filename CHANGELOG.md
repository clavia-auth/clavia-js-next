# Changelog

All notable changes to `@clavia-auth/next` are written here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) with a version of its own. Each release states the
`@clavia-auth/core` range it supports and the Clavia releases it is tested against.

## [Unreleased]

## [0.18.2] - 2026-12-17

Takes `@clavia-auth/core` 0.21 as well as 0.20, for Clavia's dashboard. Nothing else changes; tested against Clavia
`edge`, on core 0.20.

### Changed

- **Takes `@clavia-auth/core` 0.21 too** (`^0.20.0 || ^0.21.0`): core 0.21 changes only its Management client, which
  this package does not use, so sign-in and sessions are the same on either.

## [0.18.1] - 2026-12-16

A fix to `issuerFor` behind a proxy, which Clavia's dashboard needs to serve every tenant. Needs `@clavia-auth/core`
0.20; tested against Clavia 0.17.1 and `edge`, on core 0.20.

### Fixed

- **`issuerFor` saw the server's port** (`http://…:3000`) beside the host the browser asked for, behind a proxy: the
  request's host was set without moving its port (the URL Standard keeps it), so `management.acme.example.com:3000`
  stood for no tenant and the routes answered `404`. The host and the port are now both the browser's.

## [0.18.0] - 2026-12-16

Sign-in by key, and the issuer of the request's host, for an application serving several tenants on their own hosts:
what Clavia's dashboard needs. Needs `@clavia-auth/core` 0.20. Unit-tested on core 0.20; the end-to-end suite did
not run on this change (Docker Hub refused the CI runners' image pulls), and core 0.20 signs in to two tenants of
Clavia's stack by key in its own.

### Added

- **A key instead of a secret** (`private_key_jwt`, `@clavia-auth/core` 0.20): `clientKey`, or `CLAVIA_CLIENT_KEY` (a
  private JWK, as JSON), for a client registered with `private_key_jwt`. `CLAVIA_CLIENT_SECRET` is then not needed.
- **The issuer of the request's host** (clavia-auth/clavia#27, slice 12): `issuerFor(request)` chooses the issuer, the
  application's origin and the client per request, from its `Host`, for an application serving several tenants on
  their own hosts, Clavia's dashboard first. Routes, server components and `fetch()` follow it; a session is served
  on the host it was made on alone.

### Changed

- **Needs `@clavia-auth/core` 0.20**, which brings both.

## [0.17.0] - 2026-12-16

Accepts `@clavia-auth/core` 0.19, whose Management client is generated from Clavia 0.17.1 and adds tenants. Nothing to
change in an application. Tested against Clavia 0.17.1 and `edge`, on core 0.19.

### Changed

- **Accepts `@clavia-auth/core` 0.19**, whose Management client is generated from Clavia 0.17.1 and adds tenants.
  Nothing to change in an application. Tested against Clavia 0.17.1 and `edge`, on core 0.19.

### Fixed

- **The end-to-end jobs start Clavia 0.17's stack** (#63): they fetch its PostgreSQL script, which makes the role the
  server connects as.

## [0.16.0] - 2026-12-15

Accepts `@clavia-auth/core` 0.18, whose Management client is generated from Clavia 0.16.0 and adds what the dashboard
needs to know: the registration policy, a key revocation's preview, the password screening, lists by id, and the
counts of sign-ins with a second factor and of new accounts. Nothing to change in an application. Tested against
Clavia 0.16.0 and `edge`, on core 0.18.

### Changed

- **Accepts `@clavia-auth/core` 0.18**, whose Management client is generated from Clavia 0.16.0. Nothing to change in
  an application. Tested against Clavia 0.16.0 and `edge`, on core 0.18.

## [0.15.0] - 2026-12-15

Accepts `@clavia-auth/core` 0.17, whose Management client is generated from Clavia 0.15.0 and adds when a webhook was
switched off. Nothing to change in an application. Tested against Clavia 0.15.0 and `edge`, on core 0.17.

### Changed

- **Accepts `@clavia-auth/core` 0.17**, whose Management client is generated from Clavia 0.15.0 and adds when a
  webhook was switched off and `webhook.enabled`. Nothing to change in an application. Tested against Clavia 0.15.0
  and `edge`, on core 0.17.

### Fixed

- **The step-up end-to-end test runs against Clavia 0.15.0** (#58): it finds Clavia's sign-in pages by their forms
  rather than their words, which 0.15.0 changed, and works against 0.14.0 still.

## [0.14.0] - 2026-12-14

Accepts `@clavia-auth/core` 0.16, whose Management client is generated from Clavia 0.14.0 and adds when an account's
password was set. Nothing to change in an application. Tested against Clavia 0.14.0 and `edge`, on core 0.16.

### Changed

- **`@clavia-auth/core` 0.16 is accepted**, beside 0.9 to 0.15: the peer range now ends in `|| ^0.16.0`. Core 0.16's
  Management client is generated from Clavia 0.14.0 and adds when an account's password was set and the encryption
  keys' audit event types; it removes, renames and re-signs nothing. Tested against Clavia 0.14.0 and `edge`, on core
  0.16.

## [0.13.0] - 2026-12-13

Accepts `@clavia-auth/core` 0.15, whose Management client is generated from Clavia 0.13.0 and adds the encryption keys
and what an application encrypts its requests with. Nothing to change in an application. Tested against Clavia 0.13.0
and `edge`, on core 0.15.

### Changed

- **`@clavia-auth/core` 0.15 is accepted**, beside 0.9 to 0.14: the peer range now ends in `|| ^0.15.0`. Core 0.15's
  Management client is generated from Clavia 0.13.0 and adds the encryption keys and what an application encrypts its
  requests with; it removes, renames and re-signs nothing. Tested against Clavia 0.13.0 and `edge`, on core 0.15.

## [0.12.0] - 2026-12-13

Accepts `@clavia-auth/core` 0.14, whose Management client is generated from Clavia 0.12.0 and adds an application's
keys for signed authorization requests. Nothing to change in an application. Tested against Clavia 0.12.0 and `edge`,
on core 0.14.

### Changed

- **`@clavia-auth/core` 0.14 is accepted**, beside 0.9 to 0.13: the peer range now ends in `|| ^0.14.0`. Core 0.14's
  Management client is generated from Clavia 0.12.0 and adds an application's keys for signed authorization requests;
  it removes, renames and re-signs nothing. Tested against Clavia 0.12.0 and `edge`, on core 0.14.

## [0.11.0] - 2026-12-13

Accepts `@clavia-auth/core` 0.13, whose Management client is generated from Clavia 0.11.0 and adds signing key rotation.
Nothing to change in an application. Tested against Clavia 0.11.0 and `edge`, on core 0.13.

### Changed

- **`@clavia-auth/core` 0.13 is accepted** (#47), beside 0.9 to 0.12: the peer range now ends in `|| ^0.13.0`. Core
  0.13's Management client is generated from Clavia 0.11.0 and adds signing key rotation (a next key, revocation); it
  changes `signingKeys.rotate()`'s arguments, which this package doesn't call, and removes and renames nothing. Tested
  against Clavia 0.11.0 and `edge`, on core 0.13.

## [0.10.0] - 2026-12-12

Accepts `@clavia-auth/core` 0.12 (`^0.9.0 || ^0.10.0 || ^0.11.0 || ^0.12.0`), whose Management client is generated from
Clavia 0.10.0 and adds each signing key's certificate. Nothing to change in an application. Tested against Clavia
0.10.0 and `edge`, on core 0.12.

### Changed

- **`@clavia-auth/core` 0.12 is accepted** (#44): the peer range is `^0.9.0 || ^0.10.0 || ^0.11.0 || ^0.12.0`. Core
  0.12's Management client is generated from Clavia 0.10.0 and adds each signing key's certificate; it removes and
  renames nothing. Tested against Clavia 0.10.0 and `edge`, on core 0.12.

## [0.9.0] - 2026-12-12

Accepts `@clavia-auth/core` 0.11 (`^0.9.0 || ^0.10.0 || ^0.11.0`), whose Management client is generated from Clavia
0.9.0 and adds user grants. Nothing to change in an application. Tested against Clavia 0.9.0 and `edge`, on core 0.11.

### Changed

- **`@clavia-auth/core` 0.11 is accepted** (#41): the peer range is `^0.9.0 || ^0.10.0 || ^0.11.0`. Core 0.11's
  Management client is generated from Clavia 0.9.0 and adds user grants; it removes and renames nothing. Tested
  against Clavia 0.9.0 and `edge`, on core 0.11.

## [0.8.0] - 2026-12-12

Accepts `@clavia-auth/core` 0.10 (`^0.9.0 || ^0.10.0`), whose Management client is generated from Clavia 0.8.0 and
adds client grants. Nothing to change in an application. Tested against Clavia 0.8.0 and `edge`, on core 0.10.

### Changed

- **`@clavia-auth/core` 0.10 is accepted** (#38): the peer range is `^0.9.0 || ^0.10.0`. Core 0.10's Management client
  is generated from Clavia 0.8.0 and adds client grants; it removes and renames nothing. Tested against Clavia 0.8.0
  and `edge`, on core 0.10.

## [0.7.0] - 2026-12-11

The session's ID token, from the server: `clavia.idToken()` (clavia-auth/clavia#333). Requires `@clavia-auth/core`
0.9 (`^0.9.0`; was 0.3 to 0.8), on which it is built. Tested against Clavia 0.7.0 and `edge`, on core 0.9.

### Added

- **`clavia.idToken()`** (#34): the session's compact ID token, or `null` without a session, in a server component,
  a route handler or a server action. It reads the session as `session()` does and refreshes nothing: an ID token
  past its `exp` is still returned. It proves the sign-in to the application and is not a credential for an API;
  server-only, like `accessToken()`. Built on `@clavia-auth/core`'s `idToken()`.
- **`onRefreshRefused(error)`**, passed on to `@clavia-auth/core`: told when a refresh returned an ID token that failed
  OpenID Connect Core §12.2's checks and the session ended.

### Changed

- **A refreshed ID token that fails OpenID Connect Core §12.2's checks ends the session** (`accessToken()` and
  `idToken()` return `null`), from `@clavia-auth/core`; it used to throw and keep it. Clavia returns no ID token at a
  refresh: nothing changes against it.
- **`@clavia-auth/core` 0.9 is required**: the peer range is `^0.9.0`. Install `@clavia-auth/core@^0.9.0` beside
  this release.

## [0.6.1] - 2026-12-06

`@clavia-auth/core` 0.8 is accepted too. Tested against Clavia 0.7.0 (was 0.6.1) and `edge`, on core 0.8.

### Changed

- `@clavia-auth/core` 0.8 is accepted (`^0.3.0 || ^0.4.0 || ^0.5.0 || ^0.6.0 || ^0.7.0 || ^0.8.0`). Its Management
  client follows Clavia 0.7.0, and its API check accepts `Ed25519` DPoP proofs; nothing here changes, and nothing to
  do.

## [0.6.0] - 2026-12-01

A page that knows which address the person will use can say so, and Clavia's sign-in page opens with it filled in.
`@clavia-auth/core` 0.7 is accepted too. Tested against Clavia 0.6.1 and `edge`, on core 0.7.

### Added

- **`requireSession({ loginHint })`** (#29): the sign-in path `requireSession()` and `fetch()` redirect to carries
  `login_hint`, as `GET /auth/sign-in?login_hint=…` already did through `routes()` (OpenID Connect Core §3.1.2.1).
  The value is passed on as given: the core keeps an address of at most 254 characters and drops anything else, and
  the sign-in goes on either way. A step-up carries no hint. The hint reaches the issuer with core 0.7 and Clavia's
  release after 0.6.1 (clavia-auth/clavia#298); with core 0.6, or Clavia 0.6.1, it is ignored.

### Changed

- `@clavia-auth/core` 0.7 is accepted (`^0.3.0 || ^0.4.0 || ^0.5.0 || ^0.6.0 || ^0.7.0`). It passes `login_hint` on,
  and fetches the keys that check a back-channel logout token again once they are an hour old. Nothing to change.

## [0.5.0] - 2026-11-30

`@clavia-auth/core` 0.6 is accepted too. It checks a back-channel logout token without calling the issuer, and holds
ID and logout tokens to the algorithm the client is registered with (`idTokenSigningAlgorithm`, RS256 by default),
which this package passes through like every core option. Tested against Clavia 0.6.1 and `edge`, on core 0.6.

### Changed

- `@clavia-auth/core` 0.6 is accepted (`^0.3.0 || ^0.4.0 || ^0.5.0 || ^0.6.0`). An issuer that signs with anything but RS256 needs
  `idTokenSigningAlgorithm` set, as core 0.6 says; Clavia signs with RS256.

## [0.4.0] - 2026-11-29

An application under a `basePath` can sign people in, and `@clavia-auth/core` 0.5 is accepted beside 0.3 and 0.4.
Tested against Clavia 0.6.1 and `edge`, with the example application under a `basePath`, on core 0.5.

### Changed

- `@clavia-auth/core` 0.5 is accepted too (`^0.3.0 || ^0.4.0 || ^0.5.0`): its change is in
  `@clavia-auth/core/management`, and this package works the same on it.

### Added

- `basePath`: an application under `next.config`'s `basePath` (`/dashboard`, beside something else on its host)
  passes it to `createClavia`. The routes, the address after sign-in and after sign-out, `requireSession()`,
  `fetch()`'s step-up and `proxy()` then carry it where the browser leaves Next's routing, while every path given
  stays written without it. Without it, nothing changes.

## [0.3.0] - 2026-11-29

`@clavia-auth/core` 0.4 is accepted beside 0.3. Nothing changes for an application on core 0.3. Tested against
Clavia 0.6.1 and `edge`, on core 0.4.

### Changed

- `@clavia-auth/core` 0.4 is accepted too (`^0.3.0 || ^0.4.0`): its changes are in `@clavia-auth/core/api` and
  `@clavia-auth/core/testing`, and this package works the same on it.

## [0.2.0] - 2026-11-29

Sessions ended at Clavia end in the application too, an API asking for a stronger sign-in sends the person
through a step-up and back, and tokens can be bound to a key (DPoP). For `@clavia-auth/core` `^0.3.0` and Next.js
16 and later. Tested against Clavia 0.6.1 and `edge`, end to end through the example application: back-channel
logout, step-up, and a DPoP client signing in, refreshing and calling userinfo.

### Changed

- **Breaking:** `@clavia-auth/core` `^0.3.0` (was `^0.2.1`). Core now requires a replay cache, where back-channel
  logout tokens are remembered so each is accepted once: `createClavia` takes a `replayCache`. Without one it keeps
  them in memory, for development only, which is refused when `NODE_ENV` is `production`: pass
  `replayCache: redisReplayCache(redis)` from `@clavia-auth/core/redis` there.

### Added

- Back-channel logout: `routes()` serves `POST /auth/backchannel-logout`, where Clavia posts a logout token when a
  person's session ends there (an operator, a deactivation, a directory), and their sessions end in the
  application. Register `{CLAVIA_APP_URL}/auth/backchannel-logout` as the client's back-channel logout URI.
- `clavia.fetch(input, init)`: calls an API with the session's access token, refreshed first when due, with a DPoP
  proof when `dpop` is on. Without a session, it sends the person to sign in. When the API asks for a stronger
  sign-in (RFC 9470), it sends them through a step-up and back to the page they were on.
- `StepUpRequired` and `isStepUpRequired`, re-exported from `@clavia-auth/core`.
- DPoP: `dpop: true` binds each session's tokens to a key of its own (RFC 9449), for a client registered with
  `dpop_bound_access_tokens`: sign-in, refresh, userinfo and `clavia.fetch()` carry a proof made with it.

## [0.1.0] - 2026-11-29

The first release: sign-in for a Next.js App Router application, with the session on the server and tokens that
never reach the browser. For `@clavia-auth/core` `^0.2.1` and Next.js 16 and later, on Node.js 22.12 or later.
Tested against Clavia 0.6.1 and `edge`, with a real browser, by an example application running as three
processes on one Redis.

### Added

- `createClavia`: sign-in for a Next.js App Router application, as a backend for frontend on `@clavia-auth/core`
  (`^0.2.1`). Options left out come from `CLAVIA_ISSUER`, `CLAVIA_CLIENT_ID`, `CLAVIA_CLIENT_SECRET`,
  `CLAVIA_APP_URL` and `CLAVIA_SESSION_KEY`, read at the first use.
- `routes()`: the route handlers of sign-in, the callback and sign-out, for `app/auth/[action]/route.ts`.
- `session()`, `requireSession()` and `accessToken()`, in server components, route handlers and server actions,
  from Next.js's cookies. The access token is refreshed on the server, under the session's lock: server components
  rendering at once make one refresh.
- `proxy()`, for `proxy.ts`: a browser without a session cookie is sent to sign in, and back to the page it asked
  for.

[Unreleased]: https://github.com/clavia-auth/clavia-js-next/compare/v0.18.2...HEAD
[0.18.2]: https://github.com/clavia-auth/clavia-js-next/compare/v0.18.1...v0.18.2
[0.18.1]: https://github.com/clavia-auth/clavia-js-next/compare/v0.18.0...v0.18.1
[0.18.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/clavia-auth/clavia-js-next/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/clavia-auth/clavia-js-next/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/clavia-auth/clavia-js-next/releases/tag/v0.1.0
