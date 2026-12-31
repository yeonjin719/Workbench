import { useState, useRef, useEffect } from "react";
import { Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";

export default function Demo({ t }) {
  const [expanded, expand] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [session, restart] = useState(0);
  const [width, measure] = useState(1180);
  const viewport = useRef(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      measure(entry.contentRect.width),
    );
    observer.observe(viewport.current);
    const escape = (e) => {
      if (e.key === "Escape") expand(false);
    };
    window.addEventListener("keydown", escape);
    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", escape);
    };
  }, []);
  const scale = zoom ? 1 : Math.min(width / 1480, 1);
  const height = expanded
    ? Math.max(
        870,
        (typeof window === "undefined" ? 940 : window.innerHeight - 160) /
          scale,
      )
    : 940;
  return (
    <section
      id="demo"
      className={expanded ? "demoExpanded" : ""}
      aria-label={t("Interactive app", "앱 체험")}
    >
      <div className="demoHeader">
        <div>
          <strong>{t("Try Workbench", "Workbench 체험")}</strong>
          <small>{t("Development build", "개발 버전")}</small>
        </div>
        <div>
          <button
            onClick={() => restart((n) => n + 1)}
            aria-label={t("Reset demo", "초기화")}
            title={t("Reset demo", "초기화")}
          >
            <RotateCcw size={17} />
          </button>
          <button
            onClick={() => setZoom(!zoom)}
            aria-label={
              zoom ? t("Fit", "화면 맞춤") : t("Actual size", "원본 크기")
            }
            title={zoom ? t("Fit", "화면 맞춤") : t("Actual size", "원본 크기")}
          >
            {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
          </button>
          <button
            aria-label={
              expanded ? t("Close", "닫기") : t("Expand", "크게 보기")
            }
            aria-pressed={expanded}
            onClick={() => {
              expand(!expanded);
              setZoom(!expanded && width < 900);
            }}
          >
            {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            {expanded ? t("Close", "닫기") : t("Expand", "크게 보기")}
          </button>
        </div>
      </div>
      <p>
        {t(
          "The Korean desktop UI runs here with sample data. Git, GitHub, terminal and Codex actions are simulated in this tab.",
          "앱의 한국어 화면을 그대로 사용합니다. Git·GitHub·터미널·Codex 동작은 이 탭의 예제 데이터에만 반영됩니다.",
        )}
      </p>
      <div className="demoViewport" ref={viewport}>
        <div style={{ width: 1480 * scale, height: height * scale }}>
          <iframe
            key={session}
            title="Workbench · 한국어"
            sandbox="allow-scripts"
            src="/workbench/index.html"
            loading="lazy"
            width="1480"
            height={height}
            style={{ transform: "scale(" + scale + ")" }}
          />
        </div>
      </div>
      <p>
        {t(
          "Try it: mark cart.ts reviewed (검토 완료), open Codex 대화, then 이어가기. Send a sample edit and compare the new diff.",
          "cart.ts에서 검토 완료를 누른 뒤 Codex 대화 → 이어가기를 열어 보세요. 예제 수정 요청을 보내면 마지막 검토 이후 변경을 비교할 수 있어요.",
        )}
      </p>
    </section>
  );
}
