import { PageWaiting } from "@/components/page-waiting";

/** Shown the moment the link is pressed, while the login is checked and the records are read (./page.tsx). */
export default function Loading() {
  return <PageWaiting title="내 수익" note="기록을 불러오는 중…" />;
}
