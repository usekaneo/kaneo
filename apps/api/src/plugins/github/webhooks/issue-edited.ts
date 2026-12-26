import {
  applyIssueText,
  type IssueTextEdit,
} from "../../sync/apply-issue-text";
import { findAllIntegrationsByRepo } from "../services/task-service";

type IssueEditedPayload = IssueTextEdit & {
  installation?: { id: number };
  repository: {
    id: number;
    owner: { login: string };
    name: string;
    full_name: string;
  };
};

export async function handleIssueEdited(payload: IssueEditedPayload) {
  const { issue, changes } = payload;

  if (!changes?.title && !changes?.body) return;

  const integrations = await findAllIntegrationsByRepo(payload);

  for (const integration of integrations) {
    await applyIssueText(integration, "github", issue, changes);
  }
}
