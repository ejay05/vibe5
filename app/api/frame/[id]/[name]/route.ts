import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { jobDir } from '@/lib/jobs';

// frame_00001.jpg 형식만 허용 (경로 탈출 방지)
const SAFE_NAME = /^frame_\d{5}\.jpg$/;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; name: string }> },
) {
  const { id, name } = await params;
  if (!SAFE_NAME.test(name)) {
    return new Response('잘못된 파일명', { status: 400 });
  }
  try {
    const buf = await readFile(path.join(jobDir(id), 'frames', name));
    return new Response(new Uint8Array(buf), {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch {
    return new Response('프레임을 찾을 수 없습니다.', { status: 404 });
  }
}
