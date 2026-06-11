import {
  CATEGORIES,
  type Category,
  type CategorySummary,
  type FrameResult,
  type InspectionReport,
  type Verdict,
} from './types';

/** severity(0~5) → 종합 등급 매핑: 0=통과 / 1~2=주의 / 3=경고 / 4~5=방영불가 */
export function severityToVerdict(severity: number): Verdict {
  if (severity <= 0) return '통과';
  if (severity <= 2) return '주의';
  if (severity === 3) return '경고';
  return '방영불가';
}

/** 카테고리별 최고 심각도·위반 건수 요약 (위반 0건인 카테고리는 제외) */
export function summarizeByCategory(frames: FrameResult[]): CategorySummary[] {
  const map = new Map<Category, CategorySummary>();
  for (const f of frames) {
    if (!f.violation || !f.category) continue;
    const cur =
      map.get(f.category) ??
      { category: f.category, maxSeverity: 0, violationCount: 0 };
    cur.maxSeverity = Math.max(cur.maxSeverity, f.severity);
    cur.violationCount += 1;
    map.set(f.category, cur);
  }
  // 정의된 카테고리 순서로 정렬
  return CATEGORIES.filter((c) => map.has(c)).map((c) => map.get(c)!);
}

/**
 * 프레임 결과를 종합해 리포트 생성.
 * 종합 severity = 전체 프레임 severity의 max (가장 심각한 프레임이 등급 결정).
 */
export function buildReport(
  frames: FrameResult[],
  meta: { video: string; intervalSec: number; generatedAt: string },
): InspectionReport {
  const overallSeverity = frames.reduce(
    (max, f) => Math.max(max, f.severity),
    0,
  );
  return {
    video: meta.video,
    intervalSec: meta.intervalSec,
    totalFrames: frames.length,
    violationFrames: frames.filter((f) => f.violation).length,
    needsReviewFrames: frames.filter((f) => f.needsReview).length,
    overallSeverity,
    verdict: severityToVerdict(overallSeverity),
    categorySummary: summarizeByCategory(frames),
    frames,
    generatedAt: meta.generatedAt,
  };
}
