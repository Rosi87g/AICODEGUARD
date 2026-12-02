import os
import re
import json
import asyncio
import time
from datetime import datetime, timezone
from typing import Any, Dict, List

from google import genai
from google.genai import types
from dotenv import load_dotenv

from ai.gemini_pool import get_gemini_pool
from tools.file_tool import FileTool
from tools.search_tool import SearchTool
from runtime_registry import add_step, get_steps

load_dotenv()

ALLOWED_FINAL_STATUSES = (
    "INVESTIGATION_COMPLETED",
    "ALREADY_RESOLVED",
)

MIN_ROOT_CAUSE_CONFIDENCE = 0.80
MAX_ITERATIONS = 24
MAX_UNIQUE_SEARCHES = 12
MAX_GATE_REJECTIONS = 3
MAX_VERIFICATION_ROUNDS = 1
MAX_TOOL_CALLS = 35
MAX_FILE_SIZE = 24000

INTERNAL_RESPONSE_FIELDS = (
    "flow_trace",
    "symptom_explanation",
    "alternatives_ruled_out",
)

HEDGE_PATTERN = re.compile(
    r"\b(might|could be|could|maybe|may be|perhaps|possibly|"
    r"probably|presumably|likely|or rather)\b",
    re.IGNORECASE,
)

EXCLUDED_PATH_PARTS = (
    "/node_modules/",
    "/.git/",
    "/dist/",
    "/build/",
    "/target/",
    "/vendor/",
    "/__pycache__/",
    "/.next/",
    "/.nuxt/",
    "/coverage/",
    "/.venv/",
    "/venv/",
    "/bin/",
    "/obj/",
    "/.vs/",
    "/.idea/",
    "/out/",
    "/testresults/",
    ".min.",
)

SOURCE_PATH_KEYS = {
    "file",
    "path",
    "relative_path",
    "file_path",
    "filename",
    "source",
}

TEXT_SKIP_KEYS = {
    "content",
    "line",
    "match",
    "snippet",
    "preview",
    "message",
    "error",
    "text",
}

# Generic path detection. It intentionally does NOT depend on a fixed
# programming-language extension list.
GENERIC_PATH_PATTERN = re.compile(
    r"(?<![A-Za-z0-9_])((?:[A-Za-z]:[\\/])?[^\s<>\"']+[/\\][^\s<>\"']+)(?![A-Za-z0-9_])"
)


class AgentRuntime:
    def __init__(self, project_path: str, incident_id: int | None = None):
        self.project_path = project_path
        self.incident_id = incident_id
        self.file_tool = FileTool(project_path)
        self.search_tool = SearchTool(project_path)

        self.pool = get_gemini_pool()
        self.model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

    # --------------------------------------------------
    # PATH / DISCOVERY HELPERS
    # --------------------------------------------------

    @staticmethod
    def _norm_path(path: Any) -> str:
        value = str(path or "").strip().replace("\\", "/").lower()
        value = re.sub(r"^\./+", "", value)
        return value.lstrip("/")

    @classmethod
    def _same_path(cls, a: Any, b: Any) -> bool:
        left = cls._norm_path(a)
        right = cls._norm_path(b)
        if not left or not right:
            return False
        return left == right or left.endswith("/" + right) or right.endswith("/" + left)

    @classmethod
    def _is_excluded(cls, path: str) -> bool:
        normalized = "/" + cls._norm_path(path) + "/"
        return any(part in normalized for part in EXCLUDED_PATH_PARTS)

    @classmethod
    def _looks_like_project_file(cls, value: str) -> bool:
        if not isinstance(value, str):
            return False
        value = value.strip().strip("`'\"")
        if not value or cls._is_excluded(value):
            return False
        # A file can have no extension, e.g. Dockerfile, Makefile, routes,
        # or a framework-specific file. Do not require an extension.
        base = value.replace("\\", "/").rsplit("/", 1)[-1]
        return (
            "/" in value
            or "\\" in value
            or base in {
                "Dockerfile",
                "Makefile",
                "Jenkinsfile",
                "Procfile",
                "Gemfile",
                "Rakefile",
                "pom.xml",
                "build.gradle",
                "settings.gradle",
                "requirements.txt",
                "package.json",
                "go.mod",
                "Cargo.toml",
                "composer.json",
            }
        )

    @classmethod
    def _extract_project_files(cls, result: Any) -> Dict[str, str]:
        found: Dict[str, str] = {}

        def add(value: Any):
            if not isinstance(value, str):
                return
            candidate = value.strip().strip("`'\"")
            if not cls._looks_like_project_file(candidate):
                return
            normalized = cls._norm_path(candidate)
            if normalized and normalized not in found:
                found[normalized] = candidate

        def walk_text(text: str):
            for line in text.splitlines():
                line = line.strip()
                # Prefer a whole token at the beginning of a result line.
                token = line.split()[0] if line.split() else ""
                if token:
                    add(token.rstrip(":,;"))
                for match in GENERIC_PATH_PATTERN.findall(line):
                    add(match.rstrip(":,;"))

        def walk(obj: Any, depth: int = 0):
            if depth > 8:
                return
            if isinstance(obj, dict):
                for key, value in obj.items():
                    if key in SOURCE_PATH_KEYS:
                        add(value)
                    elif isinstance(value, (dict, list, tuple)):
                        walk(value, depth + 1)
                    elif isinstance(value, str) and key not in TEXT_SKIP_KEYS:
                        walk_text(value)
            elif isinstance(obj, (list, tuple)):
                for item in obj:
                    walk(item, depth + 1)
            elif isinstance(obj, str):
                walk_text(obj)

        walk(result)
        return found

    @classmethod
    def _unread_discovered(cls, discovered: Dict[str, str], files_read: Dict[str, str]) -> List[str]:
        result = []
        for normalized, original in discovered.items():
            if not any(cls._same_path(normalized, read) for read in files_read):
                result.append(original)
        return result

    @classmethod
    def _was_read(cls, path: Any, files_read: Dict[str, str]) -> bool:
        return any(cls._same_path(path, read) for read in files_read)

    @classmethod
    def _rank_unread_files(cls, files: Dict[str, str], incident_text: str) -> List[str]:
        """Rank discovered-but-unread files without assuming a language/framework."""
        terms = {
            token.lower()
            for token in re.findall(r"[A-Za-z0-9_]+", incident_text or "")
            if len(token) >= 4
        }

        scored = []
        for normalized, original in files.items():
            path = normalized.lower()
            score = 0

            # Prefer real source/config files over generated dependency metadata.
            if "package-lock" in path or "yarn.lock" in path or "pnpm-lock" in path:
                score -= 20
            if "/node_modules/" in path or "/vendor/" in path:
                score -= 50

            basename = path.rsplit("/", 1)[-1]
            for term in terms:
                if term in basename:
                    score += 8
                elif term in path:
                    score += 3

            # Shallower application files are generally more useful than generated trees.
            score -= path.count("/") * 0.2
            scored.append((score, original))

        scored.sort(key=lambda item: (-item[0], item[1].lower()))
        return [path for _, path in scored]

    # --------------------------------------------------
    # JSON HELPERS
    # --------------------------------------------------

    @staticmethod
    def _parse_final_json(text: str) -> Dict[str, Any]:
        """
        Parse Gemini JSON output robustly.

        Gemini may occasionally return raw newlines, carriage returns, or
        tabs inside JSON string values. Those characters make otherwise
        recoverable JSON fail json.loads(). Repair them locally so CodeGuard
        does not spend another Gemini request just to reformat JSON.
        """
        value = (text or "").strip()

        # Remove markdown code fences if Gemini wrapped the JSON in them.
        if value.startswith("```"):
            lines = value.splitlines()

            if lines and lines[0].strip().startswith("```"):
                lines = lines[1:]

            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]

            value = "\n".join(lines).strip()

            if value.lower().startswith("json"):
                value = value[4:].lstrip()

        # First attempt: normal JSON.
        try:
            parsed = json.loads(value)
            if not isinstance(parsed, dict):
                raise ValueError("Final response must be a JSON object.")
            return parsed
        except json.JSONDecodeError:
            pass

        # Second attempt: repair invalid escapes (e.g. Windows paths \s, \o),
        # unescaped inner quotes (e.g. class="hero"), and raw control characters.
        repaired = []
        inside_string = False
        escaped = False
        length = len(value)

        for idx, char in enumerate(value):
            if escaped:
                if char not in ('"', '\\', '/', 'b', 'f', 'n', 'r', 't', 'u'):
                    repaired.append('\\')
                repaired.append(char)
                escaped = False
                continue

            if char == "\\":
                repaired.append(char)
                escaped = True
                continue

            if char == '"':
                if inside_string:
                    # Look ahead past whitespace: a real closing quote in JSON
                    # is followed by ',', '}', ']', ':' or end-of-input.
                    look_idx = idx + 1
                    while look_idx < length and value[look_idx] in (' ', '\t', '\r', '\n'):
                        look_idx += 1
                    next_ch = value[look_idx] if look_idx < length else ""
                    if next_ch and next_ch not in (',', '}', ']', ':'):
                        repaired.append('\\"')
                        continue
                inside_string = not inside_string
                repaired.append(char)
                continue

            if inside_string:
                if char == "\n":
                    repaired.append("\\n")
                    continue

                if char == "\r":
                    repaired.append("\\r")
                    continue

                if char == "\t":
                    repaired.append("\\t")
                    continue

                if ord(char) < 32:
                    repaired.append("\\u%04x" % ord(char))
                    continue

            repaired.append(char)

        repaired_value = "".join(repaired)

        try:
            parsed = json.loads(repaired_value)
            if not isinstance(parsed, dict):
                raise ValueError("Final response must be a JSON object.")
            return parsed
        except json.JSONDecodeError:
            # Final fallback: extract the outer JSON object if Gemini added
            # surrounding prose. This is still local and does not call Gemini.
            start = repaired_value.find("{")
            end = repaired_value.rfind("}")

            if start >= 0 and end > start:
                candidate = repaired_value[start:end + 1]
                try:
                    parsed = json.loads(candidate)
                    if isinstance(parsed, dict):
                        return parsed
                except json.JSONDecodeError:
                    pass

            raise RuntimeError(
                "Gemini returned invalid structured output.\n"
                "RAW OUTPUT:\n" + value
            )

    def _candidate_file_paths(self, parsed: Dict[str, Any]) -> List[str]:
        """Collect source paths explicitly referenced by a candidate.

        These paths are treated as claims that must be hydrated locally before
        the final evidence gate. This is deterministic and does not require
        another Gemini call.
        """
        paths: List[str] = []

        def add(value: Any):
            if not isinstance(value, str):
                return
            value = value.strip().strip("`'\"")
            if value and self._looks_like_project_file(value) and value not in paths:
                paths.append(value)

        for key in ("affected_files",):
            value = parsed.get(key, [])
            if isinstance(value, list):
                for item in value:
                    if isinstance(item, str):
                        add(item)
                    elif isinstance(item, dict):
                        add(item.get("file"))

        evidence = parsed.get("evidence", [])
        if isinstance(evidence, list):
            for item in evidence:
                if isinstance(item, dict):
                    add(item.get("file"))

        trace = parsed.get("flow_trace", [])
        if isinstance(trace, list):
            for item in trace:
                if isinstance(item, dict):
                    add(item.get("file"))

        return paths

    def _hydrate_candidate_files(
        self,
        parsed: Dict[str, Any],
        files_read: Dict[str, str],
        discovered_files: Dict[str, str],
        file_cache: Dict[str, Any],
    ) -> List[str]:
        """Read candidate-referenced files locally before final validation.

        This is intentionally local/deterministic: it consumes no Gemini API
        request. If Gemini names the correct file, CodeGuard opens it itself.
        """
        hydrated: List[str] = []

        for candidate_path in self._candidate_file_paths(parsed):
            if self._was_read(candidate_path, files_read):
                continue

            normalized = self._norm_path(candidate_path)
            actual_path = discovered_files.get(normalized, candidate_path)

            # Handle equivalent paths discovered with a different prefix.
            if normalized not in discovered_files:
                for known_normalized, known_original in discovered_files.items():
                    if self._same_path(candidate_path, known_normalized):
                        actual_path = known_original
                        break

            try:
                raw_content = self.file_tool.read_file(actual_path)
                if isinstance(raw_content, dict) and raw_content.get("error"):
                    print("CANDIDATE FILE READ FAILED:", candidate_path, raw_content)
                    continue

                file_cache[self._norm_path(actual_path)] = raw_content
                files_read[self._norm_path(actual_path)] = actual_path
                discovered_files.setdefault(self._norm_path(actual_path), actual_path)
                hydrated.append(actual_path)
                print("CANDIDATE FILE AUTO-READ:", actual_path)
            except Exception as exc:
                print("CANDIDATE FILE READ FAILED:", candidate_path, str(exc))

        return hydrated

    # --------------------------------------------------
    # DETERMINISTIC COMPLETENESS GATE
    # --------------------------------------------------

    def _normalize_evidence(self, parsed: Dict[str, Any], files_read: Dict[str, str], file_cache: Dict[str, Any]) -> None:
        """Normalize shorthand evidence using only files already read by CodeGuard."""
        evidence = parsed.get("evidence")
        if not isinstance(evidence, list):
            return
        normalized = []
        for item in evidence:
            if isinstance(item, dict):
                normalized.append(item)
                continue
            if not isinstance(item, str):
                normalized.append(item)
                continue
            text = item.strip()
            matched_path = None
            for path in files_read.values():
                if self._same_path(path, text):
                    matched_path = path
                    break
            if not matched_path:
                candidates = []
                lowered = text.lower()
                for path in files_read.values():
                    basename = self._norm_path(path).rsplit("/", 1)[-1]
                    if basename and basename in lowered:
                        candidates.append(path)
                if len(candidates) == 1:
                    matched_path = candidates[0]
            if matched_path:
                actual = file_cache.get(self._norm_path(matched_path), "")
                if isinstance(actual, str) and actual:
                    normalized.append({"file": matched_path, "line": 1, "content": actual})
                    continue
            normalized.append(item)
        parsed["evidence"] = normalized


    @staticmethod
    def _meaningful_terms(text: str) -> set[str]:
        stop = {
            "the", "this", "that", "with", "from", "into", "because",
            "which", "when", "where", "while", "after", "before",
            "current", "reported", "issue", "problem", "code", "causes",
            "cause", "root", "still", "exists", "application", "users",
            "user", "data", "state", "value", "file", "function",
            "should", "must", "also", "only", "then", "than", "and",
            "for", "to", "of", "in", "on", "is", "are", "was", "be",
            "a", "an", "or", "as", "by", "it", "its", "not", "does",
            "do", "can", "may", "will", "using", "use", "used",
        }
        return {
            token.lower()
            for token in re.findall(r"[A-Za-z0-9_]+", text or "")
            if len(token) >= 4 and token.lower() not in stop
        }

    def _check_root_cause_fix_consistency(self, parsed: Dict[str, Any]) -> List[str]:
        problems: List[str] = []

        root = str(parsed.get("root_cause") or "").strip()
        fix = str(parsed.get("recommended_fix") or "").strip()

        if not root or not fix:
            return problems

        # One primary cause: reject language that clearly combines independent
        # competing diagnoses. A causal chain such as "A causes B" is allowed.
        competing_markers = (
            "another root cause",
            "second root cause",
            "independent issue",
            "separate issue",
            "or alternatively",
            "unrelated bug",
        )
        lowered_root = root.lower()
        if any(marker in lowered_root for marker in competing_markers):
            problems.append(
                "root_cause contains multiple competing diagnoses. Return exactly one primary root cause; move secondary candidates to alternatives_ruled_out."
            )

        lowered_fix = fix.lower()
        competing_fix_markers = (
            "or alternatively",
            "or refactor the entire",
        )
        if any(marker in lowered_fix for marker in competing_fix_markers):
            problems.append(
                "recommended_fix contains competing fixes. Return one smallest safe fix that directly addresses the primary root cause."
            )

        root_terms = self._meaningful_terms(root)
        fix_terms = self._meaningful_terms(fix)
        if root_terms and fix_terms:
            overlap = root_terms & fix_terms
            if not overlap:
                problems.append(
                    "recommended_fix does not directly reference the primary root-cause concept. Align the fix with the verified root cause."
                )

        alternatives = parsed.get("alternatives_ruled_out")
        if not isinstance(alternatives, list):
            return problems

        # Do not let alternatives silently become part of root_cause.
        for alternative in alternatives:
            if isinstance(alternative, str) and alternative.strip():
                alt = alternative.lower()
                if alt == lowered_root:
                    problems.append(
                        "alternatives_ruled_out repeats the primary root cause. Keep alternatives limited to other candidates that were actually ruled out."
                    )
                    break

        return problems

    def _check_final_answer(
        self,
        parsed: Dict[str, Any],
        files_read: Dict[str, str],
        discovered: Dict[str, str],
        tool_calls_total: int,
        file_cache: Dict[str, Any],
    ) -> List[str]:
        problems: List[str] = []

        if not isinstance(parsed, dict):
            return ["Final answer must be a JSON object."]

        status = parsed.get("status")
        if status not in ALLOWED_FINAL_STATUSES:
            problems.append("status must be INVESTIGATION_COMPLETED or ALREADY_RESOLVED.")

        if not files_read:
            problems.append("No source file was opened with read_file.")

        evidence = parsed.get("evidence")
        if not isinstance(evidence, list) or not evidence:
            problems.append("evidence must be a non-empty list.")
        else:
            for item in evidence:
                if not isinstance(item, dict):
                    problems.append("Each evidence item must be an object.")
                    continue
                cited = item.get("file")
                if not cited:
                    problems.append("Every evidence item needs a file.")
                elif not self._was_read(cited, files_read):
                    problems.append(f"Evidence cites '{cited}' but that file was not read.")
                else:
                    evidence_content = str(item.get("content") or "").strip()
                    actual_path = next(
                        (path for path in files_read.values()
                         if self._same_path(path, cited)),
                        None,
                    )
                    actual_content = file_cache.get(
                        self._norm_path(actual_path), ""
                    ) if actual_path else ""
                    if not evidence_content:
                        problems.append(
                            f"Evidence for '{cited}' must include concrete source content."
                        )
                    elif isinstance(actual_content, str):
                        compact_evidence = re.sub(r"\s+", " ", evidence_content).strip()
                        compact_actual = re.sub(r"\s+", " ", actual_content).strip()
                        if compact_evidence not in compact_actual:
                            problems.append(
                                f"Evidence content for '{cited}' does not match the actual source file."
                            )

        affected = parsed.get("affected_files")
        if not isinstance(affected, list) or not affected:
            problems.append("affected_files must be a non-empty list.")
        else:
            for path in affected:
                if isinstance(path, str) and not self._was_read(path, files_read):
                    problems.append(f"affected_files lists '{path}' but it was not read.")

        root_cause = parsed.get("root_cause")
        if not isinstance(root_cause, str) or not root_cause.strip():
            problems.append("root_cause must be a non-empty string.")
        else:
            hedge = HEDGE_PATTERN.search(root_cause)
            if hedge:
                problems.append(
                    f"root_cause contains speculative wording ('{hedge.group(0)}'). "
                    "Investigate until the code proves the conclusion."
                )

        if status == "INVESTIGATION_COMPLETED":
            problems.extend(self._check_root_cause_fix_consistency(parsed))
            try:
                confidence = float(parsed.get("confidence", 0))
            except (TypeError, ValueError):
                confidence = 0
            if confidence < MIN_ROOT_CAUSE_CONFIDENCE:
                problems.append("confidence is below the required 0.80 threshold.")

            if not isinstance(parsed.get("recommended_fix"), str) or not parsed.get("recommended_fix", "").strip():
                problems.append("recommended_fix must be a non-empty string.")

            trace = parsed.get("flow_trace")
            if not isinstance(trace, list) or len(trace) < 2:
                problems.append("flow_trace must contain at least 2 verified stages.")
            else:
                for step in trace:
                    if not isinstance(step, dict):
                        problems.append("Every flow_trace entry must be an object.")
                        continue
                    path = step.get("file")
                    if not path or not self._was_read(path, files_read):
                        problems.append(f"flow_trace references unread file '{path}'.")

            explanation = parsed.get("symptom_explanation")
            if not isinstance(explanation, str) or not explanation.strip():
                problems.append("symptom_explanation is required.")

            alternatives = parsed.get("alternatives_ruled_out")
            if not isinstance(alternatives, list):
                problems.append("alternatives_ruled_out must be a list.")

            # If search found several concrete project files, the model must
            # inspect more than one before declaring an active issue, unless
            # it genuinely only discovered one file.
            if len(discovered) >= 2 and len(files_read) < 2:
                problems.append(
                    "The investigation discovered multiple project files but read only one. "
                    "Trace the relevant callers, consumers, writers, or dependencies before finalizing."
                )

        # ALREADY_RESOLVED also requires proof, not just a claim.
        if status == "ALREADY_RESOLVED":
            if not isinstance(parsed.get("summary"), str) or not parsed.get("summary", "").strip():
                problems.append("summary is required for ALREADY_RESOLVED.")
            if not isinstance(parsed.get("recommended_fix"), str) or not parsed.get("recommended_fix", "").strip():
                problems.append("recommended_fix is required for ALREADY_RESOLVED.")

        if tool_calls_total < 2:
            problems.append("The investigation used fewer than two repository tool calls. Verify the code path before finalizing.")

        return problems

    @staticmethod
    def _rejection_message(problems: List[str], unread_files: List[str]) -> str:
        lines = [
            "FINAL ANSWER REJECTED. DO NOT REPEAT THE SAME CONCLUSION.",
            "The repository evidence is incomplete.",
            "",
        ]
        lines.extend(f"{i}. {problem}" for i, problem in enumerate(problems, 1))
        if unread_files:
            lines.append("")
            lines.append("Unread files discovered by search:")
            lines.extend(f"- {path}" for path in unread_files[:20])
        lines.extend(
            [
                "",
                "Continue investigating using read_file/search.",
                "Prefer read_file on already discovered relevant files before performing another broad search.",
                "Choose the next files by tracing the actual execution/data/control flow of the incident.",
                "Do not return final JSON until the evidence gap is closed.",
            ]
        )
        return "\n".join(lines)

    @staticmethod
    def _verification_message(files_read: List[str], unread_files: List[str]) -> str:
        lines = [
            "VERIFICATION REQUIRED.",
            "",
            "Do not assume your previous root cause is correct.",
            "1. Reconstruct the exact execution/data/control flow that produces the reported symptom.",
            "2. Check the code immediately before and after the suspected failure.",
            "3. Check writers, readers, consumers, callers, guards, callbacks, state updates, persistence, and error handling that can change the result.",
            "4. Look specifically for evidence that contradicts your current root cause.",
            "5. If any relevant stage is unverified, use read_file/search now.",
            "6. If the root cause is disproved, discard it and continue investigation.",
            "",
            "Files read so far: " + (", ".join(files_read) if files_read else "none"),
        ]
        if unread_files:
            lines.append("Unread discovered files: " + ", ".join(unread_files[:20]))
        lines.append("")
        lines.append("Only return final JSON when the root cause is directly supported by the inspected code and explains the reported symptom.")
        return "\n".join(lines)

    # --------------------------------------------------
    # MAIN AGENT LOOP
    # --------------------------------------------------

    async def chat(self, prompt: str) -> str:
        search_declaration = types.FunctionDeclaration(
            name="search",
            description=(
                "Search any text/source/config files in the real project repository for a symbol, "
                "keyword, filename, error message, API, variable, function, class, component, "
                "route, configuration key, or code pattern. Works across all languages."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "query": types.Schema(type=types.Type.STRING, description="Specific repository search query."),
                    "max_results": types.Schema(type=types.Type.INTEGER, description="Maximum results (up to 30)."),
                    "directory": types.Schema(type=types.Type.STRING, description="Optional subdirectory to scope search in large repos."),
                    "file_pattern": types.Schema(type=types.Type.STRING, description="Optional filename glob filter such as '*.cs' or '*.ts'."),
                },
                required=["query"],
            ),
        )

        list_files_declaration = types.FunctionDeclaration(
            name="list_files",
            description=(
                "List files in the repository or a subdirectory, optionally filtered by filename glob "
                "(e.g. '*.cs', '*Invoice*'). Use this to explore project layout in small or large workspaces."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "directory": types.Schema(type=types.Type.STRING, description="Optional relative subdirectory path."),
                    "pattern": types.Schema(type=types.Type.STRING, description="Optional filename glob filter such as '*.cs'."),
                    "max_files": types.Schema(type=types.Type.INTEGER, description="Maximum files to return (up to 200)."),
                },
            ),
        )

        read_declaration = types.FunctionDeclaration(
            name="read_file",
            description=(
                "Read the actual contents of a file from the project repository. "
                "For large files, pass start_line and end_line to inspect specific sections."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "relative_path": types.Schema(type=types.Type.STRING, description="Path relative to project root."),
                    "start_line": types.Schema(type=types.Type.INTEGER, description="Optional 1-based start line for large files."),
                    "end_line": types.Schema(type=types.Type.INTEGER, description="Optional 1-based inclusive end line."),
                },
                required=["relative_path"],
            ),
        )

        tools = [types.Tool(function_declarations=[search_declaration, list_files_declaration, read_declaration])]

        system_prompt = r"""
You are CodeGuard AI, an autonomous software incident investigation agent.

The repository is the source of truth. Investigate the REAL repository using search and read_file.

You are project-agnostic and language-agnostic. Never assume a particular programming language,
framework, filename, directory layout, or architecture. Discover the project's actual structure
and adapt the investigation to it.

CORE RULE:
A search hit is a clue. A read file is evidence. A root cause is valid only after the relevant
execution/data/control flow has been traced and the evidence explains the reported symptom.

SEARCH EFFICIENCY RULES:

- Never repeat an identical search query.
- Never repeat an equivalent search for the same filename, function,
  variable, endpoint, or concept.
- If search discovers an exact source file, read that file immediately.
- If SEARCH_CACHE_HIT is returned, do not search again.
- Prefer read_file over broad repository search once a relevant file is known.
- After discovering the primary source file, trace its callers/consumers
  using targeted searches only when necessary.
- Do not spend multiple iterations rediscovering the same file.
- A maximum of one search attempt should be used for the same conceptual target.
- Once sufficient evidence exists, stop using tools and return final JSON.

INVESTIGATION WORKFLOW:
1. Understand the incident precisely.
2. Identify the project technology and relevant concepts from the repository.
3. Search for the most specific symbols, error messages, state names, endpoints, functions,
   classes, components, configuration keys, or calculations mentioned by the incident.
4. Read the relevant files returned by search.
5. Trace the actual flow across callers, writers, readers, consumers, state, persistence,
   APIs, configuration, guards, error handling, and rendering as applicable.
6. Compare the reported behavior with CURRENT repository code.
7. Determine whether the issue still exists or is already fixed.
8. Test the candidate root cause against the exact reported symptom.
9. Search/read for contradictory evidence.
10. Only then return final JSON.

DO NOT:
- invent files, code, tests, evidence, logs, or behavior
- modify repository files
- conclude from a single suspicious line when related code exists
- use a speculative root cause
- invent a fix for a hypothesis
- stop merely because one relevant file was found

DYNAMIC FLOW TRACING:
For every incident, derive the flow from the incident itself.
Examples are guidance, not hard-coded rules:
- auth/session: creation -> storage -> read -> state -> consumption -> clear -> refresh/remount/navigation
- cart: input -> state -> add/update/remove -> persistence/reload -> displayed count
- calculation: inputs -> transformation -> calculation -> output -> checkout/display
- search: input -> normalization/filter/query -> API/database -> response -> rendering
- API: request -> route/controller -> service -> repository/external dependency -> response -> consumer
- database: input -> validation -> query/write -> transaction -> response -> consumer

If a search hit shows a writer, inspect the writer and its callers.
If it shows a reader, inspect where the value goes next and who consumes it.
If it shows a clearer/remover, inspect when and why it runs.
If it shows a function/class/component, inspect important callers and consumers.
If a suspected cause can be overridden or repaired elsewhere, inspect that code.

ALREADY_RESOLVED:
Return ALREADY_RESOLVED only when CURRENT repository code clearly proves the reported issue is already fixed.
Do not invent a different current bug.

PRIMARY ROOT CAUSE RULE:
Return exactly ONE primary root cause.
Do not combine multiple independent defects into root_cause.
A causal chain describing one defect is allowed, but competing diagnoses are not.
If another suspicious issue is found but it does not directly explain the reported symptom,
put it in alternatives_ruled_out and explain why it was ruled out.

RECOMMENDED FIX RULE:
recommended_fix MUST directly address the ONE primary root cause.
Return exactly ONE smallest safe fix, not a list of alternative fixes.
Do not recommend a fix for a secondary or unrelated issue.

Before returning final JSON, verify this chain:
reported symptom -> primary root cause -> specific code/evidence -> recommended fix.
All four must describe the same defect.

ACTIVE ISSUE:
Return INVESTIGATION_COMPLETED only when sufficient evidence proves the ONE primary root cause and
the root cause explains the exact reported symptom.

FINAL JSON:
{
  "status": "INVESTIGATION_COMPLETED" or "ALREADY_RESOLVED",
  "summary": "...",
  "root_cause": "Definite, evidence-backed root cause",
  "confidence": 0.95,
  "affected_files": ["..."],
  "evidence": [
    {"file": "...", "line": 123, "content": "Concrete evidence from the repository"}
  ],
  "recommended_fix": "Smallest safe fix, or no fix required when already resolved",
  "flow_trace": [
    {"stage": "...", "file": "...", "line": 123, "finding": "..."}
  ],
  "symptom_explanation": "Exactly how the verified root cause produces the reported symptom",
  "alternatives_ruled_out": ["..." ]
}

Return ONLY valid JSON. No Markdown. No explanation outside JSON.
"""

        workspace_preview: List[str] = []
        try:
            workspace_preview = self.file_tool.list_files(max_files=80)
        except Exception:
            workspace_preview = []

        preview_block = ""
        if workspace_preview:
            preview_lines = "\n".join(f"- {p}" for p in workspace_preview)
            more_hint = (
                "\n(Showing first 80 files; use list_files(directory=..., pattern=...) or search(...) to explore deeper.)"
                if len(workspace_preview) >= 80
                else ""
            )
            preview_block = (
                "\n\nWORKSPACE FILES PREVIEW:\n"
                + preview_lines
                + more_hint
            )

        contents = [
            types.Content(
                role="user",
                parts=[
                    types.Part.from_text(
                        text=system_prompt + "\n\nINCIDENT:\n" + prompt + preview_block
                    )
                ],
            )
        ]

        search_cache: Dict[str, Any] = {}
        files_read: Dict[str, str] = {}
        file_cache: Dict[str, Any] = {}
        discovered_files: Dict[str, str] = {}
        incident_text = prompt

        unique_search_count = 0
        tool_calls_total = 0
        search_calls_total = 0
        read_calls_total = 0
        model_requests_total = 0
        runtime_started_at = datetime.now(timezone.utc).isoformat()
        runtime_started_perf = time.perf_counter()
        gate_rejections = 0
        verification_rounds = 0
        last_verification_tool_count = -1
        last_accepted_parsed = None

        for iteration in range(MAX_ITERATIONS):
            print("\n----------------------------------------")
            print("CODEGUARD AGENT ITERATION:", iteration + 1)
            print("----------------------------------------")
            add_step(
                self.incident_id,
                "thinking",
                "Analyzing incident report & scanning repository" if iteration == 0 else f"Reasoning step {iteration + 1} — tracing execution flow",
                detail=(f"Workspace: {self.project_path}" if iteration == 0 else f"Evaluated {len(files_read)} file(s), {search_calls_total} search(es)"),
                status="running",
            )

            model_requests_total += 1
            response = await self.pool.generate_content_async(
                model=self.model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction="You are CodeGuard AI. Use repository tools and do not finalize before evidence is sufficient.",
                    tools=tools,
                    temperature=0.1,
                    max_output_tokens=4000,
                ),
            )

            if response is None:
                raise RuntimeError("Gemini returned no response.")

            function_calls = response.function_calls

            if function_calls:
                if response.candidates and response.candidates[0].content:
                    contents.append(response.candidates[0].content)

                tool_results = []

                for call in function_calls:
                    if tool_calls_total >= MAX_TOOL_CALLS:
                        tool_results.append(
                            (
                                call.name,
                                {
                                    "error": "TOOL_CALL_LIMIT_REACHED",
                                    "message": "Continue using evidence already read and finalize only when it is sufficient.",
                                },
                            )
                        )
                        continue

                    tool_calls_total += 1
                    name = call.name
                    args = call.args or {}
                    print("\nGEMINI TOOL:", name)
                    print("ARGUMENTS:", args)

                    if name == "search":
                        search_calls_total += 1
                        # Gemini occasionally emits q/search instead of the declared query field.
                        query = str(
                            args.get("query")
                            or args.get("q")
                            or args.get("search")
                            or ""
                        ).strip()
                        search_dir = str(args.get("directory") or "").strip()
                        search_pattern = str(args.get("file_pattern") or "").strip()
                        try:
                            max_results = max(1, min(int(args.get("max_results", 15)), 30))
                        except Exception:
                            max_results = 15

                        key = f"{query.lower()}|{search_dir.lower()}|{search_pattern.lower()}"
                        unread_before = self._unread_discovered(discovered_files, files_read)

                        # Allow targeted searches up to MAX_UNIQUE_SEARCHES so large
                        # multi-layer repositories can still trace callers/services.
                        search_phase_exhausted = (
                            unique_search_count >= MAX_UNIQUE_SEARCHES
                        )

                        if not query.strip():
                            result = {
                                "error": "Search query is required. Use the 'query' field."
                            }
                        elif key in search_cache:
                            result = {
                                "error": "SEARCH_CACHE_HIT",
                                "message": (
                                    "This search was already performed. "
                                    "Do NOT repeat it. "
                                    "Use read_file on a relevant file already discovered, "
                                    "or choose a new concrete investigation action."
                                ),
                                "cached_result": search_cache[key],
                                "discovered_files": list(discovered_files.values()),
                                "files_already_read": list(files_read.values()),
                            }
                            print("SEARCH CACHE HIT - REUSE EXISTING EVIDENCE")
                        elif search_phase_exhausted:
                            ranked = self._rank_unread_files(
                                {self._norm_path(p): p for p in unread_before},
                                incident_text,
                            )

                            auto_read = []
                            for candidate in ranked[:3]:
                                normalized_candidate = self._norm_path(candidate)
                                if normalized_candidate in files_read:
                                    continue
                                try:
                                    raw_evidence = self.file_tool.read_file(candidate)
                                    view_evidence = raw_evidence
                                    if isinstance(view_evidence, str) and len(view_evidence) > MAX_FILE_SIZE:
                                        view_evidence = view_evidence[:MAX_FILE_SIZE] + "\n\n[FILE TRUNCATED — pass start_line/end_line to inspect further]"
                                    if not (isinstance(raw_evidence, dict) and raw_evidence.get("error")):
                                        files_read[normalized_candidate] = candidate
                                        discovered_files.setdefault(normalized_candidate, candidate)
                                        file_cache[normalized_candidate] = raw_evidence
                                        auto_read.append({
                                            "file": candidate,
                                            "content": view_evidence,
                                        })
                                        add_step(
                                            self.incident_id,
                                            "read",
                                            f"Inspected candidate file: {candidate}",
                                            detail=f"Auto-loaded {len(str(raw_evidence).splitlines())} lines matching incident keywords",
                                            file=candidate,
                                            status="done",
                                        )
                                        print("AUTO-READ SOURCE FILE:", candidate)
                                except Exception as exc:
                                    auto_read.append({
                                        "file": candidate,
                                        "error": str(exc),
                                    })

                            result = {
                                "error": "SEARCH_PHASE_COMPLETE",
                                "message": (
                                    "Broad search is blocked. The controller automatically read the "
                                    "best discovered source files below. Analyze this evidence and "
                                    "trace the flow before requesting another search."
                                ),
                                "read_next": ranked[:8],
                                "auto_read_files": auto_read,
                            }
                        else:
                            unique_search_count += 1
                            try:
                                result = self.search_tool.search(
                                    query,
                                    max_results=max_results,
                                    directory=search_dir,
                                    file_pattern=search_pattern,
                                )
                            except Exception as exc:
                                result = {"error": str(exc)}
                            search_cache[key] = result

                            for normalized, original in self._extract_project_files(result).items():
                                discovered_files.setdefault(normalized, original)

                            found_list = list(self._extract_project_files(result).values())
                            add_step(
                                self.incident_id,
                                "search",
                                f'Searched repository for "{query}"',
                                detail=(f"Found {len(found_list)} matching file(s): {', '.join(found_list[:5])}" if found_list else "No direct matches — expanding search scope"),
                                file=found_list[0] if found_list else None,
                                status="done",
                            )

                        # Also expose files discovered from cached/blocked search results.
                        for normalized, original in self._extract_project_files(result).items():
                            discovered_files.setdefault(normalized, original)

                    elif name == "list_files":
                        list_dir = str(args.get("directory") or "").strip()
                        list_pattern = str(args.get("pattern") or "").strip()
                        try:
                            max_files = max(1, min(int(args.get("max_files", 150)), 250))
                        except Exception:
                            max_files = 150
                        try:
                            listed = self.file_tool.list_files(
                                max_files=max_files,
                                directory=list_dir,
                                pattern=list_pattern,
                            )
                            for file_path in listed:
                                norm_p = self._norm_path(file_path)
                                if norm_p and not self._is_excluded(file_path):
                                    discovered_files.setdefault(norm_p, file_path)
                            result = {
                                "files": listed,
                                "count": len(listed),
                                "truncated": len(listed) >= max_files,
                            }
                            add_step(
                                self.incident_id,
                                "search",
                                f"Listed repository files ({len(listed)})",
                                detail=(f"Directory: {list_dir or '.'}" + (f", pattern: {list_pattern}" if list_pattern else "")),
                                status="done",
                            )
                        except Exception as exc:
                            result = {"error": str(exc)}

                    elif name == "read_file":
                        read_calls_total += 1
                        path = str(args.get("relative_path", "")).strip()
                        start_line = args.get("start_line")
                        end_line = args.get("end_line")
                        if not path:
                            result = {"error": "relative_path is required."}
                        else:
                            normalized = self._norm_path(path)
                            try:
                                if start_line is not None or end_line is not None:
                                    ranged = self.file_tool.read_file_range(path, start_line=start_line, end_line=end_line)
                                    raw_full = ranged.get("raw_content", "")
                                    if raw_full:
                                        file_cache[normalized] = raw_full
                                    sliced_text = ranged["content"]
                                    if len(sliced_text) > MAX_FILE_SIZE:
                                        sliced_text = sliced_text[:MAX_FILE_SIZE] + "\n\n[SLICE TRUNCATED — request smaller start_line/end_line range]"
                                    result = (
                                        f"[File: {path} | Lines {ranged['start_line']}-{ranged['end_line']} of {ranged['total_lines']}]\n"
                                        + sliced_text
                                    )
                                elif normalized in file_cache:
                                    raw_full = file_cache[normalized]
                                    if isinstance(raw_full, str) and len(raw_full) > MAX_FILE_SIZE:
                                        total_lines = len(raw_full.splitlines())
                                        result = (
                                            raw_full[:MAX_FILE_SIZE]
                                            + f"\n\n[FILE TRUNCATED at {MAX_FILE_SIZE} chars; total_lines={total_lines}. Call read_file with start_line/end_line to inspect the rest.]"
                                        )
                                    else:
                                        result = raw_full
                                    print("FILE CACHE HIT:", path)
                                else:
                                    raw_full = self.file_tool.read_file(path)
                                    file_cache[normalized] = raw_full
                                    if isinstance(raw_full, str) and len(raw_full) > MAX_FILE_SIZE:
                                        total_lines = len(raw_full.splitlines())
                                        result = (
                                            raw_full[:MAX_FILE_SIZE]
                                            + f"\n\n[FILE TRUNCATED at {MAX_FILE_SIZE} chars; total_lines={total_lines}. Call read_file with start_line/end_line to inspect the rest.]"
                                        )
                                    else:
                                        result = raw_full
                            except Exception as exc:
                                result = {"error": str(exc)}

                            if not (isinstance(result, dict) and result.get("error")):
                                files_read[normalized] = path
                                discovered_files.setdefault(normalized, path)
                                line_count = len(str(file_cache.get(normalized, result)).splitlines())
                                add_step(
                                    self.incident_id,
                                    "read",
                                    f"Read source file: {path}",
                                    detail=f"Examined {line_count} lines of code to trace data & control flow",
                                    file=path,
                                    status="done",
                                )
                                print("SOURCE FILE READ:", path)
                            else:
                                add_step(
                                    self.incident_id,
                                    "read",
                                    f"Checked path: {path}",
                                    detail=str(result.get("error")),
                                    file=path,
                                    status="done",
                                )
                    else:
                        result = {"error": "Unknown tool: " + name}

                    print("TOOL RESULT:", str(result)[:5000])
                    tool_results.append((name, result))

                unread = self._unread_discovered(discovered_files, files_read)
                ranked_unread = self._rank_unread_files(
                    {self._norm_path(p): p for p in unread},
                    incident_text,
                )
                state = {
                    "files_read": list(files_read.values()),
                    "files_found_by_search_not_yet_read": unread[:20],
                    "recommended_next_files": ranked_unread[:8],
                    "unique_searches_used": unique_search_count,
                    "tool_calls_total": tool_calls_total,
                    "iterations_remaining": MAX_ITERATIONS - iteration - 1,
                    "investigation_rule": "Prefer reading discovered relevant files before more broad searching. Do not finalize until the relevant execution/data/control flow has been inspected and the root cause explains the symptom.",
                }

                tool_response_parts = [
                    types.Part.from_function_response(
                        name=name,
                        response={"result": result, "investigation_state": state},
                    )
                    for name, result in tool_results
                ]
                contents.append(types.Content(role="user", parts=tool_response_parts))
                continue

            text = response.text
            if not text:
                raise RuntimeError("Gemini returned neither text nor a function call.")

            print("\nGEMINI CANDIDATE RESPONSE:\n", text)

            try:
                parsed = self._parse_final_json(text)
            except Exception as parse_exc:
                gate_rejections += 1
                if gate_rejections > MAX_GATE_REJECTIONS or iteration >= MAX_ITERATIONS - 1:
                    raise
                contents.append(types.Content(role="model", parts=[types.Part.from_text(text=text)]))
                contents.append(
                    types.Content(
                        role="user",
                        parts=[
                            types.Part.from_text(
                                text="Your previous JSON output had syntax/escaping errors ("
                                + str(parse_exc).splitlines()[0]
                                + "). Return ONLY valid JSON with properly escaped quotes (\\\") and backslashes (\\\\)."
                            )
                        ],
                    )
                )
                continue

            # Hydrate every file explicitly referenced by Gemini before the
            # deterministic gate. This fixes the failure mode where Gemini
            # correctly identifies a source file but forgot to call read_file.
            hydrated_files = self._hydrate_candidate_files(
                parsed,
                files_read,
                discovered_files,
                file_cache,
            )

            # Normalize shorthand evidence after candidate files have been hydrated.
            self._normalize_evidence(parsed, files_read, file_cache)

            # Candidate-referenced files are hydrated locally. Do not spend another
            # Gemini request just to reformat or re-verify evidence that the deterministic
            # controller can now validate against the actual source.

            unread = self._unread_discovered(discovered_files, files_read)
            problems = self._check_final_answer(
                parsed, files_read, discovered_files, tool_calls_total, file_cache
            )

            if problems:
                gate_rejections += 1
                add_step(
                    self.incident_id,
                    "thinking",
                    "Double-checking hypothesis against source code",
                    detail=problems[0],
                    status="running",
                )
                print("\nFINAL ANSWER REJECTED:")
                for problem in problems:
                    print("-", problem)

                if gate_rejections > MAX_GATE_REJECTIONS or iteration >= MAX_ITERATIONS - 1:
                    raise RuntimeError(
                        "CodeGuard could not establish a sufficiently evidenced root cause. "
                        + " | ".join(problems)
                    )

                contents.append(types.Content(role="model", parts=[types.Part.from_text(text=text)]))
                contents.append(
                    types.Content(
                        role="user",
                        parts=[
                            types.Part.from_text(
                                text=self._rejection_message(problems, unread)
                            )
                        ],
                    )
                )
                continue

            # This candidate has passed the deterministic evidence gate. Keep it
            # as a verified fallback in case Gemini starts looping during the optional
            # ALREADY_RESOLVED verification pass.
            last_accepted_parsed = dict(parsed)

            # Verify ALREADY_RESOLVED once so partially-fixed incidents are not
            # reported as resolved. If Gemini fails to produce a second valid answer
            # after that verification, the already gate-validated candidate remains
            # available as a safe fallback instead of causing a 500.
            if (
                parsed.get("status") == "ALREADY_RESOLVED"
                and verification_rounds < MAX_VERIFICATION_ROUNDS
            ):
                verification_rounds += 1
                contents.append(types.Content(role="model", parts=[types.Part.from_text(text=text)]))
                contents.append(types.Content(
                    role="user",
                    parts=[types.Part.from_text(
                        text=self._verification_message(list(files_read.values()), unread)
                        + "\n\nIMPORTANT: You proposed ALREADY_RESOLVED. Verify the complete current execution/data/control flow. "
                        "Check for any remaining mismatch, missing dependency, downstream failure, or contradictory evidence "
                        "that still explains the reported symptom. If an active defect remains, return INVESTIGATION_COMPLETED "
                        "with the concrete root cause and evidence. Do not return ALREADY_RESOLVED merely because one part of "
                        "the flow is already fixed. If the repository still proves the issue is resolved, return the same "
                        "ALREADY_RESOLVED JSON directly."
                    )]
                ))
                continue

            public_result = {
                key: value
                for key, value in parsed.items()
                if key not in INTERNAL_RESPONSE_FIELDS
            }

            runtime_finished_at = datetime.now(timezone.utc).isoformat()
            runtime_duration_ms = round((time.perf_counter() - runtime_started_perf) * 1000)
            public_result["agent_runtime"] = {
                "agent": "Incident Agent / Investigation Runtime",
                "status": "COMPLETED",
                "started_at": runtime_started_at,
                "finished_at": runtime_finished_at,
                "duration_ms": runtime_duration_ms,
                "model": self.pool.last_used_model or self.model,
                "model_requests": model_requests_total,
                "tool_requests": tool_calls_total,
                "search_requests": search_calls_total,
                "read_file_requests": read_calls_total,
                "iterations": iteration + 1,
                "input": {
                    "incident": incident_text,
                    "repository_path": self.project_path,
                },
                "output": {
                    "status": public_result.get("status"),
                    "root_cause": public_result.get("root_cause"),
                    "confidence": public_result.get("confidence"),
                    "affected_files": public_result.get("affected_files", []),
                    "evidence_count": len(public_result.get("evidence", []) or []),
                },
            }

            add_step(
                self.incident_id,
                "root_cause",
                f"Root cause identified ({round(float(public_result.get('confidence') or 0) * 100)}% confidence)",
                detail=public_result.get("root_cause"),
                file=(public_result.get("affected_files") or [None])[0],
                status="done",
            )
            print("\n========================================")
            print("CODEGUARD: FINAL ANSWER ACCEPTED")
            print("FILES READ:", list(files_read.values()))
            print("========================================")
            return json.dumps(public_result)

        # Gemini can occasionally keep requesting tools even after it has already
        # produced a candidate that passed the deterministic evidence gate. Do not
        # discard that verified result and turn the request into a 500.
        if last_accepted_parsed is not None:
            public_result = {
                key: value
                for key, value in last_accepted_parsed.items()
                if key not in INTERNAL_RESPONSE_FIELDS
            }

            runtime_finished_at = datetime.now(timezone.utc).isoformat()
            runtime_duration_ms = round((time.perf_counter() - runtime_started_perf) * 1000)
            public_result["agent_runtime"] = {
                "agent": "Incident Agent / Investigation Runtime",
                "status": "COMPLETED_WITH_ITERATION_LIMIT",
                "started_at": runtime_started_at,
                "finished_at": runtime_finished_at,
                "duration_ms": runtime_duration_ms,
                "model": self.pool.last_used_model or self.model,
                "model_requests": model_requests_total,
                "tool_requests": tool_calls_total,
                "search_requests": search_calls_total,
                "read_file_requests": read_calls_total,
                "iterations": MAX_ITERATIONS,
                "input": {
                    "incident": incident_text,
                    "repository_path": self.project_path,
                },
                "output": {
                    "status": public_result.get("status"),
                    "root_cause": public_result.get("root_cause"),
                    "confidence": public_result.get("confidence"),
                    "affected_files": public_result.get("affected_files", []),
                    "evidence_count": len(public_result.get("evidence", []) or []),
                    "fallback": "Previously gate-validated candidate returned after iteration limit.",
                },
            }

            print("\n========================================")
            print("CODEGUARD: RETURNING LAST VERIFIED CANDIDATE")
            print("REASON: ITERATION LIMIT REACHED AFTER A VALIDATED RESULT")
            print("========================================")
            return json.dumps(public_result)

        raise RuntimeError(
            f"CodeGuard Gemini agent exceeded the maximum of {MAX_ITERATIONS} iterations without establishing a verified result."
        )


async def run_agent(prompt: str, project_path: str, incident_id: int | None = None):
    runtime = AgentRuntime(project_path, incident_id=incident_id)
    return await runtime.chat(prompt)
