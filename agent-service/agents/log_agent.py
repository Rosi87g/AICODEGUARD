import os
import shutil
import subprocess


class LogAgent:

    def analyze(self, incident):

        project_path = incident.get("repository_path")

        if not project_path:
            return {
                "status": "PROJECT_PATH_MISSING",
                "project_path": None,
                "command": None,
                "exit_code": None,
                "stdout": "",
                "stderr": "",
                "tests_run": 0,
                "tests_failed": 0,
                "failure_summary": None
            }

        if not os.path.exists(project_path):
            return {
                "status": "PROJECT_NOT_FOUND",
                "project_path": project_path,
                "command": None,
                "exit_code": None,
                "stdout": "",
                "stderr": "",
                "tests_run": 0,
                "tests_failed": 0,
                "failure_summary": None
            }

        # -----------------------------------------------
        # Detect Maven project
        # -----------------------------------------------

        pom_file = os.path.join(
            project_path,
            "pom.xml"
        )

        if os.path.exists(pom_file):
            return self.run_maven(project_path)

        # -----------------------------------------------
        # Detect Node.js projects
        # -----------------------------------------------

        node_projects = self.find_node_projects(
            project_path
        )

        if node_projects:

            return self.run_node_projects(
                project_path,
                node_projects
            )

        return {
            "status": "UNSUPPORTED_PROJECT",
            "project_path": project_path,
            "command": None,
            "exit_code": None,
            "stdout": "",
            "stderr": "",
            "tests_run": 0,
            "tests_failed": 0,
            "failure_summary": (
                "Could not detect Maven or Node.js project."
            )
        }

    # ===================================================
    # Find Node.js projects
    # ===================================================

    def find_node_projects(self, project_path):

        node_projects = []

        for root, dirs, files in os.walk(project_path):

            # Ignore unnecessary directories
            dirs[:] = [
                d for d in dirs
                if d not in {
                    "node_modules",
                    ".git",
                    "dist",
                    "build",
                    ".next",
                    "coverage"
                }
            ]

            if "package.json" in files:

                package_path = os.path.join(
                    root,
                    "package.json"
                )

                node_projects.append(
                    package_path
                )

        return node_projects

    # ===================================================
    # Run Node projects
    # ===================================================

    def run_node_projects(
            self,
            project_path,
            node_projects):

        npm_command = (
            shutil.which("npm.cmd")
            or shutil.which("npm")
        )

        if npm_command is None:

            return {
                "status": "NPM_NOT_FOUND",
                "project_path": project_path,
                "command": "npm test",
                "exit_code": None,
                "stdout": "",
                "stderr": (
                    "npm executable was not found "
                    "in the Python process PATH."
                ),
                "tests_run": 0,
                "tests_failed": 0,
                "failure_summary": (
                    "npm executable not found"
                )
            }

        all_stdout = []
        all_stderr = []
        commands = []

        total_tests_run = 0
        total_tests_failed = 0

        overall_exit_code = 0

        for package_file in node_projects:

            package_dir = os.path.dirname(
                package_file
            )

            relative_dir = os.path.relpath(
                package_dir,
                project_path
            )

            print()
            print("========================================")
            print("LOG AGENT - NODE PROJECT")
            print("PROJECT:", relative_dir)
            print("PACKAGE:", package_file)
            print("========================================")

            # -------------------------------------------
            # Check package.json scripts
            # -------------------------------------------

            has_test_script = self.has_test_script(
                package_file
            )

            if not has_test_script:

                print(
                    "NO TEST SCRIPT:",
                    relative_dir
                )

                all_stdout.append(
                    f"[{relative_dir}] "
                    f"No test script defined."
                )

                continue

            command = [
                npm_command,
                "test",
                "--",
                "--runInBand"
            ]

            commands.append(
                f"cd {relative_dir} && npm test -- --runInBand"
            )

            result = self.execute_command(
                package_dir,
                command
            )

            stdout = result["stdout"]
            stderr = result["stderr"]

            all_stdout.append(
                f"\n===== {relative_dir} =====\n"
                f"{stdout}"
            )

            all_stderr.append(
                f"\n===== {relative_dir} =====\n"
                f"{stderr}"
            )

            tests_run = self.extract_number(
                stdout + "\n" + stderr,
                "Tests:"
            )

            tests_failed = self.extract_number(
                stdout + "\n" + stderr,
                "Failures:"
            )

            total_tests_run += tests_run
            total_tests_failed += tests_failed

            if result["exit_code"] != 0:

                overall_exit_code = (
                    result["exit_code"]
                )

        # -----------------------------------------------
        # Determine overall status
        # -----------------------------------------------

        if not commands:

            return {
                "status": "NO_TEST_SCRIPT",
                "project_path": project_path,
                "command": None,
                "exit_code": 0,
                "stdout": "\n".join(
                    all_stdout
                ),
                "stderr": "\n".join(
                    all_stderr
                ),
                "tests_run": 0,
                "tests_failed": 0,
                "failure_summary": (
                    "Node.js projects detected, "
                    "but no package.json contains "
                    "a test script."
                )
            }

        if overall_exit_code == 0:

            status = "TESTS_PASSED"

        else:

            status = "TESTS_FAILED"

        combined_output = (
            "\n".join(all_stdout)
            + "\n"
            + "\n".join(all_stderr)
        )

        failure_summary = self.extract_failure(
            combined_output
        )

        return {
            "status": status,
            "project_path": project_path,
            "command": " | ".join(commands),
            "exit_code": overall_exit_code,
            "stdout": "\n".join(all_stdout),
            "stderr": "\n".join(all_stderr),
            "tests_run": total_tests_run,
            "tests_failed": total_tests_failed,
            "failure_summary": failure_summary
        }

    # ===================================================
    # Check package.json test script
    # ===================================================

    def has_test_script(self, package_file):

        try:

            import json

            with open(
                package_file,
                "r",
                encoding="utf-8"
            ) as file:

                package_data = json.load(file)

            scripts = package_data.get(
                "scripts",
                {}
            )

            return bool(
                scripts.get("test")
            )

        except Exception:

            return False

    # ===================================================
    # Maven
    # ===================================================

    def run_maven(self, project_path):

        maven_command = self.find_maven()

        if maven_command is None:

            return {
                "status": "MAVEN_NOT_FOUND",
                "project_path": project_path,
                "command": "mvn clean test",
                "exit_code": None,
                "stdout": "",
                "stderr": (
                    "Maven executable was not found "
                    "in the Python process PATH."
                ),
                "tests_run": 0,
                "tests_failed": 0,
                "failure_summary": (
                    "Maven executable not found"
                )
            }

        command = [
            maven_command,
            "clean",
            "test"
        ]

        return self.execute_tests(
            project_path,
            command,
            "MAVEN"
        )

    # ===================================================
    # Generic command execution
    # ===================================================

    def execute_command(
            self,
            working_directory,
            command):

        try:

            result = subprocess.run(
                command,
                cwd=working_directory,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=120
            )

            return {
                "exit_code": result.returncode,
                "stdout": result.stdout or "",
                "stderr": result.stderr or ""
            }

        except subprocess.TimeoutExpired as e:

            return {
                "exit_code": -1,
                "stdout": e.stdout or "",
                "stderr": (
                    e.stderr or ""
                ) + "\nTest execution timed out."
            }

        except Exception as e:

            return {
                "exit_code": -1,
                "stdout": "",
                "stderr": str(e)
            }

    # ===================================================
    # Maven / generic test execution
    # ===================================================

    def execute_tests(
            self,
            project_path,
            command,
            tool_name):

        print()
        print("========================================")
        print("LOG AGENT")
        print("PROJECT:", project_path)
        print("TOOL:", tool_name)
        print("COMMAND:", " ".join(command))
        print("========================================")

        result = self.execute_command(
            project_path,
            command
        )

        stdout = result["stdout"]
        stderr = result["stderr"]

        combined_output = (
            stdout +
            "\n" +
            stderr
        )

        tests_run = self.extract_number(
            combined_output,
            "Tests run:"
        )

        tests_failed = self.extract_number(
            combined_output,
            "Failures:"
        )

        failure_summary = self.extract_failure(
            combined_output
        )

        if result["exit_code"] == 0:
            status = "TESTS_PASSED"
        else:
            status = "TESTS_FAILED"

        print()
        print(
            "EXIT CODE:",
            result["exit_code"]
        )
        print(
            "TESTS RUN:",
            tests_run
        )
        print(
            "TESTS FAILED:",
            tests_failed
        )
        print(
            "FAILURE:",
            failure_summary
        )
        print(
            "STATUS:",
            status
        )

        return {
            "status": status,
            "project_path": project_path,
            "command": " ".join(command),
            "exit_code": result["exit_code"],
            "stdout": stdout,
            "stderr": stderr,
            "tests_run": tests_run,
            "tests_failed": tests_failed,
            "failure_summary": failure_summary
        }

    # ===================================================
    # Maven detection
    # ===================================================

    def find_maven(self):

        for command in [
            "mvn.cmd",
            "mvn"
        ]:

            path = shutil.which(command)

            if path:
                return path

        return None

    # ===================================================
    # Extract test count
    # ===================================================

    def extract_number(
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

    # ===================================================
    # Extract failure
    # ===================================================

    def extract_failure(self, text):

        for line in text.splitlines():

            if (
                "expected:" in line.lower()
                and "but was:" in line.lower()
            ):

                return line.strip()

        for line in text.splitlines():

            if (
                "FAIL" in line
                or "failed" in line.lower()
                or "error" in line.lower()
            ):

                if len(line.strip()) < 500:

                    return line.strip()

        return None