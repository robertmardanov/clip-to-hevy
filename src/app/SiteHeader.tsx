import Link from "next/link";
import AppMark from "./AppMark";

export default function SiteHeader() {
  return (
    <header className="site-header">
      <Link className="brand" href="/">
        <AppMark size={28} />
        Clip to Hevy
      </Link>
      <span className="works">Works with Hevy</span>
    </header>
  );
}
