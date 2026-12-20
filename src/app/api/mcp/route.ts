import { prisma } from "@/src/lib/prisma";
import { handleStudyMcp } from "@/src/lib/study-mcp";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleStudyMcp(request, {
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
