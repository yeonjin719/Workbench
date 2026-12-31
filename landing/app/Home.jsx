"use client";
import { repo, release, zip } from "./product";
import {
  ArrowUpRight,
  Globe,
  ChevronRight,
  Play,
  GitCompare,
  SquareTerminal,
  Bot,
  Download,
} from "lucide-react";
import Streams from "./Streams";
import Magnet from "./Magnet";
import BlurText from "./BlurText";
import Screens from "./Screens";
import Demo from "./Demo";
function Brand() {
  return (
    <a href="#top" className="brand">
      <svg
        viewBox="0 0 42 32"
        width="34"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M0 4h8l6 18 5-14h5l5 14 5-18h8L33 30h-8l-4-11-4 11H9Z" />
      </svg>
      Workbench
    </a>
  );
}
function Apple() {
  return (
    <svg
      width="19"
      height="21"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M17.1 0c.2 2.8-2.2 5.5-4.9 5.3C12 2.9 14.4.2 17.1 0ZM21.8 8.2c-4.6 2.8-3.8 8.1.6 9.8-1 2.7-3.2 6-5.2 6-1.8 0-2.4-1-4.6-1s-3 1-4.5 1C4 24-1.7 11.7 3.7 7.3c3.5-3 7-.8 8.7-.8s5.6-3 9.4 1.7Z" />
    </svg>
  );
}
export default function Home({ lang }) {
  const ko = lang === "ko";
  const t = (en, kr) => (ko ? kr : en);
  const download = (
    <Magnet padding={32} magnetStrength={18} maxOffset={6}>
      <a className="primary" href={zip}>
        <Apple />
        {t("Download for macOS", "macOS용 다운로드")}
      </a>
    </Magnet>
  );
  return (
    <main id="top">
      <header>
        <Brand />
        <nav>
          <a href="#screens">{t("App tour", "앱 화면")}</a>
          <a href="#demo">{t("Demo", "데모")}</a>
          <a href="#features">{t("Features", "기능")}</a>
          <a href={repo}>
            GitHub <ArrowUpRight size={15} />
          </a>
        </nav>
        <div className="right">
          <a
            className="lang"
            href={ko ? "/" : "/ko/"}
            hrefLang={ko ? "en" : "ko"}
            lang={ko ? "en" : "ko"}
            aria-label={t("한국어로 전환", "Switch to English")}
          >
            <Globe size={16} />
            {ko ? "EN" : "한국어"}
          </a>
          <a className="mini" href="#download">
            <Download size={15} />
            {t("Download", "다운로드")}
          </a>
        </div>
      </header>
      <div className="hero">
        <Streams />
        <div className="intro">
          <a className="pill" href={release}>
            <i /> {t("Workbench v1.0.0 is live", "Workbench v1.0.0 출시")}
            <ChevronRight size={14} />
          </a>
          <h1 key={String(ko)}>
            {[
              t("Many agents.", "여러 에이전트,"),
              t("One workbench.", "하나의 워크벤치."),
            ].map((text, i) => (
              <BlurText
                key={text}
                text={text}
                delay={90}
                stepDuration={0.28}
                distance={16}
                direction="bottom"
                trigger="load"
                className={i ? "mint" : ""}
              />
            ))}
          </h1>
          <p>
            {t(
              "Review Git diffs, prepare PR feedback for Codex, and run CLI commands across parallel worktrees. All in one macOS app.",
              "작업별 워크트리를 오가며 Git 변경을 검토하고, Codex용 PR 피드백을 정리하고, 터미널에서 테스트까지 실행하세요.",
            )}
          </p>
          <div className="actions">
            {download}
            <a className="secondary" href="#demo">
              <Play size={16} fill="currentColor" />
              {t("Try the demo", "데모 체험하기")}
            </a>
          </div>
          <small>
            Apple Silicon <span>·</span>{" "}
            {t("Korean app interface", "한국어 앱 인터페이스")}
          </small>
        </div>
      </div>
      <Screens t={t} />
      <section id="features">
        <small>{t("GIT  /  CODEX  /  CLI", "Git  /  Codex  /  터미널")}</small>
        <h2>
          {t(
            "From PR comment to passing test.",
            "PR 피드백부터 테스트까지 한곳에서.",
          )}
        </h2>
        <div className="steps">
          {[
            [
              GitCompare,
              t("See exactly what changed", "달라진 코드만 한눈에"),
              t(
                "Compare a branch with its base, isolate edits since your last review, and stage just the lines you want to commit.",
                "브랜치 차이와 마지막 검토 이후 변경을 구분해 보세요. 커밋할 줄만 골라 스테이징할 수 있어요.",
              ),
            ],
            [
              Bot,
              t("Give Codex the context", "리뷰 맥락을 Codex로"),
              t(
                "Copy unresolved GitHub threads with file locations and review links for Codex. A dedicated panel for resuming sessions by worktree is in development.",
                "미해결 GitHub 댓글과 파일 위치, 리뷰 링크를 한 번에 복사해 Codex에 전달하세요. 워크트리별 대화를 이어가는 전용 패널도 개발 중이에요.",
              ),
            ],
            [
              SquareTerminal,
              t("Test in the same worktree", "같은 워크트리에서 바로 테스트"),
              t(
                "Press ⌘J to open the terminal. Run your usual CLI tools, then check which processes and ports belong to your sessions.",
                "⌘J로 터미널을 열어 익숙한 CLI 명령을 실행하세요. 세션별 프로세스와 사용 중인 포트까지 확인할 수 있어요.",
              ),
            ],
          ].map(([Icon, title, body]) => (
            <article key={title}>
              <Icon size={26} />
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
      <Demo t={t} />
      <section id="faq" aria-labelledby="questions">
        <h2 id="questions">
          {t("About Workbench", "Workbench 자주 묻는 질문")}
        </h2>
        {[
          [
            t("What is Workbench for macOS?", "Workbench는 어떤 앱인가요?"),
            t(
              "Workbench is a macOS app for reviewing parallel AI coding tasks. It groups Git worktrees by task so you can switch between branches, compare files, and run terminal commands without leaving the review.",
              "Workbench는 여러 AI 코딩 작업을 병행할 때 쓰는 macOS용 코드 리뷰 앱입니다. 작업별로 Git 워크트리를 모아 브랜치를 오가며 파일을 비교하고 같은 창에서 터미널 명령을 실행할 수 있습니다.",
            ),
          ],
          [
            t(
              "How do I review only the code an agent changed again?",
              "AI가 다시 수정한 부분만 보려면 어떻게 하나요?",
            ),
            t(
              "Mark the file reviewed with 검토 완료. If it changes again, choose 마지막 검토 이후 to compare it with the version you checked. For uncommitted edits, that comparison is available while the reviewed copy remains in session memory.",
              "파일에서 검토 완료를 누르세요. 파일이 다시 바뀌면 마지막 검토 이후를 선택해 이전 검토본과 비교합니다. 미커밋 파일은 앱 세션 메모리에 검토본이 남아 있을 때 비교할 수 있습니다.",
            ),
          ],
          [
            t(
              "Does Workbench include Codex?",
              "Codex를 앱 안에서 사용할 수 있나요?",
            ),
            t(
              "Version 1.0.0 can copy unresolved GitHub review threads, file locations and links for you to paste into Codex. The dedicated Codex CLI panel shown in the demo is part of the development build. The demo uses simulated responses.",
              "v1.0.0은 GitHub에서 미해결 리뷰 댓글과 파일 위치, 링크를 복사해 Codex에 붙여넣을 수 있습니다. 데모의 Codex CLI 전용 패널은 개발 버전 기능이며 데모 응답은 예시입니다.",
            ),
          ],
          [
            t(
              "Which Macs and languages are supported?",
              "어떤 Mac과 언어를 지원하나요?",
            ),
            t(
              "The v1.0.0 ZIP is for Apple Silicon Macs. The desktop app is in Korean. This website is available in English and Korean. Install ripgrep and GitHub CLI with Homebrew for search and pull request features.",
              "v1.0.0 ZIP은 Apple Silicon Mac용입니다. 앱은 한국어를 지원하고 웹사이트는 영어와 한국어를 지원합니다. 검색과 PR 기능을 쓰려면 Homebrew로 ripgrep과 GitHub CLI를 설치하세요.",
            ),
          ],
        ].map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <section id="download">
        <h2>
          {t("Bring your worktrees together.", "워크트리를 한곳에 모아보세요.")}
        </h2>
        {download}
        <p>
          {t(
            "v1.0.0 for Apple Silicon Macs · Korean UI · Not notarized by Apple",
            "v1.0.0 · Apple Silicon Mac용 · 한국어 UI · Apple 미공증",
          )}
        </p>
        <a
          href={
            repo +
            (ko
              ? "#버전별-설치"
              : "/blob/main/README.en.md#install-on-apple-silicon")
          }
        >
          {t("Installation guide", "설치 안내")}
          <ArrowUpRight size={15} />
        </a>
      </section>
      <footer>
        <Brand />
        <a href={repo}>
          GitHub <ArrowUpRight size={15} />
        </a>
        <a href={repo + "/releases"}>{t("Releases", "릴리스")}</a>
      </footer>
    </main>
  );
}
