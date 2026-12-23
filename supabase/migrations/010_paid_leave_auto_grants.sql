-- 010: 有給の自動付与
-- 対象の付与日を処理済みとして記録し、二重付与を防ぐ。管理者への通知にも使う。
-- 付与記録を管理者が削除しても、この記録が残るため再び付与されることはない。
CREATE TABLE IF NOT EXISTS paid_leave_auto_grants (
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  due_date     DATE NOT NULL,             -- 付与日（必ず月の1日）
  granted_days NUMERIC(4, 1),             -- 付与した日数（管理者が「付与しない」を選んだ場合は NULL）
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, due_date)
);

-- 管理者ごとに、自動付与の通知をどこまで確認したか
CREATE TABLE IF NOT EXISTS paid_leave_notice_reads (
  admin_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  read_at  TIMESTAMPTZ NOT NULL
);
