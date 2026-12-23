import { changeRest } from "@/src/lib/study-plan";
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { applyStudyChanges, taskEditError } from "@/src/lib/study-changes";
import { canEditCheckIn, checkInsByDate, isPlan, isRecord, isUuid, isStudyTaskTypeList, LAST_PLAN_DAY, sameCheckIn, sameCheckInContent, START, STUDY_PLAN_NAME_LIMIT, todayInVietnam, type Plan } from "@/src/lib/study-plan";
import { initialPlan, updatePlanStart } from "@/src/lib/study-roadmap";
import { migrateReviews } from "@/src/lib/study-review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const planSummary = { id: true, name: true, updatedAt: true } as const;

function selectedPlan(request: Request): Prisma.StudyPlanWhereUniqueInput | null {
  const id = request.headers.get("x-study-plan-id");
  return isUuid(id) ? { id } : null;
}

function json(value: object, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  try {
    if (!request.headers.has("x-study-plan-id")) {
      const plans = await prisma.studyPlan.findMany({
        select: planSummary, orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      });
      return json({ plans });
    }

    const where = selectedPlan(request);
    if (!where) return json({ error: "Lịch đã chọn không hợp lệ." }, 400);
    const result = await prisma.studyPlan.findUnique({
      where, select: { ...planSummary, version: true, data: true },
    });
    if (!result) return json({ error: "Không tìm thấy lịch đã chọn." }, 404);
    const { data, version, ...plan } = result;
    if (!isPlan(data)) return json({ error: "Lộ trình đã lưu không hợp lệ." }, 500);
    return json({ version, data: migrateReviews(updatePlanStart(data)), plan });
  } catch {
    return json({ error: "Chưa đọc được lộ trình từ cơ sở dữ liệu. Hãy thử lại." }, 503);
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Dữ liệu gửi lên không hợp lệ." }, 400);
  }
  if (!isRecord(body) || (body.template !== "fullstack" && body.template !== "blank")) {
    return json({ error: "Hãy chọn lịch mẫu hoặc lịch trống." }, 400);
  }
  const name = typeof body.name === "string" ? body.name.trim() : null;
  if (!name || name.length > STUDY_PLAN_NAME_LIMIT) {
    return json({ error: `Tên lịch cần từ 1–${STUDY_PLAN_NAME_LIMIT} ký tự.` }, 400);
  }

  const data = body.template === "fullstack"
    ? { ...initialPlan(), template: body.template }
    : { tasks: [], logs: {}, startDate: START, template: body.template };
  try {
    const { version, ...plan } = await prisma.studyPlan.create({
      data: { name, data }, select: { ...planSummary, version: true },
    });
    return json({ version, data, plan }, 201);
  } catch {
    return json({ error: "Chưa tạo được lịch trong cơ sở dữ liệu. Hãy thử lại." }, 503);
  }
}

export async function PUT(request: Request) {
  return savePlan(request, false);
}

export async function PATCH(request: Request) {
  return savePlan(request, true);
}

function replacementPlan(input: unknown, previous: Plan) {
  if (!isRecord(input)) return null;
  const data = { ...input };
  if (data.memory === undefined && previous.memory) data.memory = previous.memory;
  if (data.reviews === undefined && previous.reviews) data.reviews = previous.reviews;
  if (data.settings === undefined && previous.settings !== undefined) {
    data.settings = previous.settings;
  } else if (isRecord(data.settings) && data.settings.taskTypes === undefined && previous.settings?.taskTypes) {
    data.settings = { ...data.settings, taskTypes: previous.settings.taskTypes };
  }
  return isPlan(data) ? migrateReviews(updatePlanStart(data)) : null;
}

async function savePlan(request: Request, partial: boolean) {
  const where = selectedPlan(request);
  if (!where) return json({ error: "Lịch đã chọn không hợp lệ." }, 400);

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 1_200_000) return json({ error: "Lộ trình vượt giới hạn lưu trữ." }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Dữ liệu gửi lên không hợp lệ." }, 400);
  }
  if (!isRecord(body) || typeof body.version !== "number" || !Number.isSafeInteger(body.version)
    || body.version < 1 || (partial ? !isRecord(body.changes) : !isPlan(body.data))) {
    return json({ error: "Lịch hoặc phiên bản không hợp lệ." }, 400);
  }

  const { version } = body;
  try {
    const current = await prisma.studyPlan.findUnique({
      where, select: { id: true, version: true, data: true },
    });
    if (!current || current.version !== version) return conflict();
    if (!isPlan(current.data)) return json({ error: "Lộ trình đã lưu không hợp lệ." }, 500);
    const previous = migrateReviews(updatePlanStart(current.data));
    const submitted = partial ? body.changes : body.data;
    if (isRecord(submitted) && isRecord(submitted.settings) && isStudyTaskTypeList(submitted.settings.taskTypes)) {
      const typeIds = new Set(submitted.settings.taskTypes.map(type => type.id));
      if (previous.tasks.some(task => !typeIds.has(task.slot))) {
        return json({ error: "Không thể xóa loại còn công việc sử dụng." }, 400);
      }
    }
    const rest = partial && isRecord(submitted) && submitted.rest !== undefined;
    const data = rest ? changeRest(previous, submitted.rest, todayInVietnam()) : partial
      ? applyStudyChanges(previous, body.changes)
      : replacementPlan(body.data, previous);
    if (!data) return json({ error: "Lịch hoặc thay đổi không hợp lệ." }, 400);
    if (!rest) data.restDays = previous.restDays ?? {};
    const today = todayInVietnam();
    if (!rest) {
      const error = taskEditError(previous.tasks, data.tasks, today);
      if (error) return json({ error }, 400);
    }
    if (Object.entries(data.weekTopics ?? {}).some(([week, topic]) =>
      week > LAST_PLAN_DAY && previous.weekTopics?.[week] !== topic)) {
      return json({ error: "Chủ đề tuần nằm ngoài phạm vi lịch." }, 400);
    }
    const oldLogs = checkInsByDate(previous);
    const submittedLogs = checkInsByDate(data);
    const newLogs = Object.fromEntries(Object.entries(submittedLogs).map(([date, entry]) => {
      const oldEntry = oldLogs[date];
      const timestamp = sameCheckInContent(oldEntry, entry)
        ? oldEntry?.checkedInAt
        : canEditCheckIn(date, today) ? new Date().toISOString() : undefined;
      return [date, timestamp ? { ...entry, checkedInAt: timestamp } : entry];
    }));
    const logDates = new Set([...Object.keys(oldLogs), ...Object.keys(newLogs)]);
    if ([...logDates].some((date) => !canEditCheckIn(date, today) && !sameCheckIn(oldLogs[date], newLogs[date]))) {
      return json({ error: "Ngày Check-in nằm ngoài phạm vi chỉnh sửa." }, 400);
    }
    data.logs = newLogs;
    data.dailyLog = null;
    if (partial && JSON.stringify({ version, data }).length > 1_200_000) {
      return json({ error: "Lộ trình vượt giới hạn lưu trữ." }, 413);
    }
    const result = await prisma.studyPlan.updateMany({
      where: { id: current.id, version }, data: { data, version: { increment: 1 } },
    });
    if (!result.count) return conflict();
    return json({ version: version + 1, data });
  } catch {
    return json({ error: "Chưa lưu được thay đổi. Hãy thử lại." }, 503);
  }
}

function conflict() {
  return json({ error: "Lộ trình đã đổi ở tab khác. Tải bản mới trước khi lưu lại." }, 409);
}
