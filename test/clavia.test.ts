import { memoryAttemptStore, memoryReplayCache, memorySessionStore, type SignInRefused } from "@clavia-auth/core";
import { fakeProvider, type FakeProvider } from "@clavia-auth/core/testing";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createClavia, type NextClavia, RETURN_TO_HEADER } from "../src/index.js";
import { coreOptions, perIssuerOptions } from "../src/options.js";

// What a server component sees: the browser's cookies, read only, and the request headers.
const browser = { cookies: new Map<string, string>(), headers: new Headers() };
vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      getAll: () => [...browser.cookies].map(([name, value]) => ({ name, value })),
    }),
  headers: () => Promise.resolve(browser.headers),
}));
// Next's redirect() throws to stop rendering; this one throws what it was given.
class Redirected extends Error {
  constructor(readonly location: string) {
    super(`redirect to ${location}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (location: string) => {
    throw new Redirected(location);
  },
}));

const APP = "https://app.example.test";
const KEY = Buffer.alloc(32, 7).toString("base64url");

function clock(start = Date.now()) {
  let now = start;

  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

/** An API the application calls with `clavia.fetch()`; each test says how it answers. */
const API = "https://reports.example.test";
let api: (request: Request) => Response = () => new Response("no API in this test", { status: 500 });

async function setUp(
  accessTokenLifetime = 300,
  {
    dpop = false,
    basePath,
    onRefreshRefused,
  }: { dpop?: boolean; basePath?: string; onRefreshRefused?: (error: SignInRefused) => void } = {},
) {
  const time = clock();
  const provider = await fakeProvider({
    clock: time,
    accessTokenLifetime,
    person: { sub: "usr_1", name: "Ada" },
    // A client registered with dpop_bound_access_tokens: the issuer refuses a token request without a proof.
    requireDpop: dpop,
  });
  const clavia = createClavia({
    dpop,
    ...(basePath === undefined ? {} : { basePath }),
    ...(onRefreshRefused === undefined ? {} : { onRefreshRefused }),
    issuer: provider.issuer,
    clientId: provider.clientId,
    clientSecret: provider.clientSecret,
    appUrl: APP,
    sessionKey: KEY,
    sessions: memorySessionStore({ production: false, clock: time }),
    attempts: memoryAttemptStore({ production: false, clock: time }),
    replayCache: memoryReplayCache({ production: false, clock: time }),
    fetch: (input, init) => {
      const request = new Request(input, init);

      return request.url.startsWith(`${API}/`) ? Promise.resolve(api(request)) : provider.fetch(request);
    },
    clock: time,
  });

  return { clavia, provider, time };
}

/** Signs in through the routes, as a browser would, and keeps the cookies it is given in `browser`. */
async function signIn(clavia: NextClavia, provider: FakeProvider): Promise<Response> {
  const { GET } = clavia.routes();
  const started = await GET(new Request(`${APP}/auth/sign-in?return_to=/reports`));
  keep(started);
  const callback = await provider.authorize(started.headers.get("Location") ?? "");
  const done = await GET(new Request(callback, { headers: { Cookie: cookieHeader() } }));
  keep(done);

  return done;
}

function keep(response: Response): void {
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(";")[0] ?? "";
    const name = pair.slice(0, pair.indexOf("="));
    const value = pair.slice(pair.indexOf("=") + 1);
    if (/Max-Age=0(;|$)/.test(cookie)) {
      browser.cookies.delete(name);
    } else {
      browser.cookies.set(name, value);
    }
  }
}

/** The claims of a compact JWT, unchecked: the core has checked it. */
function decodeJwt(jwt: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, unknown>;
}

function cookieHeader(): string {
  return [...browser.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
}

beforeEach(() => {
  browser.cookies.clear();
  browser.headers = new Headers();
  api = () => new Response("no API in this test", { status: 500 });
});

describe("createClavia", () => {
  it("reads nothing until it is used, so `next build` needs no environment", () => {
    expect(() => createClavia()).not.toThrow();
  });

  it("takes each option left out from its CLAVIA_* variable, and the options given first", () => {
    const options = coreOptions(
      { clientId: "given" },
      {
        CLAVIA_ISSUER: "https://auth.example.test",
        CLAVIA_CLIENT_ID: "from-env",
        CLAVIA_CLIENT_SECRET: "secret",
        CLAVIA_APP_URL: APP,
        CLAVIA_SESSION_KEY: `${KEY}, ${Buffer.alloc(32, 8).toString("base64url")}`,
      },
    );

    expect(options).toMatchObject({
      issuer: "https://auth.example.test",
      clientId: "given",
      clientSecret: "secret",
      appUrl: APP,
      sessionKey: [KEY, Buffer.alloc(32, 8).toString("base64url")],
    });
  });

  it("names the variable of an option it cannot find", () => {
    expect(() => coreOptions({}, { CLAVIA_ISSUER: "https://auth.example.test" })).toThrow(
      /clientId is required: pass it to createClavia, or set CLAVIA_CLIENT_ID/,
    );
  });

  it("refuses its in-memory stores in production", () => {
    const env = {
      NODE_ENV: "production",
      CLAVIA_ISSUER: "https://auth.example.test",
      CLAVIA_CLIENT_ID: "app",
      CLAVIA_CLIENT_SECRET: "secret",
      CLAVIA_APP_URL: APP,
      CLAVIA_SESSION_KEY: KEY,
    };

    const stores = {
      sessions: memorySessionStore({ production: false }),
      attempts: memoryAttemptStore({ production: false }),
      replayCache: memoryReplayCache({ production: false }),
    };

    expect(() => coreOptions({}, env)).toThrow(/refused in production/);
    expect(() => coreOptions({ sessions: stores.sessions, attempts: stores.attempts }, env)).toThrow(
      /memoryReplayCache .*refused in production/,
    );
    expect(() => coreOptions(stores, env)).not.toThrow();
  });
});

describe("routes()", () => {
  it("signs in, and hands the browser a session cookie and nothing else", async () => {
    const { clavia, provider } = await setUp();

    const done = await signIn(clavia, provider);

    expect(done.status).toBe(303);
    expect(done.headers.get("Location")).toBe(`${APP}/reports`);
    // What the browser gets: an empty body, the attempt cookie cleared, and a 256-bit handle. No token.
    expect(await done.text()).toBe("");
    const values = done.headers.getSetCookie().map((cookie) => (cookie.split(";")[0] ?? "").split("=")[1] ?? "");
    expect(values.filter((value) => value !== "")).toEqual([expect.stringMatching(/^[A-Za-z0-9_-]{43}$/)]);
    expect(done.headers.getSetCookie().every((cookie) => /HttpOnly/.test(cookie) && /SameSite=Lax/.test(cookie))).toBe(
      true,
    );
    expect(done.headers.getSetCookie().some((cookie) => cookie.startsWith("__Host-") && /Secure/.test(cookie))).toBe(
      true,
    );
  });

  it("signs out with a POST from the application's own pages", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);

    const out = await clavia
      .routes()
      .POST(new Request(`${APP}/auth/sign-out`, { method: "POST", headers: { Cookie: cookieHeader(), Origin: APP } }));
    keep(out);

    expect(out.status).toBe(303);
    expect(await clavia.session()).toBeNull();
  });
});

describe("back-channel logout, through routes()", () => {
  function logout(clavia: NextClavia, token: string) {
    return clavia.routes().POST(
      new Request(`${APP}/auth/backchannel-logout`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ logout_token: token }),
      }),
    );
  }

  it("ends the session Clavia names, with no cookie and no Origin: Clavia posts it server to server", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);
    expect(await clavia.session()).not.toBeNull();

    const answer = await logout(clavia, await provider.logoutToken());

    expect(answer.status).toBe(200);
    expect(answer.headers.get("Cache-Control")).toBe("no-store");
    expect(await clavia.session()).toBeNull();
  });

  it("accepts a logout token once", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);
    const token = await provider.logoutToken();

    expect((await logout(clavia, token)).status).toBe(200);
    expect((await logout(clavia, token)).status).toBe(400);
  });

  it("refuses a logout token the issuer did not sign, and keeps the session", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);

    const answer = await logout(clavia, await provider.logoutToken({ signedWith: "foreign" }));

    expect(answer.status).toBe(400);
    expect(await clavia.session()).not.toBeNull();
  });
});

describe("fetch()", () => {
  it("calls the API with the session's token, and gives its answer", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);
    const token = await clavia.accessToken();
    let seen: string | null = null;
    api = (request) => {
      seen = request.headers.get("Authorization");

      return Response.json({ reports: 3 });
    };

    const answer = await clavia.fetch(`${API}/api/reports`);

    expect(await answer.json()).toEqual({ reports: 3 });
    expect(seen).toBe(`Bearer ${token ?? ""}`);
  });

  it("gives back any other refusal as the API sent it", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);
    api = () =>
      new Response("forbidden", { status: 403, headers: { "WWW-Authenticate": 'Bearer error="insufficient_scope"' } });

    const answer = await clavia.fetch(`${API}/api/reports`);

    expect(answer.status).toBe(403);
  });

  it("sends a person without a session to sign in, back to the page", async () => {
    const { clavia } = await setUp();
    browser.headers.set(RETURN_TO_HEADER, "/reports");

    await expect(clavia.fetch(`${API}/api/reports`)).rejects.toMatchObject({
      location: "/auth/sign-in?return_to=%2Freports",
    });
  });

  it("sends a person without a session to sign in with the address the page knows", async () => {
    const { clavia } = await setUp();
    browser.headers.set(RETURN_TO_HEADER, "/reports");

    await expect(clavia.fetch(`${API}/api/reports`, {}, { loginHint: "ada@example.test" })).rejects.toMatchObject({
      location: "/auth/sign-in?return_to=%2Freports&login_hint=ada%40example.test",
    });
  });

  it("sends the person through a step-up when the API asks for a stronger sign-in, and back to the page", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);
    browser.headers.set(RETURN_TO_HEADER, "/reports?year=2026");
    api = () =>
      new Response(null, {
        status: 401,
        headers: {
          "WWW-Authenticate":
            'Bearer error="insufficient_user_authentication", acr_values="urn:clavia:acr:mfa", max_age=300',
        },
      });

    // A step-up carries no hint: the person is signed in, and the issuer knows who they are.
    const refusal: unknown = await clavia
      .fetch(`${API}/api/reports`, {}, { loginHint: "ada@example.test" })
      .catch((error: unknown) => error);

    const location = new URL((refusal as { location: string }).location, APP);
    expect(location.pathname).toBe("/auth/sign-in");
    expect(Object.fromEntries(location.searchParams)).toEqual({
      acr_values: "urn:clavia:acr:mfa",
      max_age: "300",
      return_to: "/reports?year=2026",
    });
  });

  it("comes back to / after a step-up when the page has no local path to return to", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);
    api = () =>
      new Response(null, {
        status: 401,
        headers: { "WWW-Authenticate": 'Bearer error="insufficient_user_authentication", acr_values="mfa"' },
      });

    await expect(clavia.fetch(`${API}/api/reports`, undefined, { returnTo: "//evil.example" })).rejects.toMatchObject({
      location: "/auth/sign-in?acr_values=mfa&return_to=%2F",
    });
  });
});

describe("in a server component", () => {
  it("reads the session from the browser's cookies, with no token in it", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);

    const session = await clavia.session();

    expect(session?.person).toMatchObject({ sub: "usr_1", name: "Ada" });
    expect(Object.keys(session ?? {}).sort()).toEqual(["data", "person", "scopes"]);
  });

  it("has no session without the cookie", async () => {
    const { clavia } = await setUp();

    expect(await clavia.session()).toBeNull();
    expect(await clavia.accessToken()).toBeNull();
  });

  it("refreshes once for twenty server components rendering at once, and sets no cookie", async () => {
    const { clavia, provider, time } = await setUp(300);
    await signIn(clavia, provider);
    const before = await clavia.accessToken();
    const cookiesBefore = new Map(browser.cookies);
    time.advance(300_000);

    const tokens = await Promise.all(Array.from({ length: 20 }, () => clavia.accessToken()));

    expect(provider.refreshes).toBe(1);
    expect(new Set(tokens).size).toBe(1);
    expect(tokens[0]).not.toBe(before);
    // The mocked cookie store cannot be written to, as in a server component: nothing tried to.
    expect(browser.cookies).toEqual(cookiesBefore);
  });

  it("idToken() is the session's ID token, as Clavia signed it, and refreshes nothing", async () => {
    const { clavia, provider, time } = await setUp(300);
    await signIn(clavia, provider);
    time.advance(600_000);

    const idToken = await clavia.idToken();

    expect(decodeJwt(idToken ?? "")).toMatchObject({ iss: provider.issuer, sub: "usr_1", aud: provider.clientId });
    expect(provider.refreshes).toBe(0);
  });

  it("idToken() is null without a session", async () => {
    const { clavia } = await setUp();

    expect(await clavia.idToken()).toBeNull();
  });

  it("idToken() keeps the ID token a refresh returned", async () => {
    const { clavia, provider, time } = await setUp(300);
    await signIn(clavia, provider);
    const before = await clavia.idToken();
    time.advance(300_000);

    await clavia.accessToken();
    const after = await clavia.idToken();

    expect(provider.refreshes).toBe(1);
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
    expect(decodeJwt(after ?? "").sub).toBe("usr_1");
  });

  it("ends the session when a refresh returns an ID token that fails OpenID Connect Core §12.2", async () => {
    const refused: SignInRefused[] = [];
    const { clavia, provider, time } = await setUp(300, { onRefreshRefused: (error) => refused.push(error) });
    await signIn(clavia, provider);
    time.advance(300_000);
    provider.next.idToken = { claims: { sub: "usr_someone_else" } };

    expect(await clavia.accessToken()).toBeNull();
    expect(await clavia.idToken()).toBeNull();
    expect(await clavia.session()).toBeNull();
    expect(refused.map(({ reason, code }) => ({ reason, code }))).toEqual([
      { reason: "provider_error", code: "id_token_sub" },
    ]);
  });

  it("requireSession() returns the session when there is one", async () => {
    const { clavia, provider } = await setUp();
    await signIn(clavia, provider);

    await expect(clavia.requireSession()).resolves.toMatchObject({ person: { sub: "usr_1" } });
  });

  it("requireSession() sends to sign in, back to the path the proxy saw", async () => {
    const { clavia } = await setUp();
    browser.headers.set(RETURN_TO_HEADER, "/reports?year=2026");

    await expect(clavia.requireSession()).rejects.toMatchObject({
      location: "/auth/sign-in?return_to=%2Freports%3Fyear%3D2026",
    });
  });

  it.each([
    ["the path given", { returnTo: "/billing" }, "/auth/sign-in?return_to=%2Fbilling"],
    ["no path, and no proxy", {}, "/auth/sign-in?return_to=%2F"],
    ["a path that is not local", { returnTo: "//evil.example" }, "/auth/sign-in"],
  ])("requireSession() comes back to %s", async (_, options, location) => {
    const { clavia } = await setUp();

    await expect(clavia.requireSession(options)).rejects.toMatchObject({ location });
  });

  it.each([
    [
      "the address the page knows",
      { returnTo: "/billing", loginHint: "ada@example.test" },
      "/auth/sign-in?return_to=%2Fbilling&login_hint=ada%40example.test",
    ],
    [
      "a hint with no path to come back to",
      { returnTo: "//evil.example", loginHint: "ada@example.test" },
      "/auth/sign-in?login_hint=ada%40example.test",
    ],
    [
      "what the core will drop, as it was given",
      { loginHint: "not an address" },
      "/auth/sign-in?return_to=%2F&login_hint=not%20an%20address",
    ],
  ])("requireSession() asks the sign-in page to open with %s", async (_, options, location) => {
    const { clavia } = await setUp();

    await expect(clavia.requireSession(options)).rejects.toMatchObject({ location });
  });
});

describe("proxy()", () => {
  async function proxied(path: string, init: { method?: string; cookie?: boolean } = {}) {
    const { clavia, provider } = await setUp();
    if (init.cookie === true) {
      await signIn(clavia, provider);
    }
    const proxy = clavia.proxy({ public: [/^\/$/, "/pricing"] });

    return proxy(
      new NextRequest(`${APP}${path}`, {
        method: init.method ?? "GET",
        headers: init.cookie === true ? { Cookie: cookieHeader() } : {},
      }),
    );
  }

  it("sends a browser without a session cookie to sign in, and back", async () => {
    const response = await proxied("/reports?year=2026");

    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(`${APP}/auth/sign-in?return_to=%2Freports%3Fyear%3D2026`);
  });

  it("lets a browser with a session cookie through, telling requireSession() where it was going", async () => {
    const response = await proxied("/reports", { cookie: true });

    expect(response.headers.get("Location")).toBeNull();
    expect(response.headers.get(`x-middleware-request-${RETURN_TO_HEADER}`)).toBe("/reports");
  });

  it.each([
    ["a public path", "/", {}],
    ["a public path given as a string", "/pricing", {}],
    ["the sign-in route", "/auth/sign-in", {}],
    ["the callback", "/auth/callback?code=x", {}],
    ["back-channel logout, posted without a cookie", "/auth/backchannel-logout", { method: "POST" }],
    ["a POST, for its route to refuse", "/reports", { method: "POST" }],
  ])("lets through %s", async (_, path, init) => {
    const response = await proxied(path, init);

    expect(response.headers.get("Location")).toBeNull();
  });

  it("does not ask to come back to a path that is not local", async () => {
    const response = await proxied("//evil.example/x");

    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("Location") ?? "").searchParams.has("return_to")).toBe(false);
  });
});

describe("DPoP", () => {
  async function userinfoEndpoint(provider: FakeProvider): Promise<string> {
    const discovery = await provider.fetch(`${provider.issuer}/.well-known/openid-configuration`);
    const { userinfo_endpoint } = (await discovery.json()) as { userinfo_endpoint: string };

    return userinfo_endpoint;
  }

  it("signs in with `dpop: true` against an issuer that refuses tokens without a proof", async () => {
    const { clavia, provider } = await setUp(300, { dpop: true });

    const done = await signIn(clavia, provider);

    expect(done.status).toBe(303);
    expect(new URL(done.headers.get("Location") ?? "", APP).pathname).toBe("/reports");
    expect(await clavia.session()).toMatchObject({ person: { sub: "usr_1" } });
  });

  it("calls the issuer's userinfo through fetch() with a proof made by the session's key", async () => {
    const { clavia, provider } = await setUp(300, { dpop: true });
    await signIn(clavia, provider);

    const answer = await clavia.fetch(await userinfoEndpoint(provider));

    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({ sub: "usr_1", name: "Ada" });
  });

  it("sends a bound token as DPoP with a proof naming it, never as Bearer", async () => {
    const { clavia, provider } = await setUp(300, { dpop: true });
    await signIn(clavia, provider);
    const seen: { authorization: string | null; proof: string | null }[] = [];
    api = (request) => {
      seen.push({ authorization: request.headers.get("Authorization"), proof: request.headers.get("DPoP") });

      return Response.json({ reports: 3 });
    };

    await clavia.fetch(`${API}/api/reports`, { method: "POST", body: "{}" });

    expect(seen).toHaveLength(1);
    const { authorization, proof } = seen[0] ?? { authorization: null, proof: null };
    expect(authorization).toMatch(/^DPoP /);
    expect(proof).not.toBeNull();
    const [header, claims] = (proof ?? "")
      .split(".")
      .slice(0, 2)
      .map((part) => JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as Record<string, unknown>);
    expect(header).toMatchObject({ typ: "dpop+jwt", alg: "ES256" });
    expect(claims).toMatchObject({ htm: "POST", htu: `${API}/api/reports` });
    expect(claims?.ath).toEqual(expect.any(String));
  });

  it("sends the call again once with the nonce an API asks for", async () => {
    const { clavia, provider } = await setUp(300, { dpop: true });
    await signIn(clavia, provider);
    const proofs: string[] = [];
    api = (request) => {
      const proof = request.headers.get("DPoP") ?? "";
      proofs.push(proof);
      const claims = JSON.parse(atob((proof.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/"))) as {
        nonce?: string;
      };

      return claims.nonce === "n-1"
        ? Response.json({ reports: 3 })
        : new Response(null, {
            status: 401,
            headers: { "WWW-Authenticate": 'DPoP error="use_dpop_nonce"', "DPoP-Nonce": "n-1" },
          });
    };

    const answer = await clavia.fetch(`${API}/api/reports`);

    expect(answer.status).toBe(200);
    expect(proofs).toHaveLength(2);
  });

  it("refreshes with a proof when the access token is due, and keeps the same key", async () => {
    const { clavia, provider, time } = await setUp(120, { dpop: true });
    await signIn(clavia, provider);
    const before = await clavia.accessToken();
    time.advance(90_000);

    const after = await clavia.accessToken();

    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
    const answer = await clavia.fetch(await userinfoEndpoint(provider));
    expect(answer.status).toBe(200);
  });

  it("cannot sign in without `dpop` when the issuer refuses tokens without a proof", async () => {
    const time = clock();
    const provider = await fakeProvider({ clock: time, requireDpop: true });
    const clavia = createClavia({
      issuer: provider.issuer,
      clientId: provider.clientId,
      clientSecret: provider.clientSecret,
      appUrl: APP,
      sessionKey: KEY,
      sessions: memorySessionStore({ production: false, clock: time }),
      attempts: memoryAttemptStore({ production: false, clock: time }),
      replayCache: memoryReplayCache({ production: false, clock: time }),
      fetch: (input, init) => provider.fetch(new Request(input, init)),
      clock: time,
    });

    const done = await signIn(clavia, provider);

    expect(done.status).toBeGreaterThanOrEqual(400);
    expect(await clavia.session()).toBeNull();
  });
});

describe("under a basePath", () => {
  const BASE = "/dashboard";
  /** What Next hands a route handler: the URL without the basePath. */
  const asNextGivesIt = (url: string | URL): string => String(url).replace(`${APP}${BASE}`, APP);

  async function signInUnder(clavia: NextClavia, provider: FakeProvider, query = "?return_to=/dashboard/reports") {
    const { GET } = clavia.routes();
    const started = await GET(new Request(`${APP}/auth/sign-in${query}`));
    keep(started);
    const callback = await provider.authorize(started.headers.get("Location") ?? "");
    const done = await GET(new Request(asNextGivesIt(callback), { headers: { Cookie: cookieHeader() } }));
    keep(done);

    return { started, callback, done };
  }

  it("gives the core its routes and the signed-out page under the basePath", () => {
    const options = coreOptions(
      { basePath: BASE },
      {
        CLAVIA_ISSUER: "https://auth.example.test",
        CLAVIA_CLIENT_ID: "app",
        CLAVIA_CLIENT_SECRET: "s",
        CLAVIA_APP_URL: APP,
        CLAVIA_SESSION_KEY: KEY,
      },
    );

    expect(options.routes?.base).toBe("/dashboard/auth");
    expect(options.signedOutPath).toBe("/dashboard");
    expect(options).not.toHaveProperty("basePath");
    const given = coreOptions(
      { basePath: BASE, routes: { base: "/login/" }, signedOutPath: "/signed-out" },
      {
        CLAVIA_ISSUER: "https://auth.example.test",
        CLAVIA_CLIENT_ID: "app",
        CLAVIA_CLIENT_SECRET: "s",
        CLAVIA_APP_URL: APP,
        CLAVIA_SESSION_KEY: KEY,
      },
    );
    expect(given.routes?.base).toBe("/dashboard/login");
    expect(given.signedOutPath).toBe("/dashboard/signed-out");
  });

  it.each(["dashboard", "/dashboard/", "/", "//dashboard", "/dash board", "/dashboard?x=1"])(
    "refuses a basePath of %j",
    (basePath) => {
      expect(() =>
        coreOptions(
          { basePath },
          {
            CLAVIA_ISSUER: "https://auth.example.test",
            CLAVIA_CLIENT_ID: "app",
            CLAVIA_CLIENT_SECRET: "s",
            CLAVIA_APP_URL: APP,
            CLAVIA_SESSION_KEY: KEY,
          },
        ),
      ).toThrow(/basePath/);
    },
  );

  it("signs in through routes Next hands without the basePath, and comes back under it", async () => {
    const { clavia, provider } = await setUp(300, { basePath: BASE });

    const { callback, done } = await signInUnder(clavia, provider);

    expect(new URL(callback).pathname).toBe("/dashboard/auth/callback");
    expect(done.status).toBe(303);
    expect(done.headers.get("Location")).toBe(`${APP}/dashboard/reports`);
    expect(await clavia.session()).toMatchObject({ person: { sub: "usr_1" } });
  });

  it("takes a route's URL with the basePath as well", async () => {
    const { clavia } = await setUp(300, { basePath: BASE });

    const started = await clavia
      .routes()
      .GET(new Request(`${APP}/dashboard/auth/sign-in?return_to=/dashboard/reports`));

    expect(started.status).toBe(303);
  });

  it("comes back to the application's first page when the sign-in names none, not to the host's root", async () => {
    const { clavia, provider } = await setUp(300, { basePath: BASE });

    const { done } = await signInUnder(clavia, provider, "");

    expect(done.headers.get("Location")).toBe(`${APP}/dashboard`);
  });

  it("requireSession() sends to sign in with a path Next prefixes, coming back under the basePath", async () => {
    const { clavia } = await setUp(300, { basePath: BASE });
    browser.headers.set(RETURN_TO_HEADER, "/reports?year=2026");

    await expect(clavia.requireSession()).rejects.toMatchObject({
      location: "/auth/sign-in?return_to=%2Fdashboard%2Freports%3Fyear%3D2026",
    });
  });

  it("sends the person through a step-up and back under the basePath", async () => {
    const { clavia, provider } = await setUp(300, { basePath: BASE });
    await signInUnder(clavia, provider);
    browser.headers.set(RETURN_TO_HEADER, "/reports");
    api = () =>
      new Response(null, {
        status: 401,
        headers: { "WWW-Authenticate": 'Bearer error="insufficient_user_authentication", acr_values="mfa"' },
      });

    const refusal: unknown = await clavia.fetch(`${API}/api/reports`).catch((error: unknown) => error);

    const location = new URL((refusal as { location: string }).location, APP);
    expect(location.pathname).toBe("/auth/sign-in");
    expect(location.searchParams.get("return_to")).toBe("/dashboard/reports");
  });

  it("signs out to the signed-out page under the basePath", async () => {
    const { clavia, provider } = await setUp(300, { basePath: BASE });
    await signInUnder(clavia, provider);

    const out = await clavia
      .routes()
      .POST(new Request(`${APP}/auth/sign-out`, { method: "POST", headers: { Cookie: cookieHeader(), Origin: APP } }));
    keep(out);

    expect(out.status).toBe(303);
    expect(new URL(out.headers.get("Location") ?? "").searchParams.get("post_logout_redirect_uri")).toBe(
      `${APP}/dashboard`,
    );
    expect(await clavia.session()).toBeNull();
  });

  it("serves back-channel logout, its form body carried through", async () => {
    const { clavia, provider } = await setUp(300, { basePath: BASE });
    await signInUnder(clavia, provider);

    const answer = await clavia.routes().POST(
      new Request(`${APP}/auth/backchannel-logout`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ logout_token: await provider.logoutToken() }),
      }),
    );

    expect(answer.status).toBe(200);
    expect(await clavia.session()).toBeNull();
  });

  describe("proxy()", () => {
    async function proxied(path: string) {
      const { clavia } = await setUp(300, { basePath: BASE });

      return clavia.proxy({ public: [/^\/$/] })(new NextRequest(`${APP}${path}`, { nextConfig: { basePath: BASE } }));
    }

    it("sends a browser without a session cookie to sign in under the basePath, and back", async () => {
      const response = await proxied("/dashboard/reports?year=2026");

      expect(response.status).toBe(303);
      expect(response.headers.get("Location")).toBe(
        `${APP}/dashboard/auth/sign-in?return_to=%2Fdashboard%2Freports%3Fyear%3D2026`,
      );
    });

    it.each(["/dashboard/auth/callback?code=x", "/dashboard"])("lets through %s", async (path) => {
      const response = await proxied(path);

      expect(response.headers.get("Location")).toBeNull();
    });
  });
});

describe("a key, and the issuer of the request's host", () => {
  const ROOT = "example.test";
  const host = (kind: "auth" | "management", tenant: string) => `${kind}.${tenant === "" ? "" : `${tenant}.`}${ROOT}`;

  async function keyPair() {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);

    return {
      privateJwk: { ...(await crypto.subtle.exportKey("jwk", pair.privateKey)), kid: "app-1" },
      publicJwk: { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "app-1" },
    };
  }

  /** Two issuers, `auth.example.test` and `auth.acme.example.test`, that know the application by one key. */
  async function setUpTenants() {
    // By `host`, port included, as an application compares the host it serves on: a port left over is no host it serves.
    const time = clock();
    const { privateJwk, publicJwk } = await keyPair();
    const providers = new Map<string, FakeProvider>();
    for (const tenant of ["", "acme"]) {
      providers.set(
        host("auth", tenant),
        await fakeProvider({
          issuer: `https://${host("auth", tenant)}`,
          clientId: "dashboard",
          clientKey: publicJwk,
          person: { sub: `usr_${tenant || "root"}`, name: `Ada of ${tenant || "the root"}` },
          clock: time,
        }),
      );
    }
    const clavia = createClavia({
      clientId: "dashboard",
      clientKey: privateJwk,
      issuerFor: (request) => {
        const asked = new URL(request.url).host;
        const tenant = ["", "acme"].find((slug) => asked === host("management", slug));

        return tenant === undefined
          ? null
          : { issuer: `https://${host("auth", tenant)}`, appUrl: `https://${host("management", tenant)}` };
      },
      sessionKey: KEY,
      sessions: memorySessionStore({ production: false, clock: time }),
      attempts: memoryAttemptStore({ production: false, clock: time }),
      replayCache: memoryReplayCache({ production: false, clock: time }),
      fetch: (input, init) => {
        const request = new Request(input, init);
        const provider = providers.get(new URL(request.url).hostname);

        return provider === undefined ? Promise.reject(new TypeError("fetch failed")) : provider.fetch(request);
      },
      clock: time,
    });

    return { clavia, provider: (tenant: string) => providers.get(host("auth", tenant)) as FakeProvider };
  }

  /**
   * Signs in on `tenant`'s host through the routes; Next hands a route handler a URL whose host may not be the one
   * the browser asked for, so the `Host` header says it.
   */
  async function signInAt(clavia: NextClavia, provider: FakeProvider, tenant: string) {
    const { GET } = clavia.routes();
    const at = (url: string, cookie?: string) =>
      new Request(url.replace(/^https:\/\/[^/]+/, "http://localhost:3000"), {
        headers: { Host: host("management", tenant), ...(cookie === undefined ? {} : { Cookie: cookie }) },
      });
    const started = await GET(at(`https://${host("management", tenant)}/auth/sign-in`));
    expect(started.status).toBe(303);
    keep(started);
    const callback = await provider.authorize(started.headers.get("Location") ?? "");
    const done = await GET(at(callback.href, cookieHeader()));
    keep(done);

    return done;
  }

  it("signs in to the issuer of the request's host, by key, and the session is that host's alone", async () => {
    const { clavia, provider } = await setUpTenants();

    const done = await signInAt(clavia, provider("acme"), "acme");

    expect(done.status).toBe(303);
    expect(done.headers.get("Location")).toBe(`https://${host("management", "acme")}/`);
    const assertions = provider("acme").requests.map((request) => request.form.get("client_assertion"));
    expect(assertions.filter((assertion) => assertion !== null)).toHaveLength(2);
    expect(provider("acme").requests.every((request) => !request.form.has("client_secret"))).toBe(true);

    browser.headers = new Headers({ Host: host("management", "acme") });
    expect((await clavia.session())?.person.name).toBe("Ada of acme");
    // The same cookie on another tenant's host is no session there.
    browser.headers = new Headers({ Host: host("management", "") });
    expect(await clavia.session()).toBeNull();
    expect(await clavia.accessToken()).toBeNull();
  });

  it("takes the browser's host without the port the server listens on, behind a proxy", async () => {
    const { clavia } = await setUpTenants();

    // Next.js hands a route handler its own address (`http://localhost:3000`); the proxy in front sends the host the
    // browser asked for, on its default port.
    const started = await clavia
      .routes()
      .GET(new Request("http://127.0.0.1:3000/auth/sign-in", { headers: { Host: host("management", "acme") } }));

    expect(started.status).toBe(303);
    expect(new URL(started.headers.get("Location") ?? "").host).toBe(host("auth", "acme"));
  });

  it("answers 404 on a host it serves no issuer on", async () => {
    const { clavia } = await setUpTenants();

    const answer = await clavia
      .routes()
      .GET(new Request("http://localhost:3000/auth/sign-in", { headers: { Host: `management.other.${ROOT}` } }));

    expect(answer.status).toBe(404);
    browser.headers = new Headers({ Host: `management.other.${ROOT}` });
    expect(await clavia.session()).toBeNull();
  });

  it("reads the client's key from CLAVIA_CLIENT_KEY, and never repeats one that is not JSON", () => {
    const env = { CLAVIA_ISSUER: "https://auth.example.test", CLAVIA_CLIENT_ID: "app", CLAVIA_APP_URL: APP };
    const jwk = { kty: "EC", crv: "P-256", x: "x", y: "y", d: "d" };

    expect(
      coreOptions({}, { ...env, CLAVIA_SESSION_KEY: KEY, CLAVIA_CLIENT_KEY: JSON.stringify(jwk) }).clientKey,
    ).toEqual(jwk);
    expect(() => coreOptions({}, { ...env, CLAVIA_SESSION_KEY: KEY, CLAVIA_CLIENT_KEY: "not json, d=secret" })).toThrow(
      /CLAVIA_CLIENT_KEY is a private JWK, as JSON: it does not read as JSON\.$/,
    );
    expect(() => coreOptions({}, { ...env, CLAVIA_SESSION_KEY: KEY })).toThrow(
      /CLAVIA_CLIENT_SECRET or CLAVIA_CLIENT_KEY/,
    );
  });

  it("takes neither an issuer nor an application's origin beside issuerFor", () => {
    expect(() =>
      perIssuerOptions(
        { issuer: "https://auth.example.test", issuerFor: () => null, clientSecret: "s", sessionKey: KEY },
        {},
      ),
    ).toThrow(/each request's with issuerFor/);
  });
});
