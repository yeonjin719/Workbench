import { useState, useRef } from "react";
import {
  GitCompare,
  GitPullRequest,
  Bot,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export default function Screens({ t }) {
  const [selected, select] = useState(0);
  const [zoom, setZoom] = useState(false);
  const modal = useRef(null);
  const screens = [
    [
      "git",
      GitCompare,
      t("Git & terminal", "Git과 터미널"),
      t(
        "Compare cart.ts side by side while the test output stays visible below.",
        "좌우로 cart.ts 변경을 비교하면서 하단 터미널에서 테스트 결과를 확인하세요.",
      ),
    ],
    [
      "review",
      GitPullRequest,
      t("PR review", "PR 리뷰"),
      t(
        "Read the unresolved thread beside the code it refers to, then reply in place.",
        "미해결 대화에서 리뷰 당시 코드와 댓글을 함께 보고 바로 답글을 남기세요.",
      ),
    ],
    [
      "codex",
      Bot,
      "Codex",
      t(
        "Keep the Codex conversation open beside the diff and terminal. This panel is in development.",
        "변경 코드와 터미널 옆에 Codex 대화를 함께 열어둔 모습입니다. 전용 패널은 개발 중이에요.",
      ),
    ],
  ];
  const [file, , label, description] = screens[selected];
  const src = "/screens/" + file + ".png";
  const version =
    selected === 2 ? t("Development build", "개발 버전") : "v1.0.0";
  const expand = t("Enlarge screenshot", "화면 확대");
  return (
    <section id="screens" aria-label={t("App screenshots", "앱 화면")}>
      <div className="screenTabs">
        {screens.map(([id, Icon, text], i) => (
          <button
            key={id}
            onClick={() => select(i)}
            aria-pressed={i === selected}
          >
            <Icon size={16} />
            {text}
            {i === 2 && <small>{t("Preview", "개발 중")}</small>}
          </button>
        ))}
      </div>
      <button
        className="screenShot"
        aria-label={expand}
        onClick={() => {
          setZoom(window.innerWidth < 760);
          modal.current.showModal();
        }}
      >
        <img
          key={src}
          src={src}
          alt={description}
          width={2220}
          height={1410}
          fetchPriority="high"
        />
        <span>
          <Maximize2 size={17} />
        </span>
      </button>
      <div className="screenNotes" aria-live="polite">
        <strong>
          {version} · {t("App UI with sample data", "앱 화면 · 예제 데이터")}
        </strong>
        <p>{description}</p>
      </div>
      <dialog
        ref={modal}
        className="lightbox"
        aria-label={label}
        onClick={(e) => {
          if (e.target === modal.current) modal.current.close();
        }}
      >
        <div className="lightTools">
          <strong>
            {label} · {version}
          </strong>
          <button
            aria-label={zoom ? t("Fit to screen", "화면에 맞추기") : expand}
            onClick={() => setZoom(!zoom)}
          >
            {zoom ? <ZoomOut /> : <ZoomIn />}
          </button>
          <button
            aria-label={t("Close", "닫기")}
            onClick={() => modal.current.close()}
          >
            <X />
          </button>
        </div>
        <div className="imageScroll" key={zoom} tabIndex={0}>
          <img alt={description} className={zoom ? "zoom" : ""} src={src} />
        </div>
      </dialog>
    </section>
  );
}
