import { StudyDashboard } from "../study-dashboard";
import "../study.css";

export const metadata = { title: "Ôn tập · Keep Going" };

export default function ReviewPage() {
  return <StudyDashboard view="review" />;
}
