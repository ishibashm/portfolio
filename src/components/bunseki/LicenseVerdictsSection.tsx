import { SOURCE_INFO as WATCHER_SOURCE_INFO } from "@/lib/bunseki/cabinetWatcher";
import { SOURCE_INFO as CPI_SOURCE_INFO } from "@/lib/bunseki/cpiItems";
import { SOURCE_INFO as LAND_PRICE_SOURCE_INFO } from "@/lib/bunseki/landPrice";
import {
  LICENSE_CHECKED_AT,
  LICENSE_VERDICTS,
  type LicenseVerdict,
} from "@/lib/bunseki/licenseVerdicts";
import { SOURCE_INFO as MLIT_HOUSING_SOURCE_INFO } from "@/lib/bunseki/mlitHousing";

const EXTRA_PUBLIC_VERDICTS: readonly LicenseVerdict[] = [
  {
    name: `${MLIT_HOUSING_SOURCE_INFO.name}（国土交通省）`,
    verdict: "載せた",
    basis: [
      {
        label: MLIT_HOUSING_SOURCE_INFO.termsLabel,
        url: MLIT_HOUSING_SOURCE_INFO.termsUrl,
      },
      {
        label: "国土交通省 不動産価格指数",
        url: MLIT_HOUSING_SOURCE_INFO.url,
      },
    ],
    condition: MLIT_HOUSING_SOURCE_INFO.note,
    contact: null,
    fee: null,
  },
  {
    name: `${LAND_PRICE_SOURCE_INFO.name}（国土交通省）`,
    verdict: "載せた",
    basis: [
      {
        label: LAND_PRICE_SOURCE_INFO.termsLabel,
        url: LAND_PRICE_SOURCE_INFO.termsUrl,
      },
      {
        label: "国土数値情報（都道府県地価調査）",
        url: LAND_PRICE_SOURCE_INFO.url,
      },
    ],
    condition: LAND_PRICE_SOURCE_INFO.note,
    contact: null,
    fee: null,
  },
  {
    name: `${WATCHER_SOURCE_INFO.name}（内閣府）`,
    verdict: "載せた",
    basis: [
      {
        label: WATCHER_SOURCE_INFO.termsLabel,
        url: WATCHER_SOURCE_INFO.termsUrl,
      },
      {
        label: "内閣府 景気ウォッチャー調査",
        url: WATCHER_SOURCE_INFO.url,
      },
    ],
    condition: WATCHER_SOURCE_INFO.note,
    contact: null,
    fee: null,
  },
  {
    name: `${CPI_SOURCE_INFO.name}（総務省統計局）`,
    verdict: "載せた",
    basis: [
      {
        label: CPI_SOURCE_INFO.termsLabel,
        url: CPI_SOURCE_INFO.termsUrl,
      },
      {
        label: "総務省統計局 消費者物価指数",
        url: CPI_SOURCE_INFO.url,
      },
    ],
    condition: CPI_SOURCE_INFO.note,
    contact: null,
    fee: null,
  },
];

export function LicenseVerdictsSection() {
  const included = [
    ...LICENSE_VERDICTS.filter((item) => item.verdict === "載せた"),
    ...EXTRA_PUBLIC_VERDICTS,
  ];
  const omitted = LICENSE_VERDICTS.filter(
    (item) => item.verdict === "載せない",
  );
  const ordered = [...included, ...omitted];

  return (
    <details id="license" className="wg-card p-4 sm:p-5">
      <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
        出典と規約の判定
        <span className="ml-2 text-xs font-normal text-ink-muted">
          確認日：{LICENSE_CHECKED_AT}（載せた {included.length} 件／載せない{" "}
          {omitted.length} 件）
        </span>
      </summary>
      <div className="mt-4 space-y-3 text-xs">
        <p className="leading-relaxed text-ink-muted">
          配信元の一次規約を確認し、無償掲載の条件が明確な指標だけを載せています。日経平均・S&amp;P500・VIX指数・TOPIX・ダウ・ナスダック・SOX・金・ビットコインの値や、それを使った統計は載せていません。
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-theme-border text-left text-ink-muted">
                <th scope="col" className="p-2 font-semibold">
                  指標
                </th>
                <th scope="col" className="p-2 font-semibold">
                  判定
                </th>
                <th scope="col" className="p-2 font-semibold">
                  根拠URL
                </th>
                <th scope="col" className="p-2 font-semibold">
                  条件
                </th>
                <th scope="col" className="p-2 font-semibold">
                  申請先
                </th>
                <th scope="col" className="p-2 font-semibold">
                  費用
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-theme-border/60">
              {ordered.map((item) => (
                <tr key={item.name}>
                  <th
                    scope="row"
                    className="whitespace-nowrap p-2 text-left font-semibold align-top"
                  >
                    {item.name}
                  </th>
                  <td className="whitespace-nowrap p-2 align-top">
                    <span
                      className={
                        item.verdict === "載せた"
                          ? "rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-semibold text-accent"
                          : "rounded border border-theme-border bg-theme-subtle px-1.5 py-0.5 font-medium text-ink-muted"
                      }
                    >
                      {item.verdict}
                    </span>
                  </td>
                  <td className="p-2 align-top">
                    <ul className="space-y-1">
                      {item.basis.map((b) => (
                        <li key={`${item.name}-${b.url}-${b.label}`}>
                          <a
                            href={b.url}
                            rel="noopener"
                            className="font-medium text-accent hover:underline"
                          >
                            {b.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="p-2 leading-relaxed text-ink-muted align-top">
                    {item.condition}
                  </td>
                  <td className="p-2 leading-relaxed text-ink-muted align-top">
                    {item.contact ?? "—"}
                  </td>
                  <td className="p-2 leading-relaxed text-ink-muted align-top">
                    {item.fee ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}
