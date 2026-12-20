import { useCallback, useEffect, useRef, useState } from "react";

export type BoardMove = {
  activeId: string;
  overId: string;
  insertAfterTarget?: boolean;
  // A vertical shortcut must never become a status change after a refresh.
  expectedGroupId?: string;
  // A queued card target may move or its column may be replaced during refresh.
  expectedColumns?: { source: string; destination: string };
};

export function useBoardMoveQueue({
  projectId,
  waiting,
  disabled,
  onMove,
  onCancel,
}: {
  projectId: string;
  waiting: boolean;
  disabled: boolean;
  onMove: (move: BoardMove, onSettled: (failed?: boolean) => void) => void;
  onCancel: () => void;
}) {
  const [queue, setQueue] = useState<Array<BoardMove & { projectId: string }>>(
    [],
  );
  const processing = useRef(false);

  const processMove = useCallback(
    (move: BoardMove) => {
      // Mutation pending state can lag the next queued drop.
      processing.current = true;
      onMove(move, (failed) => {
        processing.current = false;
        // Queued drops were aimed at the board this failed move would have made.
        setQueue((queue) => (failed ? [] : [...queue]));
      });
    },
    [onMove],
  );

  useEffect(() => {
    if (!queue.length) return;
    if (disabled || queue[0].projectId !== projectId) {
      setQueue([]);
      onCancel();
      return;
    }
    if (waiting || processing.current) return;
    const [move, ...remaining] = queue;
    setQueue(remaining);
    processMove(move);
  }, [queue, projectId, waiting, disabled, processMove, onCancel]);

  const queueMove = (move: BoardMove) => {
    if (!disabled) {
      if (!waiting && !processing.current && !queue.length) {
        processMove(move);
      } else {
        setQueue((queue) => [...queue, { ...move, projectId }]);
      }
    }
  };

  return { queueMove, pendingMoves: queue };
}
