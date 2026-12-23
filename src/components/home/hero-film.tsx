"use client";
/**
 * Home page hero: four slides, each a 12-second "film" of three photos (slow zoom + dissolves),
 * a woven transition between slides and a logo intro (once per browser session).
 *
 * Ported from the approved demo in demo/combined-hero on 2026-12-19.
 * The previous hero is still in src/components/home/hero-carousel.tsx (backup in backups/home-hero-2026-12-19).
 * To change a photo: replace the file in public/hero/ and keep the same name.
 */
import localFont from "next/font/local";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type CSSProperties } from "react";
import "./hero-film.css";

/* Fonts are kept in ./fonts (Google Fonts, SIL Open Font License) so the build never has to download them.
   Each file is a variable font covering the whole weight range. */
const heroSerif = localFont({
  src: [
    { path: "./fonts/bodoni-moda-latin.woff2", weight: "400 900", style: "normal" },
    { path: "./fonts/bodoni-moda-italic-latin.woff2", weight: "400 900", style: "italic" },
  ],
  variable: "--font-lx-serif",
  display: "swap",
  fallback: ["Georgia", "serif"],
});
const heroSans = localFont({
  src: [{ path: "./fonts/jost-latin.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-lx-sans",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

type FilmSlide = {
  /** Photo 1 = full view, 2 = close-up, 3 = second pose. */
  film: [string, string, string];
  /** Which part of the photo stays visible: desktop (pos, pos3) and phone (mpos, mpos2, mpos3). */
  pos: string;
  pos3?: string;
  mpos: string;
  mpos2?: string;
  mpos3: string;
  chapter: string;
  eyebrow: string;
  title: [string, string];
  sub: string;
  cta: string;
  href: string;
};

const SLIDE_MS = 12000;
const INTRO_KEY = "we-hero-intro-seen";

const SLIDES: FilmSlide[] = [
  {
    film: ["/hero/rani-1.webp", "/hero/rani-2.webp", "/hero/rani-3.webp"],
    pos: "78% 0%", mpos: "100% 0%", mpos3: "92% 0%",
    chapter: "Silk Sarees", eyebrow: "Silk Sarees", title: ["A Tradition", "to Treasure."],
    sub: "Beautiful handwoven sarees for every celebration.",
    cta: "Shop silk sarees", href: "/collections/sarees?weave=silk",
  },
  {
    film: ["/hero/ivory-1.webp", "/hero/ivory-2.webp", "/hero/ivory-3.webp"],
    pos: "78% 0%", mpos: "95% 0%", mpos2: "100% 50%", mpos3: "100% 0%",
    chapter: "Best Sellers", eyebrow: "Best Sellers", title: ["A Golden", "Celebration."],
    sub: "Radiant silk sarees, woven for unforgettable moments.",
    cta: "Shop best sellers", href: "/collections/sarees",
  },
  {
    film: ["/hero/plum-1.webp", "/hero/plum-2.webp", "/hero/plum-3.webp"],
    pos: "78% 0%", mpos: "83% 0%", mpos2: "88% 60%", mpos3: "100% 0%",
    chapter: "Festive Collection", eyebrow: "Festive Collection", title: ["Made for", "Celebrations."],
    sub: "Handwoven silk, with details to treasure.",
    cta: "Explore sarees", href: "/collections/sarees",
  },
  {
    film: ["/hero/loom-1.webp", "/hero/loom-2.webp", "/hero/loom-3.webp"],
    pos: "78% 50%", pos3: "78% 0%", mpos: "100% 50%", mpos2: "80% 50%", mpos3: "100% 0%",
    chapter: "Fabrics", eyebrow: "Fabrics", title: ["Premium", "Fabrics."],
    sub: "Pure silks and handlooms, sourced from weaving clusters we know by name.",
    cta: "Explore fabrics", href: "/collections/fabrics",
  },
];

const pad2 = (n: number) => String(n + 1).padStart(2, "0");
const ARROW = '<svg class="lx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
const BAG = '<svg class="lx-ico lx-bag" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l1 13H4zM8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5"/></svg>';
const PAUSE_ICON = '<path d="M9 6v12M15 6v12"/>';
const PLAY_ICON = '<path d="M8 5.5v13l11-6.5z"/>';

/** Text for one slide. Only the first slide is the page's h1. All strings are our own constants. */
function copyHtml(i: number) {
  const s = SLIDES[i];
  const tag = i === 0 ? "h1" : "h2";
  return `
    <p class="lx-eyebrow"><span class="lx-line"></span><span class="lx-mask"><span style="--d:80ms">${s.eyebrow}</span></span></p>
    <${tag} class="lx-title"><span class="lx-mask"><span style="--d:160ms">${s.title[0]}</span></span><span class="lx-mask"><span style="--d:300ms"><em>${s.title[1]}</em></span></span></${tag}>
    <p class="lx-sub lx-mask"><span style="--d:460ms">${s.sub}</span></p>
    <div class="lx-ctas">
      <a class="lx-btn" href="${s.href}">${BAG}<span>${s.cta}</span>${ARROW}</a>
      <a class="lx-link" href="/stores">Visit our store</a>
    </div>`;
}

export function HeroFilm() {
  const router = useRouter();
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const heroEl = rootRef.current;
    if (!heroEl) return;
    const hero: HTMLElement = heroEl;
    const q = <T extends Element>(sel: string) => hero.querySelector(sel) as T;
    const slidesWrap = q<HTMLDivElement>(".lx-slides");
    const weaveEl = q<HTMLDivElement>(".lx-weave");
    const copyEl = q<HTMLDivElement>(".lx-copy");
    const intro = q<HTMLDivElement>(".lx-intro");
    const par = q<HTMLDivElement>(".lx-par");
    const nowEl = q<HTMLSpanElement>(".lx-now > span");
    const pauseBtn = q<HTMLButtonElement>("[data-lx='pause']");
    const pauseIco = q<SVGElement>("[data-lx='pause'] svg");
    const slideEls = Array.from(slidesWrap.children) as HTMLDivElement[];
    const chapterEls = Array.from(hero.querySelectorAll<HTMLButtonElement>(".lx-chapter"));

    let dead = false;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const t = window.setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms);
      timers.add(t);
    };
    const cleanups: (() => void)[] = [];
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(type, fn as EventListener);
      cleanups.push(() => el.removeEventListener(type, fn as EventListener));
    };

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* the hero fills the screen below the sticky header (and the announcement bar above it) */
    const fit = () => {
      const header = document.querySelector("header");
      const h = (header?.offsetHeight || 110) + ((header?.previousElementSibling as HTMLElement | null)?.offsetHeight || 0);
      hero.style.setProperty("--lx-hdr", `${h}px`);
    };
    fit();
    on(window, "resize", fit);

    const phone = matchMedia("(max-width:767px)");
    const posOf = (s: FilmSlide) => (phone.matches ? s.mpos : s.pos);
    const setPos = (el: HTMLElement, s: FilmSlide) => {
      el.style.setProperty("--pos", posOf(s));
      el.style.setProperty("--pos2", (phone.matches && s.mpos2) || "55% 50%");
      el.style.setProperty("--pos3", phone.matches ? s.mpos3 : s.pos3 || s.pos);
    };
    const refreshPos = () => slideEls.forEach((el, i) => setPos(el, SLIDES[i]));
    refreshPos();
    phone.addEventListener("change", refreshPos);
    cleanups.push(() => phone.removeEventListener("change", refreshPos));

    /* photos 2 and 3 of the first slide load straight away, the other slides a few seconds later */
    const loadFilms = (els: HTMLElement[]) =>
      els.forEach((el) => el.querySelectorAll<HTMLImageElement>("img[data-src]").forEach((img) => {
        img.src = img.dataset.src as string;
        img.removeAttribute("data-src");
      }));
    loadFilms(slideEls.slice(0, 1));
    later(() => loadFilms(slideEls), 4000);

    /* only the visible slide's film plays; it restarts from photo 1 each time */
    const playClip = (i: number) => slideEls.forEach((el, k) => el.classList.toggle("lx-play", k === i));

    function renderCopy(i: number) {
      copyEl.classList.remove("lx-in", "lx-out");
      copyEl.innerHTML = copyHtml(i);
      void copyEl.offsetWidth; // commit the hidden state, then reveal
      copyEl.classList.add("lx-in");
    }

    let cur = 0, busy = false, paused = false, started = false, elapsed = 0, last = performance.now();

    function setChapterUI(i: number) {
      chapterEls.forEach((c, k) => {
        c.classList.toggle("lx-active", k === i);
        c.setAttribute("aria-current", k === i ? "true" : "false");
        (c.querySelector(".lx-fill") as HTMLElement).style.transform = k < i ? "scaleX(1)" : "scaleX(0)";
      });
      nowEl.style.transform = "translateY(-100%)";
      later(() => {
        nowEl.textContent = pad2(i);
        nowEl.style.transition = "none";
        nowEl.style.transform = "translateY(100%)";
        void nowEl.offsetWidth;
        nowEl.style.transition = "";
        nowEl.style.transform = "none";
      }, 380);
    }

    /* woven transition: the next picture arrives through alternating vertical threads */
    function weaveIn(to: number) {
      const s = SLIDES[to], W = weaveEl.clientWidth, n = W < 700 ? 9 : 16, sw = W / n, anims: Promise<unknown>[] = [];
      weaveEl.innerHTML = "";
      for (let k = 0; k < n; k++) {
        const strip = document.createElement("div");
        strip.className = "lx-strip";
        strip.style.cssText = `left:${k * sw}px;width:${sw + 1}px`;
        strip.style.setProperty("--pos", posOf(s));
        strip.innerHTML = `<img src="${s.film[0]}" alt="" style="width:${W}px;left:${-k * sw}px"><span class="lx-thread"></span>`;
        weaveEl.appendChild(strip);
        const delay = k * 52, fromTop = k % 2 === 0;
        anims.push(
          strip.animate(
            [{ clipPath: fromTop ? "inset(0 0 100% 0)" : "inset(100% 0 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
            { duration: 1050, delay, easing: "cubic-bezier(.7,0,.2,1)", fill: "forwards" },
          ).finished,
        );
        (strip.lastElementChild as HTMLElement).animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.45 }, { opacity: 0 }], { duration: 1300, delay, fill: "forwards" });
      }
      return Promise.all(anims);
    }

    function go(n: number) {
      if (busy || !started) return;
      const to = (n + SLIDES.length) % SLIDES.length;
      if (to === cur) return;
      busy = true;
      loadFilms([slideEls[to]]);
      const from = cur;
      cur = to;
      elapsed = 0;
      setChapterUI(to);
      copyEl.classList.add("lx-out");
      if (reduce) {
        slideEls[to].classList.add("lx-on");
        slideEls[from].classList.remove("lx-on");
        renderCopy(to);
        busy = false;
        return;
      }
      slideEls[from].classList.add("lx-leave");
      later(() => renderCopy(to), 900);
      weaveIn(to)
        .catch(() => undefined)
        .then(() => {
          if (dead) return;
          slideEls[to].classList.add("lx-on");
          slideEls[from].classList.remove("lx-on", "lx-leave");
          playClip(to);
          requestAnimationFrame(() => { weaveEl.innerHTML = ""; busy = false; });
        });
    }

    let raf = 0;
    const tick = (now: number) => {
      if (dead) return;
      const dt = Math.min(now - last, 100);
      last = now;
      if (started && !paused && !busy && !document.hidden) {
        // the progress line follows the film itself
        const film = slideEls[cur].querySelector(".lx-a img")?.getAnimations()[0];
        const t = Number(film?.currentTime ?? NaN);
        elapsed = Number.isFinite(t) && elapsed <= t ? t : elapsed + dt;
        const p = Math.min(elapsed / SLIDE_MS, 1);
        (chapterEls[cur].querySelector(".lx-fill") as HTMLElement).style.transform = `scaleX(${p})`;
        if (p >= 1) go(cur + 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    chapterEls.forEach((c, i) => on(c, "click", () => go(i)));
    on(q<HTMLButtonElement>("[data-lx='next']"), "click", () => go(cur + 1));
    on(q<HTMLButtonElement>("[data-lx='prev']"), "click", () => go(cur - 1));
    const setPaused = (value: boolean) => {
      paused = value;
      hero.classList.toggle("lx-paused", paused);
      pauseBtn.setAttribute("aria-label", paused ? "Play slideshow" : "Pause slideshow");
      pauseIco.innerHTML = paused ? PLAY_ICON : PAUSE_ICON;
    };
    on(pauseBtn, "click", () => setPaused(!paused));

    /* arrow keys only while the hero is on screen, and never while typing in a field */
    on(window, "keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const r = hero.getBoundingClientRect();
      if (r.bottom < 80 || r.top > innerHeight - 80) return;
      go(cur + (e.key === "ArrowRight" ? 1 : -1));
    });

    /* swipe on touch screens */
    let sx: number | null = null;
    on(hero, "pointerdown", (e) => { if (e.pointerType !== "mouse") sx = e.clientX; });
    on(hero, "pointerup", (e) => {
      if (sx == null) return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1));
    });

    /* gentle parallax with the mouse */
    if (!reduce && matchMedia("(pointer:fine)").matches) {
      on(hero, "pointermove", (e) => {
        const r = hero.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        par.style.transform = `translate3d(${-x * 22}px,${-y * 14}px,0)`;
        copyEl.style.transform = `translate3d(${x * 10}px,${y * 6}px,0)`;
      });
      on(hero, "pointerleave", () => { par.style.transform = ""; copyEl.style.transform = ""; });
    }

    /* in-site links in the slide text use client-side navigation */
    on(copyEl, "click", (e) => {
      const a = (e.target as HTMLElement).closest("a");
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const href = a.getAttribute("href");
      if (!href?.startsWith("/")) return;
      e.preventDefault();
      router.push(href);
    });

    function startHero() {
      if (started) return;
      started = true;
      elapsed = 0;
      last = performance.now();
      cur = 0;
      slideEls.forEach((el, k) => el.classList.toggle("lx-on", k === 0));
      setChapterUI(0);
      renderCopy(0);
      hero.classList.remove("lx-pre");
      playClip(0);
      if (reduce) setPaused(true); // reduced motion: stills only, no auto-advance
    }

    /* intro inside the hero only: warp threads drop, weft threads shuttle across, the curtain opens.
       Shown once per browser session so returning to the home page goes straight to the slides. */
    let introSeen = false;
    try { introSeen = sessionStorage.getItem(INTRO_KEY) === "1"; } catch { /* private mode */ }
    if (reduce || introSeen) {
      intro.classList.add("lx-gone");
      startHero();
    } else {
      try { sessionStorage.setItem(INTRO_KEY, "1"); } catch { /* private mode */ }
      const c = q<HTMLCanvasElement>(".lx-loom"), ctx = c.getContext("2d"), dpr = Math.min(devicePixelRatio || 1, 2);
      const W = hero.clientWidth, H = hero.clientHeight;
      c.width = W * dpr;
      c.height = H * dpr;
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      const gap = W < 700 ? 22 : 30, rows = W < 700 ? 9 : 13;
      const warps: { x: number; delay: number; dur: number; a: number }[] = [];
      const wefts: { y: number; dir: number; delay: number; dur: number; a: number }[] = [];
      for (let x = gap / 2; x < W; x += gap) warps.push({ x: x + (Math.random() - 0.5) * 3, delay: (Math.abs(x - W / 2) / W) * 520 + Math.random() * 160, dur: 820 + Math.random() * 260, a: 0.18 + Math.random() * 0.3 });
      for (let r = 0; r < rows; r++) wefts.push({ y: H * (0.1 + (0.8 * r) / (rows - 1)), dir: r % 2 ? -1 : 1, delay: 520 + r * 70, dur: 760, a: 0.35 + Math.random() * 0.25 });
      const ease = (t: number) => 1 - Math.pow(1 - t, 3), t0 = performance.now();
      let opened = false;
      const open = () => {
        if (opened || dead) return;
        opened = true;
        intro.classList.add("lx-open");
        startHero();
        later(() => intro.classList.add("lx-gone"), 1400);
      };
      on(q<HTMLButtonElement>(".lx-skip"), "click", () => { intro.classList.add("lx-mark-in"); open(); });
      const draw = (now: number) => {
        if (dead || (opened && now - t0 > 5000)) return;
        const t = now - t0;
        if (ctx) {
          ctx.clearRect(0, 0, W, H);
          ctx.lineWidth = 1;
          for (const w of warps) {
            const p = Math.max(0, Math.min(1, (t - w.delay) / w.dur));
            if (!p) continue;
            const y = H * ease(p), g = ctx.createLinearGradient(0, 0, 0, y);
            g.addColorStop(0, `rgba(187,154,94,${w.a * 0.5})`);
            g.addColorStop(1, `rgba(187,154,94,${w.a + 0.15})`);
            ctx.strokeStyle = g;
            ctx.beginPath(); ctx.moveTo(w.x, 0); ctx.lineTo(w.x, y); ctx.stroke();
            if (p < 1) { ctx.fillStyle = "rgba(163,18,75,.8)"; ctx.beginPath(); ctx.arc(w.x, y, 1.3, 0, 6.283); ctx.fill(); }
          }
          for (const f of wefts) {
            const p = Math.max(0, Math.min(1, (t - f.delay) / f.dur));
            if (!p) continue;
            const e = ease(p), x0 = f.dir > 0 ? 0 : W, x1 = f.dir > 0 ? W * e : W * (1 - e);
            ctx.strokeStyle = `rgba(194,24,91,${f.a * 0.8})`;
            ctx.beginPath(); ctx.moveTo(x0, f.y); ctx.lineTo(x1, f.y); ctx.stroke();
            if (p < 1) {
              ctx.save(); ctx.shadowColor = "rgba(194,24,91,.5)"; ctx.shadowBlur = 16; ctx.fillStyle = "#C2185B";
              ctx.beginPath(); ctx.ellipse(x1, f.y, 9, 1.8, 0, 0, 6.283); ctx.fill(); ctx.restore();
            }
          }
        }
        if (t > 1100) intro.classList.add("lx-mark-in");
        if (t > 3500) open();
        requestAnimationFrame(draw);
      };
      requestAnimationFrame(draw);
    }

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      timers.forEach((t) => clearTimeout(t));
      cleanups.forEach((fn) => fn());
    };
  }, [router]);

  return (
    <section
      ref={rootRef}
      className={`lx lx-pre ${heroSerif.variable} ${heroSans.variable}`}
      aria-roledescription="carousel"
      aria-label="Featured collections"
    >
      <div className="lx-stage">
        <div className="lx-par">
          <div className="lx-slides">
            {SLIDES.map((s, i) => (
              <div
                key={s.chapter}
                className={i === 0 ? "lx-slide lx-on" : "lx-slide"}
                style={{ "--dpos": s.pos, "--dpos3": s.pos3 ?? s.pos, "--mpos": s.mpos, "--mpos2": s.mpos2 ?? "55% 50%", "--mpos3": s.mpos3 } as CSSProperties}
                aria-hidden="true"
              >
                {(["a", "b", "c"] as const).map((k, j) => (
                  <div key={k} className={`lx-shot lx-${k}`}>
                    {/* only the very first photo loads with the page; the rest load a moment later (see loadFilms) */}
                    {i === 0 && j === 0 ? (
                      <img src={s.film[j]} alt="" decoding="async" fetchPriority="high" />
                    ) : (
                      <img data-src={s.film[j]} alt="" decoding="async" />
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="lx-weave" />
        </div>
        <div className="lx-shade" />
      </div>

      <div className="lx-content">
        <div className="lx-copy" dangerouslySetInnerHTML={{ __html: copyHtml(0) }} suppressHydrationWarning />
      </div>

      <div className="lx-foot">
        <div className="lx-counter" aria-hidden="true">
          <span className="lx-now"><span>01</span></span>
          <span className="lx-sep" />
          <span className="lx-tot">{pad2(SLIDES.length - 1)}</span>
        </div>
        <ol className="lx-chapters">
          {SLIDES.map((s, i) => (
            <li key={s.chapter}>
              <button type="button" className={i === 0 ? "lx-chapter lx-active" : "lx-chapter"} aria-label={`Show ${s.chapter}`}>
                <span className="lx-track"><span className="lx-fill" /></span>
                <span className="lx-num">{pad2(i)}</span>
                <span className="lx-name">{s.chapter}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="lx-controls">
          <button className="lx-ctrl" data-lx="prev" type="button" aria-label="Previous collection">
            <svg className="lx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <button className="lx-ctrl" id="lxPause" data-lx="pause" type="button" aria-label="Pause slideshow">
            <svg className="lx-ico" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PAUSE_ICON }} />
          </button>
          <button className="lx-ctrl" data-lx="next" type="button" aria-label="Next collection">
            <svg className="lx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
      </div>

      <div className="lx-intro" aria-hidden="true" suppressHydrationWarning>
        <div className="lx-curtain lx-l" />
        <div className="lx-curtain lx-r" />
        <canvas className="lx-loom" />
        <div className="lx-mark">
          <img src="/hero/logo.png" width={469} height={285} alt="" />
          <i />
          <span>Tradition in every weave</span>
        </div>
        <button className="lx-skip" type="button" tabIndex={-1}>Skip</button>
      </div>
      {/* before the page's code loads: visitors who already saw the intro this session skip the curtain at once */}
      <script
        dangerouslySetInnerHTML={{
          __html: `try{if(sessionStorage.getItem("${INTRO_KEY}")==="1"||matchMedia("(prefers-reduced-motion: reduce)").matches){var i=document.currentScript.previousElementSibling;i&&i.classList.add("lx-gone")}}catch(e){}`,
        }}
      />
    </section>
  );
}
