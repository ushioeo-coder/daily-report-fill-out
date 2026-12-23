/**
 * 有給の自動付与のルール（日付と日数の計算だけを行う）。
 *
 * - 最初の付与: 入社6か月後の月の1日（例: 10月5日入社 → 翌年4月1日）
 * - 2回目以降: 毎年同じ月の1日
 * - 日数: 労働基準法の表どおり
 */

/** 勤続 半年 / 1年半 / 2年半 / 3年半 / 4年半 / 5年半 / 6年半以上 の付与日数 */
const STATUTORY_DAYS = [10, 11, 12, 14, 16, 18, 20];

export type ScheduledGrant = { date: string; days: number };

/** 入社日から数えて index 回目（0 が最初）の付与日と日数 */
export function scheduledGrant(hireDate: string, index: number): ScheduledGrant {
  const [y, m] = hireDate.split("-").map(Number);
  return {
    date: new Date(Date.UTC(y + index, m - 1 + 6, 1)).toISOString().slice(0, 10),
    days: STATUTORY_DAYS[Math.min(index, STATUTORY_DAYS.length - 1)],
  };
}

/**
 * today 時点の付与予定を返す。
 * - previous: 1回前の付与日（なければ null）
 * - current:  すでに到来した最新の付与（まだ最初の付与日前なら null）
 * - next:     次回の付与
 */
export function grantSchedule(hireDate: string, today: string) {
  let index = 0;
  while (scheduledGrant(hireDate, index).date <= today) index++;
  return {
    previous: index >= 2 ? scheduledGrant(hireDate, index - 2) : null,
    current: index >= 1 ? scheduledGrant(hireDate, index - 1) : null,
    next: scheduledGrant(hireDate, index),
  };
}

/**
 * 前回の付与から10か月未満で次の付与日が来るか。
 * 本来は約1年空くため、入社日の登録間違いや二重付与の疑いがある。
 */
export function isTooSoon(lastGrantDate: string, dueDate: string): boolean {
  const [y, m, d] = dueDate.split("-").map(Number);
  return lastGrantDate > new Date(Date.UTC(y, m - 1 - 10, d)).toISOString().slice(0, 10);
}
