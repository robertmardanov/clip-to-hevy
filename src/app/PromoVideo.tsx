"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

/** A silent, looping hero that starts on its own; the button is the user's way to stop it (WCAG 2.2.2). */
export default function PromoVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(true);
  const [reduced] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const on = () => setPlaying(true);
    const off = () => setPlaying(false);
    v.addEventListener("play", on);
    v.addEventListener("pause", off);
    // React does not write the muted attribute into the HTML, and iOS Safari only autoplays a video it knows is muted.
    v.muted = true;
    v.defaultMuted = true;
    if (reduced) {
      v.pause();
      off();
    } else {
      // Start it ourselves; if the browser still refuses (Low Power Mode), show the Play button instead of a false Pause.
      const started = v.play();
      if (started) started.then(on, off);
      else if (v.paused) off();
    }
    return () => {
      v.removeEventListener("play", on);
      v.removeEventListener("pause", off);
    };
  }, [reduced]);

  function toggle() {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play()?.catch(() => {});
    else v.pause();
  }

  return (
    <div className="promo-frame">
      <video
        ref={ref}
        className="promo"
        muted
        loop
        playsInline
        autoPlay={!reduced}
        preload="metadata"
        width={1080}
        height={1920}
        aria-label="Clip to Hevy in 30 seconds: sharing a TikTok exercise to Hevy"
      >
        {/* The light render first: a browser takes the first source whose media matches. The frame's CSS background is the poster. */}
        <source src="/promo-light.mp4" type="video/mp4" media="(prefers-color-scheme: light)" />
        <source src="/promo.mp4" type="video/mp4" />
      </video>
      <button type="button" className="promo-toggle" onClick={toggle} aria-label={playing ? "Pause video" : "Play video"}>
        {playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
      </button>
    </div>
  );
}
