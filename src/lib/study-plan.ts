import { isLearningMemory, type LearningMemory } from "./learning-memory";
import { isCheckInImage, sameCheckInImages, type CheckInImages } from "./check-in-images";

export const START = "2026-12-15";
export const PLAN_DAY = "2026-12-14";
export const ALLOW_PAST_EDITS = true;
export const LAST_PLAN_DAY = "2027-12-31";
export const STUDY_KEY = "keep-going.access.v1";
export const STUDY_SELECTION_KEY = "keep-going.selection.v1";
export const STUDY_PLAN_NAME_LIMIT = 64;
export const STUDY_KEY_ERROR = "Mã lịch cần từ 3–64 ký tự ASCII viết liền, không dấu.";

export function normalizeStudyKey(input: string) {
  const trimmed = input.trim();
  return /^[!-~]{3,64}$/.test(trimmed) ? trimmed.toLowerCase() : null;
}
export const WEEK_TOPIC_LIMIT = 160;
export const TASK_DESCRIPTION_LIMIT = 800;
export const STUDY_TASK_TYPE_NAME_LIMIT = 40;
export const MAX_DAILY_STUDY_MINUTES = 24 * 60;

export const SLOTS = {
  work: "Công ty",
  home: "Ở nhà",
  english: "Tiếng Anh",
  career: "Ôn tập & ứng tuyển",
} as const;

export type Slot = string;
export type StudyTimeGroup = "work" | "home";
export type StudyTimeTargets = Record<"work" | "home", number>;
export type StudyTaskType = {
  id: string;
  name: string;
  timeGroup: StudyTimeGroup;
};
export type StudySettings = { dailyTargets: StudyTimeTargets; taskTypes: StudyTaskType[] };
const DEFAULT_STUDY_SETTINGS: StudySettings = {
  dailyTargets: { work: 120, home: 120 },
  taskTypes: Object.entries(SLOTS).map(([id, name]) => ({ id, name, timeGroup: id === "work" ? "work" : "home" })),
};

export function sameStudySettings(a: StudySettings, b: StudySettings) {
  return a.dailyTargets.work === b.dailyTargets.work && a.dailyTargets.home === b.dailyTargets.home
    && a.taskTypes.length === b.taskTypes.length && a.taskTypes.every((type, index) => {
      const other = b.taskTypes[index];
      return type.id === other.id && type.name === other.name && type.timeGroup === other.timeGroup;
    });
}

export type Task = {
  id: string;
  date: string;
  title: string;
  description?: string;
  slot: Slot;
  minutes: number;
  done: boolean;
  review?: DayReview; // Legacy task data, migrated on read.
};
export const REVIEW_GAPS = [1, 2, 4, 7, 16, 30, 60, 90] as const;
export type DayReview = { due: string; level: number; rating?: number; last?: string; skipped?: boolean; completed?: boolean };
export type CheckIn = {
  energy: "low" | "steady" | "high";
  learned: string;
  blocker: string;
  next: string;
  body?: string;
  images?: CheckInImages;
  checkedInAt?: string;
};
export type Plan = {
  memory?: LearningMemory;
  reviews?: Record<string, DayReview>;
  tasks: Task[];
  logs: Record<string, CheckIn>;
  dailyLog?: { date: string; entry: CheckIn } | null;
  startDate?: string;
  weekTopics?: Record<string, string>;
  template?: "fullstack" | "blank";
  settings?: { dailyTargets: StudyTimeTargets; taskTypes?: StudyTaskType[] };
};
export type Snapshot = { data: Plan; version: number };
export type StudyPlanSummary = { selectionId: string; name: string | null; updatedAt: string };

export function studySettings(plan?: Plan): StudySettings {
  return {
    dailyTargets: plan?.settings?.dailyTargets ?? DEFAULT_STUDY_SETTINGS.dailyTargets,
    taskTypes: plan?.settings?.taskTypes ?? DEFAULT_STUDY_SETTINGS.taskTypes,
  };
}

export function studyTaskTypeCodes(types: readonly StudyTaskType[]) {
  const usedCodes = new Set(types.map(type => type.id));
  return types.map(type => {
    if (!isStudySelectionId(type.id)) return { ...type, code: type.id };
    const base = type.name.normalize("NFD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "loai";
    let code = base;
    for (let suffix = 2; usedCodes.has(code); suffix += 1) code = `${base}-${suffix}`;
    usedCodes.add(code);
    return { ...type, code };
  });
}

export function isStudySelectionId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

export function isStudyPlanSummary(value: unknown): value is StudyPlanSummary {
  return isRecord(value) && isStudySelectionId(value.selectionId)
    && (value.name === null || typeof value.name === "string")
    && typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt));
}

export function checkInsByDate(plan: Plan): Record<string, CheckIn> {
  return plan.dailyLog ? { ...plan.logs, [plan.dailyLog.date]: plan.dailyLog.entry } : plan.logs;
}

export function sameCheckIn(a?: CheckIn, b?: CheckIn) {
  if (!a || !b) return a === b;
  return a.energy === b.energy && a.learned === b.learned && a.blocker === b.blocker
    && a.next === b.next && a.body === b.body && sameCheckInImages(a.images, b.images)
    && a.checkedInAt === b.checkedInAt;
}
export function sameCheckInContent(a?: CheckIn, b?: CheckIn) {
  if (!a || !b) return a === b;
  return a.energy === b.energy && a.learned === b.learned && a.blocker === b.blocker
    && a.next === b.next && a.body === b.body && sameCheckInImages(a.images, b.images);
}
export function addDays(date: string, days: number) {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function todayInVietnam() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

export function earliestTaskDate(today: string) {
  return ALLOW_PAST_EDITS || today < PLAN_DAY ? PLAN_DAY : today;
}

export function canEditCheckIn(day: string, today: string) {
  return day >= PLAN_DAY && day <= LAST_PLAN_DAY && (day === today || (ALLOW_PAST_EDITS && day < today));
}

export function weekStart(date: string) {
  return addDays(date, -((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7));
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function boundedText(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length <= limit;
}

function isDailyTarget(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_DAILY_STUDY_MINUTES;
}

export function isStudyTimeTargets(value: unknown): value is StudyTimeTargets {
  return isRecord(value) && isDailyTarget(value.work) && isDailyTarget(value.home);
}

function isStudyTaskType(value: unknown): value is StudyTaskType {
  return isRecord(value) && boundedText(value.id, 80) && value.id.trim() !== ""
    && boundedText(value.name, STUDY_TASK_TYPE_NAME_LIMIT) && value.name.trim() !== ""
    && (value.timeGroup === "work" || value.timeGroup === "home");
}

export function isStudyTaskTypeList(value: unknown): value is StudyTaskType[] {
  return Array.isArray(value) && value.every(isStudyTaskType) && new Set(value.map(type => type.id)).size === value.length;
}

function hasTaskFields(value: Record<string, unknown>, typeIds: ReadonlySet<string>) {
  return isDate(value.date) && boundedText(value.title, 320) && value.title.trim() !== ""
    && (value.description === undefined || boundedText(value.description, TASK_DESCRIPTION_LIMIT))
    && typeof value.slot === "string" && typeIds.has(value.slot)
    && typeof value.minutes === "number" && Number.isInteger(value.minutes)
    && value.minutes >= 5 && value.minutes <= 240;
}

function isReview(review: unknown): review is DayReview {
  return isRecord(review) && isDate(review.due)
    && typeof review.level === "number" && Number.isInteger(review.level) && review.level >= 0 && review.level < REVIEW_GAPS.length
    && (review.completed === undefined || typeof review.completed === "boolean")
    && (!review.completed || (!review.skipped && review.level === REVIEW_GAPS.length - 1 && review.rating === 3 && isDate(review.last)))
    && (review.last === undefined || isDate(review.last))
    && (review.skipped === undefined || typeof review.skipped === "boolean")
    && (review.rating === undefined || [0, 1, 2, 3].some(n => n === review.rating));
}

export function isPlan(value: unknown): value is Plan {
  if (!isRecord(value) || !Array.isArray(value.tasks) || value.tasks.length > 1000
    || (value.memory !== undefined && !isLearningMemory(value.memory))
    || !isRecord(value.logs) || Object.keys(value.logs).length > 730
    || (value.reviews !== undefined && (!isRecord(value.reviews)
      || !Object.entries(value.reviews).every(([day, review]) => isDate(day) && isReview(review))))
    || (value.template !== undefined && value.template !== "fullstack" && value.template !== "blank")
    || (value.settings !== undefined && (!isRecord(value.settings) || !isStudyTimeTargets(value.settings.dailyTargets)))
    || (value.startDate !== undefined && !isDate(value.startDate))
    || (value.weekTopics !== undefined && (!isRecord(value.weekTopics)
      || !Object.entries(value.weekTopics).every(([date, topic]) => isDate(date)
        && date >= weekStart(PLAN_DAY) && weekStart(date) === date
        && boundedText(topic, WEEK_TOPIC_LIMIT) && topic.trim() !== "")))
    || (value.dailyLog != null && (!isRecord(value.dailyLog)
      || !isDate(value.dailyLog.date) || !isCheckIn(value.dailyLog.entry)))) return false;
  const configuredTypes = isRecord(value.settings) ? value.settings.taskTypes : undefined;
  if (configuredTypes !== undefined && !isStudyTaskTypeList(configuredTypes)) return false;
  const ids = new Set<string>();
  const typeIds = new Set((configuredTypes ?? DEFAULT_STUDY_SETTINGS.taskTypes).map(type => type.id));
  for (const task of value.tasks) {
    if (!isRecord(task) || !boundedText(task.id, 80) || !task.id || ids.has(task.id)
      || typeof task.done !== "boolean" || !hasTaskFields(task, typeIds)) return false;
    if (task.review !== undefined && (!task.done || !isReview(task.review))) return false;
    ids.add(task.id);
  }
  return Object.entries(value.logs).every(([date, log]) => isDate(date) && isCheckIn(log));
}

export function isCheckIn(value: unknown): value is CheckIn {
  return isRecord(value)
    && (value.energy === "low" || value.energy === "steady" || value.energy === "high")
    && boundedText(value.learned, 1500) && boundedText(value.blocker, 1500)
    && boundedText(value.next, 1500)
    && (value.body === undefined || typeof value.body === "string")
    && (value.images === undefined || (isRecord(value.images)
      && Object.entries(value.images).every(([id, image]) => isCheckInImage(id, image))))
    && (value.checkedInAt === undefined || (typeof value.checkedInAt === "string"
      && Number.isFinite(Date.parse(value.checkedInAt)) && value.checkedInAt.endsWith("Z")));
}

/** Count consecutive study days ending today (or yesterday if today has no completed task yet). */
export function studyStreak(tasks: readonly Task[], today: string): { count: number; completedToday: boolean } {
  const doneDays = new Set<string>();
  for (const task of tasks) {
    if (task.done && task.date <= today) doneDays.add(task.date);
  }
  const completedToday = doneDays.has(today);
  let cursor = completedToday ? today : addDays(today, -1);
  let count = 0;
  while (doneDays.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return { count, completedToday };
}
