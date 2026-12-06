import { describe, expect, it } from "vitest";
import {
  applySuggestions,
  editProject,
  emptyDraft,
  groupPhoto,
  makeProject,
  markApproved,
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
    { ...emptyDraft, photos: [photo], projects: [project] },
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
    const draft = { ...emptyDraft, photos: [{ ...photo, private: true }] };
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
