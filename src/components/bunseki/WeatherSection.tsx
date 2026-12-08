import { InfoTile } from "@/components/bunseki/InfoTile";
import {
  formatTemps,
  shortWeather,
  temp,
  weatherEmoji,
} from "@/components/home/NationalWeather";
import type {
  getNationalWeather,
  NationalCityWeather,
} from "@/lib/todayWeather/national";

interface WeatherSectionProps {
  weather: Awaited<ReturnType<typeof getNationalWeather>>;
  prefWeather?: NationalCityWeather | null;
  region?: {
    readonly prefCode: number;
    readonly prefName: string;
    readonly city: string;
  };
}

const JMA_SOURCE = {
  text: "出典：気象庁ホームページ",
  url: "https://www.jma.go.jp/bosai/forecast/",
};

const JST_DT_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function formatReportDatetimeJst(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const parts = JST_DT_FORMATTER.formatToParts(dt);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

const TOKYO_PREF_CODE = 13;

export function WeatherSection({
  weather,
  prefWeather,
  region,
}: WeatherSectionProps) {
  const selectedCode = region?.prefCode ?? TOKYO_PREF_CODE;
  const selectedCityLabel = prefWeather
    ? `${prefWeather.city}（${prefWeather.areaName}）`
    : region
      ? `${region.city}（${region.prefName}）`
      : "東京（東京地方）";

  const tokyoFromNational =
    weather?.cities.find((c) => c.prefectureCode === TOKYO_PREF_CODE) ?? null;

  const cards: {
    code: number;
    label: string;
    city: NationalCityWeather | null;
    reportDatetime: string | null;
  }[] =
    selectedCode === TOKYO_PREF_CODE
      ? [
          {
            code: TOKYO_PREF_CODE,
            label: prefWeather
              ? `${prefWeather.city}（${prefWeather.areaName}）`
              : "東京（東京地方）",
            city: prefWeather ?? tokyoFromNational,
            reportDatetime: weather?.reportDatetime ?? null,
          },
        ]
      : [
          {
            code: selectedCode,
            label: selectedCityLabel,
            city:
              prefWeather ??
              weather?.cities.find((c) => c.prefectureCode === selectedCode) ??
              null,
            reportDatetime: weather?.reportDatetime ?? null,
          },
          {
            code: TOKYO_PREF_CODE,
            label: tokyoFromNational
              ? `${tokyoFromNational.city}（${tokyoFromNational.areaName}）`
              : "東京（東京地方）",
            city: tokyoFromNational,
            reportDatetime: weather?.reportDatetime ?? null,
          },
        ];
  const licenseDetails = (
    <details>
      <summary className="cursor-pointer font-medium hover:text-accent">
        利用条件
      </summary>
      <div className="mt-2 space-y-1.5 rounded-lg border border-theme-border bg-theme-subtle p-3 text-xs leading-relaxed">
        <p>
          気象庁ホームページのコンテンツは公共データ利用規約（第1.0版）に準拠。出典を記載し、加工した場合はその旨を記載する
        </p>
        <p>
          <a
            href="https://www.jma.go.jp/jma/kishou/info/coment.html"
            rel="noopener"
            className="font-medium text-accent hover:underline"
          >
            気象庁ホームページ利用規約
          </a>
        </p>
      </div>
    </details>
  );

  return (
    <section aria-labelledby="weather-heading" className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="weather-heading" className="text-xl font-bold">
            天気
          </h2>
          <span className="wg-chip">気象庁の予報</span>
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          出典：気象庁。予報をそのまま表示します。
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {cards.map(({ code, label, city, reportDatetime }) => {
          if (!city) {
            return (
              <InfoTile
                key={code}
                label={label}
                chips={["気象庁の予報"]}
                headline=""
                failed
                source={JMA_SOURCE}
                footerExtra={licenseDetails}
              />
            );
          }

          const emoji = weatherEmoji(city.today.weather);
          const headline = `${emoji ? `${emoji} ` : ""}${shortWeather(city.today.weather)}`;
          const sub = formatTemps(city.today, city.tomorrow, "range", city.pop);

          const rows: { label: string; value: string }[] = [
            { label: "今日の天気（全文）", value: city.today.weather },
          ];
          if (city.tomorrow) {
            rows.push({
              label: "明日",
              value: `${city.tomorrow.weather}（${temp(city.tomorrow.max)} / ${temp(city.tomorrow.min)}）`,
            });
          }
          if (reportDatetime) {
            rows.push({
              label: "発表",
              value: formatReportDatetimeJst(reportDatetime),
            });
          }

          return (
            <InfoTile
              key={code}
              label={label}
              chips={["気象庁の予報"]}
              headline={headline}
              sub={sub}
              rows={rows}
              baseDate={city.today.date}
              source={JMA_SOURCE}
              footerExtra={licenseDetails}
            />
          );
        })}
      </div>
    </section>
  );
}
