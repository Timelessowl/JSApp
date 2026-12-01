import { paths } from "../routes";
import { Alert, Button, Divider, Stack, Typography } from "@mui/material";
import GoogleIcon from "@mui/icons-material/Google";
import KeyRoundedIcon from "@mui/icons-material/KeyRounded";
import ShieldRoundedIcon from "@mui/icons-material/ShieldRounded";
import { startRegistration, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { useEffect, useState, type ReactNode } from "react";
import { api, errorMessage } from "../api";
import type { SecurityData } from "../types";
import { Form } from "./Form";
import { CodeField } from "./Fields";
import { GoogleSignIn } from "./GoogleSignIn";

function MethodRow({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Stack
      direction="row"
      sx={{
        justifyContent: "space-between",
        alignItems: "center",
        gap: 1,
        py: 2,
        minHeight: 64,
      }}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        {icon}
        <Typography>{label}</Typography>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        {children}
      </Stack>
    </Stack>
  );
}

/** SECURITY-01..03 and API-11: password, passkey, Google and two-factor settings. */
export function SecuritySettings() {
  const [security, setSecurity] = useState<SecurityData>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [twoFactorForm, setTwoFactorForm] = useState(false);

  async function refresh() {
    setError("");
    setSecurity(await api<SecurityData>("GET", "/security"));
  }
  useEffect(() => {
    refresh().catch((failure) => setError(errorMessage(failure)));
  }, []);

  async function run(name: string, action: () => Promise<SecurityData>) {
    setBusy(name);
    setError("");
    try {
      setSecurity(await action());
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  }

  // API-09: add a passkey (browser prompt), or remove it.
  const togglePasskey = () => run("passkey", async () => {
    if (hasPasskey) return api<SecurityData>("DELETE", "/passkey");
    const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>("POST", "/passkey/register/options");
    const response = await startRegistration({ optionsJSON });
    return api<SecurityData>("POST", "/passkey/register", { response });
  });
  const unlinkGoogle = () => run("google", () => api<SecurityData>("DELETE", "/google/link"));

  const hasPassword = security?.loginMethods.includes("password");
  const hasPasskey = security?.loginMethods.includes("passkey");
  const hasGoogle = security?.loginMethods.includes("google");
  const onlyMethod = security?.loginMethods.length === 1;
  return (
    <section aria-labelledby="security-heading">
      <h2 id="security-heading">Безопасность</h2>
      {!security && !error && <p role="status">Загрузка…</p>}
      {security && (
        <Stack divider={<Divider />}>
          <MethodRow label="Пароль">
            <Button
              variant="outlined"
              href={hasPassword ? paths.changePassword : paths.addPassword}
              disabled={busy !== null}
              sx={{ minWidth: 96 }}
            >
              {hasPassword ? "Изменить" : "Добавить"}
            </Button>
          </MethodRow>
          <MethodRow label="Passkey" icon={<KeyRoundedIcon />}>
            <Button
              variant="outlined"
              loading={busy === "passkey"}
              disabled={busy !== null || (hasPasskey && onlyMethod)}
              onClick={togglePasskey}
              sx={{ minWidth: 96 }}
            >
              {hasPasskey ? "Удалить" : "Добавить"}
            </Button>
          </MethodRow>
          <MethodRow label="Google" icon={<GoogleIcon />}>
            {hasGoogle ? (
              <>
                <Typography variant="body2" color="text.secondary">
                  Привязан
                </Typography>
                <Button
                  variant="outlined"
                  loading={busy === "google"}
                  disabled={busy !== null || onlyMethod}
                  onClick={unlinkGoogle}
                  sx={{ minWidth: 96 }}
                >
                  Отвязать
                </Button>
              </>
            ) : (
              <GoogleSignIn mode="link" onLinked={setSecurity} />
            )}
          </MethodRow>
          <MethodRow label="Двухфакторная аутентификация" icon={<ShieldRoundedIcon />}>
            {security.twoFactor && (
              <Typography variant="body2" color="text.secondary">
                Включена
              </Typography>
            )}
            <Button
              variant="outlined"
              disabled={busy !== null}
              onClick={() => setTwoFactorForm((open) => !open)}
              sx={{ minWidth: 96 }}
            >
              {security.twoFactor ? "Отключить" : "Включить"}
            </Button>
          </MethodRow>
        </Stack>
      )}
      {security && twoFactorForm && (
        <Form
          label={security.twoFactor ? "Отключить" : "Включить"}
          onSubmit={async (values) => {
            setSecurity(await api<SecurityData>(security.twoFactor ? "DELETE" : "POST", "/2fa", {
              code: values.get("code"),
            }));
            setTwoFactorForm(false);
          }}
        >
          <CodeField />
        </Form>
      )}
      {error && (
        <>
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
          <Button onClick={() => refresh().catch((failure) => setError(errorMessage(failure)))}>
            Повторить
          </Button>
        </>
      )}
    </section>
  );
}
