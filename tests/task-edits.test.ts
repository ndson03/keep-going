import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isPlan, studySettings, taskColor, type Plan } from "../src/lib/study-plan";
import { applyStudyChanges, createStudyChanges, taskEditError } from "../src/lib/study-changes";

const today = "2026-12-23";
const past = { id: "1", date: "2026-12-22", title: "Read", slot: "home", minutes: 15, done: false };
const current = { ...past, date: today };
const future = { ...past, date: "2026-12-24" };

test("only today's tasks can change completion", () => {
  for (const task of [past, future]) {
    const done = { ...task, done: true };
    assert.ok(taskEditError([task], [done], today));
    assert.ok(taskEditError([done], [task], today));
    assert.ok(taskEditError([], [done], today));
    assert.ok(taskEditError([task], [{ ...current, done: true }], today));
    assert.equal(taskEditError([done], [done], today), undefined);
  }
  assert.equal(taskEditError([current], [{ ...current, done: true }], today), undefined);
});

test("past tasks are immutable except rescheduling unfinished work", () => {
  assert.ok(taskEditError([], [past], today));
  assert.ok(taskEditError([past], [], today));
  assert.ok(taskEditError([past], [{ ...current, title: "Edited" }], today));
  assert.ok(taskEditError([{ ...past, done: true }], [current], today));
  assert.equal(taskEditError([past], [current], today), undefined);
  assert.equal(taskEditError([past], [future], today), undefined);
  assert.equal(taskEditError([], [future], today), undefined);
  assert.equal(taskEditError([future], [], today), undefined);
});

test("legacy time targets do not affect task types or durations", () => {
  const legacy = {
    tasks: [current], logs: {},
    settings: { dailyTargets: { work: 120, home: 60 }, taskTypes: [{ id: "home", name: "Home", timeGroup: "home" }] },
  };
  assert.ok(isPlan(legacy));
  const settings = studySettings(legacy);
  assert.deepEqual(settings, { taskTypes: [{ id: "home", name: "Home" }] });
  settings.taskTypes.push({ id: "custom", name: "Reading" });
  const saved = applyStudyChanges(legacy, createStudyChanges(legacy, { ...legacy, settings }));
  assert.deepEqual(saved?.settings, settings);
  assert.deepEqual(saved?.tasks, legacy.tasks);
});

test("task colors default by type and persist through settings patches", () => {
  assert.deepEqual(["work", "home", "english", "career", "custom"].map(id => taskColor(id)),
    ["blue", "green", "purple", "orange", "teal"]);
  const plan: Plan = { tasks: [current], logs: {} };
  const settings = { taskTypes: studySettings(plan).taskTypes.map(type =>
    type.id === "home" ? { ...type, color: "pink" as const } : type) };
  const saved = applyStudyChanges(plan, createStudyChanges(plan, { ...plan, settings }));
  assert.ok(saved);
  assert.deepEqual(studySettings(saved), settings);
  assert.equal(taskColor("home", "pink"), "pink");
  assert.equal(isPlan({ ...plan, settings: { taskTypes: [{ id: "home", name: "Home", color: "invalid" }] } }), false);
});

test("legacy check-in energy field remains valid on read", () => {
  const legacy = { tasks: [], logs: { [today]: { energy: "steady", learned: "OOP", blocker: "", next: "" } } };
  assert.ok(isPlan(legacy));
  const saved = applyStudyChanges(legacy, { logs: { [today]: { body: "Updated" } } });
  assert.equal(saved?.logs[today].body, "Updated");
});
