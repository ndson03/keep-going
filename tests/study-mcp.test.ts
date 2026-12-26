import { strict as assert } from "node:assert";
import { test } from "node:test";
import { handleStudyMcp } from "../src/lib/study-mcp";
import { initialPlan } from "../src/lib/study-roadmap";
import { applyStudyChanges, createStudyChanges } from "../src/lib/study-changes";
import { makeMemory, memoryText } from "../src/lib/learning-memory";
import { addDays, changeRest, todayInVietnam } from "../src/lib/study-plan";

test("Keep Going stateless MCP tools", async () => {
  const id = "11223344-1234-4123-8123-123456789abc";
  let data = initialPlan();
  let version = 1;
  const today = todayInVietnam();
  data.tasks = [{ id: "example", title: "Java", date: today, slot: "home", done: true, minutes: 30 }];
  data.dailyLog = { date: today, entry: { energy: "steady", learned: "OOP", next: "", blocker: "", body: "text![img](secret)" } };
  const summary = { name: "Test", id, updatedAt: new Date() };
  async function rpc(method: string, params: object = {}) {
    const response = await handleStudyMcp(new Request("https://example.com/api/mcp", {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }), {
      list: async () => [summary],
      find: async key => key === id ? { data, version, name: summary.name } : null,
      patch: async (key, expected, changes) => {
        const next = "rest" in changes ? changeRest(data, changes.rest, today) : applyStudyChanges(data, changes);
        if (!next || key !== id || expected !== version) return { error: "invalid patch" };
        data = next;
        return { version: ++version };
      },
    });
    assert.equal(response.status, 200);
    return (await response.json()).result;
  }
  assert.equal((await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {},
    clientInfo: { name: "test", version: "1" } })).serverInfo.name, "keep-going");
  const tools = (await rpc("tools/list")).tools;
  assert.equal(tools.length, 18);
  assert.equal(tools.filter((tool: { annotations: { readOnlyHint: boolean } }) => tool.annotations.readOnlyHint).length, 8);
  async function call(name: string, args: object = { id }) {
    const result = await rpc("tools/call", { name, arguments: args });
    assert.ok(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  assert.equal((await call("list_study_plans", {})).plans[0].id, id);
  assert.equal((await call("get_today_tasks")).tasks[0].title, "Java");
  assert.equal((await call("get_roadmap")).tasks[0].done, true);
  assert.equal((await call("get_checkins")).checkins[0].body, "text");
  assert.deepEqual((await call("get_checkins", { id, from: "2001-01-01" })).checkins, []);
  assert.ok((await rpc("tools/call", { name: "get_checkins", arguments: { id, from: "2026-02-30" } })).isError);
  const target = () => ({ id, version, confirmed: true });
  const reject = async (name: string, args: object) => {
    const before = version;
    assert.ok((await rpc("tools/call", { name, arguments: { ...target(), ...args } })).isError);
    assert.equal(version, before);
  };
  await reject("delete_task", { taskId: "example", confirmed: false });
  await reject("delete_task", { taskId: "missing" });
  await reject("save_checkin", { date: today, body: "replace", replace: true });
  const added = await call("add_task", { ...target(), date: today, slot: "home", title: "Test", minutes: 15 });
  assert.equal(added.version, 2);
  const taskId = added.taskId;
  await reject("delete_task", { taskId, version: 1 });
  await call("update_task", { ...target(), taskId, minutes: 50 });
  await call("update_task_status", { ...target(), taskId, done: true });
  assert.equal(data.tasks[1].minutes, 50);
  assert.equal(data.tasks[1].done, true);
  await call("delete_task", { ...target(), taskId });
  assert.equal(data.tasks.length, 1);
  await call("update_week_topic", { ...target(), date: "2026-12-16", topic: "Java" });
  assert.equal(data.weekTopics?.["2026-12-14"], "Java");
  await call("save_checkin", { ...target(), date: today, body: "Done" });
  assert.equal(data.logs[today].body, "text![img](secret)\n\nDone");
  const day = (n: number) => addDays(today, -n);
  for (const n of [1, 2, 3, 4, 5]) {
    data.logs[day(n)] = { energy: "steady", learned: "Java", blocker: "", next: "" };
  }
  data.reviews = {
    [day(2)]: { level: 1, due: today, skipped: true },
    [day(3)]: { level: 7, due: today, last: today, rating: 3, completed: true },
    [day(4)]: { level: 7, due: day(1) },
    [day(5)]: { level: 2, due: addDays(today, 1) },
  };
  const due = await call("get_due_reviews");
  assert.deepEqual(due.reviews.map((r: { date: string }) => r.date), [day(4), day(1)]);
  assert.equal(due.reviews[0].overdue, true);
  assert.equal((await call("get_learning_context", {})).dueCount, 2);
  await reject("save_review_result", { date: day(2), rating: 2 });
  await reject("save_review_result", { date: day(1), rating: 4 });
  await reject("save_review_result", { date: day(1), rating: 2, confirmed: false });
  const saved = await call("save_review_result", { ...target(), date: day(1), rating: 2 });
  assert.equal(saved.nextDue, addDays(today, 2));
  assert.equal(data.reviews?.[day(1)].last, today);
  assert.equal(data.reviews?.[day(2)].skipped, true);
  await reject("save_review_result", { date: day(1), rating: 2 });
  const last = await call("save_review_result", { ...target(), date: day(4), rating: 3 });
  assert.equal(last.completed, true);
  assert.equal(last.nextDue, null);
  assert.equal((await call("get_due_reviews")).total, 0);
  assert.equal((await call("get_learning_memory")).memory, "");

  await reject("request_rest_day", { date: today });
  const task = { ...data.tasks[0], date: today, done: false };
  data.tasks = [task, { ...task, id: "skip", onRest: "skip" }, { ...task, id: "fixed", onRest: "fixed" }];
  await reject("request_rest_day", { date: today, confirmed: false });
  await reject("request_rest_day", { date: today, version: version - 1 });
  await reject("request_rest_day", { date: addDays(today, -4) });
  await reject("request_rest_day", { date: today, reason: "x".repeat(161) });
  const preview = (await call("get_rest_days")).days[0];
  assert.equal(preview.canRequest, true);
  assert.equal(preview.changes[0].to, addDays(today, 1));
  assert.equal(data.tasks[0].date, today);
  const savedRest = await call("request_rest_day", { ...target(), date: today, reason: "  Family  " });
  assert.equal(savedRest.rest.remaining, 2);
  assert.equal(data.tasks[0].date, addDays(today, 1));
  assert.deepEqual((await call("get_rest_days")).history, [{ date: today, reason: "Family" }]);
  const tasks = await call("get_today_tasks");
  assert.equal(tasks.rest.isRestDay, true);
  assert.equal(tasks.tasks.length, 1);
  assert.equal(tasks.tasks[0].id, "fixed");
  const resting = await call("get_learning_context");
  assert.deepEqual(resting.rest, tasks.rest);
  assert.deepEqual(resting.todayTasks, tasks.tasks);
  await reject("request_rest_day", { date: today });
  await reject("cancel_rest_day", { date: today, confirmed: false });
  const cancelled = await call("cancel_rest_day", { ...target(), date: today });
  assert.equal(cancelled.rest.remaining, 3);
  assert.equal(data.tasks[0].date, today);
  assert.equal((await call("get_today_tasks")).rest.isRestDay, false);
  await reject("cancel_rest_day", { date: today });
  const oldest = addDays(today, -3);
  await call("request_rest_day", { ...target(), date: oldest });
  assert.equal((await call("get_rest_days")).days[3].canCancel, true);
  await call("cancel_rest_day", { ...target(), date: oldest });
  const yesterday = addDays(today, -1);
  await call("request_rest_day", { ...target(), date: yesterday });
  assert.equal((await call("get_rest_days")).days[1].canCancel, true);
  await call("cancel_rest_day", { ...target(), date: yesterday });
  const memory = makeMemory("Java", "web");
  data = applyStudyChanges(data, createStudyChanges(data, { ...data, memory }))!;
  assert.equal(data.memory?.source, "web");
  assert.equal(applyStudyChanges(data, { memory: { ...memory, text: 123 } }), null);
  await reject("update_learning_memory", { memory: "Other", confirmed: false });
  await reject("update_learning_memory", { memory: "Other", version: 1 });
  const longMemory = "## Java\n\n" + "**Spring**\n\n".repeat(2000);
  await call("update_learning_memory", { ...target(), memory: longMemory });
  assert.equal((await call("get_learning_memory")).memory, longMemory);
  await call("update_learning_memory", { ...target(), memory: "Spring" });
  const context = await call("get_learning_context", {});
  assert.equal(context.memory, "Spring");
  assert.equal(memoryText({ instructions: "Ask first", goal: "Java", background: "", strengths: "", weaknesses: "", notes: "", source: "web", updatedAt: memory.updatedAt }), "Quy tắc giảng dạy: Ask first\n\nMục tiêu: Java");
  assert.equal((await call("get_learning_memory")).source, "mcp");
  assert.equal(context.todayTasks[0].title, "Java");
  assert.equal(context.checkins[0].text, "text\n\nDone");
  assert.equal(context.week.tasks[0].id, "example");
  assert.ok(context.week.start <= today && context.week.end >= today);
  await call("update_learning_memory", { ...target(), memory: "" });
  assert.equal((await call("get_learning_memory")).memory, "");
});
