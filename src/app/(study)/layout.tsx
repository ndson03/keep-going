import { StudyDashboard } from "../study-dashboard";
import "../study.css";

// Keep the active plan mounted across tabs. Each page supplies its own metadata.
export default function StudyLayout({ children }: { children: React.ReactNode }) {
  return <>
    <StudyDashboard />
    {children}
  </>;
}
