import { useState } from "react";
import { CalendarDays, Repeat2, Sparkles, X } from "lucide-react";
import { useStudyCoach } from "./study-coach";
import { JournalEntry } from "./study-journal";
import { checkInsByDate, type DayReview, type Plan } from "@/src/lib/study-plan";
import { ratings, nextReview, reviewFor, studyDays } from "@/src/lib/study-review";

const short = (day: string) => day.split("-").reverse().join("/");

type Props = {
  version: number;
  selectionId: string;
  save: (plan: Plan, message: string) => Promise<boolean>;
  plan: Plan;
  today: string;
  disabled: boolean;
  openDay: (day: string) => void;
  setTaskDone: (id: string, done: boolean) => void;
  update: (day: string, review: DayReview, message: string) => void;
};

export function StudyHub(props: Props) {
  const { plan, today, disabled, openDay, setTaskDone, update } = props;
  const [view, setView] = useState<"today" | "review" | "coach" | null>(null);
  const coach = useStudyCoach(props, () => setView(null));
  const [selected, setSelected] = useState("");
  const daily = plan.tasks.filter(t => t.date === today);
  const days = studyDays(plan);
  const queue = days.filter(day => !day.skipped && !day.completed);
  const completed = days.filter(day => day.completed);
  const skipped = Object.entries(plan.reviews ?? {}).filter(([, review]) => review.skipped)
    .map(([date, review]) => ({ date, ...review })).sort((a,b) => b.date.localeCompare(a.date));
  const due = queue.filter(day => day.due <= today);
  const remaining = daily.filter(t => !t.done);
  const minutes = remaining.reduce((sum,t) => sum + t.minutes, 0);
  const current = due.find(t => t.date === selected) ?? due[0];
  const entry = current && checkInsByDate(plan)[current.date];
  function toggle({ date }: { date: string }) {
    const review = reviewFor(plan, date);
    return <button className="kg-quiet" disabled={disabled}
      aria-label={(review.skipped ? "Bật lại" : "Không cần ôn lại") + " ngày " + short(date)}
      onClick={() => update(date, { ...review, skipped: !review.skipped },
        review.skipped ? "Đã bật lại ôn tập." : "Đã tắt ôn tập cho ngày này.")}>
      {review.skipped ? "Bật lại" : "Không cần ôn lại"}
    </button>;
  }

  function goToDay(day: string) {
    setView(null);
    openDay(day);
  }

  return <section className="kg-panel kg-hub" aria-label="Góc học tập">
    <div className="kg-hub-bar">
      <div className="kg-hub-today">
        <strong>Hôm nay · {short(today).slice(0,5)}</strong>
        <span>{!daily.length ? "Chưa lên lịch" : remaining.length
          ? "Còn " + remaining.length + "/" + daily.length + " việc · " + minutes + " phút"
          : "Đã xong " + daily.length + " việc"}</span>
      </div>
      <div className="kg-hub-actions">
        <button className={view === "today" ? "kg-primary" : "kg-secondary"}
          aria-expanded={view === "today"} onClick={() => setView(view === "today" ? null : "today")}>
          <CalendarDays size={16}/>Hôm nay
        </button>
        <button className={view === "review" ? "kg-primary" : "kg-secondary"}
          aria-expanded={view === "review"} onClick={() => setView(view === "review" ? null : "review")}>
          <Repeat2 size={16}/>Ôn tập{due.length > 0 && <b>{due.length}</b>}
        </button>
        <button className={view === "coach" ? "kg-primary" : "kg-secondary"}
          aria-expanded={view === "coach"} onClick={() => setView(view === "coach" ? null : "coach")}>
          <Sparkles size={16}/>AI Coach{coach.count > 0 && <b>{coach.count}</b>}
        </button>
      </div>
    </div>
    {view && view !== "coach" && <div className="kg-hub-line">
      <h3>{view === "today" ? "Kế hoạch ngày " + short(today) : "Ôn theo ngày"}</h3>
      <button className="kg-quiet" onClick={() => setView(null)}><X size={16}/>Đóng</button>
    </div>}
    {view === "coach" && coach.content}
    {view === "today" && <div className="kg-today-list">
      <section>
        <h4>Việc hôm nay · {daily.length - remaining.length}/{daily.length} đã xong</h4>
        {!daily.length && <p>Chưa có việc nào trong lịch hôm nay.</p>}
        {daily.map(task => <label key={task.id} className="kg-hub-row">
          <input type="checkbox" checked={task.done} disabled={disabled}
            onChange={event => setTaskDone(task.id, event.target.checked)} />
          <span>{task.title}</span><small>{task.minutes} phút</small>
        </label>)}
        <button className="kg-quiet" disabled={disabled} onClick={() => goToDay(today)}>Mở lịch và nhật ký hôm nay →</button>
      </section>
      <section>
        <h4>Cần ôn tập · {due.length} ngày</h4>
        {!due.length && <p>Không có ngày nào đến hạn ôn.</p>}
        {due.map(day => <button key={day.date} className="kg-hub-row" onClick={() => {
          setSelected(day.date);
          setView("review");
        }}>
          <span><strong>{short(day.date)}</strong> · {day.tasks.map(task => task.title).join(" · ") || "Nhật ký"}
            <small>{day.due < today ? "Quá hạn từ " + short(day.due) : "Đến hạn hôm nay"}</small>
          </span>
          <b>Ôn →</b>
        </button>)}
      </section>
    </div>}
    {view === "review" && <>
      {current ? <article key={current.date} className="kg-recall">
        <div className="kg-hub-line">
          {due.length > 1 ? <select aria-label="Chọn ngày ôn" value={current.date} onChange={e => setSelected(e.target.value)}>
            {due.map(day => <option key={day.date} value={day.date}>{short(day.date)} · {day.tasks.length ? day.tasks.length + " bài" : "Nhật ký"}</option>)}
          </select> : <strong>Ngày {short(current.date)}</strong>}
          <small>{current.due < today ? "Quá hạn từ " + short(current.due) : "Đến hạn hôm nay"}</small>
        </div>
        <ul>{current.tasks.map(t => <li key={t.id}>{t.title}</li>)}</ul>
        {entry && <details>
          <summary>Xem nhật ký</summary>
          <div className="kg-recall-notes">
            <JournalEntry entry={entry}/>
          </div>
        </details>}
        <h3>Bạn nhớ được bao nhiêu?</h3>
        <div className="kg-ratings">{ratings.map((label, rating) => {
          const review = nextReview(current.level, today, rating);
          return <button key={label} disabled={disabled} onClick={() => update(current.date, review,
            review.completed ? "Đã hoàn tất chu kỳ ôn tập." : "Lần ôn tiếp theo vào " + short(review.due))}>
            {label}<small>{review.completed ? "Kết thúc chu kỳ" : "Ôn lại " + short(review.due).slice(0,5)}</small>
          </button>;
        })}</div>
        <div className="kg-hub-line">
          <button className="kg-quiet" disabled={disabled} onClick={() => goToDay(current.date)}>Mở ngày này trong lịch</button>
          {toggle(current)}
        </div>
      </article> : <p>{queue.length ? "Đã ôn hết. Lần ôn tiếp theo vào " + short(queue[0].due) + "." : "Chưa có ngày cần ôn. Hoàn thành bài hoặc ghi nhật ký để được nhắc vào hôm sau."}</p>}
      {completed.length > 0 && <details>
        <summary>Đã hoàn tất chu kỳ ({completed.length})</summary>
        {completed.map(day => <div key={day.date} className="kg-hub-row">
          <span>Ngày {short(day.date)}</span>
          <button className="kg-quiet" disabled={disabled} onClick={() =>
            update(day.date, { level: 0, due: today }, "Đã thêm lại vào danh sách ôn hôm nay.")}>Ôn lại từ đầu</button>
        </div>)}
      </details>}
      {skipped.length > 0 && <details>
        <summary>Không cần ôn lại ({skipped.length})</summary>
        {skipped.map(day => <div key={day.date} className="kg-hub-row">
          <span>Ngày {short(day.date)}</span>{toggle(day)}
        </div>)}
      </details>}
    </>}
  </section>;
}
