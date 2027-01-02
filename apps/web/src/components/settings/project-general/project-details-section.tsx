import { type UseFormReturn, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { ProjectBackgroundRow } from "@/components/settings/project-general/project-background-row";
import type { ProjectFormValues } from "@/components/settings/project-general/project-form-values";
import { ProjectIconPicker } from "@/components/settings/project-general/project-icon-picker";
import { SettingsCard } from "@/components/settings/settings-card";
import { SettingsFormRow } from "@/components/settings/settings-form-row";
import { SettingsRow } from "@/components/settings/settings-row";
import { SettingsSection } from "@/components/settings/settings-section";
import { Form, FormField } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import useGetProjectGroups from "@/hooks/queries/project-group/use-get-project-groups";
import { NO_GROUP_SELECT_VALUE } from "@/lib/group-projects";
import type { ProjectWithTasks } from "@/types/project";

type ProjectDetailsSectionProps = {
  form: UseFormReturn<ProjectFormValues>;
  project: ProjectWithTasks | undefined;
  canEdit: boolean;
};

export function ProjectDetailsSection({
  form,
  project,
  canEdit,
}: ProjectDetailsSectionProps) {
  const { t } = useTranslation();
  const slug = useWatch({ control: form.control, name: "slug" });
  const icon = useWatch({ control: form.control, name: "icon" });
  const groupId = useWatch({ control: form.control, name: "groupId" });
  const { data: groups } = useGetProjectGroups(project?.workspaceId ?? "");
  const selectedGroup = groups?.find((group) => group.id === groupId);

  return (
    <SettingsSection title={t("settings:projectGeneral.projectInfoTitle")}>
      <Form {...form}>
        <form onSubmit={(event) => event.preventDefault()}>
          <SettingsCard>
            <FormField
              control={form.control}
              name="includeSubtasks"
              render={({ field }) => (
                <SettingsFormRow label={t("tasks:display.includeSubtasks")}>
                  <Switch
                    checked={field.value ?? true}
                    onCheckedChange={field.onChange}
                    disabled={!canEdit}
                  />
                </SettingsFormRow>
              )}
            />
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <SettingsFormRow
                  label={t("settings:projectGeneral.projectNameLabel")}
                >
                  <Input
                    size="sm"
                    className="sm:w-64"
                    placeholder={t(
                      "settings:projectGeneral.projectNamePlaceholder",
                    )}
                    disabled={!canEdit}
                    {...field}
                  />
                </SettingsFormRow>
              )}
            />
            <FormField
              control={form.control}
              name="slug"
              render={({ field }) => (
                <SettingsFormRow
                  label={t("settings:projectGeneral.keyLabel")}
                  description={t("settings:projectGeneral.keyHint", {
                    slug: slug?.trim() || "ABC",
                  })}
                >
                  <Input
                    size="sm"
                    className="font-mono sm:w-64"
                    placeholder={t("settings:projectGeneral.keyPlaceholder")}
                    disabled={!canEdit}
                    {...field}
                  />
                </SettingsFormRow>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <SettingsFormRow
                  label={t("settings:projectGeneral.descriptionLabel")}
                >
                  <Input
                    size="sm"
                    className="sm:w-64"
                    placeholder={t(
                      "settings:projectGeneral.descriptionPlaceholder",
                    )}
                    disabled={!canEdit}
                    {...field}
                  />
                </SettingsFormRow>
              )}
            />
            <FormField
              control={form.control}
              name="groupId"
              render={({ field }) => (
                <SettingsFormRow
                  label={t("settings:projectGeneral.groupLabel")}
                  description={t("settings:projectGeneral.groupHint")}
                >
                  <Select
                    value={field.value ?? NO_GROUP_SELECT_VALUE}
                    onValueChange={(value) => {
                      if (typeof value !== "string") return;
                      field.onChange(
                        value === NO_GROUP_SELECT_VALUE ? null : value,
                      );
                    }}
                    disabled={!canEdit}
                  >
                    <SelectTrigger
                      size="sm"
                      className="sm:w-48"
                      aria-label={t("settings:projectGeneral.groupLabel")}
                    >
                      <SelectValue
                        placeholder={t("settings:projectGeneral.noGroup")}
                      >
                        {selectedGroup
                          ? selectedGroup.name
                          : t("settings:projectGeneral.noGroup")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_GROUP_SELECT_VALUE}>
                        {t("settings:projectGeneral.noGroup")}
                      </SelectItem>
                      {groups?.map((group) => (
                        <SelectItem key={group.id} value={group.id}>
                          {group.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </SettingsFormRow>
              )}
            />
            <SettingsRow
              title={t("settings:projectGeneral.iconLabel")}
              description={t("settings:projectGeneral.iconHint")}
            >
              <ProjectIconPicker
                value={icon}
                disabled={!canEdit}
                onChange={(next) =>
                  form.setValue("icon", next, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
              />
            </SettingsRow>
            <ProjectBackgroundRow project={project} canEdit={canEdit} />
          </SettingsCard>
        </form>
      </Form>
    </SettingsSection>
  );
}
