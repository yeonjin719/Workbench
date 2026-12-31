# Workbench

[한국어](README.md) · **English**

![Git branches connecting project folders, a code diff, and a terminal](docs/images/workbench.png)

Workbench is a personal macOS development tool for reviewing changes across Git worktrees, replying to GitHub pull requests, and running terminal sessions in one window. The app interface is in Korean.

## Install or update on Apple Silicon

Quit Workbench, then run the same command in Terminal for a first install or an update.

```sh
curl -fsSL https://raw.githubusercontent.com/yeonjin719/Workbench/main/install.sh | /bin/bash
```

The [installer](install.sh) uses built-in macOS tools and public GitHub releases. No GitHub login or Homebrew is required. It checks the ZIP checksum, bundle identifier, version and ad hoc signature. Apple has not notarized the app.

New installs go to `~/Applications`. If the only existing copy is in `/Applications`, it is updated there. The installer skips the ZIP download when already up to date and prints the backup location after an update.

### Manual installation

1. Download `Workbench-vX.Y.Z-macOS-arm64.zip` from [GitHub Releases](https://github.com/yeonjin719/Workbench/releases). The app is ad hoc signed and has not been notarized by Apple.
2. To verify the download, save the matching `.sha256` file in the same folder. Run the following command there, replacing `v1.0.0` with your version.

   ```sh
   shasum -a 256 -c Workbench-v1.0.0-macOS-arm64.zip.sha256
   ```

3. Quit any running copy, unzip the archive, and move `Workbench.app` to `~/Applications`.
4. Workbench v1.1.1 and later include ripgrep (`rg`) for file listing and content search. For v1.0.0 and v1.1.0, run `brew install ripgrep`. Install GitHub CLI (`gh`) separately for pull requests.

On first launch, choose a workspace root. Select **기본 위치 사용** to keep using `~/Documents/Workbench`. Workbench creates `CurrentTasks` under the root if needed. You can also select an existing `CurrentTasks` folder directly. Changing the root in Settings takes effect on the next launch and leaves existing files in place.

Use **새 작업 폴더 만들기** to start a task without a Git repository. To use **새 대화** or resume a conversation, install and sign in to the Codex CLI. Workbench looks for `codex` in `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin` and the app’s PATH. It also detects versioned Homebrew Node installations.

Workbench discovers tasks from `TASK.md` files, Git repositories, and `.code-workspace` files under `CurrentTasks`. It skips links outside the selected root. Right-click a parent task folder to reveal it in Finder or change its display name in Workbench. Save an empty name to restore the default.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| ⌘1 through ⌘5 | Open Tasks, Changes, Files, Commit History, or PR Review, respectively |
| ⌘K | Find a task |
| ⌘P | Find a file |
| ⇧⌘F, then Return | Search file contents |
| ⌘S | Save the current file |
| ⌘J | Toggle the terminal |
| ⌘B | Toggle the task sidebar |
| ⇧⌘B | Toggle the current list |

⌘K and ⌘P reopen collapsed search panels. Click a divider arrow to collapse or expand a panel. Drag the divider to resize it or double-click to restore its default width. With the arrow button focused, use the left and right arrow keys to resize or Home to reset. Workbench remembers widths and collapsed panels for each view across launches.

## Review changes

**Changes (변경)** opens on the current worktree. Choose **Entire task (업무 전체)** in the comparison selector to see all worktrees for that task. While you view one worktree, Workbench periodically checks the others. An orange dot appears beside a worktree when its Git status changes and clears when you open it.

Switch between **Uncommitted (미커밋)** and **Branch changes (브랜치 변경)** at the top. Each view shows a file tree and remembers the last file you reviewed. Branch changes compare the merge base of the base branch and `HEAD` with `HEAD`.

- Click the unreviewed count to show only new files and files that changed after review. For a file that needs another look, select **Since last review (마지막 검토 이후)** to compare it with the version you marked as reviewed.
- Workbench uses Git versions for branch and staged changes. It keeps up to 8 MiB of reviewed working files in memory and clears them on quit or under memory pressure.
- Click the camera to save a review checkpoint for the current folder's uncommitted files in session memory. Save a new checkpoint after committing or changing what is staged.
- Use the terminal icon in the Changes toolbar to stage part of a file and the copy icon to copy notes. Click × beside the notes and confirm to delete the current task's notes. Notes and review marks stay local.

In **Commit History**, select a file to compare it with its version in the first parent commit. Renames appear as a deletion and an addition. Both side-by-side and inline diffs show deletions in red and additions in green.

### Discard changes

**Overwritten edits cannot be recovered.** Workbench stops if it detects conflicts or a merge in progress. If a later step fails, earlier steps may already have taken effect. Check the file list again before retrying.

In **변경 → 미커밋**, click the arrow beside a file to discard changes.

| File group | Result |
| --- | --- |
| Changes | Restores the staged version, discarding unstaged edits. |
| Staged | Restores the last commit, discarding both staged and subsequent edits. |
| Untracked | Moves the file to the Trash. |

**Discard all (전체 되돌리기)** affects only the current worktree, including files hidden by the unreviewed filter. Check the full list in the confirmation dialog. By default, it restores only unstaged edits and deletions. You can include staged files and untracked files separately. Including a newly staged file moves it to the Trash and unstages it.

## Files, terminals, and scripts

Workbench edits text files up to 2 MB and blocks saving if another program has changed the file. Click a color swatch to edit a color and its opacity. Applying the change inserts a hex value with an alpha channel when needed. Press ⌘S to save. Swatches are read-only in diffs. File icons come from Material Icon Theme 5.41.0.

The Install button runs only the requested npm commands (`npm ci` or `npm install`), one at a time. Run scripts only in repositories you trust. The Processes tab lists child processes and ports for sessions opened in Workbench. Terminals close when you quit the app.

## GitHub pull requests

Click ↗ beside the PR status to open GitHub. **PR Review (PR 리뷰)** uses `gh` to look up the current branch on its GitHub `origin`. Results are cached for two minutes. Refresh to fetch them sooner. Approval status comes from the remote PR. Workbench shows up to 50 reviews, 30 general comments, and the latest 15 comments per code thread.

**My PRs (내 PR)** loads pull requests authored by the signed-in `gh` account in batches of 50, even without a local task folder. Search filters the loaded list. Click a title for details, ↗ to open GitHub, or the copy link button to copy the PR URL.

Separate tabs show the PR description, unresolved threads, all code reviews, and review history. Comments include the last ten lines of code from the original context. Follow attachment links to view images.

- **Copy unresolved threads (미해결 복사)** copies file locations, review links, and the latest 15 comments per thread to the clipboard for pasting into Codex. Workbench sends nothing automatically.
- **Reply to a review** using the input below a thread when GitHub allows replies. Click **답글 보내기**, verify the PR URL, file, and message, then click **답글 게시** to publish. If posting fails, check GitHub before retrying to avoid duplicate replies. Drafts last only for the current session.

## Merge into develop

Workbench disables the regular Commit and Push buttons on `main`, `master`, and `develop`. The dedicated `develop` push button requires separate confirmation. These safeguards do not apply to terminal commands.

1. Make sure the current branch matches its counterpart on `origin`. Check the target path and commits in the confirmation dialog. Workbench uses an existing `develop` worktree if available. Otherwise, it switches the current folder to `develop`. It preserves local unpushed commits on `develop`.
2. Workbench pulls `origin/develop` using fast-forward only and fetches the remote task branch again. Before merging, it checks that the task branch includes the latest `develop` and verifies the confirmed SHA. If the update fails or the remote changes, the merge stops.
3. The merge stays local by default. If you select **Push after merge (병합 후 푸시)**, Workbench pushes to `origin/develop` only when the result matches the expected history. **This also publishes any earlier unpushed commits.** Review the list first. If you already merged, use **develop 푸시** at the top while on a task branch in the same repository.

Resolve conflicts manually in the indicated directory. Workbench never force-pushes or performs a hard reset.

## Remove a worktree

Right-click a worktree in the sidebar to open the deletion menu. Close running terminals in the current window and finish any work in other windows and apps. Workbench checks remote history, uncommitted changes, and ignored local-only files. It stops if it cannot verify that the remote contains the worktree's commits.

**Deletion bypasses the Trash.** Workbench removes the confirmed worktree directory and the listed build and dependency folders. It keeps the original repository, branch, `TASK.md`, and existing `.code-workspace` files.

## Build locally

Install Node.js 24, npm, Rust, and Xcode Command Line Tools. The first build downloads the official ripgrep archive, verifies its SHA-256 checksum, and bundles the executable and licenses. Workbench looks for Node versions in `~/.nvm/versions/node`. Quit the app before rebuilding. Local builds use ad hoc signing without notarization.

```sh
npm ci
cargo fetch --locked --manifest-path src-tauri/Cargo.toml
npm run ui
npm test
# Run the mock UI smoke test if Chromium is installed locally
bash tests/smoke.sh
BUNDLE="$HOME/Applications/Workbench.app" npm run build
```

## Publish a release

Commit your changes first. Use `patch` for bug fixes, `minor` for new features, or `major` for breaking changes.

```sh
git switch main
git pull --ff-only origin main
tag=$(npm --silent version patch) && git push --atomic origin main "refs/tags/$tag"
```

`npm version` updates `package.json` and the npm and Rust version files, then creates a commit and tag. Pushing the tag triggers [GitHub Actions](https://github.com/yeonjin719/Workbench/actions/workflows/release.yml) to check versions, build, run tests, verify the ZIP and signature, and publish the release. Publish fixes under a new version and leave existing releases intact.
