import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { once } from "node:events";

import { runBenchmark } from "./benchmark.js";

/** Start a mock runtime on an ephemeral port; returns its base URL and a closer. */
async function startMock(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<{ base: string; close: () => Promise<void> }> {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

async function withEnv<T>(env: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(env)) saved[key] = process.env[key];
  Object.assign(process.env, env);
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("measures a llama.cpp server via /completion timings", async () => {
  const mock = await startMock((req, res) => {
    if (req.method === "GET" && req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-llama" }] }));
      return;
    }
    if (req.method === "POST" && req.url === "/completion") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          timings: {
            prompt_n: 10,
            prompt_ms: 100,
            prompt_per_second: 100,
            predicted_n: 50,
            predicted_ms: 500,
            predicted_per_second: 100,
          },
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    await withEnv({ AIHO_RUNTIME: "llamacpp", AIHO_LLAMACPP_URL: mock.base }, async () => {
      const result = await runBenchmark(undefined, 1, "decode");
      assert.equal(result.runtime, "llamacpp");
      assert.equal(result.model, "mock-llama");
      assert.equal(result.tokensPerSec, 100);
      assert.equal(result.promptEvalRate, 100);
      assert.equal(result.sampleCount, 1);
    });
  } finally {
    await mock.close();
  }
});

test("measures a vLLM server via Prometheus /metrics deltas", async () => {
  // Counters that grow with each completion; the adapter diffs scrapes.
  const counters = {
    gen: 0,
    prompt: 0,
    decode: 0,
    prefill: 0,
    ttftSum: 0,
    ttftCount: 0,
  };

  const mock = await startMock((req, res) => {
    if (req.method === "GET" && req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-vllm" }] }));
      return;
    }
    if (req.method === "GET" && req.url === "/metrics") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(
        [
          "# TYPE vllm:generation_tokens_total counter",
          `vllm:generation_tokens_total ${counters.gen}`,
          `vllm:prompt_tokens_total ${counters.prompt}`,
          `vllm:request_decode_time_seconds_sum ${counters.decode}`,
          `vllm:request_prefill_time_seconds_sum ${counters.prefill}`,
          `vllm:time_to_first_token_seconds_sum ${counters.ttftSum}`,
          `vllm:time_to_first_token_seconds_count ${counters.ttftCount}`,
          "",
        ].join("\n"),
      );
      return;
    }
    if (req.method === "POST" && req.url === "/v1/completions") {
      counters.gen += 128;
      counters.prompt += 10;
      counters.decode += 2; // seconds
      counters.prefill += 0.1;
      counters.ttftSum += 0.6;
      counters.ttftCount += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ text: "ok" }] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    await withEnv({ AIHO_RUNTIME: "vllm", AIHO_VLLM_URL: mock.base }, async () => {
      const result = await runBenchmark(undefined, 1, "decode");
      assert.equal(result.runtime, "vllm");
      assert.equal(result.model, "mock-vllm");
      assert.equal(result.tokensPerSec, 64); // 128 tokens / 2 s
      assert.equal(result.promptEvalRate, 100); // 10 tokens / 0.1 s
      assert.equal(result.ttftMs, 600); // 0.6 s / 1
    });
  } finally {
    await mock.close();
  }
});
