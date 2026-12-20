import { strict as assert } from "node:assert";
import { test } from "node:test";
import { handleStudyMcp } from "../src/lib/study-mcp";
import { initialPlan } from "../src/lib/study-roadmap";
import { todayInVietnam } from "../src/lib/study-plan";

test("Keep Going stateless MCP tools", async () => {
  const selectionId = "11223344-1234-4123-8123-123456789abc";
  const data = initialPlan();
  const today = todayInVietnam();
  data.tasks = [{ id: "example", title: "Java", date: today, slot: "home", done: true, minutes: 30 }];
  data.dailyLog = { date: today, entry: { energy: "steady", learned: "OOP", next: "", blocker: "", body: "text![img](secret)" } };
  const summary = { name: "Test", selectionId, updatedAt: new Date() };
  async function rpc(method: string, params: object = {}) {
    const response = await handleStudyMcp(new Request("https://example.com/api/mcp", {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }), {
      list: async () => [summary],
      find: async id => id === selectionId ? { data, version: 1, name: summary.name } : null,
    });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  }
  assert.equal((await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {},
    clientInfo: { name: "test", version: "1" } })).serverInfo.name, "keep-going");
  const tools = (await rpc("tools/list")).tools;
  assert.equal(tools.length, 4);
  for (const tool of tools) assert.equal(tool.annotations.readOnlyHint, true);
  async function call(name: string, args: object = { selectionId }) {
    const result = await rpc("tools/call", { name, arguments: args });
    assert.ok(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  assert.equal((await call("list_study_plans", {})).plans[0].selectionId, selectionId);
  assert.equal((await call("get_today_tasks")).tasks[0].title, "Java");
  assert.equal((await call("get_roadmap")).tasks[0].done, true);
  assert.equal((await call("get_checkins")).checkins[0].body, "text");
  assert.deepEqual((await call("get_checkins", { selectionId, from: "2001-01-01" })).checkins, []);
  assert.ok((await rpc("tools/call", { name: "get_checkins", arguments: { selectionId, from: "2026-02-30" } })).isError);
});
