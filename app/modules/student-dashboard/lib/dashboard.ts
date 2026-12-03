import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { and, eq, or, sql } from "drizzle-orm";
import {
  courses,
  enrollments,
  lessons,
  lessonProgress,
  modules,
  LessonProgressStatus,
} from "~/db/schema";
import { listNotes } from "~/lib/notes.server";

export type Db = BetterSQLite3Database<typeof schema>;

/** One of the Student's Enrollments, with its progress worked out. */
export type DashboardCourse = {
  enrollmentId: number;
  courseId: number;
  enrolledAt: string;
  completedAt: string | null;
  courseTitle: string;
  courseSlug: string;
  courseDescription: string;
  coverImageUrl: string | null;
  progress: number;
  completedLessons: number;
  totalLessons: number;
  nextLessonId: number | null;
  isCompleted: boolean;
};

/** A recent Note the Student wrote, with the Lesson and Course it belongs to. */
export type DashboardNote = {
  id: number;
  body: string;
  updatedAt: string;
  lessonId: number;
  lessonTitle: string;
  courseTitle: string;
  courseSlug: string;
};

export type StudentDashboard = {
  inProgressCourses: DashboardCourse[];
  completedCourses: DashboardCourse[];
  recentNotes: DashboardNote[];
};

/** How many of the Student's most recently edited Notes the Dashboard shows. */
const RECENT_NOTES_LIMIT = 3;

export function getDashboard(db: Db, studentId: number): StudentDashboard {
  const withProgress = getEnrolledCourses(db, studentId).map((enrollment) =>
    toDashboardCourse(db, studentId, enrollment)
  );

  return {
    inProgressCourses: withProgress.filter((course) => !course.isCompleted),
    completedCourses: withProgress.filter((course) => course.isCompleted),
    recentNotes: listNotes(db, studentId)
      .slice(0, RECENT_NOTES_LIMIT)
      .map((note) => ({
        id: note.id,
        body: note.body,
        updatedAt: note.updatedAt,
        lessonId: note.lesson.id,
        lessonTitle: note.lesson.title,
        courseTitle: note.lesson.courseTitle,
        courseSlug: note.lesson.courseSlug,
      })),
  };
}

function getEnrolledCourses(db: Db, studentId: number) {
  return db
    .select({
      enrollmentId: enrollments.id,
      courseId: enrollments.courseId,
      enrolledAt: enrollments.enrolledAt,
      completedAt: enrollments.completedAt,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      courseDescription: courses.description,
      coverImageUrl: courses.coverImageUrl,
    })
    .from(enrollments)
    .innerJoin(courses, eq(enrollments.courseId, courses.id))
    .where(eq(enrollments.userId, studentId))
    .all();
}

function toDashboardCourse(
  db: Db,
  studentId: number,
  enrollment: ReturnType<typeof getEnrolledCourses>[number]
): DashboardCourse {
  const lessonIds = getCourseLessonIds(db, enrollment.courseId);
  const totalLessons = lessonIds.length;
  const completedLessons = countCompletedLessons(db, studentId, lessonIds);
  const progress =
    totalLessons === 0
      ? 0
      : Math.round((completedLessons / totalLessons) * 100);

  return {
    ...enrollment,
    progress,
    completedLessons,
    totalLessons,
    nextLessonId: getNextIncompleteLesson(db, studentId, enrollment.courseId),
    isCompleted: enrollment.completedAt !== null,
  };
}

function getCourseLessonIds(db: Db, courseId: number): number[] {
  const courseModules = db
    .select({ id: modules.id })
    .from(modules)
    .where(eq(modules.courseId, courseId))
    .all();

  if (courseModules.length === 0) return [];

  const courseLessons = db
    .select({ id: lessons.id })
    .from(lessons)
    .where(or(...courseModules.map((m) => eq(lessons.moduleId, m.id))))
    .all();

  return courseLessons.map((lesson) => lesson.id);
}

function countCompletedLessons(
  db: Db,
  studentId: number,
  lessonIds: number[]
): number {
  if (lessonIds.length === 0) return 0;

  const result = db
    .select({ count: sql<number>`count(*)` })
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, studentId),
        eq(lessonProgress.status, LessonProgressStatus.Completed),
        or(...lessonIds.map((id) => eq(lessonProgress.lessonId, id)))
      )
    )
    .get();

  return result?.count ?? 0;
}

/**
 * The first Lesson in course order without a Completed status, or null when
 * every Lesson is completed. One query, never one per Lesson.
 */
function getNextIncompleteLesson(
  db: Db,
  studentId: number,
  courseId: number
): number | null {
  const rows = db
    .select({
      lessonId: lessons.id,
      status: lessonProgress.status,
    })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .leftJoin(
      lessonProgress,
      and(
        eq(lessonProgress.lessonId, lessons.id),
        eq(lessonProgress.userId, studentId)
      )
    )
    .where(eq(modules.courseId, courseId))
    .orderBy(modules.position, lessons.position)
    .all();

  const next = rows.find(
    (row) => row.status !== LessonProgressStatus.Completed
  );
  return next?.lessonId ?? null;
}
