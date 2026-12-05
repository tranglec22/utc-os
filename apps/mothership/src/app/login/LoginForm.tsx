"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "./actions";

const initial: LoginState = { status: "idle" };

export function LoginForm({ configured, next, signedOut }: { configured: boolean; next: string; signedOut: boolean }) {
  const [state, formAction, pending] = useActionState(loginAction, initial);
  const locked = !configured || state.status === "locked";

  if (locked) {
    return (
      <div className="login-locked" role="status">
        <span className="login-lock-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="5" y="10.5" width="14" height="10" rx="2" />
            <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
          </svg>
        </span>
        <p className="login-locked-title">Locked</p>
        <p className="login-locked-text">
          Owner login isn’t set up on this server yet, so nobody can sign in and nothing is shown. This is the safe
          default.
        </p>
        <p className="login-locked-hint">Setup steps: docs/mothership-v2/OWNER-LOGIN.md</p>
      </div>
    );
  }

  return (
    <form className="login-form" action={formAction} noValidate>
      <input type="hidden" name="next" value={next} />
      {signedOut && state.status === "idle" ? (
        <p className="login-note" role="status">
          Signed out on this device.
        </p>
      ) : null}
      <label className="login-field">
        <span>Owner email</span>
        <input
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={320}
          defaultValue={state.email ?? ""}
        />
      </label>
      <label className="login-field">
        <span>Passphrase</span>
        <input name="password" type="password" autoComplete="current-password" required maxLength={1024} />
      </label>
      {state.status === "error" ? (
        <p className="login-error" role="alert">
          {state.message}
        </p>
      ) : null}
      <button className="login-submit" type="submit" disabled={pending}>
        {pending ? "Checking…" : "Enter the bridge"}
      </button>
    </form>
  );
}
