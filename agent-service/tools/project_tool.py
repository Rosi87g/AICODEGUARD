import os


class ProjectTool:

    def __init__(self, project_path: str):

        self.project_path = os.path.abspath(
            project_path
        )

    def get_project_info(self):

        if not os.path.isdir(self.project_path):
            raise ValueError(
                f"Project does not exist: {self.project_path}"
            )

        technologies = []
        projects = []

        for root, dirs, files in os.walk(
            self.project_path
        ):

            dirs[:] = [
                d for d in dirs
                if d not in {
                    "node_modules",
                    ".git",
                    "dist",
                    "build",
                    "__pycache__",
                    ".venv",
                    "venv",
                    "target",
                    "bin",
                    "obj",
                    ".vs",
                    ".idea",
                    ".next",
                    "coverage",
                    "vendor",
                }
            ]

            relative_root = os.path.relpath(
                root,
                self.project_path
            )

            def add_tech(tech_name: str):
                projects.append({"path": relative_root, "type": tech_name})
                if tech_name not in technologies:
                    technologies.append(tech_name)

            if "package.json" in files:
                add_tech("Node.js")

            if "pom.xml" in files:
                add_tech("Java/Maven")

            if "build.gradle" in files or "build.gradle.kts" in files:
                add_tech("Java/Gradle")

            if "requirements.txt" in files or "pyproject.toml" in files:
                add_tech("Python")

            if any(f.lower().endswith((".csproj", ".sln")) for f in files):
                add_tech(".NET/C#")

            if "go.mod" in files:
                add_tech("Go")

            if "Cargo.toml" in files:
                add_tech("Rust")

            if "composer.json" in files:
                add_tech("PHP")

            if "Gemfile" in files:
                add_tech("Ruby")

        return {
            "project_path": self.project_path,
            "project_name": os.path.basename(
                self.project_path
            ),
            "technologies": technologies,
            "projects": projects
        }