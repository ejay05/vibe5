import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import path from 'node:path';
import { getJob } from '@/lib/jobs';

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mpg': 'video/mpeg',
  '.mpeg': 'video/mpeg',
  '.wmv': 'video/x-ms-wmv',
  '.flv': 'video/x-flv',
};

/**
 * 원본 영상을 HTTP Range 지원으로 스트리밍한다.
 * <video> 요소가 특정 프레임 시점으로 seek 해서 재생할 수 있도록 부분 응답(206)을 지원한다.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = getJob(id);
  if (!job || !job.sourceVideoPath) {
    return new Response('원본 영상을 찾을 수 없습니다.', { status: 404 });
  }

  const filePath = job.sourceVideoPath;
  let size: number;
  try {
    const st = await stat(filePath);
    if (!st.isFile()) throw new Error('not a file');
    size = st.size;
  } catch {
    return new Response('원본 영상 파일이 존재하지 않습니다.', { status: 404 });
  }

  const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.get('range');

  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : size - 1;
    if (Number.isNaN(start)) start = 0;
    if (Number.isNaN(end)) end = size - 1;
    end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      return new Response('범위를 만족할 수 없습니다.', {
        status: 416,
        headers: { 'Content-Range': `bytes */${size}` },
      });
    }
    const stream = Readable.toWeb(
      createReadStream(filePath, { start, end }),
    ) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: {
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        'Content-Type': type,
      },
    });
  }

  const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
  return new Response(stream, {
    headers: {
      'Content-Length': String(size),
      'Accept-Ranges': 'bytes',
      'Content-Type': type,
    },
  });
}
