export interface TocItem {
  readonly id: string;
  readonly label: string;
}

export function MethodologyToc({
  items,
  title = "目次",
}: {
  items: ReadonlyArray<TocItem>;
  title?: string;
}) {
  return (
    <nav aria-label="目次" className="min-w-0">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
        {title}
      </p>
      <ol className="space-y-1.5 text-sm">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              className="block rounded px-2 py-1 text-ink-muted transition-colors hover:bg-theme-accent-soft hover:text-accent"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
