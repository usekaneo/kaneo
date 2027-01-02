import { useLocation, useParams } from "@tanstack/react-router";
import {
  CalendarIcon,
  CircleAlert,
  Check,
  FolderKanban,
  Plus,
  Search,
  Tag,
  UserIcon,
  X,
  TagIcon,
  SquarePlusIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { CustomFieldChip } from "@/components/custom-fields/custom-field-chip";
import {
  findMissingRequiredFields,
  isCustomFieldValueEmpty,
} from "@/components/custom-fields/missing-required-fields";
import type { CustomFieldDefinition } from "@/components/project/custom-fields/types";
import TaskDescriptionEditor from "@/components/task/task-description-editor";
import TaskDueDatePicker from "@/components/task/task-due-date-picker";
import { TaskRecurrenceBadge } from "@/components/task/task-recurrence-badge";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { DatePickerMenu } from "@/components/common/date-picker/date-picker-menu";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useGetColumns } from "@/hooks/queries/column/use-get-columns";
import useCreateLabel from "@/hooks/mutations/label/use-create-label";
import useCreateTask from "@/hooks/mutations/task/use-create-task";
import useGetCustomFieldsByProject from "@/hooks/queries/custom-field/use-get-custom-fields-by-project";
import useGetLabelsByWorkspace from "@/hooks/queries/label/use-get-labels-by-workspace";
import useGetProjects from "@/hooks/queries/project/use-get-projects";
import useActiveWorkspace from "@/hooks/queries/workspace/use-active-workspace";
import { useGetActiveWorkspaceUsers } from "@/hooks/queries/workspace-users/use-get-active-workspace-users";
import useGetProjectMembers from "@/hooks/queries/workspace-users/use-get-project-members";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { cn } from "@/lib/cn";
import { uploadDraftAsset } from "@/lib/upload-draft-asset";
import { formatDateMedium } from "@/lib/format";
import { AssigneeAvatars } from "@/components/task/properties/assignee-avatars";
import { formatAssigneeNames } from "@/lib/format-assignee-names";
import { getInitials } from "@/lib/get-initials";
import { isComposing } from "@/lib/is-composing";
import { LabelCustomColorForm } from "@/components/settings/labels/label-custom-color-form";
import { resolveLabelColor } from "@/lib/label-color";
import { getPriorityIcon } from "@/lib/priority";
import { toast } from "@/lib/toast";
import { HttpError } from "@/lib/http-error";
import { useAutoGrowTextarea } from "@/hooks/use-auto-grow-textarea";
import { stripLineBreaks } from "@/lib/strip-line-breaks";
import { useQueryClient } from "@tanstack/react-query";
import type { ProjectWithTasks } from "@/types/project";
import { addCreatedTask } from "./add-created-task";
import type { TaskRecurrence } from "@/types/task/recurrence";
import { CreateTaskStatusPicker } from "./create-task-status-picker";
import {
  getInitialTaskColumn,
  selectableTaskColumns,
} from "@/lib/initial-task-column";

type CreateTaskModalProps = {
  open: boolean;
  onClose: () => void;
  status?: string;
  initialColumnId?: string | null;
  projectId?: string;
  instant?: boolean;
  parentTaskId?: string;
  parentTaskTitle?: string;
};

type Priority = "no-priority" | "low" | "medium" | "high" | "urgent";

type LabelColor =
  | "gray"
  | "dark-gray"
  | "purple"
  | "teal"
  | "green"
  | "yellow"
  | "orange"
  | "pink"
  | "red"
  | "blue"
  | "sky"
  | "cyan"
  | "fuchsia";

type Label = {
  id: string;
  name: string;
  color: string;
  taskId: string | null;
  workspaceId: string;
  createdAt: string;
};

type PopoverStep = "select" | "color";

function CreateTaskModalContent({
  open,
  onClose,
  status,
  initialColumnId,
  projectId,
  instant = false,
  parentTaskId,
  parentTaskTitle,
}: CreateTaskModalProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const pendingSubtaskRef = useRef<{ id: string; payload: string } | null>(
    null,
  );

  const labelColors = useMemo(
    () =>
      [
        {
          value: "gray" as LabelColor,
          labelKey: "stone" as const,
          color: "var(--color-stone-500)",
        },
        {
          value: "dark-gray" as LabelColor,
          labelKey: "slate" as const,
          color: "var(--color-slate-500)",
        },
        {
          value: "purple" as LabelColor,
          labelKey: "lavender" as const,
          color: "var(--color-violet-500)",
        },
        {
          value: "teal" as LabelColor,
          labelKey: "sage" as const,
          color: "var(--color-emerald-600)",
        },
        {
          value: "green" as LabelColor,
          labelKey: "forest" as const,
          color: "var(--color-green-600)",
        },
        {
          value: "yellow" as LabelColor,
          labelKey: "amber" as const,
          color: "var(--color-amber-600)",
        },
        {
          value: "orange" as LabelColor,
          labelKey: "terracotta" as const,
          color: "var(--color-orange-600)",
        },
        {
          value: "pink" as LabelColor,
          labelKey: "rose" as const,
          color: "var(--color-rose-600)",
        },
        {
          value: "red" as LabelColor,
          labelKey: "crimson" as const,
          color: "var(--color-red-600)",
        },
        {
          value: "blue" as LabelColor,
          labelKey: "ocean" as const,
          color: "var(--color-blue-600)",
        },
        {
          value: "sky" as LabelColor,
          labelKey: "sky" as const,
          color: "var(--color-sky-500)",
        },
        {
          value: "cyan" as LabelColor,
          labelKey: "lagoon" as const,
          color: "var(--color-cyan-600)",
        },
        {
          value: "fuchsia" as LabelColor,
          labelKey: "orchid" as const,
          color: "var(--color-fuchsia-600)",
        },
      ].map(({ labelKey, ...rest }) => ({
        ...rest,
        label: t(`common:modals.createTask.labelColors.${labelKey}`),
      })),
    [t],
  );
  const location = useLocation();
  const { data: workspace } = useActiveWorkspace();
  const { data: workspaceUsers } = useGetActiveWorkspaceUsers(
    workspace?.id || "",
  );
  const { mutateAsync: createLabel } = useCreateLabel();
  const { data: workspaceLabels = [] } = useGetLabelsByWorkspace(
    workspace?.id || "",
  );
  const { canCreateTasks, canCreateLabels, canUpdateTasks } =
    useWorkspacePermission();
  const canAddTaskLabels = canCreateLabels() && canUpdateTasks();
  const canCreateTaskCapability =
    canCreateTasks() && (!parentTaskId || canUpdateTasks());
  const canCreateLabelCapability = canCreateLabels();

  const [title, setTitle] = useState("");
  const titleRef = useAutoGrowTextarea(title);
  // The dialog only needs the editor's draft on submit or close. Rendering
  // the full form on every keystroke interrupts composition on Android.
  const descriptionRef = useRef("");
  const [priority, setPriority] = useState<Priority>("no-priority");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [dueDate, setDueDate] = useState<Date | undefined>(undefined);
  const [recurrence, setRecurrence] = useState<TaskRecurrence | null>(null);
  const [startDateOpen, setStartDateOpen] = useState(false);
  const [dueDateOpen, setDueDateOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [priorityOpen, setPriorityOpen] = useState(false);
  const [assigneeOpen, setAssigneeOpen] = useState(false);
  const [createMore, setCreateMore] = useState(false);
  const createMoreId = useId();
  const [labels, setLabels] = useState<Label[]>([]);
  const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);
  const [retryConfirmationOpen, setRetryConfirmationOpen] = useState(false);

  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labelsStep, setLabelsStep] = useState<PopoverStep>("select");
  const [searchValue, setSearchValue] = useState("");
  const [selectedColor, setSelectedColor] = useState<string>("gray");
  const [newLabelName, setNewLabelName] = useState("");

  const routeProjectId =
    location.pathname.match(/\/project\/([^/]+)/)?.[1] ?? null;
  const explicitProjectId = projectId || routeProjectId || "";
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const { data: workspaceProjects } = useGetProjects({
    workspaceId: workspace?.id || "",
  });
  // Only a project from this workspace's query may receive new content.
  const resolvedProject = workspaceProjects?.find(
    (candidate) => candidate.id === (explicitProjectId || selectedProjectId),
  );
  const resolvedProjectId = resolvedProject?.id ?? "";
  const { data: projectMembers } = useGetProjectMembers({
    workspaceId: workspace?.id || "",
    projectId: resolvedProjectId,
  });
  const workspaceAssigneeOptions = useMemo(
    () =>
      (workspaceUsers?.members ?? []).map((member) => ({
        id: member.userId,
        name: member.user?.name ?? "",
        image: member.user?.image ?? null,
      })),
    [workspaceUsers?.members],
  );
  const projectMembersPending =
    Boolean(resolvedProjectId) && projectMembers === undefined;
  const assigneeUnconfirmed = assigneeIds.length > 0 && projectMembersPending;
  const assigneeOptions = useMemo(
    () =>
      resolvedProjectId
        ? (projectMembers ?? []).map((member) => ({
            id: member.id,
            name: member.name,
            image: member.image,
          }))
        : workspaceAssigneeOptions,
    [resolvedProjectId, projectMembers, workspaceAssigneeOptions],
  );
  const selectableAssignees = projectMembersPending
    ? workspaceAssigneeOptions
    : assigneeOptions;
  const selectedAssignees = assigneeIds.flatMap(
    (id) => selectableAssignees.find((option) => option.id === id) ?? [],
  );
  const {
    data: projectColumns,
    isError: columnsError,
    refetch: refetchColumns,
    isFetching: columnsFetching,
  } = useGetColumns(open ? resolvedProjectId : "", { refreshOnMount: true });
  const [chosenStatus, setChosenStatus] = useState<{
    slug: string;
    columnId?: string;
  }>();
  const [requiresStatusSelection, setRequiresStatusSelection] = useState(false);
  const columns = useMemo(
    () => selectableTaskColumns(projectColumns),
    [projectColumns],
  );
  const taskStatus =
    chosenStatus?.slug ??
    status ??
    columns.find((column) => !column.isFinal)?.slug ??
    "planned";
  const currentColumn = columns.find((column) => column.slug === taskStatus);
  const canSetRecurrence = !currentColumn?.isFinal;
  useEffect(() => {
    if (!canSetRecurrence) setRecurrence(null);
  }, [canSetRecurrence]);
  const awaitingColumns =
    (!status || !!chosenStatus || initialColumnId != null) &&
    Boolean(resolvedProjectId) &&
    (!projectColumns || columnsFetching || columnsError);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const stagedAssetsRef = useRef<string[]>([]);
  const pendingUploadsRef = useRef(0);
  const activeRef = useRef(true);
  const submittingRef = useRef(false);
  const [isPreparingDraft, setIsPreparingDraft] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const didSubmitRef = useRef(false);

  const { mutateAsync: createTask } = useCreateTask();

  const { data: rawCustomFields } = useGetCustomFieldsByProject(
    resolvedProjectId,
  ) as { data: CustomFieldDefinition[] | undefined };

  const customFields = useMemo(() => rawCustomFields ?? [], [rawCustomFields]);

  const [customFieldValues, setCustomFieldValues] = useState<
    Record<string, string>
  >({});

  const [showMissingRequired, setShowMissingRequired] = useState(false);
  const missingRequired = findMissingRequiredFields(
    customFields,
    customFieldValues,
  );

  const handleCustomFieldChange = (fieldId: string, value: string) => {
    setCustomFieldValues((prev) => ({
      ...prev,
      [fieldId]: value,
    }));
  };

  useEffect(() => {
    setCustomFieldValues((previousValues) =>
      Object.fromEntries(
        customFields.map((field) => [
          field.id,
          previousValues[field.id] ?? field.defaultValue ?? "",
        ]),
      ),
    );
  }, [customFields]);

  const filteredLabels = (() => {
    const searchFiltered = workspaceLabels.filter((label) =>
      label.name.toLowerCase().includes(searchValue.toLowerCase()),
    );

    const labelMap = new Map<string, (typeof workspaceLabels)[0]>();
    for (const label of searchFiltered) {
      const existing = labelMap.get(label.name);
      if (!existing || (label.taskId === null && existing.taskId !== null)) {
        labelMap.set(label.name, label);
      }
    }

    return Array.from(labelMap.values());
  })();

  const isCreatingNewLabel =
    searchValue &&
    !workspaceLabels.some(
      (label) => label.name.toLowerCase() === searchValue.toLowerCase(),
    );

  const buildDefaultCustomFieldValues = useCallback(() => {
    return customFields.reduce<Record<string, string>>((acc, field) => {
      acc[field.id] = field.defaultValue ?? "";
      return acc;
    }, {});
  }, [customFields]);

  const hasCustomFieldChanges = Object.entries(customFieldValues).some(
    ([fieldId, value]) => {
      const field = customFields.find((f) => f.id === fieldId);
      const defaultValue = field?.defaultValue ?? "";
      return value !== defaultValue;
    },
  );

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  const handleClose = () => {
    activeRef.current = false;

    onClose();
  };

  const closeAndReset = () => {
    setDiscardConfirmationOpen(false);
    handleClose();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) return;

    const hasUnsavedChanges = Boolean(
      title.trim() ||
      descriptionRef.current.trim() ||
      priority !== "no-priority" ||
      assigneeIds.length > 0 ||
      startDate ||
      dueDate ||
      recurrence ||
      chosenStatus ||
      selectedProjectId ||
      labels.length > 0 ||
      stagedAssetsRef.current.length > 0 ||
      hasCustomFieldChanges,
    );

    if (hasUnsavedChanges && !didSubmitRef.current) {
      setDiscardConfirmationOpen(true);
      return;
    }

    closeAndReset();
  };

  const stageAsset = useCallback(
    async (file: File, signal: AbortSignal) => {
      if (!activeRef.current || submittingRef.current || !resolvedProjectId) {
        throw new Error(t("common:modals.createTask.chooseProjectForImages"));
      }
      pendingUploadsRef.current += 1;
      setIsPreparingDraft(true);
      try {
        const asset = await uploadDraftAsset(resolvedProjectId, file, signal);
        signal.throwIfAborted();
        if (!activeRef.current)
          throw new Error(t("common:modals.createTask.prepareTaskError"));
        stagedAssetsRef.current.push(asset.id);
        return asset;
      } finally {
        pendingUploadsRef.current -= 1;
        if (activeRef.current)
          setIsPreparingDraft(pendingUploadsRef.current > 0);
      }
    },
    [resolvedProjectId, t],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !activeRef.current ||
      submittingRef.current ||
      pendingUploadsRef.current > 0 ||
      !canCreateTaskCapability ||
      awaitingColumns ||
      requiresStatusSelection ||
      !title.trim() ||
      !resolvedProjectId ||
      assigneeUnconfirmed ||
      !workspace?.id
    )
      return;

    if (missingRequired.length > 0) {
      setShowMissingRequired(true);
      e.currentTarget
        .querySelector<HTMLElement>(
          `[data-custom-field="${missingRequired[0].id}"]`,
        )
        ?.focus();
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    const description = descriptionRef.current.trim();
    let firstSubtaskAttempt = false;
    try {
      let submitStatus = taskStatus;
      if (!status || chosenStatus || initialColumnId != null) {
        const workflow = await refetchColumns();
        if (!activeRef.current) return;
        if (workflow.isError || !workflow.data)
          throw new Error(t("common:modals.createTask.statusLoadError"));
        const selectedColumn =
          chosenStatus ??
          (initialColumnId != null && status
            ? { slug: status, columnId: initialColumnId }
            : undefined);
        if (!selectedColumn) {
          submitStatus = getInitialTaskColumn(workflow.data)?.slug ?? "planned";
        } else if (
          selectedColumn.slug !== "planned" ||
          (!chosenStatus && initialColumnId != null)
        ) {
          const target = selectableTaskColumns(workflow.data).find(
            (column) => column.slug === selectedColumn.slug,
          );
          if (
            !target ||
            target.id !== selectedColumn.columnId ||
            (target.isFinal && recurrence)
          ) {
            setChosenStatus(undefined);
            setRequiresStatusSelection(true);
            throw new Error(t("common:modals.createTask.statusChangedError"));
          }
        }
      }
      const taskInput = {
        title: title.trim(),
        description,
        assigneeIds: selectedAssignees.map((assignee) => assignee.id),
        priority,
        projectId: resolvedProjectId,
        parentTaskId,
        startDate: startDate ? startDate.toISOString() : undefined,
        dueDate: dueDate ? dueDate.toISOString() : undefined,
        recurrence: canSetRecurrence ? (recurrence ?? undefined) : undefined,
        status: submitStatus,
        draftAssetIds: stagedAssetsRef.current.filter((id) =>
          description.includes(`/asset/${id}`),
        ),
        customFields: customFields
          .filter(
            (field) =>
              !isCustomFieldValueEmpty(
                field.type,
                customFieldValues[field.id] ?? "",
              ),
          )
          .map((field) => ({
            fieldId: field.id,
            value: customFieldValues[field.id] ?? "",
          })),
      };
      let creationId: string | undefined;
      if (parentTaskId) {
        const payload = JSON.stringify(taskInput);
        const pending = pendingSubtaskRef.current;
        firstSubtaskAttempt = !pending;
        if (pending && pending.payload !== payload) {
          setRetryConfirmationOpen(true);
          return;
        }
        creationId =
          pending?.id ??
          Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
            byte.toString(16).padStart(2, "0"),
          ).join("");
        pendingSubtaskRef.current = { id: creationId, payload };
      }
      didSubmitRef.current = true;
      const savedTask = await createTask({ ...taskInput, creationId });
      pendingSubtaskRef.current = null;

      if (activeRef.current) {
        queryClient.setQueryData<ProjectWithTasks>(
          ["tasks", savedTask.projectId],
          (board) => addCreatedTask(board, savedTask, selectedAssignees),
        );
      }

      let labelAssignmentFailed = !canAddTaskLabels && labels.length > 0;
      for (const label of canAddTaskLabels ? labels : []) {
        try {
          await createLabel({
            name: label.name,
            color: label.color,
            taskId: savedTask.id,
            workspaceId: workspace.id,
          });
        } catch {
          labelAssignmentFailed = true;
        }
      }

      stagedAssetsRef.current = [];
      if (!activeRef.current) return;
      toast.success(t("common:modals.createTask.successCreated"), {
        icon: SquarePlusIcon,
      });

      if (labelAssignmentFailed) {
        toast.error(t("common:modals.createTask.labelCreateError"));
      }

      if (createMore) {
        setTitle("");
        descriptionRef.current = "";
        setPriority("no-priority");
        setAssigneeIds([]);
        setStartDate(undefined);
        setDueDate(undefined);
        setRecurrence(null);
        setLabels([]);
        setLabelsStep("select");
        setSearchValue("");
        setSelectedColor("gray");
        setNewLabelName("");
        stagedAssetsRef.current = [];
        setEditorVersion((version) => version + 1);
        didSubmitRef.current = false;

        setCustomFieldValues(buildDefaultCustomFieldValues());
        setShowMissingRequired(false);
      } else {
        closeAndReset();
      }
    } catch (error) {
      if (
        firstSubtaskAttempt &&
        error instanceof HttpError &&
        error.status < 500 &&
        error.status !== 409
      ) {
        pendingSubtaskRef.current = null;
      }
      didSubmitRef.current = false;
      if (!activeRef.current) {
        return;
      }
      toast.error(
        error instanceof Error
          ? error.message
          : t("common:modals.createTask.createError"),
      );
    } finally {
      submittingRef.current = false;
      if (activeRef.current) setIsSubmitting(false);
    }
  };

  const priorityOptions = useMemo(
    () =>
      (["no-priority", "low", "medium", "high", "urgent"] as const).map(
        (value) => ({
          value,
          label: t(`tasks:priority.${value}`),
        }),
      ),
    [t],
  );

  const selectedPriority = priorityOptions.find((p) => p.value === priority);

  useEffect(() => {
    if (labelsOpen && labelsStep === "select" && searchInputRef.current) {
      setTimeout(() => searchInputRef.current?.focus(), 100);
    }
  }, [labelsOpen, labelsStep]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (
        !open ||
        discardConfirmationOpen ||
        retryConfirmationOpen ||
        isComposing(e) ||
        e.target === titleRef.current
      )
        return;

      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        titleRef.current?.form?.requestSubmit();
      }
    },
    [open, discardConfirmationOpen, retryConfirmationOpen, titleRef],
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const resetLabelsPopover = () => {
    setLabelsStep("select");
    setSearchValue("");
    setNewLabelName("");
    setSelectedColor("gray");
  };

  const handleLabelsClose = () => {
    setLabelsOpen(false);
    setTimeout(resetLabelsPopover, 200);
  };

  const toggleLabel = (label: (typeof workspaceLabels)[number]) => {
    if (labels.some((item) => item.name === label.name)) {
      removeLabel(label.name);
    } else {
      setLabels([
        ...labels,
        { ...label, taskId: null, workspaceId: label.workspaceId ?? "" },
      ]);
    }
  };

  const handleCreateNewClick = () => {
    setNewLabelName(searchValue);
    setLabelsStep("color");
  };

  const handleColorSelect = async (color: string) => {
    setSelectedColor(color);

    if (!newLabelName.trim() || !workspace?.id) return;

    try {
      const createdLabel = await createLabel({
        name: newLabelName.trim(),
        color: color,
        workspaceId: workspace.id,
      });

      const newLabel: Label = {
        id: createdLabel.id,
        name: createdLabel.name,
        color: createdLabel.color,
        taskId: createdLabel.taskId ?? null,
        workspaceId: createdLabel.workspaceId ?? workspace.id,
        createdAt: createdLabel.createdAt,
      };

      setLabels([...labels, newLabel]);
      toast.success(t("common:modals.createTask.labelCreated"), {
        icon: TagIcon,
      });
      handleLabelsClose();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("common:modals.createTask.labelCreateError"),
      );
    }
  };

  const removeLabel = (labelName: string) => {
    setLabels(labels.filter((l) => l.name !== labelName));
  };

  // Defense-in-depth: if the user lacks task-create permission, don't render
  // the modal even if a stale trigger somehow opens it (e.g., keyboard
  // shortcut after the capability has changed).
  if (!canCreateTaskCapability) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="kaneo-create-task-modal max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        showCloseButton={false}
        instant={instant}
      >
        <DialogHeader className="flex-shrink-0">
          <DialogTitle asChild>
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem className="text-muted-foreground font-semibold tracking-wider text-sm">
                  {resolvedProject?.slug?.toUpperCase() ||
                    t("common:modals.createTask.breadcrumbTask")}
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem className="text-foreground font-medium text-sm">
                  {parentTaskId
                    ? t("tasks:subtasks.create")
                    : t("common:modals.createTask.title")}
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t("common:modals.createTask.description")}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col flex-1 min-h-0 space-y-6"
        >
          <div className="flex-1 min-h-0 overflow-y-auto space-y-6 px-6">
            {parentTaskTitle && (
              <p className="text-sm text-muted-foreground">
                {t("tasks:subtasks.parentIndicator", {
                  title: parentTaskTitle,
                })}
              </p>
            )}
            <textarea
              ref={titleRef}
              rows={1}
              value={title}
              onChange={(e) => setTitle(stripLineBreaks(e.target.value))}
              onKeyDown={(e) => {
                // Single-line title: Enter submits like the input it replaced.
                if (e.key === "Enter" && !isComposing(e.nativeEvent)) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              autoFocus
              placeholder={t("common:modals.createTask.taskTitlePlaceholder")}
              aria-label={t("common:modals.createTask.taskTitlePlaceholder")}
              className="block w-full resize-none overflow-hidden border-0 bg-transparent px-0 py-3 font-semibold text-2xl text-foreground leading-tight tracking-tight outline-none placeholder:text-muted-foreground"
              required
            />

            <div className="min-h-[200px]">
              <TaskDescriptionEditor
                key={editorVersion}
                onChange={(value) => {
                  descriptionRef.current = value;
                }}
                placeholder={t(
                  "common:modals.createTask.descriptionPlaceholder",
                )}
                projectId={resolvedProjectId || undefined}
                uploadAsset={stageAsset}
              />
            </div>

            {labels.length > 0 && (
              <div className="flex flex-wrap mb-2">
                {labels.map((label) => (
                  <Badge
                    key={label.name}
                    color={label.color}
                    variant="outline"
                    className="flex items-center gap-1 pl-3 cursor-pointer hover:bg-accent/50 transition-colors"
                    onClick={() => removeLabel(label.name)}
                  >
                    <span
                      className="inline-block w-2 h-2 mr-1.5 rounded-full"
                      style={{
                        backgroundColor: resolveLabelColor(label.color),
                      }}
                    />
                    <span className="max-w-20 truncate">{label.name}</span>
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 py-2">
              {!explicitProjectId && (
                <Popover open={projectOpen} onOpenChange={setProjectOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={cn(
                        "flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors border border-border hover:bg-accent/50",
                        resolvedProjectId
                          ? "bg-accent/30 text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      <FolderKanban className="w-3.5 h-3.5" />
                      <span>
                        {resolvedProject?.name ||
                          t("common:modals.createTask.selectProject")}
                      </span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-48 p-1" align="start">
                    <div className="space-y-1">
                      {workspaceProjects?.map((workspaceProject) => (
                        <button
                          key={workspaceProject.id}
                          type="button"
                          className="w-full flex items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent/50 text-left transition-colors h-8"
                          disabled={
                            isPreparingDraft ||
                            stagedAssetsRef.current.length > 0 ||
                            isSubmitting
                          }
                          onClick={() => {
                            if (
                              pendingUploadsRef.current === 0 &&
                              stagedAssetsRef.current.length === 0 &&
                              !submittingRef.current
                            ) {
                              if (workspaceProject.id !== resolvedProjectId)
                                setChosenStatus(undefined);
                              setSelectedProjectId(workspaceProject.id);
                              setProjectOpen(false);
                            }
                          }}
                        >
                          <span className="text-sm truncate">
                            {workspaceProject.name}
                          </span>
                          {resolvedProjectId === workspaceProject.id && (
                            <Check className="ml-auto h-4 w-4 shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
              <CreateTaskStatusPicker
                columns={columns}
                status={taskStatus}
                disabled={
                  !resolvedProjectId ||
                  columnsFetching ||
                  columnsError ||
                  isSubmitting
                }
                onSelect={(slug) => {
                  setChosenStatus({
                    slug,
                    columnId: columns.find((column) => column.slug === slug)
                      ?.id,
                  });
                  setRequiresStatusSelection(false);
                }}
              />

              <Popover open={startDateOpen} onOpenChange={setStartDateOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors border border-border hover:bg-accent/50",
                      startDate
                        ? "bg-accent/30 text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="w-3.5 h-3.5" />
                    <span>
                      {startDate
                        ? formatDateMedium(startDate)
                        : t("common:modals.createTask.startDate")}
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-65 p-0" align="start">
                  <DatePickerMenu
                    label={t("common:modals.createTask.startDate")}
                    placeholder={t("tasks:datePicker.startDatePlaceholder")}
                    clearLabel={t("common:modals.createTask.clearStartDate")}
                    value={startDate ?? null}
                    onChange={(date) => {
                      setStartDate(date ?? undefined);
                      setStartDateOpen(false);
                    }}
                    bounds={dueDate ? { after: dueDate } : undefined}
                    formatLimit={(date) => t("tasks:due.fullDate", { date })}
                  />
                </PopoverContent>
              </Popover>

              <Popover open={priorityOpen} onOpenChange={setPriorityOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors border border-border hover:bg-accent/50",
                      priority !== "no-priority"
                        ? "bg-accent/30 text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {getPriorityIcon(priority)}
                    <span>
                      {selectedPriority
                        ? selectedPriority.label
                        : t("common:modals.createTask.priority")}
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-48 p-1" align="start">
                  <div className="space-y-1">
                    {priorityOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className="w-full flex items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent/50 text-left transition-colors h-8"
                        onClick={() => {
                          setPriority(option.value as Priority);
                          setPriorityOpen(false);
                        }}
                      >
                        {getPriorityIcon(option.value)}
                        <span className="text-sm">{option.label}</span>
                        {priority === option.value && (
                          <Check className="ml-auto h-4 w-4" />
                        )}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>

              <Popover open={assigneeOpen} onOpenChange={setAssigneeOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors border border-border hover:bg-accent/50",
                      selectedAssignees.length > 0
                        ? "bg-accent/30 text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {selectedAssignees.length > 0 ? (
                      <>
                        <AssigneeAvatars
                          assignees={selectedAssignees}
                          className="size-4"
                        />
                        <span className="max-w-40 truncate">
                          {formatAssigneeNames(selectedAssignees)}
                        </span>
                      </>
                    ) : (
                      <>
                        <UserIcon className="w-3.5 h-3.5" />
                        <span>{t("common:modals.createTask.assign")}</span>
                      </>
                    )}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-48 p-1" align="start">
                  <div className="space-y-1">
                    <button
                      type="button"
                      className="w-full flex items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent/50 text-left transition-colors h-8"
                      onClick={() => {
                        setAssigneeIds([]);
                        setAssigneeOpen(false);
                      }}
                    >
                      <div
                        className="w-6 h-6 rounded-full bg-muted border border-border flex items-center justify-center"
                        title={t(
                          "common:modals.createTask.assignUnassignedTitle",
                        )}
                      >
                        <span className="text-[10px] font-medium text-muted-foreground">
                          ?
                        </span>
                      </div>
                      <span className="text-sm">
                        {t("common:modals.createTask.assignUnassigned")}
                      </span>
                      {selectedAssignees.length === 0 && (
                        <Check className="ml-auto h-4 w-4" />
                      )}
                    </button>
                    {assigneeOptions.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        className="w-full flex items-center gap-2 px-2 py-1.5 text-sm hover:bg-accent/50 text-left transition-colors h-8"
                        aria-pressed={assigneeIds.includes(member.id)}
                        onClick={() =>
                          setAssigneeIds((current) =>
                            current.includes(member.id)
                              ? current.filter((id) => id !== member.id)
                              : [...current, member.id],
                          )
                        }
                      >
                        <Avatar className="h-6 w-6">
                          <AvatarImage
                            src={member.image ?? ""}
                            alt={member.name}
                          />
                          <AvatarFallback className="text-xs font-medium border border-border/30">
                            {getInitials(member.name)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-sm">{member.name}</span>
                        {assigneeIds.includes(member.id) && (
                          <Check className="ml-auto h-4 w-4" />
                        )}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>

              <Popover open={dueDateOpen} onOpenChange={setDueDateOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors border border-border hover:bg-accent/50",
                      dueDate || recurrence
                        ? "bg-accent/30 text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="w-3.5 h-3.5" />
                    <span>
                      {dueDate
                        ? formatDateMedium(dueDate)
                        : t("common:modals.createTask.dueDate")}
                    </span>
                    <TaskRecurrenceBadge task={{ recurrence }} asText />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-65 p-0" align="start">
                  <TaskDueDatePicker
                    label={t("common:modals.createTask.dueDate")}
                    clearLabel={t("tasks:popover.dueDate.clear")}
                    dueDate={dueDate ?? null}
                    startDate={startDate}
                    recurrence={recurrence}
                    onDateChange={(date) => {
                      setDueDate(date ?? undefined);
                      // Keep a repeating task's picker open to show its upcoming dates.
                      if (!recurrence || !date) setDueDateOpen(false);
                    }}
                    onRecurrenceChange={setRecurrence}
                    canSetRecurrence={canSetRecurrence}
                  />
                </PopoverContent>
              </Popover>

              <Popover
                open={canAddTaskLabels && labelsOpen}
                onOpenChange={setLabelsOpen}
              >
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    disabled={!canAddTaskLabels}
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors border border-border hover:bg-accent/50",
                      labels.length > 0
                        ? "bg-accent/30 text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>{t("common:modals.createTask.labels")}</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="p-0" align="start">
                  {labelsStep === "select" && (
                    <div className="w-auto">
                      <div className="flex items-center gap-2 p-2 border-b border-border">
                        <Search className="w-3 h-3 text-muted-foreground" />
                        <input
                          ref={searchInputRef}
                          value={searchValue}
                          onChange={(e) => setSearchValue(e.target.value)}
                          placeholder={t(
                            "common:modals.createTask.searchLabels",
                          )}
                          className="w-full bg-transparent border-none text-foreground text-base focus:outline-none placeholder:text-muted-foreground sm:text-xs"
                        />
                      </div>

                      <div className="py-1">
                        {filteredLabels.length === 0 &&
                          searchValue.length === 0 && (
                            <span className="text-xs text-muted-foreground px-2">
                              {t("common:modals.createTask.noLabelsFound")}
                            </span>
                          )}
                        {filteredLabels.map((label) => (
                          <button
                            key={label.id}
                            type="button"
                            className="w-full flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-accent/50 text-left"
                            onClick={() => toggleLabel(label)}
                          >
                            <div className="flex-shrink-0 w-3 flex justify-center">
                              {labels.some((l) => l.name === label.name) && (
                                <Check className="w-3 h-3" />
                              )}
                            </div>
                            <span
                              className="w-2 h-2 rounded-full flex-shrink-0"
                              style={{
                                backgroundColor: resolveLabelColor(label.color),
                              }}
                            />
                            <span className="max-w-20 truncate">
                              {label.name}
                            </span>
                          </button>
                        ))}

                        {canCreateLabelCapability &&
                          isCreatingNewLabel &&
                          filteredLabels.length > 0 && (
                            <div className="border-t border-border my-1" />
                          )}
                        {canCreateLabelCapability && isCreatingNewLabel && (
                          <button
                            type="button"
                            className="w-full flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-accent/50 text-left"
                            onClick={handleCreateNewClick}
                          >
                            <div className="flex-shrink-0 w-3 flex justify-center">
                              <Plus className="w-3 h-3" />
                            </div>
                            <span
                              className="w-2 h-2 rounded-full flex-shrink-0"
                              style={{
                                backgroundColor:
                                  resolveLabelColor(selectedColor),
                              }}
                            />
                            <span className="truncate">
                              {t("common:modals.createTask.createLabel", {
                                name: searchValue,
                              })}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {labelsStep === "color" && (
                    <div className="w-auto">
                      <div className="flex items-center justify-between p-2 border-b border-border">
                        <span className="text-xs font-medium">
                          {t("common:modals.createTask.chooseColor")}
                        </span>
                        <button
                          type="button"
                          onClick={() => setLabelsStep("select")}
                          className="w-4 h-4 flex items-center justify-center hover:bg-accent/50 rounded"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="max-h-40 overflow-y-auto py-1">
                        {labelColors.map((color) => (
                          <button
                            key={color.value}
                            type="button"
                            className={cn(
                              "w-full flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-accent/50 text-left",
                              selectedColor === color.value && "bg-accent/30",
                            )}
                            onClick={() =>
                              handleColorSelect(color.value as LabelColor)
                            }
                          >
                            <span
                              className="w-2 h-2 rounded-full flex-shrink-0"
                              style={{ backgroundColor: color.color }}
                            />
                            <span className="truncate">{color.label}</span>
                            {selectedColor === color.value && (
                              <Check className="w-3 h-3 ml-auto" />
                            )}
                          </button>
                        ))}
                      </div>
                      <LabelCustomColorForm onSelect={handleColorSelect} />
                    </div>
                  )}
                </PopoverContent>
              </Popover>
              {customFields.length > 0 && (
                <div className="flex w-full flex-wrap items-center gap-2">
                  {customFields.map((field) => (
                    <CustomFieldChip
                      key={field.id}
                      field={field}
                      value={customFieldValues[field.id] ?? ""}
                      onChange={(value) =>
                        handleCustomFieldChange(field.id, value)
                      }
                      invalid={
                        showMissingRequired &&
                        missingRequired.some(({ id }) => id === field.id)
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {awaitingColumns && columnsError && (
            <div
              role="alert"
              className="flex items-center gap-2 px-6 py-2 text-sm text-muted-foreground"
            >
              {t("common:modals.createTask.statusLoadError")}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void refetchColumns()}
              >
                {t("common:error.tryAgain")}
              </Button>
            </div>
          )}
          {requiresStatusSelection && (
            <p role="alert" className="px-6 py-2 text-sm text-destructive">
              {t("common:modals.createTask.statusChangedError")}
            </p>
          )}
          <DialogFooter className="flex-shrink-0 border-t border-border bg-background px-6 py-4">
            <div className="mr-auto flex items-center gap-2">
              <Switch
                id={createMoreId}
                checked={createMore}
                onCheckedChange={setCreateMore}
              />
              <label
                htmlFor={createMoreId}
                className="cursor-pointer text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {t("common:modals.createTask.createMore")}
              </label>
            </div>

            {showMissingRequired && missingRequired.length > 0 && (
              <p
                role="alert"
                className="flex items-center gap-1.5 text-destructive-foreground text-xs"
              >
                <CircleAlert aria-hidden="true" className="size-3.5" />
                {t("tasks:customFields.missingRequired", {
                  count: missingRequired.length,
                })}
              </p>
            )}
            <Button
              type="button"
              onClick={() => handleOpenChange(false)}
              variant="outline"
              size="sm"
              className="border-border text-foreground hover:bg-accent"
            >
              {t("common:actions.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={
                !title.trim() ||
                !resolvedProjectId ||
                assigneeUnconfirmed ||
                isSubmitting ||
                awaitingColumns ||
                requiresStatusSelection ||
                isPreparingDraft
              }
              aria-busy={isPreparingDraft || isSubmitting}
              size="sm"
              className="disabled:opacity-50"
            >
              {isPreparingDraft
                ? t("activity:comment.editor.uploadingFile")
                : t("common:modals.createTask.createButton")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      <AlertDialog
        open={discardConfirmationOpen}
        onOpenChange={setDiscardConfirmationOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("common:modals.createTask.discardTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("common:modals.createTask.discardDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button type="button" variant="outline" size="sm" />}
            >
              {t("common:actions.cancel")}
            </AlertDialogClose>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={closeAndReset}
            >
              {t("common:modals.createTask.discardButton")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={retryConfirmationOpen}
        onOpenChange={setRetryConfirmationOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("common:modals.createTask.retryChangeTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("common:modals.createTask.retryChangeDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button type="button" variant="outline" size="sm" />}
            >
              {t("common:actions.cancel")}
            </AlertDialogClose>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                pendingSubtaskRef.current = null;
                setRetryConfirmationOpen(false);
              }}
            >
              {t("common:modals.createTask.retryChangeConfirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

function CreateTaskModal(props: CreateTaskModalProps) {
  const { data: workspace } = useActiveWorkspace();
  const location = useLocation();
  const routeWorkspaceId = useParams({
    strict: false,
    select: (params) =>
      "workspaceId" in params && typeof params.workspaceId === "string"
        ? params.workspaceId
        : undefined,
  });
  // useActiveWorkspace may temporarily fall back to the previous organization
  // while the new route's organization list is loading.
  if (!props.open || (routeWorkspaceId && routeWorkspaceId !== workspace?.id))
    return null;

  // Closing or navigating ends the whole editing session, including pending
  // upload drafts, instead of carrying confidential fields into a new context.
  return (
    <CreateTaskModalContent
      key={JSON.stringify([workspace?.id, location.pathname, props.projectId])}
      {...props}
    />
  );
}

export default CreateTaskModal;
