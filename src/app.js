const FILTERS = [
  "All",
  "P0",
  "P1",
  "P2",
  "Camera",
  "Battery",
  "Connectivity",
  "Foldable UX",
  "UI",
  "Performance",
];

const OWNER_BY_AREA = {
  Camera: "Camera QA",
  Battery: "Power QA",
  Connectivity: "Connectivity QA",
  "Foldable UX": "Foldable UX QA",
  Performance: "Performance QA",
  UI: "UX QA",
};

const CRITICAL_AREAS = new Set(["Camera", "Battery", "Connectivity", "Foldable UX"]);

const state = {
  issues: [],
  triaged: [],
  filter: "All",
  loading: true,
};

const elements = {
  filterBar: document.getElementById("filter-bar"),
  issueBoard: document.getElementById("issue-board"),
  errorPanel: document.getElementById("error-panel"),
  summaryP0: document.getElementById("summary-p0"),
  summaryP1: document.getElementById("summary-p1"),
  summaryP2: document.getElementById("summary-p2"),
  summaryReview: document.getElementById("summary-review"),
};

function classifyLocally(issue) {
  const area = issue.area || "";
  const severity = issue.severity || "";
  const impactScope = issue.impactScope || "";
  const reproRate = Number(issue.reproRate || 0);

  let priority = "P2";
  const reasons = [];

  const p0BySeverity = severity === "High" && (impactScope === "System" || impactScope === "Multi-device");
  const p0ByRepro = reproRate >= 70 && CRITICAL_AREAS.has(area);

  if (p0BySeverity || p0ByRepro) {
    priority = "P0";
    if (p0BySeverity) {
      reasons.push("High severity with system or multi-device impact");
    }
    if (p0ByRepro) {
      reasons.push("High repro rate on a critical area");
    }
  } else if (severity === "Medium" || reproRate >= 40 || impactScope === "App-wide") {
    priority = "P1";
    if (severity === "Medium") {
      reasons.push("Medium severity");
    }
    if (reproRate >= 40) {
      reasons.push("Repro rate is at least 40%");
    }
    if (impactScope === "App-wide") {
      reasons.push("App-wide impact");
    }
  } else {
    reasons.push("Does not meet P0 or P1 criteria");
  }

  const requiredTests = ["Smoke"];
  if (priority === "P0" || priority === "P1") {
    requiredTests.push("Regression");
  }
  if (impactScope === "Multi-device") {
    requiredTests.push("Device Matrix");
  }
  if (area === "Camera") {
    requiredTests.push("Camera Smoke");
  }
  if (area === "Battery") {
    requiredTests.push("Battery Drain");
  }
  if (area === "Connectivity") {
    requiredTests.push("Reconnect");
  }
  if (area === "Foldable UX") {
    requiredTests.push("Foldable Layout");
  }

  const uniqueTests = [...new Set(requiredTests)];
  const ownerReview = priority === "P0" || (priority === "P1" && CRITICAL_AREAS.has(area));
  const owner = OWNER_BY_AREA[area] || "";

  return {
    id: issue.id,
    priority,
    requiredTests: uniqueTests,
    ownerReview,
    owner,
    reasons,
  };
}

async function triageIssue(issue) {
  try {
    const res = await fetch("/api/triage", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(issue),
    });

    if (!res.ok) {
      throw new Error("Triage request failed with status " + res.status);
    }

    const body = await res.json();
    return {
      id: issue.id,
      priority: body.priority || "P2",
      requiredTests: Array.isArray(body.requiredTests) ? body.requiredTests : ["Smoke"],
      ownerReview: Boolean(body.ownerReview),
      owner: body.owner || "",
      reasons: Array.isArray(body.reasons) ? body.reasons : [],
      source: "api",
    };
  } catch (error) {
    console.warn("[triage] falling back to local classification for", issue.id, error);
    const fallback = classifyLocally(issue);
    return {
      ...fallback,
      source: "local",
    };
  }
}

function setError(message) {
  elements.errorPanel.textContent = message || "";
}

function buildFilterBar() {
  elements.filterBar.textContent = "";

  FILTERS.forEach((filter) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-pill";
    button.dataset.filter = filter;
    button.textContent = filter;
    button.addEventListener("click", () => {
      state.filter = filter;
      render();
    });
    elements.filterBar.appendChild(button);
  });
}

function matchesFilter(issue) {
  if (state.filter === "All") {
    return true;
  }
  if (state.filter === "P0" || state.filter === "P1" || state.filter === "P2") {
    return issue.priority === state.filter;
  }
  return issue.area === state.filter;
}

function updateSummary() {
  const counts = {
    P0: 0,
    P1: 0,
    P2: 0,
    review: 0,
  };

  state.triaged.forEach((issue) => {
    if (counts[issue.priority] !== undefined) {
      counts[issue.priority] += 1;
    }
    if (issue.ownerReview) {
      counts.review += 1;
    }
  });

  elements.summaryP0.textContent = String(counts.P0);
  elements.summaryP1.textContent = String(counts.P1);
  elements.summaryP2.textContent = String(counts.P2);
  elements.summaryReview.textContent = String(counts.review);
}

function createChip(label, value, tone = "") {
  const chip = document.createElement("span");
  chip.className = ["chip", tone].filter(Boolean).join(" ");
  chip.textContent = `${label}: ${value}`;
  return chip;
}

function createList(title, items) {
  const wrapper = document.createElement("div");
  wrapper.className = "detail-block";

  const heading = document.createElement("h3");
  heading.textContent = title;
  wrapper.appendChild(heading);

  const list = document.createElement("ul");
  list.className = "detail-list";

  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    list.appendChild(li);
  });

  wrapper.appendChild(list);
  return wrapper;
}

function renderIssueCard(issue) {
  const card = document.createElement("article");
  card.className = `issue-card ${issue.priority === "P0" ? "card-p0" : ""}`;
  card.dataset.priority = issue.priority;
  card.dataset.area = issue.area || "";

  const head = document.createElement("div");
  head.className = "card-head";

  const titleBlock = document.createElement("div");
  titleBlock.className = "title-block";

  const title = document.createElement("h3");
  title.textContent = issue.title;

  const meta = document.createElement("p");
  meta.className = "meta";
  meta.textContent = `${issue.id} • ${issue.device}`;

  titleBlock.appendChild(title);
  titleBlock.appendChild(meta);

  const priority = document.createElement("span");
  priority.className = `priority-badge priority-${issue.priority.toLowerCase()}`;
  priority.textContent = issue.priority;

  head.appendChild(titleBlock);
  head.appendChild(priority);

  const chips = document.createElement("div");
  chips.className = "chip-row";
  chips.appendChild(createChip("Area", issue.area));
  chips.appendChild(createChip("Severity", issue.severity));
  chips.appendChild(createChip("Repro", `${issue.reproRate}%`));
  chips.appendChild(createChip("Impact", issue.impactScope));

  const reviewRow = document.createElement("div");
  reviewRow.className = "review-row";
  const reviewState = document.createElement("span");
  reviewState.className = issue.ownerReview ? "review-flag review-flag-on" : "review-flag";
  reviewState.textContent = issue.ownerReview ? "Owner review required" : "No owner review";
  reviewRow.appendChild(reviewState);

  const owner = document.createElement("span");
  owner.className = "owner-name";
  owner.textContent = issue.owner ? `Owner: ${issue.owner}` : "Owner: unassigned";
  reviewRow.appendChild(owner);

  const reasonItems = issue.reasons && issue.reasons.length > 0
    ? issue.reasons
    : ["Server triage result applied"];

  const sourceNote = document.createElement("p");
  sourceNote.className = "source-note";
  sourceNote.textContent = issue.source === "api"
    ? "Triage result loaded from /api/triage."
    : "Triage result computed locally as a fallback.";

  card.appendChild(head);
  card.appendChild(chips);
  card.appendChild(reviewRow);
  card.appendChild(createList("Required tests", issue.requiredTests));
  card.appendChild(createList("Triage reasons", reasonItems));
  card.appendChild(sourceNote);

  return card;
}

function renderBoard() {
  const visible = state.triaged.filter(matchesFilter);
  elements.issueBoard.textContent = "";

  if (state.loading) {
    const placeholder = document.createElement("p");
    placeholder.className = "placeholder";
    placeholder.textContent = "Loading issues...";
    elements.issueBoard.appendChild(placeholder);
    return;
  }

  if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";

    const heading = document.createElement("h3");
    heading.textContent = "No issues match this filter.";
    const message = document.createElement("p");
    message.textContent = "Try switching back to All or choose another priority/area.";

    empty.appendChild(heading);
    empty.appendChild(message);
    elements.issueBoard.appendChild(empty);
    return;
  }

  visible.forEach((issue) => {
    elements.issueBoard.appendChild(renderIssueCard(issue));
  });
}

function updateFilterButtons() {
  const buttons = elements.filterBar.querySelectorAll("button");
  buttons.forEach((button) => {
    const active = button.dataset.filter === state.filter;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function render() {
  updateFilterButtons();
  updateSummary();
  renderBoard();
}

async function loadIssues() {
  state.loading = true;
  render();
  setError("");

  try {
    const res = await fetch("/api/issues");
    if (!res.ok) {
      throw new Error("Failed to load issues: " + res.status);
    }

    const issues = await res.json();
    state.issues = Array.isArray(issues) ? issues : [];
    state.triaged = await Promise.all(state.issues.map((issue) => triageIssue(issue)));
    state.loading = false;
    render();
  } catch (error) {
    console.error(error);
    state.issues = [];
    state.triaged = [];
    state.loading = false;
    setError("Unable to load issues from /api/issues. Check the server connection and try again.");
    render();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  buildFilterBar();
  render();
  loadIssues();
});
