// The application's Clavia: one per process, shared by its routes, its server components and its proxy.
// Everything it is configured with comes from the environment (examples/app/README.md).

import { readFileSync } from "node:fs";

import { redisAttemptStore, redisReplayCache, redisSessionStore } from "@clavia-auth/core/redis";
import { createClavia } from "@clavia-auth/next";
import { Redis } from "ioredis";

// Connected at the first command, not when `next build` loads this module.
const redis = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", { lazyConnect: true });

/**
 * A test-only knob: seconds this process adds to the time, so its access tokens look due to it. The end-to-end
 * test runs a second process of this application with it, to make a refresh happen. A real deployment never
 * sets it.
 */
const offset = Number(process.env.CLAVIA_EXAMPLE_CLOCK_OFFSET ?? "0") * 1000;

export const clavia = createClavia({
  sessions: redisSessionStore(redis),
  attempts: redisAttemptStore(redis),
  // Back-channel logout tokens, each accepted once, on the Redis every process shares.
  replayCache: redisReplayCache(redis),
  // The one API the session's access token is for, and what to ask of it (the step-up test sets both).
  ...(process.env.CLAVIA_AUDIENCE ? { audience: process.env.CLAVIA_AUDIENCE } : {}),
  ...(process.env.CLAVIA_SCOPES ? { scopes: process.env.CLAVIA_SCOPES.split(" ") } : {}),
  ...(offset === 0 ? {} : { clock: { now: () => Date.now() + offset } }),
  ...(process.env.CLAVIA_EXAMPLE_CONNECT_TO ? { fetch: issuerFetch(process.env.CLAVIA_EXAMPLE_CONNECT_TO) } : {}),
});

/**
 * For Clavia's end-to-end stack only: the issuer's names, called as they are, over a connection to the address
 * where the stack is published (`address:port`), trusting the stack's CA alone (`CLAVIA_EXAMPLE_CA`).
 */
function issuerFetch(connectTo: string): typeof fetch {
  const [address = "127.0.0.1", port = "443"] = connectTo.split(":");
  const ready = import("undici").then(({ Agent, buildConnector, fetch: undiciFetch }) => {
    const connect = buildConnector({
      ca: readFileSync(/*turbopackIgnore: true*/ process.env.CLAVIA_EXAMPLE_CA ?? "", "utf8"),
    });
    const dispatcher = new Agent({
      connect: (options, callback) => {
        connect({ ...options, hostname: address, port, servername: options.hostname }, callback);
      },
    });

    return { dispatcher, undiciFetch };
  });

  return async (input, init) => {
    const { dispatcher, undiciFetch } = await ready;
    const request = new Request(input, init);
    const response = await undiciFetch(request.url, {
      method: request.method,
      headers: [...request.headers],
      body: request.body === null ? null : await request.arrayBuffer(),
      redirect: request.redirect,
      signal: request.signal,
      dispatcher,
    });

    return new Response(response.body as BodyInit | null, {
      status: response.status,
      statusText: response.statusText,
      headers: [...response.headers],
    });
  };
}
