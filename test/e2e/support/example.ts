// The example application as its own process, and what the end-to-end tests need around it: free ports, an https
// door for Clavia's back-channel logout, and the codes of an authenticator app.

import { type ChildProcess, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer as createHttpsServer, type Server } from "node:https";
import { createServer, type AddressInfo } from "node:net";

/** The example's basePath (examples/app/base-path.ts): its pages are under it. */
export const BASE_PATH = "/app";

export interface Example {
  /** The example's first page: its origin and basePath (`http://localhost:3000/app`). */
  readonly url: string;
  /** Its origin alone, which is `CLAVIA_APP_URL`. */
  readonly origin: string;
  readonly process: ChildProcess;
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

/** The example, built, as its own process: `next start examples/app`, ready once Next.js says so. */
export function startExample(env: Record<string, string>, port: number): Promise<Example> {
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "examples/app", "-p", String(port), "-H", "127.0.0.1"],
    { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`The example did not start:\n${output}`));
    }, 60_000);
    const read = (chunk: Buffer) => {
      output += chunk.toString();
      if (output.includes("Ready")) {
        clearTimeout(timer);
        resolve({
          url: `http://localhost:${String(port)}${BASE_PATH}`,
          origin: `http://localhost:${String(port)}`,
          process: child,
        });
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`The example exited (${String(code)}):\n${output}`));
    });
  });
}

/**
 * An https door to the example, on `port`, with the stack's own certificate (`*.clavia.test`): Clavia posts
 * back-channel logout tokens over https only, to `https://app.clavia.test:<port>/…`, which reaches this machine
 * (test/e2e/compose.override.yaml). Everything is passed on to the example, on plain http, as it came.
 */
export function httpsDoor(port: number, example: Example, certificate: string, key: string): Promise<Server> {
  const target = new URL(example.url);
  const server = createHttpsServer(
    { cert: readFileSync(certificate), key: readFileSync(key) },
    (incoming, outgoing) => {
      const forwarded = httpRequest(
        {
          host: "127.0.0.1",
          port: target.port,
          method: incoming.method,
          path: incoming.url,
          headers: incoming.headers,
        },
        (answer) => {
          outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(outgoing);
        },
      );
      forwarded.on("error", () => {
        outgoing.writeHead(502).end();
      });
      incoming.pipe(forwarded);
    },
  );

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    // On every address: Clavia's containers reach this machine through Docker's gateway, not 127.0.0.1.
    server.listen(port, "0.0.0.0", () => {
      resolve(server);
    });
  });
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** The code an authenticator app shows for `secret` (RFC 6238: SHA-1, 6 digits, 30 seconds). */
export function totp(secret: string, at: number = Date.now()): string {
  // A base32 key is ASCII: one character, one code unit.
  const bits = Array.from(secret.replace(/[\s=]+/g, "").toUpperCase(), (character) =>
    BASE32.indexOf(character).toString(2).padStart(5, "0"),
  ).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = (digest.at(-1) ?? 0) & 0x0f;

  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
