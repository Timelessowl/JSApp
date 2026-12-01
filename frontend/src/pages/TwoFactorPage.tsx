import { paths } from "../routes";
import { Link } from "@mui/material";
import { api } from "../api";
import { Form } from "../components/Form";
import { CodeField } from "../components/Fields";

/** SECURITY-03: second login step when two-factor authentication is on. */
export function TwoFactorPage() {
  return (
    <>
      <h1>Двухфакторная аутентификация</h1>
      <p>Введите код подтверждения входа.</p>
      <Form
        label="Войти"
        onSubmit={async (values) => {
          await api("POST", "/login/2fa", { code: values.get("code") });
          location.replace(paths.profile);
        }}
      >
        <CodeField />
      </Form>
      <p className="page-link">
        <Link href={paths.login}>Вернуться ко входу</Link>
      </p>
    </>
  );
}
