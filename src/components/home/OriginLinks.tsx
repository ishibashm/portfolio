import {
  CITY_ORIGINS,
  arbitrageHref,
  type Origin,
} from "@/lib/todayWeather/origin";

export function OriginLinks({
  origin,
  registered,
  arbitrage = false,
}: {
  origin: Origin;
  registered?: Origin | null;
  arbitrage?: boolean;
}) {
  return (
    <nav
      aria-label="表示の起点"
      className={`flex flex-wrap text-xs ${arbitrage ? "gap-2" : "gap-1.5"}`}
    >
      {(registered ? [registered, ...CITY_ORIGINS] : CITY_ORIGINS).map(
        (city) => {
          const selected = arbitrage
            ? city.lat === origin.lat && city.lon === origin.lon
            : city.slug === origin.slug;
          return (
            <a
              key={city.slug}
              href={arbitrage ? arbitrageHref(city) : `/?from=${city.slug}`}
              aria-current={selected ? "location" : undefined}
              className={`inline-flex min-h-9 items-center rounded-full border ${arbitrage ? "px-3" : "px-2.5"} ${selected ? "border-slate-900 dark:border-theme-border bg-slate-900 dark:bg-slate-700 text-white" : "border-theme-border dark:border-theme-border bg-theme-surface dark:bg-theme-surface text-ink dark:text-ink hover:bg-slate-100 dark:hover:bg-theme-subtle"}`}
            >
              {city.slug === "registered" ? `登録地：${city.name}` : city.name}
            </a>
          );
        },
      )}
    </nav>
  );
}
