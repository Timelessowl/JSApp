import { paths } from "../routes";
import { Alert, Link } from "@mui/material";
import { useState } from "react";
import * as Utils from "../utils";
import { api } from "../api";
import { Form } from "../components/Form";
import { CaptchaField, EmailField, PasswordField } from "../components/Fields";

export function RecoveryPage() {
  const reset = location.pathname === paths.resetPassword;
  const token = new URLSearchParams(location.search).get("token");
  const [done, setDone] = useState(false);
  const [link, setLink] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  return (
    <>
      <h1>Восстановление пароля</h1>
      {done ? (
        <Alert severity={reset ? "success" : "info"}>
          {reset ? (
            "Пароль изменён. Войдите с новым паролем."
          ) : (
            <>
              Отправка писем не входит в учебный стенд, поэтому ссылка показана здесь:{" "}
              <Link href={link}>задать новый пароль</Link>. Ссылка действует один час.
            </>
          )}
        </Alert>
      ) : (
        <Form
          label={reset ? "Изменить пароль" : "Далее"}
          onError={() => setCaptchaKey((key) => key + 1)}
          onSubmit={async (values) => {
            if (reset) {
              const passwordHash = await Utils.digestPassword(values.get("password"));
              if (!token) throw new Error("Некорректный запрос.");
              await api("POST", "/password/reset", { token, passwordHash });
            } else {
              const result = await api<{ link: string }>("POST", "/password/forgot", {
                email: values.get("email"),
                captcha: values.get("captcha"),
              });
              setLink(result.link);
            }
            setDone(true);
          }}
        >
          {reset ? (
            <PasswordField label="Новый пароль" />
          ) : (
            <>
              <EmailField />
              <CaptchaField key={captchaKey} />
            </>
          )}
        </Form>
      )}
      <p className="page-link">
        <Link href={paths.login}>Вернуться ко входу</Link>
      </p>
    </>
  );
}
