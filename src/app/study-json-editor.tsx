"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { ArrowRight, Braces, Check, Minus, Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { isPlan, isRecord, LAST_PLAN_DAY, PLAN_DAY, studySettings, studyTaskTypeCodes, TASK_DESCRIPTION_LIMIT, todayInVietnam, weekStart, type Plan, type Task } from "@/src/lib/study-plan";

type TaskChange = { kind: "added" | "changed" | "removed"; before?: Plan["tasks"][number]; after?: Plan["tasks"][number] };
type TopicChange = { week: string; before?: string; after?: string };
type Review = { plan: Plan; taskChanges: TaskChange[]; topicChanges: TopicChange[] };
const dateLabel = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" });
const displayDate = (date: string) => dateLabel.format(new Date(date + "T00:00:00Z"));

export function StudyJsonEditor({ plan, version, disabled, saving, onSave }: {
  plan: Plan;
  version: number;
  disabled: boolean;
  saving: boolean;
  onSave: (plan: Plan) => Promise<boolean>;
}) {
  const [editor, setEditor] = useState<{ text: string; from: string; version: number }>();
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review>();
  const [showReview, setShowReview] = useState(false);
  const { taskTypes } = studySettings(plan);
  const typeCodes = studyTaskTypeCodes(taskTypes);
  const codeById = new Map(typeCodes.map(type => [type.id, type.code]));
  const idByCode = new Map(typeCodes.flatMap(type => [[type.code, type.id], [type.id, type.id]]));
  const typeOrder = new Map(taskTypes.map((type, index) => [type.id, index]));
  const typeLabel = (task: Task) => taskTypes.find(type => type.id === task.slot)?.name ?? task.slot;
  const sortTasks = (tasks: Task[]) => [...tasks].sort((a, b) => a.date.localeCompare(b.date)
    || (typeOrder.get(a.slot) ?? 0) - (typeOrder.get(b.slot) ?? 0) || a.title.localeCompare(b.title, "vi"));

  function openEditor() {
    const from = firstDate();
    const weekTopics = Object.fromEntries(Object.entries(plan.weekTopics ?? {}).filter(([week]) => week >= weekStart(from) && week <= LAST_PLAN_DAY));
    setEditor({ from, version, text: JSON.stringify({
      tasks: sortTasks(plan.tasks.filter(task => task.date >= from && task.date <= LAST_PLAN_DAY))
        .map(task => ({ ...task, slot: codeById.get(task.slot) ?? task.slot })),
      weekTopics,
    }, null, 2) });
    setReview(undefined);
    setError("");
  }

  function preview() {
    if (!editor) return;
    setError("");
    setReview(undefined);
    try {
      if (firstDate() !== editor.from) throw new Error("Đã sang ngày mới. Mở lại trình sửa JSON để tải phạm vi mới.");
      if (version !== editor.version) throw new Error("Lịch đã đổi. Sao chép chỉnh sửa rồi mở lại trình sửa JSON.");
      const parsed: unknown = JSON.parse(editor.text);
      if (!isRecord(parsed) || !Array.isArray(parsed.tasks) || (parsed.weekTopics !== undefined && !isRecord(parsed.weekTopics))) {
        throw new Error("JSON cần có mảng tasks. Nếu có weekTopics, hãy dùng một đối tượng.");
      }
      const { from } = editor;
      const firstWeek = weekStart(from);
      const oldTopics = plan.weekTopics ?? {};
      const outsideTopics = Object.fromEntries(Object.entries(oldTopics).filter(([week]) => week < firstWeek || week > LAST_PLAN_DAY));
      const outsideTasks = plan.tasks.filter(task => task.date < from || task.date > LAST_PLAN_DAY);
      const original = new Map(plan.tasks.filter(task => task.date >= from && task.date <= LAST_PLAN_DAY).map(task => [task.id, task]));
      const weekTopics = parsed.weekTopics === undefined ? oldTopics : { ...outsideTopics, ...parsed.weekTopics };
      const candidate: unknown = {
        ...plan,
        tasks: [...outsideTasks, ...parsed.tasks.map((task: unknown, index) => {
          if (!isRecord(task)) return task;
          const slot = typeof task.slot === "string" ? idByCode.get(task.slot.trim()) : undefined;
          if (!slot) throw new Error(`Công việc thứ ${index + 1} có mã loại không hợp lệ. Hãy chọn mã trong danh sách loại công việc.`);
          return {
            id: task.id ?? crypto.randomUUID(), date: task.date, title: task.title,
            slot, onRest: task.onRest, minutes: task.minutes, done: task.done ?? false,
            description: task.description === undefined && typeof task.id === "string"
              ? original.get(task.id)?.description : task.description,
          };
        })],
        weekTopics,
      };
      if (!isPlan(candidate)) {
        throw new Error(`Kiểm tra ngày, tiêu đề, thời lượng, slot, ID, weekTopics và description (chuỗi tối đa ${TASK_DESCRIPTION_LIMIT} ký tự).`);
      }
      if (candidate.tasks.slice(outsideTasks.length).some(task => task.date < from || task.date > LAST_PLAN_DAY)
        || Object.keys(parsed.weekTopics ?? {}).some(week => week < firstWeek || week > LAST_PLAN_DAY)) {
        throw new Error(`Công việc phải nằm trong khoảng ${from} đến ${LAST_PLAN_DAY}. Chủ đề dùng các tuần trong khoảng này.`);
      }
      candidate.tasks = sortTasks(candidate.tasks);
      const next = new Map(candidate.tasks.filter(task => task.date >= from && task.date <= LAST_PLAN_DAY).map(task => [task.id, task]));
      const topicKeys = new Set([...Object.keys(oldTopics), ...Object.keys(weekTopics)]);
      const taskChanges: TaskChange[] = [];
      for (const after of next.values()) {
        const before = original.get(after.id);
        if (!before) {
          taskChanges.push({ kind: "added", after });
        } else if (before.date !== after.date || before.title !== after.title || before.slot !== after.slot
          || before.onRest !== after.onRest || before.minutes !== after.minutes || before.done !== after.done || before.description !== after.description) {
          taskChanges.push({ kind: "changed", before, after });
        }
      }
      for (const before of original.values()) {
        if (!next.has(before.id)) taskChanges.push({ kind: "removed", before });
      }
      taskChanges.sort((a, b) => (a.after?.date ?? a.before!.date).localeCompare(b.after?.date ?? b.before!.date));
      const topicChanges = [...topicKeys].filter(week => oldTopics[week] !== weekTopics[week])
        .sort().map(week => ({ week, before: oldTopics[week], after: weekTopics[week] as string | undefined }));
      const nextReview = { plan: candidate, taskChanges, topicChanges };
      setReview(nextReview);
      setShowReview(true);
    } catch (issue) {
      const message = issue instanceof SyntaxError ? "JSON chưa đúng cú pháp." : issue instanceof Error ? issue.message : "Không đọc được lịch.";
      setError(message);
      toast.error(message);
    }
  }

  async function apply() {
    if (!review || !editor || disabled) return;
    if (version !== editor.version) {
      toast.error("Lịch đã đổi. Mở lại trình sửa JSON để tải bản mới.");
      return;
    }
    if (editor.from !== firstDate()) {
      const message = "Đã sang ngày mới. Mở lại trình sửa JSON để tải phạm vi mới.";
      setError(message);
      toast.error(message);
      setReview(undefined);
      return;
    }
    if (await onSave(review.plan)) {
      setShowReview(false);
      setEditor(undefined);
      setReview(undefined);
    }
    else {
      const message = "Chưa lưu được lịch. Bản JSON vẫn ở đây để bạn sao chép hoặc thử lại.";
      setError(message);
      toast.error(message);
    }
  }

  return <>
    <button type="button" className="kg-secondary" onClick={openEditor} disabled={disabled}><Braces size={16} /> Sửa lịch bằng JSON</button>
    <Dialog open={!!editor} onOpenChange={open => { if (!open && !saving) setEditor(undefined); }}>
      <DialogContent className="kg-edit-dialog kg-json-dialog">
        <DialogTitle>Sửa lịch bằng JSON</DialogTitle>
        <DialogDescription className="kg-confirm-description">
          Dán lịch mới hoặc sửa trực tiếp. Giữ ID để cập nhật việc hiện có. Bỏ ID để thêm việc. Xóa một mục khỏi mảng để gỡ việc đó khỏi lịch.
        </DialogDescription>
        {editor && <div className="kg-form">
          <p className="kg-budget">Công việc từ {editor.from} đến {LAST_PLAN_DAY}. Mã loại trong JSON<br />
            {typeCodes.length ? typeCodes.map((type, index) => <span key={type.id}>
              {index > 0 && ", "}<code>{type.code}</code>{type.code !== type.name && ` (${type.name})`}
            </span>) : "Chưa có loại công việc"}.
          </p>
          <p className="kg-budget"><code>weekTopics</code> đặt tên tuần theo ngày thứ Hai (<code>YYYY-MM-DD</code>). Bỏ trường này để giữ tên tuần hiện có.</p>
          <p className="kg-budget"><code>description</code> là nội dung học. Với việc đã có, bỏ trường này để giữ mô tả cũ hoặc nhập <code>""</code> để xóa.</p>
          <textarea className="kg-json-input" aria-label="JSON lịch học" spellCheck={false} value={editor.text} readOnly={saving}
            onChange={event => {
              setEditor({ ...editor, text: event.target.value });
              setReview(undefined);
              setError("");
            }} />
          <div className="kg-confirm-actions">
            <button type="button" className="kg-secondary" onClick={() => setEditor(undefined)} disabled={saving}>Đóng</button>
            <button type="button" className="kg-primary" onClick={() => review ? setShowReview(true) : preview()}
              disabled={disabled || (review ? !(review.taskChanges.length || review.topicChanges.length) : false)}>
              {review ? "Mở chi tiết" : "Xem thay đổi"}
            </button>
          </div>
        </div>}
      </DialogContent>
    </Dialog>
    <Dialog open={showReview && !!review} onOpenChange={open => {
      if (!open && !saving) {
        setShowReview(false);
        setEditor(undefined);
      }
    }}>
      <DialogContent className="kg-edit-dialog kg-json-review-dialog">
        <DialogTitle>Chi tiết thay đổi</DialogTitle>
        <DialogDescription className="kg-confirm-description">
          Kiểm tra các mục dưới đây rồi xác nhận lưu lịch.
        </DialogDescription>
        {review && <>
          <div className="kg-json-summary" role="status">
            <span><Plus size={15} /> {review.taskChanges.filter(change => change.kind === "added").length} thêm</span>
            <span><Pencil size={15} /> {review.taskChanges.filter(change => change.kind === "changed").length} sửa</span>
            <span><Minus size={15} /> {review.taskChanges.filter(change => change.kind === "removed").length} xóa</span>
            <span>{review.topicChanges.length} chủ đề tuần</span>
          </div>
          {!review.taskChanges.length && !review.topicChanges.length
            ? <p className="kg-json-no-changes"><Check size={16} /> Lịch không có thay đổi.</p>
            : <div className="kg-json-change-list">
              {review.topicChanges.map(change => <article className="kg-json-change" key={change.week}>
                <div className="kg-json-change-date">Tuần từ {displayDate(change.week)}</div>
                <div className="kg-json-diff">
                  {change.before && <span className="removed">{change.before}</span>}
                  {change.before && change.after && <ArrowRight size={15} aria-hidden="true" />}
                  {change.after && <span className="added">{change.after}</span>}
                  <small>Chủ đề tuần</small>
                </div>
              </article>)}
              {review.taskChanges.map((change, index) => {
                const task = change.after ?? change.before!;
                return <article className={`kg-json-change ${change.kind}`} key={task.id || `new-${index}`}>
                  <div className="kg-json-change-date">{displayDate(task.date)}</div>
                  <div className="kg-json-diff">
                    {change.before && <div className="kg-json-value removed">
                      <strong>{change.before.title}</strong>
                      <small>{displayDate(change.before.date)} · {typeLabel(change.before)} · {change.before.minutes} phút{change.before.done ? " · Đã xong" : ""}</small>
                      {change.before.description && change.before.description !== change.after?.description &&
                        <p className="kg-json-description">{change.before.description}</p>}
                    </div>}
                    {change.before && change.after && <ArrowRight size={15} aria-hidden="true" />}
                    {change.after && <div className="kg-json-value added">
                      <strong>{change.after.title}</strong>
                      <small>{displayDate(change.after.date)} · {typeLabel(change.after)} · {change.after.minutes} phút{change.after.done ? " · Đã xong" : ""}</small>
                      {change.after.description && change.after.description !== change.before?.description &&
                        <p className="kg-json-description">{change.after.description}</p>}
                    </div>}
                    <span className="kg-json-kind">{change.kind === "added" ? "Thêm" : change.kind === "changed" ? "Sửa" : "Xóa"}</span>
                  </div>
                </article>;
              })}
            </div>}
          <div className="kg-confirm-actions">
            <button type="button" className="kg-secondary" onClick={() => {
              setShowReview(false);
              setEditor(undefined);
            }}>Hủy</button>
            <button type="button" className="kg-primary" disabled={disabled || saving
              || !(review.taskChanges.length || review.topicChanges.length)} onClick={() => void apply()}>
              {saving ? "Đang lưu…" : "Lưu"}
            </button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}

function firstDate() {
  const today = todayInVietnam();
  return today < PLAN_DAY ? PLAN_DAY : today;
}
