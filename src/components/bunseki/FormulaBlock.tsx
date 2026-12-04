import { ServerMath } from "@/components/bunseki/ServerMath";
import type { Formula } from "@/lib/bunseki/methodologyTypes";

export function FormulaBlock({ formula }: { formula: Formula }) {
  return (
    <figure className="my-5 min-w-0 rounded-xl border border-theme-border bg-white p-4 text-slate-900 dark:bg-slate-900/90 dark:text-slate-100">
      {formula.title ? (
        <figcaption className="mb-2 text-sm font-semibold text-accent">
          {formula.title}
        </figcaption>
      ) : null}

      <div
        role="region"
        aria-label="数式（横にスクロールできます）"
        tabIndex={0}
        className="max-w-full overflow-x-auto rounded-lg bg-theme-subtle px-3 py-3 text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:bg-slate-950/60 dark:text-slate-100"
      >
        <ServerMath latex={formula.latex} displayMode />
      </div>

      <div className="mt-3 space-y-2 text-sm leading-relaxed">
        <p className="font-semibold text-slate-900 dark:text-slate-100">
          言葉での説明
        </p>
        <p className="text-ink-muted">{formula.plainExplanation}</p>
      </div>

      <div className="mt-3 max-w-full overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="mb-1.5 text-left text-xs font-semibold text-ink-muted">
            記号の意味
          </caption>
          <thead>
            <tr className="border-b border-theme-border bg-theme-subtle">
              <th scope="col" className="px-3 py-1.5 font-semibold">
                記号
              </th>
              <th scope="col" className="px-3 py-1.5 font-semibold">
                意味
              </th>
            </tr>
          </thead>
          <tbody>
            {formula.symbols.map((s) => (
              <tr key={s.symbol} className="border-b border-theme-border/60">
                <th
                  scope="row"
                  className="whitespace-nowrap px-3 py-1.5 font-mono text-xs font-medium"
                >
                  {s.symbol}
                </th>
                <td className="px-3 py-1.5 text-ink-muted">{s.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="mt-3 rounded-lg border border-theme-border/70 bg-theme-subtle/60 px-3 py-2 text-xs">
        <summary className="cursor-pointer font-medium text-accent">
          LaTeX を見る
        </summary>
        <pre className="mt-2 max-w-full overflow-x-auto rounded bg-white p-2 font-mono text-xs text-slate-900 dark:bg-slate-950 dark:text-slate-100">
          <code>{formula.latex}</code>
        </pre>
      </details>
    </figure>
  );
}
