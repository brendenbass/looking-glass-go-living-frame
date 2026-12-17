/**
 * Network guard for every test: any fetch to a host other than 127.0.0.1 fails the test
 * immediately, so no test can reach Cerebras or anything else that costs money.
 */
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.hostname !== "127.0.0.1") {
    throw new Error(`test network guard: blocked request to ${url.hostname}`);
  }
  return realFetch(input, init);
}) as typeof fetch;
