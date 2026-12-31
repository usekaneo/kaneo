import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

export const WORKSPACE_NAME = "Dunder Mifflin";

const labels = {
  urgent: { id: "lbl-1", name: "urgent", color: "#ef4444" },
  sales: { id: "lbl-2", name: "sales", color: "#6366f1" },
  hr: { id: "lbl-3", name: "hr", color: "#10b981" },
  bears: { id: "lbl-4", name: "bears", color: "#f59e0b" },
  cinema: { id: "lbl-5", name: "cinema", color: "#8b5cf6" },
};

export const MOCK_WORKSPACE_LABELS = Object.values(labels);

export const MOCK_USERS = {
  members: [
    { userId: "u-1", user: { name: "Michael Scott", image: null } },
    { userId: "u-2", user: { name: "Dwight Schrute", image: null } },
    { userId: "u-3", user: { name: "Jim Halpert", image: null } },
    { userId: "u-4", user: { name: "Pam Beesly", image: null } },
  ],
};

// The person signed in to the preview: Home, Inbox and My tasks are theirs.
export const CURRENT_USER = { id: "u-3", name: "Jim Halpert" };

function dateOffset(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toISOString();
}

export function buildColumns(tasks: Task[]) {
  return [
    { id: "to-do", name: "To Do", isFinal: false },
    { id: "in-progress", name: "In Progress", isFinal: false },
    { id: "in-review", name: "In Review", isFinal: false },
    { id: "done", name: "Done", isFinal: true },
  ].map((column) => ({
    ...column,
    tasks: tasks.filter((task) => task.status === column.id),
  }));
}

// Project 1: Scranton Branch
const SCR_ID = "p-1";

const scrTasks: Task[] = [
  {
    id: "t-101",
    number: 1,
    title: "Plan Dundie Awards ceremony",
    description:
      "Book Chili's, prepare trophies, write acceptance speech (just in case), and arrange the PowerPoint slideshow.",
    priority: "high",
    status: "in-progress",
    startDate: dateOffset(-3),
    dueDate: dateOffset(2),
    userId: "u-1",
    projectId: SCR_ID,
    assigneeName: "Michael Scott",
    labels: [labels.hr],
  },
  {
    id: "t-102",
    number: 2,
    title: "Negotiate new paper contract with Prince Family Paper",
    description:
      "Undercut their pricing while maintaining a friendly relationship. Do not mention the secret intel.",
    priority: "medium",
    status: "in-progress",
    startDate: dateOffset(1),
    dueDate: dateOffset(5),
    userId: "u-3",
    projectId: SCR_ID,
    assigneeName: "Jim Halpert",
    labels: [labels.sales],
  },
  {
    id: "t-103",
    number: 3,
    title: "Organize Pretzel Day logistics",
    description:
      "Coordinate with the pretzel vendor, manage the queue system, and prevent stampedes near the reception desk.",
    priority: "urgent",
    status: "to-do",
    startDate: dateOffset(-4),
    dueDate: dateOffset(-1),
    userId: "u-4",
    projectId: SCR_ID,
    assigneeName: "Pam Beesly",
    labels: [labels.urgent],
  },
  {
    id: "t-104",
    number: 4,
    title: "Update fire safety training video",
    description:
      "The current video references a fax machine nobody uses anymore. Replace fire extinguisher scene. Do NOT involve Kevin.",
    priority: "low",
    status: "to-do",
    startDate: dateOffset(7),
    dueDate: dateOffset(14),
    userId: "u-2",
    projectId: SCR_ID,
    assigneeName: "Dwight Schrute",
    labels: [],
  },
  {
    id: "t-108",
    number: 8,
    title: "Put Dwight's stapler in Jell-O",
    description:
      "Third time this quarter. Use the lime flavor so he can still identify it.",
    priority: "low",
    status: "to-do",
    startDate: dateOffset(-4),
    dueDate: dateOffset(-2),
    userId: "u-3",
    projectId: SCR_ID,
    assigneeName: "Jim Halpert",
    labels: [],
  },
  {
    id: "t-105",
    number: 5,
    title: "Review Dwight's beet farm expense report",
    description:
      "He's submitted $400 in 'office-related beet research'. Finance needs a sign-off before the quarter closes.",
    priority: "high",
    status: "in-review",
    startDate: dateOffset(-1),
    dueDate: dateOffset(3),
    userId: "u-3",
    projectId: SCR_ID,
    assigneeName: "Jim Halpert",
    labels: [labels.bears],
  },
  {
    id: "t-106",
    number: 6,
    title: "Complete CPR recertification",
    description:
      "Annual requirement. Staple has agreed to leave the mannequin face intact this time.",
    priority: "medium",
    status: "done",
    startDate: dateOffset(18),
    dueDate: null,
    userId: "u-4",
    projectId: SCR_ID,
    assigneeName: "Pam Beesly",
    labels: [labels.hr],
  },
  {
    id: "t-107",
    number: 7,
    title: "Migrate contact database off the index cards",
    description:
      "Dwight insists the card system is more secure. It isn't. Move everything to Salesforce.",
    priority: "medium",
    status: "done",
    startDate: dateOffset(23),
    dueDate: null,
    userId: "u-2",
    projectId: SCR_ID,
    assigneeName: "Dwight Schrute",
    labels: [labels.sales],
  },
];

const scranton: ProjectWithTasks = {
  id: SCR_ID,
  name: "Scranton Branch",
  slug: "SCR",
  icon: "Building2",
  columns: buildColumns(scrTasks),
};

// Project 2: Threat Level Midnight
const TLM_ID = "p-2";

const tlmTasks: Task[] = [
  {
    id: "t-201",
    number: 1,
    title: "Edit the casino heist sequence",
    description:
      "Michael Scarn's dialogue in act 2 needs tightening. The line 'Threat Level Midnight' should land harder.",
    priority: "high",
    status: "in-progress",
    startDate: dateOffset(2),
    dueDate: dateOffset(7),
    userId: "u-1",
    projectId: TLM_ID,
    assigneeName: "Michael Scott",
    labels: [labels.cinema],
  },
  {
    id: "t-202",
    number: 2,
    title: "Rewrite the love interest subplot",
    description:
      "Catherine Zeta-Jones was unavailable. Recasting with Carol from the realtor office. Update all related scenes.",
    priority: "high",
    status: "to-do",
    startDate: dateOffset(5),
    dueDate: dateOffset(10),
    userId: "u-4",
    projectId: TLM_ID,
    assigneeName: "Pam Beesly",
    labels: [labels.cinema],
  },
  {
    id: "t-203",
    number: 3,
    title: "Review Golden Face's villain monologue",
    description:
      "Dwight's delivery is technically correct but lacks menace. Consider additional coaching.",
    priority: "urgent",
    status: "in-review",
    startDate: dateOffset(-2),
    dueDate: dateOffset(1),
    userId: "u-3",
    projectId: TLM_ID,
    assigneeName: "Jim Halpert",
    labels: [labels.bears, labels.cinema],
  },
  {
    id: "t-204",
    number: 4,
    title: "Source ice hockey rink for final showdown",
    description:
      "The Scranton rink has agreed to a half-day rental. Confirm insurance waiver and bring spare zamboni driver.",
    priority: "medium",
    status: "to-do",
    startDate: dateOffset(15),
    dueDate: dateOffset(21),
    userId: null,
    projectId: TLM_ID,
    labels: [],
  },
  {
    id: "t-205",
    number: 5,
    title: "Score the opening title sequence",
    description:
      "Kevin has offered to handle the music. Nobody else applied. Finalize the saxophone arrangement.",
    priority: "medium",
    status: "done",
    startDate: dateOffset(25),
    dueDate: null,
    userId: "u-3",
    projectId: TLM_ID,
    assigneeName: "Jim Halpert",
    labels: [labels.cinema],
  },
];

const threatLevelMidnight: ProjectWithTasks = {
  id: TLM_ID,
  name: "Threat Level Midnight",
  slug: "TLM",
  icon: "Video",
  columns: buildColumns(tlmTasks),
};

export const MOCK_PROJECTS: ProjectWithTasks[] = [
  scranton,
  threatLevelMidnight,
];

export type PreviewTaskDetails = {
  checklist: { id: string; title: string; completed: boolean }[];
  fields: {
    id: string;
    name: string;
    value: string;
    type: "text" | "number";
  }[];
};

// Local sample values for the app's checklist and project custom-field features.
export const MOCK_TASK_DETAILS: Record<string, PreviewTaskDetails> = {
  "t-101": {
    checklist: [
      { id: "venue", title: "Book Chili’s for the ceremony", completed: true },
      { id: "trophies", title: "Order the Dundie trophies", completed: true },
      { id: "slides", title: "Finish the awards slideshow", completed: false },
      { id: "speech", title: "Rehearse the opening speech", completed: false },
    ],
    fields: [
      { id: "budget", name: "Budget ($)", value: "500", type: "number" },
      { id: "venue", name: "Venue", value: "Chili’s, Scranton", type: "text" },
    ],
  },
  "t-103": {
    checklist: [
      { id: "vendor", title: "Confirm the pretzel vendor", completed: true },
      { id: "queue", title: "Set up the queue at reception", completed: false },
      {
        id: "toppings",
        title: "Collect everyone’s topping requests",
        completed: false,
      },
    ],
    fields: [
      { id: "budget", name: "Budget ($)", value: "180", type: "number" },
      {
        id: "vendor",
        name: "Vendor",
        value: "Scranton Pretzel Co.",
        type: "text",
      },
    ],
  },
  "t-201": {
    checklist: [
      { id: "cut", title: "Assemble the rough cut", completed: true },
      { id: "sound", title: "Mix the casino soundtrack", completed: false },
      { id: "review", title: "Review with Michael", completed: false },
    ],
    fields: [
      { id: "scene", name: "Scene", value: "Casino heist", type: "text" },
      { id: "runtime", name: "Runtime (minutes)", value: "8", type: "number" },
    ],
  },
};
