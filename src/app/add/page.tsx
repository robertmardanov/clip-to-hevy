import { Suspense } from "react";
import SiteHeader from "../SiteHeader";
import AddRoute from "./AddRoute";

export const metadata = { title: "Add exercise · Clip to Hevy" };

export default function AddPage() {
  return (
    <>
    <SiteHeader />
    <main className="page">
      {/* The heading is drawn by AddFlow, which knows whether the clip is one exercise or a workout. */}
      <Suspense
        fallback={
          <>
            <h1 className="display">Add exercise</h1>
            <p className="muted" role="status">Loading…</p>
          </>
        }
      >
        <AddRoute />
      </Suspense>
    </main>
    </>
  );
}
