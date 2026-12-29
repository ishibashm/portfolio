import type { Metadata } from "next";

/**
 * 管理者専用のお問い合わせ。ログインの判定は /admin と同じ（middleware）。
 *
 * formatDetection は、iOS の Safari が本文の電話番号や住所を勝手に
 * リンクへ変えるのを止めるため。届いた文は文字としてだけ見せる。
 */
export const metadata: Metadata = {
  title: "お問い合わせ（管理）",
  robots: { index: false, follow: false },
  formatDetection: { telephone: false, email: false, address: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
