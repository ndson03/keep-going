import { useState } from "react";
import { Brain } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { emptyMemory, memoryFields, memoryLimit, type LearningMemory, type MemoryKey, type MemoryText } from "@/src/lib/learning-memory";

const labels: Record<MemoryKey, [string, string]> = {
  instructions: ["Quy tắc giảng dạy", "Ví dụ: Giảng bằng tiếng Việt, hỏi từng câu và chờ mình trả lời."],
  goal: ["Mục tiêu", "Mình muốn đạt được điều gì?"],
  background: ["Kiến thức nền", "Kinh nghiệm và công nghệ đã sử dụng"],
  strengths: ["Điểm mạnh", "Những phần đã nắm vững"],
  weaknesses: ["Cần cải thiện", "Những phần cần giải thích kỹ hơn"],
  notes: ["Ghi nhớ khác", "Sở thích học tập, ví dụ hoặc ghi chú dài hạn"],
};

export function StudyMemory({ memory, name, disabled, conflict, onReload, onSave }: {
  memory?: LearningMemory; name: string; disabled: boolean; conflict: boolean;
  onReload: () => void; onSave: (text: MemoryText) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<{ initial: MemoryText; text: MemoryText }>();
  const current = memory ?? emptyMemory;
  const stale = conflict || (draft && memoryFields.some(k => current[k] !== draft.initial[k]));
  const dirty = draft && memoryFields.some(k => draft.initial[k] !== draft.text[k]);
  const reset = () => setDraft({ initial: current, text: current });
  return <Dialog open={!!draft} onOpenChange={open => {
    if (!disabled) { if (open) reset(); else setDraft(undefined); }
  }}>
    <DialogTrigger asChild>
      <button type="button" className="kg-secondary" disabled={disabled}><Brain size={16} /> Memory</button>
    </DialogTrigger>
    <DialogContent className="kg-edit-dialog kg-memory">
      <DialogTitle>Memory</DialogTitle>
      <DialogDescription>Lịch {name} · {memory
        ? (memory.source === "mcp" ? "MCP" : "Web") + " cập nhật " + new Date(memory.updatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
        : "Chưa có ghi nhớ"}</DialogDescription>
      {draft && <form onSubmit={async event => {
        event.preventDefault();
        if (!stale && dirty && !disabled && await onSave(draft.text)) setDraft(undefined);
      }}>
        <p className="kg-notice">Ai biết địa chỉ MCP cũng có thể đọc và sửa Memory. Tránh lưu thông tin nhạy cảm.</p>
        <div className="kg-memory-fields">
          {memoryFields.map(key => <label key={key}>
            <span>{labels[key][0]} <small>{draft.text[key].length}/{memoryLimit}</small></span>
            <textarea rows={key === "instructions" ? 4 : 2} maxLength={memoryLimit}
              placeholder={labels[key][1]} value={draft.text[key]} disabled={disabled}
              onChange={e => setDraft({ ...draft, text: { ...draft.text, [key]: e.target.value } })} />
          </label>)}
        </div>
        {stale && <p role="alert" className="kg-notice">Dữ liệu đã thay đổi. Sao chép phần bạn muốn giữ trước khi tải lại.
          <button type="button" className="kg-quiet" onClick={() => {
            if (conflict) { setDraft(undefined); onReload(); } else reset();
          }}>Tải lại</button></p>}
        <div className="kg-edit-actions">
          <button type="button" className="kg-secondary" disabled={disabled} onClick={() => setDraft(undefined)}>Hủy</button>
          <button type="submit" className="kg-primary" disabled={!dirty || disabled || stale}>Lưu Memory</button>
        </div>
      </form>}
    </DialogContent>
  </Dialog>;
}
