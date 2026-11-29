# Changelog

All notable changes to `@clavia-auth/next` are written here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) with a version of its own. Each release states the
`@clavia-auth/core` range it supports and the Clavia releases it is tested against.

## [Unreleased]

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

[Unreleased]: https://github.com/clavia-auth/clavia-js-next/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/clavia-auth/clavia-js-next/releases/tag/v0.1.0
