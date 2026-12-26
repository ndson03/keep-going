import { StudyDashboard } from "../study-dashboard";
import "../study.css";

export const metadata = { title: "Tổng quan lộ trình · Keep Going" };

export default function OverviewPage() {
  return <StudyDashboard view="overview" />;
}
