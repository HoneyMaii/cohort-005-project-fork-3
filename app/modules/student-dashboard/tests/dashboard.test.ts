import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { saveNote } from "~/lib/notes.server";
import { createStudentDashboard } from "../index.server";

const NOW = new Date(2026, 9, 6, 12, 0, 0);

function minutesAfterNow(minutes: number) {
  return new Date(NOW.getTime() + minutes * 60_000);
}

let db: TestDb;
let dashboard: ReturnType<typeof createStudentDashboard>;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  dashboard = createStudentDashboard(db);
});

// ─── Fixtures ───

function addCourse(slug: string, title = "Another Course") {
  return db
    .insert(schema.courses)
    .values({
      title,
      slug,
      description: "A course",
      salesCopy: base.course.salesCopy,
      instructorId: base.instructor.id,
      categoryId: base.category.id,
      status: schema.CourseStatus.Published,
    })
    .returning()
    .get();
}

function addModule(courseId: number, position = 1) {
  return db
    .insert(schema.modules)
    .values({ courseId, title: `Module ${position}`, position })
    .returning()
    .get();
}

function addLesson(moduleId: number, position: number) {
  return db
    .insert(schema.lessons)
    .values({ moduleId, title: `Lesson ${position}`, position })
    .returning()
    .get();
}

function enroll(
  userId: number,
  courseId: number,
  completedAt: string | null = null
) {
  return db
    .insert(schema.enrollments)
    .values({ userId, courseId, completedAt })
    .returning()
    .get();
}

function markComplete(userId: number, lessonId: number) {
  db.insert(schema.lessonProgress)
    .values({
      userId,
      lessonId,
      status: schema.LessonProgressStatus.Completed,
    })
    .run();
}

function markInProgress(userId: number, lessonId: number) {
  db.insert(schema.lessonProgress)
    .values({
      userId,
      lessonId,
      status: schema.LessonProgressStatus.InProgress,
    })
    .run();
}

let courseCounter = 0;
function courseWithLessons(lessonCount: number) {
  courseCounter += 1;
  const course = addCourse(`course-${courseCounter}`);
  const module = addModule(course.id);
  const lessons = Array.from({ length: lessonCount }, (_, i) =>
    addLesson(module.id, i + 1)
  );
  return { course, lessons };
}

// ─── Tests ───

describe("getDashboard", () => {
  it("returns empty sections for a Student with no Enrollments", () => {
    expect(dashboard.getDashboard(base.user.id)).toEqual({
      inProgressCourses: [],
      completedCourses: [],
      recentNotes: [],
    });
  });

  it("splits Enrollments into in-progress and completed by completedAt", () => {
    const active = courseWithLessons(1).course;
    const done = courseWithLessons(1).course;
    enroll(base.user.id, active.id);
    enroll(base.user.id, done.id, NOW.toISOString());

    const result = dashboard.getDashboard(base.user.id);

    expect(result.inProgressCourses.map((c) => c.courseId)).toEqual([
      active.id,
    ]);
    expect(result.completedCourses.map((c) => c.courseId)).toEqual([done.id]);
  });

  it("computes completed lesson count, total and percentage progress", () => {
    const { course, lessons } = courseWithLessons(4);
    enroll(base.user.id, course.id);
    markComplete(base.user.id, lessons[0].id);
    markComplete(base.user.id, lessons[1].id);
    markInProgress(base.user.id, lessons[2].id);

    const [card] = dashboard.getDashboard(base.user.id).inProgressCourses;

    expect(card).toMatchObject({
      courseId: course.id,
      completedLessons: 2,
      totalLessons: 4,
      progress: 50,
    });
  });

  it("reports zero progress for a course with no lessons", () => {
    const course = addCourse("empty-course");
    enroll(base.user.id, course.id);

    const [card] = dashboard.getDashboard(base.user.id).inProgressCourses;

    expect(card).toMatchObject({
      completedLessons: 0,
      totalLessons: 0,
      progress: 0,
      nextLessonId: null,
    });
  });

  it("counts lessons from every module of a course, and nothing else", () => {
    const target = addCourse("multi-module-course");
    const moduleA = addModule(target.id, 1);
    const moduleB = addModule(target.id, 2);
    const lessonA = addLesson(moduleA.id, 1);
    const lessonB = addLesson(moduleB.id, 1);
    courseWithLessons(1); // an unrelated course's lesson
    enroll(base.user.id, target.id);
    markComplete(base.user.id, lessonA.id);

    const [card] = dashboard.getDashboard(base.user.id).inProgressCourses;

    expect(card).toMatchObject({
      courseId: target.id,
      totalLessons: 2,
      completedLessons: 1,
    });
    expect([lessonA.id, lessonB.id]).toContain(card.nextLessonId);
  });

  it("keeps a course with no modules at zero lessons even when other courses have lessons", () => {
    const empty = addCourse("empty-course-with-others");
    courseWithLessons(1);
    enroll(base.user.id, empty.id);

    const [card] = dashboard.getDashboard(base.user.id).inProgressCourses;

    expect(card).toMatchObject({
      totalLessons: 0,
      completedLessons: 0,
      progress: 0,
    });
  });

  it("does not count completed lessons from other courses", () => {
    const target = courseWithLessons(2);
    const other = courseWithLessons(1);
    enroll(base.user.id, target.course.id);
    enroll(base.user.id, other.course.id);
    markComplete(base.user.id, target.lessons[0].id);
    markComplete(base.user.id, target.lessons[1].id);
    markComplete(base.user.id, other.lessons[0].id);

    const targetCard = dashboard
      .getDashboard(base.user.id)
      .inProgressCourses.find((c) => c.courseId === target.course.id);

    expect(targetCard).toMatchObject({
      completedLessons: 2,
      totalLessons: 2,
      progress: 100,
    });
  });

  it("reports zero completed lessons for an empty course even when progress exists elsewhere", () => {
    const other = courseWithLessons(1);
    const empty = addCourse("empty-course-progress");
    enroll(base.user.id, other.course.id);
    enroll(base.user.id, empty.id);
    markComplete(base.user.id, other.lessons[0].id);

    const emptyCard = dashboard
      .getDashboard(base.user.id)
      .inProgressCourses.find((c) => c.courseId === empty.id);

    expect(emptyCard).toMatchObject({
      completedLessons: 0,
      totalLessons: 0,
      progress: 0,
    });
  });

  it("points nextLessonId at the first lesson that is not completed", () => {
    const { course, lessons } = courseWithLessons(3);
    enroll(base.user.id, course.id);
    markComplete(base.user.id, lessons[0].id);
    markInProgress(base.user.id, lessons[1].id);

    const [card] = dashboard.getDashboard(base.user.id).inProgressCourses;

    expect(card.nextLessonId).toBe(lessons[1].id);
  });

  it("gives null nextLessonId when every lesson is completed", () => {
    const { course, lessons } = courseWithLessons(2);
    enroll(base.user.id, course.id);
    markComplete(base.user.id, lessons[0].id);
    markComplete(base.user.id, lessons[1].id);

    const [card] = dashboard.getDashboard(base.user.id).inProgressCourses;

    expect(card.nextLessonId).toBeNull();
  });

  describe("recent Notes", () => {
    it("lists the Student's most recently edited Notes first, with their Lesson and Course", () => {
      const { course, lessons } = courseWithLessons(2);
      saveNote(db, base.user.id, lessons[0].id, "First thought", NOW);
      saveNote(
        db,
        base.user.id,
        lessons[1].id,
        "Second thought",
        minutesAfterNow(5)
      );

      expect(dashboard.getDashboard(base.user.id).recentNotes).toMatchObject([
        {
          body: "Second thought",
          lessonId: lessons[1].id,
          lessonTitle: "Lesson 2",
          courseTitle: course.title,
          courseSlug: course.slug,
        },
        {
          body: "First thought",
          lessonId: lessons[0].id,
          lessonTitle: "Lesson 1",
        },
      ]);
    });

    it("caps the Notes at the three most recently edited", () => {
      const { lessons } = courseWithLessons(4);
      for (const [index, lesson] of lessons.entries()) {
        saveNote(
          db,
          base.user.id,
          lesson.id,
          `Note ${index + 1}`,
          minutesAfterNow(index)
        );
      }

      const notes = dashboard.getDashboard(base.user.id).recentNotes;

      expect(notes).toHaveLength(3);
      expect(notes.map((n) => n.body)).toEqual(["Note 4", "Note 3", "Note 2"]);
    });

    it("shows no Notes when the Student has written none", () => {
      courseWithLessons(1);

      expect(dashboard.getDashboard(base.user.id).recentNotes).toEqual([]);
    });
  });
});
