import assert from "node:assert/strict";
import { decision } from "./decision.ts";
const pr = {
  state: "OPEN",
  isDraft: false,
  reviewDecision: null,
  latestReviews: { nodes: [] },
};
assert.equal(decision(pr)[0], "승인 대기");
pr.latestReviews.nodes.push({ state: "APPROVED" });
assert.equal(decision(pr)[0], "승인 리뷰 1건");
pr.reviewDecision = "REVIEW_REQUIRED";
assert.equal(decision(pr)[0], "추가 승인 필요");
pr.reviewDecision = "CHANGES_REQUESTED";
assert.equal(decision(pr)[0], "수정 요청");
pr.reviewDecision = "APPROVED";
assert.deepEqual(decision(pr), ["승인 완료", "approved"]);
pr.state = "MERGED";
assert.equal(decision(pr)[0], "병합됨");
