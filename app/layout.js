import "./globals.css";
import PageGate from "@/components/PageGate";

export const metadata = {
  title: "영작 연습장",
  description: "고1 영어 문법 영작 연습",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>
        <PageGate>{children}</PageGate>
      </body>
    </html>
  );
}
