import { useMutation, useQueryClient } from "@tanstack/react-query";
import createProjectGroup from "@/fetchers/project-group/create-project-group";

function useCreateProjectGroup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createProjectGroup,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["project-groups"] });
    },
  });
}

export default useCreateProjectGroup;
