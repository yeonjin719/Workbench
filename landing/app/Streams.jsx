import { useEffect, useRef } from "react";

// Draw a static field of filaments, then move just the highlights on a second layer.
export default function Streams() {
  const host = useRef(null);
  useEffect(() => {
    const [base, light] = host.current.children;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame,
      visible = true;
    function paint() {
      cancelAnimationFrame(frame);
      const w = base.clientWidth,
        h = base.clientHeight,
        d = Math.min(devicePixelRatio, 2);
      const [ctx, fx] = [base, light].map((c) => {
        c.width = w * d;
        c.height = h * d;
        let g = c.getContext("2d");
        g.scale(d, d);
        return g;
      });
      let seed = 72;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const nodes = [];
      for (let side of [0, 1]) {
        const extent = w * 0.51;
        for (let i = 0; i < 100; i++) {
          const a = i / 100,
            b = rand(),
            bright = i % 19 === 0;
          const point = (t) => {
            const x = extent * t;
            const rise = Math.sin(Math.PI * t);
            const y =
              h *
              (0.39 +
                0.59 * t +
                0.14 * Math.sin(t * 6.3 + side * 0.6) +
                (0.46 - a) *
                  (0.38 * Math.cos(t * 7 + side * 0.5) + 0.12) *
                  (1 - t) +
                0.14 * rise * Math.sin(t * 4 + a * 3 + side) +
                (b - 0.5) * 0.013);
            return [side ? w - x : x, y];
          };
          ctx.beginPath();
          for (let j = 0; j <= 180; j++) ctx.lineTo(...point(j / 180));
          ctx.strokeStyle = bright
            ? "#90ffe3a0"
            : `rgba(64,245,193,${0.06 + b * 0.26})`;
          ctx.lineWidth = bright ? 1 : 0.5;
          ctx.stroke();
          if (bright) nodes.push([point, rand()]);
          for (let k = 0; k < 10; k++) {
            const [x, y] = point(rand());
            ctx.fillStyle = "rgba(129,255,219," + rand() * 0.72 + ")";
            ctx.fillRect(x, y + (rand() - 0.5) * h * rand() * 0.62, 1.3, 1.3);
          }
        }
      }
      function animate(time) {
        fx.clearRect(0, 0, w, h);
        nodes.forEach(([point, offset], i) => {
          const t = (time * 0.00004 + offset) % 1;
          const [x, y] = point(t);
          const glow = fx.createRadialGradient(x, y, 0, x, y, 26);
          glow.addColorStop(0, "#cfffff");
          glow.addColorStop(0.13, "#47ffce99");
          glow.addColorStop(1, "#00fbb000");
          fx.fillStyle = glow;
          fx.fillRect(x - 26, y - 26, 52, 52);
          fx.fillStyle = "white";
          fx.beginPath();
          fx.arc(x, y, i % 2 ? 1.6 : 2.5, 0, Math.PI * 2);
          fx.fill();
        });
        if (!reduced.matches && visible) frame = requestAnimationFrame(animate);
      }
      animate(0);
    }
    const resize = new ResizeObserver(paint);
    resize.observe(base);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      paint();
    });
    observer.observe(base);
    reduced.addEventListener("change", paint);
    return () => {
      resize.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", paint);
    };
  }, []);
  return (
    <div className="streams" ref={host} aria-hidden="true">
      <canvas />
      <canvas />
    </div>
  );
}
