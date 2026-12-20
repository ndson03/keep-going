export const memoryFields = ["instructions", "goal", "background", "strengths", "weaknesses", "notes"] as const;
export type MemoryKey = typeof memoryFields[number];
export type MemoryText = Record<MemoryKey, string>;
export type LearningMemory = MemoryText & { updatedAt: string; source: "web" | "mcp" };
export const memoryLimit = 2000;
export const emptyMemory: MemoryText = {
  instructions: "", goal: "", background: "", strengths: "", weaknesses: "", notes: "",
};

export function isLearningMemory(value: unknown): value is LearningMemory {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return Object.keys(v).length === memoryFields.length + 2
    && memoryFields.every(k => typeof v[k] === "string" && v[k].length <= memoryLimit)
    && (v.source === "web" || v.source === "mcp")
    && typeof v.updatedAt === "string" && Number.isFinite(Date.parse(v.updatedAt));
}

export function makeMemory(previous: LearningMemory | undefined, fields: Partial<MemoryText>,
  source: LearningMemory["source"]): LearningMemory {
  return { ...emptyMemory, ...previous, ...fields, source, updatedAt: new Date().toISOString() };
}
