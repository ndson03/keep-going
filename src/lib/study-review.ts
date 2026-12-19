import { addDays, checkInsByDate, REVIEW_GAPS, type DayReview, type Plan, type Task } from "./study-plan";

export const ratings = ["Quên", "Nhớ một phần", "Nhớ tốt", "Thành thạo"];

export function migrateReviews(plan: Plan): Plan {
  if (!plan.tasks.some(task => task.review)) return plan;
  const reviews = { ...plan.reviews };
  const tasks = plan.tasks.map(({ review, ...task }) => {
    if (review && !plan.reviews?.[task.date]) {
      const old = reviews[task.date];
      if (!old || (review.last ?? "") > (old.last ?? "")
        || (review.last === old.last && review.due < old.due)) reviews[task.date] = review;
    }
    return task;
  });
  return { ...plan, tasks, reviews };
}

export function reviewFor(plan: Plan, day: string): DayReview {
  return plan.reviews?.[day] ?? { due: addDays(day, 1), level: 0 };
}

export function studyDays(plan: Plan) {
  const groups = new Map<string, Task[]>();
  for (const task of plan.tasks) {
    if (!task.done) continue;
    if (!groups.has(task.date)) groups.set(task.date, []);
    groups.get(task.date)!.push(task);
  }
  for (const [day, log] of Object.entries(checkInsByDate(plan))) {
    if (!groups.has(day) && (log.learned.trim() || log.body?.trim() || Object.keys(log.images ?? {}).length)) groups.set(day, []);
  }
  return Array.from(groups, ([date, tasks]) => ({ date, tasks, ...reviewFor(plan, date) }))
    .sort((a,b) => a.due.localeCompare(b.due) || a.date.localeCompare(b.date));
}

export function nextReview(current: number, today: string, rating: number): DayReview {
  const maxLevel = REVIEW_GAPS.length - 1;
  if (current === maxLevel && rating === 3) {
    return { level: current, rating, last: today, due: today, completed: true };
  }
  const level = rating === 0 ? 0 : rating === 1 ? Math.max(0, current - 1)
    : Math.min(maxLevel, current + rating - 1);
  return { level, rating, last: today, due: addDays(today, REVIEW_GAPS[level]) };
}
