"use client";

import {
  useTransition,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

interface PlannerChoiceButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "onClick"
> {
  readonly href: string;
  readonly selected: boolean;
  readonly children: ReactNode;
}

/**
 * /houi/planner の条件切り替えボタン。
 *
 * `<a href>` にすると、クローラや UA 偽装スクレイパーが 本命星×用事×出発地×期間 の
 * 組合せを再帰的に辿り続ける（noindex, follow の動的 SSR 罠）。`<button>` にして
 * router.push で遷移することで、URL 同期・共有・再読込・戻る/進む・キーボード操作を
 * 維持したまま、クローラがリンクとして辿る経路を閉じる。
 */
export function PlannerChoiceButton({
  href,
  selected,
  children,
  ...props
}: PlannerChoiceButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <button
      {...props}
      type="button"
      data-planner-href={href}
      aria-pressed={selected}
      aria-busy={isPending || undefined}
      onClick={() => {
        startTransition(() => {
          router.push(href, { scroll: false });
        });
      }}
    >
      {children}
    </button>
  );
}
