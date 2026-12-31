export type Comment = {
  id?: string;
  pullRequestReview?: { id: string } | null;
  author: { login: string } | null;
  url: string;
  body: string;
  diffHunk?: string;
  state?: string;
  submittedAt?: string;
  createdAt?: string;
};
export type PR = {
  id: string;
  changedFiles: number;
  additions: number;
  deletions: number;
  number: number;
  title: string;
  body: string;
  url: string;
  baseRefName: string;
  headRefName: string;
  headRefOid: string;
  state: string;
  isDraft: boolean;
  reviewDecision: string | null;
  updatedAt: string;
  latestReviews: { nodes: Comment[] };
  reviews: { nodes: Comment[] };
  comments: { nodes: Comment[] };
  unresolvedCount?: number;
  reviewThreads: {
    totalCount: number;
    nodes: {
      id: string;
      viewerCanReply: boolean;
      isResolved: boolean;
      isOutdated: boolean;
      path: string;
      line: number | null;
      originalLine: number | null;
      comments: { nodes: Comment[] };
    }[];
  };
};
export function decision(
  p: Pick<PR, "state" | "isDraft" | "reviewDecision" | "latestReviews">,
) {
  const votes = p.latestReviews.nodes;
  const approvals = votes.filter((x) => x.state === "APPROVED").length;
  if (p.state === "MERGED") return ["병합됨", "merged"];
  if (p.state === "CLOSED") return ["닫힘", ""];
  if (
    p.reviewDecision === "CHANGES_REQUESTED" ||
    (!p.reviewDecision && votes.some((v) => v.state === "CHANGES_REQUESTED"))
  )
    return ["수정 요청", "warn"];
  if (p.reviewDecision === "APPROVED")
    return [p.isDraft ? "승인 완료 · 초안" : "승인 완료", "approved"];
  if (p.reviewDecision === "REVIEW_REQUIRED")
    return [approvals ? "추가 승인 필요" : "리뷰 필요", "warn"];
  if (approvals) return ["승인 리뷰 " + approvals + "건", "approved"];
  return [p.isDraft ? "초안" : votes.length ? "리뷰 진행 중" : "승인 대기", ""];
}
