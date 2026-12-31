import { useTranslation } from "react-i18next";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  authFieldClassName,
  authLabelClassName,
  authMessageClassName,
} from "./auth-form-styles";

export function AuthIdentityField({ name }: { name: "name" | "email" }) {
  const { t } = useTranslation();
  const isEmail = name === "email";
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem className={authFieldClassName}>
          <FormLabel className={authLabelClassName}>
            {isEmail ? t("auth:forms.email") : t("auth:forms.name")}
          </FormLabel>
          <FormControl>
            <Input
              size="lg"
              type={isEmail ? "email" : "text"}
              autoComplete={name}
              placeholder={
                isEmail
                  ? t("auth:forms.emailPlaceholder")
                  : t("auth:forms.namePlaceholder")
              }
              {...field}
            />
          </FormControl>
          <FormMessage className={authMessageClassName} />
        </FormItem>
      )}
    />
  );
}
