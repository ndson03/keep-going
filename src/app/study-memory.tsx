import { useState } from "react";
import { EditorContent } from "@tiptap/react";
import { FormatToolbar, useMarkdownEditor } from "./study-journal";
import { Brain } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { memoryText, type LearningMemory } from "@/src/lib/learning-memory";

export function StudyMemory({ memory, name, disabled, conflict, onReload, onSave }: {
  memory?: LearningMemory; name: string; disabled: boolean; conflict: boolean;
  onReload: () => void; onSave: (text: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<{ initial: string; text: string }>();
  const current = memoryText(memory);
  const stale = conflict || (draft && current !== draft.initial);
  const dirty = draft && draft.initial !== draft.text;
  const reset = () => setDraft({ initial: current, text: current });
  return <Dialog open={!!draft} onOpenChange={open => {
    if (!disabled) { if (open) reset(); else setDraft(undefined); }
  }}>
    <DialogTrigger asChild>
      <button type="button" className="kg-secondary" title="Memory" disabled={disabled}><Brain size={16} /> Memory</button>
    </DialogTrigger>
    <DialogContent className="kg-edit-dialog kg-memory">
      <DialogTitle>Memory</DialogTitle>
      <DialogDescription>Lịch {name} · {memory
        ? (memory.source === "mcp" ? "MCP" : "Web") + " cập nhật " + new Date(memory.updatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
        : "Chưa có ghi nhớ"}</DialogDescription>
      {draft && <form onKeyDown={event => {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }
      }} onSubmit={async event => {
        event.preventDefault();
        if (!stale && dirty && !disabled && await onSave(draft.text)) setDraft(undefined);
      }}>
        <MemoryEditor key={draft.initial} initial={draft.initial} disabled={disabled}
          onChange={text => setDraft({ ...draft, text })} />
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

function MemoryEditor({ initial, disabled, onChange }: {
  initial: string; disabled: boolean; onChange: (text: string) => void;
}) {
  const editor = useMarkdownEditor({ content: initial, label: "Ghi nhớ cho gia sư", disabled, onChange });
  return <div className="kg-journal-compose">
    <FormatToolbar editor={editor} disabled={disabled} />
    <EditorContent editor={editor} className="kg-markdown kg-rich-note" />
  </div>;
}
