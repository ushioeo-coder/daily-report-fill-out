import "server-only";
import { grantSchedule, isTooSoon, type ScheduledGrant } from "@/lib/auto-grant";
import { defaultExpiryDate, todayInJapan } from "@/lib/paid-leave";
import { runSql } from "@/lib/supabase";

/** 法律上、付与が必要になる出勤率 */
const REQUIRED_ATTENDANCE = 0.8;

export type AutoGrantPlan = {
  user_id: string;
  employee_id: string;
  name: string;
  role: string;
  hire_date: string | null;
  /** 付与日が来ているのに付与記録がないもの */
  due: ScheduledGrant | null;
  /** 前回の付与日が近すぎるため自動付与を見送っている場合、その前回の付与日 */
  held_by: string | null;
  next: ScheduledGrant | null;
};

export type AutoGrantNotice = {
  employee_id: string;
  name: string;
  due_date: string;
  granted_days: string;
  note: string | null;
  /** 並び順と既読の判定に使う日時（精度を落とさないよう文字列のまま扱う） */
  created_at: string;
};

type UserRow = Pick<AutoGrantPlan, "employee_id" | "name" | "role" | "hire_date"> & { id: string };

/** 社員ごとの付与予定を作る（データは変更しない） */
export async function buildAutoGrantPlan(today = todayInJapan()): Promise<AutoGrantPlan[]> {
  const [users, grants, processed] = await Promise.all([
    runSql<UserRow>("SELECT id, employee_id, name, role, hire_date FROM users ORDER BY employee_id"),
    runSql<{ user_id: string; grant_date: string }>("SELECT user_id, grant_date FROM paid_leave_grants"),
    runSql<{ user_id: string; due_date: string }>("SELECT user_id, due_date FROM paid_leave_auto_grants"),
  ]);

  return users.map(({ id, ...user }) => {
    const base = { user_id: id, ...user, due: null, held_by: null, next: null };
    if (!user.hire_date) return base;

    const { current, next } = grantSchedule(user.hire_date, today);
    const last = grants.filter((g) => g.user_id === id).map((g) => g.grant_date).sort().at(-1);
    // 今回の付与日以降の付与記録があれば、手入力でも付与済みとみなす
    const done =
      !current ||
      (last !== undefined && last >= current.date) ||
      processed.some((p) => p.user_id === id && p.due_date === current.date);
    if (done) return { ...base, next };

    const held = last !== undefined && isTooSoon(last, current.date);
    return { ...base, due: current, held_by: held ? last : null, next };
  });
}

/** 日報から出勤率を求める。有給は出勤とみなし、休日・振休は除く。日報がなければ null */
async function attendanceRate(userId: string, from: string, before: string) {
  const rows = await runSql<{ attendance_type: string }>(
    `SELECT attendance_type FROM daily_reports
      WHERE user_id = $1 AND report_date >= $2 AND report_date < $3
        AND attendance_type IN ('出勤', '有給', '欠勤')`,
    [userId, from, before]
  );
  if (rows.length === 0) return null;
  return rows.filter((r) => r.attendance_type !== "欠勤").length / rows.length;
}

/** 付与日が来ている社員に付与し、付与した人数を返す */
export async function runAutoGrant(): Promise<number> {
  const today = todayInJapan();
  let count = 0;
  for (const { user_id, hire_date, due, held_by } of await buildAutoGrantPlan(today)) {
    if (!hire_date || !due || held_by) continue;

    const { previous } = grantSchedule(hire_date, today);
    const rate = await attendanceRate(user_id, previous?.date ?? hire_date, due.date);
    const note =
      rate !== null && rate < REQUIRED_ATTENDANCE
        ? `自動付与（要確認: 出勤率${Math.floor(rate * 100)}%）`
        : "自動付与";

    // 処理済みの記録と付与を1つの文で行う。
    // 同時に2回動いても、記録を先に作れた方だけが付与する。
    const rows = await runSql(
      `WITH marker AS (
         INSERT INTO paid_leave_auto_grants (user_id, due_date, granted_days, note)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING RETURNING user_id, due_date, granted_days, note
       )
       INSERT INTO paid_leave_grants (user_id, grant_date, granted_days, expiry_date, note)
       SELECT user_id, due_date, granted_days, $5::date, note FROM marker
       RETURNING id`,
      [user_id, due.date, due.days, note, defaultExpiryDate(due.date)]
    );
    count += rows.length;
  }
  return count;
}

/** 見送り中の付与を「付与しない」と確定する */
export async function skipAutoGrant(userId: string, dueDate: string): Promise<void> {
  await runSql(
    `INSERT INTO paid_leave_auto_grants (user_id, due_date)
     VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [userId, dueDate]
  );
}

/** この管理者がまだ確認していない自動付与（新しい順） */
export async function unreadNotices(adminId: string): Promise<AutoGrantNotice[]> {
  return runSql<AutoGrantNotice>(
    `SELECT u.employee_id, u.name, a.due_date, a.granted_days, a.note, a.created_at::text AS created_at
       FROM paid_leave_auto_grants a
       JOIN users u ON u.id = a.user_id
       JOIN users me ON me.id = $1
       LEFT JOIN paid_leave_notice_reads r ON r.admin_id = me.id
      WHERE a.granted_days IS NOT NULL
        AND a.created_at > COALESCE(r.read_at, me.created_at)
      ORDER BY a.created_at DESC, u.employee_id`,
    [adminId]
  );
}

/** readAt までの通知を確認済みにする */
export async function markNoticesRead(adminId: string, readAt: string): Promise<void> {
  await runSql(
    `INSERT INTO paid_leave_notice_reads (admin_id, read_at) VALUES ($1, $2::timestamptz)
     ON CONFLICT (admin_id) DO UPDATE
       SET read_at = GREATEST(paid_leave_notice_reads.read_at, EXCLUDED.read_at)`,
    [adminId, readAt]
  );
}
