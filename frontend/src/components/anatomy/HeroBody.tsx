"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useStartHeavyVisual } from "@/hooks/useStartHeavyVisual";

const Hero3DAtlas = dynamic(() => import("./Hero3DAtlas"), { ssr: false });

/**
 * The landing-page body: a still image first, replaced by the live 3D scene once that is ready.
 * If the scene cannot run, the still stays. Stills come from scripts/build-hero-poster.mjs.
 */
export default function HeroBody() {
  const start3D = useStartHeavyVisual();
  const [live, setLive] = useState(false);

  return (
    <div className="relative w-full h-full">
      <picture>
        <source media="(max-width: 639px)" srcSet="/brand/hero-body-phone.webp" />
        <img
          src="/brand/hero-body-wide.webp"
          alt="Human anatomy model showing muscles, bones and blood vessels"
          width={810}
          height={930}
          className={`absolute inset-0 m-auto h-full w-auto max-w-none left-1/2 -translate-x-1/2 right-auto transition-opacity duration-500 pointer-events-none ${
            live ? "opacity-0" : "opacity-100"
          }`}
        />
      </picture>
      {start3D && (
        <div className={`absolute inset-0 transition-opacity duration-500 ${live ? "opacity-100" : "opacity-0"}`}>
          <Hero3DAtlas onReady={() => setLive(true)} />
        </div>
      )}
      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-xs text-[11px] text-[#545B61] whitespace-nowrap pointer-events-none select-none flex items-center gap-1.5 font-medium">
        <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B] ae-pulse" />
        <span>Drag to rotate 360°</span>
      </div>
    </div>
  );
}
