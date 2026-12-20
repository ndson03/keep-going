const memoryFields = ["instructions", "goal", "background", "strengths", "weaknesses", "notes"] as const;
type MemoryKey = typeof memoryFields[number];
type LegacyFields = Record<MemoryKey, string>;

type Stamp = { updatedAt: string; source: "web" | "mcp" };
export type LearningMemory = Stamp & ({ text: string } | LegacyFields);
export const memoryLimit = 16000;

export function isLearningMemory(value: unknown): value is LearningMemory {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if ((v.source !== "web" && v.source !== "mcp") || typeof v.updatedAt !== "string"
    || !Number.isFinite(Date.parse(v.updatedAt))) return false;
  if ("text" in v) return Object.keys(v).length === 3 && typeof v.text === "string" && v.text.length <= memoryLimit;
  return Object.keys(v).length === memoryFields.length + 2
    && memoryFields.every(k => typeof v[k] === "string" && v[k].length <= 2000);
}

export function memoryText(memory?: LearningMemory) {
  if (!memory) return "";
  if ("text" in memory) return memory.text;
  const labels = ["Quy tắc giảng dạy", "Mục tiêu", "Kiến thức nền", "Điểm mạnh", "Cần cải thiện", "Ghi nhớ khác"];
  return memoryFields.map((k, i) => memory[k] ? labels[i] + ": " + memory[k] : "").filter(Boolean).join("\n\n");
}

export function makeMemory(text: string, source: Stamp["source"]) {
  return { text, source, updatedAt: new Date().toISOString() };
}
