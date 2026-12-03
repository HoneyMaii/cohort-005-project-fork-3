import { db } from "~/db";
import { getDashboard, type Db } from "./lib/dashboard";

export type {
  DashboardCourse,
  DashboardNote,
  StudentDashboard,
} from "./lib/dashboard";

/**
 * The Student Dashboard entry point bound to a database. The app uses
 * `studentDashboard`, which reads the app database; tests build their own
 * against a test database.
 */
export function createStudentDashboard(database: Db) {
  return {
    /** Everything the Student's Dashboard shows, in one place. */
    getDashboard(studentId: number) {
      return getDashboard(database, studentId);
    },
  };
}

// Pure so a route importing this only for its loader doesn't pull the
// database into the client bundle (see `~/db`).
export const studentDashboard = /* @__PURE__ */ createStudentDashboard(db);
