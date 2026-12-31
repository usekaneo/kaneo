import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import useAuth from "@/components/providers/auth-provider/hooks/use-auth";
import { Spinner } from "@/components/ui/spinner";
import {
  DEFAULT_WORKSPACE_USAGE,
  type WorkspaceUsage,
} from "@/constants/onboarding";
import { getBilling } from "@/fetchers/billing/get-billing";
import { useCreateCheckout } from "@/hooks/mutations/billing/use-billing-actions";
import useSignOut from "@/hooks/mutations/use-sign-out";
import useGetConfig from "@/hooks/queries/config/use-get-config";
import { prefetchBoard } from "@/hooks/queries/task/prefetch-board";
import useCreateWorkspace from "@/hooks/queries/workspace/use-create-workspace";
import useWorkspaceCreationAccess from "@/hooks/use-workspace-creation-access";
import { track } from "@/lib/analytics/track";
import {
  getTrialState,
  recommendedPlanFor,
  type TrialState,
} from "@/lib/billing";
import { clearCheckoutIntent, readCheckoutIntent } from "@/lib/checkout-intent";
import generateProjectSlug from "@/lib/generate-project-id";
import { createStarterProject } from "@/lib/onboarding/create-starter-project";
import { starterTasks } from "@/lib/onboarding/starter-tasks";
import { toast } from "@/lib/toast";
import { InviteStep } from "./invite-step";
import { OnboardingRestricted } from "./onboarding-restricted";
import { OnboardingShell } from "./onboarding-shell";
import {
  getNextStep,
  getOnboardingSteps,
  getStepProgress,
  type OnboardingStepId,
} from "./onboarding-steps";
import { PlanStep } from "./plan-step";
import { WorkspacePreview } from "./preview/workspace-preview";
import { ProjectStep } from "./project-step";
import { ReadyStep } from "./ready-step";
import { UsageStep } from "./usage-step";
import { WorkspaceStep } from "./workspace-step";

type CreatedWorkspace = {
  workspaceId: string;
  projectId: string | null;
  taskCount: number | null;
};

export function OnboardingFlow() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { mutateAsync: createWorkspace } = useCreateWorkspace();
  const { isCreationRestricted, isDecided: isAccessDecided } =
    useWorkspaceCreationAccess();
  const { data: config, isPending: isConfigPending } = useGetConfig();
  const { mutateAsync: signOut } = useSignOut(config?.customOAuthLogoutUrl);
  const isDecided = isAccessDecided && !isConfigPending;
  const isCloud = config?.isCloud === true;

  const [step, setStep] = useState<OnboardingStepId>("workspace");
  const [workspaceName, setWorkspaceName] = useState("");
  const [usage, setUsage] = useState<WorkspaceUsage>(DEFAULT_WORKSPACE_USAGE);
  const [projectName, setProjectName] = useState(() =>
    t("auth:onboarding.projectNameDefault"),
  );
  const [invitedCount, setInvitedCount] = useState(0);
  const [created, setCreated] = useState<CreatedWorkspace | null>(null);
  const [trial, setTrial] = useState<TrialState | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [opening, setOpening] = useState(false);
  const [intent] = useState(readCheckoutIntent);
  const checkout = useCreateCheckout(created?.workspaceId);

  const canInvite = isCloud || config?.hasSmtp === true;
  const offersPlan = trial
    ? trial.kind !== "none"
    : isCloud && config?.billingEnabled === true;
  const steps = getOnboardingSteps({ usage, canInvite, offersPlan });
  const name = workspaceName.trim();
  const projectKey = generateProjectSlug(projectName) || "PRJ";
  const stepIndex = steps.indexOf(step);
  const previewName =
    stepIndex >= steps.indexOf("project") && (!created || created.projectId)
      ? projectName.trim() || null
      : null;
  const tasks = useMemo(() => starterTasks(t, usage), [t, usage]);
  const previewTasks =
    previewName && (!created || created.taskCount === tasks.length)
      ? tasks.map((task, position) => ({
          id: `task-${position}`,
          ticket: `${projectKey}-${position + 1}`,
          title: task.title,
        }))
      : null;

  const goToWorkspace = useCallback(() => {
    if (!created) return;
    if (created.projectId) {
      navigate({
        to: "/dashboard/workspace/$workspaceId/project/$projectId/board",
        params: {
          workspaceId: created.workspaceId,
          projectId: created.projectId,
        },
        replace: true,
      });
      return;
    }
    navigate({
      to: "/dashboard/workspace/$workspaceId",
      params: { workspaceId: created.workspaceId },
      replace: true,
    });
  }, [created, navigate]);

  const createWorkspaceAndProject = async () => {
    setIsCreating(true);
    try {
      const workspace = await createWorkspace({ name });
      track("Workspace Created", { props: { usage } });
      const project = await createStarterProject({
        workspaceId: workspace.id,
        name: projectName.trim(),
        slug: projectKey,
        tasks,
      }).catch(() => null);
      if (!project) {
        toast.error(t("common:modals.createProject.errorToast"));
      } else {
        if (!project.results) {
          toast.error(t("settings:tasksImportExport.importError"));
        } else if (project.results.failed > 0) {
          toast.error(
            t("settings:tasksImportExport.importPartialError", {
              count: project.results.failed,
            }),
          );
        }
        void router
          .preloadRoute({
            to: "/dashboard/workspace/$workspaceId/project/$projectId/board",
            params: { workspaceId: workspace.id, projectId: project.id },
          })
          .catch(() => undefined);
        void prefetchBoard(queryClient, project.id);
      }
      await queryClient.invalidateQueries({ queryKey: ["projects"] });

      let trialState: TrialState = { kind: "none" };
      if (isCloud) {
        try {
          const billing = await queryClient.fetchQuery({
            queryKey: ["billing", workspace.id],
            queryFn: () => getBilling(workspace.id),
          });
          trialState = getTrialState(billing);
        } catch {}
      }

      setCreated({
        workspaceId: workspace.id,
        projectId: project?.id ?? null,
        taskCount: project?.results?.successful ?? null,
      });
      setTrial(trialState);
      setStep(
        getNextStep(
          getOnboardingSteps({
            usage,
            canInvite,
            offersPlan: trialState.kind !== "none",
          }),
          "project",
        ),
      );
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t("auth:onboarding.toast.createFailed"),
      );
    } finally {
      setIsCreating(false);
    }
  };

  const startTrial = () => {
    clearCheckoutIntent();
    setOpening(true);
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("navigation:userMenu.signOutFailed"),
      );
    }
  };

  if (step === "workspace" && !isDecided) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    );
  }

  if (step === "workspace" && isCreationRestricted) {
    return <OnboardingRestricted />;
  }

  const stepContent = () => {
    switch (step) {
      case "workspace":
        return (
          <WorkspaceStep
            value={workspaceName}
            onChange={setWorkspaceName}
            onContinue={() => setStep("usage")}
          />
        );
      case "usage":
        return (
          <UsageStep
            value={usage}
            onChange={setUsage}
            onContinue={() => setStep("project")}
          />
        );
      case "project":
        return (
          <ProjectStep
            value={projectName}
            projectKey={projectKey}
            isSubmitting={isCreating}
            onChange={setProjectName}
            onContinue={createWorkspaceAndProject}
          />
        );
      case "invite":
        return created ? (
          <InviteStep
            workspaceId={created.workspaceId}
            onDone={(sent) => {
              setInvitedCount(sent);
              setStep(getNextStep(steps, "invite"));
            }}
          />
        ) : null;
      case "plan":
        return (
          <PlanStep
            canTrial={trial?.kind === "active"}
            recommended={recommendedPlanFor(usage)}
            intent={intent}
            isStartingCheckout={checkout.isPending}
            onStartTrial={startTrial}
            onSubscribe={(choice) => {
              clearCheckoutIntent();
              checkout.mutate(choice);
            }}
          />
        );
      default:
        return (
          <ReadyStep
            workspaceName={name}
            projectName={previewName}
            taskCount={created?.taskCount ?? null}
            invitedCount={invitedCount}
            opening={opening}
            onOpen={() => setOpening(true)}
          />
        );
    }
  };

  const headings: Record<
    OnboardingStepId,
    { title: string; description?: string }
  > = {
    workspace: {
      title: t("auth:onboarding.workspace.title"),
      description: t("auth:onboarding.workspace.description"),
    },
    usage: {
      title: t("auth:onboarding.usage.title"),
      description: t("auth:onboarding.usage.description", { name }),
    },
    project: {
      title: t("auth:onboarding.project.title"),
      description: t("auth:onboarding.project.description"),
    },
    invite: {
      title: t("auth:onboarding.invite.title"),
      description: t("auth:onboarding.invite.description", { name }),
    },
    plan: {
      title: t("auth:onboarding.plan.title"),
      description:
        trial?.kind === "active"
          ? t("auth:onboarding.plan.descriptionTrial", {
              name,
              count: trial.daysLeft,
            })
          : t("auth:onboarding.cloud.plan.trialUsed"),
    },
    ready: {
      title: t("auth:onboarding.ready.title", { name }),
      description: t("auth:onboarding.ready.description"),
    },
  };
  const heading = headings[step];
  const progress = step === "ready" ? null : getStepProgress(steps, step);

  return (
    <OnboardingShell
      stepKey={step}
      progress={progress}
      title={heading.title}
      description={heading.description}
      email={user?.email}
      opening={opening}
      onOpened={goToWorkspace}
      onSignOut={handleSignOut}
      preview={
        <WorkspacePreview
          workspaceName={name || t("auth:onboarding.preview.untitled")}
          projectName={previewName}
          tasks={previewTasks}
        />
      }
    >
      {stepContent()}
    </OnboardingShell>
  );
}
