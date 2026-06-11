import { NextResponse } from 'next/server';
import { spawn } from 'node:child_process';

/**
 * 호스트(macOS)에서 네이티브 파일 선택 창을 띄워 영상 파일의 절대 경로를 돌려준다.
 * 브라우저 샌드박스로는 실제 파일 경로를 얻을 수 없으므로, 로컬 전용 도구 특성을 살려
 * 서버에서 osascript로 파일 선택 다이얼로그를 연다.
 */
const APPLESCRIPT = `set theFile to choose file with prompt "검수할 영상을 선택하세요" of type {"mp4","mov","m4v","mkv","avi","webm","mpg","mpeg","wmv","flv","public.movie"}
return POSIX path of theFile`;

function runOsascript(): Promise<{ path?: string; cancelled?: boolean }> {
  return new Promise((resolve, reject) => {
    const proc = spawn('osascript', ['-e', APPLESCRIPT]);
    let out = '';
    let err = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.stderr.on('data', (d) => (err += d.toString()));
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ path: out.trim() });
      } else if (/User canceled|-128/.test(err)) {
        resolve({ cancelled: true });
      } else {
        reject(new Error(err.trim() || `osascript 종료 코드 ${code}`));
      }
    });
  });
}

export async function GET() {
  if (process.platform !== 'darwin') {
    return NextResponse.json(
      { error: '파일 선택 창은 macOS에서만 지원됩니다. 경로를 직접 입력하세요.' },
      { status: 501 },
    );
  }
  try {
    const result = await runOsascript();
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
