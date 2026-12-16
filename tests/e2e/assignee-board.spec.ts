import { randomUUID } from "node:crypto";
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";

async function post(request: APIRequestContext, path: string, data: object) {
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL) throw new Error("Browser tests require a baseURL");
  const response = await request.post(`/api/${path}`, {
    data,
    headers: { Origin: new URL(baseURL).origin },
  });
  await expect(response).toBeOK();
  return response.json();
}

async function signUp(request: APIRequestContext, name: string) {
  const suffix = randomUUID();
  const email = `assignee-${suffix}@example.com`;
  const auth = await post(request, "auth/sign-up/email", {
    name,
    email,
    password: `Browser-test-${suffix}`,
  });
  return { email, userId: auth.user.id as string };
}

async function setupProjectWithMembers(page: Page) {
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL) throw new Error("Browser tests require a baseURL");

  const alice = await signUp(page.request, "Alice Rivera");
  const workspace = await post(page.request, "auth/organization/create", {
    name: "Swimlane Workspace",
    slug: `swim-${randomUUID().slice(0, 8)}`,
  });
  await post(page.request, "auth/organization/set-active", {
    organizationId: workspace.id,
  });

  const browser = page.context().browser();
  if (!browser) throw new Error("Browser instance unavailable");
  const bobContext = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: test.info().project.use.ignoreHTTPSErrors,
  });
  const bob = await signUp(bobContext.request, "Bob Chen");
  const invitation = await post(
    page.request,
    "auth/organization/invite-member",
    {
      organizationId: workspace.id,
      email: bob.email,
      role: "member",
    },
  );
  await post(bobContext.request, "auth/organization/accept-invitation", {
    invitationId: invitation.id,
  });
  await bobContext.close();

  const project = await post(page.request, "project", {
    name: "Sprint Board",
    slug: `SPR${randomUUID().slice(0, 3).toUpperCase()}`,
    workspaceId: workspace.id,
    icon: "Folder",
  });

  await post(page.request, `task/${project.id}`, {
    title: "Build auth flow",
    description: "",
    status: "to-do",
    priority: "high",
    userId: alice.userId,
  });
  await post(page.request, `task/${project.id}`, {
    title: "Implement swimlane API",
    description: "",
    status: "in-progress",
    priority: "medium",
    userId: bob.userId,
  });
  await post(page.request, `task/${project.id}`, {
    title: "Triage backlog item",
    description: "",
    status: "to-do",
    priority: "low",
  });

  await page.goto(
    `/dashboard/workspace/${workspace.id}/project/${project.id}/board`,
  );
  await expect(
    page.getByText("Build auth flow", { exact: true }),
  ).toBeVisible();

  return { alice, bob, workspaceId: workspace.id, projectId: project.id };
}

test("filters by quick assignee bar and groups board into assignee swimlanes with drag reassignment", async ({
  page,
}) => {
  const { alice, bob } = await setupProjectWithMembers(page);

  const quickBar = page.getByRole("region", { name: "Filter by assignee" });
  await expect(quickBar).toBeVisible();

  // Filter by Unassigned from the quick bar
  await quickBar.getByRole("button", { name: /Unassigned/ }).click();
  await expect(
    page.getByText("Triage backlog item", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Build auth flow", { exact: true })).toHaveCount(
    0,
  );

  // Reset assignee filter via All
  await quickBar.getByRole("button", { name: /^All/ }).click();
  await expect(
    page.getByText("Build auth flow", { exact: true }),
  ).toBeVisible();

  // Enable Group by assignee swimlanes
  await quickBar.getByRole("button", { name: "Group by assignee" }).click();

  const aliceLane = page.locator(`[data-swimlane-id="${alice.userId}"]`);
  const bobLane = page.locator(`[data-swimlane-id="${bob.userId}"]`);
  const unassignedLane = page.locator('[data-swimlane-id="__unassigned__"]');

  await expect(aliceLane).toBeVisible();
  await expect(bobLane).toBeVisible();
  await expect(unassignedLane).toBeVisible();

  await expect(
    aliceLane.getByText("Build auth flow", { exact: true }),
  ).toBeVisible();
  await expect(
    bobLane.getByText("Implement swimlane API", { exact: true }),
  ).toBeVisible();
  await expect(
    unassignedLane.getByText("Triage backlog item", { exact: true }),
  ).toBeVisible();

  // Collapse Alice lane: clicking the full-width bar collapses and shows only assignee name
  const collapseAlice = aliceLane.getByRole("button", {
    name: "Collapse Alice Rivera",
  });
  await collapseAlice.click();
  await expect(
    aliceLane.getByText("Build auth flow", { exact: true }),
  ).toHaveCount(0);
  await expect(
    aliceLane.getByRole("button", { name: "Expand Alice Rivera" }),
  ).toHaveText("Alice Rivera");
  await aliceLane.getByRole("button", { name: "Expand Alice Rivera" }).click();
  await expect(
    aliceLane.getByText("Build auth flow", { exact: true }),
  ).toBeVisible();

  // Drag unassigned task into Alice's In Progress swimlane cell
  const sourceCard = unassignedLane.getByText("Triage backlog item", {
    exact: true,
  });
  const targetCell = aliceLane.locator(
    `[data-swimlane-cell="${alice.userId}:in-progress"]`,
  );
  const srcBox = await sourceCard.boundingBox();
  const dstBox = await targetCell.boundingBox();
  if (!srcBox || !dstBox) throw new Error("Missing drag bounds");

  await page.mouse.move(
    srcBox.x + srcBox.width / 2,
    srcBox.y + srcBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    dstBox.x + dstBox.width / 2,
    dstBox.y + dstBox.height / 2,
    { steps: 12 },
  );
  const [assigneeResponse, reorderResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/task/assignee/") &&
        response.request().method() === "PUT",
    ),
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/task/reorder") &&
        response.request().method() === "POST",
    ),
    page.mouse.up(),
  ]);
  expect(assigneeResponse.ok()).toBe(true);
  expect(reorderResponse.ok()).toBe(true);

  await expect(
    aliceLane.getByText("Triage backlog item", { exact: true }),
  ).toBeVisible();

  // Verify persistence after page reload
  await page.reload();
  await expect(
    page
      .locator(`[data-swimlane-id="${alice.userId}"]`)
      .getByText("Triage backlog item", { exact: true }),
  ).toBeVisible();

  // Verify responsive mobile viewport layout
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(quickBar).toBeVisible();
  await expect(
    page
      .locator(`[data-swimlane-id="${alice.userId}"]`)
      .getByText("Build auth flow", { exact: true }),
  ).toBeVisible();
});
