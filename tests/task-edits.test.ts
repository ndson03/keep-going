import { strict as assert } from "node:assert";
import { test } from "node:test";
import { taskEditError } from "../src/lib/study-changes";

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
