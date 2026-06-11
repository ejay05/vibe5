import { randomUUID } from 'node:crypto';
import path from 'node:path';
import pLimit from 'p-limit';
import { extractFrames } from './frames';
import { downloadVideo } from './download';
import { judgeFrame } from './judge';
import { buildReport } from './aggregate';
import { loadRules, buildSystemText } from './rules';
import {
  CATEGORIES,
  type Category,
  type InputType,
  type Job,
} from './types';

const CONCURRENCY = Number(process.env.JUDGE_CONCURRENCY || '4');

// HMR(dev)에서도 잡 상태가 유지되도록 globalThis에 보관.
const store: Map<string, Job> =
  (globalThis as any).__inspectionJobs ??
  ((globalThis as any).__inspectionJobs = new Map<string, Job>());

export function getJob(id: string): Job | undefined {
  return store.get(id);
}

export function jobDir(id: string): string {
  return path.join(process.cwd(), '.tmp', id);
}

export function createJob(params: {
  inputType: InputType;
  videoName: string;
  intervalSec: number;
  categories: Category[];
}): Job {
  const id = randomUUID();
  const job: Job = {
    id,
    status: 'pending',
    inputType: params.inputType,
    videoName: params.videoName,
    intervalSec: params.intervalSec,
    categories: params.categories,
    total: 0,
    processed: 0,
    results: [],
    dir: jobDir(id),
    sourceVideoPath: '',
    frames: [],
    frameIntervalSec: 0,
    runCount: 0,
    runs: [],
    createdAt: Date.now(),
  };
  store.set(id, job);
  return job;
}

/** 프레임별 판정 → 종합 리포트 → 회차 요약 누적. 추출과 무관하게 공유되는 단계. */
async function judgeAll(job: Job): Promise<void> {
  const rules = await loadRules();
  // 전체 6개를 다 고르면 범위 한정 문구 없이 전체 검사.
  const scoped =
    job.categories.length === CATEGORIES.length ? [] : job.categories;
  const systemText = buildSystemText(rules, scoped);

  job.status = 'judging';
  job.processed = 0;
  job.results = [];
  job.report = undefined;

  const limit = pLimit(CONCURRENCY);
  await Promise.all(
    job.frames.map((frame) =>
      limit(async () => {
        const result = await judgeFrame(frame, systemText);
        job.results.push(result);
        job.processed += 1;
      }),
    ),
  );

  job.results.sort((a, b) => a.frameIndex - b.frameIndex);
  const report = buildReport(job.results, {
    video: job.videoName,
    intervalSec: job.intervalSec,
    generatedAt: new Date().toISOString(),
  });
  job.report = report;
  job.runCount += 1;
  job.runs.push({
    index: job.runCount,
    intervalSec: job.intervalSec,
    categories: [...job.categories],
    verdict: report.verdict,
    overallSeverity: report.overallSeverity,
    totalFrames: report.totalFrames,
    violationFrames: report.violationFrames,
    needsReviewFrames: report.needsReviewFrames,
    categorySummary: report.categorySummary,
  });
  job.status = 'done';
}

/** 원본 영상에서 프레임 추출 (frameIntervalSec 기록). */
async function extract(job: Job): Promise<void> {
  job.status = 'extracting';
  const framesDir = path.join(job.dir, 'frames');
  const frames = await extractFrames(
    job.sourceVideoPath,
    framesDir,
    job.intervalSec,
  );
  if (frames.length === 0) {
    throw new Error('영상에서 프레임을 추출하지 못했습니다. 파일을 확인하세요.');
  }
  job.frames = frames;
  job.frameIntervalSec = job.intervalSec;
  job.total = frames.length;
}

/** 로컬 파일/업로드: 프레임 추출 → 판정. */
export async function runInspection(job: Job, videoPath: string): Promise<void> {
  try {
    job.sourceVideoPath = videoPath;
    await extract(job);
    await judgeAll(job);
  } catch (e) {
    job.status = 'error';
    job.error = (e as Error).message;
  }
}

/** 외부 링크: 다운로드 → 프레임 추출 → 판정. */
export async function runUrlInspection(job: Job, url: string): Promise<void> {
  try {
    job.status = 'downloading';
    const file = await downloadVideo(url, job.dir);
    job.sourceVideoPath = file;
    await extract(job);
    await judgeAll(job);
  } catch (e) {
    job.status = 'error';
    job.error = (e as Error).message;
  }
}

/**
 * 재실행: 검수조건(카테고리/간격)을 바꿔 다시 판정한다.
 * 간격이 그대로면 추출된 프레임을 재사용하고, 바뀌었으면 원본에서 재추출한다.
 * 회차별 요약(job.runs)이 누적되어 결과 비교에 사용된다.
 */
export async function rerunInspection(
  job: Job,
  params: { categories: Category[]; intervalSec: number },
): Promise<void> {
  try {
    job.categories = params.categories;
    job.error = undefined;
    if (params.intervalSec !== job.frameIntervalSec) {
      if (!job.sourceVideoPath) {
        throw new Error('간격 변경 재추출에 필요한 원본 영상이 없습니다.');
      }
      job.intervalSec = params.intervalSec;
      await extract(job);
    } else if (job.frames.length === 0) {
      throw new Error('재사용할 추출 프레임이 없습니다. 처음부터 다시 검수하세요.');
    }
    await judgeAll(job);
  } catch (e) {
    job.status = 'error';
    job.error = (e as Error).message;
  }
}
