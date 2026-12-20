"use client";
import { useEffect, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";
import { PERMISSIONS_LINE } from "./copy";
import { ensureSession } from "./session-client";

type Me = { connected: boolean; username?: string } | null;

export default function ConnectionPanel({ returnTo = "/" }: { returnTo?: string }) {
  const [me, setMe] = useState<Me>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    ensureSession()
      .then(setMe)
      .catch(() => setFailed(true));
  }, []);

  const connectLink = useRef<HTMLAnchorElement>(null);
  const focusConnect = useRef(false);

  // The Disconnect button is gone once it worked: put focus on the Connect link that took its place.
  useEffect(() => {
    if (focusConnect.current && me && !me.connected) {
      connectLink.current?.focus();
      focusConnect.current = false;
    }
  }, [me]);

  async function disconnect() {
    try {
      const res = await fetch("/api/disconnect", { method: "POST" });
      if (!res.ok) return; // still connected: stay as we are
    } catch {
      return;
    }
    focusConnect.current = true;
    setMe({ connected: false });
  }

  const connect = (
    <>
      <a ref={connectLink} className="btn primary" href={`/api/oauth/start?returnTo=${encodeURIComponent(returnTo)}`}>
        Connect Hevy
      </a>
      <p className="hint">{PERMISSIONS_LINE}</p>
    </>
  );

  return (
    <div className="stack connection" aria-live="polite">
      {failed ? connect : me === null ? null : me.connected ? (
        <div className="connected">
          <CircleCheck size={20} aria-hidden="true" className="connected-icon" />
          <div className="connected-text">
            <span className="connected-title">Connected to Hevy</span>
            <span className="connected-user">@{me.username}</span>
          </div>
          <button className="btn small quiet" type="button" onClick={disconnect}>
            Disconnect
          </button>
        </div>
      ) : (
        connect
      )}
    </div>
  );
}
