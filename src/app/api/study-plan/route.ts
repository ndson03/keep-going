import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { checkInsByDate, isPlan, isRecord, PLAN_DAY, sameCheckIn, todayInVietnam } from "@/src/lib/study-plan";
import { initialPlan, updatePlanStart } from "@/src/lib/study-roadmap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function owner(request: Request) {
  const token = request.headers.get("x-study-key") ?? "";
  return /^[a-f0-9]{64}$/.test(token)
    ? createHash("sha256").update(token).digest("hex")
    : null;
}

function json(value: object, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const id = owner(request);
  if (!id) return json({ error: "Thiếu mã truy cập lộ trình." }, 401);

  try {
    const plan = await prisma.studyPlan.findUnique({ where: { id }, select: { version: true, data: true } });
    if (!plan) return json({ version: 0, data: initialPlan() });
    if (!isPlan(plan.data)) return json({ error: "Lộ trình đã lưu không hợp lệ." }, 500);
    return json({ version: plan.version, data: updatePlanStart(plan.data) });
  } catch {
    return json({ error: "Chưa đọc được lộ trình từ cơ sở dữ liệu. Hãy thử lại." }, 503);
  }
}

export async function PUT(request: Request) {
  const id = owner(request);
  if (!id) return json({ error: "Thiếu mã truy cập lộ trình." }, 401);

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 1_200_000) return json({ error: "Lộ trình vượt giới hạn lưu trữ." }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Dữ liệu gửi lên không hợp lệ." }, 400);
  }
  if (!isRecord(body) || typeof body.version !== "number" || !Number.isSafeInteger(body.version)
    || body.version < 0 || !isPlan(body.data)) {
    return json({ error: "Lịch hoặc phiên bản không hợp lệ." }, 400);
  }

  const { version } = body;
  const data = updatePlanStart(body.data);
  try {
    const current = version === 0 ? null : await prisma.studyPlan.findUnique({
      where: { id }, select: { version: true, data: true },
    });
    if (version !== 0 && (!current || current.version !== version)) return conflict();
    if (current && !isPlan(current.data)) return json({ error: "Lộ trình đã lưu không hợp lệ." }, 500);
    const previous = current && isPlan(current.data) ? updatePlanStart(current.data) : initialPlan();
    const pastDates = new Map(previous.tasks.map((task) => [task.id, task.date]));
    const today = todayInVietnam();
    const earliest = [PLAN_DAY, today].sort()[1];
    if (data.tasks.some((task) => task.date < earliest && pastDates.get(task.id) !== task.date)) {
      return json({ error: "Chỉ có thể thêm hoặc dời công việc đến ngày hôm nay trở đi trong lộ trình." }, 400);
    }
    const oldLogs = checkInsByDate(previous);
    const newLogs = checkInsByDate(data);
    const logDates = new Set([...Object.keys(oldLogs), ...Object.keys(newLogs)]);
    if ([...logDates].some((date) => (date !== today || today < PLAN_DAY) && !sameCheckIn(oldLogs[date], newLogs[date]))) {
      return json({ error: "Chỉ có thể chỉnh check-in của hôm nay." }, 400);
    }
    if (version === 0) {
      await prisma.studyPlan.create({ data: { id, data } });
    } else {
      const result = await prisma.studyPlan.updateMany({
        where: { id, version }, data: { data, version: { increment: 1 } },
      });
      if (!result.count) return conflict();
    }
    return json({ version: version + 1 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return conflict();
    return json({ error: "Chưa lưu được thay đổi. Hãy thử lại." }, 503);
  }
}

function conflict() {
  return json({ error: "Lộ trình đã đổi ở tab khác. Tải bản mới trước khi lưu lại." }, 409);
}
