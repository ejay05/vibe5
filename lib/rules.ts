import { readFile } from 'node:fs/promises';
import path from 'node:path';

const RULES_PATH = path.join(process.cwd(), 'rules', '금칙기준.md');

/**
 * 판단 기준은 코드가 아닌 rules/금칙기준.md에 둔다 (제약①).
 * 매 검수 시작 시 1회 읽어 프롬프트에 주입한다.
 */
export async function loadRules(): Promise<string> {
  try {
    return await readFile(RULES_PATH, 'utf-8');
  } catch (e) {
    throw new Error(
      `금칙기준 파일을 읽을 수 없습니다: ${RULES_PATH} (${(e as Error).message})`,
    );
  }
}

/** 카테고리 필터가 지정된 경우 프롬프트에 덧붙일 안내 문구 */
export function categoryScopeNote(categories: string[]): string {
  if (categories.length === 0) return '';
  return `\n\n[검사 범위 한정] 이번 검수에서는 다음 카테고리만 판정한다: ${categories.join(
    ', ',
  )}. 그 외 카테고리는 위반이 보여도 violation=false로 처리한다.`;
}

/** 기본 룰 + 카테고리 범위를 합쳐 최종 시스템 프롬프트를 만든다. */
export function buildSystemText(rules: string, scopedCategories: string[]): string {
  return rules + categoryScopeNote(scopedCategories);
}
