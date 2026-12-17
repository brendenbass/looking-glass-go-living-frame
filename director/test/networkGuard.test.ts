import { describe, expect, it } from "vitest";
import { CEREBRAS_ENDPOINT } from "../src/config.ts";

describe("test network guard", () => {
  it("blocks any request that is not to 127.0.0.1, including the real Cerebras endpoint", async () => {
    await expect(fetch(CEREBRAS_ENDPOINT, { method: "POST", body: "{}" })).rejects.toThrow(/network guard/);
    await expect(fetch("https://example.com/")).rejects.toThrow(/network guard/);
  });
});
