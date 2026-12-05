import { getOwnerSession } from "@/lib/auth/owner";

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "owner";
  const head = user.slice(0, 2);
  return `${head}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
}

/** Server component: shows the real session state and a POST sign-out. */
export async function OwnerSessionPanel() {
  const state = await getOwnerSession();
  if (!state.signedIn) return null;
  const expires = new Date(state.session.exp * 1000);
  return (
    <section className="glass-panel stack owner-session" aria-labelledby="owner-session-title">
      <h2 id="owner-session-title">Owner session</h2>
      <p>
        Signed in as <strong>{maskEmail(state.ownerEmail)}</strong>. This device’s session ends{" "}
        <time dateTime={expires.toISOString()}>
          {expires.toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" })}{" "}
          ET
        </time>
        .
      </p>
      <form action="/logout" method="post">
        <button type="submit" className="btn owner-signout">
          Sign out on this device
        </button>
      </form>
    </section>
  );
}
