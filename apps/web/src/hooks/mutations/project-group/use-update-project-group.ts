import { useMutation, useQueryClient } from "@tanstack/react-query";
import updateProjectGroup from "@/fetchers/project-group/update-project-group";

function useUpdateProjectGroup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateProjectGroup,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["project-groups"] });
    },
  });
}

export default useUpdateProjectGroup;
