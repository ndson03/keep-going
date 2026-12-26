import { useEffect, useState } from "react";

// Delay visual feedback only. Form locks and aria-busy still apply immediately.
export function useDelayedIndicator(pending: boolean) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!pending) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 200);
    return () => window.clearTimeout(timer);
  }, [pending]);
  return pending && visible;
}
