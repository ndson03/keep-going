"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight,
  ListChecks, NotebookPen, Pencil, Plus, Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  addDays, checkInDraftKey, checkInsByDate, DEADLINE, isDate, isPlan, PLAN_DAY, SLOTS, START, STUDY_KEY,
  todayInVietnam, weekStart, WEEK_TOPIC_LIMIT, type Plan, type Slot, type Snapshot, type Task,
} from "@/src/lib/study-plan";
import { roadmap } from "@/src/lib/study-roadmap";
import { StudyJournal } from "./study-journal";
import { StudyJsonEditor } from "./study-json-editor";

const SHORT_DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const dayDisplay = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
const dateShort = (date: string) => dayDisplay.format(new Date(date + "T00:00:00Z"));
const timeLabel = (minutes: number) => minutes < 60 ? `${minutes} phút`
  : `${Math.floor(minutes / 60)} giờ${minutes % 60 ? ` ${minutes % 60} phút` : ""}`;
type Draft = Omit<Task, "done">;
type Deletion = { type: "task"; id: string; title: string } | { type: "log"; day: string };

function plannedMinutes(tasks: Task[], date: string, slot: Slot, omitId = "") {
  return tasks.reduce((sum, task) => task.date === date && task.id !== omitId
    && (task.slot === "work") === (slot === "work") ? sum + task.minutes : sum, 0);
}

function nextFit(tasks: Task[], draft: Draft, from: string) {
  if (draft.minutes < 5 || draft.minutes > 120) return;
  for (let i = 0; i < 14; i += 1) {
    const day = addDays(from, i);
    if (plannedMinutes(tasks, day, draft.slot, draft.id) + draft.minutes <= 120) return day;
  }
}

function getAccessKey() {
  const existing = localStorage.getItem(STUDY_KEY);
  if (existing && /^[a-f0-9]{64}$/.test(existing)) return existing;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  localStorage.setItem(STUDY_KEY, token);
  return token;
}

function WeekTopicEditor({ topic, disabled, saving, onSave }: {
  topic: string;
  disabled: boolean;
  saving: boolean;
  onSave: (title: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string>();

  if (draft === undefined) return <div className="kg-topic-heading">
    <h2>{topic}</h2>
    <button type="button" className="kg-icon" disabled={disabled} aria-label="Chỉnh chủ đề tuần"
      title="Chỉnh chủ đề tuần" onClick={() => setDraft(topic)}><Pencil size={15} /></button>
  </div>;

  const title = draft.trim();
  return <form className="kg-topic-form" onSubmit={async (event) => {
    event.preventDefault();
    if (!disabled && title && title !== topic && await onSave(title)) setDraft(undefined);
  }} onKeyDown={(event) => {
    if (event.key === "Escape" && !saving) setDraft(undefined);
  }}>
    <input autoFocus aria-label="Chủ đề tuần" maxLength={WEEK_TOPIC_LIMIT} value={draft}
      readOnly={saving} onChange={(event) => setDraft(event.target.value)} />
    <button className="kg-primary" disabled={disabled || !title || title === topic}>{saving ? "Đang lưu…" : "Lưu"}</button>
    <button type="button" className="kg-secondary" disabled={saving} onClick={() => setDraft(undefined)}>Hủy</button>
  </form>;
}

export function StudyDashboard({ overview = false }: { overview?: boolean }) {
  const [today, setToday] = useState(PLAN_DAY);
  const [date, setDate] = useState(PLAN_DAY);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [showOverdue, setShowOverdue] = useState(false);
  const [deletion, setDeletion] = useState<Deletion>();
  const [deleteFailed, setDeleteFailed] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setNotice("");
    try {
      const response = await fetch("/api/study-plan", { cache: "no-store", headers: { "x-study-key": getAccessKey() } });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (!isPlan(body.data) || !Number.isSafeInteger(body.version)) throw new Error("Lộ trình lưu trên máy chủ không hợp lệ.");
      setSnapshot(body);
      setConflict(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Không tải được lộ trình.");
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const current = todayInVietnam();
    setToday(current);
    const chosen = new URLSearchParams(window.location.search).get("day");
    setDate(isDate(chosen) && chosen >= PLAN_DAY ? chosen : current < PLAN_DAY ? PLAN_DAY : current);
    const refreshDate = () => setToday(todayInVietnam());
    const timer = window.setInterval(refreshDate, 60_000);
    void load();
    return () => window.clearInterval(timer);
  }, [load]);

  async function save(data: Plan, message: string) {
    if (!snapshot || busy.current || conflict) return false;
    busy.current = true;
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/study-plan", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-study-key": getAccessKey() },
        body: JSON.stringify({ data, version: snapshot.version }),
      });
      const body = await response.json();
      if (response.status === 409) setConflict(true);
      if (!response.ok) throw new Error(body.error);
      setSnapshot({ data, version: body.version });
      setNotice(message);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Không lưu được thay đổi.");
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const tasks = snapshot?.data.tasks ?? [];
  const checkIns = snapshot ? checkInsByDate(snapshot.data) : {};
  const selectedCheckIn = checkIns[date];
  const dayTasks = tasks.filter((task) => task.date === date).sort((a, b) => Object.keys(SLOTS).indexOf(a.slot) - Object.keys(SLOTS).indexOf(b.slot));
  const doneToday = dayTasks.filter((task) => task.done).length;
  const firstEditable = today > PLAN_DAY ? today : PLAN_DAY;
  const canSchedule = date >= firstEditable;
  const week = weekStart(date);
  const endOfWeek = addDays(week, 6);
  const dates = Array.from({ length: 7 }, (_, index) => ({ day: addDays(week, index), index }))
    .filter(({ day }) => day >= PLAN_DAY);
  const weekIndex = Math.round((+new Date(week) - +new Date(weekStart(START))) / 604800000);
  const topic = date === PLAN_DAY ? "Lên kế hoạch học" :
    snapshot?.data.weekTopics?.[week] ?? roadmap[weekIndex]?.[0]
      ?? (date > DEADLINE ? "Tiếp tục hành trình" : "Chuẩn bị khởi động");
  const completed = tasks.filter((task) => task.done).length;
  const past = tasks.filter((task) => !task.done && task.date < today).sort((a, b) => a.date.localeCompare(b.date));
  const thisWeek = tasks.filter((task) => task.date >= week && task.date <= endOfWeek);
  const weekDone = thisWeek.filter((task) => task.done).length;
  const progress = tasks.length ? Math.round(completed / tasks.length * 100) : 0;
  const locked = loading || saving || conflict || !snapshot;
  const workMinutes = plannedMinutes(dayTasks, date, "work");
  const homeMinutes = plannedMinutes(dayTasks, date, "home");
  const draftValidDate = !!draft && isDate(draft.date) && draft.date >= firstEditable;
  const draftTotal = draft && draftValidDate ? plannedMinutes(tasks, draft.date, draft.slot, draft.id) + draft.minutes : 0;
  const suggestedDate = draft && draftTotal > 120 && draftValidDate
    ? nextFit(tasks, draft, addDays(draft.date, 1)) : undefined;

  function chooseDate(next: string) {
    if (isDate(next)) setDate(next < PLAN_DAY ? PLAN_DAY : next);
  }

  async function saveTask(event: FormEvent) {
    event.preventDefault();
    const currentDay = todayInVietnam();
    if (!draft || !snapshot || !draft.title.trim() || !isDate(draft.date)
      || draft.date < (currentDay > PLAN_DAY ? currentDay : PLAN_DAY)) return;
    const current = tasks.find((task) => task.id === draft.id);
    const task = { ...draft, title: draft.title.trim(), id: draft.id || crypto.randomUUID(), done: current?.done ?? false };
    const next = current ? tasks.map((item) => item.id === task.id ? task : item) : [...tasks, task];
    if (await save({ ...snapshot.data, tasks: next }, "Đã lưu công việc.")) {
      setDate(task.date);
      setDraft(undefined);
    }
  }

  function requestDelete(target: Deletion) {
    setDeleteFailed(false);
    setDeletion(target);
  }

  async function confirmDelete() {
    if (!deletion || !snapshot || locked) return;
    setDeleteFailed(false);
    if (deletion.type === "task") {
      const next = tasks.filter((task) => task.id !== deletion.id);
      if (!await save({ ...snapshot.data, tasks: next }, "Đã xóa công việc.")) {
        setDeleteFailed(true);
        return;
      }
      if (draft?.id === deletion.id) setDraft(undefined);
    } else {
      if (deletion.day !== todayInVietnam()) {
        setDeletion(undefined);
        setNotice("Chỉ có thể chỉnh check-in của hôm nay.");
        return;
      }
      const logs = { ...checkIns };
      delete logs[deletion.day];
      if (!await save({ ...snapshot.data, logs, dailyLog: null }, "Đã xóa check-in.")) {
        setDeleteFailed(true);
        return;
      }
      try { sessionStorage.removeItem(checkInDraftKey(deletion.day)); } catch { /* Storage can be unavailable. */ }
    }
    setDeletion(undefined);
  }

  if (overview) {
    const byDay = new Map<string, Task[]>();
    for (const task of tasks) {
      const group = byDay.get(task.date) ?? [];
      group.push(task);
      byDay.set(task.date, group);
    }
    const last = [...byDay.keys(), DEADLINE].sort().pop()!;
    const weeks: string[] = [];
    for (let start = weekStart(PLAN_DAY); start <= last; start = addDays(start, 7)) weeks.push(start);
    return <main className="kg"><div className="kg-body kg-stack">
      <section className="kg-hero kg-overview-hero" aria-labelledby="kg-overview-title">
        <div>
          <a className="kg-overview-back" href="/keep-going"><ChevronLeft size={16} /> Lịch theo ngày</a>
          <h1 id="kg-overview-title">Tổng quan lộ trình</h1>
          <p>{dateShort(PLAN_DAY)} – {dateShort(last)} · {weeks.length} tuần</p>
          {snapshot && <div className="kg-hero-actions">
            <StudyJsonEditor plan={snapshot.data} disabled={locked} saving={saving}
              onSave={data => save(data, "Đã lưu lịch từ JSON.")} />
          </div>}
        </div>
        {snapshot && <div className="kg-overview-total">
          <strong>{completed}<small> / {tasks.length}</small></strong>
          <span>Việc đã xong</span>
          <progress value={completed} max={tasks.length || 1} aria-label="Tiến độ toàn lộ trình" />
        </div>}
      </section>
      {loading && <p className="kg-loading" role="status">Đang tải lịch…</p>}
      {notice && <div className="kg-notice" role="status">{notice} <button className="kg-quiet" onClick={load}>Tải lại</button></div>}
      {snapshot && <div className="kg-overview-weeks">{weeks.map((start, index) => {
        const end = addDays(start, 6);
        const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter(day => day >= PLAN_DAY && day <= last);
        const items = days.flatMap(day => byDay.get(day) ?? []);
        const done = items.filter(task => task.done).length;
        const isCurrentWeek = today >= start && today <= end;
        return <details className="kg-overview" key={start} open={isCurrentWeek}>
          <summary>
            <div className="kg-overview-topic">
              <small>Tuần {index + 1} · {dateShort(days[0])} – {dateShort(days[days.length - 1])}{isCurrentWeek && " · Tuần này"}</small>
              <strong>{snapshot.data.weekTopics?.[start] ?? roadmap[index]?.[0] ?? "Tiếp tục hành trình"}</strong>
            </div>
            <div className="kg-overview-progress">
              <span>{done}/{items.length} việc đã xong</span>
              <progress value={done} max={items.length || 1} aria-label={`Tiến độ tuần ${index + 1}`} />
            </div>
            <ChevronRight className="kg-overview-chevron" size={17} aria-hidden="true" />
          </summary>
          <div className="kg-overview-days">{days.map(day => {
            const entries = byDay.get(day) ?? [];
            return <section className="kg-overview-day" key={day}>
              <a href={`/keep-going?day=${day}`} aria-current={day === today ? "date" : undefined}>
                <span>{dateShort(day)}{day === today && " · Hôm nay"}</span><ArrowUpRight size={15} aria-hidden="true" />
              </a>
              {entries.length ? <ul>{entries.map(task => <li className={task.done ? "done" : undefined} key={task.id}>
                <span>{task.title}</span><small>{SLOTS[task.slot]} · {timeLabel(task.minutes)}{task.done && " · Đã xong"}</small>
              </li>)}</ul> : <p>Chưa có việc</p>}
            </section>;
          })}</div>
        </details>;
      })}</div>}
    </div></main>;
  }

  return (
    <main className="kg">
      <div className="kg-body kg-stack">
        <section className="kg-hero" aria-labelledby="kg-title">
          <div>
            <div className="kg-eyebrow"><span /> 15/12/2026 – 31/03/2027</div>
            <h1 id="kg-title">Keep Going<span>.</span></h1>
            <p>React / Next.js → Java Spring Boot & Ops</p>
            <div className="kg-hero-actions">
              <button className="kg-primary" onClick={() => chooseDate(today)}>Về hôm nay <ArrowRight size={16} /></button>
              <a className="kg-secondary" href="/keep-going/overview">Tổng quan lộ trình</a>
            </div>
          </div>
          <div className="kg-orbit" style={{ "--kg-progress": `${progress}%` } as React.CSSProperties} aria-label={`Tiến độ tổng: ${progress}%`}>
            <div><strong>{progress}%</strong><span>TIẾN ĐỘ TỔNG</span></div>
          </div>
        </section>

        {notice && <div className="kg-notice" role="status">{notice} {(conflict || !snapshot) && <button className="kg-quiet" onClick={load} disabled={loading}>Tải lại</button>}</div>}
        {loading && !snapshot && <p className="kg-loading" role="status">Đang tải lộ trình…</p>}

        {snapshot && <>
          <div className="kg-stats">
            <div><ListChecks /><span>Việc đã xong<strong>{completed}<small> / {tasks.length}</small></strong></span></div>
            <div><CalendarDays /><span>Trong tuần đang xem<strong>{weekDone}<small> / {thisWeek.length}</small></strong></span></div>
            <div><NotebookPen /><span>Check-in {date === today ? "hôm nay" : dateShort(date)}<strong>{date > today ? "Chưa đến ngày" : selectedCheckIn ? "Đã ghi" : date < today ? "Không có" : "Chưa ghi"}</strong></span></div>
          </div>

          <div className="kg-grid">
            <div className="kg-stack">
              <section className="kg-panel kg-schedule">
                <div className="kg-section-head kg-schedule-head">
                  <div className="kg-topic">
                    <div className="kg-label">LỊCH HỌC</div>
                    {date === PLAN_DAY ? <h2>{topic}</h2> : <WeekTopicEditor key={week} topic={topic}
                      disabled={locked} saving={saving}
                      onSave={(title) => save({
                        ...snapshot.data,
                        weekTopics: { ...snapshot.data.weekTopics, [week]: title },
                      }, "Đã lưu chủ đề tuần.")} />}
                  </div>
                  <div className="kg-week-nav">
                    <button className="kg-icon" aria-label="Tuần trước" disabled={week <= weekStart(PLAN_DAY)} onClick={() => chooseDate(addDays(week, -7))}><ChevronLeft size={17} /></button>
                    <span>{dateShort(dates[0].day)} – {dateShort(endOfWeek)}</span>
                    <button className="kg-icon" aria-label="Tuần sau" onClick={() => chooseDate(addDays(week, 7))}><ChevronRight size={17} /></button>
                  </div>
                </div>
                <div className="kg-days" aria-label="Các ngày trong tuần">
                  {dates.map(({ day, index }) => {
                    const entries = thisWeek.filter((task) => task.date === day);
                    return <button key={day} type="button" aria-pressed={date === day} aria-label={`${SHORT_DAYS[index]} ${dateShort(day)}${day === today ? ", hôm nay" : ""}`}
                      className={date === day ? "kg-day active" : "kg-day"} aria-current={day === today ? "date" : undefined} onClick={() => setDate(day)}>
                      <span>{SHORT_DAYS[index]}</span><strong>{day.slice(-2)}</strong>
                      <i className={entries.length && entries.every((task) => task.done) ? "complete" : entries.length ? "planned" : ""} />
                    </button>;
                  })}
                </div>
                <div className="kg-task-head">
                  <div><h3>{date === today ? "Hôm nay" : dateShort(date)}</h3><span>{doneToday}/{dayTasks.length} việc đã xong</span></div>
                  {canSchedule && <button className="kg-secondary" disabled={locked} onClick={() => {
                    const slot = homeMinutes >= 120 && workMinutes < 120 ? "work" : "home";
                    const remaining = 120 - (slot === "work" ? workMinutes : homeMinutes);
                    setDraft({ id: "", date, title: "", slot, minutes: remaining >= 5 ? Math.min(30, remaining) : 15 });
                  }}><Plus size={16} /> Thêm việc</button>}
                </div>
                {canSchedule && <div className="kg-time"><span data-over={workMinutes > 120}>Công ty <strong>{timeLabel(workMinutes)} / 2 giờ</strong></span>
                  <span data-over={homeMinutes > 120}>Ở nhà <strong>{timeLabel(homeMinutes)} / 2 giờ</strong></span></div>}
                <div className="kg-tasks">
                  {!dayTasks.length && <p className="kg-empty">{canSchedule ? "Ngày này chưa có công việc." : "Không có công việc trong ngày này."}</p>}
                  {dayTasks.map((task) => (
                    <div key={task.id} className={task.done ? "kg-task done" : "kg-task"}>
                      <label><input type="checkbox" checked={task.done} disabled={locked || !canSchedule}
                        onChange={(event) => void save({ ...snapshot.data, tasks: tasks.map((item) =>
                          item.id === task.id ? { ...item, done: event.target.checked } : item) }, event.target.checked ? "Đã đánh dấu hoàn thành." : "Đã mở lại công việc.")} />
                        <span><strong>{task.title}</strong><small>{SLOTS[task.slot]} · {task.minutes} phút</small></span></label>
                      {(canSchedule || !task.done) && <button type="button" className="kg-icon" aria-label={`${canSchedule ? "Chỉnh" : "Dời"} ${task.title}`} disabled={locked}
                        onClick={() => setDraft({ ...task, date: canSchedule ? task.date : firstEditable })}><Pencil size={16} /></button>}
                    </div>
                  ))}
                </div>
                <div className="kg-schedule-footer">
                  <label>Đi tới ngày <input type="date" min={PLAN_DAY} value={date} onChange={(event) => chooseDate(event.target.value)} /></label>
                  {past.length > 0 && <button type="button" className="kg-quiet" onClick={() => setShowOverdue(!showOverdue)}
                    aria-expanded={showOverdue}>Việc chưa xong từ ngày trước ({past.length}) <ChevronRight size={14} /></button>}
                </div>
                {showOverdue && past.length > 0 && <div className="kg-overdue-list">
                  {past.map((task) => <div className="kg-task" key={task.id}>
                    <div><strong>{task.title}</strong><small>{dateShort(task.date)} · {SLOTS[task.slot]} · {timeLabel(task.minutes)}</small></div>
                    <button type="button" className="kg-secondary" disabled={locked} onClick={() => {
                      setDraft({ ...task, date: nextFit(tasks, task, firstEditable) ?? firstEditable });
                    }}>Dời lịch <ArrowUpRight size={14} /></button>
                  </div>)}
                </div>}
              </section>
            </div>
            <StudyJournal key={`${date}-${!!selectedCheckIn}`} day={date} today={today} value={selectedCheckIn} disabled={locked} saving={saving} notice={notice}
              onDelete={(day) => requestDelete({ type: "log", day })}
              onSave={(day, log) => save({ ...snapshot.data, logs: { ...checkIns, [day]: log }, dailyLog: null }, "Đã lưu check-in.")} />
          </div>
        </>}
      </div>
      <Dialog open={!!draft} onOpenChange={(open) => { if (!open && !saving) setDraft(undefined); }}>
        <DialogContent className="kg-edit-dialog">
          <DialogTitle>{draft?.id ? "Chỉnh công việc" : "Thêm công việc"}</DialogTitle>
          {draft && <form className="kg-form kg-edit" onSubmit={saveTask}>
            <label>Công việc<input autoFocus required maxLength={320} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
            <div className="kg-edit-fields">
              <label>Ngày học<input type="date" required min={firstEditable} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
              <label>Nhóm<select value={draft.slot} onChange={(event) => setDraft({ ...draft, slot: event.target.value as Slot })}>
                {Object.entries(SLOTS).map(([slot, label]) => <option key={slot} value={slot}>{label}</option>)}
              </select></label>
            </div>
            <div className="kg-energy" role="group" aria-label="Đổi ngày nhanh">
              {[{ day: today, label: "Hôm nay" }, { day: addDays(today, 1), label: "Ngày mai" }]
                .filter(({ day }) => day >= firstEditable).map(({ day, label }) =>
                  <button key={day} type="button" className="kg-secondary" aria-pressed={day === draft.date}
                    onClick={() => setDraft({ ...draft, date: day })}>{label}</button>)}
              {suggestedDate && <button type="button" className="kg-secondary" onClick={() => setDraft({ ...draft, date: suggestedDate })}>
                Còn chỗ ngày {dateShort(suggestedDate)}
              </button>}
            </div>
            <label>Thời lượng (phút)<input type="number" required min={5} max={240} value={draft.minutes || ""} onChange={(event) => setDraft({ ...draft, minutes: Number(event.target.value) })} /></label>
            <div className="kg-energy" role="group" aria-label="Thời lượng nhanh">{[15, 30, 60, 120].map((minutes) =>
              <button key={minutes} type="button" className="kg-secondary" aria-pressed={draft.minutes === minutes}
                onClick={() => setDraft({ ...draft, minutes })}>{minutes} phút</button>)}</div>
            {draftValidDate && <p className={draftTotal > 120 ? "kg-budget over" : "kg-budget"}>{draft.slot === "work" ? "Ở công ty" : "Ở nhà"} ngày {dateShort(draft.date)}: {timeLabel(draftTotal)} / 2 giờ.
              {draftTotal > 120 ? ` Vượt ${timeLabel(draftTotal - 120)}.` : ""}</p>}
            {notice && <p role="status">{notice}</p>}
            {conflict && <button type="button" className="kg-secondary" onClick={async () => { setDraft(undefined); await load(); }}>Tải phiên bản mới</button>}
            <div className="kg-edit-actions">
              {draft.id && <button type="button" className="kg-secondary" disabled={locked}
                onClick={() => requestDelete({ type: "task", id: draft.id, title: tasks.find((task) => task.id === draft.id)?.title ?? draft.title })}>
                <Trash2 size={16} /> Xóa
              </button>}
              <button className="kg-primary" disabled={locked || !draft.title.trim() || !isDate(draft.date) || draft.date < firstEditable}>{saving ? "Đang lưu…" : "Lưu công việc"}</button>
            </div>
          </form>}
        </DialogContent>
      </Dialog>
      <Dialog open={!!deletion} onOpenChange={(open) => { if (!open && !saving) setDeletion(undefined); }}>
        <DialogContent className="kg-confirm-dialog">
          <DialogTitle>{deletion?.type === "log" ? "Xóa check-in?" : "Xóa công việc?"}</DialogTitle>
          <DialogDescription className="kg-confirm-description">
            {deletion?.type === "task" ? deletion.title : deletion ? `Check-in ngày ${dateShort(deletion.day)}` : ""}
          </DialogDescription>
          {deleteFailed && <p role="alert" className="kg-notice">{notice}</p>}
          <div className="kg-confirm-actions">
            <button type="button" autoFocus className="kg-secondary" disabled={saving} onClick={() => setDeletion(undefined)}>Hủy</button>
            <button type="button" className="kg-primary" disabled={locked} onClick={() => void confirmDelete()}>
              <Trash2 size={16} /> {saving ? "Đang xóa…" : "Xóa"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
