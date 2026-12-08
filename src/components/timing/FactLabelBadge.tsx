import {
  FACT_BADGE_CLASS,
  FACT_LABEL_TEXT,
  type FactLabelKey,
} from "@/lib/timing/factLabels";

export function FactLabelBadge({
  label,
  className = "",
}: {
  label: FactLabelKey;
  className?: string;
}) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${FACT_BADGE_CLASS[label]} ${className}`.trim()}
    >
      {FACT_LABEL_TEXT[label]}
    </span>
  );
}
