import type { Metadata } from "next";
import Link from "next/link";
import { Shield, ArrowLeft } from "lucide-react";
import { pageOpenGraph } from "@/lib/siteUrl";
import { EXTERNAL_TRANSMISSIONS } from "@/lib/externalTransmissions";
import { lineRegistrationOpen } from "@/lib/line/config";

const TITLE = "プライバシーポリシー";
const DESCRIPTION =
  "Cloud Paletteのプライバシーポリシーおよびクッキー、広告配信（Google AdSense等）、アクセス解析に関する取り扱い方針。";

export const metadata: Metadata = {
  alternates: { canonical: "/privacy" },
  title: TITLE,
  description: DESCRIPTION,
  openGraph: pageOpenGraph("/privacy", TITLE, DESCRIPTION),
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background text-ink py-12 px-4 md:px-8">
      {/* 幅は全画面で 1700px に揃える（1/3 と同じ理由）。 */}
      <div className="max-w-[1700px] mx-auto bg-theme-surface backdrop-blur-xl border border-theme-border rounded-3xl p-8 md:p-12 shadow-xl">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-accent hover:text-accent mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          トップページへ戻る
        </Link>

        <div className="flex items-center gap-3 mb-6 border-b border-theme-border pb-6">
          <div className="p-3 rounded-2xl bg-accent text-on-accent shadow-md">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-bold font-serif">
              プライバシーポリシー
            </h1>
            <p className="text-xs text-ink-muted mt-1">
              最終更新日: 2026年12月29日
            </p>
          </div>
        </div>

        <div className="space-y-6 text-sm text-ink leading-relaxed font-sans">
          <section>
            <h2 className="text-lg font-bold text-ink font-serif mb-2">
              1. 個人情報の収集と利用
            </h2>
            <p>
              Cloud
              Palette（以下「当サイト」）では、ユーザーの皆様がサービスをご利用になる際、お問い合わせやアカウント設定等を通じて、メールアドレス等の個人情報を収集する場合があります。収集した情報は、サービスの提供・運営・カスタマーサポートの目的にのみ使用いたします。
            </p>
            <p className="mt-2">
              お問い合わせフォームに入力した名前・メールアドレス・本文は、当サイトのデータベースに保存します。登録内容の一括削除では削除されません。
            </p>
            <p className="mt-2">
              当サイトのデータベースは、Supabaseのサービスを利用しており、日本国外（オーストラリアのシドニー）にあります。
            </p>
            <p className="mt-2">
              「しるべと会話で相談する」は提供を終了しており、この機能に入力した質問、会話履歴、相談メモ、人物プロフィールを外部の生成AIサービスへ送信していません。
            </p>
            <p className="mt-2 font-bold text-ink">案内役AIについて</p>
            <p className="mt-2">
              案内役の「質問する」欄に入力した質問、直近のやり取り、道具（このサイトの記事検索）の結果の一部は、回答を作るため、Cloudflare,
              Inc.（米国）のAI推論サービス（Workers
              AI）へ送信します。同社は、公表している規約上、送信された内容をAIモデルの学習に使わず、通常の推論では回答を返したあとに内容を保持しません。処理は同社のデータセンターで行われ、日本国外で処理される場合があります（個人情報の保護に関する制度が日本と異なる国を含みます）。
            </p>
            <p className="mt-2">
              氏名・住所・電話番号・メールアドレス・生年月日などの個人情報は入力しないでください。入力された場合は、AIへ送る前に取り除くよう努めますが、すべてを取り除けるとは限りません。
            </p>
            <p className="mt-2">
              会話の流れは、暗号化した状態でこのページの中にだけ保持し、当サイトのサーバーには保存しません。最後の送信から2時間を過ぎるか、「会話を終える」を押すと、続きの会話には使えなくなります。
            </p>
            <p className="mt-2">
              AIの回答は、記事や計算の結果に基づく参考情報です。記事に根拠がないことは「分かりません」とお答えします。1日の利用回数には上限があり、上限に達した日は、AIを使わない定型の案内になります。
            </p>
            <p className="mt-2">
              案内役の「引越しの方位と日取り」で入力した生年月日、出発地の市区町村、調べる期間は、結果を表示するためにブラウザのCookie（annai_move）に入れます。このCookieは案内役のページ（/annai以下）でだけ使い、最後に入力を送信してから30分で消えます。結果の画面の「入力を消す」を押すか、登録内容の一括削除をすると、その時点で消えます。
            </p>
            <p className="mt-2 font-bold text-ink">
              次回も条件を覚える機能について（同意された場合のみ）
            </p>
            <p className="mt-2">
              「次回も条件を覚える」を選んで「覚える」を押した場合に限り、本命星（1〜9）、出発地の都道府県、関心のある話題の区分、読んだ記事の識別子だけを、当サイトのデータベースに暗号化して保存し、ブラウザにランダムな識別子のCookie（annai_mem）を置きます。質問や回答の文章、生年月日、氏名、連絡先、IPアドレスは保存しません。
            </p>
            <p className="mt-2">
              利用目的は、次回の案内で条件の入力を省くことだけです。最後に使った日から90日（最長でも保存開始から1年）で、自動的に使えなくなり削除します。「記憶を見る・消す」のページ（
              <Link
                href="/annai/memory"
                className="text-accent underline font-semibold"
              >
                /annai/memory
              </Link>
              ）で、保存内容の確認・書き出し・削除がいつでもできます。Cookieを消した場合やブラウザを変えた場合は、その記憶は使えなくなり、期限で削除されます。削除や開示のご依頼は、お問い合わせページから、同ページに表示される記憶ID（末尾8桁）を添えてご連絡ください。
            </p>
            <p className="mt-2">
              同意しなくても、案内役のすべての機能をご利用いただけます。
            </p>
            <p className="mt-2 font-bold text-ink">
              これからの移動予定を覚える機能について（別の同意がある場合のみ）
            </p>
            <p className="mt-2">
              「これからの移動予定を覚える」を選んで保存した場合に限り、予定の日付（または候補の期間）、行き先の市区町村、目的の区分（引越し・旅行・その他）だけを、同じデータベースに暗号化して保存します。「出発地も覚える」にチェックした場合に限り、出発地の市区町村も一緒に保存します。住所の番地、予定の文章、過去の移動は保存しません。
            </p>
            <p className="mt-2">
              利用目的は、登録した予定について、その日の方位の吉凶やより良い候補日を案内することだけです。予定の日（期間ならその最終日）を過ぎたものは自動的に削除し、過去の記録としては残しません。「記憶を見る・消す」のページで、予定ごとの確認と削除がいつでもできます。この同意は「次回も条件を覚える」とは別です。
            </p>
            <p className="mt-2">
              同意しなくても、案内役のすべての機能をご利用いただけます。
            </p>
            <p className="mt-2">
              以前に「しるべと会話で相談する」で保存された会話、相談メモ、人物プロフィールは、利用した端末に、ログインして利用した場合はアカウントにも残っていることがあります。現在は、新しく保存することも、画面に表示することもありません。登録内容の一括削除ではアカウントと端末の両方から削除されます。
            </p>
            <p className="mt-2">
              以前の「結果を保存する」のご案内で、案内を表示した相談と「今はしない」を選んだ日時を記録していたCookie（cp_save_offer）は、現在は新しく記録することも、内容を利用することもありません。お使いの端末に残っている場合も、最後に記録した日から90日で自動的に消えます。ブラウザの設定で先に削除することもできます。
            </p>
            <p className="mt-2">
              ログインは、Googleアカウントのほか、メールアドレスに届くログイン用のリンクでも行えます（提供している場合）。メールアドレスは、ログインと、同意いただいた場合のお知らせに使います。
            </p>
            <p className="mt-2">
              現在、吉日のお知らせ（メール）の新しい設定は受け付けていません。吉日のお知らせは、ログインしたうえで、お知らせごとに同意のチェックを入れて設定した場合にだけお送りします。お知らせする日付・方位・何日前に送るか、同意した日時と同意した時点のポリシーの版を記録し、ログインに使っているメールアドレスへ送ります。生年月日はメールに書きません。メールの送信は、委託先のResend,
              Inc.（米国）のサービスを使って行います。同社に渡すのは、送信に必要な送り先のメールアドレスとメールの本文だけです（米国の個人情報保護の制度は日本と異なります）。お知らせは、メールの「お知らせを止める」のリンク、またはアカウントのページからいつでも止められ、設定済みのお知らせも取り消されます。お知らせの記録は吉日から30日を過ぎたら削除し、登録内容の一括削除ではお知らせと同意の記録も削除します。
            </p>
            <p className="mt-2 font-bold text-ink">
              公式LINEの「毎日吉方位」について（登録された場合のみ）
            </p>
            {!lineRegistrationOpen() && (
              <p className="mt-2">
                現在、「毎日吉方位」の登録は受け付けていません。以下は、登録を受け付けるときの取り扱いです。
              </p>
            )}
            <p className="mt-2">
              公式LINEのトークで本命星と出発地の登録を終えた場合に限り、次の内容を当サイトのデータベースに保存します。LINEの利用者識別子（照合用に元に戻せない形へ変換した値と、送信用に暗号化した値）、本命星（1〜9）、出発地（選んだ都市・都道府県・市区町村の名前とコード、その代表地点の経度）、配信の設定、最後に配信した日（はじめは登録した日）、登録と更新の日時です。友だち追加だけの方や、登録の途中の方の情報は、データベースに保存しません。
            </p>
            <p className="mt-2">
              生年月日や郵便番号をトークで送った場合は、本命星や市区町村を求めるためだけに使い、データベースには保存しません。住所の番地も保存しません。送った文章は、LINEのトークには残ります。
            </p>
            <p className="mt-2">
              利用目的は、今日の方位などのお尋ねに答えることと、毎朝の配信を設定した方へお届けすることだけです。返事と配信の内容（本命星・出発地の名前・方位の目安）は、LINEヤフー株式会社のサービスを通じてお送りします。
            </p>
            <p className="mt-2">
              毎朝の配信では、同じ日に2通送らないため、配信日、変換した識別子、再送を防ぐための番号、送信の結果、記録した日時を残します。この記録は35日を過ぎたら、1日1回の処理で削除します。登録した内容は、次のいずれかで削除するまで保存します。
            </p>
            <p className="mt-2">
              公式LINEのトークで「データ削除」と送ると、登録した内容と配信の記録を両方とも削除します。友だちをブロックした場合も、LINEから通知を受け取った時点で同じように削除します。毎朝の配信だけを止めるときは「配信停止」と送ってください（登録した内容は残ります）。サイトの登録内容の一括削除では、LINEに登録した内容は削除されません。
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-ink font-serif mb-2">
              2. 広告の配信について（Google AdSense等）
            </h2>
            <p>
              当サイトでは、第三者配信の広告サービス（Google
              AdSense等）を利用しています。広告配信事業者は、ユーザーの興味に応じた広告を表示するためにCookie（クッキー）を使用することがあります。
            </p>
            <p className="mt-2">
              Cookieを使用することにより、当サイトや他サイトへの過去のアクセス情報に基づいた広告の配信が可能となります。パーソナライズ広告を無効にする設定は、
              <a
                href="https://www.google.com/settings/ads"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent underline font-semibold mx-1"
              >
                Googleの広告設定
              </a>
              から行えます。Googleによる情報の使い方は
              <a
                href="https://policies.google.com/technologies/partner-sites"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent underline font-semibold mx-1"
              >
                Googleのサービスを使用するサイトやアプリから収集した情報のGoogleによる使用
              </a>
              に説明があります。
            </p>
            <p className="mt-2">
              欧州経済領域（EEA）・英国・スイスからのアクセスでは、同意をいただくまで広告のためのCookieを使わない設定にしています。同意の確認は、Googleが認定した同意管理の仕組みで行います。
            </p>
            <p className="mt-2">
              当サイトは、A8.netのアフィリエイトプログラム（成果報酬型の広告）に参加しています。掲載ページのリンクから商品やサービスを申し込むと、当サイトが紹介料を受け取ることがあります。アフィリエイトの広告枠には「広告」と表示します。紹介料の有無によって、方位の判定や記事の結論を変えることはありません。成果の確認のため、A8.netなどの提供元がCookie（クッキー）を使用することがあります。
            </p>
            <p className="mt-2">
              日本の電気通信事業法が定める外部送信について、広告配信のためにCookieをGoogle（AdSense）へ、成果の確認のためにCookieをアフィリエイトの提供元へ送ることがあります。送るのは広告と成果の確認に必要な識別子です。生年月日や出発地の座標は、広告のCookieには載せません。
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-ink font-serif mb-2">
              3. アクセス解析ツールについて
            </h2>
            <p>
              当サイトでは、サービスの利便性向上およびトラフィック分析のため、アクセス解析ツールを使用する場合があります。これらのツールはデータ収集のためにCookieを使用していますが、収集されるデータは匿名であり、個人を特定するものではありません。
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-ink font-serif mb-2">
              4. 外部への送信について（利用者情報の外部送信）
            </h2>
            <p>
              当サイトのページを表示すると、次の事業者へ、お使いのブラウザから情報が送信されることがあります（電気通信事業法の外部送信規律に基づく公表）。送信される情報は、主に、IPアドレス、ブラウザの種類などの端末の情報、表示したページまたは当サイトのURL、日時です。送られる範囲は事業者によって異なり、ページのURL全体が送られる場合と、当サイトのトップページのURLだけが送られる場合があります。事業者によっては、これに加えて参照元のURLや、Cookieなどの識別子が送信されます。
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-theme-border text-left">
                    <th className="py-2 pr-3 font-semibold">送信先</th>
                    <th className="py-2 pr-3 font-semibold">
                      送信されるページ・場面
                    </th>
                    <th className="py-2 font-semibold">目的</th>
                  </tr>
                </thead>
                <tbody>
                  {EXTERNAL_TRANSMISSIONS.map((t) => (
                    <tr
                      key={t.recipient}
                      className="border-b border-theme-border align-top"
                    >
                      <td className="py-2 pr-3">
                        <a
                          href={t.policy}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent underline"
                        >
                          {t.recipient}
                        </a>
                      </td>
                      <td className="py-2 pr-3">{t.where}</td>
                      <td className="py-2">{t.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2">
              上の表のうち、広告・アフィリエイト・動画・地図・Googleログインの事業者へ、生年月日・生まれ年と相談の内容を送ることはありません。ただし、生まれ年から決まる本命星、選んだ地域や日付、地図に表示した範囲は、次のように伝わることがあります。
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                入力した生まれ年、出発地の座標、検索欄に入れた住所や駅名などが、ページのURLに含まれることがあります。これらは、広告のプログラムを読み込む前にページのURLから取り除き、Google（AdSense）へ送信しないようにしています。取り除いた値は、画面の表示と再読み込みのために、お使いのブラウザの閲覧履歴の中に残ります。本命星と、選んだ都道府県・市区町村、日付は取り除かないため、URLの一部としてGoogle（AdSense）へ送信されることがあります。
              </li>
              <li>
                地図を表示すると、表示している範囲（出発地や出生地の周辺を含むことがあります）の画像を取得するため、その範囲が地図の配信元へ伝わります。
              </li>
            </ul>
            <p className="mt-2">
              登録した生年月日・出生地・出発地の座標は、お使いの端末（ブラウザ）に保存します。ログインして「サーバーにも保存する」を選んだ場合は、当サイトのサーバーを経由して、データベースの委託先であるSupabaseにも保存します。ログインして引越し先の候補を保存した場合は、判定に使った出発地の座標も、候補と一緒に同じデータベースへ保存します（このとき生年月日は保存しません）。これらは、登録内容の一括削除で削除できます。
            </p>
            <p className="mt-2">
              地図に登録した地点（名前・座標・物件ページのURL・メモ）は、お使いの端末に保存します。ログインしている間は、「サーバーにも保存する」を選んでいなくても、同じデータベースに保存します。ログインする前に登録した地点も、ログインして地図を開くと、URLとメモを含めて保存します。データベースに保存できる地点は50件までで、超えた分はお使いの端末にだけ残り、空きができると保存します。地点は、地図から1件ずつ削除できます。登録内容の一括削除では、データベースと、操作した端末の両方から削除します。ほかの端末に残った地点は、その端末でも削除してください。一度データベースに保存した地点が、ほかの端末から自動でデータベースに戻ることはありません。
            </p>
            <p className="mt-2">
              案内役の「質問する」欄に入力した内容は、上の表の事業者ではなく、当サイトのサーバーからCloudflare,
              Inc.へ送信します（1.の「案内役AIについて」をご覧ください）。
            </p>
            <p className="mt-2">
              住所や駅名で場所を検索すると、入力した文字を、当サイトのサーバーから国土地理院の住所検索へ送信します。候補を表示するため、入力の途中でも送信します。国土地理院の検索で場所が見つからないときなどは、OpenStreetMapの検索サービス（Nominatim）へ送信することもあります。検索を確定したときは、住所の表記を整えるため、入力した文字から読み取った都道府県と市区町村の名前だけを、当サイトのサーバーから株式会社Geoloniaの住所データの配布先へ送信することがあります。いずれの場合も、利用者のIPアドレスやCookieは送信しません。
            </p>
            <p className="mt-2">
              広告とアフィリエイトのCookieは、ブラウザの設定で削除・拒否できます（拒否しても、方位と日取りの計算はすべてご利用いただけます）。
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-ink font-serif mb-2">
              5. 免責事項
            </h2>
            <p>
              当サイトで提供する太陽時計算、方位・暦情報、不動産データ、株式・トレンド分析情報等のコンテンツについて、正確性・安全性を保証するものではありません。当サイトの情報を利用したことによって生じたトラブルや損害等について、当サイトは一切の責任を負いかねます。
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-ink font-serif mb-2">
              6. お問い合わせ
            </h2>
            <p>
              プライバシーポリシーに関するお問い合わせは、
              <Link
                href="/contact"
                className="text-accent underline font-semibold mx-1"
              >
                お問い合わせページ
              </Link>
              からお願いいたします。
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
