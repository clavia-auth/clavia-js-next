import { memoryAttemptStore, memorySessionStore } from "@clavia-auth/core";
import { fakeProvider, type FakeProvider } from "@clavia-auth/core/testing";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createClavia, type NextClavia, RETURN_TO_HEADER } from "../src/index.js";
import { coreOptions } from "../src/options.js";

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

async function setUp(accessTokenLifetime = 300) {
  const time = clock();
  const provider = await fakeProvider({ clock: time, accessTokenLifetime, person: { sub: "usr_1", name: "Ada" } });
  const clavia = createClavia({
    issuer: provider.issuer,
    clientId: provider.clientId,
    clientSecret: provider.clientSecret,
    appUrl: APP,
    sessionKey: KEY,
    sessions: memorySessionStore({ production: false, clock: time }),
    attempts: memoryAttemptStore({ production: false, clock: time }),
    fetch: provider.fetch,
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

function cookieHeader(): string {
  return [...browser.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
}

beforeEach(() => {
  browser.cookies.clear();
  browser.headers = new Headers();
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

    expect(() => coreOptions({}, env)).toThrow(/refused in production/);
    expect(() =>
      coreOptions(
        { sessions: memorySessionStore({ production: false }), attempts: memoryAttemptStore({ production: false }) },
        env,
      ),
    ).not.toThrow();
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
