import os


class CodeAgent:

    def analyze(self, incident):

        project_path = incident.get("repository_path")

        if not project_path:

            return {
                "status": "PROJECT_PATH_MISSING",
                "project_path": None,
                "files_analyzed": [],
                "findings": []
            }

        files_analyzed = []
        findings = []

        if not os.path.exists(project_path):

            return {
                "status": "PROJECT_NOT_FOUND",
                "project_path": project_path,
                "files_analyzed": [],
                "findings": []
            }

        supported_extensions = {
            ".java",
            ".js",
            ".jsx",
            ".ts",
            ".tsx",
            ".py",
            ".cs",
            ".go",
            ".rs",
            ".rb",
            ".php",
            ".kt",
            ".kts",
            ".c",
            ".cpp",
            ".h",
            ".hpp",
            ".swift",
            ".razor",
            ".cshtml",
            ".html",
            ".css",
            ".scss",
            ".vue",
            ".svelte",
            ".sql",
        }

        for root, dirs, files in os.walk(project_path):

            dirs[:] = [
                d for d in dirs
                if d not in {
                    "target",
                    ".git",
                    "__pycache__",
                    "node_modules",
                    "dist",
                    "build",
                    ".venv",
                    "venv",
                    "bin",
                    "obj",
                    ".vs",
                    ".idea",
                    ".next",
                    "coverage",
                    "vendor",
                    "out",
                }
            ]

            for file in files:

                if file.endswith(".codeguard-backup"):
                    continue

                full_path = os.path.join(root, file)

                relative_path = os.path.relpath(
                    full_path,
                    project_path
                )

                files_analyzed.append(relative_path)

                extension = os.path.splitext(file)[1].lower()

                if extension not in supported_extensions:
                    continue

                try:

                    with open(
                        full_path,
                        "r",
                        encoding="utf-8"
                    ) as f:

                        content = f.read()

                    if "NullPointerException" in content:

                        findings.append({
                            "file": relative_path,
                            "type": "EXPLICIT_EXCEPTION",
                            "message": "NullPointerException reference found"
                        })

                    if ".get(" in content and "Optional" in content:

                        findings.append({
                            "file": relative_path,
                            "type": "OPTIONAL_USAGE",
                            "message": "Optional access pattern detected"
                        })

                    if "TODO" in content:

                        findings.append({
                            "file": relative_path,
                            "type": "TODO",
                            "message": "TODO marker found"
                        })

                    if "System.out.println" in content:

                        findings.append({
                            "file": relative_path,
                            "type": "DEBUG_OUTPUT",
                            "message": "System.out.println detected"
                        })

                    if "console.log" in content:

                        findings.append({
                            "file": relative_path,
                            "type": "DEBUG_OUTPUT",
                            "message": "console.log detected"
                        })

                    if "throw new Error" in content:

                        findings.append({
                            "file": relative_path,
                            "type": "ERROR_THROW",
                            "message": "Explicit error throwing detected"
                        })

                except Exception as e:

                    findings.append({
                        "file": relative_path,
                        "type": "READ_ERROR",
                        "message": str(e)
                    })

        return {
            "status": "CODE_ANALYSIS_COMPLETED",
            "project_path": project_path,
            "total_files": len(files_analyzed),
            "files_analyzed": files_analyzed,
            "findings": findings
        }