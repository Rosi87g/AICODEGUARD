import json
import os
import re
from typing import Any, Dict, List

from google import genai
from google.genai import types
from dotenv import load_dotenv

from ai.gemini_pool import get_gemini_pool
from tools.file_tool import FileTool
from tools.search_tool import SearchTool

load_dotenv()


class TestGenerationAgent:
    """
    Generates one regression-test patch for an already verified source fix.

    The agent never edits the repository. It inspects the real project,
    identifies the existing test framework/style, and returns a CREATE or
    REPLACE patch for the regression test. The orchestrator treats failure to
    generate a safe regression test as a failed fix package, so a source-only
    patch is never presented for approval.
    """

    def __init__(self):
        self.pool = get_gemini_pool()
        self.model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

    @staticmethod
    def _parse_json(text: str) -> Dict[str, Any]:
        value = (text or "").strip()
        if value.startswith("```"):
            lines = value.splitlines()
            if lines and lines[0].strip().startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            value = "\n".join(lines).strip()
            if value.lower().startswith("json"):
                value = value[4:].lstrip()
        try:
            parsed = json.loads(value)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

        repaired = []
        inside = False
        escaped = False
        for char in value:
            if escaped:
                repaired.append(char)
                escaped = False
                continue
            if char == "\\":
                repaired.append(char)
                escaped = True
                continue
            if char == '"':
                inside = not inside
                repaired.append(char)
                continue
            if inside:
                if char == "\n":
                    repaired.append("\\n")
                    continue
                if char == "\r":
                    repaired.append("\\r")
                    continue
                if char == "\t":
                    repaired.append("\\t")
                    continue
            repaired.append(char)

        parsed = json.loads("".join(repaired))
        if not isinstance(parsed, dict):
            raise ValueError("Test generator response must be a JSON object.")
        return parsed

    @staticmethod
    def _candidate_test_files(files: List[str]) -> List[str]:
        patterns = (
            "/test/", "\\test\\", "/tests/", "\\tests\\",
            ".tests/", ".tests\\", ".test.", ".spec.", "_test.", "test_",
            "tests.cs", "test.cs", "tests.java", "test.java",
        )
        result = []
        for path in files:
            lowered = path.lower().replace("\\", "/")
            if any(pattern in lowered for pattern in patterns):
                result.append(path)
        return result[:20]

    @staticmethod
    def _collect_related_source_files(
        source_patches: List[Dict[str, Any]],
        all_files: List[str],
        file_tool: FileTool,
        extra_contents: List[Dict[str, str]] | None = None,
        extra_paths: List[str] | None = None,
    ) -> tuple[List[Dict[str, str]], List[Dict[str, str]]]:
        patched_contents: List[Dict[str, str]] = []
        related_contents: List[Dict[str, str]] = []
        seen: set[str] = set()
        normalized_all = {f.replace("\\", "/").lower(): f for f in all_files}
        import_candidates: List[str] = []

        def extract_imports(rel_path: str, content: str):
            base_dir = os.path.dirname(rel_path).replace("\\", "/")
            for match in re.findall(r"""(?:from|require\s*\()\s*['"](\.[^'"]+)['"]""", content):
                joined = os.path.normpath(os.path.join(base_dir, match)).replace("\\", "/").lower()
                for ext in ("", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".py", "/index.js", "/index.ts"):
                    cand = joined + ext
                    if cand in normalized_all and cand not in seen:
                        import_candidates.append(normalized_all[cand])
                        break

            for norm_f, orig_f in normalized_all.items():
                if norm_f in seen:
                    continue
                stem = os.path.splitext(os.path.basename(norm_f))[0]
                if len(stem) >= 4 and re.search(rf"\b{re.escape(stem)}\b", content, re.IGNORECASE):
                    import_candidates.append(orig_f)

        # 1. Read full content of every patched source file
        for sp in source_patches:
            rel_path = str(sp.get("file") or "").strip()
            if not rel_path:
                continue
            norm = rel_path.replace("\\", "/").lower()
            if norm in seen:
                continue
            seen.add(norm)
            try:
                content = file_tool.read_file(rel_path)
                patched_contents.append({"file": rel_path, "content": content[:12000]})
                extract_imports(rel_path, content)
            except Exception:
                continue

        # 2. Include files traced during investigation & imports from existing test files
        for ep in (extra_paths or []):
            norm = str(ep or "").replace("\\", "/").lower()
            if norm in normalized_all and norm not in seen:
                import_candidates.append(normalized_all[norm])

        for sample in (extra_contents or []):
            s_path = str(sample.get("file") or "")
            s_content = str(sample.get("content") or "")
            if s_path and s_content:
                extract_imports(s_path, s_content)

        for rel in import_candidates:
            if len(related_contents) >= 6:
                break
            norm = rel.replace("\\", "/").lower()
            if norm in seen:
                continue
            seen.add(norm)
            try:
                content = file_tool.read_file(rel)
                related_contents.append({"file": rel, "content": content[:8000]})
            except Exception:
                continue

        return patched_contents, related_contents

    def generate(self, investigation: Dict[str, Any], source_patch: Any, project_path: str) -> Dict[str, Any]:
        if not project_path:
            return self._failed("Project path is missing.")
        if isinstance(source_patch, dict):
            source_patches = [source_patch]
        elif isinstance(source_patch, list) and source_patch:
            source_patches = [item for item in source_patch if isinstance(item, dict)]
        else:
            return self._failed("Source patch is missing.")
        if not source_patches:
            return self._failed("Source patch bundle is empty.")

        file_tool = FileTool(project_path)
        search_tool = SearchTool(project_path)

        files = file_tool.list_files(max_files=500)
        test_files = self._candidate_test_files(files)

        manifests = []
        manifest_names = {
            "package.json", "pom.xml", "build.gradle", "build.gradle.kts",
            "pyproject.toml", "pytest.ini", "requirements.txt",
            "go.mod", "Cargo.toml", "composer.json",
        }
        manifest_candidates = [
            f for f in files
            if os.path.basename(f) in manifest_names or f.lower().endswith((".csproj", ".sln"))
        ]
        for candidate in manifest_candidates[:6]:
            try:
                content = file_tool.read_file(candidate)
                manifests.append({"file": candidate, "content": content[:12000]})
            except Exception:
                pass

        # Read a small amount of existing test code to preserve the project's
        # actual conventions instead of inventing a new testing style.
        test_samples = []
        for path in test_files[:4]:
            try:
                content = file_tool.read_file(path)
                test_samples.append({"file": path, "content": content[:8000]})
            except Exception:
                continue

        search_results = []
        for query in ("describe(", "it(", "test(", "@Test", "[Fact]", "[Theory]", "[Test]", "[TestMethod]", "pytest", "def test_", "func Test"):
            try:
                result = search_tool.search(query, max_results=8)
                if result:
                    search_results.extend(result)
                    if len(search_results) >= 20:
                        break
            except Exception:
                continue

        traced_paths = [
            str(item.get("file"))
            for item in (investigation.get("flow_trace") or []) + (investigation.get("evidence") or [])
            if isinstance(item, dict) and item.get("file")
        ]
        source_file_contents, related_source_files = self._collect_related_source_files(
            source_patches,
            files,
            file_tool,
            extra_contents=test_samples,
            extra_paths=traced_paths,
        )

        root_cause = str(investigation.get("root_cause") or "").strip()
        symptom = str(investigation.get("symptom_explanation") or investigation.get("summary") or "").strip()
        source_patch_text = json.dumps(source_patches, indent=2)

        prompt = f"""
You are CodeGuard's Regression Test Generation Agent.

A verified source-code fix has already been generated for a real software incident.
Your job is to add ONE regression test that would fail before this source fix and pass after it.

PROJECT PATH:
{project_path}

PRIMARY ROOT CAUSE:
{root_cause}

REPORTED SYMPTOM / EXPLANATION:
{symptom}

SOURCE PATCHES:
{source_patch_text}

FULL PATCHED SOURCE FILES:
{json.dumps(source_file_contents, indent=2)}

RELATED SOURCE FILES / IMPORTED MODULES:
{json.dumps(related_source_files, indent=2)}

PROJECT MANIFESTS:
{json.dumps(manifests, indent=2)}

EXISTING TEST FILES / EXAMPLES:
{json.dumps(test_samples, indent=2)}

TEST-RELATED SEARCH RESULTS:
{json.dumps(search_results, indent=2)}

REQUIRED BEHAVIOR:
1. Use the project's EXISTING test framework and style.
2. Do not introduce a new test framework or dependency.
3. The test must specifically reproduce the reported regression.
4. The test must exercise the behavior changed by the source patch.
5. Prefer an existing test file when it is clearly the correct location.
6. If a new test file is required, return operation CREATE.
7. If an existing test file must be updated, return operation REPLACE with the exact current source.
8. The test must be deterministic and self-contained within the project's existing test infrastructure.
9. Do not invent APIs, functions, imports, selectors, routes, or helpers that are not supported by the supplied repository evidence.
10. Do not modify the source patch.
11. Return exactly ONE regression-test patch.

IMPORTANT:
The test is part of the same developer review package as the source fix.
If you cannot create a safe evidence-backed regression test, return status TEST_GENERATION_FAILED.

OUTPUT JSON ONLY:
{{
  "status": "TEST_PATCH_GENERATED" or "TEST_GENERATION_FAILED",
  "framework": "detected test framework",
  "test_name": "name of the regression test",
  "patch": {{
    "file": "repository-relative test file path",
    "operation": "CREATE" or "REPLACE",
    "old": "exact existing file content for REPLACE, empty string for CREATE",
    "new": "complete resulting test file content",
    "reason": "why this test reproduces the reported regression and protects the fix"
  }},
  "reason": "short explanation"
}}
"""

        try:
            response = self.pool.generate_content_sync(
                model=self.model,
                contents=[
                    types.Content(
                        role="user",
                        parts=[types.Part.from_text(text=prompt)],
                    )
                ],
                config=types.GenerateContentConfig(
                    temperature=0.1,
                    max_output_tokens=5000,
                    response_mime_type="application/json",
                ),
            )
            result = self._parse_json(response.text)
        except Exception as exc:
            return self._failed(f"Test generation model request failed: {exc}")

        if result.get("status") != "TEST_PATCH_GENERATED":
            return self._failed(str(result.get("reason") or "The AI could not generate a safe regression test."))

        patch = result.get("patch")
        if not isinstance(patch, dict):
            return self._failed("The AI did not return a regression-test patch.")

        file_path = str(patch.get("file") or "").strip()
        operation = str(patch.get("operation") or "").strip().upper()
        old = str(patch.get("old") or "")
        new = str(patch.get("new") or "")

        if not file_path:
            return self._failed("Regression test patch has no file path.")
        if operation not in {"CREATE", "REPLACE"}:
            return self._failed("Regression test patch must use CREATE or REPLACE.")
        if not new.strip():
            return self._failed("Regression test patch is empty.")
        if operation == "REPLACE" and not old.strip():
            return self._failed("REPLACE regression test patch must include existing source.")
        if operation == "CREATE" and old.strip():
            return self._failed("CREATE regression test patch must have an empty old value.")

        normalized = file_path.replace("\\", "/").lower()
        if not any(token in normalized for token in (
            "/test/", "/tests/", ".tests/", ".test.", ".spec.", "_test.", "test_",
            "tests.cs", "test.cs", "tests.java", "test.java",
        )):
            return self._failed("Generated file does not look like a regression-test file.")

        if operation == "REPLACE":
            try:
                current = file_tool.read_file(file_path)
            except Exception as exc:
                return self._failed(f"Regression test target could not be read: {exc}")
            if old not in current:
                return self._failed("Regression test old source does not match the current repository.")
            if old == new:
                return self._failed("Regression test patch does not change the source.")
        else:
            absolute = os.path.abspath(os.path.join(project_path, *file_path.replace("\\", "/").split("/")))
            root = os.path.abspath(project_path)
            if not (absolute == root or absolute.startswith(root + os.sep)):
                return self._failed("Regression test path is outside the registered project.")
            if os.path.exists(absolute):
                return self._failed("CREATE regression test target already exists; use REPLACE instead.")

        patch["file"] = file_path
        patch["operation"] = operation
        patch["old"] = old
        patch["new"] = new
        patch["reason"] = str(patch.get("reason") or result.get("reason") or "Regression test for the verified fix.")

        return {
            "status": "TEST_PATCH_GENERATED",
            "framework": result.get("framework"),
            "test_name": result.get("test_name"),
            "patch": patch,
            "reason": result.get("reason") or patch["reason"],
        }

    @staticmethod
    def _failed(reason: str) -> Dict[str, Any]:
        return {
            "status": "TEST_GENERATION_FAILED",
            "patch": None,
            "framework": None,
            "test_name": None,
            "reason": reason,
        }
