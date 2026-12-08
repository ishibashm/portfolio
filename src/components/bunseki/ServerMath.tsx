import katex from "katex";

export interface RenderLatexOptions {
  throwOnError?: boolean;
  strict?: "ignore" | "error" | "warn";
}

export function renderLatex(
  latex: string,
  displayMode: boolean,
  options: RenderLatexOptions = {},
): string {
  return katex.renderToString(latex, {
    output: "htmlAndMathml",
    trust: false,
    throwOnError: options.throwOnError ?? false,
    strict: options.strict ?? "ignore",
    displayMode,
  });
}

export function ServerMath({
  latex,
  displayMode = false,
  className,
}: {
  latex: string;
  displayMode?: boolean;
  className?: string;
}) {
  let html: string | null = null;
  try {
    html = renderLatex(latex, displayMode, {
      throwOnError: false,
      strict: "ignore",
    });
  } catch {
    html = null;
  }

  if (html === null) {
    return (
      <code className="font-mono text-sm break-all text-slate-900 dark:text-slate-100">
        {latex}
      </code>
    );
  }

  if (displayMode) {
    return (
      <div className={className} dangerouslySetInnerHTML={{ __html: html }} />
    );
  }
  return (
    <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
