import Link from "next/link";
import SiteHeader from "../SiteHeader";
import { ANDROID_STEPS_VISIBLE, SHORTCUT_ICLOUD_URL, SHORTCUT_NAME, SHORTCUT_TARGET, shortcutInstallUrl } from "@/lib/shortcut";

export const metadata = { title: "Add to your share menu · Clip to Hevy" };

export default function ShortcutPage() {
  const installUrl = shortcutInstallUrl(SHORTCUT_ICLOUD_URL);
  return (
    <>
    <SiteHeader />
    <main className="page plain">
      <h1 className="display">Add Clip to Hevy to your share menu</h1>
      <p className="lede">Adds a “Share To Hevy” button to TikTok’s share menu, so you never have to copy a link. One-time setup.</p>

      {installUrl ? (
        <section className="card">
          <a className="btn primary" href={installUrl} rel="noopener">
            Add to share menu
          </a>
          <ol className="steps" role="list">
            <li>Tap the button and choose &quot;Add Shortcut&quot;.</li>
            <li>In TikTok, tap Share, then the three dots (More), and pick &quot;{SHORTCUT_NAME}&quot; from the list.</li>
            <li>Check the exercises and save them to Hevy.</li>
          </ol>
        </section>
      ) : null}

      <section className="card">
        <h2 className="display">Build it yourself (2 minutes)</h2>
        <ol className="steps" role="list">
          <li>Open the Shortcuts app and tap + to make a new shortcut.</li>
          <li>Tap the name at the top, choose Rename, and call it &quot;{SHORTCUT_NAME}&quot;.</li>
          <li>
            Tap the ⓘ button in the bottom toolbar and turn on &quot;Show in Share Sheet&quot;. In the new block at the top, tap the
            blue list of types and leave only URLs selected.
          </li>
          <li>
            <span>
              Add the action &quot;Text&quot; and type <code className="copy">{SHORTCUT_TARGET}</code>, then insert the &quot;Shortcut
              Input&quot; variable right after the =.
            </span>
          </li>
          <li>Add the action &quot;Open URLs&quot; and set it to open the Text from step 4. Tap Done.</li>
        </ol>
        <p>The finished shortcut has three blocks: Receive URLs from Share Sheet, Text, Open.</p>
        <p className="hint">Menu names can differ a little between iOS versions.</p>
      </section>

      {ANDROID_STEPS_VISIBLE ? (
        <section className="card" id="android">
          <h2 className="display">On Android</h2>
          <ol className="steps" role="list">
            <li>Open clip-to-hevy.vercel.app in Chrome.</li>
            <li>Tap the menu, then “Add to Home screen”, then “Install”.</li>
            <li>In TikTok, tap Share, then More, then Clip to Hevy.</li>
          </ol>
        </section>
      ) : null}

      <p>
        Works on iPhone, iPad and Android phones with Chrome. On other devices, paste the link on the <Link href="/">home page</Link>.
      </p>
      <p className="footer">
        <Link href="/">Back to home</Link>
      </p>
    </main>
    </>
  );
}
