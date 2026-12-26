export type WebhookIntegration = {
  id: string;
  type: string;
  config: string;
  projectId: string;
  project: { slug: string; workspaceId: string };
};
