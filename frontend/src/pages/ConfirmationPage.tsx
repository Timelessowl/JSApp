import { paths } from "../routes";
import { Link } from "@mui/material";
import { api } from "../api";
import { Form } from "../components/Form";
import { CodeField } from "../components/Fields";

export function ConfirmationPage() {
  return (
    <>
      <h1>Подтверждение регистрации</h1>
      <p>Подтвердите электронную почту, чтобы создать аккаунт.</p>
      <Form
        label="Подтвердить"
        onSubmit={async (values) => {
          await api("POST", "/register/confirm", { code: values.get("code") });
          location.replace(paths.profile);
        }}
      >
        <CodeField />
      </Form>
      <p className="page-link">
        <Link href={paths.register}>Начать регистрацию заново</Link>
      </p>
    </>
  );
}
