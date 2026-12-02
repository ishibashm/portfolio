import Link from "next/link";
import {
  GUIDE_PLAN_PURPOSE_LABELS,
  GUIDE_PLAN_PURPOSES,
  type GuidePlanPurpose,
} from "@/lib/guide/guideMemory";

export type PlanCityOption = { code: string; name: string };

export type RememberPlanFormProps = {
  today: string;
  start?: string;
  end?: string;
  destCode?: string;
  destName?: string;
  destOptions?: PlanCityOption[];
  originCode?: string;
  originName?: string;
  purpose?: GuidePlanPurpose;
  /** 行き先の候補が複数あったときの再選択 */
  destCandidates?: PlanCityOption[];
  originCandidates?: PlanCityOption[];
  notice?: string;
};

/**
 * 「これからの移動予定を覚える」の別同意フォーム（JS なし）。
 * 「出発地も覚える」は既定オフ。番地は持たない。
 */
export default function RememberPlanForm({
  today,
  start,
  end,
  destCode,
  destName,
  destOptions,
  originCode,
  originName,
  purpose = "move",
  destCandidates,
  originCandidates,
  notice,
}: RememberPlanFormProps) {
  const startValue = start && start >= today ? start : today;
  const endValue = end && end >= startValue ? end : startValue;

  return (
    <section
      aria-label="これからの移動予定を覚える"
      className="rounded-2xl border border-theme-border bg-theme-surface p-5 shadow-sm space-y-3"
    >
      <h2 className="text-base font-bold font-serif text-ink">
        これからの移動予定を覚える
      </h2>
      <p className="text-sm text-ink-muted">
        予定日と行き先を覚えておくと、「記憶を見る・消す」からその日の方位判定をすぐに見られます。日取りの探索や行き先探しは
        <Link
          href="/houi/planner"
          className="mx-1 font-semibold text-accent underline hover:text-ink"
        >
          吉方位取りプランナー
        </Link>
        が担当します。過去の移動は保存しません。
      </p>
      {notice && (
        <p role="alert" className="text-sm font-semibold text-theme-gold">
          {notice}
        </p>
      )}
      <form
        method="post"
        action="/annai/memory/plans/save"
        className="space-y-3 text-sm text-ink"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-ink-muted">開始日</span>
            <input
              type="date"
              name="start"
              required
              min={today}
              defaultValue={startValue}
              className="w-full rounded-xl border border-theme-border bg-theme-subtle px-3 py-2"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-bold text-ink-muted">
              終了日（単日なら開始日と同じ。最長31日）
            </span>
            <input
              type="date"
              name="end"
              min={today}
              defaultValue={endValue}
              className="w-full rounded-xl border border-theme-border bg-theme-subtle px-3 py-2"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-ink-muted">目的</span>
          <select
            name="purpose"
            defaultValue={purpose}
            className="w-full rounded-xl border border-theme-border bg-theme-subtle px-3 py-2"
          >
            {GUIDE_PLAN_PURPOSES.map((key) => (
              <option key={key} value={key}>
                {GUIDE_PLAN_PURPOSE_LABELS[key]}
              </option>
            ))}
          </select>
        </label>

        {destCandidates && destCandidates.length > 0 ? (
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-ink-muted">
              行き先の市区町村を1つ選んでください
            </legend>
            {destCandidates.map((c) => (
              <label key={c.code} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="dest"
                  value={c.code}
                  required
                  className="accent-accent"
                />
                <span>
                  {c.name}（{c.code}）
                </span>
              </label>
            ))}
          </fieldset>
        ) : destOptions && destOptions.length > 0 ? (
          <label className="block space-y-1">
            <span className="text-xs font-bold text-ink-muted">行き先</span>
            <select
              name="dest"
              defaultValue={destCode ?? destOptions[0]?.code}
              required
              className="w-full rounded-xl border border-theme-border bg-theme-subtle px-3 py-2"
            >
              {destOptions.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block space-y-1">
            <span className="text-xs font-bold text-ink-muted">
              行き先の市区町村
            </span>
            {destCode && <input type="hidden" name="dest" value={destCode} />}
            <input
              type="text"
              name="dest_name"
              defaultValue={destName ?? ""}
              required={!destCode}
              minLength={2}
              maxLength={40}
              placeholder="例：渋谷区"
              className="w-full rounded-xl border border-theme-border bg-theme-subtle px-3 py-2"
            />
          </label>
        )}

        {originCandidates && originCandidates.length > 0 ? (
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-ink-muted">
              出発地の市区町村を1つ選んでください
            </legend>
            {originCandidates.map((c) => (
              <label key={c.code} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="origin"
                  value={c.code}
                  className="accent-accent"
                />
                <span>
                  {c.name}（{c.code}）
                </span>
              </label>
            ))}
          </fieldset>
        ) : originCode ? (
          <>
            <input type="hidden" name="origin" value={originCode} />
            <p className="text-xs text-ink-muted">
              出発地の候補: {originName ?? originCode}
            </p>
          </>
        ) : (
          <label className="block space-y-1">
            <span className="text-xs font-bold text-ink-muted">
              出発地の市区町村（任意。「出発地も覚える」を入れたときだけ保存します）
            </span>
            <input
              type="text"
              name="origin_name"
              defaultValue={originName ?? ""}
              minLength={2}
              maxLength={40}
              placeholder="例：新宿区"
              className="w-full rounded-xl border border-theme-border bg-theme-subtle px-3 py-2"
            />
          </label>
        )}

        <label className="flex items-start gap-2 font-bold text-ink cursor-pointer">
          <input
            type="checkbox"
            name="consent"
            value="yes"
            className="mt-0.5 accent-accent focus-visible:outline-accent"
          />
          <span>これからの移動予定を覚える</span>
        </label>

        <label className="flex items-start gap-2 text-ink cursor-pointer">
          <input
            type="checkbox"
            name="remember_origin"
            value="yes"
            className="mt-0.5 accent-accent focus-visible:outline-accent"
          />
          <span>出発地の市区町村も覚える（任意・初期値はオフ）</span>
        </label>

        <div className="space-y-1.5 text-xs leading-relaxed text-ink-muted max-w-[70ch]">
          <p>次の項目だけを、当サイトのデータベースに暗号化して保存します。</p>
          <p className="font-semibold text-ink">
            ・予定の日付（または候補の期間）　・行き先の市区町村　・目的の区分（引越し・旅行・その他）
          </p>
          <p>
            「出発地も覚える」にチェックしたときだけ、出発地の市区町村も一緒に保存します。住所の番地、予定の文章、過去の移動は保存しません。
          </p>
          <p>
            目的は、登録した予定について、その日の方位の吉凶やより良い候補日を案内することだけです。予定の日（期間ならその最終日）を過ぎたものは自動的に削除し、過去の記録としては残しません。
          </p>
          <p>
            「
            <Link
              href="/annai/memory"
              className="font-semibold text-accent underline hover:text-ink"
            >
              記憶を見る・消す
            </Link>
            」のページで、予定ごとの確認と削除がいつでもできます。この同意は「次回も条件を覚える」とは別です。同意しなくても、案内役のすべての機能をご利用いただけます。
          </p>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            className="rounded-xl border border-theme-border bg-theme-subtle px-4 py-2 text-xs font-bold text-ink hover:border-accent hover:bg-theme-accent-soft"
          >
            この予定を覚える
          </button>
        </div>
      </form>
    </section>
  );
}
