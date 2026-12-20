"use client";
import { useSearchParams } from "next/navigation";

export default function Notices() {
  const p = useSearchParams();
  if (p.get("denied")) return <p className="notice" role="status">You didn’t allow access, so nothing was connected. Connect Hevy to try again.</p>;
  if (p.get("error") === "connect") return <p className="notice error" role="status">Connecting to Hevy didn’t finish. Try again.</p>;
  return null;
}
