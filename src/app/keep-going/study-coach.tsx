import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Clock3, LoaderCircle, Sparkles, Undo2, X } from "lucide-react";
import { COACH_SCOPE, applyBatch, changeKey, displayDay, overloads, propose, validGap, type Change, type Proposal, type KnowledgeGap } from "@/src/lib/study-coach";
import { isRecord, studySettings, weekStart, type Plan } from "@/src/lib/study-plan";

type Props = {
  plan: Plan;
  today: string;
  version: number;
  selectionId: string;
  disabled: boolean;
  save: (plan: Plan, message: string) => Promise<boolean>;
};
type Report = { scope: typeof COACH_SCOPE; week: string; version: number; gaps: KnowledgeGap[] };
type History = { week: string; ignored: string[]; report?: Report; undo?: Change[] };

function read(key: string, week: string): History {
  const empty = { week, ignored: [] };
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    if (!isRecord(v)) return empty;
    const report = v.report;
    return {
      week,
      ignored: v.week === week && Array.isArray(v.ignored) ? v.ignored.filter(x => typeof x === "string") : [],
      report: isRecord(report) && report.scope === COACH_SCOPE && report.week === week && typeof report.version === "number"
        && Array.isArray(report.gaps) && report.gaps.every(validGap) ? report as Report : undefined,
      undo: Array.isArray(v.undo) && v.undo.every(x => isRecord(x) && isRecord(x.after)) ? v.undo as Change[] : undefined,
    };
  } catch { return empty; }
}

export function useStudyCoach({ plan, today, version, selectionId, disabled, save }: Props, close: () => void) {
  const key = "keep-going.coach.v1." + selectionId;
  const week = weekStart(today);
  const [history, setHistory] = useState(() => read(key,week));
  const [enabled,setEnabled] = useState<boolean>();
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  const [prompt,setPrompt] = useState("");
  const active = useRef<AbortController | null>(null);
  const report = history.report?.version === version && history.report.week === week
    && history.report.gaps.every(g => g.date >= today) ? history.report : undefined;
  const gaps = useMemo(() => report?.gaps.filter(g => !history.ignored.includes(g.topic)) ?? [],[report,history.ignored]);
  const proposals = useMemo(() => propose(plan,today,gaps),[plan,today,gaps]);
  const changes = [...proposals.values()];
  const types = studySettings(plan).taskTypes;
  const locked = disabled || loading;
  const [delays, setDelays] = useState<string[]>([]);
  useEffect(() => { setDelays([]); }, [version,week,today]);
  function batchFor(c: Proposal): Change[] {
    const { defer, ...main } = c;
    return defer && delays.includes(changeKey(defer)) ? [main,defer] : [main];
  }
  const batch = changes.flatMap(batchFor);

  useEffect(() => {
    setHistory(read(key,week));
    const controller = new AbortController();
    fetch("/api/study-coach", { signal: controller.signal, cache:"no-store" })
      .then(r => r.json()).then(v => setEnabled(v.enabled === true)).catch(() => {
        if (!controller.signal.aborted) setEnabled(false);
      });
    return () => { controller.abort(); active.current?.abort(); };
  },[key,week]);

  useEffect(() => {
    if (history.week !== week) return;
    try { localStorage.setItem(key,JSON.stringify(history)); }
    catch { setError("Trình duyệt không lưu được lịch sử Coach. Hoàn tác chỉ khả dụng trong phiên này."); }
  },[key,week,history]);

  async function analyze() {
    if (!enabled || loading || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/study-coach", { method:"POST", signal:controller.signal,
        headers: { "Content-Type":"application/json", "x-study-selection":selectionId, "x-study-version":String(version), "x-coach-consent":COACH_SCOPE },
        body: JSON.stringify({ prompt }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (!Array.isArray(data.gaps) || !data.gaps.every(validGap)) throw new Error("Kết quả AI không hợp lệ.");
      if (!controller.signal.aborted) setHistory(h => ({ ...h, report:{ scope:COACH_SCOPE,week,version,gaps:data.gaps } }));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Không thể phân tích.");
    } finally { if (active.current === controller) setLoading(false); }
  }

  async function accept(batch: Change[]) {
    if (locked) return;
    const chosen = batch.map(c => c.before ? c : { ...c, after:{ ...c.after,id:crypto.randomUUID() } });
    const next = applyBatch(plan,chosen);
    if (!next) return setError("Lịch không còn phù hợp. Hãy tải lại trang.");
    if (await save(next,"Đã cập nhật lịch học.")) {
      setError("");
      setHistory(h => ({...h,undo:chosen, report: report ? {
        ...report, version: version+1, gaps: report.gaps.filter(gap => !chosen.some(c =>
          !c.before && c.after.title === gap.topic.trim())),
      } : h.report}));
    }
  }
  async function undo() {
    if (!history.undo || locked) return;
    const next = applyBatch(plan,history.undo,true);
    if (!next) return setError("Có bài đã được sửa, xóa hoặc hoàn thành. Không thể hoàn tác an toàn.");
    if (await save(next,"Đã hoàn tác lần điều chỉnh gần nhất.")) {
      setError("");
      setHistory(h => ({...h,undo:undefined}));
    }
  }

  const content = <section className="kg-coach" aria-label="AI Coach">
    <div className="kg-coach-actions">
        {history.undo && <button className="kg-quiet" disabled={locked} onClick={undo}><Undo2 size={15}/>Hoàn tác lần cuối</button>}
        {enabled && <button className="kg-primary" disabled={locked} onClick={analyze}>
          {loading ? <LoaderCircle size={16} className="animate-spin"/> : <Sparkles size={16}/>}
          {loading ? "Đang phân tích…" : report ? "Phân tích lại với Gemini" : prompt.trim() ? "Gửi prompt và phân tích" : "Phân tích với Gemini"}
        </button>}
        {changes.length > 1 && <button className="kg-primary" disabled={locked} onClick={() => accept(batch)}>Áp dụng tất cả ({batch.length})</button>}
        <button className="kg-quiet kg-coach-close" onClick={close}><X size={16}/>Đóng</button>
    </div>
    {changes.length > 1 && overloads(plan,batch).map(w => <small className="kg-coach-warning" key={w}>Nếu áp dụng tất cả · {w}</small>)}
    {enabled === false && <p>Chưa cấu hình Gemini. Thêm <code>GEMINI_API_KEY</code> vào <code>.env.local</code> trên máy chủ và khởi động lại ứng dụng.</p>}
    {enabled && <label className="kg-coach-prompt">
      <span>Prompt bổ sung <small> · tùy chọn</small></span>
      <textarea value={prompt} maxLength={2000} rows={3} disabled={locked}
        placeholder="Ví dụ: tập trung kiểm tra phần kiến thức còn thiếu trong Spring Security"
        onChange={e => setPrompt(e.target.value)} />
    </label>}
    {error && <p role="alert">{error}</p>}
    {gaps.map(gap => {
      const c = proposals.get(gap.topic);
      if (!c) return null;
      const selected = batchFor(c);
      const defer = c.defer;
      return <article key={gap.topic}>
        <div className="kg-coach-meta">
          <strong>{gap.status === "blocked" ? "Đang vướng" : "Cần xác minh"}</strong>
          <small>Dữ liệu ngày {displayDay(gap.evidence)}</small>
        </div>
        <h4>{gap.topic}</h4>
        <p>{gap.reason}</p>
        <p><b>Kiến thức cần bổ sung</b> · {gap.description}</p>
        <div className="kg-coach-meta">
          <span>{displayDay(c.after.date)}</span>
          <span><Clock3 size={14}/>{c.after.minutes} phút · {types.find(t => t.id === c.after.slot)?.name}</span>
        </div>
        {defer && <label className="kg-coach-delay">
          <input type="checkbox" checked={selected.length > 1} disabled={locked} onChange={e => {
            const id = changeKey(defer);
            const checked = e.target.checked;
            setDelays(prev => checked ? [...prev,id] : prev.filter(k => k !== id));
          }}/>
          <span>Lùi “{defer.after.title}” ({defer.after.minutes} phút) sang {displayDay(defer.after.date)}
            <small>{defer.reason}</small>
          </span>
        </label>}
        {overloads(plan,selected).map(w => <small className="kg-coach-warning" key={w}>{w}</small>)}
        <div className="kg-hub-line">
    <div className="kg-coach-actions">
            <button className="kg-quiet" disabled={locked} onClick={() => setHistory(h => ({...h,ignored:[...h.ignored,gap.topic]}))}>Bỏ qua</button>
            <button className="kg-secondary" disabled={locked} onClick={() => accept(selected)}><Check size={15}/>
              {selected.length > 1 ? "Thêm và lùi bài" : "Thêm bài"}
            </button>
          </div>
        </div>
      </article>;
    })}
    {report && !gaps.length && !loading && <p>{report.gaps.length ? "Bạn đã ẩn các mục còn lại." : "Chưa tìm thấy phần kiến thức thiếu cần bổ sung."}</p>}
    {report && !!history.ignored.length && <button className="kg-quiet" disabled={locked} onClick={() => setHistory(h => ({...h,ignored:[]}))}>Hiện lại đề xuất đã bỏ qua</button>}
  </section>;
  return { count: changes.length, content };
}
