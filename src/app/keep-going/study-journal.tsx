"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  Bold, Code, Code2, Heading2, Heading3, Italic, List, ListOrdered, NotebookPen,
  Pencil, Quote, Redo2, Strikethrough, Trash2, Undo2, type LucideIcon,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { checkInDraftKey, isCheckIn, PLAN_DAY, type CheckIn } from "@/src/lib/study-plan";

const blankLog: CheckIn = { energy: "steady", learned: "", blocker: "", next: "" };
const energyLabels = { low: "Cần nghỉ", steady: "Ổn định", high: "Nhiều năng lượng" } as const;
const fields = [
  ["learned", "Điều đã học"],
  ["blocker", "Đang vướng"],
  ["next", "Bước tiếp theo"],
] as const;
type NoteField = typeof fields[number][0];
const labels = Object.fromEntries(fields);
const editorExtensions = [
  StarterKit.configure({ link: { openOnClick: false } }),
  Markdown.configure({ markedOptions: { breaks: true } }),
];

const fullDate = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric",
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
  const canEdit = day === today && day >= PLAN_DAY;
  return <section className="kg-panel kg-journal">
    <div className="kg-section-head">
      <div>
        <h2>Check-in</h2>
        <p className="kg-journal-date">{fullDate.format(new Date(day + "T00:00:00Z"))}</p>
      </div>
      {canEdit && <button type="button" className="kg-secondary" disabled={disabled}
        onClick={() => setEditing(true)}><Pencil size={15} /> {value ? "Chỉnh sửa" : "Check-in"}</button>}
    </div>
    {day > today ? <p>Chưa đến ngày check-in.</p> : !value ? <p>{canEdit ? "Hôm nay bạn chưa check-in." : "Ngày này không có check-in."}</p> : <div className="kg-log-preview">
      <span className="kg-log-energy">{energyLabels[value.energy]}</span>
      {fields
        .filter(([field]) => value[field].trim())
        .map(([field, label]) => <section className="kg-markdown kg-journal-entry" key={field}>
          <h3>{label}</h3>
          <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={["img"]}>{value[field]}</ReactMarkdown>
        </section>)}
    </div>}

    <Dialog open={editing && canEdit} onOpenChange={(open) => { if (!saving) setEditing(open); }}>
      <DialogContent className="kg-journal-dialog" aria-describedby={undefined}>
        <DialogTitle>Chỉnh check-in</DialogTitle>
        {editing && canEdit && <JournalForm day={day} value={value} disabled={disabled} saving={saving} notice={notice}
          onDelete={value ? () => onDelete(day) : undefined}
          onSave={async (entry) => {
            const saved = await onSave(day, entry);
            if (saved) setEditing(false);
            return saved;
          }} />}
      </DialogContent>
    </Dialog>
  </section>;
}

function JournalForm({ day, value, disabled, saving, notice, onDelete, onSave }: {
  day: string;
  value?: CheckIn;
  disabled: boolean;
  saving: boolean;
  notice: string;
  onDelete?: () => void;
  onSave: (log: CheckIn) => Promise<boolean>;
}) {
  const draftKey = checkInDraftKey(day);
  const [draft, setDraft] = useState<CheckIn>(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(draftKey) ?? "null");
      if (isCheckIn(saved)) return saved;
    } catch { /* Use the saved check-in when session storage is unavailable. */ }
    return value ?? blankLog;
  });
  const latestDraft = useRef(draft);
  const [active, setActive] = useState<{ field: NoteField; editor: Editor }>();
  const [showError, setShowError] = useState(false);
  const overLimit = fields.some(([field]) => draft[field].length > 1500);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value ?? blankLog);
  const canSave = !disabled && !overLimit && (!value || dirty);

  function update(change: Partial<CheckIn>) {
    const next = { ...latestDraft.current, ...change };
    latestDraft.current = next;
    setDraft(next);
    if (isCheckIn(next)) {
      try { sessionStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* Draft stays in memory. */ }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setShowError(false);
    const entry = { ...draft, learned: draft.learned.trim(), blocker: draft.blocker.trim(), next: draft.next.trim() };
    if (await onSave(entry)) {
      try { sessionStorage.removeItem(draftKey); } catch { /* Storage can be unavailable. */ }
    } else {
      setShowError(true);
    }
  }

  return <form className="kg-form kg-log" onSubmit={submit}
    onKeyDown={(event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        event.currentTarget.requestSubmit();
      }
    }}>
    <FormatToolbar active={active} disabled={disabled} />
    <div className="kg-energy" role="group" aria-label="Năng lượng">
      {Object.entries(energyLabels).map(([energy, label]) =>
        <button type="button" key={energy} className="kg-secondary" aria-pressed={draft.energy === energy}
          disabled={disabled} onClick={() => update({ energy: energy as CheckIn["energy"] })}>{label}</button>)}
    </div>
    {fields.map(([field, label]) => <JournalEditor key={field} field={field} label={label} text={draft[field]}
      active={active?.field === field} disabled={disabled}
      onActivate={(editor) => setActive({ field, editor })}
      onChange={(text) => update({ [field]: text })} />)}
    {showError && notice && <p className="kg-notice" role="alert">{notice}</p>}
    <div className="kg-log-actions">
      {onDelete && <button type="button" className="kg-secondary" disabled={disabled} onClick={onDelete}><Trash2 size={16} /> Xóa</button>}
      <button className="kg-primary" disabled={!canSave}><NotebookPen size={16} /> {saving ? "Đang lưu…" : "Lưu check-in"}</button>
    </div>
  </form>;
}

function FormatToolbar({ active, disabled }: { active?: { field: NoteField; editor: Editor }; disabled: boolean }) {
  const editor = active?.editor ?? null;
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
    {active && <span aria-live="polite">{labels[active.field]}</span>}
  </div>;
}

function JournalEditor({ field, label, text, active, disabled, onActivate, onChange }: {
  field: NoteField;
  label: string;
  text: string;
  active: boolean;
  disabled: boolean;
  onActivate: (editor: Editor) => void;
  onChange: (text: string) => void;
}) {
  const editor = useEditor({
    extensions: editorExtensions,
    content: text,
    contentType: "markdown",
    immediatelyRender: false,
    autofocus: field === "learned" ? "end" : false,
    editable: !disabled,
    editorProps: { attributes: { role: "textbox", "aria-label": label, "aria-multiline": "true" } },
    onFocus: ({ editor }) => onActivate(editor),
    onUpdate: ({ editor }) => onChange(editor.getMarkdown()),
  });

  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);

  return <div className="kg-journal-field" data-active={active} data-field={field}>
    <span>{label}</span>
    <EditorContent editor={editor} className="kg-markdown kg-rich-note" />
    {text.length > 1500 && <p className="kg-note-empty" role="status">Nội dung đã vượt 1.500 ký tự.</p>}
  </div>;
}
