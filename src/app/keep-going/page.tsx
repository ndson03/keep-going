import type { Metadata } from "next";
import { StudyDashboard } from "./study-dashboard";
import "./study.css";

export const metadata: Metadata = {
  title: "Keep Going · Lộ trình Fullstack",
  description: "Theo dõi lộ trình Java Spring Boot, check-in và điều chỉnh kế hoạch học tập.",
};

export default function KeepGoingPage() {
  return <StudyDashboard />;
}
