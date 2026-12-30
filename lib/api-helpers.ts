import { canManageMasters, canSeeAllDepartments, isAdmin, type SessionUser } from "./auth";
import { uid } from "./types";

export { uid };

/** Department scoping: non-global roles may only write within their own department. */
export function deptAllowed(me: SessionUser, departmentId: string | undefined): boolean {
  if (canSeeAllDepartments(me)) return true;
  return !!departmentId && departmentId === me.departmentId;
}
export { canManageMasters, isAdmin };
