import { readFile } from 'node:fs/promises';
import { generateObject } from 'ai';
import { openai } from '@ai-sdk/openai';
import {
  FrameJudgmentSchema,
  type Frame,
  type FrameResult,
} from './types';

const MODEL_ID = process.env.OPENAI_MODEL || 'gpt-5.5';
const REVIEW_THRESHOLD = Number(
  process.env.REVIEW_CONFIDENCE_THRESHOLD || '0.5',
);

const USER_PROMPT =
  '아래 정지 프레임 1장을 금칙 기준에 따라 판정하라. ' +
  '가장 심각한 위반 1개를 골라 스키마 형식으로만 답하라.';

function isRetryable(err: unknown): boolean {
  const msg = (err as Error)?.message?.toLowerCase() ?? '';
  const status = (err as { statusCode?: number })?.statusCode;
  return (
    status === 429 ||
    (typeof status === 'number' && status >= 500) ||
    msg.includes('rate limit') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 프레임 1장을 판정한다.
 * - 모델 JSON 파싱/스키마 실패 → 해당 프레임 '정상(violation=false)' 처리 후 계속 (제약③)
 * - confidence < 임계값 → needsReview=true ('검토필요', 제약④)
 * - rate limit/일시 오류 → 지수 백오프 재시도(최대 3회), 끝내 실패 시 검토필요
 */
export async function judgeFrame(
  frame: Frame,
  systemText: string,
): Promise<FrameResult> {
  const image = await readFile(frame.absPath);

  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { object } = await generateObject({
        model: openai(MODEL_ID),
        schema: FrameJudgmentSchema,
        system: systemText,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: USER_PROMPT },
              { type: 'image', image },
            ],
          },
        ],
      });

      // 모델이 위반 없음으로 판정하면 severity는 0으로 정규화
      const violation = object.violation;
      const severity = violation ? object.severity : 0;
      return {
        frameIndex: frame.index,
        timestampSec: frame.timestampSec,
        fileName: frame.fileName,
        violation,
        category: violation ? object.category : null,
        severity,
        reason: object.reason,
        confidence: object.confidence,
        needsReview: object.confidence < REVIEW_THRESHOLD,
        parseError: false,
      };
    } catch (err) {
      lastErr = err;
      if (isRetryable(err) && attempt < 2) {
        await sleep(1000 * 2 ** attempt); // 1s, 2s
        continue;
      }
      break;
    }
  }

  // 파싱/스키마/최종 실패 → '정상' 처리하되 검토필요로 표시 (제약③④)
  return {
    frameIndex: frame.index,
    timestampSec: frame.timestampSec,
    fileName: frame.fileName,
    violation: false,
    category: null,
    severity: 0,
    reason: `PARSE_ERROR: ${(lastErr as Error)?.message ?? '알 수 없는 오류'}`,
    confidence: 0,
    needsReview: true,
    parseError: true,
  };
}
