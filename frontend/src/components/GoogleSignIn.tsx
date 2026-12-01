import { Alert, Stack, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { googleScriptUrl } from "../constants";
import { afterSignIn, api, ApiError, errorMessage } from "../api";
import type { SecurityData, SignInResult } from "../types";

let scriptLoading: Promise<void> | undefined;

function loadGoogleScript() {
  scriptLoading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = googleScriptUrl;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoading = undefined;
      reject(new Error("Не удалось загрузить вход через Google."));
    };
    document.head.append(script);
  });
  return scriptLoading;
}

/**
 * Google's official button (Google Identity Services). The ID token goes to the backend,
 * which verifies it. mode="link" attaches Google to the signed-in account (API-08).
 */
export function GoogleSignIn({
  mode = "login",
  remember = false,
  iconOnly = false,
  onLinked,
}: {
  mode?: "login" | "link";
  remember?: boolean;
  iconOnly?: boolean;
  onLinked?: (security: SecurityData) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef({ remember, onLinked });
  latest.current = { remember, onLinked };
  // Each attempt needs a fresh nonce from the backend, so the button is re-created after every try.
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    async function handleCredential({ credential }: google.accounts.id.CredentialResponse) {
      setBusy(true);
      setError("");
      try {
        if (mode === "link") {
          latest.current.onLinked?.(await api<SecurityData>("POST", "/google/link", { credential }));
        } else {
          afterSignIn(await api<SignInResult>("POST", "/google", {
            credential,
            remember: latest.current.remember,
          }));
          return;
        }
      } catch (failure) {
        setError(errorMessage(failure));
      } finally {
        setBusy(false);
      }
      setAttempt((value) => value + 1);
    }
    Promise.all([
      api<{ clientId: string; nonce: string }>("GET", "/google/config"),
      loadGoogleScript(),
    ]).then(([config]) => {
      if (!active || !container.current) return;
      google.accounts.id.initialize({
        client_id: config.clientId,
        nonce: config.nonce,
        callback: (response) => void handleCredential(response),
      });
      container.current.replaceChildren();
      google.accounts.id.renderButton(container.current, iconOnly
        ? { type: "icon", shape: "circle", size: "large" }
        : { type: "standard", theme: "outline", size: "large", shape: "rectangular", locale: "ru",
            text: mode === "link" ? "continue_with" : "signin_with" });
    }).catch((failure) => {
      if (!active) return;
      // 503: GOOGLE_CLIENT_ID is not set on the backend.
      if (failure instanceof ApiError && failure.status === 503) setUnavailable(true);
      else setError(errorMessage(failure));
    });
    return () => {
      active = false;
    };
  }, [attempt, iconOnly, mode]);

  if (unavailable) {
    return (
      <Typography variant="body2" color="text.secondary" sx={iconOnly || mode === "link" ? undefined : { mt: 2 }}>
        Вход через Google не настроен.
      </Typography>
    );
  }
  return (
    <Stack spacing={1} sx={iconOnly || mode === "link" ? undefined : { mt: 2 }}>
      <div ref={container} aria-label="Войти через Google" style={{ minHeight: 40 }} />
      {busy && <p role="status">Подтверждение входа…</p>}
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
