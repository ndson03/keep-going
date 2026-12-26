"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useSelectedLayoutSegment } from "next/navigation";
import { useDelayedIndicator } from "./use-delayed-indicator";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  ArrowUpRight, Building2, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, House,
  ListTree, Moon, LoaderCircle, NotebookPen, Pencil, Plus, Repeat2, Snowflake, Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createStudyChanges } from "@/src/lib/study-changes";
import {
  addDays, canEditCheckIn, checkInsByDate, earliestTaskDate, isDate, isPlan, isStudyPlanSummary, isUuid, LAST_PLAN_DAY,
  changeRest, remainingRest, PLAN_DAY, START, STUDY_PLAN_NAME_LIMIT, STUDY_PLAN_ID_KEY, studySettings, studyStreak, taskColor, TASK_DESCRIPTION_LIMIT, todayInVietnam, weekStart, WEEK_TOPIC_LIMIT,
  type Plan, type Snapshot, type StudyPlanSummary, type Task,
} from "@/src/lib/study-plan";
import { roadmap } from "@/src/lib/study-roadmap";
import { StudyJournal, type JournalView } from "./study-journal";
import { StudyJsonEditor } from "./study-json-editor";
import { StudyReview } from "./study-hub";
import { reviewFor, studyDays } from "@/src/lib/study-review";
import { StudySettingsDialog } from "./study-settings";
import { StudyMemory } from "./study-memory";
import { makeMemory } from "@/src/lib/learning-memory";

const SHORT_DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const dayDisplay = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
const dateShort = (date: string) => dayDisplay.format(new Date(date + "T00:00:00Z"));
const fullDateDisplay = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
const dateFull = (date: string) => fullDateDisplay.format(new Date(date + "T00:00:00Z"));
const planUpdatedDate = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });
const calendarDay = (day: string) => day < PLAN_DAY ? PLAN_DAY : day > LAST_PLAN_DAY ? LAST_PLAN_DAY : day;
const timeLabel = (minutes: number) => minutes < 60 ? `${minutes} phút`
  : `${Math.floor(minutes / 60)} giờ${minutes % 60 ? ` ${minutes % 60} phút` : ""}`;
function compactTime(minutes: number) {
  if (minutes < 60) return `${minutes}p`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}h${rest ? String(rest).padStart(2, "0") : ""}`;
}

function DayTotals({ tasks }: { tasks: Task[] }) {
  const total = tasks.reduce((sum, task) => sum + task.minutes, 0);
  const locations = [
    { id: "work", name: "Công ty", Icon: Building2 },
    { id: "home", name: "Ở nhà", Icon: House },
  ];
  return <div className="kg-day-totals">
    <span>{tasks.length} việc{total > 0 && ` · ${compactTime(total)}`}</span>
    {locations.map(({ id, name, Icon }) => {
      const minutes = tasks.reduce((sum, task) => task.slot === id ? sum + task.minutes : sum, 0);
      if (!minutes) return null;
      return <span key={id} title={name + " · " + timeLabel(minutes)}>
        · <Icon size={15} aria-hidden="true" /><span className="sr-only">{name} </span>{compactTime(minutes)}
      </span>;
    })}
  </div>;
}

type Draft = Omit<Task, "done">;
type Deletion = { type: "task"; id: string; title: string } | { type: "log"; day: string };
type PlanRequest = { id: string } | { name: string };

function TaskDescription({ task }: { task: Task }) {
  if (!task.description?.trim()) return null;
  return <details className="kg-task-description">
    <summary aria-label={`Nội dung học cho ${task.title}`}>Nội dung học</summary>
    <p>{task.description}</p>
  </details>;
}

function rememberedPlan(): PlanRequest | null {
  try {
    const id = localStorage.getItem(STUDY_PLAN_ID_KEY);
    if (isUuid(id)) return { id };
    return null;
  } catch { return null; }
}

function rememberPlan(id: string) {
  try {
    localStorage.setItem(STUDY_PLAN_ID_KEY, id);
  } catch { /* The current page can still use the selection. */ }
}

function planLabel(plan: StudyPlanSummary) {
  return plan.name ?? `Lịch ${plan.id.slice(0, 8).toUpperCase()}`;
}


type StudyView = "daily" | "overview" | "review";

function StudyNavigation({ view, due }: { view: StudyView; due: number }) {
  return <nav className="kg-view-tabs" aria-label="Chế độ xem lịch">
    <Link href="/" aria-current={view === "daily" ? "page" : undefined}>
      <CalendarDays size={16} aria-hidden="true" />Theo ngày
    </Link>
    <Link href="/overview" aria-current={view === "overview" ? "page" : undefined}>
      <ListTree size={16} aria-hidden="true" />Lộ trình
    </Link>
    <Link href="/review" aria-current={view === "review" ? "page" : undefined}>
      <Repeat2 size={16} aria-hidden="true" />Ôn tập
      {due > 0 && <span className="kg-due-count" title="Số ngày đến hạn ôn">{due}</span>}
    </Link>
  </nav>;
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

function StreakBadge({ count, completedToday, resting }: ReturnType<typeof studyStreak> & { resting: boolean }) {
  const wasLit = useRef(completedToday);
  const badge = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    badge.current?.classList.toggle("kg-ignite", completedToday && !wasLit.current);
    wasLit.current = completedToday;
  }, [completedToday]);

  if (!count) return null;
  const state = resting ? "rest" : completedToday ? "active" : "pending";
  const title = resting ? `Ngày nghỉ · Giữ chuỗi ${count} ngày`
    : `Chuỗi ${count} ngày học liên tục${completedToday ? "" : " (hôm nay chưa hoàn thành việc nào)"}`;
  return <span ref={badge} className="kg-streak" role="img" data-state={state} title={title} aria-label={title}>
    {resting ? <Moon size={14} aria-hidden="true" /> :
      <svg className="kg-flame" viewBox="0 0 24 28" width="15" height="17.5" aria-hidden="true">
        <path fill="currentColor" d="M10 1C16 4 19 9 18 14Q20 13 21 10C25 19 20 27 12 27C5 27 1 22 2 16Q3 11 7 8Q6 13 9 14C12 10 13 6 10 1Z" />
        <path className="kg-flame-core" d="M13 13C13 18 7 18 8 23C9 28 17 27 17 21Q17 17 13 13Z" />
      </svg>}
    {count}
  </span>;
}

function StudyHeader({ view, due = 0, plan, children, disabled = false }: {
  view: StudyView; due?: number; plan: React.ReactNode; children: React.ReactNode; disabled?: boolean;
}) {
  return <header className="kg-topbar">
    <div className="kg-topbar-inner" inert={disabled}>
      <h1>Keep Going<span>.</span></h1>
      <StudyNavigation view={view} due={due} />
      <div className="kg-tools">{children}</div>
      <div className="kg-header-key">{plan}</div>
    </div>
  </header>;
}

function StudyLoading({ view }: { view: StudyView }) {
  const visible = useDelayedIndicator(true);
  return <main className="kg kg-loading" aria-busy="true">
    <StudyHeader view={view} disabled plan={visible && <span className="kg-plan-switch kg-skeleton">Tên lịch</span>}>
      {visible && <span className="kg-skeleton kg-tools-placeholder" />}
    </StudyHeader>
    {visible && <div className="kg-body kg-stack">
      <span className="sr-only" role="status">Đang tải lịch học</span>
      {view === "review" ? <div className="kg-panel kg-skeleton" aria-hidden="true">Ôn tập</div> : view === "overview" ? <div className="kg-overview-weeks" aria-hidden="true">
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
                <div className="kg-topic-heading"><h2><span className="kg-skeleton">Chủ đề tuần</span><span className="kg-icon kg-skeleton" /></h2></div>
              </div>
              <div className="kg-week-nav">
                <span className="kg-icon kg-skeleton" /><span className="kg-skeleton">00/00 – 00/00</span><span className="kg-icon kg-skeleton" />
              </div>
            </div>
            <div className="kg-days">
              {SHORT_DAYS.map(day => <div className="kg-day kg-skeleton" key={day}><span>{day}</span><strong>00</strong><i /></div>)}
            </div>
            <div className="kg-task-head">
              <div><h3><span className="kg-skeleton">Hôm nay</span></h3><span className="kg-skeleton">00 việc</span></div>
              <span className="kg-secondary kg-skeleton"><Plus size={16} /> Thêm việc</span>
            </div>
            <div className="kg-tasks">
              <div className="kg-task-card">
                <div className="kg-task">
                  <span className="kg-skeleton">Tên công việc trong lịch</span>
                  <span className="kg-icon kg-skeleton" />
                </div>
              </div>
            </div>
            <div className="kg-schedule-footer">
              <div className="kg-schedule-navigation">
                <div className="kg-schedule-date">
                  <span className="kg-skeleton">Đi tới ngày</span><span className="kg-skeleton kg-schedule-date-placeholder" />
                </div>
                <span className="kg-secondary kg-skeleton"><CalendarDays size={16} /> Về hôm nay</span>
              </div>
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
    </div>}
  </main>;
}

function WeekTopicEditor({ topic, disabled, saving, onSave }: {
  topic: string;
  disabled: boolean;
  saving: boolean;
  onSave: (title: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string>();
  const showSaving = useDelayedIndicator(saving);

  if (draft === undefined) return <div className="kg-topic-heading">
    <h2>
      {topic}{'\u2060'}
      <button type="button" className="kg-icon" disabled={disabled} aria-label="Chỉnh chủ đề tuần"
        title="Chỉnh chủ đề tuần" onClick={() => setDraft(topic)}><Pencil size={15} /></button>
    </h2>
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
    <button className="kg-primary" disabled={disabled || !title || title === topic}>{showSaving ? "Đang lưu…" : "Lưu"}</button>
    <button type="button" className="kg-secondary" disabled={saving} onClick={() => setDraft(undefined)}>Hủy</button>
  </form>;
}

export function StudyDashboard() {
  const segment = useSelectedLayoutSegment();
  const view: StudyView = segment === "review" || segment === "overview" ? segment : "daily";
  const overview = view === "overview";
  const [activePlan, setActivePlan] = useState<StudyPlanSummary>();
  const id = activePlan?.id ?? "";
  const [plans, setPlans] = useState<StudyPlanSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [planName, setPlanName] = useState("");
  const [switching, setSwitching] = useState(false);
  const [creating, setCreating] = useState(false);
  const [today, setToday] = useState(PLAN_DAY);
  const [date, setDate] = useState(PLAN_DAY);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(true);
  const [openingPlanId, setOpeningPlanId] = useState("");
  const [initializing, setInitializing] = useState(true);
  const [saving, setSaving] = useState(false);
  const showLoading = useDelayedIndicator(loading || listLoading);
  const showSaving = useDelayedIndicator(saving);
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
  const activeSelection = useRef("");
  const refreshedAt = useRef(0);
  const syncRequest = useRef<AbortController | null>(null);
  const listRequest = useRef<AbortController | null>(null);

  const loadPlans = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setListLoading(true);
    setListError("");
    try {
      const response = await fetch("/api/study-plan", { cache: "no-store", signal: controller.signal });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (!Array.isArray(body.plans) || !body.plans.every(isStudyPlanSummary)) throw new Error("Danh sách lịch không hợp lệ.");
      if (controller.signal.aborted) return false;
      setPlans(body.plans);
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : "Không tải được danh sách lịch.";
        setListError(message);
      }
      return false;
    } finally {
      if (!controller.signal.aborted) setListLoading(false);
    }
  }, []);

  const requestPlan = useCallback(async (request: PlanRequest) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setOpeningPlanId("id" in request ? request.id : "");
    setNotice("");
    try {
      const response = await fetch("/api/study-plan", "name" in request
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template: "blank", name: request.name }) }
        : { cache: "no-store", headers: { "x-study-plan-id": request.id } });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (!isPlan(body.data) || !Number.isSafeInteger(body.version) || !isStudyPlanSummary(body.plan)) {
        throw new Error("Lộ trình lưu trên máy chủ không hợp lệ.");
      }
      rememberPlan(body.plan.id);
      activeSelection.current = body.plan.id;
      refreshedAt.current = Date.now();
      setActivePlan(body.plan);
      setSnapshot({ data: body.data, version: body.version });
      setSwitching(false);
      setCreating(false);
      setDraft(undefined);
      setDeletion(undefined);
      setShowOverdue(false);
      setJournalView("compact");
      setConflict(false);
    } catch (error) {
      setNoticeIsError(true);
      toast.error(error instanceof Error ? error.message : "Không tải được lộ trình.");
      if (!activeSelection.current) void loadPlans();
    } finally {
      busy.current = false;
      setLoading(false);
      setOpeningPlanId("");
      setInitializing(false);
    }
  }, [loadPlans]);

  useLayoutEffect(() => {
    const current = todayInVietnam();
    setToday(current);
    setDate(calendarDay(current));
  }, []);

  useLayoutEffect(() => {
    if (view !== "daily") {
      setJournalView("compact");
      setDraft(undefined);
      setDeletion(undefined);
      return;
    }
    const chosen = new URLSearchParams(window.location.search).get("day");
    if (isDate(chosen)) setDate(calendarDay(chosen));
  }, [view]);

  useEffect(() => {
    const refreshDate = () => setToday(todayInVietnam());
    const timer = window.setInterval(refreshDate, 60_000);
    const savedPlan = rememberedPlan();
    if (savedPlan) {
      setListLoading(false);
      void requestPlan(savedPlan);
    } else {
      void loadPlans();
      setLoading(false);
      setInitializing(false);
    }
    return () => {
      window.clearInterval(timer);
      listRequest.current?.abort();
    };
  }, [loadPlans, requestPlan]);

  function load() {
    return requestPlan({ id });
  }

  const syncLatestPlan = useCallback(async () => {
    if (!id || busy.current || document.visibilityState !== "visible") return;
    syncRequest.current?.abort();
    const controller = new AbortController();
    syncRequest.current = controller;
    try {
      const response = await fetch("/api/study-plan", {
        cache: "no-store",
        signal: controller.signal,
        headers: { "x-study-plan-id": id },
      });
      const body = await response.json();
      if (!response.ok || !isPlan(body.data) || !Number.isSafeInteger(body.version)) return;
      if (controller.signal.aborted || activeSelection.current !== id || busy.current) return;
      refreshedAt.current = Date.now();
      setSnapshot(current => !current || body.version > current.version ? body : current);
      setConflict(false);
    } catch {
      // Keep the current plan visible if a background refresh cannot reach the server.
    } finally {
      if (syncRequest.current === controller) syncRequest.current = null;
    }
  }, [id]);

  useEffect(() => {
    if (Date.now() - refreshedAt.current > 15_000) void syncLatestPlan();
  }, [view, syncLatestPlan]);

  useEffect(() => {
    if (!id) return;
    const onVisible = () => { void syncLatestPlan(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      syncRequest.current?.abort();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [id, syncLatestPlan]);

  function openSwitcher(open: boolean) {
    if (busy.current) return;
    if (!open) {
      setSwitching(false);
      return;
    }
    if (listLoading) return;
    setNotice("");
    setCreating(false);
    setSwitching(true);
    void loadPlans();
  }

  async function save(data: Plan, { rest, optimistic = false }: {
    rest?: { day: string; reason: string | null }; optimistic?: boolean;
  } = {}) {
    if (!snapshot || busy.current || conflict) return false;
    let refreshAfterSave = false;
    busy.current = true;
    setSaving(true);
    if (optimistic) setSnapshot({ ...snapshot, data });
    setNotice("");
    try {
      const response = await fetch("/api/study-plan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-study-plan-id": id },
        body: JSON.stringify({ changes: rest ? { rest } : createStudyChanges(snapshot.data, data), version: snapshot.version }),
      });
      const body = await response.json();
      if (response.status === 409 && !optimistic) setConflict(true);
      if (!response.ok) throw new Error(body.error);
      if (!isPlan(body.data) || !Number.isSafeInteger(body.version)) {
        throw new Error("Máy chủ trả về dữ liệu lịch không hợp lệ.");
      }
      setSnapshot({ data: body.data, version: body.version });
      refreshedAt.current = Date.now();
      setNoticeIsError(false);
      setNotice("");
      return true;
    } catch (error) {
      if (optimistic) {
        setSnapshot(snapshot);
        refreshAfterSave = true;
      }
      setNoticeIsError(true);
      toast.error(error instanceof Error ? error.message : "Không lưu được thay đổi.");
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
      if (refreshAfterSave) void syncLatestPlan();
    }
  }

  const tasks = snapshot?.data.tasks ?? [];
  const checkIns = snapshot ? checkInsByDate(snapshot.data) : {};
  const selectedCheckIn = checkIns[date];
  const settings = studySettings(snapshot?.data);
  const { taskTypes } = settings;
  const typeById = new Map(taskTypes.map(type => [type.id, type]));
  const typeOrder = new Map(taskTypes.map((type, index) => [type.id, index]));
  function typeLabel(slot: string) {
    const type = typeById.get(slot);
    return <span className="kg-type-label" data-task-color={taskColor(slot, type?.color)}>{type?.name ?? slot}</span>;
  }
  const dayTasks = tasks.filter(task => task.date === date).sort((a, b) => (typeOrder.get(a.slot) ?? 0) - (typeOrder.get(b.slot) ?? 0));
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
  const rests = snapshot?.data.restDays ?? {};
  const resting = rests[date];
  const countedTasks = resting ? dayTasks.filter(task => task.done || task.onRest === "fixed") : dayTasks;
  const past = tasks.filter((task) => !task.done && (!rests[task.date] || task.onRest === "fixed") && task.date < today).sort((a, b) => a.date.localeCompare(b.date));
  const thisWeek = tasks.filter((task) => task.date >= week && task.date <= endOfWeek);
  const weekDone = thisWeek.filter((task) => task.done).length;
  const locked = loading || saving || conflict || !snapshot;
  const scheduleLocked = locked || journalEditing;
  const draftValidDate = !!draft && isDate(draft.date) && draft.date >= draftMinDate && draft.date <= LAST_PLAN_DAY;
  const originalTask = draft?.id ? tasks.find(task => task.id === draft.id) : undefined;
  const movingPast = originalTask && originalTask.date < today;
  function chooseDate(next: string) {
    if (isDate(next)) setDate(calendarDay(next));
  }

  async function saveTask(event: FormEvent) {
    event.preventDefault();
    const currentDay = todayInVietnam();
    if (!draft || !snapshot || !draft.title.trim() || !isDate(draft.date) || !typeById.has(draft.slot)
      || draft.date < earliestTaskDate(currentDay) || draft.date > LAST_PLAN_DAY) return;
    const current = tasks.find((task) => task.id === draft.id);
    const task = movingPast ? { ...originalTask, date: draft.date } : {
      ...draft,
      title: draft.title.trim(),
      description: draft.description?.trim(),
      id: draft.id || crypto.randomUUID(),
      done: current?.done ?? false,
    };
    const next = current ? tasks.map((item) => item.id === task.id ? task : item) : [...tasks, task];
    if (await save({ ...snapshot.data, tasks: next })) {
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
      if (!await save({ ...snapshot.data, tasks: next })) {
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
      if (!await save({ ...snapshot.data, logs, dailyLog: null })) {
        setDeleteFailed(true);
        return;
      }
      setJournalView("expanded");
    }
    setDeletion(undefined);
  }

  const planPicker = <div className="kg-plan-picker">
    {listLoading ? <p className="kg-budget" role="status">{showLoading && "Đang tải danh sách lịch…"}</p>
      : listError ? <div className="kg-notice" role="alert">{listError} <button type="button" className="kg-quiet" onClick={() => void loadPlans()}>Thử lại</button></div>
        : plans.length ? <ul className="kg-plan-list" aria-label="Danh sách lịch">
          {plans.map(plan => <li key={plan.id}>
            <button type="button" className="kg-secondary" aria-current={plan.id === id || undefined}
              aria-busy={plan.id === openingPlanId}
              disabled={loading} onClick={() => plan.id === id
                ? openSwitcher(false) : void requestPlan({ id: plan.id })}>
              <span className="kg-plan-name">{planLabel(plan)}</span>
              <span className="kg-plan-meta">
                <time dateTime={plan.updatedAt}>{planUpdatedDate.format(new Date(plan.updatedAt))}</time>
                {showLoading && plan.id === openingPlanId && <LoaderCircle size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
              </span>
            </button>
          </li>)}
        </ul> : <p className="kg-empty">Chưa có lịch nào.</p>}
    <button type="button" className="kg-secondary kg-plan-create" disabled={loading} onClick={() => {
      setPlanName("");
      setCreating(true);
    }}><Plus size={16} /> Tạo lịch mới</button>
  </div>;

  const createForm = <form className="kg-form" onSubmit={event => {
      event.preventDefault();
      void requestPlan({ name: planName.trim() });
    }}>
      <label htmlFor="kg-plan-name">Tên lịch
        <input id="kg-plan-name" type="text" value={planName} onChange={event => setPlanName(event.target.value)}
          maxLength={STUDY_PLAN_NAME_LIMIT} autoComplete="off" required disabled={loading} />
      </label>
      <div className="kg-confirm-actions">
        <button type="button" className="kg-secondary" disabled={loading} onClick={() => setCreating(false)}>Quay lại</button>
        <button className="kg-primary" disabled={loading || !planName.trim()} aria-busy={loading}>
          {loading && showLoading && <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden="true" />}
          Tạo lịch trống
        </button>
      </div>
  </form>;
  const planAccess = creating ? createForm : planPicker;

  if (initializing && !snapshot) return <StudyLoading view={view} />;
  if (!snapshot) return <main className="kg">
    <div className="kg-body kg-access">
      <section className="kg-panel kg-christmas" aria-labelledby="kg-access-title">
        <ChristmasDecoration />
        <h1 id="kg-access-title">Keep Going<span>.</span></h1>
        {planAccess}
      </section>
    </div>
  </main>;

  const switchControl = <Dialog open={switching} onOpenChange={openSwitcher}>
    <DialogTrigger asChild>
      <button type="button" className="kg-plan-switch" title="Đổi lịch" disabled={saving || loading || listLoading} aria-busy={listLoading}>
        {activePlan && <span className="sr-only">Đổi lịch, hiện tại là </span>}
        <span>{activePlan ? planLabel(activePlan) : "Đổi lịch"}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
    </DialogTrigger>
    <DialogContent className="kg-edit-dialog kg-switch-dialog" aria-describedby={undefined}>
      <DialogTitle>{creating ? "Tạo lịch mới" : "Đổi lịch"}</DialogTitle>
      {planAccess}
    </DialogContent>
  </Dialog>;
  const memoryControl = <StudyMemory key={"memory-" + id} memory={snapshot.data.memory}
    name={activePlan ? planLabel(activePlan) : "hiện tại"} disabled={loading || saving} conflict={conflict} onReload={load}
    onSave={text => save({ ...snapshot.data, memory: makeMemory(text, "web") })} />;
  const settingsControl = <StudySettingsDialog key={id} settings={settings} usedTypeIds={new Set(tasks.map(task => task.slot))}
    disabled={loading || saving} saving={saving} conflict={conflict} onReload={load}
    onSave={updated => save({ ...snapshot.data, settings: updated })} />;
  const streak = studyStreak(tasks, today, rests);
  const reviewDays = studyDays(snapshot.data);
  const due = reviewDays.filter(day => !day.completed && !day.skipped && day.due <= today);
  const header = <StudyHeader view={view} due={due.length} disabled={view === "daily" && journalEditing} plan={<>
    {switchControl}
    <span className="kg-streak-slot">
      <StreakBadge key={id + today} {...streak} resting={!!rests[today]} />
    </span>
  </>}>
    {memoryControl}
    {settingsControl}
  </StudyHeader>;

  if (overview) {
    const byDay = new Map<string, Task[]>();
    for (const task of tasks) {
      const group = byDay.get(task.date) ?? [];
      group.push(task);
      byDay.set(task.date, group);
    }
    const dates = [...byDay.keys(), ...Object.keys(rests), ...Object.keys(checkIns),
      ...Object.keys(snapshot.data.weekTopics ?? {})].filter(day => day >= PLAN_DAY && day <= LAST_PLAN_DAY);
    const current = calendarDay(today);
    const first = dates.reduce((min, day) => day < min ? day : min, current);
    const last = dates.reduce((max, day) => day > max ? day : max, current);
    const weeks: string[] = [];
    for (let start = weekStart(first); start <= last; start = addDays(start, 7)) weeks.push(start);
    return <main className="kg">{header}<div key={view} className="kg-body kg-stack">
      <div className="kg-range">
        <span>{dateFull(first)} – {dateFull(last)} · {weeks.length} tuần</span>
        <StudyJsonEditor plan={snapshot.data} version={snapshot.version} disabled={locked || !canReschedule} saving={saving}
          onSave={data => save(data)} />
      </div>
      {snapshot && <div className="kg-overview-weeks">{weeks.map((start, index) => {
        const end = addDays(start, 6);
        const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter(day => day >= first && day <= last);
        const roadmapIndex = Math.round((+new Date(start) - +new Date(weekStart(START))) / 604800000);
        const items = days.filter(day => !rests[day]).flatMap(day => byDay.get(day) ?? []);
        const done = items.filter(task => task.done).length;
        const isCurrentWeek = today >= start && today <= end;
        return <details className="kg-overview" key={start} open={isCurrentWeek} data-past={end < today}>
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
              <Link href={`/?day=${day}`} aria-current={day === today ? "date" : undefined}>
                <span>{dateShort(day)}{day === today && " · Hôm nay"}{rests[day] && " · Ngày nghỉ"}{checkIns[day] && " · Có nhật ký"}</span><ArrowUpRight size={15} aria-hidden="true" />
              </Link>
              {entries.length ? <ul>{entries.map(task => <li className={task.done ? "done" : undefined} key={task.id}>
                <span>{task.title}</span><small>{typeLabel(task.slot)} · {timeLabel(task.minutes)}{task.done && " · Đã xong"}</small>
                <TaskDescription task={task} />
              </li>)}</ul> : <p>Chưa có việc</p>}
            </section>;
          })}</div>
        </details>;
      })}</div>}
    </div></main>;
  }

  function setTaskDone(id: string, done: boolean) {
    if (!snapshot || scheduleLocked || tasks.find(t => t.id === id)?.date !== todayInVietnam()) return;
    void save({ ...snapshot.data, tasks: tasks.map(item => item.id === id ? { ...item, done } : item) }, { optimistic: true });
  }

  function updateReview(day: string, review: ReturnType<typeof reviewFor>) {
    if (!snapshot) return;
    void save({ ...snapshot.data, reviews: { ...snapshot.data.reviews, [day]: review } });
  }

  if (view === "review") return <main className="kg">
    {header}
    <StudyReview key={id} plan={snapshot.data} today={today} days={reviewDays} due={due}
      disabled={scheduleLocked} update={updateReview} />
  </main>;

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
              })} />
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
              {rests[day] ? <span title={rests[day].reason || "Ngày nghỉ"}><Moon size={15} aria-hidden="true" /></span> : <i className={entries.length && entries.every((task) => task.done) ? "complete" : entries.length ? "planned" : ""} />}
            </button>;
          })}
        </div>
        <div className="kg-task-head">
          <div className="kg-day-summary">
            <div className="kg-day-heading">
              <h3>{date === today ? "Hôm nay" : dateShort(date)}</h3>
              <RestControl key={id + date} plan={snapshot.data} day={date} today={today} disabled={scheduleLocked}
                submit={reason => save(snapshot.data, { rest: { day: date, reason } })} />
            </div>
            {(!resting || countedTasks.length > 0) && <DayTotals tasks={countedTasks} />}
          </div>
          {canSchedule && !resting && <button className="kg-secondary" disabled={scheduleLocked || !taskTypes.length} onClick={() => {
            const type = typeById.get("home") ?? taskTypes[0];
            if (type) setDraft({ id: "", date, title: "", slot: type.id, minutes: 30 });
          }}><Plus size={16} /> Thêm việc</button>}
        </div>
        <div className="kg-tasks">
          {!resting && !dayTasks.length && <p className="kg-empty">{!taskTypes.length ? "Thêm loại công việc trong Cài đặt để lên lịch." : "Ngày này chưa có công việc."}</p>}
          {dayTasks.map((task) => (
            <div key={task.id} className="kg-task-card">
              <div className={task.done ? "kg-task done" : "kg-task"}>
                <label><input type="checkbox" checked={task.done} disabled={scheduleLocked || task.date !== today || (!!resting && task.onRest !== "fixed")}
                  onChange={event => setTaskDone(task.id, event.target.checked)} />
                  <span><strong>{task.title}</strong><small>{typeLabel(task.slot)} · {task.minutes} phút{!task.done && (task.onRest === "fixed" ? " · Hạn cố định" : resting ? " · Đã bỏ qua" : "")}</small></span></label>
                <TaskDescription task={task} />
                {(canSchedule || (!task.done && canReschedule && (!resting || task.onRest === "fixed"))) && <button type="button" className="kg-icon" aria-label={`${canSchedule ? "Chỉnh" : "Dời"} ${task.title}`} disabled={scheduleLocked}
                  onClick={() => setDraft({ ...task, date: canSchedule ? task.date : upcomingDate })}><Pencil size={16} /></button>}
              </div>
            </div>
          ))}
        </div>
        {(dayTasks.some(task => task.done) || snapshot.data.reviews?.[date]) && (
          snapshot.data.reviews?.[date]?.completed ? <span className="kg-review-skip">Đã hoàn tất chu kỳ ôn tập</span> : <label className="kg-review-skip">
            <input type="checkbox" disabled={scheduleLocked} checked={!!snapshot.data.reviews?.[date]?.skipped}
              onChange={e => updateReview(date, { ...reviewFor(snapshot.data, date), skipped: e.target.checked })} />
            Không cần ôn lại nội dung ngày này
          </label>
        )}
        <div className="kg-schedule-footer">
          <div className="kg-schedule-navigation">
            <label className="kg-schedule-date">Đi tới ngày <input type="date" min={PLAN_DAY} max={LAST_PLAN_DAY} value={date} disabled={journalEditing} onChange={(event) => chooseDate(event.target.value)} /></label>
            <button type="button" className="kg-secondary" disabled={journalEditing} onClick={() => chooseDate(today)}>
              <CalendarDays size={16} aria-hidden="true" /> Về hôm nay
            </button>
          </div>
          {past.length > 0 && <button type="button" className="kg-quiet" onClick={() => setShowOverdue(!showOverdue)}
            aria-expanded={showOverdue}>Việc chưa xong từ ngày trước ({past.length}) <ChevronRight size={14} /></button>}
        </div>
        {showOverdue && past.length > 0 && <div className="kg-overdue-list">
          {past.map((task) => <div className="kg-task" key={task.id}>
            <div><strong>{task.title}</strong><small>{dateShort(task.date)} · {typeLabel(task.slot)} · {timeLabel(task.minutes)}</small></div>
            <button type="button" className="kg-secondary" disabled={scheduleLocked || !canReschedule} onClick={() => {
              setDraft({ ...task, date: upcomingDate });
            }}>Dời lịch <ArrowUpRight size={14} /></button>
          </div>)}
        </div>}
      </section>
    </div>
  );
  const journal = snapshot && (
    <StudyJournal key={`${id}-${date}`} day={date} today={today} value={selectedCheckIn} disabled={locked} saving={saving} notice={notice}
      view={journalView} onViewChange={setJournalView}
      onDelete={(day) => requestDelete({ type: "log", day })}
      onSave={(day, log) => save({
        ...snapshot.data, logs: { ...checkIns, [day]: log }, dailyLog: null,
      })} />
  );

  return (
    <main className="kg">
      {header}
      <div key={view} className="kg-body kg-stack" data-journal-expanded={journalExpanded}>
        {snapshot && <div className="kg-grid" data-journal-expanded={journalExpanded}>
          {journalExpanded ? [journal, schedule] : [schedule, journal]}
        </div>}
      </div>
      <Dialog open={!!draft} onOpenChange={(open) => { if (!open && !saving) setDraft(undefined); }}>
        <DialogContent className="kg-edit-dialog">
          <DialogTitle>{movingPast ? "Dời việc chưa xong" : draft?.id ? "Chỉnh công việc" : "Thêm công việc"}</DialogTitle>
          {draft && <form className="kg-form kg-edit" onSubmit={saveTask}>
            {movingPast ? <>
              <strong>{originalTask.title}</strong>
              <label>Ngày học mới<input type="date" required min={draftMinDate} max={LAST_PLAN_DAY} value={draft.date} onChange={event => setDraft({ ...draft, date: event.target.value })} /></label>
            </> : <>
            <label>Công việc<input autoFocus required maxLength={320} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
            <label>Khi nghỉ
              <select value={draft.onRest ?? "move"} onChange={e => setDraft({ ...draft, onRest: e.target.value as Task["onRest"] })}>
                <option value="move">Việc một lần · Dời sang ngày học tiếp theo</option>
                <option value="skip">Việc lặp lại · Bỏ qua lần này</option>
                <option value="fixed">Hạn cố định · Giữ nguyên ngày</option>
              </select>
            </label>
            <label>Nội dung học
              <textarea rows={6} maxLength={TASK_DESCRIPTION_LIMIT} value={draft.description ?? ""}
                placeholder="Cần đọc gì, nắm được gì và làm bài thực hành nào"
                onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </label>
            <div className="kg-edit-fields">
              <label>Ngày học<input type="date" disabled={originalTask?.done} required min={draftMinDate} max={LAST_PLAN_DAY} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
              <label>Loại công việc<select value={draft.slot} onChange={(event) => setDraft({ ...draft, slot: event.target.value })}>
                {!typeById.has(draft.slot) && <option value={draft.slot} disabled>Chọn loại công việc</option>}
                {taskTypes.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
              </select></label>
            </div>
            <div className="kg-energy" role="group" aria-label="Đổi ngày nhanh">
              {[{ day: today, label: "Hôm nay" }, { day: addDays(today, 1), label: "Ngày mai" }]
                .filter(({ day }) => day >= draftMinDate && day <= LAST_PLAN_DAY).map(({ day, label }) =>
                  <button key={day} type="button" className="kg-secondary" aria-pressed={day === draft.date}
                    onClick={() => setDraft({ ...draft, date: day })}>{label}</button>)}
            </div>
            <label>Thời lượng (phút)<input type="number" required min={5} max={240} value={draft.minutes || ""} onChange={(event) => setDraft({ ...draft, minutes: Number(event.target.value) })} /></label>
            <div className="kg-energy" role="group" aria-label="Thời lượng nhanh">{[15, 30, 60, 120].map((minutes) =>
              <button key={minutes} type="button" className="kg-secondary" aria-pressed={draft.minutes === minutes}
                onClick={() => setDraft({ ...draft, minutes })}>{minutes} phút</button>)}</div>
            </>}
            {conflict && <button type="button" className="kg-secondary" onClick={async () => { setDraft(undefined); await load(); }}>Tải phiên bản mới</button>}
            <div className="kg-edit-actions">
              {draft.id && !movingPast && <button type="button" className="kg-secondary kg-danger" disabled={locked}
                onClick={() => requestDelete({ type: "task", id: draft.id, title: tasks.find((task) => task.id === draft.id)?.title ?? draft.title })}>
                <Trash2 size={16} /> Xóa
              </button>}
              <button className="kg-primary" disabled={locked || !draft.title.trim() || !draftValidDate || !typeById.has(draft.slot)}>{showSaving ? "Đang lưu…" : "Lưu công việc"}</button>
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
            <button type="button" className="kg-primary kg-danger" disabled={locked} onClick={() => void confirmDelete()}>
              <Trash2 size={16} /> {showSaving ? "Đang xóa…" : "Xóa"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function RestControl({ plan, day, today, disabled, submit }: {
  plan: Plan; day: string; today: string; disabled: boolean; submit: (reason: string | null) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const rest = plan.restDays?.[day];
  const left = remainingRest(plan.restDays, day);
  const preview = changeRest(plan, { day, reason: rest ? null : "" }, today);
  const pending = plan.tasks.filter(t => !t.done && t.date === day);
  if (!rest && !preview) return null;
  const label = rest ? "Hủy nghỉ" : day === today ? "Nghỉ hôm nay" : "Nghỉ";
  const moved = preview ? preview.tasks.filter(t => preview.restDays?.[day]?.moved.includes(t.id)) : [];
  const skipped = pending.filter(t => t.onRest === "skip");
  const fixed = pending.filter(t => t.onRest === "fixed");
  return <>
    {rest && <span className="kg-rest-note">Ngày nghỉ{rest.reason && " · " + rest.reason}</span>}
    {preview && <Dialog open={open} onOpenChange={value => {
      if (value) setReason("");
      setOpen(value);
    }}>
      <DialogTrigger asChild>
        <button type="button" className="kg-quiet kg-rest-action" disabled={disabled}>
          <Moon size={15} aria-hidden="true" />{label}
        </button>
      </DialogTrigger>
      <DialogContent className="kg-edit-dialog kg-rest-dialog">
        <header>
          <span><Moon size={21} aria-hidden="true" /></span>
          <div>
            <DialogTitle>{rest ? "Hủy ngày nghỉ" : label}</DialogTitle>
            <p>{dateFull(day)}</p>
          </div>
        </header>
        <div className="kg-rest-summary">
          {rest && <strong>Hoàn lại 1 lượt nghỉ</strong>}
          <DialogDescription>
            {rest ? "Các việc chưa xong được tự động dời sẽ trở về lịch cũ." :
              `${day.slice(0, 7) === today.slice(0, 7) ? "Tháng này" : "Tháng " + Number(day.slice(5, 7))} còn ${left} lượt nghỉ`}
          </DialogDescription>
        </div>
        <form className="kg-form" onSubmit={async e => {
          e.preventDefault();
          const value = reason === "Khác" ? String(new FormData(e.currentTarget).get("other") ?? "") : reason;
          if (await submit(rest ? null : value)) setOpen(false);
        }}>
          {!rest && <>
            {!!pending.length && <div className="kg-rest-tasks">
              {!!moved.length && <details>
                <summary>Dời {moved.length} việc sang {dateShort(moved[0].date)}</summary>
                {moved.map(t => <p key={t.id}>{t.title}</p>)}
              </details>}
              {!!skipped.length && <details>
                <summary>Bỏ qua {skipped.length} việc lặp lại</summary>
                {skipped.map(t => <p key={t.id}>{t.title}</p>)}
              </details>}
              {!!fixed.length && <div><strong>Vẫn đến hạn trong ngày</strong>
                {fixed.map(t => <p key={t.id}>{t.title}</p>)}
              </div>}
            </div>}
            <fieldset>
              <legend>Lý do nghỉ <span>(không bắt buộc)</span></legend>
              <div className="kg-rest-options">
                {["Sức khỏe", "Bận công việc", "Gia đình", "Du lịch", "Cần nghỉ ngơi", "Khác"].map(r =>
                  <button type="button" key={r} aria-pressed={reason === r}
                    onClick={() => setReason(reason === r ? "" : r)}>{r}</button>)}
              </div>
            </fieldset>
            {reason === "Khác" && <input name="other" maxLength={160} aria-label="Lý do khác" placeholder="Nhập lý do nghỉ" />}
          </>}
          <footer>
            <button type="button" className="kg-quiet" disabled={disabled} onClick={() => setOpen(false)}>Quay lại</button>
            <button className="kg-primary" disabled={disabled}>{rest ? "Xác nhận hủy nghỉ" : "Xác nhận nghỉ"}</button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>}
  </>;
}
