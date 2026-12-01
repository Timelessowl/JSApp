import { limits } from "../constants";
import { IconButton, Stack } from "@mui/material";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import { useState } from "react";
import { TextField, type TextFieldProps } from "@mui/material";
import type { ProfileData } from "../types";

export function Field(props: TextFieldProps) {
  return <TextField size="small" fullWidth {...props} />;
}

export function PasswordField({
  name = "password",
  label = "Пароль",
  current = false,
}: {
  name?: string;
  label?: string;
  current?: boolean;
}) {
  return (
    <Field
      name={name}
      label={label}
      type="password"
      required
      autoComplete={current ? "current-password" : "new-password"}
    />
  );
}

export function ProfileFields({ value }: { value?: ProfileData }) {
  return (
    <>
      <Field
        name="username"
        label="Логин"
        defaultValue={value?.username}
        required
        autoComplete="username"
        slotProps={{
          htmlInput: {
            minLength: limits.usernameMin,
            maxLength: limits.usernameMax,
          },
        }}
      />
      <Field
        name="firstName"
        label="Имя"
        defaultValue={value?.firstName}
        required
        autoComplete="given-name"
        slotProps={{ htmlInput: { maxLength: limits.nameMax } }}
      />
      <Field
        name="lastName"
        label="Фамилия"
        defaultValue={value?.lastName}
        autoComplete="family-name"
        slotProps={{ htmlInput: { maxLength: limits.nameMax } }}
      />
      <Field
        name="phone"
        label="Телефон"
        defaultValue={value?.phone}
        type="tel"
        autoComplete="tel"
        slotProps={{ htmlInput: { maxLength: limits.phoneMax } }}
      />
      <EmailField defaultValue={value?.email} />
    </>
  );
}

export function EmailField({ defaultValue }: { defaultValue?: string }) {
  return (
    <Field
      name="email"
      label="Электронная почта"
      type="email"
      required
      autoComplete="email"
      defaultValue={defaultValue}
      slotProps={{ htmlInput: { maxLength: limits.emailMax } }}
    />
  );
}

export function CodeField() {
  return (
    <Field
      name="code"
      label="Код подтверждения"
      required
      autoComplete="one-time-code"
      slotProps={{
        htmlInput: {
          inputMode: "numeric",
          pattern: "[0-9]{6}",
          maxLength: limits.codeLength,
          minLength: limits.codeLength,
        },
      }}
    />
  );
}

/** AUTH-09: CAPTCHA image from the backend. Remount (change `key`) to load a new one. */
export function CaptchaField() {
  const [version, setVersion] = useState(() => Date.now());
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
      <img
        src={`/api/captcha?v=${version}`}
        alt="Код с картинки"
        width={150}
        height={50}
        style={{ flex: "none", border: "1px solid #d7dfea", borderRadius: 6 }}
      />
      <IconButton aria-label="Показать другую картинку" onClick={() => setVersion(Date.now())}>
        <RefreshRoundedIcon />
      </IconButton>
      <Field
        name="captcha"
        label="Код с картинки"
        required
        autoComplete="off"
        slotProps={{ htmlInput: { maxLength: limits.captchaMax } }}
      />
    </Stack>
  );
}
