import { Suspense } from "react";
import Link from "next/link";
import SiteHeader from "./SiteHeader";
import ConnectionPanel from "./ConnectionPanel";
import Notices from "./Notices";
import PasteForm from "./PasteForm";
import PromoVideo from "./PromoVideo";
import ShareMenuButton from "./ShareMenuButton";

export default function Home() {
  return (
    <>
    <SiteHeader />
    <main className="page plain home">
      <section className="hero">
        <h1 className="display">Share a TikTok workout straight to Hevy</h1>
        <p className="lede">See an exercise you want to try? Share it from TikTok and it lands in a Hevy routine, with the coach’s technique tips attached.</p>
      </section>
      <div className="home-notices">
        <Suspense fallback={null}>
          <Notices />
        </Suspense>
      </div>
      <figure className="home-media">
        <PromoVideo />
        <figcaption className="hint">Video shown: @madscientistofmuscle on TikTok.</figcaption>
      </figure>
      <div className="share-action">
        <ShareMenuButton />
        <p className="hint">
          Adds “Share To Hevy” to TikTok’s share menu. One-time setup. iPhone and Android. <Link href="/shortcut">How it works</Link>
        </p>
        <ol className="steps" role="list">
          <li>In TikTok, tap Share, then “Share To Hevy”.</li>
          <li>Connect Hevy the first time.</li>
          <li>Check the exercises and save.</li>
        </ol>
      </div>
      <section className="stack home-paste" aria-labelledby="paste-heading">
        <h2 className="display" id="paste-heading">Or paste a link</h2>
        <div className="card">
          <PasteForm />
          <Link className="btn quiet small" href="/add?example=1">Try an example</Link>
        </div>
      </section>
      <div className="home-rest">
        <div className="stack">
          <div className="card">
            <ConnectionPanel />
          </div>
        </div>
        <p className="footer">
          <a href="/privacy">Privacy</a>
        </p>
      </div>
    </main>
    </>
  );
}
