import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DEFAULT_PORTS, type MailServerForm } from "./mail-server-values";

type MailServerFieldsProps = {
  form: MailServerForm;
  keepsPassword: boolean;
  disabled: boolean;
  onChange: (change: Partial<MailServerForm>) => void;
};

export function MailServerFields({
  form,
  keepsPassword,
  disabled,
  onChange,
}: MailServerFieldsProps) {
  const { t } = useTranslation();
  const id = useId();
  const security = { starttls: "STARTTLS", tls: "TLS" };
  const selected = form.secure ? "tls" : "starttls";
  const input = (
    name: Exclude<keyof MailServerForm, "secure">,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${name}`}>
        {t(`settings:adminEmail.fields.${name}`)}
      </FieldLabel>
      <Input
        id={`${id}-${name}`}
        value={form[name]}
        disabled={disabled}
        autoComplete="off"
        onChange={(event) => onChange({ [name]: event.target.value })}
        {...props}
      />
    </Field>
  );

  return (
    <div className="space-y-5">
      {input("host", {
        required: true,
        maxLength: 253,
        placeholder: "smtp.example.com",
      })}
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor={`${id}-security`}>
            {t("settings:adminEmail.fields.security")}
          </FieldLabel>
          <Select
            items={security}
            value={selected}
            disabled={disabled}
            onValueChange={(next) => {
              if (next !== "tls" && next !== "starttls") return;
              onChange({
                secure: next === "tls",
                ...(form.port === DEFAULT_PORTS[selected]
                  ? { port: DEFAULT_PORTS[next] }
                  : {}),
              });
            }}
          >
            <SelectTrigger id={`${id}-security`} className="w-full">
              <SelectValue>{security[selected]}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {Object.entries(security).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Field>
        {input("port", {
          required: true,
          inputMode: "numeric",
          pattern: "[0-9]{1,5}",
        })}
      </div>
      {input("username", { maxLength: 320 })}
      {input("password", {
        type: "password",
        autoComplete: "new-password",
        maxLength: 1024,
        required: form.username.trim() !== "" && !keepsPassword,
        placeholder: keepsPassword
          ? t("settings:adminEmail.passwordKept")
          : undefined,
      })}
      {input("from", {
        required: true,
        maxLength: 320,
        placeholder: "Kaneo <kaneo@example.com>",
      })}
    </div>
  );
}
