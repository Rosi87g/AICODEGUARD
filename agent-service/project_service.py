import json
import os
import shutil
import subprocess
import tempfile
import urllib.request
import urllib.error

from config import CODEGUARD_BACKEND_URL


class ProjectService:
    """Loads project configuration and makes a local checkout available to agents.

    A CodeGuard project can point at either:
      1. an existing local checkout, or
      2. a remote Git repository connected in the Projects screen.

    Credentials stay in the agent-service environment and are never returned
    to the frontend.
    """

    def __init__(self):
        self.backend_url = CODEGUARD_BACKEND_URL.rstrip("/")
        self.checkout_root = os.getenv(
            "CODEGUARD_PROJECT_CHECKOUT_ROOT",
            os.path.join(tempfile.gettempdir(), "aicodeguard-projects"),
        )
        self.git_token = os.getenv("CODEGUARD_GIT_TOKEN", "").strip()

    def get_project(self, project_id: int):
        url = f"{self.backend_url}/api/projects/{project_id}"

        print()
        print("========================================")
        print("PROJECT SERVICE")
        print("GET PROJECT FROM JAVA BACKEND")
        print("URL:", url)
        print("========================================")

        try:
            request = urllib.request.Request(url, method="GET", headers={"Accept": "application/json"})
            with urllib.request.urlopen(request, timeout=10) as response:
                project_data = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                raise ValueError(f"Project not found: {project_id}")
            raise RuntimeError(f"Java backend returned HTTP {e.code}")
        except urllib.error.URLError as e:
            raise RuntimeError(f"Cannot connect to Java backend: {e.reason}")
        except json.JSONDecodeError:
            raise RuntimeError("Java backend returned invalid JSON.")

        repository_path = project_data.get("repositoryPath") or project_data.get("repository_path")
        repository_url = project_data.get("gitRepositoryUrl") or project_data.get("git_repository_url")
        provider = (project_data.get("gitProvider") or project_data.get("git_provider") or "auto").lower()
        base_branch = project_data.get("gitBaseBranch") or project_data.get("git_base_branch") or "main"

        def _clean_path(p):
            if not p:
                return None
            s = p.replace("file:///", "").replace("file://", "").strip()
            if len(s) >= 3 and s[0] == "/" and s[2] == ":":
                s = s[1:]
            return os.path.normpath(s)

        clean_repo_path = _clean_path(repository_path)
        clean_repo_url = _clean_path(repository_url)

        is_remote_git = bool(
            repository_url
            and (
                repository_url.lower().startswith("http://")
                or repository_url.lower().startswith("https://")
                or repository_url.lower().startswith("git@")
                or repository_url.lower().startswith("ssh://")
            )
        )

        if not is_remote_git:
            # Local workspace mount, uploaded archive, or pasted code directory
            candidate_dir = clean_repo_path or clean_repo_url
            if not candidate_dir or not os.path.isdir(candidate_dir):
                raise ValueError(
                    f"Project {project_id} ('{project_data.get('name')}') has no valid local project folder yet. "
                    "Please provide a local folder path, upload a project folder/ZIP, or paste source code files before starting investigation."
                )

            has_source_files = False
            for root_dir, dirnames, filenames in os.walk(candidate_dir):
                dirnames[:] = [d for d in dirnames if d not in {".git", "node_modules", "__pycache__", ".venv", "target", "dist", "build"}]
                if filenames:
                    has_source_files = True
                    break

            if not has_source_files:
                raise ValueError(
                    f"Project folder '{candidate_dir}' contains no source code files. "
                    "Please upload a folder/ZIP or paste code files before running AI investigation."
                )

            # Ensure the local directory has a valid git repository for diff and patch tools
            if not os.path.isdir(os.path.join(candidate_dir, ".git")):
                try:
                    self._run(["git", "init", "-b", base_branch], cwd=candidate_dir)
                    self._run(["git", "config", "user.name", "CodeGuard"], cwd=candidate_dir)
                    self._run(["git", "config", "user.email", "agent@codeguard.local"], cwd=candidate_dir)
                    self._run(["git", "add", "."], cwd=candidate_dir)
                    self._run(["git", "commit", "-m", "Initial commit"], cwd=candidate_dir)
                except Exception as e:
                    print(f"Warning initializing local git repo: {e}")

            local_path = candidate_dir
        elif repository_url:
            local_path = self._ensure_checkout(project_id, repository_url, provider, base_branch)
        else:
            raise ValueError(
                f"Project {project_id} has no usable local folder, uploaded codebase, or Git repository URL."
            )

        project = {
            "id": project_data.get("id"),
            "name": project_data.get("name"),
            "repository_path": local_path,
            "repository_url": repository_url,
            "git_provider": provider,
            "git_base_branch": base_branch,
            "technology": project_data.get("technology"),
        }

        print()
        print("PROJECT LOADED SUCCESSFULLY")
        print("PROJECT ID:", project["id"])
        print("PROJECT NAME:", project["name"])
        print("REPOSITORY:", project["repository_path"])
        print("GIT REPOSITORY:", project["repository_url"])
        print("GIT PROVIDER:", project["git_provider"])
        print("GIT BASE BRANCH:", project["git_base_branch"])
        print("TECHNOLOGY:", project["technology"])
        print("========================================")

        return project

    def _ensure_checkout(self, project_id, repository_url, provider, base_branch):
        os.makedirs(self.checkout_root, exist_ok=True)
        target = os.path.join(self.checkout_root, f"project-{project_id}")

        if os.path.isdir(os.path.join(target, ".git")):
            self._git(target, ["fetch", "origin", base_branch], timeout=120)
            return target

        if os.path.exists(target):
            shutil.rmtree(target, ignore_errors=True)

        env = os.environ.copy()
        askpass = None
        try:
            if self.git_token and repository_url.lower().startswith(("https://", "http://")):
                askpass = os.path.join(tempfile.gettempdir(), f"codeguard-project-askpass-{project_id}.cmd" if os.name == "nt" else f"codeguard-project-askpass-{project_id}.sh")
                if os.name == "nt":
                    content = '@echo off\r\n' + f'"{os.sys.executable}" -c "import os,sys; p=(sys.argv[1] if len(sys.argv)>1 else \"\").lower(); print(\"x-access-token\" if \"username\" in p else os.environ.get(\"CODEGUARD_GIT_TOKEN\", \"\"))" %*\r\n'
                else:
                    content = "#!/bin/sh\npython3 -c 'import os,sys; p=(sys.argv[1] if len(sys.argv)>1 else \"\").lower(); print(\"x-access-token\" if \"username\" in p else os.environ.get(\"CODEGUARD_GIT_TOKEN\", \"\"))' \"$@\"\n"
                with open(askpass, "w", encoding="utf-8") as f:
                    f.write(content)
                if os.name != "nt":
                    os.chmod(askpass, 0o700)
                env.update({"GIT_ASKPASS": askpass, "GIT_TERMINAL_PROMPT": "0", "CODEGUARD_GIT_TOKEN": self.git_token})

            self._run(["git", "clone", "--branch", base_branch, "--single-branch", repository_url, target], env=env, timeout=300)
            return target
        finally:
            if askpass:
                try:
                    os.remove(askpass)
                except OSError:
                    pass

    @staticmethod
    def _run(command, cwd=None, env=None, timeout=120):
        result = subprocess.run(command, cwd=cwd, capture_output=True, text=True, env=env, timeout=timeout)
        if result.returncode != 0:
            raise RuntimeError((result.stderr or result.stdout or "Git command failed").strip())
        return result.stdout.strip()

    def _git(self, cwd, args, timeout=120):
        return self._run(["git", "-C", cwd, *args], cwd=cwd, timeout=timeout)
