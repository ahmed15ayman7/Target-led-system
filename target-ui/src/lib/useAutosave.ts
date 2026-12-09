import { useEffect, useRef, useState } from "react";

const clock = () => { const d = new Date(), h = d.getHours(); return `${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`; };

/** Background saving: a field saves ~0.9 s after typing stops (or at once on blur); typing is never blocked. */
export function useAutosave(delay = 900) {
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [savedAt, setSavedAt] = useState<string | null>(null);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);
  const run = (fn: () => void) => { fn(); setSavedAt(clock()); };
  return {
    savedAt,
    schedule(key: string, fn: () => void) { clearTimeout(timers.current[key]); timers.current[key] = setTimeout(() => { delete timers.current[key]; run(fn); }, delay); },
    flush(key: string, fn: () => void) { clearTimeout(timers.current[key]); delete timers.current[key]; run(fn); },
    cancel(key: string) { clearTimeout(timers.current[key]); delete timers.current[key]; },
  };
}
