import fnmatch
import os


class SearchTool:

    BINARY_EXTENSIONS = {
        ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".webp", ".svg",
        ".woff", ".woff2", ".ttf", ".eot", ".otf",
        ".exe", ".dll", ".so", ".dylib", ".pdb", ".lib", ".a", ".o", ".obj",
        ".class", ".jar", ".war", ".ear", ".pyc", ".pyo",
        ".zip", ".tar", ".gz", ".7z", ".rar",
        ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
        ".mp3", ".mp4", ".wav", ".avi", ".mov", ".sqlite", ".db",
        ".nupkg", ".snk", ".suo", ".user",
    }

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

    SKIP_FILES = {
        "package-lock.json",
        "yarn.lock",
        "pnpm-lock.yaml",
    }

    MAX_SEARCH_FILE_BYTES = 1_000_000

    def __init__(self, project_path: str):
        self.project_path = os.path.abspath(project_path)

    @classmethod
    def _is_searchable_file(cls, full_path: str, filename: str) -> bool:
        lower_name = filename.lower()
        if lower_name in cls.SKIP_FILES or lower_name.endswith(".codeguard-backup"):
            return False
        if ".min." in lower_name:
            return False
        _, extension = os.path.splitext(lower_name)
        if extension in cls.BINARY_EXTENSIONS:
            return False
        try:
            if os.path.getsize(full_path) > cls.MAX_SEARCH_FILE_BYTES:
                return False
        except OSError:
            return False
        return True

    def search(
        self,
        query: str,
        max_results: int = 50,
        directory: str = "",
        file_pattern: str = "",
    ):
        query_clean = (query or "").strip()
        if not query_clean:
            return []

        search_root = self.project_path
        if directory:
            candidate_root = os.path.abspath(os.path.join(self.project_path, directory))
            if not (candidate_root == self.project_path or candidate_root.startswith(self.project_path + os.sep)):
                raise ValueError("Search directory outside project is not allowed.")
            if os.path.isdir(candidate_root):
                search_root = candidate_root

        results = []
        path_matches = []
        token_matches = []
        query_lower = query_clean.lower()
        tokens = [t for t in query_lower.replace("/", " ").replace("\\", " ").split() if len(t) >= 3]
        pattern_lower = (file_pattern or "").strip().lower()

        for root, dirs, files in os.walk(search_root):
            dirs[:] = sorted(
                d for d in dirs
                if d not in self.IGNORED_DIRS
            )

            for filename in sorted(files):
                if pattern_lower and not fnmatch.fnmatch(filename.lower(), pattern_lower):
                    continue

                full_path = os.path.join(root, filename)
                if not self._is_searchable_file(full_path, filename):
                    continue

                relative_path = os.path.relpath(full_path, self.project_path)
                rel_lower = relative_path.replace("\\", "/").lower()

                if query_lower in rel_lower:
                    path_matches.append({
                        "file": relative_path,
                        "line": 1,
                        "content": f"[Filename/path match: {relative_path}]"
                    })

                try:
                    with open(full_path, "rb") as raw_file:
                        sample = raw_file.read(2048)
                        if b"\x00" in sample:
                            continue

                    with open(
                        full_path,
                        "r",
                        encoding="utf-8",
                        errors="replace"
                    ) as file:
                        for line_number, line in enumerate(file, start=1):
                            line_lower = line.lower()
                            if query_lower in line_lower:
                                results.append({
                                    "file": relative_path,
                                    "line": line_number,
                                    "content": line.strip()[:300]
                                })
                                if len(results) >= max_results:
                                    return results
                            elif len(tokens) >= 2 and len(token_matches) < max_results and all(tok in line_lower for tok in tokens):
                                token_matches.append({
                                    "file": relative_path,
                                    "line": line_number,
                                    "content": line.strip()[:300]
                                })
                except Exception:
                    continue

        if results:
            return results

        if token_matches:
            return (path_matches + token_matches)[:max_results]

        if path_matches:
            return path_matches[:max_results]

        # Final fallback for multi-word queries across lines in a single file
        if len(tokens) >= 2:
            for root, dirs, files in os.walk(search_root):
                dirs[:] = sorted(d for d in dirs if d not in self.IGNORED_DIRS)
                for filename in sorted(files):
                    if pattern_lower and not fnmatch.fnmatch(filename.lower(), pattern_lower):
                        continue
                    full_path = os.path.join(root, filename)
                    if not self._is_searchable_file(full_path, filename):
                        continue
                    relative_path = os.path.relpath(full_path, self.project_path)
                    try:
                        with open(full_path, "r", encoding="utf-8", errors="replace") as file:
                            text = file.read()
                        lowered = text.lower()
                        if all(tok in lowered or tok in relative_path.lower() for tok in tokens):
                            results.append({
                                "file": relative_path,
                                "line": 1,
                                "content": f"[Multi-term match in {relative_path}: {', '.join(tokens)}]"
                            })
                            if len(results) >= max_results:
                                return results
                    except Exception:
                        continue

        return results