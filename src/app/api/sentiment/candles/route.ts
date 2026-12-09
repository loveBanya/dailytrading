import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 서버리스에서는 .data 디렉터리 기록이 불가해 비활성화 */
export async function GET() {
  return NextResponse.json(
    {
      error:
        "커뮤니티 감정 캔들은 배포 환경에서 비활성화되었습니다. (로컬 디스크 저장 불가)",
      disabled: true,
    },
    { status: 410 }
  );
}
