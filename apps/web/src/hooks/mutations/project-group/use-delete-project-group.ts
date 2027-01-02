import { useMutation, useQueryClient } from "@tanstack/react-query";
import deleteProjectGroup from "@/fetchers/project-group/delete-project-group";

function useDeleteProjectGroup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteProjectGroup,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["project-groups"] });
      // Deleting a group ungroups its projects server-side.
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export default useDeleteProjectGroup;
