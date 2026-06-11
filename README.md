# 영상 금칙 검수 (Broadcast Content Inspector)

로컬 Next.js 웹 페이지에서 영상 1개를 입력받아, N초 간격으로 샘플링한 프레임을
**방송심의 기준**(방송통신심의위원회규칙 제123호 기반 `rules/금칙기준.md`)에 따라
OpenAI 비전 모델로 자동 판정하고, 검수 리포트·위반 목록·위반 프레임 미리보기를 제공합니다.

## 빠른 시작

```bash
npm install
cp .env.example .env.local   # OPENAI_API_KEY 입력
npm run dev                  # http://localhost:3000
```

`.env.local` 예시:

```
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-5.5            # 선택 (기본 gpt-5.5)
JUDGE_CONCURRENCY=4            # 선택 (동시 판정 호출 수)
REVIEW_CONFIDENCE_THRESHOLD=0.5 # 선택 (이 미만이면 '검토필요')
```

## 사용 방법

1. **입력 유형 선택** (셀렉트박스): 로컬 파일 경로 / 파일 업로드 / 외부 링크(YouTube 등).
   - 경로: `📁 찾아보기`로 macOS 파일 선택 창 사용 가능
   - 외부 링크: yt-dlp로 720p 이하 내려받아 검수 (yt-dlp + certifi 필요)
2. **샘플링 간격(초, ▲▼ 조정)** 과 **검사 카테고리**(폭력/선정성/혐오/유해행위/개인정보/저작권) 선택.
3. **검수 시작** → 진행률 실시간 표시, 프레임별 판정 표 + 썸네일. 각 행의 **▶ 재생**으로 해당 시점부터 영상 확인.
4. 완료 후 **결과 zip 다운로드** (report.json + violations.csv + 위반/검토필요 프레임 이미지).
5. **검수조건 변경 후 재실행**: 카테고리/간격을 바꿔 `🔁 검수조건으로 재실행` →
   회차별 결과가 누적되고, 화면 맨 아래 **검수조건별 결과 비교** 표에서 종합 판정·심각도·건수를 비교.
   (간격이 같으면 추출된 프레임 재사용, 다르면 재추출)

## 판정 규칙

- 프레임당: `{ violation, category, severity(0~5), reason, confidence }`
- 종합 판정 = 전체 프레임 severity의 **최댓값** → `0=통과 / 1~2=주의 / 3=경고 / 4~5=방영불가`,
  카테고리별 최고 심각도·건수 요약 제공.
- **불확실** (confidence < 임계값) → '검토필요' 표시.
- **모델 JSON 깨짐** → 해당 프레임은 '정상(위반 없음)'으로 처리해 검수를 계속하고,
  '검토필요'로 표시해 사람이 확인하도록 합니다. (검수 중단 없음)
- 판단 기준은 코드가 아닌 **`rules/금칙기준.md`** 에 있으며, 이 파일을 수정하면 기준이 바뀝니다.

## 구조

```
rules/금칙기준.md          # 판정 기준 (방송심의규정 기반, 편집 가능)
lib/frames.ts              # ffmpeg(번들)로 N초 간격 프레임 추출
lib/download.ts            # 외부 링크(YouTube 등) yt-dlp 다운로드 (certifi CA 적용)
lib/rules.ts               # 기준 파일 로드/프롬프트 주입
lib/judge.ts               # 프레임 1장 판정 (AI SDK generateObject + 폴백)
lib/aggregate.ts           # 종합 판정 (max + 카테고리 요약)
lib/report.ts              # json/csv/zip 생성
lib/jobs.ts                # 백그라운드 잡 + 진행률 + 회차 누적 (인메모리)
app/api/...                # inspect / jobs / frame / download / video / rerun / pick-file
app/page.tsx               # 입력(셀렉트)·진행률·결과·재생·비교 UI
docs/superpowers/specs/    # 설계 문서
```

## 외부 링크(YouTube 등) 사용 준비

```bash
python3 -m pip install --user yt-dlp certifi
```
- yt-dlp가 영상을 내려받고, certifi가 macOS/Python의 SSL 인증서 검증 문제를 해결합니다.
- 프레임 병합에는 번들된 `ffmpeg-static`을 사용합니다(시스템 ffmpeg 불필요).

## 비고

- 프레임 추출은 `ffmpeg-static`(번들 바이너리)를 사용하므로 시스템에 ffmpeg 설치가 필요 없습니다.
- 잡 상태는 인메모리(개발 서버 프로세스)에 보관됩니다. 로컬 단일 사용자 도구 기준 설계입니다.
- 정지 프레임만으로는 판단이 어려운 항목(공정성·출처명시·광고 노출 시간 등)은
  기준표에 명시했으며, 모델이 확신도를 낮추도록 했습니다.

## 테스트

```bash
npm test          # 종합 판정 로직 단위 테스트
npm run build     # 타입체크 + 프로덕션 빌드
```
