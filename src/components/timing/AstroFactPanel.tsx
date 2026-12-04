import {
  ASTRO_FACT_RANGE,
  astroFactsForMonth,
  isAstroFactYearCovered,
  type AstroFactKind,
  type AstroFactRow,
} from "@/lib/timing/astroFacts";
import {
  ASTRO_INTERPRETATIONS,
  ASTRO_INTERPRETATION_NOTE,
  ASTRO_NON_INTERFERENCE_NOTE,
  ASTRO_PANEL_INTRO,
  ASTRO_PANEL_NO_INPUT_NOTE,
  ASTRO_PANEL_TITLE,
  ASTRO_RETROGRADE_EXPLANATION,
  ASTRO_SOURCE_LINKS,
  ASTRO_SOURCE_NOTE,
  type AstroInterpretationKey,
} from "@/lib/timing/astroInterpretations";
import { FACT_BADGE_CLASS, FACT_FRAME_CLASS } from "@/lib/timing/factLabels";
import { FactLabelBadge } from "@/components/timing/FactLabelBadge";

export const ASTRO_KIND_LABEL: Record<AstroFactKind, string> = {
  retrograde: "逆行",
  eclipse: "食",
  ingress: "黄経の入り",
};

function AstroFactListItem({ row }: { row: AstroFactRow }) {
  return (
    <li className="space-y-1 border-b border-theme-border/60 pb-2.5 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${FACT_BADGE_CLASS.official}`}
        >
          {ASTRO_KIND_LABEL[row.kind]}
        </span>
        <span className="text-sm font-bold text-ink">{row.title}</span>
      </div>
      <p className="text-xs leading-relaxed text-ink-muted">{row.detail}</p>
    </li>
  );
}

export function AstroSourceNotes() {
  return (
    <div className="space-y-2 text-xs leading-relaxed text-ink-muted">
      <p className="max-w-[70ch]">{ASTRO_RETROGRADE_EXPLANATION}</p>
      <p className="max-w-[70ch]">{ASTRO_SOURCE_NOTE}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {ASTRO_SOURCE_LINKS.map((link) => (
          <li key={link.url}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline hover:opacity-80"
            >
              {link.label}
            </a>
            {link.note ? `（${link.note}）` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AstroInterpretationDetails({
  keys,
}: {
  keys: readonly AstroInterpretationKey[];
}) {
  return (
    <details className={`rounded-xl p-4 ${FACT_FRAME_CLASS.fortune}`}>
      <summary className="cursor-pointer text-xs font-bold">
        西洋占星術での伝統的な読み方を開く（占い上の参考）
      </summary>
      <div className="mt-3 space-y-3">
        <FactLabelBadge label="fortune" />
        <p className="max-w-[70ch] text-xs leading-relaxed">
          {ASTRO_INTERPRETATION_NOTE}
        </p>
        {keys.length > 0 && (
          <ul className="space-y-2 text-xs leading-relaxed">
            {keys.map((key) => (
              <li key={key} className="max-w-[70ch]">
                {ASTRO_INTERPRETATIONS[key]}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

export function AstroFactPanel({
  year,
  month,
  headingLevel = 2,
}: {
  year: number;
  month: number;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const covered = isAstroFactYearCovered(year);
  const allRows = covered ? astroFactsForMonth(year, month) : [];
  const mainRows = allRows.filter((r) => r.tier !== "outer");
  const outerRows = allRows.filter((r) => r.tier === "outer");
  const initialRows = mainRows.slice(0, 5);
  const extraRows = mainRows.slice(5);

  const interpretationKeys: AstroInterpretationKey[] = [];
  for (const row of allRows) {
    if (
      row.interpretationKey &&
      !interpretationKeys.includes(row.interpretationKey)
    ) {
      interpretationKeys.push(row.interpretationKey);
    }
  }

  return (
    <section className="rounded-2xl border border-theme-border bg-theme-surface p-5 space-y-4">
      <header className="space-y-1.5">
        <Heading className="text-lg font-bold font-serif text-ink">
          {ASTRO_PANEL_TITLE}
        </Heading>
        <p className="max-w-[70ch] text-xs leading-relaxed text-ink">
          {ASTRO_PANEL_INTRO}
        </p>
        <p className="max-w-[70ch] text-xs text-ink-muted">
          {ASTRO_PANEL_NO_INPUT_NOTE}
        </p>
      </header>

      <div className={`rounded-xl p-4 space-y-3 ${FACT_FRAME_CLASS.astro}`}>
        <FactLabelBadge label="astro" />

        {!covered ? (
          <p className="text-xs leading-relaxed">
            この年の天文データはまだ用意していません（対象は
            {ASTRO_FACT_RANGE.fromYear}〜{ASTRO_FACT_RANGE.toYear}年）。
          </p>
        ) : allRows.length === 0 ? (
          <p className="text-xs leading-relaxed">
            この月は対象の出来事がありません。
          </p>
        ) : (
          <div className="space-y-3">
            {initialRows.length > 0 ? (
              <ul className="space-y-2.5">
                {initialRows.map((row) => (
                  <AstroFactListItem key={row.id} row={row} />
                ))}
              </ul>
            ) : (
              <p className="text-xs leading-relaxed">
                この月は対象の出来事がありません。
              </p>
            )}

            {extraRows.length > 0 && (
              <details className="pt-1">
                <summary className="cursor-pointer text-xs font-bold text-accent hover:underline">
                  この月の記録をすべて開く（ほか {extraRows.length} 件）
                </summary>
                <ul className="mt-3 space-y-2.5">
                  {extraRows.map((row) => (
                    <AstroFactListItem key={row.id} row={row} />
                  ))}
                </ul>
              </details>
            )}

            {outerRows.length > 0 && (
              <details className="border-t border-theme-border/60 pt-2">
                <summary className="cursor-pointer text-xs font-bold text-accent hover:underline">
                  外惑星（天王星・海王星・冥王星）を表示（{outerRows.length}{" "}
                  件）
                </summary>
                <ul className="mt-3 space-y-2.5">
                  {outerRows.map((row) => (
                    <AstroFactListItem key={row.id} row={row} />
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </div>

      <AstroSourceNotes />

      <AstroInterpretationDetails keys={interpretationKeys} />

      <p className="text-xs text-ink-muted">{ASTRO_NON_INTERFERENCE_NOTE}</p>
    </section>
  );
}
