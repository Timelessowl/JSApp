import { Alert, IconButton, Stack, Typography } from "@mui/material";
import { useState } from "react";
import KeyRoundedIcon from "@mui/icons-material/KeyRounded";
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { afterSignIn, api, errorMessage } from "../api";
import type { SignInResult } from "../types";
import { GoogleSignIn } from "./GoogleSignIn";

export function OtherLoginMethods({ remember }: { remember: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // API-06: the browser offers its saved passkeys, so no username is needed.
  async function loginWithPasskey() {
    setBusy(true);
    setError("");
    try {
      const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>("POST", "/passkey/login/options");
      const response = await startAuthentication({ optionsJSON });
      afterSignIn(await api<SignInResult>("POST", "/passkey/login", { response, remember }));
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }
  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Typography component="h2" variant="subtitle2" align="center">
        Другие способы входа
      </Typography>
      <Stack
        direction="row"
        spacing={2}
        sx={{ justifyContent: "center", alignItems: "flex-start" }}
        role="group"
        aria-label="Другие способы входа"
      >
        <GoogleSignIn remember={remember} iconOnly />
        <IconButton
          type="button"
          aria-label="Войти с ключом доступа"
          disabled={busy}
          onClick={loginWithPasskey}
          sx={{
            width: 44,
            height: 44,
            border: 1,
            borderColor: "divider",
            borderRadius: "50%",
            color: "text.primary",
          }}
        >
          <KeyRoundedIcon />
        </IconButton>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
