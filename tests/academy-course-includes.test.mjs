import assert from "node:assert/strict";
import test from "node:test";

test("download count includes published lesson attachments and downloadable lessons with files", async (t) => {
  const { d1Fixture } = await import("./support/academy-d1-fixture.mjs");
  const { raw, core } = await d1Fixture(t);
  raw.exec(`
    INSERT INTO lessons(id,course_id,title,kind,sequence,status,file_key)
      VALUES ('handout','course','Handout','download',2,'published','private/handout.pdf'),
             ('draft','course','Draft','download',3,'draft','private/draft.pdf'),
             ('empty','course','Empty','download',4,'published',NULL);
    INSERT INTO lesson_resources(id,lesson_id,title,file_key,content_type)
      VALUES ('notes','lesson','Notes','private/notes.pdf','application/pdf'),
             ('draft-notes','draft','Draft notes','private/draft-notes.pdf','application/pdf');
  `);
  const detail = await core.getD1PublishedCourse("course", "id");
  assert.equal(detail.downloadCount, 2);
  assert.doesNotMatch(JSON.stringify(detail), /private\//);
});
