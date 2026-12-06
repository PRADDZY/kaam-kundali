import { describe, expect, it } from "vitest";
import {
  applySuggestions,
  createDraft,
  editProject,
  groupPhoto,
  isReviewable,
  makeProject,
  markApproved,
  splitProject,
  updatePhoto,
  type DraftPhoto,
} from "./draft";

const photo: DraftPhoto = {
  id: "photo",
  name: "photo.jpg",
  sha256: "hash",
  preview: "data:image/jpeg;base64,AAAA",
  private: false,
};

function reviewedDraft() {
  const project = {
    ...makeProject("approved-project"),
    title: "Kitchen pipework",
    description: "Pipework under a sink",
    role: "assisted" as const,
    canShare: true,
  };
  const draft = groupPhoto(
    { ...createDraft(), photos: [photo], projects: [project] },
    photo.id,
    project.id,
  );
  return markApproved(
    editProject(draft, project.id, { publicIds: [photo.id] }),
    project.id,
  );
}

describe("draft approvals and suggestions", () => {
  it("invalidates approval after an approved project changes", () => {
    const reviewed = reviewedDraft();
    expect(reviewed.projects[0].approved).toBe(true);
    const edited = editProject(reviewed, "approved-project", {
      title: "New title",
    });
    expect(edited.projects[0].approved).toBe(false);
  });

  it("preserves adjustments when model analysis arrives for an older revision", () => {
    const reviewed = reviewedDraft();
    const result = applySuggestions(reviewed, reviewed.revision - 1, []);
    expect(result).toBe(reviewed);
  });

  it("leaves private photos out of suggested projects", () => {
    const draft = { ...createDraft(), photos: [{ ...photo, private: true }] };
    const result = applySuggestions(draft, draft.revision, [
      {
        id: photo.id,
        title: "Pipework",
        caption: "A visible pipe",
        category: "plumbing",
        tags: [],
        groupId: "suggested",
        disposition: "group",
      },
    ]);
    expect(result.projects).toEqual([]);
  });
});

describe("comparison review", () => {
  function withPair(duplicate = false) {
    const draft = reviewedDraft();
    const id = draft.projects[0].id;
    const paired = groupPhoto(
      {
        ...draft,
        photos: [
          ...draft.photos,
          { ...photo, id: "after", sha256: duplicate ? photo.sha256 : "next" },
          { ...photo, id: "unrelated", sha256: "unrelated" },
        ],
      },
      "after",
      id,
    );
    return {
      id,
      draft: markApproved(
        editProject(
          editProject(paired, id, {
            publicIds: [photo.id, "after"],
            before: photo.id,
            after: "after",
          }),
          id,
          { confirmedPair: true },
        ),
        id,
      ),
    };
  }

  it.each(["deselect", "private", "remove", "move", "split"] as const)(
    "clears both sides when an existing comparison member leaves through %s",
    (action) => {
      const { id, draft } = withPair();
      const edited =
        action === "deselect"
          ? editProject(draft, id, { publicIds: [photo.id] })
          : action === "move"
            ? groupPhoto(draft, "after", null)
            : action === "split"
              ? splitProject(draft, ["after"])
              : updatePhoto(draft, "after", action);
      const project = edited.projects.find((item) => item.id === id)!;
      expect(project).toMatchObject({
        before: "",
        after: "",
        confirmedPair: false,
        approved: false,
      });
      expect(isReviewable(project, edited.photos)).toBe(true);
    },
  );

  it("keeps a confirmed pair when public photos are reordered", () => {
    const { id, draft } = withPair();
    expect(
      editProject(draft, id, { publicIds: ["after", photo.id] }).projects[0],
    ).toMatchObject({ before: photo.id, after: "after", confirmedPair: true });
  });

  it("rejects different local IDs for the same original photo", () => {
    const { draft } = withPair(true);
    expect(draft.projects[0].approved).toBe(false);
  });

  it("keeps a deliberate incomplete pair visible and can remove it", () => {
    const { id, draft } = withPair();
    const partial = editProject(draft, id, { after: "" });
    expect(partial.projects[0]).toMatchObject({
      before: photo.id,
      after: "",
      confirmedPair: false,
    });
    expect(isReviewable(partial.projects[0], draft.photos)).toBe(false);
    const cleared = editProject(partial, id, { before: "", after: "" });
    expect(isReviewable(cleared.projects[0], draft.photos)).toBe(true);
  });
});

describe("group suggestion corrections", () => {
  const suggestions = [
    {
      id: photo.id,
      title: "Pipework",
      caption: "A visible pipe",
      category: "plumbing" as const,
      tags: ["pipework", "cabinets"],
      groupId: "proposed",
      disposition: "group" as const,
    },
    {
      id: "sink",
      title: "Sink",
      caption: "A visible sink",
      category: "plumbing" as const,
      tags: ["pipework", "sink"],
      groupId: "proposed",
      disposition: "group" as const,
    },
  ];

  it("aggregates only distinct eligible tags from the group", () => {
    const draft = {
      ...createDraft(),
      photos: [photo, { ...photo, id: "sink", sha256: "sink" }],
    };
    const next = applySuggestions(draft, draft.revision, suggestions);
    expect(next.projects[0].tags).toEqual(["pipework", "sink"]);
  });

  it("preserves manual placement and edited prose in later suggestions", () => {
    const initial = { ...createDraft(), photos: [photo] };
    const suggested = applySuggestions(initial, initial.revision, suggestions);
    const id = suggested.projects[0].id;
    const edited = editProject(suggested, id, {
      description: "I fitted a pipe.",
    });
    const moved = groupPhoto(edited, photo.id, null);
    const next = applySuggestions(moved, moved.revision, suggestions);
    expect(next.projects).toEqual(moved.projects);
    expect(next.projects[0].description).toBe("I fitted a pipe.");
  });
});
