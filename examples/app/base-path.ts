// The example runs under a basePath, as an application served beside something else on its host does (the
// dashboard, at /dashboard beside the Management API): lib/clavia.ts and the pages take it from here, and
// next.config.ts says the same (Next compiles that file alone, so it cannot import this one).
export const BASE_PATH = "/app";
