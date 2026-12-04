-- 多角的な分析 /bunseki の MVP で使う 6 表（設計書 2026-11-29 multi-angle-analysis-platform 5.2 節）。
--
-- **まだ当てない。**石橋さん本人の OK が出るまで、dry-run も apply もしない。
-- 当てるときは Actions → Apply additive SQL → file にこのファイル名 → まず dry-run。
-- 当てたあと prisma/schema.prisma に同じ 6 表のモデルを足すこと（足さないと、
-- 次の run-seed の db push がスキーマに無い表として消す。db-apply-sql.yml の注意）。
--
-- 足すだけの DDL。二度当てても同じ結果になる（CREATE ... IF NOT EXISTS のみ）。
-- 計測値の列には DEFAULT を置かない。「0」と「取れなかった」を混ぜないため
-- （20260907_add_market_daily_summary.sql と同じ流儀）。時刻の列だけ既定値を持つ。
-- 個人情報は 1 列も持たない。
--
-- 週・月・日の値は別の表に分ける。「不安のものさし」は週（CP-ANX-W）と
-- 月（CP-ANX-M）だけで、日次の登録と、未確定の行に仮の数値を入れることを
-- CHECK 制約で DB の側から断る。

BEGIN;

-- マスター: 一宮・名勝（powerSpots.json）と ja.wikipedia の記事名の対応
CREATE TABLE IF NOT EXISTS bunseki_spot_wiki_map (
  spot_qid       TEXT        NOT NULL,
  spot_name      TEXT        NOT NULL,
  basis          TEXT        NOT NULL,
  pref           TEXT        NOT NULL,
  ja_wiki_title  TEXT        NOT NULL,
  resolved_at    TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (spot_qid)
);

-- 日次: Wikimedia の日ごとの閲覧数。取れなかった日は行を作らない
CREATE TABLE IF NOT EXISTS bunseki_spot_daily_views (
  view_date   DATE        NOT NULL,
  spot_qid    TEXT        NOT NULL,
  views       INTEGER     NOT NULL CHECK (views >= 0),
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (view_date, spot_qid)
);
CREATE INDEX IF NOT EXISTS bunseki_spot_daily_views_spot_date_idx
  ON bunseki_spot_daily_views (spot_qid, view_date);

-- 週次: CFTC 建玉明細（TFF）
CREATE TABLE IF NOT EXISTS bunseki_cftc_weekly (
  report_date         DATE             NOT NULL,
  contract_code       TEXT             NOT NULL,
  contract_name       TEXT             NOT NULL,
  source_report_type  TEXT             NOT NULL,
  trader_group        TEXT             NOT NULL,
  open_interest       INTEGER          NOT NULL CHECK (open_interest >= 0),
  long_positions      INTEGER          NOT NULL,
  short_positions     INTEGER          NOT NULL,
  net_ratio           DOUBLE PRECISION NOT NULL,
  fetched_at          TIMESTAMPTZ      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (report_date, contract_code, trader_group)
);
CREATE INDEX IF NOT EXISTS bunseki_cftc_weekly_contract_idx
  ON bunseki_cftc_weekly (contract_code, trader_group, report_date);

-- 月次: 内閣府 景気ウォッチャー DI・消費者態度指数
CREATE TABLE IF NOT EXISTS bunseki_sentiment_monthly (
  target_month    DATE             NOT NULL, -- 月初日
  series_code     TEXT             NOT NULL,
  segment_type    TEXT             NOT NULL CHECK (segment_type IN ('overall', 'sector', 'region')),
  value           DOUBLE PRECISION NOT NULL,
  is_preliminary  BOOLEAN          NOT NULL,
  source_origin   TEXT             NOT NULL CHECK (source_origin IN ('cao_direct', 'estat_api')),
  published_date  DATE             NOT NULL,
  fetched_at      TIMESTAMPTZ      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (target_month, series_code)
);
CREATE INDEX IF NOT EXISTS bunseki_sentiment_monthly_series_idx
  ON bunseki_sentiment_monthly (series_code, target_month);

-- 「不安のものさし」の結果。週は CP-ANX-W、月は CP-ANX-M だけ。日次は入らない
CREATE TABLE IF NOT EXISTS bunseki_anxiety_index (
  cadence          TEXT             NOT NULL CHECK (cadence IN ('weekly', 'monthly')),
  period_end_date  DATE             NOT NULL,
  metric_code      TEXT             NOT NULL CHECK (metric_code IN ('CP-ANX-W', 'CP-ANX-M')),
  metric_version   TEXT             NOT NULL,
  status           TEXT             NOT NULL CHECK (status IN ('confirmed', 'pending')),
  score            DOUBLE PRECISION,
  components_json  JSONB            NOT NULL,
  computed_at      TIMESTAMPTZ      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (cadence, period_end_date, metric_code, metric_version),
  CONSTRAINT bunseki_anxiety_index_score_status CHECK (
    (status = 'confirmed' AND score IS NOT NULL AND score >= 0 AND score <= 100)
    OR (status = 'pending' AND score IS NULL)
  ),
  CONSTRAINT bunseki_anxiety_index_cadence_metric CHECK (
    (cadence = 'weekly' AND metric_code = 'CP-ANX-W')
    OR (cadence = 'monthly' AND metric_code = 'CP-ANX-M')
  )
);

-- 月次レポートの確定スナップショット。版を鍵に含める（新旧の版を最低 3 か月併記するため）
CREATE TABLE IF NOT EXISTS bunseki_monthly_reports (
  report_month    TEXT        NOT NULL CHECK (report_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  metric_version  TEXT        NOT NULL,
  status          TEXT        NOT NULL CHECK (status IN ('preliminary', 'final')),
  rng_seed        TEXT        NOT NULL,
  payload_json    JSONB       NOT NULL,
  published_at    TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (report_month, metric_version)
);

-- 20261031_security_rls.sql と同じ封じ方。ブラウザ（anon / authenticated）からは
-- 読ませず、サーバー（service_role / Prisma の接続）だけが触る。
DO $bunseki_rls$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'bunseki_spot_wiki_map',
    'bunseki_spot_daily_views',
    'bunseki_cftc_weekly',
    'bunseki_sentiment_monthly',
    'bunseki_anxiety_index',
    'bunseki_monthly_reports'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t AND policyname = 'server_only'
    ) THEN
      EXECUTE format('CREATE POLICY server_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', t);
    END IF;
  END LOOP;
END
$bunseki_rls$;

COMMIT;
