import { coreRouteLabel } from "@/lib/siteStructure";

/**
 * 外部送信の公表（電気通信事業法 27 条の 12）。
 *
 * ブラウザから第三者へ実際に出ていく先だけを書く。サーバーが代わりに
 * 取りに行くもの（気象庁の予報、住所の検索）は利用者の端末から送られない
 * ので、ここには入れない。**新しく外部の部品を足したら、ここに 1 行足す**
 * （__tests__/privacyExternalTransmissions.test.ts が実装と突き合わせる）。
 * /privacy の「外部への送信について」の表がこれを読む。
 */
export const EXTERNAL_TRANSMISSIONS: {
  recipient: string;
  where: string;
  purpose: string;
  policy: string;
}[] = [
  {
    recipient: "Google LLC（Google AdSense）",
    where:
      "当サイトの各ページ。広告枠がないページでも、全ページ共通の部分で広告のプログラムを読み込むため、ページを開いた時点で通信します",
    purpose: "広告の配信、表示回数・クリックの計測、不正なクリックの防止",
    policy: "https://policies.google.com/privacy",
  },
  {
    recipient: "株式会社ファンコミュニケーションズ（A8.net）",
    where: "アフィリエイトの広告枠があるページ",
    purpose: "広告の表示とお申し込みの成果の計測",
    policy: "https://www.a8.net/privacy.html",
  },
  {
    recipient: "楽天グループ株式会社（楽天アフィリエイト）",
    where:
      "楽天市場の広告バナーがある記事。バナーを押さなくても、記事を表示した時点で画像を読み込みます",
    purpose: "広告バナーの画像の表示",
    policy: "https://privacy.rakuten.co.jp/",
  },
  {
    recipient: "Google LLC（YouTube）",
    where:
      "動画を載せた記事と、記事の一覧。動画を載せた記事では、再生ボタンを押さなくても、記事を開いた時点か動画の近くまで読み進めた時点でプレーヤーを読み込みます。一覧ではサムネイル画像を読み込みます",
    purpose: "動画のサムネイルとプレーヤーの表示、動画の再生",
    policy: "https://policies.google.com/privacy",
  },
  {
    recipient: "国土地理院（地理院タイル）",
    where: "地図を表示するページ",
    purpose: "地図画像の配信（表示している範囲の画像を取得します）",
    policy: "https://maps.gsi.go.jp/help/termsofuse.html",
  },
  {
    recipient:
      "国土交通省（ハザードマップポータルサイト、disaportaldata.gsi.go.jp）",
    where: `「${coreRouteLabel("/relocation/arbitrage")}」の地図で、「洪水」「土砂」「津波」「高潮」か「土地を調べる」を選んだとき。選択はお使いの端末に残り、消すまでは次に地図を開いたときも読み込みます`,
    purpose:
      "災害の想定区域などの地図画像の配信（表示している範囲の画像を取得します）",
    policy:
      "https://disaportal.gsi.go.jp/hazardmapportal/hazardmap/copyright/copyright.html",
  },
  {
    recipient: "Google LLC（Googleログイン、accounts.google.com）",
    where:
      "ログインページ。ログインのボタンを押さなくても、ページを開いた時点で読み込みます",
    purpose: "Googleアカウントでログインするボタンの表示と、ログインの処理",
    policy: "https://policies.google.com/privacy",
  },
  {
    recipient: "Supabase（認証とデータベースの委託先）",
    where: "ログイン、ログイン中の設定の保存",
    purpose: "ログインの認証と、アカウントに保存する設定の管理",
    policy: "https://supabase.com/privacy",
  },
];
