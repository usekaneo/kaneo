import { readAppVersion } from "../../app-version";
import { getEmailStatus } from "../../instance-email/get-email-status";
import { getGithubStatus } from "../../instance-github/get-github-status";
import { getInstanceSettings } from "../../instance-settings/get-instance-settings";
import { describeAuth } from "../system/describe-auth";
import { getServiceStatus } from "../system/get-service-status";
import { listIntegrationProviders } from "../system/list-integration-providers";

async function getSystemStatus() {
  const [services, integrations, instance, email, github] = await Promise.all([
    getServiceStatus(),
    listIntegrationProviders(3_000),
    getInstanceSettings().catch(() => undefined),
    getEmailStatus().catch(() => undefined),
    getGithubStatus().catch(() => undefined),
  ]);
  return {
    ...services,
    version: readAppVersion(),
    auth: describeAuth(instance, email, github),
    integrations,
  };
}

export default getSystemStatus;
