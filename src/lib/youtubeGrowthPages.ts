import { themeScript } from "@/lib/theme";

/**
 * YouTube 分析ツール（youtube-growth-weekly）の説明 3 頁。
 *
 * Google の認証アプリの審査に出す頁なので、page.tsx ではなく Route Handler
 * から HTML をそのまま返す。共通の layout は <head> に広告のタグを持ち、
 * 頁ごとには外せない。layout を通らなければ、広告・閲覧の計測・
 * サービスワーカーの登録・共通メニューのどれも入らない。画面内の移動
 * （next/link）の対象にもならず、ほかの頁から来ても必ず文書ごと読み直すので、
 * 前の頁の広告のプログラムが残ることもない。
 *
 * **body の文章とリンク先は審査に出す文面そのもの。**言い回しを直さない。
 * 審査のために置く頁で、引越しの方位とは関係がないので索引には載せない
 * （サイトマップの除外は next-sitemap.config.js の NOT_A_PAGE）。
 */
export const YOUTUBE_GROWTH_PAGES = {
  home: {
    title: "YouTube チャンネルの週次分析ツール | youtube-growth-weekly",
    description:
      "運営者が自分の YouTube チャンネルの視聴状況を週ごとに確認する、閲覧専用の個人用ツールの説明です。",
    canonical: "https://cloud-palette.com/youtube-growth",
    body: `<header>youtube-growth-weekly</header>
<nav><a href="/youtube-growth">ホーム</a><a href="/youtube-growth/privacy">プライバシーポリシー</a><a href="/youtube-growth/terms">利用条件</a></nav>
<main>
<h1>YouTube チャンネルの週次分析ツール</h1>
<p>youtube-growth-weekly は、Cloud Palette 運営者が、自分で管理する4つの YouTube チャンネルの視聴状況を週ごとに確認し、動画の改善に役立てるための個人用ツールです。運営者の端末で動きます。一般の方の利用登録や、ツールの配布は行っていません。</p>
<h2>できること</h2>
<p>運営者が Google アカウントで許可したチャンネルについて、データが届いている最新の7日間と、その前の7日間の数値を取得します。対象は、再生回数、平均再生率、視聴者維持率、流入元、サムネイルの表示回数とクリック率です。</p>
<p>取得した集計値は AI サービスに読ませ、週次の報告と動画の改善案の作成に使います。</p>
<h2>Google アカウントの権限を使う理由</h2>
<p>本ツールは YouTube API サービスを利用し、次の2つの閲覧権限だけを求めます。</p>
<ul>
<li><strong>youtube.readonly</strong>　許可されたチャンネルが正しいかを確かめ、投稿動画の一覧を取得するため</li>
<li><strong>yt-analytics.readonly</strong>　再生回数や視聴者維持率などの集計値を取得するため</li>
</ul>
<p>動画の投稿、編集、削除、コメントの書き込みは行いません。収益のデータを読む権限も求めません。</p>
<p>このページでは、ログインもデータの取得もできません。データの扱いは<a href="/youtube-growth/privacy">プライバシーポリシー</a>、利用の条件は<a href="/youtube-growth/terms">利用条件</a>をご覧ください。</p>
</main>
<footer>
<p>運営者　Cloud Palette 運営者<br>お問い合わせ　<a href="https://cloud-palette.com/contact">問い合わせフォーム</a></p>
<p>最終更新日　2027年1月2日</p>
</footer>`,
  },
  privacy: {
    title: "プライバシーポリシー | youtube-growth-weekly",
    description:
      "youtube-growth-weekly が取得する YouTube のデータ、使い方、外部サービスへの提供、保存と削除の方法です。",
    canonical: "https://cloud-palette.com/youtube-growth/privacy",
    body: `<header>youtube-growth-weekly</header>
<nav><a href="/youtube-growth">ホーム</a><a href="/youtube-growth/privacy">プライバシーポリシー</a><a href="/youtube-growth/terms">利用条件</a></nav>
<main>
<h1>プライバシーポリシー</h1>
<p>このページは、Cloud Palette 運営者（以下「運営者」）が使う youtube-growth-weekly（以下「本ツール」）でのデータの扱いを説明します。本ツールは YouTube API サービスを利用しています。本ツールを使い、Google アカウントで許可を行うのは運営者本人だけです。</p>

<h2>取得する情報</h2>
<p>運営者が許可した YouTube チャンネルについて、次の情報を取得します。</p>
<ul>
<li>チャンネルの名前、識別子などの基本情報</li>
<li>投稿動画の識別子</li>
<li>再生回数、平均再生率、視聴者維持率、流入元、サムネイルの表示回数とクリック率の集計値</li>
<li>Google が発行する認証情報</li>
</ul>
<p>使う権限は、YouTube アカウントの閲覧（youtube.readonly）と YouTube アナリティクスの閲覧（yt-analytics.readonly）の2つだけです。視聴者個人を特定する情報や、収益のデータは取得しません。</p>

<h2>使い方</h2>
<p>許可されたチャンネルが正しいかを確かめ、週ごとの視聴状況を比べて、動画の改善案を作るために使います。広告の配信、信用の判定、データの販売には使いません。</p>
<p>チャンネルや動画の内容は変更しません。サムネイルの表示回数とクリック率を受け取るため、必要な場合は Google 側に日次レポートの作成を登録します。</p>

<h2>外部サービスへの提供</h2>
<p>取得のための通信は、本ツールと Google の間で行います。</p>
<p>集計値は、週次の報告と改善案を作るために、外部の AI サービスに送って分析します。現在は Anthropic の Claude を使う設定で、OpenAI の Codex を使う場合もあります。送る情報は、チャンネルの名前と識別子、動画の識別子、上記の集計値です。Google の認証情報は、分析のための情報に含めません。</p>
<p>AI モデルの学習に使わせる目的では提供しません。送った情報の AI サービス側での扱いと保存期間は、各社の規約と、運営者の契約や設定によって決まります。</p>
<p>上記のほか、法令に基づく場合を除き、第三者には提供しません。集計値や報告をこのサイトに掲載することもありません。</p>
<p>Google API から受け取った情報の利用と、他のアプリへの転送には、限定使用の要件を含む <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API サービスのユーザーデータに関するポリシー</a>に従います。</p>

<h2>保存場所と保存期間</h2>
<ul>
<li><strong>認証情報とチャンネルの識別子</strong>　運営者の端末に、運営者だけが読める設定で保存します。次回以降の取得に使い、利用をやめて削除するまで保存します。</li>
<li><strong>集計値のファイル</strong>　運営者の端末に最新の1回分だけを保存し、次の取得で置き換えます。取得をやめた場合は、最後の取得から30日以内に削除します。</li>
<li><strong>分析の会話記録と報告</strong>　集計値の一部を含む記録が運営者の端末に残ります。以後の比較に必要な間保存し、不要になったら削除します。AI サービス側の記録は、各社の定めた期間に従います。</li>
</ul>

<h2>許可の取り消しと削除</h2>
<p>許可は、<a href="https://security.google.com/settings/security/permissions">Google のセキュリティ設定ページ</a>でいつでも取り消せます。取り消すと、本ツールは新しいデータを取得できなくなります。</p>
<p>許可を取り消した場合や、削除の求めがあった場合は、7日以内に、端末に保存した該当チャンネルの認証情報、集計値、分析の記録を削除します。AI サービスの会話履歴も、削除できるものは削除します。</p>
<p>本ツールのデータを削除しても、YouTube 上の動画やデータは消えません。YouTube 上のデータは、YouTube の画面で管理します。</p>

<h2>このページを見る方の情報</h2>
<p>本ツールは、このページを見る方の端末から情報を集めたり、Cookie を保存したりしません。サイト全体の Cookie や広告の扱いは、<a href="https://cloud-palette.com/privacy">cloud-palette.com のプライバシーポリシー</a>をご覧ください。</p>

<h2>関連するポリシーとお問い合わせ</h2>
<p>Google による情報の扱いは、<a href="https://www.google.com/policies/privacy">Google プライバシーポリシー</a>をご覧ください。</p>
<p>本ツールでの情報の扱いに関する質問、苦情、削除の求めは、<a href="https://cloud-palette.com/contact">問い合わせフォーム</a>で受け付けます。</p>
<p>データの扱いを変える場合は、このページを更新し、最終更新日を改めます。</p>
</main>
<footer>
<p>運営者　Cloud Palette 運営者<br>お問い合わせ　<a href="https://cloud-palette.com/contact">問い合わせフォーム</a></p>
<p>最終更新日　2027年1月2日</p>
</footer>`,
  },
  terms: {
    title: "利用条件 | youtube-growth-weekly",
    description:
      "youtube-growth-weekly の対象、YouTube 利用規約への同意、数値の見方、利用の終了方法です。",
    canonical: "https://cloud-palette.com/youtube-growth/terms",
    body: `<header>youtube-growth-weekly</header>
<nav><a href="/youtube-growth">ホーム</a><a href="/youtube-growth/privacy">プライバシーポリシー</a><a href="/youtube-growth/terms">利用条件</a></nav>
<main>
<h1>利用条件</h1>
<h2>対象</h2>
<p>youtube-growth-weekly（以下「本ツール」）は、Cloud Palette 運営者が、自分で管理する YouTube チャンネルを分析するためだけに使います。一般の方には提供していません。</p>
<h2>YouTube 利用規約への同意</h2>
<p>本ツールは YouTube API サービスを利用しています。本ツールを使うことで、利用者は <a href="https://www.youtube.com/t/terms">YouTube 利用規約</a>に拘束されることに同意したものとします。</p>
<p>データの扱いは、本ツールの<a href="/youtube-growth/privacy">プライバシーポリシー</a>に定めます。利用者は、使い始める前にその内容に同意するものとします。</p>
<h2>利用の範囲</h2>
<p>本ツールは閲覧のみを行います。動画の投稿、編集、削除、コメントの書き込みには使いません。認証情報を公開したり、第三者に使わせたりすることはできません。</p>
<h2>数値の見方</h2>
<p>集計日は米国太平洋時間を基準とします。数値の反映には時間がかかり、欠けや後日の修正が生じる場合があります。AI サービスが作る分析や改善案は YouTube が提供するものではなく、誤りを含む場合があります。</p>
<h2>利用の終了</h2>
<p>利用をやめるときは、<a href="/youtube-growth/privacy">プライバシーポリシー</a>の手順に沿って許可を取り消し、保存したデータを削除します。Google の仕様変更などにより、データを取得できなくなる場合があります。</p>
<h2>お問い合わせ</h2>
<p>本ツールに関するお問い合わせは、<a href="https://cloud-palette.com/contact">問い合わせフォーム</a>で受け付けます。</p>
</main>
<footer>
<p>運営者　Cloud Palette 運営者<br>お問い合わせ　<a href="https://cloud-palette.com/contact">問い合わせフォーム</a></p>
<p>最終更新日　2027年1月2日</p>
</footer>`,
  },
} as const;

export type YoutubeGrowthPage = keyof typeof YOUTUBE_GROWTH_PAGES;

/*
  色は globals.css の :root と :root.dark の写し。layout を通らないので
  共通の stylesheet は読めない。ずれはテストが見張る。
  幅はサイト共通の 1700px で、行の長さは段落の側で抑える。
*/
const STYLE = `
:root{color-scheme:light;--background:#faf7f2;--foreground:#171c2b;--wg-ink-muted:#4d5568;--wg-surface:#ffffff;--theme-border:#ddd6ca;--wg-accent:#1e3a6e;--wg-gold:#8a6216;--wg-gold-decor:#c9a54a}
:root.dark{color-scheme:dark;--background:#151722;--foreground:#f3efe8;--wg-ink-muted:#b2b8ca;--wg-surface:#1e2130;--theme-border:#383e56;--wg-accent:#8cb4ff;--wg-gold:#dfb968;--wg-gold-decor:#dfb968}
*{box-sizing:border-box}
body{margin:0 auto;max-width:1700px;padding:2rem clamp(1rem,4vw,3rem);background:var(--background);color:var(--foreground);font:1rem/1.9 system-ui,"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",Meiryo,sans-serif;overflow-wrap:anywhere}
header{color:var(--wg-gold);font-weight:700;letter-spacing:.02em}
nav{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem;padding:.5rem 0;border-bottom:2px solid var(--wg-gold-decor)}
nav a{padding:.5rem 0}
a{color:var(--wg-accent);text-underline-offset:.2em}
a:focus-visible{outline:2px solid var(--wg-gold-decor);outline-offset:3px}
main{margin:1.5rem 0;padding:clamp(1.25rem,3vw,3rem);background:var(--wg-surface);border:1px solid var(--theme-border);border-radius:12px}
h1,h2{font-family:"Hiragino Mincho ProN","Yu Mincho",YuMincho,"Noto Serif JP","Noto Serif CJK JP",serif;line-height:1.5;color:var(--wg-accent)}
h1{margin:0 0 1.5rem;font-size:1.65rem}
h2{margin:2.25rem 0 .75rem;padding-left:.75rem;border-left:4px solid var(--wg-gold-decor);font-size:1.2rem}
p,li{max-width:70ch}
ul{padding-left:1.5rem}
li{margin:.5rem 0}
footer{color:var(--wg-ink-muted);font-size:.9rem}
`;

export function renderYoutubeGrowthPage(page: YoutubeGrowthPage): string {
  const { title, description, canonical, body } = YOUTUBE_GROWTH_PAGES[page];
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="noindex, follow">
<script>${themeScript}</script>
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;
}

export function youtubeGrowthResponse(page: YoutubeGrowthPage): Response {
  return new Response(renderYoutubeGrowthPage(page), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
