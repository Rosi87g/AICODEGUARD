import os
import re


class RootCauseAgent:

    def analyze(
            self,
            incident,
            code_result,
            log_result):

        evidence = []

        root_cause = None
        confidence = 0.0

        # --------------------------------------------------
        # Test failure evidence
        # --------------------------------------------------

        failure_summary = log_result.get(
            "failure_summary"
        )

        if failure_summary:

            evidence.append({
                "source": "TEST_FAILURE",
                "details": failure_summary
            })

        # --------------------------------------------------
        # Code analysis evidence
        # --------------------------------------------------

        findings = code_result.get(
            "findings",
            []
        )

        for finding in findings:

            evidence.append({
                "source": "CODE_ANALYSIS",
                "file": finding.get("file"),
                "type": finding.get("type"),
                "message": finding.get("message")
            })

        # --------------------------------------------------
        # Search project source code
        # --------------------------------------------------

        project_path = code_result.get(
            "project_path"
        )

        if not project_path:

            return {
                "status": "ROOT_CAUSE_NOT_IDENTIFIED",
                "root_cause": None,
                "confidence": 0.0,
                "evidence": evidence
            }

        source_files = []

        for root, dirs, files in os.walk(
            project_path
        ):

            dirs[:] = [
                d for d in dirs
                if d not in {
                    "node_modules",
                    ".git",
                    "target",
                    "dist",
                    "build",
                    "__pycache__",
                    ".venv",
                    "venv"
                }
            ]

            for file in files:

                extension = os.path.splitext(
                    file
                )[1].lower()

                if extension in {
                    ".java",
                    ".js",
                    ".jsx",
                    ".ts",
                    ".tsx",
                    ".py"
                }:

                    source_files.append(
                        os.path.join(
                            root,
                            file
                        )
                    )

        # --------------------------------------------------
        # Look for obvious arithmetic bug
        # --------------------------------------------------

        for file_path in source_files:

            try:

                with open(
                    file_path,
                    "r",
                    encoding="utf-8"
                ) as f:

                    source = f.read()

                relative_path = os.path.relpath(
                    file_path,
                    project_path
                )

                # Detect price + quantity pattern
                if (
                    "getPrice()" in source
                    and "getQuantity()" in source
                    and re.search(
                        r"getPrice\(\)\s*\+\s*getQuantity\(\)",
                        source
                    )
                ):

                    root_cause = (
                        "Order total is calculated using "
                        "price + quantity instead of "
                        "price * quantity."
                    )

                    confidence = 0.98

                    evidence.append({
                        "source": "SOURCE_CODE",
                        "file": relative_path,
                        "details": (
                            "Detected price + quantity "
                            "arithmetic expression."
                        )
                    })

                    break

                # Detect JavaScript price + quantity
                if (
                    "price" in source
                    and "quantity" in source
                    and re.search(
                        r"\bprice\b\s*\+\s*\bquantity\b",
                        source
                    )
                ):

                    root_cause = (
                        "Order total appears to be calculated "
                        "using price + quantity instead of "
                        "price * quantity."
                    )

                    confidence = 0.95

                    evidence.append({
                        "source": "SOURCE_CODE",
                        "file": relative_path,
                        "details": (
                            "Detected price + quantity "
                            "arithmetic expression."
                        )
                    })

                    break

            except Exception as e:

                evidence.append({
                    "source": "SOURCE_READ_ERROR",
                    "file": os.path.relpath(
                        file_path,
                        project_path
                    ),
                    "details": str(e)
                })

        # --------------------------------------------------
        # Final result
        # --------------------------------------------------

        if root_cause:

            status = "ROOT_CAUSE_IDENTIFIED"

        else:

            status = "ROOT_CAUSE_NOT_IDENTIFIED"

        return {
            "status": status,
            "root_cause": root_cause,
            "confidence": confidence,
            "evidence": evidence
        }