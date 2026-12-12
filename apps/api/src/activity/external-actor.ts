export type ExternalActor = {
  name: string;
  avatar: string | null;
  source: "github" | "gitea" | "gitlab";
};
