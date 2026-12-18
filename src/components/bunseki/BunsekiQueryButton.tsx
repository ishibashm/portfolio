"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

interface BunsekiQueryButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "onClick"
> {
  readonly href: string;
  readonly children: ReactNode;
}

/**
 * /bunseki の条件の切り替え。<a href> にしないのは、クローラーがたどって
 * 条件の組み合わせ（期間×足×13系列×傾向線×県）を再帰的に踏むのを止めるため。
 * 押したあとの URL は正規の形でアドレス欄に入るので、共有・再読み込みはそのまま効く。
 * useRouter を使わないのは、頁の描画テスト（app router の外）で落ちるため。
 * そのぶん切り替えは頁の読み直しになる（Link の先読みもしない）。
 */
export function BunsekiQueryButton({
  href,
  children,
  ...props
}: BunsekiQueryButtonProps) {
  return (
    <button
      {...props}
      type="button"
      data-bunseki-href={href}
      onClick={() => window.location.assign(href)}
    >
      {children}
    </button>
  );
}
