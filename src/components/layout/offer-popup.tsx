"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy, X } from "lucide-react";

const CODE = "WELCOME10";
const STORAGE_KEY = "we-offer-popup-seen";

const GOLD_BTN = "linear-gradient(180deg,#a8690f 0%,#7a4606 55%,#5c3304 100%)";

function Laurel({ flip }: { flip?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 40 70" className={`h-9 w-5 shrink-0 text-[#c9922a] sm:h-10 sm:w-6 ${flip ? "-scale-x-100" : ""}`} fill="currentColor">
      <path d="M30 66C12 56 6 36 10 6c8 8 12 20 20 60Z" opacity=".25" />
      {[10, 20, 30, 40, 50].map((y, i) => (
        <path key={y} d={`M${12 + i * 3} ${y + 8}c-6-1-9-6-9-12 6 0 10 4 9 12Zm4-4c4-4 9-4 12-1-3 4-8 5-12 1Z`} />
      ))}
    </svg>
  );
}

/** Static golden welcome-offer popup. Shows once per browser session after a short delay. */
export function OfferPopup() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(STORAGE_KEY)) return;
    } catch {
      /* storage unavailable: still show once */
    }
    const t = setTimeout(() => setOpen(true), 4000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(CODE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: code is still visible */
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[3px] animate-[we-fade-in_0.3s_ease-out]"
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome offer"
    >
      {/* gold frame */}
      <div
        className="relative my-auto w-full max-w-[760px] rounded-[26px] bg-[linear-gradient(135deg,#f7d774,#b8791a_40%,#f7d774_60%,#a8690f)] p-[3px] shadow-[0_30px_80px_-20px_rgba(120,70,5,0.8)] animate-[we-modal-in_0.55s_cubic-bezier(0.22,1,0.36,1)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative overflow-hidden rounded-[23px] bg-[linear-gradient(180deg,#ffe3ad_0%,#fdeed4_35%,#fcefd4_60%,#ffe5b3_100%)]">
          <div className="grid md:grid-cols-[44%_1fr]">
            {/* fabric image */}
            <div className="relative h-36 overflow-hidden md:h-auto md:min-h-[430px]">
              <Image
                src="/offer/offer-saree.webp"
                alt="Silk sarees with a gift box"
                fill
                sizes="(min-width: 768px) 340px, 100vw"
                className="origin-top-left object-cover object-[0%_40%] max-md:scale-[1.45] md:object-[50%_90%] md:[mask-image:linear-gradient(to_right,#000_88%,transparent_100%)] md:[-webkit-mask-image:linear-gradient(to_right,#000_88%,transparent_100%)]"
              />
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#fdf3dd] to-transparent md:hidden" />
            </div>

            {/* content */}
            <div className="relative px-5 pb-6 pt-5 text-center text-[#6b3f06] sm:px-8 md:py-7">
              <div className="relative -top-3 mx-auto h-16 w-24">
                <Image
                  src="/offer/offer-gift.webp"
                  alt=""
                  width={520}
                  height={339}
                  priority
                  className="h-full w-full object-contain"
                />
              </div>

              <p
                className="mx-auto -mt-1 inline-block rounded-full border border-[#f1c24f] px-5 py-1.5 text-sm font-semibold text-[#fff3cf] shadow-[0_6px_14px_-6px_rgba(92,51,4,0.7)] sm:text-base"
                style={{ backgroundImage: GOLD_BTN }}
              >
                Special Welcome Offer
              </p>

              <div className="mt-3 flex items-center justify-center gap-1">
                <Laurel />
                <p className="font-display text-[34px] font-semibold leading-none sm:text-[44px]">
                  <span className="text-[0.8em] text-[#6b3f06]">Flat </span>
                  <span className="font-bold text-[#a8690f]">10% OFF</span>
                </p>
                <Laurel flip />
              </div>
              <p className="mt-2 text-[15px] leading-snug sm:text-base">
                on your first order of
                <br />
                handwoven sarees &amp; fabrics
              </p>

              <button
                type="button"
                onClick={copy}
                aria-label={`Copy code ${CODE}`}
                className="mt-4 flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#b8791a]/70 bg-white/40 px-4 py-2.5 transition hover:bg-white/70"
              >
                <span className="border-r border-[#b8791a]/40 pr-3 text-sm text-[#6b3f06]/80">Use Code</span>
                <span className="text-xl font-extrabold tracking-wide sm:text-2xl">{CODE}</span>
                {copied ? <Check className="h-5 w-5 text-[#a8690f]" /> : <Copy className="h-5 w-5 text-[#a8690f]" />}
              </button>

              <Link
                href="/new-arrivals"
                onClick={close}
                className="relative mt-3 flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-full border-2 border-[#f1c24f] text-lg font-semibold text-white shadow-[0_10px_22px_-10px_rgba(92,51,4,0.9)] transition hover:brightness-110"
                style={{ backgroundImage: GOLD_BTN }}
              >
                Shop Now <ArrowRight className="h-5 w-5" />
                <span aria-hidden className="we-anim pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-[we-sweep_3.2s_ease-in-out_infinite]" />
              </Link>
              <button type="button" onClick={close} className="mt-3 text-sm underline underline-offset-4 hover:text-[#a8690f]">
                No, Thanks
              </button>
            </div>
          </div>

          {/* shine sweep across the whole card */}
          <span aria-hidden className="we-anim pointer-events-none absolute inset-y-0 left-0 w-1/5 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-[we-sweep_5s_ease-in-out_1s_infinite]" />

          <button
            type="button"
            onClick={close}
            aria-label="Close offer"
            className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-[#f1c24f] bg-[#fff8e6] text-[#7a4606] shadow-md transition hover:scale-105"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
