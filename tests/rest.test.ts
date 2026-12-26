import { strict as assert } from "node:assert";
import { test } from "node:test";
import { changeRest, isPlan, remainingRest, studyStreak, type Plan } from "../src/lib/study-plan";

const day = "2026-12-31";
const today = "2027-01-01";
const plan: Plan = {
  logs: {},
  tasks: (["move", "skip", "fixed", "move"] as const).map((onRest, i) => ({
    id: String(i), title: "Study", slot: "home", minutes: 30, done: i === 3,
    date: i === 3 ? "2026-12-30" : day, onRest,
  })),
};

test("retroactive rest, consecutive rest and cancellation", () => {
  const first = changeRest(plan, { day, reason: "Family" }, today)!;
  assert.ok(isPlan(first));
  assert.equal(first.restDays?.[day].reason, "Family");
  assert.deepEqual(first.tasks.map(t => t.date), [today, day, day, "2026-12-30"]);
  assert.equal(remainingRest(first.restDays, today), 3);
  const second = changeRest(first, { day: today, reason: "" }, today)!;
  assert.equal(second.tasks[0].date, "2027-01-02");
  assert.equal(studyStreak(second.tasks, today, second.restDays).count, 1);
  const third = changeRest(second, { day: "2027-01-02", reason: "" }, "2027-01-02")!;
  assert.ok(isPlan(third));
  assert.equal(third.tasks[0].date, "2027-01-03");
  const restored = changeRest(second, { day, reason: null }, today)!;
  assert.deepEqual(restored.tasks, plan.tasks);
  assert.equal(remainingRest(restored.restDays, day), 3);
  assert.equal(remainingRest(restored.restDays, today), 2);
  const cancelled = changeRest(second, { day: today, reason: null }, today)!;
  assert.deepEqual(cancelled, first);
  assert.equal(remainingRest(cancelled.restDays, today), 3);
  assert.equal(remainingRest(cancelled.restDays, day), 2);
});

test("monthly cap and date window", () => {
  let data: Plan = { tasks: [], logs: {} };
  for (const date of ["2026-12-16", "2026-12-17", "2026-12-18"]) {
    data = changeRest(data, { day: date, reason: "" }, date)!;
    assert.ok(isPlan(data));
  }
  assert.equal(changeRest(data, { day, reason: "" }, day), null);
  assert.equal(changeRest(plan, { day, reason: "" }, "2027-01-04"), null);
  assert.equal(changeRest(plan, { day: today, reason: "" }, day), null);
});

test("a completed task prevents rest today and retroactive rest", () => {
  const completed = { ...plan.tasks[0], id: "extra", done: true };
  const data = { ...plan, tasks: [...plan.tasks, completed] };
  for (const now of [day, today, "2027-01-02"]) {
    assert.equal(changeRest(data, { day, reason: "" }, now), null);
  }
});

test("retroactive rest can be cancelled through the third day after rest", () => {
  const data = { tasks: [], logs: {} };
  const action = { day: "2026-12-22", reason: "" };
  const rested = changeRest(data, action, "2026-12-25")!;
  assert.ok(rested.restDays?.[action.day]);
  const cancel = { ...action, reason: null };
  assert.equal(changeRest(rested, cancel, "2026-12-26"), null);
  assert.equal(remainingRest(changeRest(rested, cancel, "2026-12-25")!.restDays, action.day), 3);
});
