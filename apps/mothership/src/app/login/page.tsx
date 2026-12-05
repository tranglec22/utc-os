import type { Metadata } from "next";
import { readAuthConfig } from "@/lib/auth/config";
import { safeNextPath } from "@/lib/auth/gate";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Owner access — UTC.OS Mothership",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const config = readAuthConfig();
  const next = safeNextPath(typeof params.next === "string" ? params.next : undefined);
  const signedOut = params.signedOut === "1";

  return (
    <main className="login" data-auth={config.configured ? "configured" : "locked"}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="login-bg" src="/reference/bridge-anchor.jpg" alt="" aria-hidden="true" />
      <div className="login-scrim" aria-hidden="true" />
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-crest" aria-hidden="true">
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="46" className="crest-ring" />
            <circle cx="50" cy="50" r="38" className="crest-ring thin" />
            <path className="crest-mark" d="M50 22 L57 42 L78 42 L61 55 L68 76 L50 63 L32 76 L39 55 L22 42 L43 42 Z" />
            <circle cx="50" cy="50" r="5" className="crest-core" />
          </svg>
        </div>
        <p className="login-kicker">Owner access</p>
        <h1 id="login-title" className="login-title">
          UTC.OS
          <span>Mothership</span>
        </h1>
        <LoginForm configured={config.configured} next={next} signedOut={signedOut} />
        <p className="login-foot">Experimental build · not the live UTC.OS site</p>
      </section>
    </main>
  );
}
