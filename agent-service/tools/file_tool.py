import fnmatch
import os


class FileTool:

    IGNORED_DIRS = {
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
        ".nuxt",
        "coverage",
        "vendor",
        "out",
        ".cache",
        "TestResults",
    }

    BINARY_EXTENSIONS = {
        ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".webp",
        ".woff", ".woff2", ".ttf", ".eot", ".otf",
        ".exe", ".dll", ".so", ".dylib", ".pdb", ".lib", ".a", ".o", ".obj",
        ".class", ".jar", ".pyc", ".pyo", ".zip", ".tar", ".gz", ".pdf",
    }

    def __init__(self, project_path: str):
        self.project_path = os.path.abspath(project_path)

    def list_files(self, max_files: int = 300, directory: str = "", pattern: str = ""):
        files = []
        root_dir = self.project_path

        if directory:
            candidate = os.path.abspath(os.path.join(self.project_path, directory))
            if not (candidate == self.project_path or candidate.startswith(self.project_path + os.sep)):
                raise ValueError("Access outside project is not allowed.")
            if not os.path.isdir(candidate):
                raise FileNotFoundError(f"Directory not found: {directory}")
            root_dir = candidate

        pattern_lower = (pattern or "").strip().lower()

        for root, dirs, filenames in os.walk(root_dir):
            dirs[:] = sorted(
                d for d in dirs
                if d not in self.IGNORED_DIRS
            )

            for filename in sorted(filenames):
                lower_name = filename.lower()
                if lower_name.endswith(".codeguard-backup"):
                    continue
                _, ext = os.path.splitext(lower_name)
                if ext in self.BINARY_EXTENSIONS:
                    continue
                if pattern_lower and not fnmatch.fnmatch(lower_name, pattern_lower):
                    continue

                full_path = os.path.join(root, filename)
                relative_path = os.path.relpath(full_path, self.project_path)
                files.append(relative_path)

                if len(files) >= max_files:
                    return files

        return files

    def _resolve_file(self, relative_path: str) -> str:
        full_path = os.path.abspath(
            os.path.join(self.project_path, relative_path)
        )

        if not (full_path == self.project_path or full_path.startswith(self.project_path + os.sep)):
            raise ValueError("Access outside project is not allowed.")

        if not os.path.isfile(full_path):
            raise FileNotFoundError(f"File not found: {relative_path}")

        return full_path

    def read_file(self, relative_path: str):
        full_path = self._resolve_file(relative_path)
        with open(
            full_path,
            "r",
            encoding="utf-8",
            errors="replace"
        ) as file:
            return file.read()

    def read_file_range(self, relative_path: str, start_line: int | None = None, end_line: int | None = None):
        content = self.read_file(relative_path)
        lines = content.splitlines()
        total_lines = len(lines)

        if start_line is None and end_line is None:
            return {
                "content": content,
                "total_lines": total_lines,
                "start_line": 1,
                "end_line": total_lines,
                "sliced": False,
            }

        start = max(1, int(start_line or 1))
        end = min(total_lines, int(end_line or (start + 249)))
        if end < start:
            end = min(total_lines, start + 249)

        selected = [
            f"{idx}: {lines[idx - 1]}"
            for idx in range(start, end + 1)
        ]
        return {
            "content": "\n".join(selected),
            "raw_content": content,
            "total_lines": total_lines,
            "start_line": start,
            "end_line": end,
            "sliced": True,
        }