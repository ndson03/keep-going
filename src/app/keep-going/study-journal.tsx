"use client";

import { useEffect, useState, type FormEvent } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  BatteryFull, BatteryLow, BatteryMedium, Bold, Code, Code2, Heading2, Heading3,
  Italic, List, ListOrdered, NotebookPen, Pencil, Quote, Redo2, Strikethrough,
  Trash2, Undo2, type LucideIcon,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import toast from "react-hot-toast";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { canEditCheckIn, type CheckIn } from "@/src/lib/study-plan";

const blankLog: CheckIn = { energy: "steady", learned: "", blocker: "", next: "" };
const energyLabels = { low: "Cần nghỉ", steady: "Ổn định", high: "Nhiều năng lượng" } as const;
const energyIcons = { low: BatteryLow, steady: BatteryMedium, high: BatteryFull } as const;
const fields = [
  ["learned", "Điều đã học"],
  ["blocker", "Đang vướng"],
  ["next", "Bước tiếp theo"],
] as const;
const emptyLine = "&nbsp;";

function journalText(entry: CheckIn) {
  return entry.body ?? fields
    .map(([field, label]) => `**${label}:**\n\n${entry[field].trim() || emptyLine}`)
    .join("\n\n");
}
const editorExtensions = [
  StarterKit.configure({ link: { openOnClick: false } }),
  Markdown.configure({ markedOptions: { breaks: true } }),
];

const fullDate = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric",
});
const checkInTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit",
});

type JournalProps = {
  day: string;
  today: string;
  value?: CheckIn;
  disabled: boolean;
  saving: boolean;
  notice: string;
  onDelete: (day: string) => void;
  onSave: (day: string, log: CheckIn) => Promise<boolean>;
};

export function StudyJournal({ day, today, value, disabled, saving, notice, onDelete, onSave }: JournalProps) {
  const [editing, setEditing] = useState(false);
  const canEdit = canEditCheckIn(day, today);
  return <Dialog open={editing && canEdit} onOpenChange={open => { if (!saving) setEditing(open); }}>
    <section className="kg-panel kg-journal">
    <div className="kg-section-head">
      <div>
        <h2>Check-in</h2>
        <p className="kg-journal-date">{fullDate.format(new Date(day + "T00:00:00Z"))}</p>
        {value?.checkedInAt && <p className="kg-journal-time">Đã check-in lúc {checkInTime.format(new Date(value.checkedInAt))}</p>}
      </div>
      {canEdit && <DialogTrigger asChild>
        <button type="button" className="kg-secondary kg-journal-edit" disabled={disabled}>
          <Pencil size={15} /> {value ? "Chỉnh sửa" : "Check-in"}
        </button>
      </DialogTrigger>}
    </div>
    {day > today ? <p>Chưa đến ngày check-in.</p>
      : !value ? <p>{day === today ? "Hôm nay bạn chưa check-in." : "Ngày này không có check-in."}</p>
      : <div className="kg-log-preview">
        <span className="kg-log-energy">{energyLabels[value.energy]}</span>
        <div className="kg-markdown kg-journal-entry">
          <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={["img"]}>{journalText(value)}</ReactMarkdown>
        </div>
      </div>}
    </section>
    <DialogContent className="kg-edit-dialog kg-check-in-dialog" aria-describedby={undefined}>
      <DialogTitle>{value ? "Chỉnh sửa Check-in" : "Check-in"}</DialogTitle>
      {editing && canEdit && <JournalForm value={value} disabled={disabled} saving={saving} notice={notice}
        onCancel={() => setEditing(false)}
        onDelete={value ? () => onDelete(day) : undefined}
        onSave={async (entry) => {
          const saved = await onSave(day, entry);
          if (saved) setEditing(false);
          return saved;
        }} />}
    </DialogContent>
  </Dialog>;
}

function JournalForm({ value, disabled, saving, notice, onDelete, onCancel, onSave }: {
  value?: CheckIn;
  disabled: boolean;
  saving: boolean;
  notice: string;
  onDelete?: () => void;
  onCancel: () => void;
  onSave: (log: CheckIn) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(value ?? blankLog);
  const [showError, setShowError] = useState(false);
  const overLimit = (draft.body?.length ?? 0) > 4500;
  const dirty = JSON.stringify(draft) !== JSON.stringify(value ?? blankLog);
  const canSave = !disabled && !overLimit && (!value || dirty);

  function update(change: Partial<CheckIn>) {
    setDraft(previous => ({ ...previous, ...change }));
  }

  const editor = useEditor({
    extensions: editorExtensions,
    content: journalText(draft),
    contentType: "markdown",
    immediatelyRender: false,
    editable: !disabled,
    editorProps: { attributes: { role: "textbox", "aria-label": "Nội dung check-in", "aria-multiline": "true" } },
    onUpdate: ({ editor }) => update({ body: editor.getMarkdown() }),
  });

  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setShowError(false);
    if (overLimit) {
      toast.error("Nội dung Check-in đã vượt 4.500 ký tự.");
      return;
    }
    const entry = draft.body === undefined ? draft : { ...draft, body: draft.body.trim() };
    if (!await onSave(entry)) {
      setShowError(true);
      toast.error(notice || "Không lưu được Check-in.");
    }
  }

  return <form className="kg-form kg-log" onSubmit={submit}
    onKeyDown={(event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        event.currentTarget.requestSubmit();
      }
    }}>
    <fieldset className="kg-checkin-energy">
      <legend>Mức năng lượng</legend>
      <div className="kg-energy" role="group" aria-label="Mức năng lượng">
        {Object.entries(energyLabels).map(([energy, label]) => {
          const Icon = energyIcons[energy as keyof typeof energyIcons];
          return <button type="button" key={energy} className="kg-secondary" aria-pressed={draft.energy === energy}
            disabled={disabled} onClick={() => update({ energy: energy as CheckIn["energy"] })}>
            <Icon size={16} aria-hidden="true" /><span>{label}</span>
          </button>;
        })}
      </div>
    </fieldset>
    <div className="kg-journal-compose">
      <FormatToolbar editor={editor} disabled={disabled} />
      <EditorContent editor={editor} className="kg-markdown kg-rich-note" />
    </div>
    <div className="kg-log-actions">
      {onDelete && <button type="button" className="kg-secondary" disabled={disabled} onClick={onDelete}><Trash2 size={16} /> Xóa</button>}
      <button type="button" className="kg-quiet kg-journal-cancel" disabled={saving} onClick={onCancel}>Đóng</button>
      <button className="kg-primary" disabled={!canSave}><NotebookPen size={16} /> {saving ? "Đang lưu…" : "Lưu check-in"}</button>
    </div>
  </form>;
}

function FormatToolbar({ editor, disabled }: { editor: Editor | null; disabled: boolean }) {
  const marks = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold"), italic: editor?.isActive("italic"),
      strike: editor?.isActive("strike"), code: editor?.isActive("code"),
      heading2: editor?.isActive("heading", { level: 2 }),
      heading3: editor?.isActive("heading", { level: 3 }),
      bulletList: editor?.isActive("bulletList"), codeBlock: editor?.isActive("codeBlock"),
      orderedList: editor?.isActive("orderedList"), blockquote: editor?.isActive("blockquote"),
      canUndo: editor?.can().undo(), canRedo: editor?.can().redo(),
    }),
  });
  const groups: Array<Array<{
    name: string;
    icon: LucideIcon;
    pressed?: boolean;
    unavailable?: boolean;
    run: () => boolean | undefined;
  }>> = [[
    { name: "Tiêu đề", icon: Heading2, pressed: marks?.heading2, run: () => editor?.chain().focus().toggleHeading({ level: 2 }).run() },
    { name: "Tiêu đề phụ", icon: Heading3, pressed: marks?.heading3, run: () => editor?.chain().focus().toggleHeading({ level: 3 }).run() },
  ], [
    { name: "In đậm", icon: Bold, pressed: marks?.bold, run: () => editor?.chain().focus().toggleBold().run() },
    { name: "In nghiêng", icon: Italic, pressed: marks?.italic, run: () => editor?.chain().focus().toggleItalic().run() },
    { name: "Gạch ngang chữ", icon: Strikethrough, pressed: marks?.strike, run: () => editor?.chain().focus().toggleStrike().run() },
    { name: "Mã nội dòng", icon: Code, pressed: marks?.code, run: () => editor?.chain().focus().toggleCode().run() },
  ], [
    { name: "Danh sách dấu đầu dòng", icon: List, pressed: marks?.bulletList, run: () => editor?.chain().focus().toggleBulletList().run() },
    { name: "Danh sách đánh số", icon: ListOrdered, pressed: marks?.orderedList, run: () => editor?.chain().focus().toggleOrderedList().run() },
    { name: "Trích dẫn", icon: Quote, pressed: marks?.blockquote, run: () => editor?.chain().focus().toggleBlockquote().run() },
    { name: "Khối mã", icon: Code2, pressed: marks?.codeBlock, run: () => editor?.chain().focus().toggleCodeBlock().run() },
  ], [
    { name: "Hoàn tác", icon: Undo2, unavailable: !marks?.canUndo, run: () => editor?.chain().focus().undo().run() },
    { name: "Làm lại", icon: Redo2, unavailable: !marks?.canRedo, run: () => editor?.chain().focus().redo().run() },
  ]];
  return <div className="kg-editor-toolbar" role="group" aria-label="Định dạng check-in">
    <div>{groups.map((tools) => <div key={tools[0].name} className="kg-format-group">
      {tools.map(({ name, icon: Icon, pressed, unavailable, run }) => <button key={name} type="button"
        aria-label={name} aria-pressed={unavailable === undefined ? !!pressed : undefined}
        title={name} disabled={disabled || !editor || unavailable}
        onMouseDown={(event) => event.preventDefault()} onClick={run}><Icon size={17} /></button>)}
    </div>)}</div>
  </div>;
}
