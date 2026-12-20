import { addDays, checkInsByDate, isDate, isPlan, isRecord, LAST_PLAN_DAY, PLAN_DAY, studySettings, type Plan, type Task } from "./study-plan";

export const COACH_SCOPE = "gemini-knowledge-gaps-v3";
export type KnowledgeGap = {
  topic: string;
  description: string;
  date: string;
  minutes: number;
  slot: string;
  deferId: string;
  deferDate: string;
  deferReason: string;
  reason: string;
  evidence: string;
  status: "blocked" | "unconfirmed";
};

const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g," ");
const reviewActivity = /(?:^|[^\p{L}])(?:ôn(?: tập| luyện| lại)?|học lại|xem lại|luyện lại|thực hành lại|củng cố|nhắc lại|kiểm tra lại|tổng ôn|review|revision|revisit|recap|refresher|spaced repetition)(?=$|[^\p{L}])/iu;
export const displayDay = (s: string) => s.split("-").reverse().join("/");
const endDay = (today: string) => [addDays(today,13),LAST_PLAN_DAY].sort()[0];

export function coachDates(today: string) {
  const dates: string[] = [];
  const end = endDay(today);
  for (let day = today < PLAN_DAY ? PLAN_DAY : today; day <= end; day = addDays(day,1)) dates.push(day);
  return dates;
}

export function validGap(value: unknown): value is KnowledgeGap {
  return isRecord(value) && isDate(value.evidence)
    && (value.status === "blocked" || value.status === "unconfirmed")
    && typeof value.topic === "string" && !!value.topic.trim() && value.topic.length <= 160
    && typeof value.reason === "string" && !!value.reason.trim() && value.reason.length <= 600
    && typeof value.description === "string" && !!value.description.trim() && value.description.length <= 800
    && !reviewActivity.test(value.topic) && !reviewActivity.test(value.description)
    && isDate(value.date) && typeof value.slot === "string" && !!value.slot.trim()
    && typeof value.minutes === "number" && Number.isInteger(value.minutes) && value.minutes >= 10 && value.minutes <= 60
    && typeof value.deferId === "string" && typeof value.deferDate === "string" && typeof value.deferReason === "string"
    && !("kind" in value);
}

export function withoutImages(text: string) {
  return text
    .replace(/!\[[^\]\n]*\]\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)/g, "")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/data:image\/[\w.+-]+;base64,[a-z0-9+/]+=*/gi, "")
    .replace(/#check-in-image-[\da-f-]{36}(?:\?[\w=&]+)?/gi, "");
}

export function coachContext(plan: Plan, today: string) {
  const logs = Object.entries(checkInsByDate(plan))
    .sort(([a],[b]) => b.localeCompare(a)).map(([date, log]) => ({
      date, energy: log.energy, checkedInAt: log.checkedInAt,
      body: withoutImages(log.body ?? ""), learned: withoutImages(log.learned),
      blocker: withoutImages(log.blocker), next: withoutImages(log.next),
    }));
  const tasks = plan.tasks.map(({ id,date,title,description,done,slot,minutes }) => ({
    id,date,title,description: withoutImages(description ?? ""),done,slot,minutes,
  }));
  return { today, end:endDay(today), tasks, logs, weekTopics:plan.weekTopics, settings:studySettings(plan) };
}

export function readGaps(output: unknown, context: ReturnType<typeof coachContext>): KnowledgeGap[] {
  if (!isRecord(output) || !Array.isArray(output.gaps)) throw new Error("Invalid gap report");
  const dates = new Set([...context.logs, ...context.tasks].map(item => item.date));
  const allowed = new Set(coachDates(context.today));
  const slots = new Set(context.settings.taskTypes.map(type => type.id));
  const unique = new Map<string, KnowledgeGap>();
  for (const gap of output.gaps) {
    if (!isRecord(gap) || !isDate(gap.date) || !allowed.has(gap.date)
      || typeof gap.slot !== "string" || !slots.has(gap.slot)
      || typeof gap.minutes !== "number" || !Number.isInteger(gap.minutes) || gap.minutes < 10 || gap.minutes > 60) {
      throw new Error("Incomplete Gemini schedule");
    }
    if (!validGap(gap) || !dates.has(gap.evidence)) continue;
    if (gap.status === "blocked" && !context.logs.some(l => l.date === gap.evidence)) continue;
    const key = gap.topic.trim().toLowerCase().replace(/\s+/g," ");
    if (context.tasks.some(t => normalize(t.title) === key)) continue;
    if (!unique.has(key)) unique.set(key, gap);
  }

  return [...unique.values()].slice(0,Math.min(6,1000-context.tasks.length));
}

export type Change = { before?: Task; after: Task; reason: string; evidence: string };
export type Proposal = Change & { defer?: Change };
export const changeKey = (c: Change) => JSON.stringify([c.before?.id ?? "",c.after.title,c.after.date,c.evidence]);

export function propose(plan: Plan, today: string, gaps: KnowledgeGap[]) {
  const groups = new Map(studySettings(plan).taskTypes.map(t => [t.id,t.timeGroup]));
  const claimed = new Set<string>();
  const proposals = new Map<string,Proposal>();
  for (const gap of gaps) {
    if (!validGap(gap) || !isDate(gap.date) || gap.date < today || gap.date < PLAN_DAY || gap.date > endDay(today)
      || gap.minutes < 5 || gap.minutes > 240 || !groups.has(gap.slot) || plan.tasks.length + proposals.size >= 1000
      || plan.tasks.some(t => normalize(t.title) === normalize(gap.topic))) continue;
    const after = { id:"", date:gap.date, slot:gap.slot, minutes:gap.minutes, title:gap.topic.trim(),
      description:gap.description.trim(), done:false };
    const change: Proposal = { after, reason:gap.reason, evidence:gap.evidence };
    const before = plan.tasks.find(t => t.id === gap.deferId);
    if (before && !before.done && before.date === gap.date && !claimed.has(before.id)
      && groups.get(before.slot) === groups.get(gap.slot) && isDate(gap.deferDate)
      && gap.deferDate > gap.date && gap.deferDate <= endDay(today) && gap.deferReason.trim()) {
      change.defer = { before, after:{ ...before, date:gap.deferDate }, reason:gap.deferReason, evidence:gap.date };
      claimed.add(before.id);
    }
    proposals.set(gap.topic,change);
  }
  return proposals;
}

export function overloads(plan: Plan, changes: Change[]) {
  const { taskTypes, dailyTargets } = studySettings(plan);
  const groups = new Map(taskTypes.map(t => [t.id,t.timeGroup]));
  const deltas = new Map<string, number>();
  function count(t: Task, sign: number) {
    const key = t.date + "/" + groups.get(t.slot);
    deltas.set(key,(deltas.get(key) ?? 0) + sign * t.minutes);
  }
  for (const c of changes) {
    if (c.before) count(c.before,-1);
    count(c.after,1);
  }
  const warnings: string[] = [];
  for (const [key, added] of deltas) {
    if (added <= 0) continue;
    const [date,group] = key.split("/");
    const used = plan.tasks.reduce((n,t) => n + (t.date === date && groups.get(t.slot) === group ? t.minutes : 0),0);
    const extra = used + added - (group === "work" ? dailyTargets.work : dailyTargets.home);
    if (extra > 0) warnings.push(displayDay(date) + " · " + (group === "work" ? "Công ty" : "Ở nhà") + " vượt mục tiêu " + extra + " phút");
  }
  return warnings;
}

export function applyBatch(plan: Plan, changes: Change[], undo = false): Plan | null {
  const tasks = [...plan.tasks];
  for (const { before, after } of changes) {
    const from = undo ? after : before;
    const to = undo ? before : after;
    const index = tasks.findIndex(t => t.id === after.id);
    if (!from) {
      if (index !== -1) return null;
      tasks.push(after);
    } else {
      const current = tasks[index];
      if (!current || current.done || current.date !== from.date || current.title !== from.title
        || current.minutes !== from.minutes || current.slot !== from.slot || current.description !== from.description) return null;
      if (to) tasks[index] = to;
      else tasks.splice(index,1);
    }
  }
  const next = { ...plan, tasks };
  return isPlan(next) ? next : null;
}
