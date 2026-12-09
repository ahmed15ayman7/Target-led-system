import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Check } from "lucide-react";

const T = createContext<(m: string) => void>(() => {});
export const useToast = () => useContext(T);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ m: string; k: number } | null>(null);
  const toast = useCallback((m: string) => {
    const k = Date.now(); setMsg({ m, k });
    setTimeout(() => setMsg((c) => (c?.k === k ? null : c)), 3000);
  }, []);
  return (
    <T.Provider value={toast}>
      {children}
      {msg && (
        <div role="status" key={msg.k} className="animate-rise fixed bottom-6 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-control bg-ink px-4 py-2.5 text-[14px] font-medium text-bg shadow-pop">
          <Check size={16} className="text-ok" /> {msg.m}
        </div>
      )}
    </T.Provider>
  );
}
