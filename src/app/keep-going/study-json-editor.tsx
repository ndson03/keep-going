"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { ArrowRight, Braces, Check, Minus, Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { isPlan, isRecord, PLAN_DAY, todayInVietnam, weekStart, type Plan } from "@/src/lib/study-plan";

type TaskChange = { kind: "added" | "changed" | "removed"; before?: Plan["tasks"][number]; after?: Plan["tasks"][number] };
type TopicChange = { week: string; before?: string; after?: string };
type Review = { plan: Plan; taskChanges: TaskChange[]; topicChanges: TopicChange[] };
const slotNames = { work: "Công ty", home: "Ở nhà", english: "Tiếng Anh", career: "Ôn tập & ứng tuyển" };
const slotOrder = ["work", "home", "english", "career"];
const sortTasks = <T extends Plan["tasks"][number]>(tasks: T[]) => [...tasks].sort((a, b) =>
  a.date.localeCompare(b.date) || slotOrder.indexOf(a.slot) - slotOrder.indexOf(b.slot)
  || a.title.localeCompare(b.title, "vi"));
const dateLabel = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" });
const displayDate = (date: string) => dateLabel.format(new Date(date + "T00:00:00Z"));

export function StudyJsonEditor({ plan, disabled, saving, onSave }: {
  plan: Plan;
  disabled: boolean;
  saving: boolean;
  onSave: (plan: Plan) => Promise<boolean>;
}) {
  const [editor, setEditor] = useState<{ text: string; from: string }>();
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review>();
  const [showReview, setShowReview] = useState(false);

  function openEditor() {
    const from = firstDate();
    const weekTopics = Object.fromEntries(Object.entries(plan.weekTopics ?? {}).filter(([week]) => week >= weekStart(from)));
    setEditor({ from, text: JSON.stringify({ tasks: sortTasks(plan.tasks.filter(task => task.date >= from)), weekTopics }, null, 2) });
    setReview(undefined);
    setError("");
  }

  function preview() {
    if (!editor) return;
    setError("");
    setReview(undefined);
    try {
      if (firstDate() !== editor.from) throw new Error("Đã sang ngày mới. Mở lại trình sửa JSON để tải phạm vi mới.");
      const parsed: unknown = JSON.parse(editor.text);
      if (!isRecord(parsed) || !Array.isArray(parsed.tasks) || !isRecord(parsed.weekTopics)) {
        throw new Error("JSON cần có mảng tasks và đối tượng weekTopics.");
      }
      const { from } = editor;
      const firstWeek = weekStart(from);
      const oldTopics = plan.weekTopics ?? {};
      const pastTopics = Object.fromEntries(Object.entries(oldTopics).filter(([week]) => week < firstWeek));
      const pastTasks = plan.tasks.filter(task => task.date < from);
      const weekTopics = { ...pastTopics, ...parsed.weekTopics };
      const candidate: unknown = {
        ...plan,
        tasks: [...pastTasks, ...parsed.tasks.map((task: unknown) =>
          isRecord(task) ? {
            id: task.id ?? crypto.randomUUID(), date: task.date, title: task.title,
            slot: task.slot, minutes: task.minutes, done: task.done ?? false,
          } : task)],
        weekTopics,
      };
      if (!isPlan(candidate)) {
        throw new Error("Kiểm tra ngày, tiêu đề, thời lượng, slot, ID trùng và các khóa ngày thứ Hai trong weekTopics.");
      }
      if (candidate.tasks.slice(pastTasks.length).some(task => task.date < from)
        || Object.keys(parsed.weekTopics).some(week => week < firstWeek)) {
        throw new Error("Chỉ có thể sửa công việc từ ngày bắt đầu và chủ đề từ tuần tương ứng.");
      }
      candidate.tasks = sortTasks(candidate.tasks);
      const original = new Map(plan.tasks.filter(task => task.date >= from).map(task => [task.id, task]));
      const next = new Map(candidate.tasks.filter(task => task.date >= from).map(task => [task.id, task]));
      const topicKeys = new Set([...Object.keys(oldTopics), ...Object.keys(weekTopics)]);
      const taskChanges: TaskChange[] = [];
      for (const after of next.values()) {
        const before = original.get(after.id);
        if (!before) {
          taskChanges.push({ kind: "added", after });
        } else if (before.date !== after.date || before.title !== after.title || before.slot !== after.slot
          || before.minutes !== after.minutes || before.done !== after.done) {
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
          <p className="kg-budget">Toàn bộ công việc từ {editor.from} · Slot hợp lệ <code>work</code>, <code>home</code>, <code>english</code>, <code>career</code>.</p>
          <p className="kg-budget">Trong <code>weekTopics</code>, dùng ngày thứ Hai dạng <code>YYYY-MM-DD</code> làm khóa.</p>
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
                      <small>{displayDate(change.before.date)} · {slotNames[change.before.slot]} · {change.before.minutes} phút{change.before.done ? " · Đã xong" : ""}</small>
                    </div>}
                    {change.before && change.after && <ArrowRight size={15} aria-hidden="true" />}
                    {change.after && <div className="kg-json-value added">
                      <strong>{change.after.title}</strong>
                      <small>{displayDate(change.after.date)} · {slotNames[change.after.slot]} · {change.after.minutes} phút{change.after.done ? " · Đã xong" : ""}</small>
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
