import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  severityToVerdict,
  summarizeByCategory,
  buildReport,
} from '../lib/aggregate';
import type { FrameResult } from '../lib/types';

function mk(partial: Partial<FrameResult>): FrameResult {
  return {
    frameIndex: 0,
    timestampSec: 0,
    fileName: 'frame_00001.jpg',
    violation: false,
    category: null,
    severity: 0,
    reason: '',
    confidence: 1,
    needsReview: false,
    parseError: false,
    ...partial,
  };
}

test('severityToVerdict 등급 매핑', () => {
  assert.equal(severityToVerdict(0), '통과');
  assert.equal(severityToVerdict(1), '주의');
  assert.equal(severityToVerdict(2), '주의');
  assert.equal(severityToVerdict(3), '경고');
  assert.equal(severityToVerdict(4), '방영불가');
  assert.equal(severityToVerdict(5), '방영불가');
});

test('종합 severity는 전체 프레임의 max', () => {
  const frames = [
    mk({ frameIndex: 0, severity: 0 }),
    mk({ frameIndex: 1, violation: true, category: '폭력', severity: 2 }),
    mk({ frameIndex: 2, violation: true, category: '선정성', severity: 5 }),
  ];
  const r = buildReport(frames, {
    video: 'x.mp4',
    intervalSec: 5,
    generatedAt: '2026-06-10T00:00:00Z',
  });
  assert.equal(r.overallSeverity, 5);
  assert.equal(r.verdict, '방영불가');
  assert.equal(r.violationFrames, 2);
  assert.equal(r.totalFrames, 3);
});

test('카테고리 요약은 최고 심각도·건수를 집계하고 정의 순서 유지', () => {
  const frames = [
    mk({ frameIndex: 0, violation: true, category: '저작권', severity: 2 }),
    mk({ frameIndex: 1, violation: true, category: '폭력', severity: 3 }),
    mk({ frameIndex: 2, violation: true, category: '폭력', severity: 5 }),
    mk({ frameIndex: 3, violation: false, category: null, severity: 0 }),
  ];
  const summary = summarizeByCategory(frames);
  // 정의 순서: 폭력이 저작권보다 먼저
  assert.deepEqual(
    summary.map((s) => s.category),
    ['폭력', '저작권'],
  );
  const violence = summary.find((s) => s.category === '폭력')!;
  assert.equal(violence.maxSeverity, 5);
  assert.equal(violence.violationCount, 2);
});

test('위반 없으면 통과', () => {
  const frames = [mk({}), mk({ frameIndex: 1 })];
  const r = buildReport(frames, {
    video: 'x.mp4',
    intervalSec: 5,
    generatedAt: '2026-06-10T00:00:00Z',
  });
  assert.equal(r.verdict, '통과');
  assert.equal(r.categorySummary.length, 0);
  assert.equal(r.needsReviewFrames, 0);
});

test('needsReview 프레임 카운트', () => {
  const frames = [
    mk({ frameIndex: 0, needsReview: true }),
    mk({ frameIndex: 1, violation: true, category: '혐오', severity: 1 }),
  ];
  const r = buildReport(frames, {
    video: 'x.mp4',
    intervalSec: 5,
    generatedAt: '2026-06-10T00:00:00Z',
  });
  assert.equal(r.needsReviewFrames, 1);
});
