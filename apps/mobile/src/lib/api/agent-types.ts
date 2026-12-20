export type AgentConfig = {
  enabled: boolean;
  model: string | null;
  models: { id: string; label: string }[];
};

export type AgentConversation = {
  id: string;
  userId: string;
  title: string;
  projectId: string | null;
  sharedAt: string | null;
  automationId?: string | null;
};

export type AgentRunStatus =
  | "queued"
  | "running"
  | "awaiting_review"
  | "completed"
  | "failed"
  | "cancelled";

export type AgentRun = {
  id: string;
  conversationId: string;
  prompt: string;
  response: string;
  status: AgentRunStatus;
};

export type RecentAgentRun = Pick<
  AgentRun,
  "id" | "conversationId" | "prompt" | "status"
> & {
  shared: boolean;
};

export type AgentProposal = {
  id: string;
  reason: string;
  status: "pending" | "applied" | "discarded" | "undone";
  before: { title: string } | null;
  action:
    | {
        type: "task.create";
        title: string;
        description: string;
        projectId: string;
        status: string;
        priority: string;
        userId: string | null;
        dueDate: string | null;
      }
    | {
        type: "task.update";
        taskId: string;
        patch: {
          title?: string;
          priority?: string;
          userId?: string | null;
          dueDate?: string | null;
        };
      }
    | { type: "comment.create"; taskId: string; body: string }
    | { type: "code.run"; instructions: string };
};

export type AgentRunDetail = AgentRun & { proposals: AgentProposal[] };
