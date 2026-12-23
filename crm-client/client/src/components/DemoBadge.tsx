import { useAuth } from "@/contexts/AuthContext";

/**
 * A quiet marker so nobody mistakes the demo account's sample data for a real agency's book.
 * It shows only while the signed-in account is the demo one.
 */
export default function DemoBadge() {
  const { user } = useAuth();
  if (!user?.demo) return null;

  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-[60] rounded-full border border-amber-300 bg-amber-50/95 px-3 py-1 text-[11px] font-medium text-amber-900 shadow-sm dark:border-amber-700/60 dark:bg-amber-950/80 dark:text-amber-100">
      نسخة تجريبية · بيانات وهمية
      <span className="mx-1 opacity-40">|</span>
      Demo · sample data
    </div>
  );
}
