import { paths } from "../routes";
import { Link } from "@mui/material";
import { api } from "../api";
import { Form } from "../components/Form";
import { PasswordField } from "../components/Fields";
import * as Utils from "../utils";

export function PasswordPage({ adding }: { adding: boolean }) {
  return (
    <>
      <h1>{adding ? "Установить пароль" : "Изменить пароль"}</h1>
      <Form
        label={adding ? "Добавить" : "Изменить"}
        onSubmit={async (values) => {
          const passwordHash = await Utils.digestPassword(values.get("password"));
          const currentPasswordHash = adding
            ? undefined
            : await Utils.digestPassword(values.get("currentPassword"));
          await api("PUT", "/password", { currentPasswordHash, passwordHash });
          location.replace(paths.profileSecurity);
        }}
      >
        {!adding && (
          <PasswordField
            name="currentPassword"
            label="Текущий пароль"
            current
          />
        )}
        <PasswordField label="Новый пароль" />
      </Form>
      <p className="page-link">
        <Link href={paths.profileSecurity}>К настройкам безопасности</Link>
      </p>
    </>
  );
}
