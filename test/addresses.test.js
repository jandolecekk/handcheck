import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import { checkAddresses, isLocal } from "../src/addresses.js";
import { step } from "./helpers/plans.js";

test("only this computer is asked", async () => {
  for (const url of ["http://localhost:3000", "http://app.localhost", "https://127.0.0.1", "http://127.1.2.3", "http://[::1]:80"]) {
    assert.ok(isLocal(new URL(url)), url);
  }
  for (const url of ["http://example.com", "http://localhost.example.com", "http://127.0.0.1.example.com", "http://192.168.1.2", "http://notlocalhost"]) {
    assert.ok(!isLocal(new URL(url)), url);
  }
  assert.deepEqual(await checkAddresses([step("a", { url: "https://example.com/" }), step("b")]), {
    failed: [],
    answered: 0,
    elsewhere: ["https://example.com/"],
  });
});

test("tells an answer from a missing page, a crash and silence", async (t) => {
  /** @type {string[]} */
  const asked = [];
  const server = http.createServer((request, response) => {
    asked.push(`${request.headers.host} ${request.url}`);
    const status = Number(request.url?.slice(1));
    if (status) response.writeHead(status, status === 302 ? { location: "https://example.com/" } : {}).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
  const { port } = /** @type {import("node:net").AddressInfo} */ (server.address());
  t.after(() => (server.close(), server.closeAllConnections()));
  const at = (/** @type {string} */ path, host = "127.0.0.1") => `http://${host}:${port}/${path}`;

  const { failed, answered } = await checkAddresses(
    [step("a", { url: at("200#x"), beforeUrl: at("200#y") }), step("b", { url: at("302") }), step("c", { url: at("401", "app.localhost") }),
      step("d", { url: at("404") }), step("e", { beforeUrl: at("500") }), step("f", { url: at("silent") })],
    { patience: 300 },
  );
  assert.equal(answered, 3);
  assert.deepEqual(failed, [
    `steps[3].url: ${at("404")} answers with 404`,
    `steps[4].beforeUrl: ${at("500")} answers with 500`,
    `steps[5].url: ${at("silent")} did not answer in 0.3 s`,
  ]);
  assert.equal(asked.filter((one) => one.endsWith("/200")).length, 1, "one address is asked once");
  assert.ok(asked.includes(`app.localhost:${port} /401`));

  server.close();
  server.closeAllConnections();
  assert.match((await checkAddresses([step("a", { url: at("200") })])).failed[0], /does not answer \(ECONN/);
});
