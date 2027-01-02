import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vite-plus/test";
import { AssigneeAvatars } from "./assignee-avatars";

afterEach(cleanup);

const people = ["Ada", "Ben", "Cleo", "Dan", "Eve"].map((name) => ({
  id: name,
  name,
  image: null,
}));

it.each([
  [0, "?"],
  [1, "AD"],
  [3, "ADBECL"],
  [4, "ADBE+2"],
  [5, "ADBE+3"],
])("shows %i assignees as %s", (count, text) => {
  const { container } = render(
    <AssigneeAvatars assignees={people.slice(0, count)} />,
  );
  expect(container).toHaveTextContent(text);
});
