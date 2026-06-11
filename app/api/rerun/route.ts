import { NextRequest, NextResponse } from 'next/server';
import { getJob, rerunInspection } from '@/lib/jobs';
import { CATEGORIES, type Category } from '@/lib/types';

export const maxDuration = 3600;

function parseCategories(raw: unknown): Category[] {
  const str = Array.isArray(raw) ? raw.join(',') : String(raw ?? '');
  const valid = str
    .split(',')
    .map((s) => s.trim())
    .filter((c): c is Category => (CATEGORIES as readonly string[]).includes(c));
  return valid.length ? valid : [...CATEGORIES];
}

function parseInterval(raw: unknown, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.floor(n);
}

/**
 * 검수조건(카테고리/간격)을 바꿔 같은 영상을 다시 판정한다.
 * 간격이 같으면 프레임 재사용, 다르면 재추출. 회차 요약이 누적되어 비교에 쓰인다.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const jobId = String(body.jobId || '');
    const job = getJob(jobId);
    if (!job) {
      return NextResponse.json({ error: '잡을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (['downloading', 'extracting', 'judging'].includes(job.status)) {
      return NextResponse.json(
        { error: '검수가 진행 중입니다. 완료 후 재실행하세요.' },
        { status: 409 },
      );
    }
    const categories = parseCategories(body.categories);
    const intervalSec = parseInterval(body.interval, job.intervalSec);
    void rerunInspection(job, { categories, intervalSec });
    return NextResponse.json({ jobId: job.id });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
