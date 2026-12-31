const specs = [
  [
    "결제 흐름 개선",
    ["checkout-cart", "장바구니 캐시", "cart", "CACHE_SECONDS", 300, 60, 30],
    ["checkout-pay", "결제 요청", "payment", "TIMEOUT_MS", 1000, 3000, 5000],
  ],
  [
    "검색 성능 개선",
    ["search-input", "검색 입력", "query", "DEBOUNCE_MS", 500, 300, 200],
    ["search-results", "검색 결과", "results", "PAGE_SIZE", 10, 20, 25],
  ],
  [
    "로그인 세션 관리",
    ["auth-session", "세션 관리", "session", "EXPIRES_IN", 7200, 3600, 1800],
    ["auth-otp", "인증 코드", "otp", "RETRY_AFTER", 15, 30, 60],
  ],
];
export const repos = new Map();
export const tasks = specs.map(([title, ...items], i) => {
  const dir = "CurrentTasks/" + title;
  return {
    title,
    dir,
    repos: items.map(
      ([name, subject, key, constant, before, after, next], j) => {
        const path = dir + "/" + name,
          number = 126 + i * 2 + j;
        const type = key[0].toUpperCase() + key.slice(1);
        const file = "src/" + key + "/" + key + ".ts";
        const source = (value, debug) => `import { api } from './client'
import type { ${type} } from './types'

const ${constant} = ${value}

export async function load${type}(
  id: string,
): Promise<${type}> {
  const options = {
    ${constant.toLowerCase()}: ${constant},
    debug: ${debug},${debug ? "" : "\n    retry: 2,"}
  }

  return api.get${type}(id, options)
}

export function ${key}Key(id: string) {
  return '${key}:' + id
}`;
        const files = new Map();
        function add(file, base, text) {
          files.set(file, { base, index: base, text, revision: 1 });
        }
        add(file, source(before, true), source(after, false));
        add(
          file.replace(".ts", ".test.ts"),
          `import { test, expect } from 'vitest'`,
          `import { test, expect } from 'vitest'
import { ${key}Key } from './${key}'

test('namespaces the key', () => {
  expect(${key}Key('1')).toBe('${key}:1')
})`,
        );
        add(
          "src/" + key + "/types.ts",
          `export type ${type} = { id: string }`,
          `export type ${type} = {
  id: string
  updatedAt: number
}`,
        );
        add(
          "src/" + key + "/client.ts",
          "export const api = createClient()",
          "export const api = createClient({ retry: 2 })",
        );
        add(
          "src/ui/" + type + "Summary.tsx",
          `export const title = '${subject}'`,
          `export const title = '${subject} 상세'`,
        );
        const url = "https://github.com/example/acme-web/pull/" + number;
        const msg = {
          url,
          author: { login: "reviewer" },
          body: `${constant} 값을 **${next}**으로 조정하고 경계값도 테스트해 주세요.`,
          createdAt: "2026-12-29T15:05:00Z",
          diffHunk: `@@ -4,1 +4,1 @@\n-const ${constant} = ${before}\n+const ${constant} = ${after}`,
        };
        const branch = "feat/" + name;
        const pr = {
          id: String(number),
          number,
          url,
          title: subject + " 개선",
          state: "OPEN",
          headRefName: branch,
          baseRefName: "develop",
          isDraft: !!j,
          reviewDecision: "REVIEW_REQUIRED",
          latestReviews: { nodes: [] },
          unresolvedCount: 1,
          reviewThreads: { totalCount: 1 },
          reviews: { nodes: [] },
          comments: { nodes: [] },
          changedFiles: 1,
          additions: 3,
          deletions: 2,
          body: `## ${subject} 개선\n- [x] ${constant} 설정 변경\n- [ ] 경계값 테스트 확인`,
          repository: { nameWithOwner: "example/acme-web" },
          updatedAt: msg.createdAt,
        };
        repos.set(path, {
          name,
          dir: path,
          branch,
          files,
          pr,
          file,
          subject,
          constant,
          after,
          next,
          comments: [msg],
          log: [],
          source,
        });
        return { dir: path, name };
      },
    ),
  };
});
export function changes(r) {
  return [...r.files].flatMap(([file, f]) =>
    ["staged", "work"]
      .filter((k) => (k === "work" ? f.text !== f.index : f.index !== f.base))
      .map((kind) => ({ file, kind, code: "M", stamp: kind + f.revision })),
  );
}
export function modify(r) {
  const f = r.files.get(r.file);
  const value = f.text.includes(" = " + r.after + "\n") ? r.next : r.after;
  f.text = f.text.replace(
    /const [A-Z_]+ = \d+/,
    "const " + r.constant + " = " + value,
  );
  f.revision++;
  return value;
}
