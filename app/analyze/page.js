import { redirect } from "next/navigation";

// 지문 분석하기 목록은 홈 화면의 "지문 분석" 탭으로 옮겼습니다 (예전 주소로 들어와도 그쪽으로).
export default function AnalyzeList() {
  redirect("/?tab=analyze");
}
