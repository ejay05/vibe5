import { spawn, execSync } from 'node:child_process';
import { readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';

const ffmpegDir = path.dirname((ffmpegStatic as unknown as string) || 'ffmpeg');

/**
 * Python.org/macOS 환경에서 흔한 SSL 인증서 검증 실패를 막기 위해 certifi의 CA 번들을
 * yt-dlp(파이썬)에 SSL_CERT_FILE로 넘긴다. certifi가 없으면 시스템 기본값을 쓴다.
 */
let cachedCaBundle: string | null | undefined;
function caBundlePath(): string | null {
  if (cachedCaBundle !== undefined) return cachedCaBundle;
  try {
    cachedCaBundle = execSync('python3 -m certifi', {
      encoding: 'utf-8',
    }).trim();
  } catch {
    cachedCaBundle = null;
  }
  return cachedCaBundle;
}

/**
 * 외부 링크(YouTube 등)의 영상을 yt-dlp로 내려받아 로컬 파일 경로를 돌려준다.
 * 병합이 필요한 포맷은 번들된 ffmpeg-static을 사용한다. 720p로 제한해 용량/시간을 줄인다.
 */
export async function downloadVideo(url: string, outDir: string): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const outTemplate = path.join(outDir, 'source.%(ext)s');

  const ca = caBundlePath();
  const env = ca
    ? { ...process.env, SSL_CERT_FILE: ca, REQUESTS_CA_BUNDLE: ca }
    : process.env;

  await new Promise<void>((resolve, reject) => {
    const proc = spawn(
      'python3',
      [
        '-m',
        'yt_dlp',
        '--no-playlist',
        '--no-progress',
        '-f',
        'bv*[height<=720]+ba/b[height<=720]/b',
        '--merge-output-format',
        'mp4',
        '--ffmpeg-location',
        ffmpegDir,
        '-o',
        outTemplate,
        url,
      ],
      { env },
    );
    let err = '';
    proc.stderr.on('data', (d) => (err += d.toString()));
    proc.stdout.on('data', () => {});
    proc.on('error', (e) =>
      reject(
        new Error(
          `yt-dlp 실행 실패: ${e.message}. (python3 -m yt_dlp 설치 여부 확인)`,
        ),
      ),
    );
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`영상 다운로드 실패: ${err.trim().slice(-600)}`));
    });
  });

  const files = (await readdir(outDir)).filter((f) => f.startsWith('source.'));
  if (files.length === 0) {
    throw new Error('다운로드된 영상 파일을 찾을 수 없습니다.');
  }
  // mp4 우선
  const chosen = files.find((f) => f.endsWith('.mp4')) ?? files[0];
  return path.join(outDir, chosen);
}
