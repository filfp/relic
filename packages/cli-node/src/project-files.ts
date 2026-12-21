import { spawnSync } from "node:child_process";

/** Upper bound for Git's file list; a larger listing is treated as unavailable. */
const MAX_LIST_BYTES = 256 * 1024 * 1024;

/**
 * Lists the files Git knows for a project directory: tracked files plus untracked files
 * that are not ignored, relative to that directory. Git runs read-only with an argument
 * array, never through a shell. Returns undefined when the directory is not in a Git
 * repository or Git cannot run.
 */
export function listProjectFiles(projectRoot: string): string[] | undefined {
  const result = spawnSync(
    "git",
    [
      "-c",
      "core.fsmonitor=false",
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
    ],
    {
      cwd: projectRoot,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
      maxBuffer: MAX_LIST_BYTES,
      shell: false,
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    },
  );
  if (result.error || result.status !== 0 || !result.stdout) return undefined;
  return result.stdout.toString("utf8").split("\0").filter((path) => path !== "");
}
