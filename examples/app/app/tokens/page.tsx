import { createHash } from "node:crypto";

import { clavia } from "@/lib/clavia";

export const dynamic = "force-dynamic";

/**
 * Twenty server components, rendered side by side, each asking for the access token: what a page of a real
 * application does. Each shows a fingerprint of the token it got, never the token: twenty equal fingerprints mean
 * one refresh between them.
 */
export default function Tokens() {
  return (
    <main>
      {Array.from({ length: 20 }, (_, index) => (
        <Fingerprint key={index} index={index} />
      ))}
    </main>
  );
}

async function Fingerprint({ index }: { index: number }) {
  const token = await clavia.accessToken();
  const fingerprint = token === null ? "none" : createHash("sha256").update(token).digest("hex").slice(0, 16);

  return (
    <p className="fingerprint" data-index={index}>
      {fingerprint}
    </p>
  );
}
