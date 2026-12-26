"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useDelayedIndicator } from "./use-delayed-indicator";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import type { Transaction } from "@tiptap/pm/state";
import {
  BetweenHorizontalEnd, BetweenVerticalEnd, Bold, Code, Code2, Columns3, Expand, Heading2, Heading3, ImagePlus, Italic,
  Link2, List, ListChecks, ListOrdered, LoaderCircle, Minimize2, Minus, NotebookPen, Pencil, Plus, Quote, Redo2, Rows3,
  SeparatorHorizontal, Strikethrough, Table2, Trash2, Undo2, type LucideIcon,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Root } from "hast";
import { CHECK_IN_IMAGE_TYPES, checkInImageId, checkInImageSource } from "@/src/lib/check-in-images";
import { canEditCheckIn, type CheckIn } from "@/src/lib/study-plan";
import { highlightJournalCode, JournalCodeBlock, JournalCodePreview } from "./study-journal-code";
import { encodeJournalImage, JournalImage, JournalImageExtension, JournalImages, JournalParagraph } from "./study-journal-image";

const blankLog: CheckIn = { energy: "steady", learned: "", blocker: "", next: "" };
const energyLabels = { low: "Cần nghỉ", steady: "Ổn định", high: "Nhiều năng lượng" } as const;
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

function cleanLegacyJournal(body: string) {
  const labels = fields.map(([, label]) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return body
    .replace(new RegExp(`(?:^|\\n)\\s*(?:\\*\\*)?(?:${labels}):(?:\\*\\*)?\\s*(?:\\n|$)`, "g"), "\n")
    .replace(/(?:^|\n)\s*&nbsp;\s*(?=\n|$)/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
const editorExtensions = [
  StarterKit.configure({ link: { openOnClick: false }, paragraph: false, codeBlock: false }),
  JournalParagraph,
  JournalCodeBlock,
  TableKit.configure({ table: { renderWrapper: true } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Markdown.configure({ markedOptions: { breaks: true, gfm: true } }),
];

const journalExtensions = [...editorExtensions, JournalImageExtension];

export function useMarkdownEditor({ content, label, disabled, images = false, onChange }: {
  content: string; label: string; disabled: boolean; images?: boolean; onChange: (text: string) => void;
}) {
  const editor = useEditor({
    extensions: images ? journalExtensions : editorExtensions,
    content,
    contentType: "markdown",
    immediatelyRender: false,
    editable: !disabled,
    editorProps: { attributes: { role: "textbox", "aria-label": label, "aria-multiline": "true" } },
    onUpdate: ({ editor }) => onChange(editor.getMarkdown()),
  });

  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);

  return editor;
}

function keepTableLineBreaks() {
  return (root: Root) => {
    function visit(parent: Root | Extract<Root["children"][number], { type: "element" }>, inCell = false) {
      for (const [index, child] of parent.children.entries()) {
        if (child.type === "element") {
          visit(child, inCell || child.tagName === "td" || child.tagName === "th");
        } else if (inCell && child.type === "raw" && /^<br\s*\/?>$/i.test(child.value)) {
          parent.children[index] = { type: "element", tagName: "br", properties: {}, children: [] };
        }
      }
    }
    visit(root);
  };
}

const fullDate = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric",
});
const checkInTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit",
});

export type JournalView = "compact" | "expanded" | "edit";

type JournalProps = {
  day: string;
  today: string;
  value?: CheckIn;
  disabled: boolean;
  saving: boolean;
  notice: string;
  view: JournalView;
  onViewChange: (view: JournalView) => void;
  onDelete: (day: string) => void;
  onSave: (day: string, log: CheckIn) => Promise<boolean>;
};

export function StudyJournal({ day, today, value, disabled, saving, notice, view, onViewChange, onDelete, onSave }: JournalProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const viewBeforeEdit = useRef<"compact" | "expanded">("compact");
  const canEdit = canEditCheckIn(day, today);
  const editing = view === "edit" && canEdit;
  const expanded = view !== "compact";
  const dateLabel = fullDate.format(new Date(day + "T00:00:00Z"));
  const editLabel = value ? "Chỉnh sửa Check-in" : "Tạo Check-in";
  const expandLabel = expanded ? "Thu gọn Check-in" : "Mở rộng Check-in";
  const ExpandIcon = expanded ? Minimize2 : Expand;

  function finishEditing(next: "compact" | "expanded") {
    onViewChange(next);
    heading.current?.focus();
  }

  return (
    <section className="kg-panel kg-journal">
      <div className="kg-section-head">
        <div>
          <h2 ref={heading} tabIndex={-1}>{editing && value ? "Chỉnh sửa Check-in" : "Check-in"}</h2>
          <p className="kg-journal-date">{dateLabel}</p>
          {value?.checkedInAt && <p className="kg-journal-time">Đã check-in lúc {checkInTime.format(new Date(value.checkedInAt))}</p>}
        </div>
        {!editing && <div className="kg-journal-actions">
          {canEdit && <button type="button" className={`${value ? "kg-icon" : "kg-secondary"} kg-journal-edit`} disabled={disabled}
            aria-label={editLabel} title={editLabel}
            onClick={() => {
              viewBeforeEdit.current = expanded ? "expanded" : "compact";
              onViewChange("edit");
              heading.current?.focus({ preventScroll: true });
            }}>
              <Pencil size={15} aria-hidden="true" /> {!value && "Check-in"}
          </button>}
          <button type="button" className="kg-icon kg-journal-expand" onClick={() => onViewChange(expanded ? "compact" : "expanded")}
            aria-expanded={expanded} aria-controls="kg-journal-content" aria-label={expandLabel} title={expandLabel}>
            <ExpandIcon size={16} aria-hidden="true" />
          </button>
        </div>}
      </div>
      <div id="kg-journal-content">
        {editing ? <JournalForm value={value} disabled={disabled} saving={saving} notice={notice}
          onCancel={() => finishEditing(viewBeforeEdit.current)}
          onDelete={value ? () => onDelete(day) : undefined}
          onSave={async entry => {
            const saved = await onSave(day, entry);
            if (saved) finishEditing(viewBeforeEdit.current);
            return saved;
          }} />
          : day > today ? <p>Chưa đến ngày check-in.</p>
          : !value ? <p>{day === today ? "Hôm nay bạn chưa check-in." : "Ngày này không có check-in."}</p>
          : <JournalPreview entry={value} expanded={expanded} />}
      </div>
    </section>
  );
}

export function JournalEntry({ entry }: { entry: CheckIn }) {
  return <div className="kg-markdown kg-journal-entry">
    <JournalImages.Provider value={entry.images}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[keepTableLineBreaks, highlightJournalCode]} skipHtml components={{
        pre: JournalCodePreview,
        table: ({ node: _node, ...props }) => <div className="tableWrapper"><table {...props} /></div>,
        img: ({ src, alt }) => <JournalImage source={typeof src === "string" ? src : undefined} alt={alt} />,
      }}>{journalText(entry)}</ReactMarkdown>
    </JournalImages.Provider>
  </div>;
}

export function JournalPreview({ entry, expanded }: { entry: CheckIn; expanded: boolean }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const scrollable = !expanded && overflowing;

  useEffect(() => {
    const element = viewport.current;
    const content = element?.firstElementChild;
    if (!element || !content) return;
    const measure = () => setOverflowing(content.getBoundingClientRect().height > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return <div className="kg-log-preview">
    <span className="kg-log-energy">{energyLabels[entry.energy]}</span>
    <div ref={viewport} className="kg-journal-preview-content" data-expanded={expanded}
      tabIndex={scrollable ? 0 : undefined} role={scrollable ? "region" : undefined}
      aria-label={scrollable ? "Nội dung check-in" : undefined}>
      <JournalEntry entry={entry} />
    </div>
  </div>;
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
  const fileInput = useRef<HTMLInputElement>(null);
  const addingImages = useRef(false);
  const [processingImages, setProcessingImages] = useState(false);
  const showSaving = useDelayedIndicator(saving);
  const [imageError, setImageError] = useState("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(value ?? blankLog);
  const canSave = !disabled && !processingImages && (!value || dirty);

  function update(change: Partial<CheckIn>) {
    setDraft(previous => ({ ...previous, ...change }));
  }

  const editor = useMarkdownEditor({
    content: draft.body ?? fields.map(([field]) => draft[field].trim()).filter(Boolean).join("\n\n"),
    label: "Nội dung check-in", disabled, images: true,
    onChange: body => update({ body }),
  });

  async function insertImages(files: File[]) {
    if (!files.length || !editor?.isEditable || addingImages.current) return;
    addingImages.current = true;
    setProcessingImages(true);
    setImageError("");
    let bookmark = editor.state.selection.getBookmark();
    const remap = ({ transaction }: { transaction: Transaction }) => {
      bookmark = bookmark.map(transaction.mapping);
    };
    editor.on("transaction", remap);
    try {
      const images: Array<{ id: string; data: string }> = [];
      for (const file of files) {
        images.push({ id: crypto.randomUUID(), data: await encodeJournalImage(file) });
        if (!editor.isEditable || editor.isDestroyed) return;
      }
      const nodes = images.flatMap(({ id }) => [
        { type: "image", attrs: { src: checkInImageSource(id), alt: "Ảnh check-in" } },
        { type: "hardBreak" },
      ]).slice(0, -1);
      const selection = bookmark.resolve(editor.state.doc);
      if (!editor.chain().focus().setTextSelection({ from: selection.from, to: selection.to }).insertContent(nodes).run()) {
        throw new Error("Đặt con trỏ vào đoạn văn rồi thử chèn lại.");
      }
      setDraft(previous => ({
        ...previous,
        images: { ...previous.images, ...Object.fromEntries(images.map(({ id, data }) => [id, data])) },
      }));
    } catch (error) {
      if (!editor.isDestroyed) {
        setImageError(error instanceof DOMException ? "Không mở được ảnh này." : error instanceof Error ? error.message : "Không chèn được ảnh.");
      }
    } finally {
      editor.off("transaction", remap);
      addingImages.current = false;
      if (!editor.isDestroyed) setProcessingImages(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || addingImages.current) return;
    setShowError(false);
    const entry = { ...draft };
    if (entry.body !== undefined) entry.body = cleanLegacyJournal(entry.body);
    if (entry.images && editor) {
      const referenced = new Set<string>();
      editor.state.doc.descendants(node => {
        const id = node.type.name === "image" ? checkInImageId(node.attrs.src) : undefined;
        if (id) referenced.add(id);
      });
      entry.images = Object.fromEntries(Object.entries(entry.images).filter(([id]) => referenced.has(id)));
      if (!Object.keys(entry.images).length) delete entry.images;
    }
    if (!await onSave(entry)) {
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
    <fieldset className="kg-checkin-energy">
      <legend>Mức năng lượng</legend>
      <div className="kg-energy kg-energy-radio">
        {Object.entries(energyLabels).map(([energy, label]) => <label key={energy}>
          <input type="radio" name="check-in-energy" value={energy} checked={draft.energy === energy}
            disabled={disabled} onChange={() => update({ energy: energy as CheckIn["energy"] })} />
          <span>{label}</span>
        </label>)}
      </div>
    </fieldset>
    <div className="kg-journal-compose">
      <input type="file" hidden ref={fileInput} accept={CHECK_IN_IMAGE_TYPES.join(",")} multiple onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        void insertImages(files);
      }} />
      <FormatToolbar editor={editor} disabled={disabled} processingImages={processingImages} onChooseImages={() => fileInput.current?.click()} />
      <JournalImages.Provider value={draft.images}>
        <EditorContent editor={editor} className="kg-markdown kg-rich-note" onPasteCapture={event => {
          const files = Array.from(event.clipboardData.files).filter(file => file.type.startsWith("image/"));
          if (!files.length) return;
          event.preventDefault();
          event.stopPropagation();
          void insertImages(files);
        }} />
      </JournalImages.Provider>
    </div>
    {processingImages && <p className="kg-budget" role="status">Đang chuẩn bị ảnh…</p>}
    {imageError && <p role="alert" className="kg-budget over">{imageError}</p>}
    {showError && <p role="alert" className="kg-budget over">{notice || "Không lưu được Check-in."}</p>}
    <div className="kg-log-actions">
      {onDelete && <button type="button" className="kg-secondary kg-danger" disabled={disabled} onClick={onDelete}
        aria-label="Xóa Check-in" title="Xóa Check-in"><Trash2 size={16} aria-hidden="true" /></button>}
      <button type="button" className="kg-quiet kg-journal-cancel" disabled={saving} onClick={onCancel}>Hủy</button>
      <button className="kg-primary" disabled={!canSave} aria-busy={saving}>
        {showSaving ? <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" /> : <NotebookPen size={16} aria-hidden="true" />}
        Lưu
      </button>
    </div>
  </form>;
}

export function FormatToolbar({ editor, disabled, processingImages, onChooseImages }: {
  editor: Editor | null;
  disabled: boolean;
  processingImages?: boolean;
  onChooseImages?: () => void;
}) {
  const [editingLink, setEditingLink] = useState(false);
  const marks = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold"), italic: editor?.isActive("italic"),
      strike: editor?.isActive("strike"), code: editor?.isActive("code"),
      heading2: editor?.isActive("heading", { level: 2 }),
      heading3: editor?.isActive("heading", { level: 3 }),
      bulletList: editor?.isActive("bulletList"), codeBlock: editor?.isActive("codeBlock"),
      orderedList: editor?.isActive("orderedList"), blockquote: editor?.isActive("blockquote"),
      taskList: editor?.isActive("taskList"), link: editor?.isActive("link"),
      canInsertTable: editor?.can().insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
      inTable: editor?.isActive("table"),
      canAddRow: editor?.can().addRowAfter(), canDeleteRow: editor?.can().deleteRow(),
      canAddColumn: editor?.can().addColumnAfter(), canDeleteColumn: editor?.can().deleteColumn(),
      canUndo: editor?.can().undo(), canRedo: editor?.can().redo(),
    }),
  });
  const groups: Array<Array<{
    name: string;
    icon: LucideIcon;
    pressed?: boolean;
    unavailable?: boolean;
    run: () => void;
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
    { name: "Danh sách việc cần làm", icon: ListChecks, pressed: marks?.taskList, run: () => editor?.chain().focus().toggleTaskList().run() },
    { name: "Trích dẫn", icon: Quote, pressed: marks?.blockquote, run: () => editor?.chain().focus().toggleBlockquote().run() },
    { name: "Khối mã", icon: Code2, pressed: marks?.codeBlock, run: () => editor?.chain().focus().toggleCodeBlock().run() },
    { name: "Đường phân cách", icon: SeparatorHorizontal, run: () => editor?.chain().focus().setHorizontalRule().run() },
  ], [
    { name: "Chèn hoặc sửa liên kết", icon: Link2, pressed: marks?.link || editingLink, run: () => setEditingLink(open => !open) },
    { name: "Chèn bảng 3 × 3", icon: Table2, unavailable: !marks?.canInsertTable || marks?.inTable, run: () => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    ...(onChooseImages ? [{ name: "Chèn ảnh", icon: ImagePlus, unavailable: processingImages, run: onChooseImages }] : []),
  ], [
    { name: "Hoàn tác", icon: Undo2, unavailable: !marks?.canUndo, run: () => editor?.chain().focus().undo().run() },
    { name: "Làm lại", icon: Redo2, unavailable: !marks?.canRedo, run: () => editor?.chain().focus().redo().run() },
  ]];
  return <div className="kg-editor-toolbar" role="group" aria-label={onChooseImages ? "Định dạng check-in" : "Định dạng Memory"}>
    <div>{groups.map((tools) => <div key={tools[0].name} className="kg-format-group">
      {tools.map(({ name, icon: Icon, pressed, unavailable, run }) => <button key={name} type="button"
        aria-label={name} aria-pressed={pressed}
        title={name} disabled={disabled || !editor || unavailable}
        onMouseDown={(event) => event.preventDefault()} onClick={run}><Icon size={17} /></button>)}
    </div>)}</div>
    {editingLink && editor && <LinkEditor editor={editor} disabled={disabled} onClose={() => setEditingLink(false)} />}
    {marks?.inTable && editor && <div className="kg-table-actions" role="group" aria-label="Chỉnh bảng">
      {[
        { name: "Thêm hàng dưới", icon: BetweenHorizontalEnd, badge: Plus, enabled: marks.canAddRow, run: () => editor.chain().focus().addRowAfter().run() },
        { name: "Thêm cột bên phải", icon: BetweenVerticalEnd, badge: Plus, enabled: marks.canAddColumn, run: () => editor.chain().focus().addColumnAfter().run() },
        { name: "Xóa hàng", icon: Rows3, badge: Minus, danger: true, enabled: marks.canDeleteRow, run: () => editor.chain().focus().deleteRow().run() },
        { name: "Xóa cột", icon: Columns3, badge: Minus, danger: true, enabled: marks.canDeleteColumn, run: () => editor.chain().focus().deleteColumn().run() },
        { name: "Xóa bảng", icon: Trash2, danger: true, enabled: true, run: () => editor.chain().focus().deleteTable().run() },
      ].map(({ name, icon: Icon, badge: Badge, danger, enabled, run }) => <button key={name} type="button"
        aria-label={name} title={name} data-danger={danger} disabled={disabled || !enabled}
        onMouseDown={event => event.preventDefault()} onClick={run}>
        <Icon size={17} aria-hidden="true" />
        {Badge && <Badge className="kg-table-action-badge" size={10} aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}

function LinkEditor({ editor, disabled, onClose }: { editor: Editor; disabled: boolean; onClose: () => void }) {
  const [href, setHref] = useState<string>(editor.getAttributes("link").href ?? "");
  const [error, setError] = useState(false);
  const hasLink = editor.isActive("link");

  function saveLink() {
    if (disabled) return;
    const address = href.trim();
    const url = URL.canParse(address) ? new URL(address) : null;
    if (!url || !["http:", "https:", "mailto:"].includes(url.protocol)) {
      setError(true);
      return;
    }
    const chain = editor.chain().focus();
    const applied = editor.state.selection.empty && !hasLink
      ? chain.insertContent({ type: "text", text: address, marks: [{ type: "link", attrs: { href: address } }] }).run()
      : chain.extendMarkRange("link").setLink({ href: address }).run();
    if (applied) onClose();
  }

  return <div className="kg-link-editor">
    <input autoFocus aria-label="Địa chỉ liên kết" type="text" inputMode="url" placeholder="https://"
      value={href} disabled={disabled} aria-invalid={error || undefined}
      onChange={event => { setHref(event.target.value); setError(false); }}
      onKeyDown={event => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          saveLink();
        }
      }} />
    <button type="button" disabled={disabled} onClick={saveLink}>Áp dụng</button>
    {hasLink && <button type="button" disabled={disabled} onClick={() => {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      onClose();
    }}>Gỡ liên kết</button>}
    <button type="button" onClick={() => { onClose(); editor.commands.focus(); }}>Đóng</button>
    {error && <p role="alert">Nhập địa chỉ bắt đầu bằng https://, http:// hoặc mailto:</p>}
  </div>;
}
