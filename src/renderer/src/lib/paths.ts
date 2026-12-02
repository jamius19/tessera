/*
* Author: Jamius Siam
* Since: 03/12/2026
*/

/** Last segment of a path, for tab labels. Works for `/` and `\`. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]+/).filter((part) => part !== '')

  return parts[parts.length - 1] ?? path
}
