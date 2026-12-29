-- 公式LINE「毎日吉方位配信＋ワンタップ応答」用の 2 表を追加する。
--
-- ## 目的
-- - サイト未ログインの LINE 友だち向けに、本命星と出発地（代表点）だけを保持し、
--   毎朝 06:37 JST の自動配信（無料枠 200 通内・最大 5 人）と
--   Reply API による無料無制限のワンタップ応答を実現する。
--
-- ## データ最小化
-- - 生年月日・郵便番号・自宅住所・氏名は列自体を持たない。
-- - lineUserId は HMAC-SHA256（user_id_hash）を主キーとし、Push API 送信用の実体は
--   AES-256-GCM で暗号化して user_id_enc に保存する（AAD に user_id_hash を束縛）。
-- - 登録が終わるまで行を作らない。dialog_state は使っていない（常に NULL）。
-- - unfollow（ブロック／友だち解除）および「データ削除」で、2 表の該当行を同時に物理削除する。
-- - line_push_daily_log の 35 日超の行は /api/cron/line-retention が毎日削除する（配信の設定によらない）。
--
-- ## 適用手順
-- - 状態: 本番に適用済み（2026-12-29 時点で 2 表とも 0 行）。
-- - Actions → Apply additive SQL → file に本ファイル名 / mode: dry-run の後 mode: apply。
-- - 足すだけの DDL。既存の表には触れない。db push は使わない。

SET LOCAL search_path = public;

CREATE TABLE IF NOT EXISTS line_subscribers (
  user_id_hash     CHAR(64)         PRIMARY KEY,
  user_id_enc      BYTEA            NOT NULL,
  honmei_star      SMALLINT,
  origin_type      VARCHAR(8),
  origin_code      VARCHAR(16),
  origin_label     VARCHAR(32),
  origin_pref      SMALLINT,
  origin_lon       DOUBLE PRECISION,
  delivery_mode    VARCHAR(16)      NOT NULL,
  dialog_state     VARCHAR(24),
  last_pushed_date CHAR(10),
  created_at       TIMESTAMPTZ(3)   NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ(3)   NOT NULL DEFAULT now()
);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_subscribers'::regclass
      AND conname = 'line_subscribers_user_id_enc_len_check'
  ) THEN
    ALTER TABLE line_subscribers
      ADD CONSTRAINT line_subscribers_user_id_enc_len_check
      CHECK (octet_length(user_id_enc) BETWEEN 29 AND 512);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_subscribers'::regclass
      AND conname = 'line_subscribers_honmei_star_check'
  ) THEN
    ALTER TABLE line_subscribers
      ADD CONSTRAINT line_subscribers_honmei_star_check
      CHECK (honmei_star IS NULL OR (honmei_star BETWEEN 1 AND 9));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_subscribers'::regclass
      AND conname = 'line_subscribers_origin_type_check'
  ) THEN
    ALTER TABLE line_subscribers
      ADD CONSTRAINT line_subscribers_origin_type_check
      CHECK (origin_type IS NULL OR origin_type IN ('city', 'pref', 'area'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_subscribers'::regclass
      AND conname = 'line_subscribers_origin_pref_check'
  ) THEN
    ALTER TABLE line_subscribers
      ADD CONSTRAINT line_subscribers_origin_pref_check
      CHECK (origin_pref IS NULL OR (origin_pref BETWEEN 1 AND 47));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_subscribers'::regclass
      AND conname = 'line_subscribers_origin_lon_check'
  ) THEN
    ALTER TABLE line_subscribers
      ADD CONSTRAINT line_subscribers_origin_lon_check
      CHECK (origin_lon IS NULL OR (origin_lon BETWEEN 122 AND 154));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_subscribers'::regclass
      AND conname = 'line_subscribers_delivery_mode_check'
  ) THEN
    ALTER TABLE line_subscribers
      ADD CONSTRAINT line_subscribers_delivery_mode_check
      CHECK (delivery_mode IN ('daily_push', 'reply_only', 'paused'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_subscribers'::regclass
      AND conname = 'line_subscribers_dialog_state_check'
  ) THEN
    ALTER TABLE line_subscribers
      ADD CONSTRAINT line_subscribers_dialog_state_check
      CHECK (dialog_state IS NULL OR dialog_state IN ('awaiting_star', 'awaiting_origin'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_subscribers'::regclass
      AND conname = 'line_subscribers_last_pushed_date_format'
  ) THEN
    ALTER TABLE line_subscribers
      ADD CONSTRAINT line_subscribers_last_pushed_date_format
      CHECK (last_pushed_date IS NULL OR last_pushed_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
  END IF;
END $$;

-- 毎朝 Push 対象だけを引く部分インデックス。reply_only が増えても索引が肥大しない。
CREATE INDEX IF NOT EXISTS line_subscribers_daily_push_idx
  ON line_subscribers (delivery_mode, last_pushed_date, created_at)
  WHERE delivery_mode = 'daily_push';

CREATE TABLE IF NOT EXISTS line_push_daily_log (
  day_jst      CHAR(10)       NOT NULL,
  user_id_hash CHAR(64)       NOT NULL,
  retry_key    UUID           NOT NULL,
  status       VARCHAR(16)    NOT NULL,
  created_at   TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  PRIMARY KEY (day_jst, user_id_hash)
);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_push_daily_log'::regclass
      AND conname = 'line_push_daily_log_day_format'
  ) THEN
    ALTER TABLE line_push_daily_log
      ADD CONSTRAINT line_push_daily_log_day_format
      CHECK (day_jst ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.line_push_daily_log'::regclass
      AND conname = 'line_push_daily_log_status_check'
  ) THEN
    ALTER TABLE line_push_daily_log
      ADD CONSTRAINT line_push_daily_log_status_check
      CHECK (status IN ('sending', 'sent', 'failed', 'skipped'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS line_push_daily_log_day_idx
  ON line_push_daily_log (day_jst);

ALTER TABLE line_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE line_push_daily_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON line_subscribers FROM PUBLIC;
REVOKE ALL ON line_push_daily_log FROM PUBLIC;

DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON line_subscribers FROM anon;
    REVOKE ALL ON line_push_daily_log FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON line_subscribers FROM authenticated;
    REVOKE ALL ON line_push_daily_log FROM authenticated;
  END IF;
END $$;
