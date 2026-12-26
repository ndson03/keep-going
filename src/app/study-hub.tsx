import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Expand, Minimize2 } from "lucide-react";
import { JournalPreview } from "./study-journal";
import { checkInsByDate, type DayReview, type Plan } from "@/src/lib/study-plan";
import { ratings, nextReview, reviewFor, studyDays } from "@/src/lib/study-review";

const short = (day: string) => day.split("-").reverse().join("/");

export function StudyReviewLoading() {
  return <div className="kg-review-layout" aria-hidden="true" inert>
    <aside className="kg-panel kg-review-list">
      <div className="kg-section-head">
        <div>
          <div className="kg-label"><span className="kg-skeleton">ÔN TẬP</span></div>
          <h2><span className="kg-skeleton">0 buổi cần ôn</span></h2>
        </div>
      </div>
      <div className="kg-review-items">
        {[75, 90, 60].map(width => <div key={width} className="kg-secondary">
          <strong className="kg-skeleton" style={{ width: width + "%" }}>Buổi học</strong>
          <small><span className="kg-skeleton">00/00/0000</span></small>
        </div>)}
      </div>
    </aside>
    <div className="kg-stack">
      <section className="kg-panel">
        <div className="kg-section-head">
          <div>
            <div className="kg-label"><span className="kg-skeleton">ĐẾN HẠN HÔM NAY</span></div>
            <h2><span className="kg-skeleton">Buổi học 00/00/0000</span></h2>
          </div>
          <span className="kg-quiet kg-skeleton">Mở trong lịch</span>
        </div>
        <div className="kg-task">
          <strong className="kg-skeleton">Nội dung buổi học</strong>
          <small><span className="kg-skeleton">00 phút</span></small>
        </div>
        <div className="kg-review-notes">
          <div className="kg-section-head">
            <h3><span className="kg-skeleton">Nhật ký</span></h3>
            <span className="kg-icon kg-skeleton" />
          </div>
          <div className="kg-log-preview">
            {[30, 95, 80, 55].map(width => <span key={width} className="kg-skeleton" style={{ width: width + "%", height: 15 }} />)}
          </div>
        </div>
      </section>
      <section className="kg-panel">
        <div className="kg-section-head">
          <h3><span className="kg-skeleton">Bạn nhớ được bao nhiêu?</span></h3>
          <span className="kg-quiet kg-skeleton">Không cần ôn lại</span>
        </div>
        <div className="kg-ratings">{ratings.map(label =>
          <span key={label} className="kg-secondary kg-skeleton">{label}<small>Ôn lại 00/00</small></span>)}</div>
      </section>
    </div>
  </div>;
}

type Props = {
  plan: Plan;
  today: string;
  disabled: boolean;
  days: ReturnType<typeof studyDays>;
  due: ReturnType<typeof studyDays>;
  update: (day: string, review: DayReview) => void;
};

export function StudyReview({ plan, today, disabled, days, due, update }: Props) {
  const [selected, setSelected] = useState("");
  const upcoming = days.filter(day => !day.skipped && !day.completed && day.due > today);
  const [expanded, setExpanded] = useState(false);
  const ExpandIcon = expanded ? Minimize2 : Expand;
  const completed = days.filter(day => day.completed);
  const skipped = Object.entries(plan.reviews ?? {}).filter(([, review]) => review.skipped)
    .map(([date, review]) => ({ date, ...review })).sort((a,b) => b.date.localeCompare(a.date));
  const current = due.find(t => t.date === selected) ?? due[0];
  const entry = current && checkInsByDate(plan)[current.date];
  function toggle({ date }: { date: string }) {
    const review = reviewFor(plan, date);
    return <button className="kg-quiet" disabled={disabled}
      aria-label={(review.skipped ? "Bật lại" : "Không cần ôn lại") + " ngày " + short(date)}
      onClick={() => update(date, { ...review, skipped: !review.skipped })}>
      {review.skipped ? "Bật lại" : "Không cần ôn lại"}
    </button>;
  }

  const wide = expanded && !!entry;
  return <div className="kg-body kg-stack">
    {current ? <div className="kg-review-layout" data-wide={wide}>
      <aside className="kg-panel kg-review-list">
        <div className="kg-section-head">
          <div>
            <div className="kg-label">ÔN TẬP</div>
            <h2>{due.length} buổi cần ôn</h2>
          </div>
        </div>
        <div className="kg-review-items">
          {due.map(day => <button key={day.date} className="kg-secondary"
            aria-pressed={day === current} onClick={() => setSelected(day.date)}>
            <strong>{day.tasks[0]?.title || "Nhật ký học tập"}</strong>
            <small>{short(day.date)}{day.tasks.length > 1 && " · " + day.tasks.length + " bài"}</small>
          </button>)}
        </div>
      </aside>
      <div className="kg-stack">
        <section className="kg-panel">
          <div className="kg-section-head">
            <div>
              <div className="kg-label">{current.due < today ? "QUÁ HẠN TỪ " + short(current.due) : "ĐẾN HẠN HÔM NAY"}</div>
              <h2>Buổi học {short(current.date)}</h2>
            </div>
            <Link className="kg-quiet" href={`/?day=${current.date}`}>Mở trong lịch <ArrowUpRight size={15} /></Link>
          </div>
          {current.tasks.map(task => <div className="kg-task" key={task.id}>
            <strong>{task.title}</strong><small>{task.minutes} phút</small>
          </div>)}
          {entry && <div className="kg-review-notes" key={current.date}>
            <div className="kg-section-head">
              <h3>Nhật ký</h3>
              <button className="kg-icon" aria-label={wide ? "Thu gọn nhật ký" : "Mở rộng nhật ký"}
                aria-expanded={wide} onClick={() => setExpanded(!wide)}><ExpandIcon size={16} /></button>
            </div>
            <JournalPreview entry={entry} expanded={wide} />
          </div>}
        </section>
        <section className="kg-panel">
          <div className="kg-section-head">
            <h3>Bạn nhớ được bao nhiêu?</h3>
            {toggle(current)}
          </div>
          <div className="kg-ratings">{ratings.map((label, rating) => {
            const review = nextReview(current.level, today, rating);
            return <button className="kg-secondary" key={label} disabled={disabled} onClick={() => update(current.date, review)}>
              {label}<small>{review.completed ? "Kết thúc chu kỳ" : "Ôn lại " + short(review.due).slice(0,5)}</small>
            </button>;
          })}</div>
        </section>
      </div>
    </div> : <section className="kg-panel">
      <div className="kg-label">ÔN TẬP</div>
      <h2>{upcoming.length ? "Đã ôn xong hôm nay" : "Chưa có bài cần ôn"}</h2>
      {!upcoming.length && <p className="kg-empty">Hoàn thành bài hoặc ghi nhật ký để được nhắc ôn vào hôm sau.</p>}
      {upcoming.length > 0 && <div className="kg-task-head"><h3>Lịch ôn sắp tới</h3></div>}
      {upcoming.map(day => <Link className="kg-task" key={day.date} href={`/?day=${day.date}`}>
        <strong>{day.tasks[0]?.title || "Nhật ký " + short(day.date)}</strong>
        <small>Ôn ngày {short(day.due)}</small>
      </Link>)}
    </section>}
    {completed.length > 0 && <details className="kg-panel kg-review-history">
      <summary>Đã hoàn tất chu kỳ ({completed.length})</summary>
      {completed.map(day => <div key={day.date} className="kg-task">
        <span>Ngày {short(day.date)}</span>
        <button className="kg-quiet" disabled={disabled} onClick={() =>
          update(day.date, { level: 0, due: today })}>Ôn lại từ đầu</button>
      </div>)}
    </details>}
    {skipped.length > 0 && <details className="kg-panel kg-review-history">
      <summary>Không cần ôn lại ({skipped.length})</summary>
      {skipped.map(day => <div key={day.date} className="kg-task">
        <span>Ngày {short(day.date)}</span>{toggle(day)}
      </div>)}
    </details>}
  </div>;
}
