import { NextRequest, NextResponse } from 'next/server';
import { mkdir, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createJob, runInspection, runUrlInspection } from '@/lib/jobs';
import { CATEGORIES, type Category } from '@/lib/types';

export const maxDuration = 3600;

function parseCategories(raw: string | null): Category[] {
  if (!raw) return [...CATEGORIES];
  const valid = raw
    .split(',')
    .map((s) => s.trim())
    .filter((c): c is Category => (CATEGORIES as readonly string[]).includes(c));
  return valid.length ? valid : [...CATEGORIES];
}

function parseInterval(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 5;
  return Math.floor(n);
}

function videoNameFromUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`.slice(0, 80) || url.slice(0, 80);
  } catch {
    return url.slice(0, 80);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ct = req.headers.get('content-type') || '';

    // 업로드 방식 (multipart)
    if (ct.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json({ error: '업로드된 파일이 없습니다.' }, { status: 400 });
      }
      const intervalSec = parseInterval(form.get('interval'));
      const categories = parseCategories(form.get('categories') as string | null);
      const job = createJob({ inputType: 'upload', videoName: file.name, intervalSec, categories });
      await mkdir(job.dir, { recursive: true });
      const ext = path.extname(file.name) || '.mp4';
      const dest = path.join(job.dir, `source${ext}`);
      await writeFile(dest, Buffer.from(await file.arrayBuffer()));
      void runInspection(job, dest);
      return NextResponse.json({ jobId: job.id });
    }

    const body = await req.json();
    const intervalSec = parseInterval(body.interval);
    const categories = parseCategories(
      Array.isArray(body.categories)
        ? body.categories.join(',')
        : (body.categories ?? null),
    );

    // 외부 링크 방식 (YouTube 등)
    if (body.type === 'url' || body.url) {
      const url = String(body.url || '').trim();
      if (!/^https?:\/\//i.test(url)) {
        return NextResponse.json({ error: '올바른 URL(http/https)을 입력하세요.' }, { status: 400 });
      }
      const job = createJob({
        inputType: 'url',
        videoName: videoNameFromUrl(url),
        intervalSec,
        categories,
      });
      await mkdir(job.dir, { recursive: true });
      void runUrlInspection(job, url);
      return NextResponse.json({ jobId: job.id });
    }

    // 로컬 경로 방식
    const videoPath = String(body.path || '').trim();
    if (!videoPath) {
      return NextResponse.json({ error: '영상 경로를 입력하세요.' }, { status: 400 });
    }
    try {
      const s = await stat(videoPath);
      if (!s.isFile()) throw new Error('파일이 아님');
    } catch {
      return NextResponse.json(
        { error: `파일을 찾을 수 없습니다: ${videoPath}` },
        { status: 400 },
      );
    }
    const job = createJob({
      inputType: 'path',
      videoName: path.basename(videoPath),
      intervalSec,
      categories,
    });
    await mkdir(job.dir, { recursive: true });
    void runInspection(job, videoPath);
    return NextResponse.json({ jobId: job.id });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
