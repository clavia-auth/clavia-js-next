# End-to-end tests

`npm run e2e` runs `test/e2e/*.test.ts` against Clavia as it is deployed: the stack of clavia's
[`test/e2e`](https://github.com/clavia-auth/clavia/tree/main/test/e2e), started by its `up.sh`
(Caddy with the production Caddyfile and a test certificate, PHP-FPM, PostgreSQL, Redis, OpenFGA,
Mailpit). Nothing is faked. CI runs them against the release `package.json` states (`clavia.release`)
and against `edge` (`.github/workflows/e2e.yml`).

- `sign-in.test.ts`: the example application of `examples/app`, built and started by Next.js as three processes on
  one Redis, driven by Chromium through Clavia's own pages. A browser sent from a protected page to sign in comes
  back to it; twenty server components rendering at once make one refresh (two of the processes add 12 and 18 hours
  to their clock, `CLAVIA_EXAMPLE_CLOCK_OFFSET`, so the token is due to them), the session survives it; and the
  person signs out at Clavia.
- `dpop.test.ts`: a client registered with `dpop_bound_access_tokens`, whose every token request Clavia refuses
  without a proof, signs in through the example with `dpop: true` (`CLAVIA_DPOP=1`), calls userinfo through
  `clavia.fetch()`, and refreshes once for twenty server components. The example's test-only `/bearer` probe
  (`CLAVIA_EXAMPLE_PROBES=1`) shows that Clavia refuses the bound token sent without a proof, from the server and
  without showing it. The refresh is forced by marking the stored token expired with the session key, through
  core's sealing module loaded from its build: a clock ahead, as in `sign-in.test.ts`, would date the proofs ahead,
  and Clavia accepts them at most 5 seconds ahead.

## On your machine

Docker and [mkcert](https://github.com/FiloSottile/mkcert), then clavia's stack, from a checkout
of clavia at the release under test, here beside this repository:

```bash
git clone --branch v0.16.0 --depth 1 https://github.com/clavia-auth/clavia.git
export CLAVIA_E2E_COMPOSE_OVERRIDE="$PWD/test/e2e/compose.override.yaml"
CLAVIA_E2E_IMAGE=ghcr.io/clavia-auth/clavia:0.16.0 clavia/test/e2e/up.sh
docker run -d --rm --name clavia-js-next-e2e-redis -p 16379:6379 redis:7-alpine
npm run build && npx next build examples/app && npx playwright install chromium
CLAVIA_E2E_REDIS_URL=redis://127.0.0.1:16379/15 npm run e2e
docker stop clavia-js-next-e2e-redis && clavia/test/e2e/down.sh
```

`CLAVIA_E2E_COMPOSE_OVERRIDE` merges `compose.override.yaml` into the stack (`up.sh` and `down.sh` both read it):
to Clavia's containers, `app.clavia.test` is then this machine. The back-channel logout test registers
`https://app.clavia.test:<port>/auth/backchannel-logout` and opens an https door on that port, with the stack's own
certificate, passing Clavia's logout token on to the example: Clavia posts logout tokens over https only. The
step-up test sets the Management API's `mfa_policy`, and puts it back.

The sign-in test needs the package and the example built (the example imports the package by its name, as an
application does),
Playwright's Chromium, and a Redis of its own at `CLAVIA_E2E_REDIS_URL`: without one it is skipped. Never point it
at a Redis that holds anything worth keeping.

The tests call the stack's names (`auth.clavia.test`, `management.clavia.test`) as they are, over a
connection to wherever Caddy is published, and trust the stack's own CA only: no `/etc/hosts` entry
is needed. What they read, with its default:

| Variable                | Default                       | What                                                 |
| ----------------------- | ----------------------------- | ---------------------------------------------------- |
| `CLAVIA_E2E_WORK`       | `clavia/test/e2e/.work`       | what `up.sh` leaves: the CA and the seed output      |
| `CLAVIA_E2E_ADDRESS`    | `127.0.0.1`                   | where Caddy is published                             |
| `CLAVIA_E2E_HTTPS_PORT` | `443`                         | its https port: set it with `up.sh`'s own when moved |
| `CLAVIA_E2E_CA`         | `$CLAVIA_E2E_WORK/rootCA.pem` | the CA of the stack's certificate                    |
| `CLAVIA_E2E_SEED`       | `$CLAVIA_E2E_WORK/seed.txt`   | `seed-dev`'s output, with the machine client         |
| `CLAVIA_E2E_REDIS_URL`  | none: the sign-in test skips  | the Redis the example keeps its sessions in          |

With Clavia's development stack already on ports 80 and 443, move this one:
`CLAVIA_E2E_HTTP_PORT=18080 CLAVIA_E2E_HTTPS_PORT=18443 clavia/test/e2e/up.sh`, then
`CLAVIA_E2E_HTTPS_PORT=18443 npm run e2e`.

**The browser** is sent to `https://auth.clavia.test` (port 443) by the redirects. It goes through a small proxy
the test starts (`test/e2e/support/browser.ts`), which tunnels every connection to a stack name to
`CLAVIA_E2E_ADDRESS:CLAVIA_E2E_HTTPS_PORT`: so it works on moved ports too, with no `/etc/hosts` entry. The
example application, on `http://localhost`, is reached directly. Chromium trusts the stack's certificate by its
public key (`--ignore-certificate-errors-spki-list`), and nothing else that is not trusted already.

The stack is shared by the whole run and never wiped: each test makes what it needs under a name no
other run uses.
