import json
import re

from ai.agent_runtime import run_agent
from tools.project_tool import ProjectTool


class InvestigatorAgent:

    async def investigate(
        self,
        incident: dict,
        project_path: str
    ):

        project_tool = ProjectTool(project_path)

        project_info = project_tool.get_project_info()

        prompt = f"""
You are the primary software debugging investigator for CodeGuard.

Investigate the following software incident by inspecting the ACTUAL
repository using the available repository tools.

INCIDENT
--------
Incident ID: {incident.get("incident_id")}
Title: {incident.get("title")}
Description: {incident.get("description")}

PROJECT
-------
{project_info}

Repository:
{project_path}

============================================================
INVESTIGATION REQUIREMENTS
============================================================

You MUST:

1. Understand the reported incident.
2. Inspect the actual repository.
3. Search for relevant files and symbols.
4. Read the relevant source files.
5. Trace the relevant data flow or control flow.
6. Compare the reported behavior with the current implementation.
7. Determine whether the defect STILL EXISTS.
8. Identify ONE primary root cause.
9. Support the root cause with concrete source-code evidence.
10. Identify the exact affected file.
11. Identify the exact line number where the defect occurs.
12. Include the relevant source-code snippet.
13. Give confidence between 0 and 1.
14. Recommend the smallest safe correction.
15. If the issue is still present, propose an exact source patch.

DO NOT modify any files.

============================================================
IMPORTANT: ALREADY RESOLVED
============================================================

Before proposing a fix, determine whether the reported issue is
already fixed in the current repository.

If the current repository already contains the correct implementation,
return:

status = "ALREADY_RESOLVED"

Do NOT generate a patch in that case.

Explain:

- what the reported problem was
- what the current code contains
- why the current code is correct
- concrete repository evidence
- confidence

============================================================
IMPORTANT: ROOT CAUSE
============================================================

Return exactly ONE primary root cause.

Do NOT combine multiple hypotheses.

Do NOT write things such as:

"X happens, or Y happens, or Z happens."

Do not speculate.

Do not blame:

- type coercion
- null values
- race conditions
- APIs
- databases
- authentication
- caching
- network problems

unless the actual repository evidence proves that.

The root cause must be directly supported by code that you actually read.

============================================================
IMPORTANT: PATCH
============================================================

If the issue is still present, generate a proposed patch.

The patch MUST be based on actual source code that you read.

The patch must contain:

- exact relative file path
- operation
- exact old source text
- exact replacement source text
- exact line number
- reason for the change

The "old" text MUST actually exist in the repository.

The "new" text must represent the smallest safe correction.

Do NOT invent an entire file.

Do NOT rewrite unrelated code.

Do NOT change formatting unnecessarily.

Prefer a small localized replacement.

============================================================
IMPORTANT: EVIDENCE
============================================================

Evidence MUST be structured.

Each evidence item must contain:

"file"
"line"
"content"

The "content" field must contain actual source code from the repository.

Do not describe code that you did not read.

============================================================
OUTPUT
============================================================

Return ONLY valid JSON.

No markdown.
No ```json.
No explanation outside JSON.

If the issue is still present, use exactly this structure:

{{
    "status": "INVESTIGATION_COMPLETED",

    "summary": "Short factual investigation summary.",

    "root_cause": "One specific evidence-backed root cause.",

    "confidence": 0.95,

    "affected_files": [
        "relative/path/to/file"
    ],

    "evidence": [
        {{
            "file": "relative/path/to/file",
            "line": 123,
            "content": "actual source code from the repository"
        }}
    ],

    "recommended_fix": "Smallest safe fix.",

    "proposed_patch": {{
        "file": "relative/path/to/file",
        "operation": "REPLACE",
        "line": 123,
        "old": "exact source code that currently exists",
        "new": "exact replacement source code",
        "reason": "Why this exact replacement fixes the root cause."
    }}
}}

If already fixed, use exactly this structure:

{{
    "status": "ALREADY_RESOLVED",

    "summary": "The reported issue is already fixed in the current repository.",

    "root_cause": "The reported issue was previously caused by incorrect implementation.",

    "confidence": 0.98,

    "affected_files": [
        "relative/path/to/file"
    ],

    "evidence": [
        {{
            "file": "relative/path/to/file",
            "line": 123,
            "content": "actual corrected source code"
        }}
    ],

    "recommended_fix": "No fix required because the current implementation is already correct.",

    "proposed_patch": null
}}

FINAL RULE:

Your conclusion must be based on the current repository state,
not on assumptions about what the code might contain.
"""

        result = await run_agent(
            prompt,
            project_path
        )

        result = result.strip()

        # Remove accidental markdown fences.
        result = re.sub(
            r"^```json\s*",
            "",
            result,
            flags=re.IGNORECASE
        )

        result = re.sub(
            r"^```\s*",
            "",
            result
        )

        result = re.sub(
            r"\s*```$",
            "",
            result
        )

        result = result.strip()

        try:

            parsed = json.loads(result)

        except json.JSONDecodeError as e:

            # Try extracting the JSON object.
            start = result.find("{")
            end = result.rfind("}")

            if start != -1 and end != -1 and end > start:

                candidate = result[start:end + 1]

                try:
                    parsed = json.loads(candidate)

                except json.JSONDecodeError:
                    raise RuntimeError(
                        "AI returned invalid structured output.\n"
                        f"JSON ERROR: {e}\n"
                        f"RAW OUTPUT:\n{result}"
                    )

            else:

                raise RuntimeError(
                    "AI returned invalid structured output.\n"
                    f"JSON ERROR: {e}\n"
                    f"RAW OUTPUT:\n{result}"
                )

        # --------------------------------------------------
        # Normalize field names.
        # --------------------------------------------------

        if not parsed.get("affected_files"):
            parsed["affected_files"] = []

        if not parsed.get("evidence"):
            parsed["evidence"] = []

        if not parsed.get("recommended_fix"):
            parsed["recommended_fix"] = ""

        # Keep backward compatibility with FixAgent.
        parsed["relevant_files"] = parsed.get(
            "affected_files",
            []
        )

        # --------------------------------------------------
        # Validate ALREADY_RESOLVED response.
        # --------------------------------------------------

        if parsed.get("status") == "ALREADY_RESOLVED":

            parsed["proposed_patch"] = None

            return parsed

        # --------------------------------------------------
        # Validate investigation result.
        # --------------------------------------------------

        if parsed.get("status") != "INVESTIGATION_COMPLETED":

            parsed["status"] = "INVESTIGATION_FAILED"

            parsed["proposed_patch"] = None

            return parsed

        if not parsed.get("root_cause"):

            raise RuntimeError(
                "Investigation completed without a root cause."
            )

        if not parsed.get("affected_files"):

            raise RuntimeError(
                "Investigation completed without affected files."
            )

        if not parsed.get("evidence"):

            raise RuntimeError(
                "Investigation completed without repository evidence."
            )

        # --------------------------------------------------
        # Validate proposed patch structure.
        # --------------------------------------------------

        patch = parsed.get("proposed_patch")

        if patch:

            required_patch_fields = [
                "file",
                "operation",
                "old",
                "new"
            ]

            missing = [
                field
                for field in required_patch_fields
                if not patch.get(field)
            ]

            if missing:

                raise RuntimeError(
                    "AI proposed an incomplete patch. "
                    f"Missing fields: {missing}"
                )

            if patch.get("operation") != "REPLACE":

                raise RuntimeError(
                    "Only REPLACE patches are currently supported."
                )

        return parsed