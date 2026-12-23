import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import {
  buildAutoGrantPlan,
  markNoticesRead,
  skipAutoGrant,
  unreadNotices,
} from "@/lib/auto-grant-job";

/** データベースが返す日時の形式（例: 2026-12-23 08:00:00.123456+00） */
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?[+-]\d{2}(:?\d{2})?$/;

function serverError(err: unknown) {
  console.error("[自動付与] API エラー:", err);
  return NextResponse.json({ error: "自動付与の処理に失敗しました。" }, { status: 500 });
}

/** GET /api/paid-leave/auto — 管理者のみ: 未確認の通知と社員ごとの付与予定 */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "認証が必要です。" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "権限がありません。" }, { status: 403 });
  }
  try {
    const [notices, plan] = await Promise.all([unreadNotices(session.id), buildAutoGrantPlan()]);
    return NextResponse.json({ notices, plan });
  } catch (err) {
    return serverError(err);
  }
}

/**
 * POST /api/paid-leave/auto（管理者のみ）
 * body: { action: "read", read_at } その日時までの通知を確認済みにする
 *       { action: "skip", user_id, due_date } 見送り中の付与を「付与しない」と確定する
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "認証が必要です。" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "権限がありません。" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  try {
    if (body?.action === "read") {
      if (typeof body.read_at !== "string" || !TIMESTAMP_RE.test(body.read_at)) {
        return NextResponse.json({ error: "read_at の形式が不正です。" }, { status: 400 });
      }
      await markNoticesRead(session.id, body.read_at);
      return NextResponse.json({ ok: true });
    }
    if (body?.action === "skip") {
      const target = (await buildAutoGrantPlan()).find(
        (p) => p.user_id === body.user_id && p.held_by && p.due?.date === body.due_date
      );
      if (!target?.due) {
        return NextResponse.json({ error: "対象の付与予定が見つかりません。" }, { status: 404 });
      }
      await skipAutoGrant(target.user_id, target.due.date);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "action の値が不正です。" }, { status: 400 });
  } catch (err) {
    return serverError(err);
  }
}
