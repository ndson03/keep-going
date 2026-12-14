"use client";

import { useState } from "react";
import { Braces } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { isPlan, isRecord, PLAN_DAY, todayInVietnam, weekStart, type Plan } from "@/src/lib/study-plan";

type Review = { plan: Plan; added: number; changed: number; removed: number; topics: number };

export function StudyJsonEditor({ plan, disabled, saving, onSave }: {
  plan: Plan;
  disabled: boolean;
  saving: boolean;
  onSave: (plan: Plan) => Promise<boolean>;
}) {
  const [editor, setEditor] = useState<{ text: string; from: string }>();
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review>();

  function openEditor() {
    const from = firstDate();
    const weekTopics = Object.fromEntries(Object.entries(plan.weekTopics ?? {}).filter(([week]) => week >= weekStart(from)));
    setEditor({ from, text: JSON.stringify({ tasks: plan.tasks.filter(task => task.date >= from), weekTopics }, null, 2) });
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
      const original = new Map(plan.tasks.filter(task => task.date >= from).map(task => [task.id, task]));
      const next = new Map(candidate.tasks.filter(task => task.date >= from).map(task => [task.id, task]));
      const topicKeys = new Set([...Object.keys(oldTopics), ...Object.keys(weekTopics)]);
      setReview({
        plan: candidate,
        added: [...next.keys()].filter(id => !original.has(id)).length,
        removed: [...original.keys()].filter(id => !next.has(id)).length,
        changed: [...next.values()].filter(task => {
          const old = original.get(task.id);
          return old && (old.date !== task.date || old.title !== task.title || old.slot !== task.slot
            || old.minutes !== task.minutes || old.done !== task.done);
        }).length,
        topics: [...topicKeys].filter(week => oldTopics[week] !== weekTopics[week]).length,
      });
    } catch (issue) {
      setError(issue instanceof SyntaxError ? "JSON chưa đúng cú pháp." : issue instanceof Error ? issue.message : "Không đọc được lịch.");
    }
  }

  async function apply() {
    if (!review || !editor || disabled) return;
    if (editor.from !== firstDate()) {
      setError("Đã sang ngày mới. Mở lại trình sửa JSON để tải phạm vi mới.");
      setReview(undefined);
      return;
    }
    if (await onSave(review.plan)) setEditor(undefined);
    else setError("Chưa lưu được lịch. Bản JSON vẫn ở đây để bạn sao chép hoặc thử lại.");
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
          <p className="kg-budget">Công việc từ {editor.from} · Slot hợp lệ <code>work</code>, <code>home</code>, <code>english</code>, <code>career</code>.</p>
          <p className="kg-budget">Trong <code>weekTopics</code>, dùng ngày thứ Hai dạng <code>YYYY-MM-DD</code> làm khóa.</p>
          <textarea className="kg-json-input" aria-label="JSON lịch học" spellCheck={false} value={editor.text} readOnly={saving}
            onChange={event => {
              setEditor({ ...editor, text: event.target.value });
              setReview(undefined);
              setError("");
            }} />
          {review && <p role="status" className="kg-budget">
            {review.added} việc thêm · {review.changed} việc sửa · {review.removed} việc xóa · {review.topics} chủ đề tuần đổi
          </p>}
          {error && <p role="alert" className="kg-notice">{error}</p>}
          <div className="kg-confirm-actions">
            <button type="button" className="kg-secondary" onClick={() => setEditor(undefined)} disabled={saving}>Đóng</button>
            {review ? <button type="button" className="kg-primary" onClick={() => void apply()}
              disabled={disabled || !(review.added || review.changed || review.removed || review.topics)}>{saving ? "Đang lưu…" : "Xác nhận lưu"}</button>
              : <button type="button" className="kg-primary" onClick={preview} disabled={disabled}>Xem thay đổi</button>}
          </div>
        </div>}
      </DialogContent>
    </Dialog>
  </>;
}

function firstDate() {
  const today = todayInVietnam();
  return today < PLAN_DAY ? PLAN_DAY : today;
}
