import { z } from 'zod';

/** 6개 금칙 카테고리 */
export const CATEGORIES = [
  '폭력',
  '선정성',
  '혐오',
  '유해행위',
  '개인정보',
  '저작권',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** 종합 판정 등급 */
export type Verdict = '통과' | '주의' | '경고' | '방영불가';

/**
 * 모델이 채워야 하는 프레임 판정 스키마 (generateObject용).
 * confidence/severity 범위를 강제해 후처리를 단순화한다.
 */
export const FrameJudgmentSchema = z.object({
  violation: z.boolean().describe('위반 여부'),
  category: z
    .enum(CATEGORIES)
    .nullable()
    .describe('가장 심각한 위반 카테고리 1개. 위반 없으면 null'),
  severity: z
    .number()
    .int()
    .min(0)
    .max(5)
    .describe('위반 없으면 0, 있으면 1~5'),
  reason: z.string().describe('판정 사유 (가능하면 근거 조항 번호 포함)'),
  confidence: z.number().min(0).max(1).describe('판정 확신도 0~1'),
});
export type FrameJudgment = z.infer<typeof FrameJudgmentSchema>;

/** 추출된 프레임 1장 */
export interface Frame {
  index: number;
  timestampSec: number;
  fileName: string; // .tmp/<jobId>/frames/ 내 파일명
  absPath: string;
}

/** 프레임 판정 결과 (모델 출력 + 메타) */
export interface FrameResult extends FrameJudgment {
  frameIndex: number;
  timestampSec: number;
  fileName: string;
  needsReview: boolean; // confidence < 임계값 또는 파싱 실패
  parseError: boolean; // 모델 JSON 파싱 실패로 '정상' 처리된 경우
}

/** 카테고리별 요약 */
export interface CategorySummary {
  category: Category;
  maxSeverity: number;
  violationCount: number;
}

/** 종합 판정 리포트 */
export interface InspectionReport {
  video: string;
  intervalSec: number;
  totalFrames: number;
  violationFrames: number;
  needsReviewFrames: number;
  overallSeverity: number; // 전체 프레임 severity의 max
  verdict: Verdict;
  categorySummary: CategorySummary[];
  frames: FrameResult[];
  generatedAt: string;
}

/** 입력 유형 */
export type InputType = 'path' | 'upload' | 'url';

/** 잡 상태 */
export type JobStatus =
  | 'pending'
  | 'downloading'
  | 'extracting'
  | 'judging'
  | 'done'
  | 'error';

/** 한 회차 실행의 조건+결과 요약 (검수조건을 달리한 재실행 비교용) */
export interface RunSummary {
  index: number; // 1-based 회차
  intervalSec: number;
  categories: Category[];
  verdict: Verdict;
  overallSeverity: number;
  totalFrames: number;
  violationFrames: number;
  needsReviewFrames: number;
  categorySummary: CategorySummary[];
}

export interface Job {
  id: string;
  status: JobStatus;
  inputType: InputType;
  videoName: string;
  intervalSec: number;
  categories: Category[];
  total: number; // 전체 프레임 수 (추출 후 확정)
  processed: number; // 판정 완료 프레임 수
  results: FrameResult[];
  report?: InspectionReport;
  error?: string;
  dir: string; // .tmp/<jobId>
  sourceVideoPath: string; // 원본 영상 절대 경로 (프레임 재생용 스트리밍 소스)
  frames: Frame[]; // 추출된 프레임 목록 (재실행 시 재추출 없이 재사용)
  frameIntervalSec: number; // 현재 frames를 추출한 간격 (간격 변경 시 재추출 판단)
  runCount: number; // 실행 횟수 (재실행 추적)
  runs: RunSummary[]; // 회차별 조건+결과 요약 (비교용)
  createdAt: number;
}
