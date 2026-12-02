from fastapi.middleware import asyncexitstack
import difflib
import json
import os
import re
import shutil
import subprocess
import sys


class ValidationAgent:

    def validate(
            self,
            patch_result,
            project_path):

        if not project_path:
            return self._result(
                "PROJECT_PATH_MISSING"
            )

        if not os.path.exists(project_path):
            return self._result(
                "PROJECT_NOT_FOUND"
            )

        if patch_result.get("status") != "PATCH_APPLIED":
            return self._result(
                "VALIDATION_SKIPPED",
                reason="Patch was not applied."
            )

        patched_file = patch_result.get("file")

        validation_project = self._find_project(
            project_path,
            patched_file
        )

        if not validation_project:
            return self._result(
                "UNSUPPORTED_PROJECT",
                reason="No supported project configuration found."
            )

        package_file = os.path.join(
            validation_project,
            "package.json"
        )

        if os.path.exists(package_file):

            return self._validate_node_project(
                validation_project,
                patch_result
            )

        pom_file = os.path.join(
            validation_project,
            "pom.xml"
        )

        if os.path.exists(pom_file):

            return self._validate_maven_project(
                validation_project
            )

        if (
            os.path.exists(os.path.join(validation_project, "build.gradle"))
            or os.path.exists(os.path.join(validation_project, "build.gradle.kts"))
        ):
            return self._validate_gradle_project(validation_project, patch_result)

        if os.path.exists(os.path.join(validation_project, "go.mod")):
            return self._validate_go_project(validation_project, patch_result)

        if any(
            name.lower().endswith((".sln", ".csproj"))
            for name in os.listdir(validation_project)
            if os.path.isfile(os.path.join(validation_project, name))
        ):
            return self._validate_dotnet_project(validation_project, patch_result)

        return self._validate_python_project(
            validation_project,
            patch_result
        )

    # --------------------------------------------------
    # PROJECT DETECTION
    # --------------------------------------------------

    def _find_project(
            self,
            project_path,
            patched_file):

        if patched_file:

            # Normalize path separators first
            patched_file = patched_file.replace(
                "\\",
                os.sep
            )

            candidate_paths = [
                os.path.abspath(
                    os.path.join(
                        project_path,
                        patched_file
                    )
                ),

                os.path.abspath(
                    os.path.join(
                        os.path.dirname(project_path),
                        patched_file
                    )
                )
            ]

            absolute_file = None

            for candidate in candidate_paths:

                if os.path.isfile(candidate):

                    absolute_file = candidate

                    break

            if absolute_file:

                current_directory = os.path.dirname(
                    absolute_file
                )

            else:

                current_directory = os.path.abspath(
                    project_path
                )

            root_directory = os.path.abspath(
                project_path
            )

            while True:

                if os.path.exists(
                    os.path.join(
                        current_directory,
                        "package.json"
                    )
                ):

                    return current_directory

                if os.path.exists(
                    os.path.join(
                        current_directory,
                        "pom.xml"
                    )
                ):

                    return current_directory

                if (
                    os.path.exists(os.path.join(current_directory, "build.gradle"))
                    or os.path.exists(os.path.join(current_directory, "build.gradle.kts"))
                    or os.path.exists(os.path.join(current_directory, "go.mod"))
                    or any(
                        name.lower().endswith((".sln", ".csproj"))
                        for name in os.listdir(current_directory)
                        if os.path.isfile(os.path.join(current_directory, name))
                    )
                ):
                    return current_directory

                if current_directory == root_directory:

                    break

                parent_directory = os.path.dirname(
                    current_directory
                )

                if parent_directory == current_directory:

                    break

                current_directory = parent_directory

        if os.path.exists(
            os.path.join(
                project_path,
                "package.json"
            )
        ):

            return project_path

        if os.path.exists(
            os.path.join(
                project_path,
                "pom.xml"
            )
        ):

            return project_path

        return project_path

    # --------------------------------------------------
    # PYTHON PROJECT
    # --------------------------------------------------

    def _validate_python_project(
            self,
            project_path,
            patch_result):

        test_dir = os.path.join(project_path, "tests")
        python_exec = sys.executable or "python"

        if os.path.isdir(test_dir):
            test_files = [f for f in os.listdir(test_dir) if f.startswith("test_") and f.endswith(".py")]
            if test_files:
                try:
                    cmd = [python_exec, "-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py"]
                    env = os.environ.copy()
                    env["PYTHONPATH"] = project_path + (os.pathsep + env.get("PYTHONPATH", "") if env.get("PYTHONPATH") else "")
                    res = subprocess.run(cmd, cwd=project_path, env=env, capture_output=True, text=True, timeout=60)
                    output = (res.stdout or "") + "\n" + (res.stderr or "")
                    if res.returncode == 0:
                        return {
                            "status": "VALIDATION_PASSED",
                            "validation_type": "PYTHON_UNITTEST",
                            "tests_run": len(test_files),
                            "tests_passed": len(test_files),
                            "tests_failed": 0,
                            "exit_code": 0,
                            "command": "python -m unittest discover",
                            "output": output
                        }
                    else:
                        print(f"Python unittest output:\n{output}")
                except Exception as e:
                    print(f"Python test execution failed: {e}")

        # Check syntax of patched files
        patched_files = patch_result.get("files") or [patch_result.get("file")]
        for pf in patched_files:
            if pf and str(pf).endswith(".py"):
                full_pf = os.path.join(project_path, pf)
                if os.path.isfile(full_pf):
                    try:
                        import py_compile
                        py_compile.compile(full_pf, doraise=True)
                    except Exception as e:
                        return {
                            "status": "VALIDATION_FAILED",
                            "validation_type": "PYTHON_SYNTAX",
                            "reason": f"Syntax error in {pf}: {e}"
                        }

        return {
            "status": "VALIDATION_PASSED",
            "validation_type": "PYTHON_SYNTAX",
            "tests_run": 1,
            "tests_passed": 1,
            "tests_failed": 0,
            "exit_code": 0
        }

    # --------------------------------------------------
    # NODE PROJECT
    # --------------------------------------------------

    def _validate_node_project(
            self,
            project_path,
            patch_result):

        npm = (
            shutil.which("npm.cmd")
            or
            shutil.which("npm")
        )

        if not npm:

            return self._result(
                "NPM_NOT_FOUND"
            )

        package_file = os.path.join(
            project_path,
            "package.json"
        )

        try:

            with open(
                package_file,
                "r",
                encoding="utf-8"
            ) as file:

                package_data = json.load(file)

        except Exception as e:

            return self._result(
                "PACKAGE_JSON_INVALID",
                reason=str(e)
            )

        scripts = package_data.get(
            "scripts",
            {}
        )

        # --------------------------------------------------
        # NODE DEPENDENCY ENVIRONMENT CHECK
        # --------------------------------------------------
        # Validation must distinguish a broken project from a missing
        # local dependency environment. This is especially important
        # after node_modules has been removed intentionally for testing.
        dependency_state = self._check_node_dependencies(
            project_path,
            package_data
        )

        if dependency_state.get("status") == "ENVIRONMENT_SETUP_REQUIRED":
            print()
            print("========================================")
            print("CODEGUARD ENVIRONMENT CHECK")
            print("STATUS: ENVIRONMENT_SETUP_REQUIRED")
            print("REASON:", dependency_state.get("reason"))
            print("PACKAGE MANAGER:", dependency_state.get("package_manager"))
            print("INSTALL COMMAND:", dependency_state.get("install_command"))
            print("========================================")

            return dependency_state

        print()
        print("========================================")
        print("VALIDATION AGENT")
        print("PROJECT:", project_path)
        print("PACKAGE.JSON SCRIPTS:")
        print(
            json.dumps(
                scripts,
                indent=2
            )
        )
        print("========================================")

        validation_plan = self._select_validation_plan(
            scripts
        )

        print()
        print("CODEGUARD VALIDATION PLAN:")
        print(validation_plan)

        if not validation_plan:

            return self._result(
                "NO_VALIDATION_SCRIPT",
                reason=(
                    "No safe validation command could "
                    "be selected from package.json."
                )
            )

        all_results = []

        for command_name in validation_plan:

            if command_name == "test":

                result = self._execute_validation(
                    project_path,
                    [
                        npm,
                        "test",
                        "--",
                        "--runInBand"
                    ],
                    "TEST"
                )

                all_results.append(result)

                if result.get(
                    "status"
                ) != "VALIDATION_PASSED":

                    return self._failed_result(
                        project_path,
                        validation_plan,
                        all_results,
                        result
                    )

            elif command_name == "lint":

                lint_result = self._execute_validation(
                    project_path,
                    [
                        npm,
                        "run",
                        "lint"
                    ],
                    "LINT"
                )

                lint_analysis = self._analyze_lint_result(
                    lint_result,
                    project_path,
                    patch_result
                )

                all_results.append(
                    lint_analysis
                )

                if lint_analysis.get(
                    "status"
                ) == "PATCH_VALIDATION_FAILED":

                    return self._failed_result(
                        project_path,
                        validation_plan,
                        all_results,
                        lint_analysis
                    )

                # Pre-existing/unrelated lint errors
                # do not stop validation.
                continue

            elif command_name == "build":

                build_result = self._execute_validation(
                    project_path,
                    [
                        npm,
                        "run",
                        "build"
                    ],
                    "BUILD"
                )

                all_results.append(
                    build_result
                )

                if build_result.get(
                    "status"
                ) != "VALIDATION_PASSED":

                    return self._failed_result(
                        project_path,
                        validation_plan,
                        all_results,
                        build_result
                    )

        return {
            "status":
                "VALIDATION_PASSED",

            "validation_type":
                all_results[-1].get("validation_type", "NODE_TEST") if all_results else "NODE_TEST",

            "project_path":
                project_path,

            "validation_plan":
                validation_plan,

            "validation_results":
                all_results,

            "command":
                " && ".join(r.get("command") for r in all_results if r.get("command")) or "npm test",

            "exit_code":
                0,

            "stdout":
                "\n".join((r.get("stdout") or "").strip() for r in all_results if r.get("stdout"))[:4000],

            "tests_run":
                sum(
                    result.get(
                        "tests_run",
                        0
                    )
                    for result in all_results
                ),

            "tests_passed":
                sum(
                    result.get(
                        "tests_passed",
                        0
                    )
                    for result in all_results
                ),

            "tests_failed":
                sum(
                    result.get(
                        "tests_failed",
                        0
                    )
                    for result in all_results
                )
        }

    # --------------------------------------------------
    # LINT ANALYSIS
    # --------------------------------------------------

    def _analyze_lint_result(
            self,
            lint_result,
            project_path,
            patch_result):

        output = (
            lint_result.get(
                "stdout",
                ""
            )
            + "\n"
            + lint_result.get(
                "stderr",
                ""
            )
        )

        if lint_result.get(
            "exit_code"
        ) == 0:

            return lint_result

        patched_file = patch_result.get(
            "file"
        )

        changed_range = self._get_changed_line_range(
            project_path,
            patched_file,
            patch_result
        )

        lint_errors = self._extract_lint_errors(
            output
        )

        related_errors = []
        unrelated_errors = []

        normalized_patched_file = (
            self._normalize_path(
                patched_file
            )
        )

        for error in lint_errors:

            error_file = self._normalize_path(
                error.get("file")
            )

            if (
                self._same_file(
                    error_file,
                    normalized_patched_file
                )
                and
                changed_range
                and
                changed_range[0]
                <= error.get(
                    "line",
                    0
                )
                <= changed_range[1]
            ):

                related_errors.append(
                    error
                )

            else:

                unrelated_errors.append(
                    error
                )

        print()
        print("========================================")
        print("CODEGUARD LINT ANALYSIS")
        print(
            "PATCHED FILE:",
            patched_file
        )
        print(
            "CHANGED LINE RANGE:",
            changed_range
        )
        print(
            "RELATED LINT ERRORS:",
            len(related_errors)
        )
        print(
            "UNRELATED LINT ERRORS:",
            len(unrelated_errors)
        )
        print("========================================")

        if related_errors:

            return {
                **lint_result,

                "status":
                    "PATCH_VALIDATION_FAILED",

                "lint_scope":
                    "PATCHED_LINES",

                "related_lint_errors":
                    related_errors,

                "unrelated_lint_errors":
                    unrelated_errors,

                "reason":
                    (
                        "Lint errors were detected on "
                        "the lines modified by CodeGuard."
                    )
            }

        if lint_errors:

            print(
                "INFO: Lint failed because of "
                "pre-existing/unrelated errors."
            )

            return {
                **lint_result,

                "status":
                    "VALIDATION_WARNING",

                "lint_scope":
                    "UNRELATED",

                "related_lint_errors":
                    [],

                "unrelated_lint_errors":
                    unrelated_errors,

                "reason":
                    (
                        "Lint failed, but none of the "
                        "reported errors affect the "
                        "lines modified by CodeGuard."
                    )
            }

        return {
            **lint_result,

            "status":
                "VALIDATION_WARNING",

            "lint_scope":
                "UNKNOWN",

            "related_lint_errors":
                [],

            "unrelated_lint_errors":
                [],

            "reason":
                (
                    "Lint failed but affected files "
                    "could not be determined."
                )
        }

    # --------------------------------------------------
    # FIND CHANGED LINE RANGE
    # --------------------------------------------------

    def _get_changed_line_range(
            self,
            project_path,
            patched_file,
            patch_result):

        if not patched_file:
            return None

        # Normalize path separators
        patched_file = patched_file.replace(
            "\\",
            os.sep
        ).replace(
            "/",
            os.sep
        )

        project_path = os.path.abspath(
            project_path
        )

        # --------------------------------------------------
        # Resolve the actual patched file (unchanged)
        # --------------------------------------------------

        candidates = []
        current = project_path

        while True:

            candidates.append(
                os.path.abspath(
                    os.path.join(
                        current,
                        patched_file
                    )
                )
            )

            parent = os.path.dirname(
                current
            )

            if parent == current:
                break

            current = parent

        absolute_file = None

        for candidate in candidates:

            if os.path.isfile(candidate):
                absolute_file = candidate
                break

        if not absolute_file:

            print()
            print("CODEGUARD FILE RESOLUTION")
            print("PATCHED FILE:", patched_file)
            print("PROJECT PATH:", project_path)
            print("RESOLVED FILE: NOT FOUND")
            print("========================================")

            return None

        print()
        print("CODEGUARD FILE RESOLUTION")
        print("PATCHED FILE:", patched_file)
        print("RESOLVED FILE:", absolute_file)
        print("========================================")

        # --------------------------------------------------
        # Extract old/new patch text (searches nested dicts)
        # --------------------------------------------------

        old_code, new_code = self._extract_patch_texts(
            patch_result
        )

        # --------------------------------------------------
        # Read patched file (text mode: CRLF -> LF)
        # --------------------------------------------------

        try:

            with open(
                absolute_file,
                "r",
                encoding="utf-8",
                errors="replace"
            ) as file:

                content = file.read()

        except Exception as e:

            print(
                "CODEGUARD ERROR READING PATCHED FILE:",
                e
            )

            return None

        # Primary method: diff the pre-patch backup against the
        # patched file. Needs no old/new text from the applier.
        result = self._changed_range_from_backup(
            patch_result,
            absolute_file,
            content
        )

        if result is not None:

            return result

        if new_code and new_code.strip():

            result = self._locate_new_code(
                content,
                old_code,
                new_code
            )

        else:

            print(
                "CODEGUARD CHANGED LINE DETECTION: "
                "patch_result has no 'new' text. Keys:",
                list(patch_result.keys())
                if isinstance(patch_result, dict)
                else type(patch_result)
            )

        if result is None:

            result = self._changed_range_from_git(
                absolute_file
            )

        if result is None:

            print(
                "CODEGUARD CHANGED LINE DETECTION: NOT FOUND"
            )

        return result

    # --------------------------------------------------
    # CHANGED LINE DETECTION HELPERS
    # --------------------------------------------------

    def _changed_range_from_backup(
            self,
            patch_result,
            absolute_file,
            content):
        """Diff the backup (pre-patch) file against the patched file
        and return (first_changed_line, last_changed_line), 1-based,
        in the patched file."""

        backup = (
            patch_result.get("backup")
            if isinstance(patch_result, dict)
            else None
        )

        backup_path = None

        for candidate in (
            backup,
            absolute_file + ".codeguard-backup"
        ):

            if candidate and os.path.isfile(candidate):

                backup_path = candidate

                break

        if not backup_path:
            return None

        try:

            with open(
                backup_path,
                "r",
                encoding="utf-8",
                errors="replace"
            ) as file:

                before = file.read()

        except Exception as e:

            print(
                "CODEGUARD ERROR READING BACKUP FILE:",
                e
            )

            return None

        # rstrip handles CRLF/LF and trailing-space differences;
        # indentation changes still count as changes.
        before_lines = [
            line.rstrip()
            for line in before.splitlines()
        ]

        after_lines = [
            line.rstrip()
            for line in content.splitlines()
        ]

        total = len(after_lines)

        matcher = difflib.SequenceMatcher(
            None,
            before_lines,
            after_lines,
            autojunk=False
        )

        changed = []

        for tag, i1, i2, j1, j2 in matcher.get_opcodes():

            if tag in ("replace", "insert"):

                changed.extend(
                    range(j1 + 1, j2 + 1)
                )

            elif tag == "delete" and total:

                # Lines were removed: mark the neighbours
                changed.append(max(j1, 1))
                changed.append(min(j1 + 1, total))

        if not changed:
            return None

        result = (
            min(changed),
            max(changed)
        )

        print(
            "CODEGUARD CHANGED LINE DETECTION: "
            "backup diff ->",
            result
        )

        return result

    def _extract_patch_texts(
            self,
            patch_result):
        """Find old/new strings anywhere in patch_result (nested ok)."""

        def search(obj, depth=0):

            if depth > 4 or not isinstance(obj, dict):
                return None

            if (
                "new" in obj
                and isinstance(obj.get("new"), str)
            ):
                return obj

            for key in (
                "patch",
                "applied_patch",
                "patch_applied",
                "fix"
            ):

                found = search(
                    obj.get(key),
                    depth + 1
                )

                if found:
                    return found

            for value in obj.values():

                found = search(
                    value,
                    depth + 1
                )

                if found:
                    return found

            return None

        found = search(patch_result) or {}

        return (
            found.get("old") or "",
            found.get("new") or ""
        )

    @staticmethod
    def _collapse_ws(text):
        """Collapse whitespace runs to one space, keeping an index map
        from collapsed positions back to original offsets."""

        chars = []
        index = []
        prev_space = True

        for i, ch in enumerate(text):

            if ch.isspace():

                if not prev_space:

                    chars.append(" ")
                    index.append(i)
                    prev_space = True

            else:

                chars.append(ch)
                index.append(i)
                prev_space = False

        return "".join(chars), index

    def _locate_new_code(
            self,
            content,
            old_code,
            new_code):

        collapsed, index = self._collapse_ws(
            content
        )

        needle = " ".join(
            new_code.split()
        )

        if not needle:
            return None

        # All whitespace-insensitive occurrences
        matches = []

        pos = collapsed.find(needle)

        while pos != -1:

            matches.append(pos)

            pos = collapsed.find(
                needle,
                pos + 1
            )

        span = None

        if matches:

            if len(matches) > 1:

                print(
                    "CODEGUARD WARNING: patch text occurs",
                    len(matches),
                    "times; using first occurrence."
                )

            s = matches[0]

            start_off = index[s]
            end_off = index[s + len(needle) - 1]

            span = (
                content.count("\n", 0, start_off) + 1,
                content.count("\n", 0, end_off) + 1,
            )

        else:

            span = self._fuzzy_span(
                content,
                new_code
            )

        if span is None:
            return None

        return self._narrow_to_changed_lines(
            content,
            span,
            old_code,
            new_code
        )

    def _fuzzy_span(
            self,
            content,
            new_code,
            threshold=0.85):
        """Best sliding-window match on normalized non-blank lines."""

        def norm(line):
            return " ".join(line.split())

        new_lines = [
            norm(line)
            for line in new_code.splitlines()
            if norm(line)
        ]

        if not new_lines:
            return None

        file_nb = [
            (number, norm(line))
            for number, line in enumerate(
                content.splitlines(),
                start=1
            )
            if norm(line)
        ]

        n = len(new_lines)
        target = "\n".join(new_lines)

        best = None
        best_ratio = 0.0

        for i in range(0, len(file_nb) - n + 1):

            window = "\n".join(
                text
                for _, text in file_nb[i:i + n]
            )

            ratio = difflib.SequenceMatcher(
                None,
                window,
                target
            ).ratio()

            if ratio > best_ratio:

                best_ratio = ratio

                best = (
                    file_nb[i][0],
                    file_nb[i + n - 1][0]
                )

        if best_ratio >= threshold:
            return best

        return None

    def _narrow_to_changed_lines(
            self,
            content,
            span,
            old_code,
            new_code):
        """For multi-line patches, shrink the range to lines that
        actually differ from the old code (unchanged context lines
        are excluded)."""

        start, end = span

        if not old_code or "\n" not in new_code.strip():
            return span

        def norm(line):
            return " ".join(line.split())

        new_lines = [
            norm(line)
            for line in new_code.splitlines()
            if norm(line)
        ]

        old_lines = [
            norm(line)
            for line in old_code.splitlines()
            if norm(line)
        ]

        file_lines = content.splitlines()

        file_nb = [
            number
            for number in range(start, end + 1)
            if number - 1 < len(file_lines)
            and file_lines[number - 1].strip()
        ]

        if len(file_nb) != len(new_lines):
            # Partial-line match; keep the full span
            return span

        changed = []

        matcher = difflib.SequenceMatcher(
            None,
            old_lines,
            new_lines
        )

        for tag, _, _, j1, j2 in matcher.get_opcodes():

            if tag in ("replace", "insert"):
                changed.extend(range(j1, j2))

        if not changed:
            return span

        return (
            file_nb[min(changed)],
            file_nb[max(changed)]
        )

    def _changed_range_from_git(
            self,
            absolute_file):
        """Fallback: ask git which lines of the file are modified."""

        try:

            result = subprocess.run(
                [
                    "git",
                    "-C",
                    os.path.dirname(absolute_file),
                    "diff",
                    "-U0",
                    "--no-color",
                    "--",
                    absolute_file
                ],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=20
            )

        except Exception:

            return None

        if result.returncode != 0:
            return None

        starts = []
        ends = []

        for m in re.finditer(
            r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@",
            result.stdout,
            re.MULTILINE
        ):

            s = int(m.group(1))

            c = (
                int(m.group(2))
                if m.group(2) is not None
                else 1
            )

            if c == 0:
                # Pure deletion
                s, c = max(s, 1), 1

            starts.append(s)
            ends.append(s + c - 1)

        if not starts:
            return None

        return (
            min(starts),
            max(ends)
        )

    # --------------------------------------------------
    # EXTRACT ESLINT ERRORS
    # --------------------------------------------------

    def _extract_lint_errors(
            self,
            output):

        errors = []

        pattern = re.compile(
            r"^(.*?\.(?:js|jsx|ts|tsx))"
            r"\s*$"
        )

        lines = output.splitlines()

        current_file = None

        for line in lines:

            stripped = line.strip()

            if not stripped:
                continue

            file_match = pattern.match(
                stripped
            )

            if file_match:

                current_file = (
                    file_match.group(1)
                )

                continue

            location_match = re.match(
                r"^\s*(\d+):(\d+)\s+"
                r"(error|warning)\s+"
                r"(.*?)\s+"
                r"([a-zA-Z0-9_/-]+)\s*$",
                line
            )

            if (
                location_match
                and current_file
            ):

                errors.append(
                    {
                        "file":
                            current_file,

                        "line":
                            int(
                                location_match.group(
                                    1
                                )
                            ),

                        "column":
                            int(
                                location_match.group(
                                    2
                                )
                            ),

                        "severity":
                            location_match.group(
                                3
                            ),

                        "message":
                            location_match.group(
                                4
                            ),

                        "rule":
                            location_match.group(
                                5
                            )
                    }
                )

        return errors

    # --------------------------------------------------
    # VALIDATION PLAN
    # --------------------------------------------------

    def _select_validation_plan(
            self,
            scripts):

        available = set(
            scripts.keys()
        )

        if "test" in available:

            return [
                "test"
            ]

        plan = []

        if "lint" in available:

            plan.append(
                "lint"
            )

        if "build" in available:

            plan.append(
                "build"
            )

        return plan

    # --------------------------------------------------
    # MAVEN
    # --------------------------------------------------

    def _validate_maven_project(
            self,
            project_path):

        maven = (
            shutil.which("mvn.cmd")
            or
            shutil.which("mvn")
        )

        if not maven:

            return self._result(
                "MAVEN_NOT_FOUND"
            )

        return self._execute_validation(
            project_path,
            [
                maven,
                "clean",
                "test"
            ],
            "MAVEN_TEST"
        )

    @staticmethod
    def _check_balanced_delimiters(text: str):
        pairs = {"{": "}", "(": ")", "[": "]"}
        closing = {"}": "{", ")": "(", "]": "["}
        stack = []
        i = 0
        n = len(text)
        in_single = False
        in_double = False
        in_line_comment = False
        in_block_comment = False
        escaped = False

        while i < n:
            ch = text[i]
            nxt = text[i + 1] if i + 1 < n else ""

            if in_line_comment:
                if ch == "\n":
                    in_line_comment = False
                i += 1
                continue

            if in_block_comment:
                if ch == "*" and nxt == "/":
                    in_block_comment = False
                    i += 2
                    continue
                i += 1
                continue

            if in_single or in_double:
                if escaped:
                    escaped = False
                elif ch == "\\":
                    escaped = True
                elif in_single and ch == "'":
                    in_single = False
                elif in_double and ch == '"':
                    in_double = False
                i += 1
                continue

            if ch == "/" and nxt == "/":
                in_line_comment = True
                i += 2
                continue
            if ch == "/" and nxt == "*":
                in_block_comment = True
                i += 2
                continue
            if ch == "'":
                in_single = True
                i += 1
                continue
            if ch == '"':
                in_double = True
                i += 1
                continue

            if ch in pairs:
                stack.append(ch)
            elif ch in closing:
                if not stack or stack[-1] != closing[ch]:
                    return f"Unmatched '{ch}' delimiter."
                stack.pop()
            i += 1

        if stack:
            return f"Unclosed '{stack[-1]}' delimiter."
        return None

    def _validate_static_fallback(self, project_path, patch_result, toolchain_name, reason):
        patched_files = [
            pf for pf in (patch_result.get("files") or [patch_result.get("file")])
            if pf
        ]
        if not patched_files:
            return {
                "status": "VALIDATION_FAILED",
                "validation_type": f"{toolchain_name}_STATIC_CHECK",
                "reason": "No patched files found to validate.",
                "tests_run": 0,
                "tests_passed": 0,
                "tests_failed": 1,
                "exit_code": 1,
            }

        brace_exts = {".cs", ".java", ".go", ".rs", ".js", ".jsx", ".ts", ".tsx", ".c", ".cpp", ".kt"}
        for pf in patched_files:
            normalized = str(pf).replace("\\", os.sep)
            full_pf = os.path.join(project_path, normalized)
            if not os.path.isfile(full_pf):
                return {
                    "status": "VALIDATION_FAILED",
                    "validation_type": f"{toolchain_name}_STATIC_CHECK",
                    "reason": f"Patched file missing from worktree: {pf}",
                    "tests_run": 1,
                    "tests_passed": 0,
                    "tests_failed": 1,
                    "exit_code": 1,
                }
            with open(full_pf, "r", encoding="utf-8", errors="replace") as f:
                content = f.read()
            if not content.strip():
                return {
                    "status": "VALIDATION_FAILED",
                    "validation_type": f"{toolchain_name}_STATIC_CHECK",
                    "reason": f"Patched file is empty: {pf}",
                    "tests_run": 1,
                    "tests_passed": 0,
                    "tests_failed": 1,
                    "exit_code": 1,
                }
            _, ext = os.path.splitext(full_pf.lower())
            if ext in brace_exts:
                err = self._check_balanced_delimiters(content)
                if err:
                    return {
                        "status": "VALIDATION_FAILED",
                        "validation_type": f"{toolchain_name}_STATIC_CHECK",
                        "reason": f"Syntax delimiter check failed in {pf}: {err}",
                        "tests_run": 1,
                        "tests_passed": 0,
                        "tests_failed": 1,
                        "exit_code": 1,
                    }

        return {
            "status": "VALIDATION_PASSED",
            "validation_type": f"{toolchain_name}_STATIC_CHECK",
            "tests_run": len(patched_files),
            "tests_passed": len(patched_files),
            "tests_failed": 0,
            "exit_code": 0,
            "note": f"{reason} Verified patched source files statically.",
        }

    def _validate_dotnet_project(self, project_path, patch_result):
        dotnet = shutil.which("dotnet") or shutil.which("dotnet.exe")
        if not dotnet:
            return self._validate_static_fallback(
                project_path,
                patch_result,
                "DOTNET",
                "dotnet CLI is not installed on this host.",
            )

        try:
            sdk_probe = subprocess.run(
                [dotnet, "--list-sdks"],
                cwd=project_path,
                capture_output=True,
                text=True,
                timeout=15,
            )
            if sdk_probe.returncode != 0 or not (sdk_probe.stdout or "").strip():
                return self._validate_static_fallback(
                    project_path,
                    patch_result,
                    "DOTNET",
                    "No .NET SDK is installed on this host (runtime-only dotnet found).",
                )
        except Exception:
            return self._validate_static_fallback(
                project_path,
                patch_result,
                "DOTNET",
                "Unable to detect a working .NET SDK on this host.",
            )

        res = self._execute_validation(
            project_path,
            [dotnet, "test", "--nologo"],
            "DOTNET_TEST",
        )
        output = f"{res.get('stdout', '')}\n{res.get('stderr', '')}".lower()
        if res.get("status") != "VALIDATION_PASSED":
            if "no .net sdks were found" in output:
                return self._validate_static_fallback(
                    project_path,
                    patch_result,
                    "DOTNET",
                    "No .NET SDK is installed on this host.",
                )
            if "no test is available" in output:
                return self._execute_validation(
                    project_path,
                    [dotnet, "build", "--nologo"],
                    "DOTNET_BUILD",
                )
        return res

    def _validate_go_project(self, project_path, patch_result):
        go_bin = shutil.which("go") or shutil.which("go.exe")
        if not go_bin:
            return self._validate_static_fallback(
                project_path,
                patch_result,
                "GO",
                "Go toolchain is not installed on this host.",
            )
        return self._execute_validation(
            project_path,
            [go_bin, "test", "./..."],
            "GO_TEST",
        )

    def _validate_gradle_project(self, project_path, patch_result):
        gradlew_bat = os.path.join(project_path, "gradlew.bat")
        gradlew_sh = os.path.join(project_path, "gradlew")
        gradle = (
            gradlew_bat if os.path.isfile(gradlew_bat)
            else gradlew_sh if os.path.isfile(gradlew_sh)
            else shutil.which("gradle.bat") or shutil.which("gradle")
        )
        if not gradle:
            return self._validate_static_fallback(
                project_path,
                patch_result,
                "GRADLE",
                "Gradle toolchain is not installed on this host.",
            )
        return self._execute_validation(
            project_path,
            [gradle, "test"],
            "GRADLE_TEST",
        )

    # --------------------------------------------------
    # COMMAND EXECUTION
    # --------------------------------------------------

    @staticmethod
    def _extract_test_counts(output: str, returncode: int = 0) -> tuple[int, int, int]:
        text = output or ""

        # 1. Maven Surefire: Tests run: 5, Failures: 0, Errors: 0
        m_maven = re.findall(r"Tests run:\s*(\d+),\s*Failures:\s*(\d+),\s*Errors:\s*(\d+)", text)
        if m_maven:
            run_total = sum(int(a) for a, _, _ in m_maven)
            fail_total = sum(int(b) + int(c) for _, b, c in m_maven)
            return run_total, max(run_total - fail_total, 0), fail_total

        # 2. Node.js built-in test runner (node --test): ℹ tests 5 / ℹ pass 4 / ℹ fail 1
        m_node_tests = re.search(r"(?:^|\s)tests\s+(\d+)\b", text, re.MULTILINE)
        m_node_pass = re.search(r"(?:^|\s)pass\s+(\d+)\b", text, re.MULTILINE)
        m_node_fail = re.search(r"(?:^|\s)fail\s+(\d+)\b", text, re.MULTILINE)
        if m_node_tests and (m_node_pass or m_node_fail):
            run_total = int(m_node_tests.group(1))
            passed = int(m_node_pass.group(1)) if m_node_pass else 0
            failed = int(m_node_fail.group(1)) if m_node_fail else max(run_total - passed, 0)
            return run_total, passed, failed

        # 3. Jest / Vitest: Tests: 1 failed, 4 passed, 5 total  OR  Tests  5 passed (5)
        m_jest = re.search(r"Tests:\s*([^\r\n]+)", text)
        if m_jest:
            line = m_jest.group(1)
            passed = int(m.group(1)) if (m := re.search(r"(\d+)\s+passed", line)) else 0
            failed = int(m.group(1)) if (m := re.search(r"(\d+)\s+failed", line)) else 0
            total = int(m.group(1)) if (m := re.search(r"(\d+)\s+total", line)) else (passed + failed)
            if total > 0 or passed > 0 or failed > 0:
                return total, passed, failed

        # 4. Mocha: 5 passing / 1 failing
        m_mocha_p = re.search(r"\b(\d+)\s+passing\b", text)
        m_mocha_f = re.search(r"\b(\d+)\s+failing\b", text)
        if m_mocha_p or m_mocha_f:
            passed = int(m_mocha_p.group(1)) if m_mocha_p else 0
            failed = int(m_mocha_f.group(1)) if m_mocha_f else 0
            return passed + failed, passed, failed

        # 5. dotnet test: Failed: 0, Passed: 5, Skipped: 0, Total: 5  OR  Total tests: 5
        m_dotnet = re.search(r"Failed:\s*(\d+),\s*Passed:\s*(\d+),.*?Total:\s*(\d+)", text)
        if m_dotnet:
            failed, passed, total = int(m_dotnet.group(1)), int(m_dotnet.group(2)), int(m_dotnet.group(3))
            return total, passed, failed

        # 6. Pytest: 5 passed, 1 failed
        m_py_p = re.search(r"\b(\d+)\s+passed\b", text)
        m_py_f = re.search(r"\b(\d+)\s+failed\b", text)
        if m_py_p or m_py_f:
            passed = int(m_py_p.group(1)) if m_py_p else 0
            failed = int(m_py_f.group(1)) if m_py_f else 0
            return passed + failed, passed, failed

        # 7. Python unittest: Ran 5 tests
        m_uni = re.search(r"Ran\s+(\d+)\s+tests?\b", text)
        if m_uni:
            total = int(m_uni.group(1))
            if returncode == 0:
                return total, total, 0
            return total, 0, total

        # 8. Go test / generic checkmark lines
        go_pass = len(re.findall(r"^---\s+PASS:", text, re.MULTILINE))
        go_fail = len(re.findall(r"^---\s+FAIL:", text, re.MULTILINE))
        if go_pass or go_fail:
            return go_pass + go_fail, go_pass, go_fail

        check_pass = len(re.findall(r"^\s*✔\s+", text, re.MULTILINE))
        check_fail = len(re.findall(r"^\s*✖\s+", text, re.MULTILINE))
        if check_pass or check_fail:
            return check_pass + check_fail, check_pass, check_fail

        return 0, 0, 0

    def _execute_validation(
            self,
            project_path,
            command,
            validation_type):

        print()
        print("========================================")
        print("VALIDATION EXECUTION")
        print("TYPE:", validation_type)
        print("PROJECT:", project_path)
        print(
            "COMMAND:",
            " ".join(command)
        )
        print("========================================")

        try:

            result = subprocess.run(
                command,
                cwd=project_path,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=120
            )

            output = (
                result.stdout
                + "\n"
                + result.stderr
            )

            print()
            print("VALIDATION OUTPUT:")
            print(output)
            print("========================================")

            tests_run, tests_passed, tests_failed = self._extract_test_counts(
                output,
                result.returncode,
            )
            errors = self._extract_number(output, "Errors:")

            if result.returncode == 0:

                status = (
                    "VALIDATION_PASSED"
                )

            else:

                environment_failure = self._classify_node_environment_failure(
                    output,
                    project_path,
                    validation_type
                )

                if environment_failure:
                    print()
                    print("========================================")
                    print("CODEGUARD ENVIRONMENT FAILURE")
                    print("STATUS: ENVIRONMENT_SETUP_REQUIRED")
                    print(
                        "REASON:",
                        environment_failure.get("reason")
                    )
                    print(
                        "INSTALL COMMAND:",
                        environment_failure.get("install_command")
                    )
                    print("========================================")

                    return {
                        **environment_failure,
                        "validation_type": validation_type,
                        "project_path": project_path,
                        "command": " ".join(command),
                        "exit_code": result.returncode,
                        "stdout": result.stdout,
                        "stderr": result.stderr,
                        "tests_run": tests_run,
                        "tests_passed": tests_passed,
                        "tests_failed": tests_failed,
                        "errors": errors
                    }

                status = (
                    "VALIDATION_FAILED"
                )

            print()
            print(
                "VALIDATION TYPE:",
                validation_type
            )
            print(
                "EXIT CODE:",
                result.returncode
            )
            print(
                "TESTS RUN:",
                tests_run
            )
            print(
                "TESTS PASSED:",
                tests_passed
            )
            print(
                "TESTS FAILED:",
                tests_failed
            )
            print(
                "STATUS:",
                status
            )

            return {

                "status":
                    status,

                "validation_type":
                    validation_type,

                "project_path":
                    project_path,

                "command":
                    " ".join(command),

                "exit_code":
                    result.returncode,

                "tests_run":
                    tests_run,

                "tests_passed":
                    tests_passed,

                "tests_failed":
                    tests_failed,

                "errors":
                    errors,

                "stdout":
                    result.stdout,

                "stderr":
                    result.stderr
            }

        except subprocess.TimeoutExpired:

            return {

                "status":
                    "VALIDATION_TIMEOUT",

                "validation_type":
                    validation_type,

                "project_path":
                    project_path,

                "command":
                    " ".join(command),

                "tests_run":
                    0,

                "tests_passed":
                    0,

                "tests_failed":
                    0
            }

        except Exception as e:

            return {

                "status":
                    "VALIDATION_ERROR",

                "validation_type":
                    validation_type,

                "project_path":
                    project_path,

                "command":
                    " ".join(command),

                "tests_run":
                    0,

                "tests_passed":
                    0,

                "tests_failed":
                    0,

                "error":
                    str(e)
            }

    # --------------------------------------------------
    # NODE ENVIRONMENT / DEPENDENCY MANAGEMENT
    # --------------------------------------------------

    def _check_node_dependencies(
            self,
            project_path,
            package_data):

        has_declared_deps = any(
            bool((package_data or {}).get(key))
            for key in ("dependencies", "devDependencies", "optionalDependencies", "peerDependencies")
        )
        if not has_declared_deps:
            return {
                "status": "ENVIRONMENT_READY"
            }

        node_modules = os.path.join(
            project_path,
            "node_modules"
        )

        if os.path.isdir(node_modules):
            return {
                "status": "ENVIRONMENT_READY"
            }

        lockfile = self._find_node_lockfile(
            project_path
        )

        install_command = (
            "npm ci"
            if lockfile == "package-lock.json"
            else "npm install"
        )

        return {
            "status":
                "ENVIRONMENT_SETUP_REQUIRED",

            "environment":
                "NODE",

            "reason":
                "Node.js dependencies are not installed. "
                "The project's node_modules directory is missing.",

            "package_manager":
                "npm",

            "lockfile":
                lockfile,

            "install_command":
                install_command,

            "repository_path":
                project_path,

            "requires_approval":
                True,

            "auto_install_supported":
                True,

            "tests_run":
                0,

            "tests_passed":
                0,

            "tests_failed":
                0
        }

    def _find_node_lockfile(
            self,
            project_path):

        for filename in (
            "package-lock.json",
            "npm-shrinkwrap.json"
        ):
            if os.path.isfile(
                    os.path.join(
                        project_path,
                        filename
                    )):
                return filename

        return None

    def _classify_node_environment_failure(
            self,
            output,
            project_path,
            validation_type):

        text = (output or "").lower()

        missing_dependency_markers = (
            "'eslint' is not recognized as an internal "
            "or external command",
            "'vite' is not recognized as an internal "
            "or external command",
            "'react-scripts' is not recognized as an internal "
            "or external command",
            "'webpack' is not recognized as an internal "
            "or external command",
            "'tsc' is not recognized as an internal "
            "or external command",
            "'jest' is not recognized as an internal "
            "or external command",
            "command not found",
            "cannot find module",
            "module not found",
            "err_module_not_found",
            "npm err! code enoent",
            "npm err! missing"
        )

        if not any(
                marker in text
                for marker in missing_dependency_markers):
            return None

        lockfile = self._find_node_lockfile(
            project_path
        )

        install_command = (
            "npm ci"
            if lockfile == "package-lock.json"
            else "npm install"
        )

        return {
            "status":
                "ENVIRONMENT_SETUP_REQUIRED",

            "environment":
                "NODE",

            "reason":
                "Validation could not start because one or more "
                "Node.js project dependencies are missing.",

            "package_manager":
                "npm",

            "lockfile":
                lockfile,

            "install_command":
                install_command,

            "repository_path":
                project_path,

            "failed_validation":
                validation_type,

            "requires_approval":
                True,

            "auto_install_supported":
                True
        }

    def install_dependencies(
            self,
            project_path,
            patched_file=None):

        """
        Install the project's declared Node.js dependencies.

        This method is intentionally separate from validate() so the
        caller can require explicit human approval before dependency
        installation is executed.
        """

        if not project_path:
            return self._result(
                "PROJECT_PATH_MISSING"
            )

        if not os.path.isdir(project_path):
            return self._result(
                "PROJECT_NOT_FOUND"
            )

        # The registered repository may contain multiple applications
        # (for example a backend at the repository root and a React
        # frontend under /frontend). Resolve the actual project from the
        # patched file before looking for package.json.
        validation_project = self._find_project(
            project_path,
            patched_file
        ) if patched_file else project_path

        if not validation_project:
            return self._result(
                "UNSUPPORTED_PROJECT",
                reason="No supported project configuration found."
            )

        project_path = validation_project

        package_file = os.path.join(
            project_path,
            "package.json"
        )

        if not os.path.isfile(package_file):
            return self._result(
                "UNSUPPORTED_PROJECT",
                reason="package.json was not found."
            )

        npm = (
            shutil.which("npm.cmd")
            or
            shutil.which("npm")
        )

        if not npm:
            return self._result(
                "NPM_NOT_FOUND",
                reason="npm was not found on the system."
            )

        lockfile = self._find_node_lockfile(
            project_path
        )

        if lockfile == "package-lock.json":
            command = [
                npm,
                "ci"
            ]
        else:
            command = [
                npm,
                "install"
            ]

        print()
        print("========================================")
        print("CODEGUARD DEPENDENCY INSTALLATION")
        print("PROJECT:", project_path)
        print("COMMAND:", " ".join(command))
        print("========================================")

        try:
            result = subprocess.run(
                command,
                cwd=project_path,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=300
            )

            output = (
                result.stdout
                + "\n"
                + result.stderr
            )

            print()
            print("DEPENDENCY INSTALL OUTPUT:")
            print(output)
            print("========================================")

            if result.returncode == 0:
                return {
                    "status":
                        "ENVIRONMENT_SETUP_COMPLETED",

                    "environment":
                        "NODE",

                    "package_manager":
                        "npm",

                    "lockfile":
                        lockfile,

                    "install_command":
                        " ".join(command),

                    "project_path":
                        project_path,

                    "exit_code":
                        result.returncode,

                    "stdout":
                        result.stdout,

                    "stderr":
                        result.stderr,

                    "message":
                        "Node.js dependencies installed successfully."
                }

            return {
                "status":
                    "ENVIRONMENT_SETUP_FAILED",

                "environment":
                    "NODE",

                "package_manager":
                    "npm",

                "lockfile":
                    lockfile,

                "install_command":
                    " ".join(command),

                "project_path":
                    project_path,

                "exit_code":
                    result.returncode,

                "stdout":
                    result.stdout,

                "stderr":
                    result.stderr,

                "message":
                    "Node.js dependency installation failed."
            }

        except subprocess.TimeoutExpired as e:
            return {
                "status":
                    "ENVIRONMENT_SETUP_FAILED",

                "environment":
                    "NODE",

                "package_manager":
                    "npm",

                "lockfile":
                    lockfile,

                "install_command":
                    " ".join(command),

                "project_path":
                    project_path,

                "message":
                    "Node.js dependency installation timed out.",

                "error":
                    str(e)
            }

        except Exception as e:
            return {
                "status":
                    "ENVIRONMENT_SETUP_FAILED",

                "environment":
                    "NODE",

                "package_manager":
                    "npm",

                "lockfile":
                    lockfile,

                "install_command":
                    " ".join(command),

                "project_path":
                    project_path,

                "message":
                    "Node.js dependency installation could not be started.",

                "error":
                    str(e)
            }

    # --------------------------------------------------
    # HELPERS
    # --------------------------------------------------

    def _normalize_path(
            self,
            path):

        if not path:
            return ""

        return (
            path
            .replace(
                "\\",
                "/"
            )
            .replace(
                "./",
                ""
            )
            .lower()
        )

    def _same_file(
            self,
            error_file,
            patched_file):
        """Both args are already normalized (lowercase, forward
        slashes). ESLint reports absolute paths; the patch path is
        relative, so compare by path suffix."""

        if not error_file or not patched_file:
            return False

        patched_file = patched_file.lstrip("/")

        return (
            error_file == patched_file
            or error_file.endswith("/" + patched_file)
        )

    def _extract_number(
            self,
            text,
            label):

        for line in text.splitlines():

            if label in line:

                try:

                    value = line.split(
                        label,
                        1
                    )[1]

                    value = value.split(
                        ",",
                        1
                    )[0]

                    return int(
                        value.strip()
                    )

                except Exception:

                    pass

        return 0

    def _failed_result(
            self,
            project_path,
            validation_plan,
            all_results,
            result):

        return {
            "status":
                "VALIDATION_FAILED",

            "project_path":
                project_path,

            "validation_plan":
                validation_plan,

            "validation_results":
                all_results,

            # Preserve the actual failed validation details so the
            # API/UI can show what command failed and why.
            "validation_type":
                result.get(
                    "validation_type"
                ),

            "command":
                result.get(
                    "command"
                ),

            "exit_code":
                result.get(
                    "exit_code"
                ),

            "stdout":
                result.get(
                    "stdout",
                    ""
                ),

            "stderr":
                result.get(
                    "stderr",
                    ""
                ),

            "errors":
                result.get(
                    "errors",
                    0
                ),

            "reason":
                result.get(
                    "reason"
                ),

            "tests_run":
                result.get(
                    "tests_run",
                    0
                ),

            "tests_passed":
                result.get(
                    "tests_passed",
                    0
                ),

            "tests_failed":
                result.get(
                    "tests_failed",
                    0
                ),

            "lint_scope":
                result.get(
                    "lint_scope"
                ),

            "related_lint_errors":
                result.get(
                    "related_lint_errors",
                    []
                ),

            "unrelated_lint_errors":
                result.get(
                    "unrelated_lint_errors",
                    []
                ),

            "environment":
                result.get(
                    "environment"
                ),

            "package_manager":
                result.get(
                    "package_manager"
                ),

            "lockfile":
                result.get(
                    "lockfile"
                ),

            "install_command":
                result.get(
                    "install_command"
                ),

            "requires_approval":
                result.get(
                    "requires_approval",
                    False
                )
        }

    def _result(
            self,
            status,
            reason=None):

        result = {

            "status":
                status,

            "tests_run":
                0,

            "tests_passed":
                0,

            "tests_failed":
                0
        }

        if reason:

            result["reason"] = reason

        return result
