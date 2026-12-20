import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { withoutImages } from "./study-coach";
import { addDays, checkInsByDate, isDate, isPlan, isStudySelectionId, START,
  studySettings, todayInVietnam, weekStart, type Plan } from "./study-plan";
import { roadmap, updatePlanStart } from "./study-roadmap";

type Store = {
  list(): Promise<{ selectionId: string; name: string | null; updatedAt: Date }[]>;
  find(id: string): Promise<{ name: string | null; version: number; data: unknown } | null>;
};

const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const selectionId = z.string().uuid().refine(isStudySelectionId).describe("UUID từ list_study_plans");
const date = z.string().refine(isDate).describe("YYYY-MM-DD");

function result(value: unknown, isError = false) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }], isError };
}

function overview(plan: Plan) {
  const weeks = new Map<string, { topic?: string; total: number; done: number }>();
  function weekFor(day: string) {
    const start = weekStart(day);
    const index = Math.round((Date.parse(start) - Date.parse(weekStart(START))) / 604800000);
    const topic = plan.weekTopics?.[start] ?? (plan.template !== "blank" ? roadmap[index]?.[0] : undefined);
    if (!weeks.has(start)) weeks.set(start, { topic, total: 0, done: 0 });
    return weeks.get(start)!;
  }
  Object.keys(plan.weekTopics ?? {}).forEach(weekFor);
  if (plan.template !== "blank") roadmap.forEach((_, i) => weekFor(addDays(START, i * 7)));
  for (const task of plan.tasks) {
    const week = weekFor(task.date);
    week.total++;
    if (task.done) week.done++;
  }
  return Array.from(weeks, ([start, stats]) => ({ start, ...stats }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

export async function handleStudyMcp(request: Request, store: Store) {
  const server = new McpServer({ name: "keep-going", version: "1.0.0" });
  const today = todayInVietnam();
  async function read(id: string, select: (plan: Plan) => object) {
    try {
      const row = await store.find(id);
      if (!row || !isPlan(row.data)) return result("Không tìm thấy lịch hợp lệ.", true);
      return result({ selectionId: id, name: row.name, version: row.version, today,
        ...select(updatePlanStart(row.data)) });
    } catch {
      return result("Không thể đọc lịch học.", true);
    }
  }

  server.registerTool("list_study_plans", {
    description: "Danh sách lịch học để chọn selectionId.", inputSchema: {}, annotations,
  }, async () => {
    try { return result({ today, plans: await store.list() }); }
    catch { return result("Không thể đọc danh sách lịch.", true); }
  });

  server.registerTool("get_roadmap", {
    description: "Chủ đề, tiến độ từng tuần và nhiệm vụ theo thứ tự ngày. Dùng offset để đọc tiếp.",
    inputSchema: { selectionId, offset: z.number().int().nonnegative().optional() }, annotations,
  }, ({ selectionId, offset = 0 }) => read(selectionId, plan => ({
    weeks: overview(plan), taskTypes: studySettings(plan).taskTypes,
    tasks: [...plan.tasks].sort((a, b) => a.date.localeCompare(b.date))
      .slice(offset, offset + 100).map(({ date, title, slot, minutes, done }) =>
        ({ date, title, slot, minutes, done })),
    nextOffset: offset + 100 < plan.tasks.length ? offset + 100 : null,
  })));

  server.registerTool("get_today_tasks", {
    description: "Nhiệm vụ và mô tả hôm nay theo giờ Việt Nam.", inputSchema: { selectionId }, annotations,
  }, ({ selectionId }) => read(selectionId, plan => ({
    taskTypes: studySettings(plan).taskTypes,
    tasks: plan.tasks.filter(t => t.date === today).map(({ title, description, slot, minutes, done }) =>
      ({ title, description: withoutImages(description ?? ""), slot, minutes, done })),
  })));

  server.registerTool("get_checkins", {
    description: "Nhật ký chữ theo ngày Việt Nam. Từ from đến to (gồm hai đầu), chỉ from lấy một ngày, mặc định 7 ngày gần nhất.",
    inputSchema: { selectionId, from: date.optional(), to: date.optional() }, annotations,
  }, async ({ selectionId, from, to }) => {
    const end = to ?? from ?? today;
    const start = from ?? addDays(end, -6);
    if (start > end) return result("Khoảng ngày không hợp lệ.", true);
    return read(selectionId, plan => ({
      from: start, to: end,
      checkins: Object.entries(checkInsByDate(plan)).filter(([day]) => day >= start && day <= end)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, log]) => ({ date, energy: log.energy, body: withoutImages(log.body ?? ""),
          learned: withoutImages(log.learned), blocker: withoutImages(log.blocker), next: withoutImages(log.next) })),
    }));
  });

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } finally {
    await server.close();
  }
}
