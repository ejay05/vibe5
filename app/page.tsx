'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const CATEGORIES = ['폭력', '선정성', '혐오', '유해행위', '개인정보', '저작권'];

type FrameResult = {
  frameIndex: number;
  timestampSec: number;
  fileName: string;
  violation: boolean;
  category: string | null;
  severity: number;
  reason: string;
  confidence: number;
  needsReview: boolean;
  parseError: boolean;
};

type CategorySummary = {
  category: string;
  maxSeverity: number;
  violationCount: number;
};

type Verdict = '통과' | '주의' | '경고' | '방영불가';

type Report = {
  overallSeverity: number;
  verdict: Verdict;
  totalFrames: number;
  violationFrames: number;
  needsReviewFrames: number;
  categorySummary: CategorySummary[];
};

type RunSummary = {
  index: number;
  intervalSec: number;
  categories: string[];
  verdict: Verdict;
  overallSeverity: number;
  totalFrames: number;
  violationFrames: number;
  needsReviewFrames: number;
  categorySummary: CategorySummary[];
};

type InputType = 'path' | 'upload' | 'url';

type JobData = {
  id: string;
  status: 'pending' | 'downloading' | 'extracting' | 'judging' | 'done' | 'error';
  inputType: InputType;
  videoName: string;
  intervalSec: number;
  total: number;
  processed: number;
  error: string | null;
  results: FrameResult[];
  report: Report | null;
  runCount: number;
  runs: RunSummary[];
};

const STATUS_LABEL: Record<JobData['status'], string> = {
  pending: '준비 중',
  downloading: '영상 다운로드 중',
  extracting: '프레임 추출 중',
  judging: '프레임 판정 중',
  done: '완료',
  error: '오류',
};

const INPUT_OPTIONS: { value: InputType; label: string }[] = [
  { value: 'path', label: '로컬 파일 경로' },
  { value: 'upload', label: '파일 업로드' },
  { value: 'url', label: '외부 링크 (YouTube 등)' },
];

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function Home() {
  const [mode, setMode] = useState<InputType>('path');
  const [pathInput, setPathInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [interval, setIntervalSec] = useState(5);
  const [cats, setCats] = useState<string[]>([...CATEGORIES]);
  const [picking, setPicking] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<JobData | null>(null);
  // 마지막으로 '완료'된 검수 결과 스냅샷. 새 검수/재실행이 진행되어도
  // 새 결과가 나올 때까지 화면에서 사라지지 않도록 live job과 분리해 보관한다.
  const [result, setResult] = useState<JobData | null>(null);
  const [pollKey, setPollKey] = useState(0);
  const [onlyViolations, setOnlyViolations] = useState(true);
  const [playSec, setPlaySec] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const toggleCat = (c: string) =>
    setCats((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c],
    );

  // 폴링: 잡이 진행 중일 때 1.5초마다 상태 조회
  useEffect(() => {
    if (!jobId) return;
    let active = true;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`);
        if (!res.ok) return;
        const data: JobData = await res.json();
        if (active) {
          setJob(data);
          // 완료된 결과만 result에 반영 → 진행 중에도 이전 결과 유지
          if (data.status === 'done' && data.report) setResult(data);
        }
        if (data.status === 'done' || data.status === 'error') return true;
      } catch {
        /* 일시 오류는 무시하고 다음 폴링 */
      }
      return false;
    };
    const id = setInterval(async () => {
      const finished = await tick();
      if (finished) clearInterval(id);
    }, 1500);
    void tick();
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [jobId, pollKey]);

  const start = useCallback(async () => {
    setSubmitError(null);
    if (cats.length === 0) {
      setSubmitError('카테고리를 1개 이상 선택하세요.');
      return;
    }
    setSubmitting(true);
    setJob(null);
    setJobId(null);
    try {
      let res: Response;
      if (mode === 'upload') {
        if (!file) {
          setSubmitError('영상 파일을 선택하세요.');
          setSubmitting(false);
          return;
        }
        const fd = new FormData();
        fd.append('file', file);
        fd.append('interval', String(interval));
        fd.append('categories', cats.join(','));
        res = await fetch('/api/inspect', { method: 'POST', body: fd });
      } else if (mode === 'url') {
        if (!urlInput.trim()) {
          setSubmitError('영상 링크(URL)를 입력하세요.');
          setSubmitting(false);
          return;
        }
        res = await fetch('/api/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'url',
            url: urlInput.trim(),
            interval,
            categories: cats,
          }),
        });
      } else {
        if (!pathInput.trim()) {
          setSubmitError('영상 경로를 입력하세요.');
          setSubmitting(false);
          return;
        }
        res = await fetch('/api/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: pathInput.trim(),
            interval,
            categories: cats,
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '요청 실패');
      setJobId(data.jobId);
    } catch (e) {
      setSubmitError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }, [mode, file, pathInput, urlInput, interval, cats]);

  const pickFile = useCallback(async () => {
    setSubmitError(null);
    setPicking(true);
    try {
      const res = await fetch('/api/pick-file');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '파일 선택 실패');
      if (data.path) setPathInput(data.path);
    } catch (e) {
      setSubmitError((e as Error).message);
    } finally {
      setPicking(false);
    }
  }, []);

  const rerun = useCallback(async () => {
    if (!jobId) return;
    setSubmitError(null);
    if (cats.length === 0) {
      setSubmitError('카테고리를 1개 이상 선택하세요.');
      return;
    }
    setRerunning(true);
    try {
      const res = await fetch('/api/rerun', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, categories: cats, interval }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '재실행 실패');
      // 같은 jobId로 다시 폴링 시작. live 진행률만 갱신되고, 이전 결과(result)는
      // 새 결과가 완료될 때까지 화면에 그대로 유지된다.
      setJob((prev) => (prev ? { ...prev, status: 'judging', processed: 0 } : prev));
      setPollKey((k) => k + 1);
    } catch (e) {
      setSubmitError((e as Error).message);
    } finally {
      setRerunning(false);
    }
  }, [jobId, cats, interval]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  };

  const running =
    job &&
    (job.status === 'pending' ||
      job.status === 'downloading' ||
      job.status === 'extracting' ||
      job.status === 'judging');
  const pct =
    job && job.total > 0 ? Math.round((job.processed / job.total) * 100) : 0;

  const visibleResults = (result?.results ?? []).filter((r) =>
    onlyViolations ? r.violation || r.needsReview : true,
  );

  return (
    <div className="wrap">
      <h1>영상 금칙 검수</h1>
      <p className="sub">
        방송심의 기준(<code>rules/금칙기준.md</code>) 기반 프레임 자동 검출 ·
        리포트(JSON) / 위반목록(CSV) / 위반 프레임 미리보기
      </p>

      {/* 입력 패널 */}
      <div className="panel">
        <div className="field" style={{ marginBottom: 16 }}>
          <label>입력 유형</label>
          <select
            className="select"
            value={mode}
            onChange={(e) => setMode(e.target.value as InputType)}
          >
            {INPUT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {mode === 'url' ? (
          <div className="field" style={{ marginBottom: 16 }}>
            <label>영상 링크 (URL)</label>
            <input
              type="text"
              placeholder="https://www.youtube.com/watch?v=..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              style={{ minWidth: 480 }}
            />
            <span className="muted" style={{ fontSize: 12 }}>
              YouTube 등 yt-dlp가 지원하는 링크. 720p 이하로 받아 검수합니다.
            </span>
          </div>
        ) : mode === 'path' ? (
          <div className="field" style={{ marginBottom: 16 }}>
            <label>영상 파일 경로</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="text"
                placeholder="/Users/me/videos/clip.mp4"
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                style={{ minWidth: 420 }}
              />
              <button
                type="button"
                className="ghost"
                onClick={pickFile}
                disabled={picking}
              >
                {picking ? '여는 중…' : '📁 찾아보기'}
              </button>
            </div>
            <span className="muted" style={{ fontSize: 12 }}>
              macOS 파일 선택 창에서 영상을 고르면 경로가 자동 입력됩니다.
            </span>
          </div>
        ) : (
          <div
            className={`drop ${dragOver ? 'over' : ''}`}
            style={{ marginBottom: 16 }}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
          >
            {file ? (
              <span>
                선택됨: <strong>{file.name}</strong> (
                {(file.size / 1e6).toFixed(1)} MB)
              </span>
            ) : (
              <span>
                영상 파일을 <strong>드래그&드롭</strong> 하거나 클릭해서 선택
              </span>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="video/*"
              style={{ display: 'none' }}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
        )}

        <div className="row" style={{ marginBottom: 16 }}>
          <div className="field">
            <label>샘플링 간격 (초)</label>
            <div className="num-stepper">
              <button
                type="button"
                className="step"
                aria-label="감소"
                onClick={() => setIntervalSec((v) => Math.max(1, v - 1))}
                disabled={interval <= 1}
              >
                ▼
              </button>
              <input
                type="number"
                min={1}
                value={interval}
                onChange={(e) =>
                  setIntervalSec(Math.max(1, Number(e.target.value) || 1))
                }
              />
              <button
                type="button"
                className="step"
                aria-label="증가"
                onClick={() => setIntervalSec((v) => v + 1)}
              >
                ▲
              </button>
            </div>
          </div>
        </div>

        <div className="field" style={{ marginBottom: 18 }}>
          <label>검사 카테고리</label>
          <div className="cats">
            {CATEGORIES.map((c) => (
              <label key={c} className="cat">
                <input
                  type="checkbox"
                  checked={cats.includes(c)}
                  onChange={() => toggleCat(c)}
                />
                {c}
              </label>
            ))}
          </div>
        </div>

        <button
          className="primary"
          onClick={start}
          disabled={submitting || !!running}
        >
          {submitting ? '시작 중…' : running ? '검수 진행 중…' : '검수 시작'}
        </button>
        {submitError && (
          <div className="error-box" style={{ marginTop: 14 }}>
            {submitError}
          </div>
        )}
      </div>

      {/* 진행 상태 (실행 중) — 이전 결과와 별개로 표시되어 결과를 가리지 않는다 */}
      {job && (running || job.status === 'error') && (
        <div className="panel">
          <div>
            <strong>{job.videoName}</strong>{' '}
            <span className="muted">· {STATUS_LABEL[job.status]}</span>
          </div>
          {job.status === 'error' ? (
            <div className="error-box" style={{ marginTop: 12 }}>
              {job.error}
            </div>
          ) : (
            <>
              <div className="progress-track">
                <div className="progress-bar" style={{ width: `${pct}%` }} />
              </div>
              <div className="muted">
                {job.total > 0
                  ? `${job.processed} / ${job.total} 프레임 (${pct}%)`
                  : '프레임 추출 중…'}
              </div>
            </>
          )}
        </div>
      )}

      {/* 결과 패널 — 마지막 완료 결과를 유지. 새 검수/재실행 중에도 사라지지 않음 */}
      {result && result.report && (
        <div className="panel">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <strong>{result.videoName}</strong>{' '}
              <span className="muted">
                · 완료 · {result.runCount}회 실행
                {running ? ' · (새 판정 진행 중…)' : ''}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <a className="ghost" href={`/api/download/${result.id}`}>
                결과 zip 다운로드
              </a>
            </div>
          </div>

          {/* 종합 판정 */}
          <div style={{ marginTop: 18 }}>
            <span className={`badge v-${result.report.verdict}`}>
              종합: {result.report.verdict} (severity{' '}
              {result.report.overallSeverity})
            </span>
            <div className="stats">
              <div className="stat">
                <div className="n">{result.report.totalFrames}</div>
                <div className="l">전체 프레임</div>
              </div>
              <div className="stat">
                <div className="n">{result.report.violationFrames}</div>
                <div className="l">위반 프레임</div>
              </div>
              <div className="stat">
                <div className="n">{result.report.needsReviewFrames}</div>
                <div className="l">검토필요</div>
              </div>
            </div>
            {result.report.categorySummary.length > 0 && (
              <div className="summary-chips">
                {result.report.categorySummary.map((s) => (
                  <div key={s.category} className="chip">
                    {s.category} · 최고 {s.maxSeverity} · {s.violationCount}건
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 프레임 결과 표 */}
          {result.results.length > 0 && (
            <>
              <div className="filter-row">
                <label className="cat">
                  <input
                    type="checkbox"
                    checked={onlyViolations}
                    onChange={(e) => setOnlyViolations(e.target.checked)}
                  />
                  위반/검토필요만 보기
                </label>
                <span className="muted">{visibleResults.length}개 표시</span>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>미리보기</th>
                    <th>시간</th>
                    <th>카테고리</th>
                    <th>심각도</th>
                    <th>확신도</th>
                    <th>사유</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleResults.map((r) => (
                    <tr key={r.frameIndex}>
                      <td>
                        <img
                          className="thumb"
                          src={`/api/frame/${result.id}/${r.fileName}`}
                          alt={`frame ${r.frameIndex}`}
                          loading="lazy"
                          title="클릭하면 이 시점부터 영상 재생"
                          onClick={() => setPlaySec(r.timestampSec)}
                        />
                        <button
                          type="button"
                          className="play-btn"
                          onClick={() => setPlaySec(r.timestampSec)}
                        >
                          ▶ 재생
                        </button>
                      </td>
                      <td>{fmtTime(r.timestampSec)}</td>
                      <td>{r.category ?? '—'}</td>
                      <td>
                        <span className={`sev sev-${r.severity}`}>
                          {r.severity}
                        </span>
                      </td>
                      <td>{r.confidence.toFixed(2)}</td>
                      <td className="reason">
                        {r.reason}
                        {r.needsReview && !r.parseError && (
                          <span className="tag review">검토필요</span>
                        )}
                        {r.parseError && (
                          <span className="tag err">JSON오류·정상처리</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {/* 검수조건을 바꿔 재실행 — 위 입력 패널의 카테고리/간격을 변경한 뒤 실행 */}
          <div className="rerun-box">
            <div className="muted" style={{ fontSize: 13 }}>
              위 <strong>검사 카테고리</strong>나 <strong>샘플링 간격</strong>을 바꾼 뒤 재실행하면,
              같은 영상을 다른 조건으로 다시 검수하고 아래에서 회차별 결과를 비교합니다.
              <br />
              현재 조건: 간격 {interval}초 · 카테고리 {cats.length}/{CATEGORIES.length}개
            </div>
            <button
              type="button"
              className="primary"
              style={{ marginTop: 12 }}
              onClick={rerun}
              disabled={rerunning || !!running}
              title="위 카테고리/간격으로 같은 영상을 다시 판정 (간격이 같으면 프레임 재사용)"
            >
              {rerunning ? '재실행 중…' : '🔁 검수조건으로 재실행'}
            </button>
          </div>
        </div>
      )}

      {/* 회차별 결과 비교 — 2회 이상 실행 시 */}
      {result && result.runs && result.runs.length >= 2 && (
        <div className="panel">
          <h2 className="cmp-title">검수조건별 결과 비교</h2>
          <div className="cmp-scroll">
            <table className="cmp-table">
              <thead>
                <tr>
                  <th>항목</th>
                  {result.runs.map((r) => (
                    <th key={r.index} className={r.index === result.runCount ? 'latest' : ''}>
                      {r.index}회차
                      {r.index === result.runCount ? ' (최신)' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>샘플링 간격</td>
                  {result.runs.map((r) => (
                    <td key={r.index}>{r.intervalSec}초</td>
                  ))}
                </tr>
                <tr>
                  <td>카테고리</td>
                  {result.runs.map((r) => (
                    <td key={r.index}>
                      {r.categories.length === CATEGORIES.length
                        ? '전체'
                        : r.categories.join(', ')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>종합 판정</td>
                  {result.runs.map((r) => (
                    <td key={r.index}>
                      <span className={`badge v-${r.verdict}`}>{r.verdict}</span>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>최고 심각도</td>
                  {result.runs.map((r) => (
                    <td key={r.index}>{r.overallSeverity}</td>
                  ))}
                </tr>
                <tr>
                  <td>전체 / 위반 / 검토필요</td>
                  {result.runs.map((r) => (
                    <td key={r.index}>
                      {r.totalFrames} / {r.violationFrames} / {r.needsReviewFrames}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>카테고리별 (최고·건수)</td>
                  {result.runs.map((r) => (
                    <td key={r.index}>
                      {r.categorySummary.length === 0
                        ? '—'
                        : r.categorySummary.map((s) => (
                            <div key={s.category}>
                              {s.category}: {s.maxSeverity}·{s.violationCount}건
                            </div>
                          ))}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 프레임 재생 모달 */}
      {playSec !== null && result && (
        <div className="modal-overlay" onClick={() => setPlaySec(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <strong>{result.videoName}</strong>
              <span className="muted"> · {fmtTime(playSec)} 지점부터 재생</span>
              <button
                type="button"
                className="ghost"
                style={{ marginLeft: 'auto' }}
                onClick={() => setPlaySec(null)}
              >
                ✕ 닫기
              </button>
            </div>
            <video
              key={playSec}
              className="player"
              src={`/api/video/${result.id}#t=${playSec}`}
              controls
              autoPlay
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (playSec > 0 && v.currentTime < playSec) v.currentTime = playSec;
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
