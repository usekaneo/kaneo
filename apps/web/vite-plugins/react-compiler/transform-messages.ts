export type TransformRequest = {
  key: number;
  code: string;
  id: string;
  moduleType?: string;
};

export type TransformReply = {
  key: number;
  result?: { code?: string; map?: unknown };
  error?: Record<string, unknown>;
};
