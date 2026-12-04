import "./globals.css";
import { Noto_Sans_KR, Noto_Serif_KR } from "next/font/google";
import PageGate from "@/components/PageGate";

// 글꼴을 사이트와 함께 내려받아(구글 글꼴 서버에 따로 가지 않음) 더 빨리 뜨게
const sans = Noto_Sans_KR({ weight: ["400", "500", "700"], subsets: ["latin"], display: "swap", variable: "--font-noto-sans" });
const serif = Noto_Serif_KR({ weight: ["500", "700"], subsets: ["latin"], display: "swap", variable: "--font-noto-serif", preload: false });

export const metadata = {
  title: "영작 연습장",
  description: "고1 영어 문법 영작 연습",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko" className={`${sans.variable} ${serif.variable}`}>
      <body>
        <PageGate>{children}</PageGate>
      </body>
    </html>
  );
}
