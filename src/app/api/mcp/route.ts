import { prisma } from "@/src/lib/prisma";
import { handleStudyMcp } from "@/src/lib/study-mcp";
import { PATCH } from "../study-plan/route";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleStudyMcp(request, {
    // Keep validation, check-in timestamps and the atomic version check in one place.
    async patch(selectionId, version, changes) {
      const response = await PATCH(new Request(new URL("/api/study-plan", request.url), {
        method: "PATCH", headers: { "x-study-selection": selectionId, "content-type": "application/json" },
        body: JSON.stringify({ version, changes }),
      }));
      const body = await response.json();
      return response.ok ? { version: body.version } : { error: body.error };
    },
    list: () => prisma.studyPlan.findMany({
      select: { selectionId: true, name: true, updatedAt: true },
      orderBy: [{ updatedAt: "desc" }, { selectionId: "asc" }],
    }),
    find: selectionId => prisma.studyPlan.findUnique({
      where: { selectionId },
      select: { name: true, version: true, data: true },
    }),
  });
}

// Stateless Streamable HTTP uses POST only, with no standalone SSE stream.
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
