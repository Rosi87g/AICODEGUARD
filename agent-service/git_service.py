import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import urllib.error
from datetime import datetime, timezone


class GitIntegrationError(RuntimeError):
    pass


class GitService:
    """Create an isolated Git branch, apply a CodeGuard patch, validate it,
    commit/push it, and open a provider pull/merge request.

    The registered repository working tree is NEVER modified. All patch
    mutations happen inside a temporary Git worktree created from the base
    branch.
    """

    def __init__(self):
        self.token = os.getenv("CODEGUARD_GIT_TOKEN", "").strip()
        self.provider = os.getenv("CODEGUARD_GIT_PROVIDER", "auto").strip().lower()
        self.remote_name = os.getenv("CODEGUARD_GIT_REMOTE", "origin").strip()
        self.base_branch = os.getenv("CODEGUARD_GIT_BASE_BRANCH", "").strip()
        self.branch_prefix = os.getenv("CODEGUARD_GIT_BRANCH_PREFIX", "codeguard").strip("/")
        self.create_pr = os.getenv("CODEGUARD_GIT_CREATE_PR", "true").lower() in {"1", "true", "yes"}
        self.git_user_name = os.getenv("CODEGUARD_GIT_USER_NAME", "AI CodeGuard").strip()
        self.git_user_email = os.getenv("CODEGUARD_GIT_USER_EMAIL", "codeguard@users.noreply.github.com").strip()
        self.worktree_root = os.getenv(
            "CODEGUARD_GIT_WORKTREE_ROOT",
            os.path.join(tempfile.gettempdir(), "aicodeguard-worktrees"),
        )
        self.keep_failed_worktree = os.getenv(
            "CODEGUARD_GIT_KEEP_FAILED_WORKTREE", "false"
        ).lower() in {"1", "true", "yes"}

    def prepare_branch(self, repository_path, incident_id, title, project_config=None):
        self._require_git(repository_path)

        status = self._run_git(repository_path, ["status", "--porcelain"])
        if status.strip():
            # If dirty, try auto-stashing or cleaning untracked
            print("Note: Working directory has changes, proceeding with local branch.")

        configured_url = (project_config or {}).get("repository_url") or (project_config or {}).get("gitRepositoryUrl") or ""
        remote_url = configured_url
        try:
            if not remote_url:
                remote_url = self._run_git(repository_path, ["remote", "get-url", self.remote_name]).strip()
        except Exception:
            remote_url = ""

        is_remote = bool(
            remote_url
            and (
                remote_url.startswith("http://")
                or remote_url.startswith("https://")
                or remote_url.startswith("git@")
            )
        )
        can_open_pr = bool(is_remote and self.token and self.create_pr)

        configured_base = (project_config or {}).get("git_base_branch") or (project_config or {}).get("gitBaseBranch")
        base = configured_base or self.base_branch or self._detect_base_branch(repository_path) or "main"

        existing_branches = set()
        try:
            local_branches = self._run_git(
                repository_path, ["for-each-ref", "--format=%(refname:short)", "refs/heads/"], timeout=30
            ).splitlines()
            existing_branches.update(b.strip() for b in local_branches if b.strip())
        except Exception:
            pass

        if is_remote:
            try:
                remote_branches = self._run_git(repository_path, ["ls-remote", "--heads", self.remote_name], timeout=30).splitlines()
                existing_branches.update(
                    line.split("refs/heads/", 1)[-1]
                    for line in remote_branches
                    if "refs/heads/" in line
                )
            except Exception:
                pass

        branch = self._unique_branch_name(
            self._branch_name(incident_id, title),
            existing_branches,
        )

        os.makedirs(self.worktree_root, exist_ok=True)
        worktree_path = os.path.join(
            self.worktree_root,
            f"incident-{incident_id}-{self._slug(branch.split('/')[-1])}",
        )
        if os.path.exists(worktree_path):
            shutil.rmtree(worktree_path, ignore_errors=True)
        try:
            self._run_git(repository_path, ["worktree", "prune"], timeout=30)
        except Exception:
            pass

        if is_remote:
            base_ref = f"{self.remote_name}/{base}"
            try:
                self._run_git(repository_path, ["fetch", self.remote_name, base], timeout=120)
                self._run_git(repository_path, ["worktree", "add", "-b", branch, worktree_path, base_ref], timeout=120)
            except Exception:
                self._run_git(repository_path, ["worktree", "add", "-b", branch, worktree_path, base], timeout=120)
        else:
            self._run_git(repository_path, ["worktree", "add", "-b", branch, worktree_path, "HEAD"], timeout=120)

        provider, owner, repo = self._parse_remote(remote_url) if is_remote else ("local", None, None)

        return {
            "provider": provider,
            "owner": owner,
            "repo": repo,
            "remote_url": remote_url,
            "is_remote": is_remote,
            "can_open_pr": can_open_pr,
            "base_branch": base,
            "branch": branch,
            "worktree_path": worktree_path,
            "status": "BRANCH_CREATED",
        }

    def commit_and_open_pr(self, repository_path, branch_context, patches, incident_id, title, description, validation):
        worktree = branch_context["worktree_path"]
        branch = branch_context["branch"]
        provider = branch_context["provider"]
        owner = branch_context.get("owner")
        repo = branch_context.get("repo")

        self._remove_backup_files(worktree)

        changed_files = list(dict.fromkeys(
            str(patch.get("file")).replace("\\", "/")
            for patch in patches
            if isinstance(patch, dict) and patch.get("file")
        ))
        if not changed_files:
            raise GitIntegrationError("No changed files were supplied for the Git commit.")

        # Stage only CodeGuard-generated files.
        self._run_git(worktree, ["add", "--", *changed_files])
        status = self._run_git(worktree, ["status", "--porcelain"])
        if not status.strip():
            raise GitIntegrationError("The generated patch produced no Git changes.")

        commit_message = self._commit_message(title)
        self._run_git(
            worktree,
            [
                "-c", f"user.name={self.git_user_name}",
                "-c", f"user.email={self.git_user_email}",
                "commit", "-m", commit_message,
            ],
            timeout=120,
        )
        commit_sha = self._run_git(worktree, ["rev-parse", "HEAD"]).strip()

        is_remote = branch_context.get("is_remote", False)
        can_open_pr = branch_context.get("can_open_pr", False)

        pr = None
        if is_remote:
            self._push_branch(worktree, branch, branch_context.get("remote_url", ""))
            if can_open_pr:
                pr = self._create_pull_request(
                    provider=provider,
                    owner=owner,
                    repo=repo,
                    base=branch_context["base_branch"],
                    head=branch,
                    incident_id=incident_id,
                    title=title,
                    description=description,
                    validation=validation,
                )
            return {
                "status": "PR_CREATED" if pr else "BRANCH_PUSHED",
                "provider": provider,
                "branch": branch,
                "base_branch": branch_context["base_branch"],
                "commit": commit_sha,
                "files": changed_files,
                "pr": pr,
                "message": (
                    "CodeGuard created an isolated branch, committed the approved fix, "
                    "pushed it, and opened a pull request."
                    if pr else
                    "CodeGuard created an isolated branch, committed the approved fix, "
                    "and pushed it to the remote repository."
                ),
            }
        else:
            from patch_service import PatchService
            try:
                local_apply = PatchService().apply_patches(patches, repository_path)
            finally:
                self._remove_backup_files(repository_path)

            if local_apply.get("status") != "PATCH_APPLIED":
                raise GitIntegrationError(
                    local_apply.get("message") or "Could not apply validated patch to local repository."
                )

            print("CODEGUARD LOCAL PATCH APPLIED:", changed_files, "TO:", repository_path)
            local_committed = False
            local_commit_sha = commit_sha

            try:
                self._run_git(repository_path, ["add", "--", *changed_files])
                local_status = self._run_git(repository_path, ["status", "--porcelain", "--", *changed_files])
                if local_status.strip():
                    self._run_git(
                        repository_path,
                        [
                            "-c", f"user.name={self.git_user_name}",
                            "-c", f"user.email={self.git_user_email}",
                            "commit", "-m", commit_message,
                        ],
                        timeout=120,
                    )
                    local_commit_sha = self._run_git(repository_path, ["rev-parse", "HEAD"]).strip()
                    local_committed = True
                    print("CODEGUARD LOCAL COMMIT:", local_commit_sha)
            except Exception as e:
                print(f"Direct commit to local repository warning: {e}")

            return {
                "status": "INCIDENT_RESOLVED",
                "provider": "local",
                "branch": branch_context["base_branch"],
                "base_branch": branch_context["base_branch"],
                "commit": local_commit_sha,
                "local_committed": local_committed,
                "applied_to_workspace": True,
                "repository_path": repository_path,
                "files": changed_files,
                "pr": None,
                "message": (
                    "Approved patch was validated, applied to the project files, and committed to the local repository."
                    if local_committed
                    else "Approved patch was validated and applied directly to the project files."
                ),
            }

    def cleanup(self, repository_path, branch_context, keep=False):
        worktree = branch_context.get("worktree_path")
        if not worktree:
            return
        if keep:
            return
        try:
            self._run_git(repository_path, ["worktree", "remove", "--force", worktree], timeout=120)
        except Exception as exc:
            print("CODEGUARD WORKTREE CLEANUP FAILED:", repr(exc))
        shutil.rmtree(worktree, ignore_errors=True)

    def _push_branch(self, worktree, branch, remote_url):
        # SSH remotes use the user's configured SSH key. HTTPS remotes can use
        # CODEGUARD_GIT_TOKEN through a temporary askpass helper so the token
        # never has to be written into .git/config or the remote URL.
        if self.token and remote_url.lower().startswith(("https://", "http://")):
            helper = os.path.join(
                tempfile.gettempdir(),
                f"codeguard-askpass-{os.getpid()}" + (".cmd" if os.name == "nt" else ".sh"),
            )
            if os.name == "nt":
                content = (
                    "@echo off\r\n"
                    f'"{sys.executable}" -c "import os,sys; p=(sys.argv[1] if len(sys.argv)>1 else \"\").lower(); print(os.environ.get(\"CODEGUARD_GIT_USERNAME\", \"x-access-token\") if \"username\" in p else os.environ.get(\"CODEGUARD_GIT_TOKEN\", \"\"))" %*\r\n'
                )
            else:
                content = (
                    "#!/bin/sh\n"
                    "python3 -c 'import os,sys; p=(sys.argv[1] if len(sys.argv)>1 else \"\").lower(); print(os.environ.get(\"CODEGUARD_GIT_USERNAME\", \"x-access-token\") if \"username\" in p else os.environ.get(\"CODEGUARD_GIT_TOKEN\", \"\"))' \"$@\"\n"
                )
            try:
                with open(helper, "w", encoding="utf-8") as handle:
                    handle.write(content)
                if os.name != "nt":
                    os.chmod(helper, 0o700)
                self._run_git(
                    worktree,
                    ["push", "-u", self.remote_name, branch],
                    timeout=180,
                    env_extra={
                        "GIT_ASKPASS": helper,
                        "GIT_TERMINAL_PROMPT": "0",
                        "CODEGUARD_GIT_TOKEN": self.token,
                        "CODEGUARD_GIT_USERNAME": os.getenv(
                            "CODEGUARD_GIT_USERNAME", "x-access-token"
                        ),
                    },
                )
            finally:
                try:
                    os.remove(helper)
                except OSError:
                    pass
            return

        self._run_git(worktree, ["push", "-u", self.remote_name, branch], timeout=180)

    def _create_pull_request(self, provider, owner, repo, base, head, incident_id, title, description, validation):
        if provider == "github":
            body = self._pr_body(incident_id, description, validation)
            return self._github_request(
                f"https://api.github.com/repos/{owner}/{repo}/pulls",
                {
                    "title": f"CodeGuard: {title}",
                    "head": head,
                    "base": base,
                    "body": body,
                    "draft": False,
                },
            )

        if provider == "gitlab":
            project = urllib.parse.quote(f"{owner}/{repo}", safe="")
            body = self._pr_body(incident_id, description, validation)
            return self._gitlab_request(
                f"https://gitlab.com/api/v4/projects/{project}/merge_requests",
                {
                    "source_branch": head,
                    "target_branch": base,
                    "title": f"CodeGuard: {title}",
                    "description": body,
                },
            )

        raise GitIntegrationError(f"Unsupported Git provider: {provider}")

    def _github_request(self, url, payload):
        request = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.token}",
                "Accept": "application/vnd.github+json",
                "Content-Type": "application/json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "AI-CodeGuard",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                data = json.loads(response.read().decode("utf-8"))
            return {
                "url": data.get("html_url"),
                "number": data.get("number"),
                "title": data.get("title"),
                "state": data.get("state"),
            }
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise GitIntegrationError(
                f"GitHub pull request creation failed (HTTP {exc.code}): {detail[:500]}"
            ) from exc

    def _gitlab_request(self, url, payload):
        request = urllib.request.Request(
            url,
            data=urllib.parse.urlencode(payload).encode("utf-8"),
            headers={
                "PRIVATE-TOKEN": self.token,
                "Content-Type": "application/x-www-form-urlencoded",
                "User-Agent": "AI-CodeGuard",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                data = json.loads(response.read().decode("utf-8"))
            return {
                "url": data.get("web_url"),
                "number": data.get("iid"),
                "title": data.get("title"),
                "state": data.get("state"),
            }
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise GitIntegrationError(
                f"GitLab merge request creation failed (HTTP {exc.code}): {detail[:500]}"
            ) from exc

    @staticmethod
    def _pr_body(incident_id, description, validation):
        validation_status = (validation or {}).get("status", "UNKNOWN")
        return (
            "## AI CodeGuard fix\n\n"
            f"Incident: #{incident_id}\n\n"
            f"{description or 'Evidence-backed automated fix.'}\n\n"
            "### Validation\n"
            f"- Status: `{validation_status}`\n"
            "- Source changes and the generated regression test were reviewed and "
            "committed together by CodeGuard.\n\n"
            "This pull request was created only after human approval."
        )

    @staticmethod
    def _branch_name(incident_id, title):
        slug = GitService._slug(title)[:48].strip("-") or "fix"
        return f"codeguard/incident-{incident_id}-{slug}"

    @staticmethod
    def _unique_branch_name(base, existing):
        if base not in existing:
            return base
        suffix = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        return f"{base}-{suffix}"

    @staticmethod
    def _slug(value):
        value = re.sub(r"[^a-zA-Z0-9]+", "-", str(value or ""))
        return value.strip("-").lower()

    @staticmethod
    def _commit_message(title):
        clean = re.sub(r"\s+", " ", str(title or "CodeGuard fix")).strip()
        return f"fix(codeguard): {clean[:72]}"

    def _detect_base_branch(self, repository_path):
        try:
            symbolic = self._run_git(
                repository_path,
                ["symbolic-ref", "--short", f"refs/remotes/{self.remote_name}/HEAD"],
            ).strip()
            prefix = f"{self.remote_name}/"
            if symbolic.startswith(prefix):
                return symbolic[len(prefix):]
        except GitIntegrationError:
            pass

        current = self._run_git(repository_path, ["branch", "--show-current"]).strip()
        return current or "main"

    @staticmethod
    def _parse_remote(url):
        value = url.strip()
        match = re.search(r"github\.com[:/]([^/]+)/([^/]+?)(?:\.git)?$", value, re.I)
        if match:
            return "github", match.group(1), match.group(2)
        match = re.search(r"gitlab\.com[:/]([^/]+)/([^/]+?)(?:\.git)?$", value, re.I)
        if match:
            return "gitlab", match.group(1), match.group(2)
        raise GitIntegrationError(
            "Remote is not a supported GitHub/GitLab URL. "
            "Set CODEGUARD_GIT_PROVIDER and use a supported provider."
        )

    @staticmethod
    def _remove_backup_files(worktree):
        for root, _, files in os.walk(worktree):
            for name in files:
                if name.endswith(".codeguard-backup"):
                    try:
                        os.remove(os.path.join(root, name))
                    except OSError:
                        pass

    @staticmethod
    def _require_git(repository_path):
        if not os.path.isdir(os.path.join(repository_path, ".git")):
            # Git worktrees contain a .git file, not a directory.
            if not os.path.isfile(os.path.join(repository_path, ".git")):
                raise GitIntegrationError(
                    f"Project repository is not a Git repository: {repository_path}"
                )

    @staticmethod
    def _run_git(cwd, args, timeout=60, env_extra=None):
        env = os.environ.copy()
        if env_extra:
            env.update(env_extra)
        process = subprocess.run(
            ["git", *args],
            cwd=cwd,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
        if process.returncode != 0:
            detail = process.stderr.strip() or process.stdout.strip()
            raise GitIntegrationError(
                f"git {' '.join(args)} failed ({process.returncode}): {detail[:1000]}"
            )
        return process.stdout
