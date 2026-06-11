import { NextResponse } from 'next/server';
import { getJob } from '@/lib/jobs';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = getJob(id);
  if (!job) {
    return NextResponse.json({ error: '잡을 찾을 수 없습니다.' }, { status: 404 });
  }

  // 진행 중에도 부분 결과를 프레임 순서로 정렬해 반환 (실시간 표/썸네일용)
  const results = [...job.results].sort((a, b) => a.frameIndex - b.frameIndex);

  return NextResponse.json({
    id: job.id,
    status: job.status,
    inputType: job.inputType,
    videoName: job.videoName,
    intervalSec: job.intervalSec,
    total: job.total,
    processed: job.processed,
    error: job.error ?? null,
    results,
    report: job.report ?? null,
    runCount: job.runCount,
    runs: job.runs,
  });
}
