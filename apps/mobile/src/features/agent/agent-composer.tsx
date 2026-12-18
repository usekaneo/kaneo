import { ArrowUp, ShieldCheck } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { TextInput, View } from "react-native";

import { Txt } from "@/components/text";
import { Button, Touch } from "@/components/ui";
import type { AgentConfig } from "@/lib/api/agent-types";
import { font, useColors } from "@/theme";

export function AgentComposer({
  prompt,
  setPrompt,
  config,
  model,
  setModel,
  send,
  busy,
  stop,
  followUp,
}: {
  prompt: string;
  setPrompt: (value: string) => void;
  config: AgentConfig;
  model?: string;
  setModel: (value: string) => void;
  send: () => void;
  busy: boolean;
  stop?: () => void;
  followUp?: boolean;
}) {
  const { t } = useTranslation(["mobile"]);
  const c = useColors();
  const placeholder = t(
    followUp ? "mobile:agent.followUp" : "mobile:agent.placeholder",
  );
  return (
    <View
      style={{
        borderRadius: 18,
        borderWidth: 1,
        borderColor: c.hairline,
        backgroundColor: c.surface,
        padding: 12,
        gap: 12,
      }}
    >
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={c.faint}
        editable={!busy}
        multiline
        maxLength={16000}
        value={prompt}
        onChangeText={setPrompt}
        style={{
          minHeight: followUp ? 48 : 90,
          maxHeight: 150,
          color: c.ink,
          fontFamily: font.regular,
          fontSize: 16,
          textAlignVertical: "top",
          padding: 4,
        }}
      />
      {config.models.length > 1 && (
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
          {config.models.map((item) => {
            const selected = (model ?? config.model) === item.id;
            return (
              <Touch
                key={item.id}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setModel(item.id)}
                style={{
                  borderRadius: 8,
                  padding: 7,
                  backgroundColor: selected ? c.fill : c.surface,
                }}
              >
                <Txt variant="meta" tone={selected ? undefined : "muted"}>
                  {item.label}
                </Txt>
              </Touch>
            );
          })}
        </View>
      )}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <ShieldCheck size={15} color={c.muted} />
          <Txt variant="meta" tone="muted">
            {t("mobile:agent.reviewMode")}
          </Txt>
        </View>
        {stop ? (
          <Button
            size="md"
            kind="secondary"
            label={t("mobile:agent.stop")}
            onPress={stop}
            loading={busy}
          />
        ) : (
          <Button
            size="md"
            label={t("mobile:agent.send")}
            onPress={send}
            disabled={!prompt.trim()}
            loading={busy}
            icon={<ArrowUp size={15} color={c.surface} />}
          />
        )}
      </View>
    </View>
  );
}
