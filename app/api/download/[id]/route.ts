import path from 'node:path';
import { getJob } from '@/lib/jobs';
import { buildZip } from '@/lib/report';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = getJob(id);
  if (!job || !job.report) {
    return new Response('완료된 리포트가 없습니다.', { status: 404 });
  }
  const zip = await buildZip(job.report, path.join(job.dir, 'frames'));
  const base = job.videoName.replace(/\.[^.]+$/, '') || 'inspection';
  return new Response(new Uint8Array(zip), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(
        base,
      )}-report.zip"`,
    },
  });
}
