import path from 'node:path';
import { PassThrough } from 'node:stream';
import { ZipArchive } from 'archiver';
import type { InspectionReport } from './types';

function csvCell(v: string | number | boolean): string {
  const s = String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** 위반 또는 '검토필요' 프레임을 CSV로. Excel 한글 호환을 위해 BOM 포함. */
export function toCsv(report: InspectionReport): string {
  const header = [
    'frameIndex',
    'timestampSec',
    'violation',
    'category',
    'severity',
    'confidence',
    'needsReview',
    'reason',
  ];
  const rows = report.frames
    .filter((f) => f.violation || f.needsReview)
    .map((f) =>
      [
        f.frameIndex,
        f.timestampSec,
        f.violation,
        f.category ?? '',
        f.severity,
        f.confidence.toFixed(2),
        f.needsReview,
        f.reason,
      ]
        .map(csvCell)
        .join(','),
    );
  return '﻿' + [header.join(','), ...rows].join('\n');
}

/**
 * report.json + violations.csv + 위반/검토필요 프레임 이미지를 zip Buffer로 묶는다.
 * @param framesDir .tmp/<jobId>/frames
 */
export function buildZip(
  report: InspectionReport,
  framesDir: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    stream.on('data', (c) => chunks.push(c as Buffer));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('error', reject);
    archive.pipe(stream);

    archive.append(JSON.stringify(report, null, 2), { name: 'report.json' });
    archive.append(toCsv(report), { name: 'violations.csv' });

    for (const f of report.frames) {
      if (f.violation || f.needsReview) {
        archive.file(path.join(framesDir, f.fileName), {
          name: `frames/${f.fileName}`,
        });
      }
    }

    archive.finalize();
  });
}
