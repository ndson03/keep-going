import { earliestTaskDate, LAST_PLAN_DAY, checkInsByDate, isPlan, isRecord, sameStudySettings, studySettings, type CheckIn, type Plan, type Task } from "./study-plan";
import { sameCheckInImages } from "./check-in-images";

const TASK_FIELDS = ["date", "title", "description", "slot", "minutes", "done", "onRest"] as const;
const CHECK_IN_TEXT_FIELDS = ["energy", "learned", "blocker", "next", "body"] as const;
const CHECK_IN_FIELDS = [...CHECK_IN_TEXT_FIELDS, "images"];

function changedFields<T extends object>(before: T | undefined, after: T, fields: readonly (keyof T)[]) {
  return Object.fromEntries(fields
    .filter(field => before?.[field] !== after[field])
    .map(field => [field, after[field] ?? null]));
}

function changedEntries<T>(
  before: ReadonlyMap<string, T>,
  after: ReadonlyMap<string, T>,
  change: (before: T | undefined, after: T) => unknown,
) {
  const entries = new Map<string, unknown>();
  for (const [key, next] of after) {
    const value = change(before.get(key), next);
    if (value !== undefined) entries.set(key, value);
  }
  for (const key of before.keys()) {
    if (!after.has(key)) entries.set(key, null);
  }
  return entries.size ? Object.fromEntries(entries) : undefined;
}

function changedTask(before: Task | undefined, after: Task) {
  const fields = changedFields(before, after, TASK_FIELDS);
  return Object.keys(fields).length ? fields : undefined;
}

function changedCheckIn(before: CheckIn | undefined, after: CheckIn) {
  const fields = changedFields(before, after, CHECK_IN_TEXT_FIELDS);
  if (!sameCheckInImages(before?.images, after.images)) fields.images = after.images ?? null;
  return Object.keys(fields).length ? fields : undefined;
}

export function createStudyChanges(before: Plan, after: Plan) {
  const previousTasks = new Map(before.tasks.map(task => [task.id, task]));
  const nextTasks = new Map(after.tasks.map(task => [task.id, task]));
  const tasks = changedEntries(previousTasks, nextTasks, changedTask);
  const defaultOrder = [
    ...[...previousTasks.keys()].filter(id => nextTasks.has(id)),
    ...Object.keys(tasks ?? {}).filter(id => !previousTasks.has(id)),
  ];
  const settings = studySettings(after);
  return {
    memory: before.memory === after.memory ? undefined : after.memory,
    tasks,
    reviews: before.reviews === after.reviews ? undefined : after.reviews ?? {},
    taskOrder: after.tasks.some((task, index) => task.id !== defaultOrder[index])
      ? after.tasks.map(task => task.id) : undefined,
    logs: changedEntries(
      new Map(Object.entries(checkInsByDate(before))),
      new Map(Object.entries(checkInsByDate(after))),
      changedCheckIn,
    ),
    weekTopics: changedEntries(
      new Map(Object.entries(before.weekTopics ?? {})),
      new Map(Object.entries(after.weekTopics ?? {})),
      (oldTopic, newTopic) => oldTopic === newTopic ? undefined : newTopic,
    ),
    settings: sameStudySettings(studySettings(before), settings) ? undefined : settings,
  };
}

function applyEntryChanges<T>(
  entries: Map<string, T>,
  changes: unknown,
  apply: (previous: T | undefined, value: unknown, key: string) => T | undefined,
) {
  if (changes === undefined) return true;
  if (!isRecord(changes)) return false;
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) {
      entries.delete(key);
      continue;
    }
    const next = apply(entries.get(key), value, key);
    if (next === undefined) return false;
    entries.set(key, next);
  }
  return true;
}

function applyFields<T extends object>(previous: T, value: unknown, fields: readonly string[]): T | undefined {
  if (!isRecord(value) || Object.keys(value).some(field => !fields.includes(field))) return;
  const next = { ...previous } as Record<string, unknown>;
  for (const [field, changed] of Object.entries(value)) {
    if (changed === null) delete next[field];
    else next[field] = changed;
  }
  return next as T;
}

export function applyStudyChanges(plan: Plan, changes: unknown): Plan | null {
  if (!isRecord(changes)
    || Object.keys(changes).some(key => !["tasks", "taskOrder", "logs", "weekTopics", "settings", "reviews", "memory"].includes(key))) return null;

  const tasks = new Map<string, Partial<Task>>(plan.tasks.map(task => [task.id, task]));
  const logs = new Map<string, Partial<CheckIn>>(Object.entries(checkInsByDate(plan)));
  const topics = new Map(Object.entries(plan.weekTopics ?? {}));
  if (!applyEntryChanges(tasks, changes.tasks, (task, value, id) => applyFields(task ?? { id }, value, TASK_FIELDS))
    || !applyEntryChanges(logs, changes.logs, (log, value) => applyFields(log ?? {}, value, CHECK_IN_FIELDS))
    || !applyEntryChanges(topics, changes.weekTopics, (_, value) => typeof value === "string" ? value : undefined)) return null;

  let orderedTasks = [...tasks.values()];
  if (changes.taskOrder !== undefined) {
    const order = changes.taskOrder;
    if (!Array.isArray(order) || order.length !== tasks.size || new Set(order).size !== tasks.size
      || !order.every(id => typeof id === "string" && tasks.has(id))) return null;
    orderedTasks = order.map(id => tasks.get(id)!);
  }
  const next = {
    ...plan,
    ...(changes.memory === undefined ? {} : { memory: changes.memory }),
    ...(changes.reviews === undefined ? {} : { reviews: changes.reviews }),
    tasks: orderedTasks,
    logs: Object.fromEntries(logs),
    dailyLog: null,
    ...(changes.weekTopics === undefined ? {} : { weekTopics: Object.fromEntries(topics) }),
    ...(changes.settings === undefined ? {} : { settings: changes.settings }),
  };
  return isPlan(next) ? next : null;
}

export function taskEditError(before: Task[], after: Task[], today: string) {
  const previous = new Map(before.map(task => [task.id, task]));
  const history = "Chỉ có thể dời việc chưa xong trong quá khứ sang hôm nay hoặc ngày sau.";
  for (const task of after) {
    const old = previous.get(task.id);
    previous.delete(task.id);
    const changes = changedTask(old, task);
    if (!changes) continue;
    if (old && old.date < today && (old.done || Object.keys(changes).some(key => key !== "date"))) return history;
    if (task.date < earliestTaskDate(today) || task.date > LAST_PLAN_DAY) return history;
    if ((task.done !== (old?.done ?? false) && (task.date !== today || (old && old.date !== today)))
      || (task.done && old && task.date !== old.date)) {
      return "Chỉ được thay đổi trạng thái việc của hôm nay. Hãy mở lại việc đã xong trước khi dời lịch.";
    }
  }
  if ([...previous.values()].some(task => task.date < today)) return history;
}
