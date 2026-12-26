import { useDeliveryActions } from "@/hooks/mutations/use-delivery-actions";
import { useResetDeliveryForm } from "@/components/project/integrations/delivery-panel/use-reset-delivery-form";
import { saveChatWebhook } from "@/fetchers/chat-webhook-integration";
import { useChatWebhook } from "@/hooks/queries/use-chat-webhook";
import { IntegrationLoadError } from "@/components/project/integrations/panel/integration-load-error";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { UnplugIcon, PlugIcon } from "lucide-react";
import React from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { DeliveryActiveRow } from "@/components/project/integrations/delivery-panel/delivery-active-row";
import { DeliveryFooter } from "@/components/project/integrations/delivery-panel/delivery-footer";
import { DeliveryPanelSkeleton } from "@/components/project/integrations/delivery-panel/delivery-panel-skeleton";
import { EventChecklist } from "@/components/project/integrations/event-checklist/event-checklist";
import { IntegrationPanel } from "@/components/project/integrations/panel/integration-panel";
import { IntegrationPanelSection } from "@/components/project/integrations/panel/integration-panel-section";
import { Form, FormField } from "@/components/ui/form";
import { toast } from "@/lib/toast";
import { buildChatWebhookRequest } from "./build-chat-webhook-request";
import { CHAT_EVENT_ITEMS } from "./chat-events";
import { ChatWebhookFields } from "./chat-webhook-fields";
import {
  type ChatWebhookFormValues,
  chatWebhookFormSchema,
  toChatWebhookFormValues,
} from "./chat-webhook-form-values";
import type { ChatWebhookProvider } from "./chat-webhook-provider";

type ChatWebhookSettingsProps = {
  projectId: string;
  provider: ChatWebhookProvider;
};

export function ChatWebhookSettings({
  projectId,
  provider,
}: ChatWebhookSettingsProps) {
  const { t } = useTranslation();
  const {
    data: integration,
    isLoading,
    error,
    refetch,
    isRefetching,
  } = useChatWebhook(provider.id, projectId);
  const { saveIntegration, deleteIntegration, isBusy, isDeleting } =
    useDeliveryActions(
      provider.id,
      projectId,
      saveChatWebhook.bind(null, provider.id),
    );
  const normalizedValues = React.useMemo(
    () => toChatWebhookFormValues(integration),
    [integration],
  );

  const form = useForm<ChatWebhookFormValues>({
    resolver: standardSchemaResolver(chatWebhookFormSchema),
    defaultValues: toChatWebhookFormValues(null),
  });
  useResetDeliveryForm(form, projectId, integration?.id, normalizedValues);

  const isConnected = Boolean(integration?.webhookConfigured);

  const onSubmit = async (values: ChatWebhookFormValues) => {
    const request = buildChatWebhookRequest(values, isConnected, provider);

    if (request.kind === "invalid") {
      form.setError("webhookUrl", { message: t(provider.keys.webhookInvalid) });
      return;
    }

    try {
      await saveIntegration(request);
      form.reset({ ...values, webhookUrl: "" });
      toast.success(t(provider.keys.saved));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t(provider.keys.saveError),
      );
    }
  };

  const handleToggleActive = async (checked: boolean) => {
    try {
      await saveIntegration({ kind: "update", json: { isActive: checked } });
      toast.success(
        checked ? t(provider.keys.enabled) : t(provider.keys.disabled),
        { icon: checked ? PlugIcon : UnplugIcon },
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t(provider.keys.updateError),
      );
    }
  };

  const handleDisconnect = async () => {
    try {
      await deleteIntegration(projectId);
      form.reset(toChatWebhookFormValues(null));
      toast.success(t(provider.keys.removed), { icon: UnplugIcon });
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t(provider.keys.removeError),
      );
      return false;
    }
  };

  if (isLoading) {
    return <DeliveryPanelSkeleton />;
  }

  if (error && !integration) {
    return (
      <IntegrationLoadError
        onRetry={() => void refetch()}
        retrying={isRefetching}
      />
    );
  }

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
        <IntegrationPanel>
          <IntegrationPanelSection className="space-y-4">
            {isConnected ? (
              <DeliveryActiveRow
                checked={integration?.isActive ?? false}
                description={t("settings:chatIntegrations.activeDescription")}
                disabled={isBusy}
                onCheckedChange={handleToggleActive}
                title={t("settings:chatIntegrations.activeTitle", {
                  provider: provider.name,
                })}
              />
            ) : null}
            <ChatWebhookFields
              connected={isConnected}
              control={form.control}
              provider={provider}
            />
            <FormField
              control={form.control}
              name="events"
              render={({ field }) => (
                <EventChecklist
                  items={CHAT_EVENT_ITEMS}
                  label={t("settings:chatIntegrations.postWhen")}
                  onChange={field.onChange}
                  value={field.value}
                />
              )}
            />
          </IntegrationPanelSection>
          <DeliveryFooter
            busy={isBusy}
            connectLabel={t(provider.keys.connect)}
            connected={isConnected}
            disconnectDescription={t(
              "settings:chatIntegrations.disconnectDescription",
              { provider: provider.name },
            )}
            disconnectTitle={t("settings:chatIntegrations.disconnectTitle", {
              provider: provider.name,
            })}
            disconnecting={isDeleting}
            onDisconnect={handleDisconnect}
          />
        </IntegrationPanel>
      </form>
    </Form>
  );
}
