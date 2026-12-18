import { ArrowUp, Paperclip, Square } from "lucide-react";
import {
  type DragEvent,
  type ReactNode,
  type Ref,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { AgentDraftAttachments } from "./agent-draft-attachments";
import { AgentReviewBadge } from "./agent-review-badge";
import {
  AgentPromptEditor,
  type AgentPromptEditorHandle,
} from "./mention/agent-prompt-editor";
import { getAgentMentionRefs } from "./mention/agent-mention-token";
import type { AgentMentionScope } from "./mention/use-agent-mention-search";
import { agentAttachmentAccept } from "./read-agent-attachments";
import type { AgentAttachments } from "./use-agent-attachments";

// The API's prompt limit, mention tokens included.
const MAX_PROMPT_LENGTH = 16000;
const MAX_MENTIONS = 10;

type AgentComposerProps = {
  value: string;
  onValueChange: (value: string) => void;
  attachments: AgentAttachments;
  onSubmit: (prompt: string) => void;
  onStop?: () => void;
  placeholder: string;
  // A run is working; sending is replaced by stopping it.
  running?: boolean;
  sending?: boolean;
  stopping?: boolean;
  disabled?: boolean;
  variant?: "panel" | "hero";
  autoFocus?: boolean;
  inputRef?: Ref<AgentPromptEditorHandle>;
  modelPicker?: ReactNode;
  // Where @ searches tasks and projects.
  mentionScope: AgentMentionScope;
};

export function AgentComposer({
  value,
  onValueChange,
  attachments,
  onSubmit,
  onStop,
  placeholder,
  running = false,
  sending = false,
  stopping = false,
  disabled = false,
  variant = "panel",
  autoFocus,
  inputRef,
  modelPicker,
  mentionScope,
}: AgentComposerProps) {
  const { t } = useTranslation();
  const prompt = value.trim();
  const validationId = useId();
  const validationKey =
    prompt.length > MAX_PROMPT_LENGTH
      ? "agent:composer.promptTooLong"
      : getAgentMentionRefs(prompt).length > MAX_MENTIONS
        ? "agent:composer.tooManyMentions"
        : null;
  const locked = sending || disabled;
  const canSend =
    Boolean(prompt) &&
    !validationKey &&
    !running &&
    !locked &&
    !attachments.uploading;
  const hero = variant === "hero";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const addAttachments = attachments.add;

  const handleDrop = (event: DragEvent<HTMLFormElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDragging(false);
    if (!locked) void addAttachments(Array.from(event.dataTransfer.files));
  };

  const submit = () => {
    if (canSend) onSubmit(prompt);
  };

  return (
    <form
      className={cn(
        "flex flex-col border border-border bg-card shadow-xs/5 focus-within:border-ring/60",
        hero ? "gap-4 rounded-2xl p-4 shadow-lg/5" : "gap-3 rounded-xl p-3",
        dragging && "border-info bg-info/4",
      )}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        if (!locked) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={handleDrop}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <fieldset disabled={locked} className="contents">
        <AgentDraftAttachments
          items={attachments.items}
          onRemove={attachments.remove}
        />
      </fieldset>
      <AgentPromptEditor
        editorRef={inputRef}
        value={value}
        onValueChange={onValueChange}
        onSubmit={submit}
        onPasteFiles={(files) => {
          if (!locked) void addAttachments(files);
        }}
        placeholder={placeholder}
        mentionScope={mentionScope}
        menuPlacement={hero ? "below" : "above"}
        disabled={locked}
        errorId={validationKey ? validationId : undefined}
        autoFocus={autoFocus}
        className={hero ? "min-h-12 text-base" : "min-h-5 text-sm"}
      />
      {validationKey && (
        <p
          id={validationId}
          role="alert"
          className="text-destructive-foreground text-xs"
        >
          {t(validationKey)}
        </p>
      )}
      <fieldset disabled={locked} className="contents">
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 shrink-0 text-muted-foreground"
              aria-label={t("agent:composer.attach")}
              disabled={locked}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip aria-hidden="true" className="size-4" />
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={agentAttachmentAccept}
              className="hidden"
              tabIndex={-1}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (!locked) void addAttachments(files);
              }}
            />
            <AgentReviewBadge />
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-2.5">
            {modelPicker}
            {running && onStop ? (
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={cn("rounded-full", hero ? "size-8" : "size-7")}
                aria-label={t("agent:composer.stop")}
                loading={stopping}
                onClick={onStop}
              >
                <Square aria-hidden="true" className="size-3 fill-current" />
              </Button>
            ) : (
              <Button
                type="submit"
                size="icon"
                className={cn("rounded-full", hero ? "size-8" : "size-7")}
                aria-label={t("agent:composer.send")}
                loading={sending}
                disabled={!canSend}
              >
                <ArrowUp aria-hidden="true" className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </fieldset>
    </form>
  );
}
