import Link from "next/link";
import SiteHeader from "../SiteHeader";

export const metadata = { title: "Privacy · Clip to Hevy" };

export default function Privacy() {
  return (
    <>
    <SiteHeader />
    <main className="page plain">
      <h1 className="display">Privacy</h1>
      <div className="prose">
        <section className="card">
          <h2>What it reads</h2>
        <p>
          When you give it a TikTok link, the app reads the caption, the text shown on screen and, when TikTok provides them, the video’s subtitles. It never
          downloads or keeps the video itself.
        </p>
        </section>
        <section className="card">
          <h2>What goes to an AI model</h2>
        <p>
          That caption, on-screen text and subtitles are sent to an AI model (Anthropic’s Claude) to find the exercises and the
          technique tips in it, and to guess the type of exercise, the equipment and the muscle group in case you create the exercise in Hevy. If
          you paste the workout text instead of a link, the text you paste yourself is sent to the AI model in the same way. Matching those
          exercises to your Hevy exercise list happens in the app, without the AI.
        </p>
        <p>
          The one other thing that can go to the AI model is an exercise name: only if you tap Suggest cues on an
          exercise, that exercise’s name is sent to get general technique tips. Those tips are labelled as coming from the
          app, not from the video, and are saved in Hevy with the word “Suggested:” in front.
        </p>
        <p>
          Anthropic deletes what is sent to it within 30 days, unless it has to keep it longer to enforce its usage policy or to comply
          with the law, and does not use it to train its models. Clip to Hevy itself keeps none of it.{" "}
          <a href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data" rel="noopener noreferrer">
            Anthropic’s data retention policy
          </a>
        </p>
        </section>
        <section className="card">
          <h2>What is stored</h2>
        <p>
          Your Hevy connection is stored only in an encrypted cookie in your browser. It lasts for up to a year after your last visit.
          A second cookie holds a count of today’s clips and cue suggestions, so the app can stop at 20 a day, and the date of your last
          visit. A third, short-lived cookie is used only while you connect to Hevy; it holds the page to return to and a one-time code
          that checks the reply came from Hevy. The app keeps no copy of your clips or your Hevy data. To enforce the daily limits, its
          server keeps two numbers per connected account, the count of today’s clips and cue suggestions and the count of today’s
          requests to Hevy, under a scrambled ID, and one number for the whole app. Each is deleted within three days. These counts are held by Upstash, the app’s data store.
        </p>
        <p>
          As with any website, the host’s request log records the address of each page you open. For the page that reads a clip, that
          address includes the TikTok link and any text shared with it.
        </p>
        </section>
        <section className="card">
          <h2>What it asks Hevy for</h2>
        <p>
          Permission to read and edit your routines and exercises. It never asks for your workouts. Nothing is written to
          Hevy until you tap Save or Create custom exercise.
        </p>
        </section>
        <section className="card">
          <h2>How to disconnect</h2>
        <ul>
          <li>Tap Disconnect on the home page. This removes your Hevy connection from the cookie. The count of today’s clips stays until the next day.</li>
          <li>To cut off access completely, remove Clip to Hevy from the apps you have connected in Hevy.</li>
        </ul>
        </section>
        <p className="footer">
          <Link href="/">Back to home</Link>
        </p>
      </div>
    </main>
    </>
  );
}
