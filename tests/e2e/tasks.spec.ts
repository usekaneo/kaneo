import { randomUUID } from "node:crypto";
import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
  type WebSocket,
} from "@playwright/test";

function apiHeaders() {
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL) throw new Error("Browser tests require a baseURL");
  // Authenticated fixture requests must satisfy the same origin checks as the UI.
  return { Origin: new URL(baseURL).origin };
}

async function post(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(`/api/${path}`, {
    data,
    headers: apiHeaders(),
  });
  await expect(response).toBeOK();
  return response.json();
}

async function signUp(request: APIRequestContext) {
  const suffix = randomUUID();
  const email = `task-${suffix}@example.com`;
  await post(request, "auth/sign-up/email", {
    name: "Task Tester",
    email,
    password: `Browser-test-${suffix}`,
  });
  return email;
}

async function seedWorkspace(request: APIRequestContext) {
  await signUp(request);
  const workspace = await post(request, "auth/organization/create", {
    name: "Task test workspace",
    slug: `browser-${randomUUID()}`,
  });
  return workspace.id as string;
}

async function createWorkspace(page: Page) {
  const workspaceId = await seedWorkspace(page.request);
  await page.goto(`/dashboard/workspace/${workspaceId}`);
  return workspaceId;
}

async function createProject(page: Page) {
  await page.getByRole("link", { name: "All projects", exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await page
    .getByRole("button", { name: "Create project", exact: true })
    .first()
    .click();
  await page
    .getByPlaceholder("Project name", { exact: true })
    .fill("Browser project");
  await page
    .getByRole("button", { name: "Create Project", exact: true })
    .click();
  await expect(page).toHaveURL(/\/project\/[^/]+\/board$/);
  await expect(
    page.getByTitle("Add task", { exact: true }).first(),
  ).toBeVisible();
  const boardUrl = page.url();
  const projectId = new URL(boardUrl).pathname.split("/").at(-2);
  if (!projectId) throw new Error("Missing project ID in board URL");
  return { boardUrl, projectId };
}

async function createTask(page: Page, title: string) {
  await page.getByTitle("Add task", { exact: true }).first().click();
  await page.getByPlaceholder("Task title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Create Task", exact: true }).click();
  // The modal's title field also matches the text until the dialog closes.
  await expect(
    page.getByPlaceholder("Task title", { exact: true }),
  ).toBeHidden();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
}

async function editTask(page: Page, title: string, updated: string) {
  await page.getByText(title, { exact: true }).click();
  const input = page.getByPlaceholder("Click to add a title", { exact: true });
  // Task data and edit permissions load independently when the detail panel opens.
  await expect(input).toHaveValue(title);
  await expect(input).toBeEditable();
  await input.fill(updated);
  const [saved] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/task/title/") &&
        response.request().method() === "PUT" &&
        response.request().postDataJSON().title === updated,
    ),
    input.press("Enter"),
  ]);
  expect(saved.ok()).toBe(true);
}

async function openConnectedBoard(
  observer: Page,
  boardUrl: string,
  projectId: string,
  initialContent: Locator,
) {
  let latestSocket: WebSocket | undefined;
  let connectedSocket: WebSocket | undefined;
  const socketErrors: string[] = [];
  observer.on("console", (message) => {
    if (message.type() === "error") socketErrors.push(message.text());
    if (message.text() === `websocket open /api/ws/${projectId}`)
      connectedSocket = latestSocket;
  });
  observer.on("websocket", (socket) => {
    if (new URL(socket.url()).pathname !== `/api/ws/${projectId}`) return;
    latestSocket = socket;
    socket.on("socketerror", (error) => socketErrors.push(String(error)));
    socket.on("close", () => {
      if (connectedSocket === socket) connectedSocket = undefined;
    });
  });
  // Playwright's websocket event fires before the handshake succeeds, so have
  // the page report when a socket opens. This also tolerates reconnects.
  await observer.addInitScript(() => {
    window.WebSocket = class extends window.WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        this.addEventListener("open", () =>
          console.debug(`websocket open ${new URL(this.url).pathname}`),
        );
      }
    };
  });
  await observer.goto(boardUrl);
  await expect(initialContent).toBeVisible();

  await expect
    .poll(() => Boolean(connectedSocket), {
      timeout: 45_000,
      message: "The project websocket must open before editing",
    })
    .toBe(true)
    .catch(async (error) => {
      await test.info().attach("websocket-errors", {
        body: JSON.stringify(socketErrors),
        contentType: "application/json",
      });
      throw error;
    });
  if (!connectedSocket) throw new Error("Project websocket disconnected");
  return connectedSocket;
}

test("the board and create shortcut work when custom fields return an object", async ({
  page,
}) => {
  await createWorkspace(page);
  const { projectId } = await createProject(page);
  const fields = `/api/custom-field/project/${projectId}`;
  await page.route(`**${fields}`, (route) => route.fulfill({ json: {} }));
  const brokenFields = page.waitForResponse(
    (response) => new URL(response.url()).pathname === fields,
  );
  await page.reload();
  await brokenFields;
  await expect(
    page.getByTitle("Add task", { exact: true }).first(),
  ).toBeVisible();
  await page.keyboard.press("c");
  const title = "Review the release";
  await page.getByPlaceholder("Task title", { exact: true }).fill(title);
  await page.getByRole("button", { name: /Status.*To Do/ }).click();
  await page.getByRole("option", { name: /In Progress/ }).click();
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === `/api/task/${projectId}`,
  );
  await page.getByRole("button", { name: "Create Task", exact: true }).click();
  const response = await created;
  expect(response.ok()).toBe(true);
  const task = await response.json();
  expect(task.status).toBe("in-progress");
  await expect(
    page.getByPlaceholder("Task title", { exact: true }),
  ).toBeHidden();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

for (const failure of ["before saving", "after saving"]) {
  test(`retrying subtask creation that failed ${failure} keeps one child`, async ({
    page,
  }) => {
    await createWorkspace(page);
    const { boardUrl, projectId } = await createProject(page);
    await createTask(page, "Parent task");
    await page.getByText("Parent task", { exact: true }).click();
    await page.getByRole("button", { name: "Add Sub-tasks" }).click();
    const input = page.getByPlaceholder("Task title", { exact: true });
    const title = "Check release notes";
    await input.fill(title);
    const create = new RegExp(`/api/task/${projectId}$`);
    await page.route(
      create,
      async (route) => {
        if (failure === "before saving") {
          await route.fulfill({
            status: 503,
            json: { message: "Unavailable" },
          });
          return;
        }
        // Let PostgreSQL commit, then drop the response.
        const saved = await route.fetch();
        await expect(saved).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    const submit = page.getByRole("button", {
      name: "Create Task",
      exact: true,
    });
    await submit.click();
    if (failure === "before saving") {
      await expect(
        page.getByText("Unavailable", { exact: true }),
      ).toBeVisible();
    } else {
      await expect(
        page.locator('[data-slot="toast"][data-type="error"]'),
      ).toBeVisible();
    }
    await expect(input).toHaveValue(title);
    const retried = page.waitForResponse(
      (response) =>
        create.test(new URL(response.url()).pathname) &&
        response.request().method() === "POST",
    );
    await submit.click();
    expect((await retried).status()).toBe(
      failure === "before saving" ? 200 : 409,
    );
    await expect(input).toBeHidden();
    await expect(
      page.getByRole("dialog").getByText(title, { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("dialog").getByText(title, { exact: true }),
    ).toBeVisible();
    await page.goto(boardUrl);
    await expect(page.getByText(title, { exact: true })).toHaveCount(1);
  });
}

test("create a project and task, then persist a task edit", async ({
  page,
}) => {
  await createWorkspace(page);
  const { boardUrl } = await createProject(page);
  await createTask(page, "Plan the release");
  await editTask(page, "Plan the release", "Release plan approved");
  await page.reload();
  await expect(
    page.getByPlaceholder("Click to add a title", { exact: true }),
  ).toHaveValue("Release plan approved");
  await page.goto(boardUrl);
  await expect(
    page.getByText("Release plan approved", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Plan the release", { exact: true })).toHaveCount(
    0,
  );
});

test("another workspace member receives task edits in realtime", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const workspaceId = await createWorkspace(page);
  const { boardUrl, projectId } = await createProject(page);
  await createTask(page, "Collaborative task");

  const colleague = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: test.info().project.use.ignoreHTTPSErrors,
    locale: "en-US",
    viewport: { width: 1440, height: 1000 },
  });
  try {
    const email = await signUp(colleague.request);
    const invitation = await post(
      page.request,
      "auth/organization/invite-member",
      {
        organizationId: workspaceId,
        email,
        role: "member",
      },
    );
    await post(colleague.request, "auth/organization/accept-invitation", {
      invitationId: invitation.id,
    });
    await post(colleague.request, "auth/organization/set-active", {
      organizationId: workspaceId,
    });
    const observer = await colleague.newPage();
    const connectedSocket = await openConnectedBoard(
      observer,
      boardUrl,
      projectId,
      observer.getByText("Collaborative task", { exact: true }),
    );

    // Observe the real event as well as the UI, so a refetch cannot hide a broken websocket.
    const update = connectedSocket.waitForEvent(
      "framereceived",
      ({ payload }) => {
        const message = JSON.parse(String(payload));
        return (
          message.type === "TASK_UPDATED" && message.projectId === projectId
        );
      },
    );
    await Promise.all([
      update,
      editTask(page, "Collaborative task", "Updated by my teammate"),
    ]);
    // Keep this page open: no reload, navigation, or focus change to trigger a refetch.
    await expect(
      observer.getByText("Updated by my teammate", { exact: true }),
    ).toBeVisible();
    await expect(
      observer.getByText("Collaborative task", { exact: true }),
    ).toHaveCount(0);
  } finally {
    await colleague.close();
  }
});

test("a calendar due date survives travel, editing and clearing", async ({
  page,
  browser,
  baseURL,
}) => {
  const workspaceId = await seedWorkspace(page.request);
  const { id: projectId } = await post(page.request, "project", {
    workspaceId,
    name: "Travel",
    icon: "Layout",
    slug: "TRV",
  });
  const { id: taskId } = await post(page.request, `task/${projectId}`, {
    title: "Check itinerary",
    status: "to-do",
    priority: "no-priority",
    description: "",
    dueDate: "2027-04-06",
    dueDateTimeZone: "Asia/Bangkok",
  });
  const board = `/dashboard/workspace/${workspaceId}/project/${projectId}/board`;
  const west = await browser.newPage({
    baseURL,
    ignoreHTTPSErrors: test.info().project.use.ignoreHTTPSErrors,
    locale: "en-US",
    timezoneId: "America/Los_Angeles",
    storageState: await page.context().storageState(),
  });
  try {
    await west.goto(board);
    const original = west.getByTitle("Due Apr 6, 2027");
    await expect(original).toHaveAttribute("aria-haspopup", "dialog");
    await original.click();
    const picker = west.getByLabel("Due date", { exact: true });
    await picker.fill("2027-04-13");
    const saved = west.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/task/due-date/${taskId}` &&
        response.request().method() === "PUT",
    );
    await picker.press("Enter");
    expect(await (await saved).json()).toMatchObject({
      dueDate: "2027-04-13T07:00:00.000Z",
      dueDateTimeZone: "America/Los_Angeles",
    });
    await expect(west.getByTitle("Due Apr 13, 2027")).toBeVisible();
    await page.goto(board);
    const edited = page.getByTitle("Due Apr 13, 2027");
    await expect(edited).toHaveAttribute("aria-haspopup", "dialog");
    await edited.click();
    const cleared = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/task/due-date/${taskId}` &&
        response.request().method() === "PUT",
    );
    await page.getByText("Clear date", { exact: true }).click();
    expect(await (await cleared).json()).toMatchObject({
      dueDate: null,
      dueDateTimeZone: null,
    });
    await west.reload();
    await expect(
      west.getByText("Check itinerary", { exact: true }),
    ).toBeVisible();
    await expect(west.getByTitle("Due Apr 13, 2027")).toHaveCount(0);
  } finally {
    await west.close();
  }
});

test("custom field API edits update the open board and task activity", async ({
  baseURL,
  browser,
  page,
}) => {
  const workspaceId = await seedWorkspace(page.request);
  const { id: projectId } = await post(page.request, "project", {
    workspaceId,
    name: "Release planning",
    icon: "Layout",
    slug: "REL",
  });
  const { id: fieldId } = await post(page.request, "custom-field", {
    projectId,
    name: "Review stage",
    type: "dropdown",
    options: ["Draft", "Approved"],
  });
  const { id: taskId } = await post(page.request, `task/${projectId}`, {
    title: "Check release notes",
    status: "to-do",
    priority: "no-priority",
    description: "",
    customFields: [{ fieldId, value: "Draft" }],
  });

  const boardUrl = `/dashboard/workspace/${workspaceId}/project/${projectId}/board`;
  // Keep the detail view open in another tab to catch stale task queries as
  // well as stale cards. Neither tab runs the local save mutation.
  await using detailsContext = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: test.info().project.use.ignoreHTTPSErrors,
    locale: "en-US",
    storageState: await page.context().storageState(),
    timezoneId: "UTC",
    viewport: { width: 1440, height: 1000 },
  });
  const details = await detailsContext.newPage();
  const task = details.getByText("Check release notes", { exact: true });
  await openConnectedBoard(details, boardUrl, projectId, task);
  await task.click();
  const field = details.getByRole("button", {
    name: "Review stage",
    exact: true,
  });
  await expect(field).toContainText("Draft");
  const card = page.locator(`[data-task-id="${taskId}"]`);
  const socket = await openConnectedBoard(
    page,
    boardUrl,
    projectId,
    card.getByText("Draft", { exact: true }),
  );

  async function setValue(value: string) {
    const update = socket.waitForEvent("framereceived", {
      timeout: 15_000,
      predicate: ({ payload }) => {
        const message = JSON.parse(String(payload));
        return (
          message.type === "TASK_CUSTOM_FIELD_UPDATED" &&
          message.projectId === projectId &&
          message.taskId === taskId
        );
      },
    });
    // Share the session cookie, but bypass the app's local mutation and cache.
    const saved = page.request.put("/api/custom-field/value", {
      data: { taskId, fieldId, value },
      headers: apiHeaders(),
    });
    await Promise.all([update, expect(saved).resolves.toBeOK()]);
  }

  await setValue("Approved");
  await expect(card.getByText("Approved", { exact: true })).toBeVisible();
  await expect(card).not.toContainText("Draft");
  await expect(field).toContainText("Approved");

  await setValue("");
  await expect(card).not.toContainText("Approved");
  await expect(card).not.toContainText("Review stage");
  await expect(field).not.toContainText("Approved");
  const changes = details
    .getByRole("region", { name: "Activity", exact: true })
    .locator('[data-slot="timeline-item"]')
    .filter({ hasText: "Review stage" });
  await expect(changes).toHaveText([
    /Task Tester.*Draft.*Approved/,
    /Task Tester.*cleared.*Approved/,
  ]);
});

test("task timer persists across reloads and stops from task details", async ({
  page,
}) => {
  await createWorkspace(page);
  await createProject(page);
  await createTask(page, "Track release work");
  await page.getByText("Track release work", { exact: true }).click();
  const start = page.getByRole("button", { name: "Start timer", exact: true });
  const stop = page.getByRole("button", { name: "Stop timer", exact: true });
  const history = page.getByRole("button", {
    name: "Time tracking",
    exact: true,
  });
  await expect(start).toBeEnabled();
  await history.click();
  await expect(
    page.getByText("No time logged yet.", { exact: true }),
  ).toBeVisible();

  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        /^\/api\/time-entry\/?$/.test(new URL(response.url()).pathname) &&
        response.request().method() === "POST",
    ),
    start.click(),
  ]);
  expect(created.ok()).toBe(true);
  const entry = await created.json();
  expect(entry.endTime).toBeNull();
  await expect(stop).toBeEnabled();
  await expect(page.getByText(/^Running \d+s$/)).toBeVisible();

  await page.reload();
  await expect(stop).toBeEnabled();
  await history.click();
  await expect(page.getByText(/^Running \d+s$/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("timer-running.png") });
  const [updated] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/time-entry/${entry.id}` &&
        response.request().method() === "PUT",
    ),
    stop.click(),
  ]);
  expect(updated.ok()).toBe(true);
  const stopped = await updated.json();
  expect(stopped.endTime).not.toBeNull();
  expect(stopped.duration).toBeGreaterThanOrEqual(0);
  await expect(start).toBeEnabled();
  await expect(stop).toHaveCount(0);

  await page.reload();
  await expect(start).toBeEnabled();
  await history.click();
  await expect(
    page.getByText("Task Tester", { exact: true }).last(),
  ).toBeVisible();
  await expect(page.getByText(/^Running /)).toHaveCount(0);
  const response = await page.request.get(
    `/api/time-entry/task/${entry.taskId}`,
  );
  await expect(response).toBeOK();
  const entries = await response.json();
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    id: entry.id,
    endTime: stopped.endTime,
    duration: stopped.duration,
  });
  await page.screenshot({ path: test.info().outputPath("timer-stopped.png") });
});

test("the dashboard remembers a new workspace even when its slug was taken", async ({
  page,
}) => {
  await signUp(page.request);
  const slug = `team-${randomUUID()}`;
  const original = await post(page.request, "auth/organization/create", {
    name: "Original workspace",
    slug,
  });
  await page.goto(`/dashboard/workspace/${original.id}`);
  await page
    .getByRole("button", { name: "Original workspace", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Add workspace" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByLabel("Workspace Name", { exact: true });
  await expect(input).toBeFocused();
  await input.fill(slug);
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/auth/organization/create" &&
        response.ok(),
    ),
    dialog
      .getByRole("button", { name: "Create Workspace", exact: true })
      .click(),
  ]);
  const created = await response.json();
  expect(created.slug).toMatch(new RegExp(`^${slug}-[a-f0-9]{12}$`));
  const destination = new RegExp(`/workspace/${created.id}(/|$)`);
  await expect(page).toHaveURL(destination);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(destination);
});

test("workspace shortcuts follow the alphabetical switcher order", async ({
  page,
}) => {
  await signUp(page.request);
  const create = (name: string) =>
    post(page.request, "auth/organization/create", {
      name,
      slug: `switch-${randomUUID()}`,
    });
  const zeta = await create("Zeta");
  const alpha = await create("alpha");
  const beta = await create("Beta");
  await post(page.request, "auth/organization/set-active", {
    organizationId: zeta.id,
  });
  await page.goto(`/dashboard/workspace/${zeta.id}`);
  await page.getByRole("button", { name: "Zeta", exact: true }).click();

  const items = page.getByRole("menuitem");
  await expect(items.nth(0)).toHaveText(/^alpha.*1$/);
  await expect(items.nth(1)).toHaveText(/^Beta.*2$/);
  await expect(items.nth(2)).toHaveText(/^Zeta.*3$/);

  await page.keyboard.press("Control+1");
  await expect(page).toHaveURL(new RegExp(`/workspace/${alpha.id}(/|$)`));
  await expect(page.getByRole("menu", { includeHidden: true })).toHaveCount(0);
  await page.getByRole("button", { name: "alpha", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /^Beta/ })).toBeEnabled();
  await page.keyboard.press("Meta+2");
  await expect(page).toHaveURL(new RegExp(`/workspace/${beta.id}(/|$)`));
});
