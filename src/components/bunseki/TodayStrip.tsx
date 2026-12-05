import {
  formatTemps,
  shortWeather,
  weatherEmoji,
} from "@/components/home/NationalWeather";
import { cpAnxW, formatOneDecimal } from "@/lib/bunseki/cpAnxW";
import type { MarketSnapshot } from "@/lib/bunseki/marketSources";
import { formatPlain } from "@/lib/bunseki/marketStats";
import type { FetchResult, Obs } from "@/lib/bunseki/marketTypes";
import type { TodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import type {
  getNationalWeather,
  NationalCityWeather,
} from "@/lib/todayWeather/national";

interface TodayStripProps {
  calendar: TodayCalendarSummary;
  weather: Awaited<ReturnType<typeof getNationalWeather>>;
  prefWeather?: NationalCityWeather | null;
  cityLabel?: string;
  snapshot: MarketSnapshot;
  wti?: FetchResult<readonly Obs[]>;
}

function latestTileValue(snapshot: MarketSnapshot, id: string): string {
  const tile = snapshot.tiles.find((t) => t.info.id === id);
  if (!tile || !tile.result.ok || tile.result.data.obs.length === 0) {
    return "取得できませんでした";
  }
  const obs = tile.result.data.obs;
  const last = obs[obs.length - 1];
  return `${formatPlain(last.value, tile.info.digits)}${tile.info.unit}`;
}

function latestCpAnxW(snapshot: MarketSnapshot): string {
  if (!snapshot.cot.ok) return "取得できませんでした";
  const rows = snapshot.cot.data["1170E1"];
  if (rows.length === 0) return "取得できませんでした";
  const lastDate = rows[rows.length - 1].date;
  const res = cpAnxW(snapshot.cot.data, lastDate);
  if (!res) return "計算待ち";
  return `${formatOneDecimal(res.value)}／100`;
}

function latestWtiValue(wti: FetchResult<readonly Obs[]> | undefined): string {
  if (!wti || !wti.ok || wti.data.length === 0) {
    return "取得できませんでした";
  }
  const last = wti.data[wti.data.length - 1];
  return `${formatPlain(last.value, 2)}ドル`;
}

export function TodayStrip({
  calendar,
  weather,
  prefWeather,
  cityLabel = "東京",
  snapshot,
  wti,
}: TodayStripProps) {
  const cityWeather =
    prefWeather ?? weather?.cities.find((c) => c.prefectureCode === 13);
  const weatherText = cityWeather
    ? `${weatherEmoji(cityWeather.today.weather)} ${shortWeather(cityWeather.today.weather)} ${formatTemps(cityWeather.today, cityWeather.tomorrow, "range", cityWeather.pop)}`
    : "取得できませんでした";

  const koyomiText = [calendar.rokuyo, ...calendar.luckyLabels].join("・");

  const items: { label: string; value: string }[] = [
    { label: "日盤中宮", value: calendar.centerStarName },
    { label: "今日の暦", value: koyomiText || calendar.rokuyo },
    { label: `${cityLabel}の天気`, value: weatherText },
    { label: "ドル円", value: latestTileValue(snapshot, "usdjpy") },
    { label: "米10年債", value: latestTileValue(snapshot, "us10y") },
    { label: "日本10年債", value: latestTileValue(snapshot, "jp10y") },
    { label: "原油WTI", value: latestWtiValue(wti) },
    { label: "CP-ANX-W", value: latestCpAnxW(snapshot) },
  ];

  return (
    <section aria-label="今日の値" className="wg-card p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <span className="text-xs font-semibold text-ink-muted">
          今日の値（{calendar.date}）
        </span>
        {items.map((item) => (
          <div
            key={item.label}
            className="wg-chip inline-flex items-baseline gap-1"
          >
            <span className="text-xs text-ink-muted">{item.label}</span>
            <span className="text-xs font-semibold tabular-nums">
              {item.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
