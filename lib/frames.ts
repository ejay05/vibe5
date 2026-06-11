import { spawn } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import type { Frame } from './types';

const ffmpegPath = (ffmpegStatic as unknown as string) || 'ffmpeg';

function run(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args);
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d.toString()));
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg 종료 코드 ${code}\n${stderr.slice(-2000)}`));
    });
  });
}

/**
 * 영상에서 N초 간격으로 프레임(JPG)을 추출한다.
 * @param videoPath 원본 영상 절대 경로
 * @param outDir 프레임을 저장할 디렉터리 (.tmp/<jobId>/frames)
 * @param intervalSec 샘플링 간격(초)
 */
export async function extractFrames(
  videoPath: string,
  outDir: string,
  intervalSec: number,
): Promise<Frame[]> {
  await mkdir(outDir, { recursive: true });

  // fps=1/N : N초마다 한 프레임. -q:v 3 : 적당한 JPG 품질.
  await run([
    '-hide_banner',
    '-loglevel', 'error',
    '-i', videoPath,
    '-vf', `fps=1/${intervalSec}`,
    '-q:v', '3',
    path.join(outDir, 'frame_%05d.jpg'),
  ]);

  const files = (await readdir(outDir))
    .filter((f) => f.startsWith('frame_') && f.endsWith('.jpg'))
    .sort();

  return files.map((fileName, i) => ({
    index: i,
    timestampSec: i * intervalSec,
    fileName,
    absPath: path.join(outDir, fileName),
  }));
}
