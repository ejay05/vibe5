import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '영상 금칙 검수',
  description: '방송심의 기준 기반 영상 프레임 자동 검수',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
