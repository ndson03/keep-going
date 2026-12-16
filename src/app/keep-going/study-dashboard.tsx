"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  ArrowLeftRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Gift,
  ListTree, LoaderCircle, NotebookPen, Pencil, Plus, Snowflake, Trash2, TreePine,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createStudyChanges } from "@/src/lib/study-changes";
import {
  addDays, canEditCheckIn, checkInsByDate, earliestTaskDate, isDate, isPlan, LAST_PLAN_DAY, normalizeStudyKey, PLAN_DAY, SLOTS, START, STUDY_KEY, STUDY_KEY_ERROR,
  TASK_DESCRIPTION_LIMIT, todayInVietnam, weekStart, WEEK_TOPIC_LIMIT, type Plan, type Slot, type Snapshot, type Task,
} from "@/src/lib/study-plan";
import { roadmap } from "@/src/lib/study-roadmap";
import { StudyJournal, type JournalView } from "./study-journal";
import { StudyJsonEditor } from "./study-json-editor";

const SHORT_DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const dayDisplay = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
const dateShort = (date: string) => dayDisplay.format(new Date(date + "T00:00:00Z"));
const fullDateDisplay = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
const dateFull = (date: string) => fullDateDisplay.format(new Date(date + "T00:00:00Z"));
const calendarDay = (day: string) => day < PLAN_DAY ? PLAN_DAY : day > LAST_PLAN_DAY ? LAST_PLAN_DAY : day;
const timeLabel = (minutes: number) => minutes < 60 ? `${minutes} phút`
  : `${Math.floor(minutes / 60)} giờ${minutes % 60 ? ` ${minutes % 60} phút` : ""}`;
type Draft = Omit<Task, "done">;
type Deletion = { type: "task"; id: string; title: string } | { type: "log"; day: string };

function TaskDescription({ task }: { task: Task }) {
  if (!task.description?.trim()) return null;
  return <details className="kg-task-description">
    <summary aria-label={`Nội dung học cho ${task.title}`}>Nội dung học</summary>
    <p>{task.description}</p>
  </details>;
}

function plannedMinutes(tasks: Task[], date: string, slot: Slot, omitId = "") {
  return tasks.reduce((sum, task) => task.date === date && task.id !== omitId
    && (task.slot === "work") === (slot === "work") ? sum + task.minutes : sum, 0);
}

function nextFit(tasks: Task[], draft: Draft, from: string) {
  if (draft.minutes < 5 || draft.minutes > 120) return;
  for (let i = 0; i < 14; i += 1) {
    const day = addDays(from, i);
    if (day > LAST_PLAN_DAY) return;
    if (plannedMinutes(tasks, day, draft.slot, draft.id) + draft.minutes <= 120) return day;
  }
}

function rememberedKey() {
  try {
    return localStorage.getItem(STUDY_KEY) ?? "";
  } catch {
    return "";
  }
}

function rememberKey(key: string) {
  try {
    if (key) localStorage.setItem(STUDY_KEY, key);
    else localStorage.removeItem(STUDY_KEY);
  } catch { /* The current page can still use the key. */ }
}

function ChristmasDecoration() {
  return <div className="kg-christmas-decoration" aria-hidden="true">
    <div className="kg-christmas-lights">
      {Array.from({ length: 12 }, (_, index) => <span key={index} />)}
    </div>
    <div className="kg-christmas-snow">
      <Snowflake size={19} />
      <Snowflake size={12} />
      <Snowflake size={24} />
      <Snowflake size={15} />
      <Snowflake size={11} />
      <Snowflake size={17} />
      <Snowflake size={10} />
      <Snowflake size={14} />
    </div>
  </div>;
}

function ChristmasArtwork() {
  return <div className="kg-christmas-artwork" aria-hidden="true">
    <TreePine strokeWidth={0.75} />
    <Gift strokeWidth={0.9} />
  </div>;
}

function StudyLoading({ overview }: { overview: boolean }) {
  return <main className="kg" aria-busy="true">
    <div className="kg-body kg-stack">
      <span className="sr-only" role="status">Đang tải lịch học</span>
      <div className={`kg-hero ${overview ? "kg-overview-hero" : "kg-christmas"}`} aria-hidden="true">
        {!overview && <ChristmasDecoration />}
        <div className="kg-hero-content">
          <div className="kg-hero-copy">
            <h1><span className="kg-skeleton">{overview ? "Tổng quan lộ trình" : "Keep Going."}</span></h1>
            <p><span className="kg-skeleton">{overview ? "14/12 – 31/03 · 16 tuần" : "React / Next.js → Java Spring Boot & Ops"}</span></p>
            <p className="kg-header-key"><span className="kg-skeleton">Mã lịch</span> <code className="kg-skeleton">ma-lich</code></p>
          </div>
          <div className="kg-hero-actions">
            {(overview ? ["Lịch theo ngày", "Sửa lịch bằng JSON", "Đổi lịch"]
              : ["Về hôm nay", "Tổng quan lộ trình", "Đổi lịch"]).map(label =>
              <span className="kg-secondary kg-skeleton" key={label}><CalendarDays size={16} /> {label}</span>)}
          </div>
        </div>
        {overview ? <div className="kg-overview-total">
          <strong><span className="kg-skeleton">00 / 000</span></strong>
          <span className="kg-skeleton">Việc đã xong</span>
          <progress value={0} max={1} />
        </div> : <ChristmasArtwork />}
      </div>
      {overview ? <div className="kg-overview-weeks" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => <details className="kg-overview" key={index}>
          <summary tabIndex={-1} className="kg-skeleton-summary">
            <div className="kg-overview-topic">
              <small><span className="kg-skeleton">Tuần 00 · 00/00 – 00/00</span></small>
              <strong><span className="kg-skeleton">Chủ đề tuần</span></strong>
            </div>
            <div className="kg-overview-progress">
              <span><span className="kg-skeleton">00/00 việc đã xong</span></span>
              <progress value={0} max={1} />
            </div>
            <ChevronRight className="kg-overview-chevron kg-skeleton" size={17} />
          </summary>
        </details>)}
      </div> : <>
        <div className="kg-grid" aria-hidden="true">
          <div className="kg-panel kg-schedule">
            <div className="kg-section-head kg-schedule-head">
              <div className="kg-topic">
                <div className="kg-label"><span className="kg-skeleton">LỊCH HỌC</span></div>
                <div className="kg-topic-heading"><h2><span className="kg-skeleton">Chủ đề tuần</span></h2><span className="kg-icon kg-skeleton" /></div>
              </div>
              <div className="kg-week-nav">
                <span className="kg-icon kg-skeleton" /><span className="kg-skeleton">00/00 – 00/00</span><span className="kg-icon kg-skeleton" />
              </div>
            </div>
            <div className="kg-days">
              {SHORT_DAYS.map(day => <div className="kg-day kg-skeleton" key={day}><span>{day}</span><strong>00</strong><i /></div>)}
            </div>
            <div className="kg-task-head">
              <div><h3><span className="kg-skeleton">Hôm nay</span></h3><span className="kg-skeleton">00/00 việc đã xong</span></div>
              <span className="kg-secondary kg-skeleton"><Plus size={16} /> Thêm việc</span>
            </div>
            <div className="kg-time">
              <span className="kg-skeleton">Công ty <strong>00 phút / 2 giờ</strong></span>
              <span className="kg-skeleton">Ở nhà <strong>00 phút / 2 giờ</strong></span>
            </div>
            <div className="kg-tasks">
              <div className="kg-task"><strong className="kg-skeleton">Tên công việc trong lịch</strong><span className="kg-icon kg-skeleton" /></div>
            </div>
          </div>
          <div className="kg-panel kg-journal">
            <div className="kg-section-head">
              <div><h2><span className="kg-skeleton">Check-in</span></h2><p className="kg-journal-date"><span className="kg-skeleton">Ngày đang xem</span></p></div>
              <span className="kg-secondary kg-skeleton"><Pencil size={15} /> Check-in</span>
            </div>
            <p><span className="kg-skeleton">Nội dung Check-in trong ngày</span></p>
          </div>
        </div>
      </>}
    </div>
  </main>;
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
  const [accessKey, setAccessKey] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [switching, setSwitching] = useState(false);
  const [accessMode, setAccessMode] = useState<"open" | "create">("open");
  const [today, setToday] = useState(PLAN_DAY);
  const [date, setDate] = useState(PLAN_DAY);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(true);
  const [initializing, setInitializing] = useState(true);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [showOverdue, setShowOverdue] = useState(false);
  const [journalView, setJournalView] = useState<JournalView>("compact");
  const journalExpanded = journalView !== "compact";
  const journalEditing = journalView === "edit";
  const [deletion, setDeletion] = useState<Deletion>();
  const [deleteFailed, setDeleteFailed] = useState(false);
  const busy = useRef(false);

  const requestPlan = useCallback(async (input: string, create = false) => {
    if (busy.current) return;
    const key = normalizeStudyKey(input);
    if (!key) {
      toast.error(STUDY_KEY_ERROR);
      setLoading(false);
      setInitializing(false);
      return;
    }
    busy.current = true;
    setLoading(true);
    setNotice("");
    try {
      const headers = { "x-study-key": key, "Content-Type": "application/json" };
      const response = await fetch("/api/study-plan", create
        ? { method: "POST", headers, body: JSON.stringify({ template: "blank" }) }
        : { cache: "no-store", headers });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (!isPlan(body.data) || !Number.isSafeInteger(body.version)) throw new Error("Lộ trình lưu trên máy chủ không hợp lệ.");
      rememberKey(key);
      setAccessKey(key);
      setSnapshot(body);
      setSwitching(false);
      setDraft(undefined);
      setDeletion(undefined);
      setShowOverdue(false);
      setJournalView("compact");
      setConflict(false);
    } catch (error) {
      setNoticeIsError(true);
      toast.error(error instanceof Error ? error.message : "Không tải được lộ trình.");
    } finally {
      busy.current = false;
      setLoading(false);
      setInitializing(false);
    }
  }, []);

  useEffect(() => {
    const current = todayInVietnam();
    setToday(current);
    const chosen = new URLSearchParams(window.location.search).get("day");
    setDate(calendarDay(isDate(chosen) ? chosen : current));
    const refreshDate = () => setToday(todayInVietnam());
    const timer = window.setInterval(refreshDate, 60_000);
    const savedKey = rememberedKey();
    if (savedKey) {
      setKeyInput(savedKey);
      void requestPlan(savedKey);
    } else {
      setLoading(false);
      setInitializing(false);
    }
    return () => window.clearInterval(timer);
  }, [requestPlan]);

  function load() {
    return requestPlan(accessKey);
  }

  const syncLatestPlan = useCallback(async () => {
    if (!accessKey || busy.current || document.visibilityState !== "visible") return;
    try {
      const response = await fetch("/api/study-plan", {
        cache: "no-store",
        headers: { "x-study-key": accessKey },
      });
      const body = await response.json();
      if (!response.ok || !isPlan(body.data) || !Number.isSafeInteger(body.version)) return;
      setSnapshot(current => !current || body.version > current.version ? body : current);
      setConflict(false);
    } catch {
      // Keep the current plan visible if a background refresh cannot reach the server.
    }
  }, [accessKey]);

  useEffect(() => {
    if (!accessKey) return;
    const onVisible = () => { void syncLatestPlan(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [accessKey, syncLatestPlan]);

  function openSwitcher(open: boolean) {
    if (busy.current) return;
    setNotice("");
    if (open) {
      setAccessMode("open");
      setKeyInput("");
    }
    setSwitching(open);
  }

  async function save(data: Plan, message: string) {
    if (!snapshot || busy.current || conflict) return false;
    busy.current = true;
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/study-plan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-study-key": accessKey },
        body: JSON.stringify({ changes: createStudyChanges(snapshot.data, data), version: snapshot.version }),
      });
      const body = await response.json();
      if (response.status === 409) setConflict(true);
      if (!response.ok) throw new Error(body.error);
      if (!isPlan(body.data) || !Number.isSafeInteger(body.version)) {
        throw new Error("Máy chủ trả về dữ liệu lịch không hợp lệ.");
      }
      setSnapshot({ data: body.data, version: body.version });
      setNoticeIsError(false);
      setNotice("");
      if (message) toast.success(message, { duration: 3500 });
      return true;
    } catch (error) {
      setNoticeIsError(true);
      toast.error(error instanceof Error ? error.message : "Không lưu được thay đổi.");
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
  const upcomingDate = today > PLAN_DAY ? today : PLAN_DAY;
  const canReschedule = upcomingDate <= LAST_PLAN_DAY;
  const draftMinDate = earliestTaskDate(today);
  const canSchedule = date >= draftMinDate;
  const week = weekStart(date);
  const endOfWeek = addDays(week, 6);
  const dates = Array.from({ length: 7 }, (_, index) => ({ day: addDays(week, index), index }))
    .filter(({ day }) => day >= PLAN_DAY && day <= LAST_PLAN_DAY);
  const weekIndex = Math.round((+new Date(week) - +new Date(weekStart(START))) / 604800000);
  const hasRoadmap = snapshot?.data.template !== "blank";
  const topic = date === PLAN_DAY ? "Lên kế hoạch học" :
    snapshot?.data.weekTopics?.[week]
      ?? (hasRoadmap ? roadmap[weekIndex]?.[0] ?? "Tiếp tục hành trình" : "Chủ đề tuần");
  const past = tasks.filter((task) => !task.done && task.date < today).sort((a, b) => a.date.localeCompare(b.date));
  const thisWeek = tasks.filter((task) => task.date >= week && task.date <= endOfWeek);
  const weekDone = thisWeek.filter((task) => task.done).length;
  const locked = loading || saving || conflict || !snapshot;
  const scheduleLocked = locked || journalEditing;
  const workMinutes = plannedMinutes(dayTasks, date, "work");
  const homeMinutes = plannedMinutes(dayTasks, date, "home");
  const draftValidDate = !!draft && isDate(draft.date) && draft.date >= draftMinDate && draft.date <= LAST_PLAN_DAY;
  const draftTotal = draft && draftValidDate ? plannedMinutes(tasks, draft.date, draft.slot, draft.id) + draft.minutes : 0;
  const suggestedDate = draft && draftTotal > 120 && draftValidDate
    ? nextFit(tasks, draft, addDays(draft.date, 1)) : undefined;

  function chooseDate(next: string) {
    if (isDate(next)) setDate(calendarDay(next));
  }

  async function saveTask(event: FormEvent) {
    event.preventDefault();
    const currentDay = todayInVietnam();
    if (!draft || !snapshot || !draft.title.trim() || !isDate(draft.date)
      || draft.date < earliestTaskDate(currentDay) || draft.date > LAST_PLAN_DAY) return;
    const current = tasks.find((task) => task.id === draft.id);
    const task = {
      ...draft,
      title: draft.title.trim(),
      description: draft.description?.trim(),
      id: draft.id || crypto.randomUUID(),
      done: current?.done ?? false,
    };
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
      if (!canEditCheckIn(deletion.day, todayInVietnam())) {
        setDeletion(undefined);
        setNoticeIsError(true);
        toast.error("Ngày Check-in nằm ngoài phạm vi chỉnh sửa.");
        return;
      }
      const logs = { ...checkIns };
      delete logs[deletion.day];
      if (!await save({ ...snapshot.data, logs, dailyLog: null }, "Đã xóa check-in.")) {
        setDeleteFailed(true);
        return;
      }
      setJournalView("expanded");
    }
    setDeletion(undefined);
  }

  const accessForm = <>
    <div className="kg-access-modes" role="group" aria-label="Chọn cách vào lịch">
      <button type="button" className="kg-secondary" aria-pressed={accessMode === "open"} disabled={loading}
        onClick={() => { setAccessMode("open"); setNotice(""); }}>Mở lịch</button>
      <button type="button" className="kg-secondary" aria-pressed={accessMode === "create"} disabled={loading}
        onClick={() => { setAccessMode("create"); setNotice(""); }}>Tạo lịch mới</button>
    </div>
    <form className="kg-form" onSubmit={event => {
      event.preventDefault();
      void requestPlan(keyInput, accessMode === "create");
    }}>
      <div className="kg-key-field">
        <label htmlFor="kg-access-key">Mã lịch</label>
        <input id="kg-access-key" type="text" value={keyInput} onChange={event => setKeyInput(event.target.value)}
          aria-describedby="kg-key-rule" autoCapitalize="none" autoComplete="off" spellCheck={false}
          required disabled={loading} />
      </div>
      <p className="kg-budget" id="kg-key-rule">{STUDY_KEY_ERROR}</p>
      <button className="kg-primary kg-access-submit" disabled={loading} aria-busy={loading}>
        {loading && <LoaderCircle size={15} className="kg-loading-spinner" aria-hidden="true" />}
        {accessMode === "create" ? "Tạo lịch trống" : "Mở lộ trình"}
      </button>
    </form>
  </>;

  if (initializing && !snapshot) return <StudyLoading overview={overview} />;
  if (!snapshot) return <main className="kg">
    <div className="kg-body kg-access">
      <section className={`kg-panel${overview ? "" : " kg-christmas"}`} aria-labelledby="kg-access-title">
        {!overview && <ChristmasDecoration />}
        <div className="kg-access-heading">
          <h1 id="kg-access-title">Keep Going<span>.</span></h1>
          {!overview && <ChristmasArtwork />}
        </div>
        {accessForm}
      </section>
    </div>
  </main>;

  const switchControl = <Dialog open={switching} onOpenChange={openSwitcher}>
    <DialogTrigger asChild>
      <button type="button" className="kg-secondary" disabled={saving || loading}>
        <ArrowLeftRight size={16} /> Đổi lịch
      </button>
    </DialogTrigger>
    <DialogContent className="kg-edit-dialog" aria-describedby={undefined}>
      <DialogTitle>Đổi lịch</DialogTitle>
      {accessForm}
    </DialogContent>
  </Dialog>;

  if (overview) {
    const visibleTasks = tasks.filter(task => task.date >= upcomingDate && task.date <= LAST_PLAN_DAY);
    const byDay = new Map<string, Task[]>();
    let last = "";
    for (const task of visibleTasks) {
      const group = byDay.get(task.date) ?? [];
      group.push(task);
      byDay.set(task.date, group);
      if (task.date > last) last = task.date;
    }
    const weeks: string[] = [];
    for (let start = weekStart(upcomingDate); start <= last; start = addDays(start, 7)) weeks.push(start);
    return <main className="kg"><div className="kg-body kg-stack">
      <section className="kg-hero kg-overview-hero" aria-labelledby="kg-overview-title">
        <div>
          <h1 id="kg-overview-title">Tổng quan lộ trình</h1>
          {last && <p>{dateFull(upcomingDate)} – {dateFull(last)} · {weeks.length} tuần</p>}
          <div className="kg-header-key"><span>Mã lịch</span><code>{accessKey}</code></div>
          {snapshot && <div className="kg-hero-actions">
            <Link className="kg-secondary" href="/keep-going"><CalendarDays size={16} /> Lịch theo ngày</Link>
            <StudyJsonEditor plan={snapshot.data} version={snapshot.version} disabled={locked || !canReschedule} saving={saving}
              onSave={data => save(data, "Đã lưu lịch từ JSON.")} />
            {switchControl}
          </div>}
        </div>
        {snapshot && <div className="kg-overview-total"><span>{visibleTasks.length} công việc</span></div>}
      </section>
      {snapshot && !last && <p className="kg-empty">Không có công việc nào sắp tới.</p>}
      {snapshot && <div className="kg-overview-weeks">{weeks.map((start, index) => {
        const end = addDays(start, 6);
        const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter(day => day >= upcomingDate && day <= last);
        const roadmapIndex = Math.round((+new Date(start) - +new Date(weekStart(START))) / 604800000);
        const items = days.flatMap(day => byDay.get(day) ?? []);
        const done = items.filter(task => task.done).length;
        const isCurrentWeek = today >= start && today <= end;
        return <details className="kg-overview" key={start} open={isCurrentWeek}>
          <summary>
            <div className="kg-overview-topic">
              <small>Tuần {index + 1} · {dateShort(days[0])} – {dateShort(days[days.length - 1])}{isCurrentWeek && " · Tuần này"}</small>
              <strong>{snapshot.data.weekTopics?.[start] ?? (hasRoadmap ? roadmap[roadmapIndex]?.[0] : undefined) ?? "Chủ đề tuần"}</strong>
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
              <Link href={`/keep-going?day=${day}`} aria-current={day === today ? "date" : undefined}>
                <span>{dateShort(day)}{day === today && " · Hôm nay"}</span><ArrowUpRight size={15} aria-hidden="true" />
              </Link>
              {entries.length ? <ul>{entries.map(task => <li className={task.done ? "done" : undefined} key={task.id}>
                <span>{task.title}</span><small>{SLOTS[task.slot]} · {timeLabel(task.minutes)}{task.done && " · Đã xong"}</small>
                <TaskDescription task={task} />
              </li>)}</ul> : <p>Chưa có việc</p>}
            </section>;
          })}</div>
        </details>;
      })}</div>}
    </div></main>;
  }

  const schedule = snapshot && (
    <div className="kg-stack kg-schedule-column" key="schedule">
      <section className="kg-panel kg-schedule">
        <div className="kg-section-head kg-schedule-head">
          <div className="kg-topic">
            <div className="kg-label">LỊCH HỌC</div>
            <WeekTopicEditor key={week} topic={topic}
              disabled={scheduleLocked} saving={saving}
              onSave={(title) => save({
                ...snapshot.data,
                weekTopics: { ...snapshot.data.weekTopics, [week]: title },
              }, "Đã lưu chủ đề tuần.")} />
          </div>
          <div className="kg-week-nav">
            <button className="kg-icon" aria-label="Tuần trước" disabled={journalEditing || week <= weekStart(PLAN_DAY)} onClick={() => chooseDate(addDays(week, -7))}><ChevronLeft size={17} /></button>
            <span>{dateShort(dates[0].day)} – {dateShort(endOfWeek)}</span>
            <button className="kg-icon" aria-label="Tuần sau" disabled={journalEditing || endOfWeek >= LAST_PLAN_DAY} onClick={() => chooseDate(addDays(week, 7))}><ChevronRight size={17} /></button>
          </div>
        </div>
        <div className="kg-days" aria-label="Các ngày trong tuần">
          {dates.map(({ day, index }) => {
            const entries = thisWeek.filter((task) => task.date === day);
            return <button key={day} type="button" disabled={journalEditing} aria-pressed={date === day} aria-label={`${SHORT_DAYS[index]} ${dateShort(day)}${day === today ? ", hôm nay" : ""}`}
              className={date === day ? "kg-day active" : "kg-day"} aria-current={day === today ? "date" : undefined} onClick={() => setDate(day)}>
              <span>{SHORT_DAYS[index]}</span><strong>{day.slice(-2)}</strong>
              <i className={entries.length && entries.every((task) => task.done) ? "complete" : entries.length ? "planned" : ""} />
            </button>;
          })}
        </div>
        <div className="kg-task-head">
          <div><h3>{date === today ? "Hôm nay" : dateShort(date)}</h3><span>{dayTasks.length} việc</span></div>
          {canSchedule && <button className="kg-secondary" disabled={scheduleLocked} onClick={() => {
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
            <div key={task.id} className="kg-task-card">
              <div className={task.done ? "kg-task done" : "kg-task"}>
                <label><input type="checkbox" checked={task.done} disabled={scheduleLocked || !canSchedule}
                  onChange={(event) => void save({ ...snapshot.data, tasks: tasks.map((item) =>
                    item.id === task.id ? { ...item, done: event.target.checked } : item) }, event.target.checked ? "Đã đánh dấu hoàn thành." : "Đã mở lại công việc.")} />
                  <span><strong>{task.title}</strong><small>{SLOTS[task.slot]} · {task.minutes} phút</small></span></label>
                {(canSchedule || (!task.done && canReschedule)) && <button type="button" className="kg-icon" aria-label={`${canSchedule ? "Chỉnh" : "Dời"} ${task.title}`} disabled={scheduleLocked}
                  onClick={() => setDraft({ ...task, date: canSchedule ? task.date : upcomingDate })}><Pencil size={16} /></button>}
              </div>
              <TaskDescription task={task} />
            </div>
          ))}
        </div>
        <div className="kg-schedule-footer">
          <label>Đi tới ngày <input type="date" min={PLAN_DAY} max={LAST_PLAN_DAY} value={date} disabled={journalEditing} onChange={(event) => chooseDate(event.target.value)} /></label>
          {past.length > 0 && <button type="button" className="kg-quiet" onClick={() => setShowOverdue(!showOverdue)}
            aria-expanded={showOverdue}>Việc chưa xong từ ngày trước ({past.length}) <ChevronRight size={14} /></button>}
        </div>
        {showOverdue && past.length > 0 && <div className="kg-overdue-list">
          {past.map((task) => <div className="kg-task" key={task.id}>
            <div><strong>{task.title}</strong><small>{dateShort(task.date)} · {SLOTS[task.slot]} · {timeLabel(task.minutes)}</small></div>
            <button type="button" className="kg-secondary" disabled={scheduleLocked || !canReschedule} onClick={() => {
              setDraft({ ...task, date: nextFit(tasks, task, upcomingDate) ?? upcomingDate });
            }}>Dời lịch <ArrowUpRight size={14} /></button>
          </div>)}
        </div>}
      </section>
    </div>
  );
  const journal = snapshot && (
    <StudyJournal key={`${accessKey}-${date}`} day={date} today={today} value={selectedCheckIn} disabled={locked} saving={saving} notice={notice}
      view={journalView} onViewChange={setJournalView}
      onDelete={(day) => requestDelete({ type: "log", day })}
      onSave={(day, log) => save({
        ...snapshot.data, logs: { ...checkIns, [day]: log }, dailyLog: null,
      }, "Đã lưu check-in.")} />
  );

  return (
    <main className="kg">
      <div className="kg-body kg-stack" data-journal-expanded={journalExpanded}>
        <section className="kg-hero kg-christmas" aria-labelledby="kg-title">
          <ChristmasDecoration />
          <div className="kg-hero-content">
            <div className="kg-hero-copy">
              <h1 id="kg-title">Keep Going<span>.</span></h1>
              {hasRoadmap && <p>React / Next.js → Java Spring Boot & Ops</p>}
              <div className="kg-header-key"><span>Mã lịch</span><code>{accessKey}</code></div>
            </div>
            <div className="kg-hero-actions" inert={journalEditing}>
              <button className="kg-secondary" onClick={() => chooseDate(today)}><CalendarDays size={16} /> Về hôm nay</button>
              <Link className="kg-secondary" href="/keep-going/overview"><ListTree size={16} /> Tổng quan lộ trình</Link>
              {switchControl}
            </div>
          </div>
          <ChristmasArtwork />
        </section>


        {snapshot && <div className="kg-grid" data-journal-expanded={journalExpanded}>
          {journalExpanded ? [journal, schedule] : [schedule, journal]}
        </div>}
      </div>
      <Dialog open={!!draft} onOpenChange={(open) => { if (!open && !saving) setDraft(undefined); }}>
        <DialogContent className="kg-edit-dialog">
          <DialogTitle>{draft?.id ? "Chỉnh công việc" : "Thêm công việc"}</DialogTitle>
          {draft && <form className="kg-form kg-edit" onSubmit={saveTask}>
            <label>Công việc<input autoFocus required maxLength={320} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
            <label>Nội dung học
              <textarea rows={3} maxLength={TASK_DESCRIPTION_LIMIT} value={draft.description ?? ""}
                placeholder="Cần đọc gì, nắm được gì và làm bài thực hành nào"
                onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </label>
            <div className="kg-edit-fields">
              <label>Ngày học<input type="date" required min={draftMinDate} max={LAST_PLAN_DAY} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
              <label>Nhóm<select value={draft.slot} onChange={(event) => setDraft({ ...draft, slot: event.target.value as Slot })}>
                {Object.entries(SLOTS).map(([slot, label]) => <option key={slot} value={slot}>{label}</option>)}
              </select></label>
            </div>
            <div className="kg-energy" role="group" aria-label="Đổi ngày nhanh">
              {[{ day: today, label: "Hôm nay" }, { day: addDays(today, 1), label: "Ngày mai" }]
                .filter(({ day }) => day >= draftMinDate && day <= LAST_PLAN_DAY).map(({ day, label }) =>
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
            {conflict && <button type="button" className="kg-secondary" onClick={async () => { setDraft(undefined); await load(); }}>Tải phiên bản mới</button>}
            <div className="kg-edit-actions">
              {draft.id && <button type="button" className="kg-secondary" disabled={locked}
                onClick={() => requestDelete({ type: "task", id: draft.id, title: tasks.find((task) => task.id === draft.id)?.title ?? draft.title })}>
                <Trash2 size={16} /> Xóa
              </button>}
              <button className="kg-primary" disabled={locked || !draft.title.trim() || !draftValidDate}>{saving ? "Đang lưu…" : "Lưu công việc"}</button>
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
