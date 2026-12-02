import os
import re


class FixAgent:
    """
    Generates small, evidence-backed source patches.

    The fix agent never invents source code from a file path alone.
    It only patches code that was actually supplied in investigation.evidence.
    """

    def generate_fix(self, investigation, repository_path=None):

        root_cause = str(
            investigation.get("root_cause", "") or ""
        )

        recommended_fix = str(
            investigation.get("recommended_fix", "") or ""
        )

        relevant_files = investigation.get(
            "relevant_files",
            []
        )

        if not relevant_files:
            relevant_files = investigation.get(
                "affected_files",
                []
            )

        evidence = investigation.get(
            "evidence",
            []
        )

        if not root_cause:
            return self._no_patch(
                "Root cause was not identified."
            )

        # ==================================================
        # 1. COLLECT EVIDENCE-BACKED SOURCE FILES
        # ==================================================

        source_evidence = []

        for item in evidence:

            if not isinstance(item, dict):
                continue

            file_path = item.get("file")
            content = item.get("content", "")

            if file_path and content:
                source_evidence.append({
                    "file": file_path,
                    "content": str(content)
                })

        if not source_evidence:
            return self._no_patch(
                "No concrete source-code evidence was provided."
            )

        # ==================================================
        # 2. SELECT SOURCE FILE
        # ==================================================

        source_file = self._select_source_file(
            relevant_files,
            source_evidence
        )

        if not source_file:
            return self._no_patch(
                "The affected source file could not be determined "
                "from the supplied repository evidence."
            )

        old_code = self._get_evidence_for_file(
            source_file,
            source_evidence
        )

        if not old_code:
            return self._no_patch(
                "The affected file was identified, but its actual "
                "source code was not supplied as evidence."
            )

        # ==================================================
        # 3.5. VALIDATE AI-PROPOSED PATCHES
        # ==================================================
        # InvestigatorAgent may now return one or more source patches.
        # FixAgent remains the deterministic safety gate for every patch.
        proposed_patches = investigation.get("proposed_patches")
        proposed_patch = investigation.get("proposed_patch")

        repo_path = (
            repository_path
            or investigation.get("repository_path")
            or (investigation.get("agent_runtime") or {}).get("input", {}).get("repository_path")
        )

        if isinstance(proposed_patches, list) and proposed_patches:
            return self._validate_proposed_patches(
                proposed_patches,
                source_evidence,
                recommended_fix,
                repository_path=repo_path,
            )

        if isinstance(proposed_patch, dict):
            patch_file = str(proposed_patch.get("file") or "").strip()
            operation = str(proposed_patch.get("operation") or "").strip().upper()
            patch_old = str(proposed_patch.get("old") or "")
            patch_new = str(proposed_patch.get("new") or "")
            patch_reason = str(
                proposed_patch.get("reason")
                or recommended_fix
                or "Apply the evidence-backed correction."
            ).strip()

            if not patch_file:
                return self._no_patch("The AI patch did not specify a source file.")

            if operation != "REPLACE":
                return self._no_patch("Only REPLACE patches are allowed by the safety gate.")

            if patch_file != source_file:
                return self._no_patch(
                    "The proposed patch targets a file that is not the selected evidence-backed source file."
                )

            if not patch_old.strip() or not patch_new.strip():
                return self._no_patch(
                    "The proposed patch must contain both old and new source code."
                )

            if patch_old == patch_new:
                return self._no_patch("The proposed patch does not change the source code.")

            if patch_old not in old_code:
                compact_old = re.sub(r"\s+", " ", patch_old).strip()
                compact_actual = re.sub(r"\s+", " ", old_code).strip()
                if compact_old not in compact_actual:
                    return self._no_patch(
                        "The proposed patch's old code does not match the repository evidence."
                    )

            if len(patch_old) > 4000 or len(patch_new) > 4000:
                return self._no_patch("The proposed patch is larger than the safe patch limit.")

            return self._build_patch(
                patch_file,
                patch_old,
                patch_new,
                patch_reason
            )

        root = root_cause.lower()
        fix = recommended_fix.lower()

        # ==================================================
        # 3. AUTHENTICATION / SESSION RESTORATION
        # ==================================================

        auth_patch = self._generate_authentication_patch(
            old_code,
            root,
            fix
        )

        if auth_patch:

            return self._build_patch(
                source_file,
                auth_patch["old"],
                auth_patch["new"],
                recommended_fix
                or "Apply the evidence-backed authentication state fix."
            )

        # ==================================================
        # 4. CALCULATION FIX
        # ==================================================

        calculation_patch = self._generate_calculation_patch(
            old_code,
            root,
            fix
        )

        if calculation_patch:

            return self._build_patch(
                source_file,
                calculation_patch["old"],
                calculation_patch["new"],
                recommended_fix
                or "Apply the evidence-backed calculation correction."
            )

        # ==================================================
        # 5. GENERIC SAFE REPLACEMENT
        # ==================================================

        generic_patch = self._generate_generic_replacement(
            old_code,
            recommended_fix
        )

        if generic_patch:

            return self._build_patch(
                source_file,
                generic_patch["old"],
                generic_patch["new"],
                recommended_fix
            )

        # ==================================================
        # 6. NO SAFE PATCH
        # ==================================================

        return self._no_patch(
            "The AI identified a possible issue, but no safe "
            "evidence-backed automated patch pattern is supported."
        )

    # ======================================================
    # FILE / EVIDENCE HELPERS
    # ======================================================

    def _select_source_file(
        self,
        relevant_files,
        source_evidence
    ):

        evidence_files = [
            item["file"]
            for item in source_evidence
        ]

        # Prefer a relevant/affected file that actually
        # appears in the evidence.

        for item in relevant_files:

            if isinstance(item, str):
                file_path = item

            elif isinstance(item, dict):
                file_path = item.get("file")

            else:
                file_path = None

            if (
                file_path
                and file_path in evidence_files
            ):
                return file_path

        return (
            evidence_files[0]
            if evidence_files
            else None
        )

    def _get_evidence_for_file(
        self,
        source_file,
        source_evidence
    ):

        chunks = []

        for item in source_evidence:

            if item["file"] == source_file:

                content = item["content"].strip()

                if content:
                    chunks.append(content)

        return "\n".join(chunks)

    # ======================================================
    # AUTHENTICATION / SESSION FIX
    # ======================================================

    def _generate_authentication_patch(
        self,
        old_code,
        root_cause,
        recommended_fix
    ):
        """
        Generates safe authentication/session patches.

        Supported verified pattern:

            const [token, setToken] = useState("");

        becomes:

            const [token, setToken] =
                useState(localStorage.getItem("token") || "");

        This is only allowed when the investigation itself
        establishes token/session restoration as the problem.

        Also supports a second safe pattern:

            const userId = localStorage.getItem("userId");

        when the investigation explicitly identifies missing
        userId persistence and the evidence contains a concrete
        userId value that can safely be persisted.
        """

        auth_words = (
            "token",
            "authentication",
            "authenticated",
            "session",
            "logged out",
            "login",
            "page refresh",
            "refresh",
            "localstorage",
            "local storage"
        )

        auth_context = any(
            word in root_cause
            for word in auth_words
        )

        if not auth_context:
            return None

        # --------------------------------------------------
        # PATTERN A:
        # Persisted token should initialize React state.
        # --------------------------------------------------

        initialization_words = (
            "initialize",
            "initialise",
            "initial state",
            "initialization",
            "initialisation",
            "restore token",
            "token state",
            "token is lost",
            "token state is lost",
            "token not initialized"
        )

        local_storage_fix = (
            "localstorage" in recommended_fix
            or "local storage" in recommended_fix
        )

        initialization_context = (
            local_storage_fix
            and
            any(
                word in recommended_fix
                for word in initialization_words
            )
        )

        if initialization_context:

            # Safe direct match for the exact React state
            # initialization supported by this patch strategy.
            pattern = re.compile(
                r'(?P<indent>^[ \t]*)'
                r'const\s*\[\s*token\s*,\s*setToken\s*\]'
                r'\s*=\s*useState\s*\(\s*'
                r'(?P<quote>[\'"])'
                r'\s*'
                r'(?P=quote)'
                r'\s*\)\s*;',
                re.MULTILINE
            )

            match = pattern.search(old_code)

            if match:
                old = match.group(0)
                indent = match.group("indent")

                new = (
                    f'{indent}const [token, setToken] = '
                    f'useState(localStorage.getItem("token") || "");'
                )

                if new != old:
                    return {
                        "old": old,
                        "new": new
                    }

            # Fallback for the exact empty-string initialization.
            simple_pattern = re.compile(
                r'(?P<indent>^[ \t]*)'
                r'const\s*\[\s*token\s*,\s*setToken\s*\]'
                r'\s*=\s*useState\s*\(\s*'
                r'(?P<quote>[\'"])'
                r'(?P=quote)'
                r'\s*\)\s*;',
                re.MULTILINE
            )

            match = simple_pattern.search(old_code)

            if match:
                old = match.group(0)
                indent = match.group("indent")

                new = (
                    f'{indent}const [token, setToken] = '
                    f'useState(localStorage.getItem("token") || "");'
                )

                if new != old:
                    return {
                        "old": old,
                        "new": new
                    }

        # --------------------------------------------------
        # PATTERN B:
        # Missing userId in localStorage.
        #
        # IMPORTANT:
        # We only generate this if the evidence actually
        # contains a userId value being available.
        #
        # We DO NOT invent a userId source.
        # --------------------------------------------------

        missing_user_id_context = (
            "userid" in root_cause
            or "user id" in root_cause
        )

        if missing_user_id_context:

            # Case 1:
            # The evidence already contains a concrete
            # response.data.userId value.
            if (
                "response.data.userid"
                in recommended_fix
                or
                "response.data.userid"
                in old_code.lower()
            ):

                login_pattern = re.compile(
                    r'(?P<indent>^[ \t]*)'
                    r'localStorage\.setItem'
                    r'\(\s*[\'"]token[\'"]\s*,'
                    r'\s*response\.data\.token\s*\)\s*;',
                    re.MULTILINE
                )

                match = login_pattern.search(old_code)

                if match:
                    old = match.group(0)
                    indent = match.group("indent")

                    new = (
                        old
                        + "\n"
                        + indent
                        + 'localStorage.setItem("userId", '
                        + 'response.data.userId);'
                    )

                    return {
                        "old": old,
                        "new": new
                    }

            # If there is no concrete userId source,
            # refuse to invent one.
            return None

        return None

    # ======================================================
    # CALCULATION FIX
    # ======================================================

    def _generate_calculation_patch(
        self,
        old_code,
        root_cause,
        recommended_fix
    ):

        addition_words = (
            "addition",
            "adding",
            "adds",
            "add",
            "sum",
            "summation"
        )

        multiplication_words = (
            "multiplication",
            "multiply",
            "multiplied",
            "product",
            "quantity"
        )

        calculation_context = (
            any(
                word in root_cause
                for word in addition_words
            )
            and
            any(
                word in (
                    root_cause
                    + " "
                    + recommended_fix
                )
                for word in multiplication_words
            )
        )

        if not calculation_context:
            return None

        # --------------------------------------------------
        # SIMPLE + TO *
        # --------------------------------------------------

        if (
            " + " in old_code
            and
            " * " in recommended_fix
        ):

            old = old_code

            new = old_code.replace(
                " + ",
                " * ",
                1
            )

            if new != old:

                return {
                    "old": old,
                    "new": new
                }

        # --------------------------------------------------
        # += CALCULATION
        # --------------------------------------------------

        if (
            "+=" in old_code
            and
            " + " in old_code
            and
            " * " in recommended_fix
        ):

            before, expression = old_code.split(
                "+=",
                1
            )

            expression = expression.strip()

            if " + " in expression:

                new_expression = expression.replace(
                    " + ",
                    " * ",
                    1
                )

                new = (
                    before
                    + "+= "
                    + new_expression
                )

                if new != old_code:

                    return {
                        "old": old_code,
                        "new": new
                    }

        return None

    # ======================================================
    # GENERIC SAFE REPLACEMENT
    # ======================================================

    def _generate_generic_replacement(
        self,
        old_code,
        recommended_fix
    ):

        if not recommended_fix:
            return None

        # Extract quoted expressions.

        quoted = re.findall(
            r'[`"]([^`"]+)[`"]',
            recommended_fix
        )

        # Only consider expressions that actually exist
        # in repository evidence.

        present = [
            candidate
            for candidate in quoted
            if candidate in old_code
        ]

        if not present:
            return None

        for old in present:

            patterns = [

                # old -> new
                rf'{re.escape(old)}'
                rf'\s*(?:->|→)\s*'
                rf'[\"`]?([^\"`]+)',

                # replace old with new
                rf'replace\s+'
                rf'{re.escape(old)}'
                rf'\s+with\s+'
                rf'[\"`]?([^\"`]+)',

                # old instead of new
                rf'{re.escape(old)}'
                rf'\s+instead\s+of\s+'
                rf'[\"`]?([^\"`]+)'
            ]

            for pattern in patterns:

                match = re.search(
                    pattern,
                    recommended_fix,
                    re.IGNORECASE
                )

                if not match:
                    continue

                new = match.group(1).strip(
                    " `\"'.,;:"
                )

                if (
                    new
                    and
                    new != old
                    and
                    new in recommended_fix
                ):

                    return {
                        "old": old,
                        "new": new
                    }

        return None

    def _validate_proposed_patches(
        self,
        proposed_patches,
        source_evidence,
        recommended_fix,
        repository_path=None,
    ):
        """Validate a multi-file source patch bundle against read evidence and repository source."""
        evidence_chunks_by_file = {}
        for item in source_evidence:
            if not isinstance(item, dict) or not item.get("file"):
                continue
            key = str(item["file"])
            content = str(item.get("content") or "")
            if content:
                evidence_chunks_by_file.setdefault(key, []).append(content)

        evidence_by_file = {
            key: "\n".join(chunks)
            for key, chunks in evidence_chunks_by_file.items()
        }

        validated = []
        seen_files = set()

        for index, item in enumerate(proposed_patches):
            if not isinstance(item, dict):
                return self._no_patch(f"Source patch #{index + 1} is not an object.")

            patch_file = str(item.get("file") or "").strip()
            operation = str(item.get("operation") or "").strip().upper()
            patch_old = str(item.get("old") or "")
            patch_new = str(item.get("new") or "")
            patch_reason = str(
                item.get("reason") or recommended_fix or "Apply the evidence-backed correction."
            ).strip()

            if not patch_file:
                return self._no_patch(f"Source patch #{index + 1} has no source file.")
            if patch_file in seen_files:
                return self._no_patch(f"Source patch bundle contains duplicate file: {patch_file}")
            seen_files.add(patch_file)
            if operation != "REPLACE":
                return self._no_patch("Source patches may only use REPLACE operations.")
            if not patch_old.strip() or not patch_new.strip():
                return self._no_patch(f"Source patch for {patch_file} must contain old and new source code.")
            if patch_old == patch_new:
                return self._no_patch(f"Source patch for {patch_file} does not change the source code.")
            if len(patch_old) > 4000 or len(patch_new) > 4000:
                return self._no_patch(f"Source patch for {patch_file} is larger than the safe patch limit.")

            actual = None
            actual_file = None
            for evidence_file, content in evidence_by_file.items():
                if (
                    evidence_file == patch_file
                    or evidence_file.replace('\\', '/') == patch_file.replace('\\', '/')
                    or evidence_file.replace('\\', '/').endswith('/' + patch_file.replace('\\', '/'))
                    or patch_file.replace('\\', '/').endswith('/' + evidence_file.replace('\\', '/'))
                ):
                    actual = content
                    actual_file = evidence_file
                    break

            if actual is None:
                return self._no_patch(
                    f"Source patch targets {patch_file}, but that file was not supplied as repository evidence."
                )

            compact_old = re.sub(r"\s+", " ", patch_old).strip()
            matched = (
                patch_old in actual
                or compact_old in re.sub(r"\s+", " ", actual).strip()
            )

            if not matched and repository_path:
                try:
                    target_rel = (actual_file or patch_file).replace("/", os.sep).replace("\\", os.sep)
                    full_path = os.path.abspath(os.path.join(repository_path, target_rel))
                    repo_root = os.path.abspath(repository_path)
                    if (full_path == repo_root or full_path.startswith(repo_root + os.sep)) and os.path.isfile(full_path):
                        with open(full_path, "r", encoding="utf-8", errors="replace") as f:
                            disk_content = f.read()
                        matched = (
                            patch_old in disk_content
                            or compact_old in re.sub(r"\s+", " ", disk_content).strip()
                        )
                        if not matched:
                            from patch_service import PatchService
                            norm_disk = disk_content.replace("\r\n", "\n").replace("\r", "\n")
                            norm_old = patch_old.replace("\r\n", "\n").replace("\r", "\n")
                            span = PatchService._find_unique_line_span(norm_disk, norm_old)
                            if span is not None:
                                start_idx, end_idx = span
                                disk_lines = norm_disk.splitlines()
                                patch_old = "\n".join(disk_lines[start_idx:end_idx])
                                matched = True
                except Exception:
                    pass

            if not matched:
                return self._no_patch(
                    f"Source patch old code for {patch_file} does not match the repository evidence."
                )

            validated.append({
                "file": actual_file or patch_file,
                "operation": "REPLACE",
                "old": patch_old,
                "new": patch_new,
                "reason": patch_reason,
            })

        if not validated:
            return self._no_patch("The proposed source patch bundle is empty.")

        return {
            "status": "PATCH_GENERATED",
            "files_to_modify": [item["file"] for item in validated],
            "patch": validated[0],
            "patches": validated,
            "reason": recommended_fix or validated[0].get("reason"),
            "approval_required": True,
        }

    # ======================================================
    # RESPONSE HELPERS
    # ======================================================

    def _build_patch(
        self,
        source_file,
        old_code,
        new_code,
        reason
    ):

        if (
            not source_file
            or not old_code
            or not new_code
            or old_code == new_code
        ):

            return self._no_patch(
                "The proposed patch is empty or unchanged."
            )

        return {

            "status": "PATCH_GENERATED",

            "files_to_modify": [
                source_file
            ],

            "patch": {

                "file": source_file,

                "operation": "REPLACE",

                "old": old_code,

                "new": new_code
            },

            "patches": [{
                "file": source_file,
                "operation": "REPLACE",
                "old": old_code,
                "new": new_code
            }],

            "reason": reason,

            "approval_required": True
        }

    def _no_patch(self, reason):

        return {

            "status": "PATCH_NOT_GENERATED",

            "files_to_modify": [],

            "patch": None,

            "reason": reason,

            "approval_required": True
        }