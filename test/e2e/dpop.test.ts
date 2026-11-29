// DPoP with @clavia-auth/next, against Clavia as it is deployed (clavia's docs/design/sdks.md §2 *DPoP
// (application)*, §9 slice 5): a client registered with `dpop_bound_access_tokens`, whose every token request
// Clavia refuses without a proof, signs in through Clavia's own pages with the example application's `dpop: true`,
// calls userinfo with its bound token through `clavia.fetch()`, and refreshes. Needs `npm run build` and
// `npx next build examples/app` first, Playwright's Chromium, and a Redis at CLAVIA_E2E_REDIS_URL.
//
// The refresh cannot be forced by running a process with its clock ahead, as sign-in.test.ts does: a DPoP proof
// carries that clock's time, and Clavia accepts a proof at most 5 seconds ahead. So the test, which holds the
// session key, marks the stored access token as already expired, as clavia-js-core's own DPoP test does. Core
// exports no way to open a session (by design: only it seals and opens them), so this test-only helper loads
// core's sealing module from its build by path; it follows core's layout, and fails loudly if that moves.

import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import type { HandleDigest, Sealed, Session } from "@clavia-auth/core";
import { redisSessionStore } from "@clavia-auth/core/redis";
import { Redis } from "ioredis";

import type { BrowserContext, Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { launchBrowser, type StackBrowser } from "./support/browser.js";
import { type Example, freePort, startExample } from "./support/example.js";
import { address, caPath, DOMAIN, httpsPort, ISSUER, management, stackFetch } from "./support/stack.js";

const redisUrl = process.env.CLAVIA_E2E_REDIS_URL;

/** What this test needs of core's sealing, loaded from core's build (see the note at the top). */
interface Sealing {
  SessionKeys: { from(keys: string): Promise<unknown> };
  openSession(keys: unknown, key: HandleDigest, sealed: Sealed): Promise<Session | null>;
  sealSession(keys: unknown, key: HandleDigest, session: Session): Promise<Sealed>;
}
interface Handles {
  handleDigest(handle: string): Promise<HandleDigest>;
}
const coreBuild = (path: string): string => pathToFileURL(resolve("node_modules/@clavia-auth/core/dist", path)).href;

describe.skipIf(redisUrl === undefined || redisUrl === "")("DPoP with Next.js, on Clavia's stack", () => {
  const api = management();
  const person = {
    email: `e2e-${randomBytes(6).toString("hex")}@${DOMAIN}`,
    password: `pw-${randomBytes(12).toString("hex")}`,
    name: "Ada Proof",
  };
  const sessionKey = randomBytes(32).toString("base64url");
  let app: Example;
  let redis: Redis;
  let context: BrowserContext;
  let page: Page;
  const cleanup: (() => unknown)[] = [];

  beforeAll(async () => {
    if (!existsSync("dist/index.js") || !existsSync("examples/app/.next/BUILD_ID")) {
      throw new Error("Build first: `npm run build && npx next build examples/app`.");
    }
    redis = new Redis(redisUrl ?? "");
    cleanup.push(() => {
      redis.disconnect();
    });
    const discovery = (await (await stackFetch(`${ISSUER}/.well-known/openid-configuration`)).json()) as {
      userinfo_endpoint: string;
    };
    const appPort = await freePort();
    const appUrl = `http://localhost:${String(appPort)}`;

    const user = await api.users.create({ ...person, email_verified: true });
    cleanup.push(() => api.users.delete(user.id));
    const client = await api.clients.create({
      name: `Next.js DPoP example ${randomBytes(4).toString("hex")}`,
      client_type: "confidential",
      token_endpoint_auth_method: "client_secret_basic",
      redirect_uris: [`${appUrl}/auth/callback`],
      post_logout_redirect_uris: [`${appUrl}/`],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      is_first_party: true,
      connections: ["password"],
      // Every token request without a proof is refused (invalid_dpop_proof).
      dpop_bound_access_tokens: true,
    });
    cleanup.push(() => api.clients.delete(client.client_id));
    if (client.client_secret === null) {
      throw new Error("A confidential client came back without a secret.");
    }

    const env = {
      CLAVIA_ISSUER: ISSUER,
      CLAVIA_CLIENT_ID: client.client_id,
      CLAVIA_CLIENT_SECRET: client.client_secret,
      CLAVIA_APP_URL: appUrl,
      CLAVIA_SESSION_KEY: sessionKey,
      CLAVIA_DPOP: "1",
      // The example's /api page calls userinfo through clavia.fetch(); /bearer sends the token without a proof.
      CLAVIA_EXAMPLE_API: discovery.userinfo_endpoint,
      CLAVIA_EXAMPLE_PROBES: "1",
      REDIS_URL: redisUrl ?? "",
      CLAVIA_EXAMPLE_CONNECT_TO: `${address}:${httpsPort}`,
      CLAVIA_EXAMPLE_CA: caPath,
    };
    app = await startExample(env, appPort);
    cleanup.push(() => app.process.kill());
    const stack: StackBrowser = await launchBrowser();
    cleanup.push(() => stack.close());
    context = await stack.browser.newContext();
    page = await context.newPage();
  });

  afterAll(async () => {
    for (const undo of cleanup.reverse()) {
      await Promise.resolve()
        .then(undo)
        .catch(() => undefined);
    }
  });

  it("signs in through Clavia's own pages, with the proofs Clavia requires", async () => {
    await page.goto(`${app.url}/reports`);
    await page.waitForURL((url) => url.hostname === `auth.${DOMAIN}`);
    await page.locator('input[name="email"]').fill(person.email);
    await page.locator('input[name="password"]').fill(person.password);
    await page.locator('input[name="password"]').press("Enter");

    await page.waitForURL(`${app.url}/reports`);
    expect(await page.locator("#reports").textContent()).toContain(person.name);
  });

  it("calls userinfo through clavia.fetch() with the bound token, which Clavia refuses as Bearer", async () => {
    await page.goto(`${app.url}/api`);
    expect(await page.locator("#api").textContent()).toBe("The API answered 200.");

    await page.goto(`${app.url}/bearer`);
    expect(await page.locator("#bearer").textContent()).toBe("The API answered 401 to the token sent as Bearer.");
  });

  it("refreshes with a proof by the same key, once for twenty server components, and the new token is bound too", async () => {
    const before = await fingerprints();
    expect(new Set(before).size).toBe(1);
    expect(before[0]).not.toBe("none");
    await expireAccessToken();

    // Due now: twenty components ask at once, and Clavia refuses a refresh without a proof for this client.
    const refreshed = await fingerprints();
    expect(refreshed).toHaveLength(20);
    expect(new Set(refreshed).size).toBe(1);
    expect(refreshed[0]).not.toBe(before[0]);
    expect(refreshed[0]).not.toBe("none");

    await page.goto(`${app.url}/api`);
    expect(await page.locator("#api").textContent()).toBe("The API answered 200.");
    await page.goto(`${app.url}/bearer`);
    expect(await page.locator("#bearer").textContent()).toBe("The API answered 401 to the token sent as Bearer.");
  });

  /** The session's access token made due now, in the store: the test holds the session key. Clavia's is untouched. */
  async function expireAccessToken(): Promise<void> {
    const sealing = (await import(coreBuild("session/sealing.js"))) as Sealing;
    const handles = (await import(coreBuild("session/handle.js"))) as Handles;
    const handle = (await context.cookies(app.url)).find((cookie) => cookie.name === "clavia_session")?.value;
    if (handle === undefined) {
      throw new Error("No session cookie in the browser.");
    }
    const keys = await sealing.SessionKeys.from(sessionKey);
    const key = await handles.handleDigest(handle);
    const store = redisSessionStore(redis);
    const sealed = await store.read(key);
    const session = sealed === null ? null : await sealing.openSession(keys, key, sealed);
    if (session === null) {
      throw new Error("No session in Redis.");
    }
    const due = { ...session, tokens: { ...session.tokens, accessTokenExpiresAt: Date.now() - 1000 } };
    await store.save(key, await sealing.sealSession(keys, key, due), 3600);
  }

  /** The fingerprints the twenty server components of /tokens show, in the browser that signed in. */
  async function fingerprints(): Promise<string[]> {
    await page.goto(`${app.url}/tokens`);

    return page.locator(".fingerprint").allTextContents();
  }
});
