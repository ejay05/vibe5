# 금칙 이미지 자동 검출 · 영상 검수 — 설계 문서

- 날짜: 2026-06-10
- 상태: 승인됨 (구현 진행)

## 1. 목적

로컬 Next.js 웹 페이지에서 영상 1개를 입력받아, 일정 간격으로 샘플링한 프레임을
방송심의 기준(방송통신심의위원회규칙 제123호 기반 `rules/금칙기준.md`)에 따라
판정하고, 검수 리포트(JSON)·위반 목록(CSV)·위반 프레임 미리보기를 제공한다.

## 2. 입출력

- **입력**
  - 영상 1개: 로컬 파일 경로 입력 **또는** 브라우저 업로드(드래그&드롭) — 둘 다 지원
  - 샘플링 간격 N초 (UI 입력, 기본 5초)
  - (옵션) 검사 카테고리 선택 (기본: 전체 6개)
  - 판단 기준: `rules/금칙기준.md` (코드 아님, 런타임 로드)
- **출력** (브라우저 다운로드 방식)
  - `report.json` — 종합 + 프레임별 판정
  - `violations.csv` — 위반 프레임 목록
  - 위반 프레임 미리보기 이미지 (화면 표시 + zip 다운로드)

## 3. 카테고리 ↔ 방송심의규정 매핑

단일 프레임(정지영상)에서 **시각적으로 판별 가능한** 조항 위주. 서사/음성/맥락
기반 조항(공정성·객관성·출처명시 등)은 프레임 단독 판정 불가 → 기준표에 한계 명시.

| 카테고리 | 근거 조항 | 프레임에서 보는 것 |
|---|---|---|
| 폭력 | 제36조, 제36조의2, 제37조(참수·지체절단·살상·신체훼손) | 유혈, 무기 상해, 구타, 잔인한 살상 |
| 선정성 | 제35조, 제27조 3·4호, 제45조⑥ | 성기·음모 노출, 성행위, 과도 노출 |
| 혐오 | 제27조 3·5호, 제37조, 제29·30·31·32조 | 혐오 노출, 동물 사체, 차별·모독 시각 상징 |
| 유해행위 | 제26조, 제28조, 제38조, 제38조의2, 제44조 | 흡연·음주·마약, 자살·자해 수단, 도박, 모방위험 |
| 개인정보 | 제19조, 제22조, 제23조③ | 얼굴·이름·주소·전화·차량번호·신분증 등 식별정보 |
| 저작권 | 제34조, 제46~48조 | 상표·로고 과도 노출, 타 작품 화면 무단 사용 |

## 4. 판정 규칙

- 프레임당 출력: `{ violation, category, severity(0~5), reason, confidence, needsReview }`
- 심각도 1~5는 카테고리별 앵커(금칙기준.md)에 따름. `violation=false` → severity=0.
- **종합 판정 = 전체 프레임 severity의 max** → `0=통과 / 1~2=주의 / 3=경고 / 4~5=방영불가`,
  추가로 **카테고리별 최고 심각도·위반 건수 요약** 제공.
- **불확실 처리**: confidence < 임계값(기본 0.5) → `needsReview=true` ('검토필요').
- **JSON 깨짐 처리**: 모델 응답 파싱 실패 시 해당 프레임을
  `{violation:false, severity:0, reason:"PARSE_ERROR"}`로 기록하고 계속 (중단 없음).

## 5. 기술 스택 / 처리 방식

- Next.js (App Router) + TypeScript, 로컬 단일 사용자
- 프레임 추출: `ffmpeg-static`(바이너리 번들, 시스템 설치 불필요)
- 프레임 판정: Vercel AI SDK `generateObject` + Zod 스키마, OpenAI `gpt-5.5` (모델 env로 설정 가능)
- 동시성: `p-limit`으로 동시 호출 제한 (기본 4)
- 진행 표시: **백그라운드 잡 + 폴링**. `POST /api/inspect → {jobId}`,
  클라이언트가 `GET /api/jobs/[id]` 폴링으로 진행률/부분결과 갱신.
- API 키: `.env`의 `OPENAI_API_KEY`

## 6. 아키텍처 / 데이터 흐름

```
[UI] 영상 입력 + N + (카테고리) → POST /api/inspect → {jobId}
     → /api/jobs/[id] 폴링 → 진행률 / 썸네일 / 위반표
[서버]
  1. 영상 확보 → .tmp/<jobId>/
  2. ffmpeg-static로 N초 간격 프레임 추출 → frames/*.jpg
  3. 프레임별: 금칙기준.md(런타임 로드) + 이미지 → generateObject
     → 판정 JSON (실패→정상, 저신뢰→검토필요)
  4. 종합: max severity → 등급 + 카테고리 요약
  5. report.json / violations.csv / 위반 frames → zip 다운로드
```

## 7. 모듈 분리

| 모듈 | 역할 |
|---|---|
| `lib/types.ts` | 공용 타입/스키마 |
| `lib/frames.ts` | 영상→프레임 추출 (ffmpeg) |
| `lib/rules.ts` | 금칙기준.md 로드/주입 |
| `lib/judge.ts` | 프레임 1장 판정 (스키마·재시도·실패 폴백) |
| `lib/aggregate.ts` | 종합 판정 (max + 카테고리 요약) |
| `lib/report.ts` | json/csv/zip 생성 |
| `lib/jobs.ts` | 잡 상태 인메모리 관리 + 진행률 |
| `app/api/inspect/route.ts` | 검수 시작 |
| `app/api/jobs/[id]/route.ts` | 진행률/결과 폴링 |
| `app/api/frame/[id]/[name]/route.ts` | 프레임 썸네일 서빙 |
| `app/api/download/[id]/route.ts` | 결과 zip |
| `app/page.tsx` | 입력·진행률·결과 UI |

## 8. 에러 처리 / 테스트

- JSON 파싱 실패 → 정상 처리 + 로그 (중단 없음)
- ffmpeg 실패 → 잡 실패 상태 + 사용자 메시지
- API rate limit → 지수 백오프 재시도(2~3회), 실패 시 검토필요
- 단위 테스트: `aggregate`(max·등급 매핑), `rules` 로더, `report`(csv)

## 9. 제약 준수 매핑

1. 판단 기준은 코드가 아닌 `rules/금칙기준.md`에 → `lib/rules.ts`가 런타임 로드해 프롬프트 주입
2. API 키는 `.env` → `OPENAI_API_KEY`
3. JSON 깨지면 그 프레임 '정상' 처리 후 계속 → `lib/judge.ts` 폴백
4. 불확실하면 '검토필요' → confidence 임계값 → `needsReview`
