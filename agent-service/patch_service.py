import os


class PatchService:
    """Safely applies a single evidence-backed REPLACE patch.

    The patch is matched against the CURRENT repository file. Exact matching
    is preferred. A second, deliberately narrow fallback handles Windows
    CRLF/LF line-ending differences without changing the repository's line
    ending style.

    If the requested replacement is already present exactly in the current
    source, the service reports PATCH_APPLIED with match_mode
    "already-applied". This is safe for approval recovery after an agent
    service restart: the patch was already applied during an earlier attempt,
    so the repository must not be modified a second time.
    """

    def apply_patches(self, patches, project_path):
        """Apply a multi-file patch bundle as one approval operation.

        All patches are applied in order. If a later patch fails, previously
        applied patches are restored from their CodeGuard backups so the
        repository is not left half-modified.
        """
        if not isinstance(patches, list) or not patches:
            return {
                "status": "PATCH_FAILED",
                "message": "No patch bundle supplied.",
                "results": [],
            }

        results = []
        applied = []

        for patch in patches:
            result = self.apply_patch(patch, project_path)
            results.append(result)

            if result.get("status") != "PATCH_APPLIED":
                for previous in reversed(applied):
                    self._restore_backup(previous)

                return {
                    "status": "PATCH_FAILED",
                    "message": (
                        "Multi-file patch application failed. Previously applied "
                        "files were rolled back."
                    ),
                    "failed_patch": result,
                    "results": results,
                    "rolled_back": True,
                }

            applied.append(result)

        return {
            "status": "PATCH_APPLIED",
            "message": "All patch files were applied successfully.",
            "results": results,
            "files": [item.get("file") for item in results if item.get("file")],
        }

    @staticmethod
    def _restore_backup(result):
        backup = result.get("backup")
        target = result.get("absolute_file")

        if result.get("operation") == "CREATE" and target and os.path.isfile(target):
            try:
                os.remove(target)
            except Exception as exc:
                print("CODEGUARD PATCH ROLLBACK FAILED:", target, repr(exc))
            return

        if not backup or not target or not os.path.isfile(backup):
            return
        try:
            with open(backup, "r", encoding="utf-8", newline="") as source:
                original = source.read()
            with open(target, "w", encoding="utf-8", newline="") as destination:
                destination.write(original)
        except Exception as exc:
            print("CODEGUARD PATCH ROLLBACK FAILED:", target, repr(exc))

    def apply_patch(self, patch, project_path):
        if not patch:
            return {
                "status": "PATCH_FAILED",
                "message": "No patch supplied.",
            }

        if not project_path:
            return {
                "status": "PATCH_FAILED",
                "message": "Project path is missing.",
            }

        file_path = str(patch.get("file") or "").strip()
        old_code = patch.get("old")
        new_code = patch.get("new")

        if not file_path:
            return {
                "status": "PATCH_FAILED",
                "message": "Patch file path is missing.",
            }

        if old_code is None or new_code is None:
            return {
                "status": "PATCH_FAILED",
                "message": "Patch must contain old and new source code.",
            }

        operation = str(patch.get("operation") or "REPLACE").strip().upper()
        old_code = str(old_code)
        new_code = str(new_code)

        if operation not in {"REPLACE", "CREATE"}:
            return {
                "status": "PATCH_FAILED",
                "message": f"Unsupported patch operation: {operation}",
            }

        project_root = os.path.abspath(project_path)
        relative_file = file_path.replace("\\", "/").lstrip("/")
        full_path = os.path.abspath(
            os.path.join(project_root, *relative_file.split("/"))
        )

        # Security: the target must remain inside the registered project.
        if not (
            full_path == project_root
            or full_path.startswith(project_root + os.sep)
        ):
            return {
                "status": "PATCH_FAILED",
                "message": "Patch path is outside the registered project.",
            }

        if operation == "CREATE":
            if old_code.strip():
                return {
                    "status": "PATCH_FAILED",
                    "message": "CREATE patch must have an empty old value.",
                }
            if not new_code:
                return {
                    "status": "PATCH_FAILED",
                    "message": "CREATE patch cannot create an empty file.",
                }
            if os.path.exists(full_path):
                try:
                    with open(full_path, "r", encoding="utf-8", errors="replace") as existing_f:
                        existing_src = existing_f.read()
                except Exception:
                    existing_src = ""

                if existing_src.replace("\r\n", "\n") == new_code.replace("\r\n", "\n"):
                    return {
                        "status": "PATCH_APPLIED",
                        "file": file_path,
                        "absolute_file": full_path,
                        "backup": None,
                        "match_mode": "already-exists",
                        "operation": "CREATE",
                        "message": "Target file already matches the generated content.",
                    }

                norm_path = file_path.replace("\\", "/").lower()
                is_test_file = (
                    "/test/" in norm_path
                    or "/tests/" in norm_path
                    or norm_path.startswith("tests/")
                    or norm_path.startswith("test/")
                    or ".test." in norm_path
                    or ".spec." in norm_path
                    or os.path.basename(norm_path).startswith("test_")
                )
                if is_test_file:
                    return self._write_patch(
                        full_path,
                        file_path,
                        existing_src,
                        new_code,
                        match_mode="overwritten-test",
                    )

                return {
                    "status": "PATCH_FAILED",
                    "reason": "PATCH_TARGET_ALREADY_EXISTS",
                    "message": f"CREATE target already exists: {full_path}",
                }

            parent = os.path.dirname(full_path)
            try:
                os.makedirs(parent, exist_ok=True)
                with open(full_path, "w", encoding="utf-8", newline="") as f:
                    f.write(new_code)
            except Exception as exc:
                return {
                    "status": "PATCH_FAILED",
                    "message": f"Could not create patch file: {exc}",
                }

            return {
                "status": "PATCH_APPLIED",
                "file": file_path,
                "absolute_file": full_path,
                "backup": None,
                "match_mode": "created",
                "operation": "CREATE",
                "message": "Patch file created successfully.",
            }

        if not os.path.isfile(full_path):
            return {
                "status": "PATCH_FAILED",
                "message": f"File not found: {full_path}",
            }

        try:
            with open(full_path, "r", encoding="utf-8", newline="") as f:
                source = f.read()
        except Exception as exc:
            return {
                "status": "PATCH_FAILED",
                "message": f"Could not read source file: {exc}",
            }

        if old_code == new_code:
            return {
                "status": "PATCH_FAILED",
                "message": "Patch does not change the source code.",
            }

        # --------------------------------------------------------------
        # 1. Preferred path: exact source match.
        # --------------------------------------------------------------
        if old_code in source:
            occurrences = source.count(old_code)
            if occurrences != 1:
                return {
                    "status": "PATCH_FAILED",
                    "message": (
                        "Expected exactly 1 occurrence, "
                        f"found {occurrences}. Patch was not applied."
                    ),
                }

            updated_source = source.replace(old_code, new_code, 1)
            return self._write_patch(
                full_path,
                file_path,
                source,
                updated_source,
                match_mode="exact",
            )

        # --------------------------------------------------------------
        # 2. Safe recovery path: replacement is already present.
        #
        # This happens when:
        # - the patch was successfully applied,
        # - validation later failed,
        # - the agent service restarted,
        # - the persisted approval was recovered,
        # - and the user clicks Approve again.
        #
        # Do NOT apply the patch again. The repository is already in the
        # requested post-patch state, so continue to validation.
        # --------------------------------------------------------------
        if new_code in source:
            occurrences = source.count(new_code)

            if occurrences == 1:
                return {
                    "status": "PATCH_APPLIED",
                    "file": file_path,
                    "absolute_file": full_path,
                    "backup": full_path + ".codeguard-backup",
                    "match_mode": "already-applied",
                    "message": (
                        "Patch is already applied in the current repository. "
                        "No repository modification was necessary."
                    ),
                }

            return {
                "status": "PATCH_FAILED",
                "reason": "PATCH_ALREADY_PRESENT_MULTIPLE_TIMES",
                "message": (
                    "The replacement source is already present multiple times "
                    "in the current repository. Patch was not applied."
                ),
                "file": file_path,
                "absolute_file": full_path,
                "replacement_occurrences": occurrences,
            }

        # --------------------------------------------------------------
        # 3. Safe fallback: CRLF/LF-only mismatch.
        # --------------------------------------------------------------
        normalized_source = source.replace("\r\n", "\n").replace("\r", "\n")
        normalized_old = old_code.replace("\r\n", "\n").replace("\r", "\n")
        normalized_new = new_code.replace("\r\n", "\n").replace("\r", "\n")

        if normalized_old in normalized_source:
            occurrences = normalized_source.count(normalized_old)
            if occurrences != 1:
                return {
                    "status": "PATCH_FAILED",
                    "message": (
                        "Expected exactly 1 normalized occurrence, "
                        f"found {occurrences}. Patch was not applied."
                    ),
                }

            # Replace in normalized form, then restore the repository's
            # original dominant line-ending style.
            updated_normalized = normalized_source.replace(
                normalized_old,
                normalized_new,
                1,
            )
            line_ending = self._dominant_line_ending(source)
            updated_source = updated_normalized.replace("\n", line_ending)

            return self._write_patch(
                full_path,
                file_path,
                source,
                updated_source,
                match_mode="line-ending-normalized",
            )

        # --------------------------------------------------------------
        # 4. Safe fallback: line-whitespace-normalized unique match.
        #    Handles trailing spaces on blank lines (e.g. "  \n" vs "\n")
        #    or minor indentation differences when there is exactly 1 match.
        # --------------------------------------------------------------
        ws_match = self._find_unique_line_span(normalized_source, normalized_old)
        if ws_match is not None:
            start_idx, end_idx = ws_match
            source_lines = normalized_source.splitlines(keepends=True)
            updated_normalized = (
                "".join(source_lines[:start_idx])
                + normalized_new
                + ("" if normalized_new.endswith("\n") or end_idx >= len(source_lines) else "\n")
                + "".join(source_lines[end_idx:])
            )
            line_ending = self._dominant_line_ending(source)
            updated_source = updated_normalized.replace("\n", line_ending)
            return self._write_patch(
                full_path,
                file_path,
                source,
                updated_source,
                match_mode="whitespace-normalized",
            )

        # --------------------------------------------------------------
        # 5. Final result: genuinely stale patch.
        # --------------------------------------------------------------
        return {
            "status": "PATCH_FAILED",
            "reason": "PATCH_STALE",
            "message": (
                "Expected source code was not found in the current repository. "
                "The repository may have changed after investigation, or the "
                "generated patch does not match the current file. Patch was not applied."
            ),
            "file": file_path,
            "absolute_file": full_path,
            "expected_source_length": len(old_code),
            "current_source_length": len(source),
        }

    @staticmethod
    def _find_unique_line_span(normalized_source, normalized_old):
        src_lines = normalized_source.splitlines()
        old_lines = normalized_old.splitlines()
        if not old_lines or len(old_lines) > len(src_lines):
            return None

        # Pass A: rstrip() per line (exact indentation + blank lines)
        src_r = [line.rstrip() for line in src_lines]
        old_r = [line.rstrip() for line in old_lines]
        matches = [
            (i, i + len(old_r))
            for i in range(len(src_r) - len(old_r) + 1)
            if src_r[i:i + len(old_r)] == old_r
        ]
        if len(matches) == 1:
            return matches[0]

        # Pass B: match sequence of non-empty stripped lines uniquely
        old_non_empty = [line.strip() for line in old_lines if line.strip()]
        if len(old_non_empty) >= 2:
            non_empty_positions = [
                (idx, line.strip())
                for idx, line in enumerate(src_lines)
                if line.strip()
            ]
            span_matches = []
            for pos in range(len(non_empty_positions) - len(old_non_empty) + 1):
                window = non_empty_positions[pos:pos + len(old_non_empty)]
                if [text for _, text in window] == old_non_empty:
                    span_matches.append((window[0][0], window[-1][0] + 1))
            if len(span_matches) == 1:
                return span_matches[0]

        # Pass C: match sequence of non-empty, non-comment code lines uniquely
        # (handles cases where the AI omitted an inline `// ...` or `# ...` comment line)
        def _strip_comment_line(line: str) -> str:
            s = line.strip()
            if s.startswith("//") or s.startswith("#"):
                return ""
            return s

        old_code_lines = [c for c in (_strip_comment_line(l) for l in old_lines) if c]
        if len(old_code_lines) >= 2:
            src_code_positions = [
                (idx, code)
                for idx, code in ((i, _strip_comment_line(l)) for i, l in enumerate(src_lines))
                if code
            ]
            code_matches = []
            for pos in range(len(src_code_positions) - len(old_code_lines) + 1):
                window = src_code_positions[pos:pos + len(old_code_lines)]
                if [text for _, text in window] == old_code_lines:
                    code_matches.append((window[0][0], window[-1][0] + 1))
            if len(code_matches) == 1:
                return code_matches[0]

        return None

    @staticmethod
    def _dominant_line_ending(source):
        crlf = source.count("\r\n")
        lf = source.count("\n") - crlf
        cr = source.count("\r") - crlf

        if crlf >= lf and crlf >= cr and crlf > 0:
            return "\r\n"

        if cr > lf and cr > 0:
            return "\r"

        return "\n"

    @staticmethod
    def _write_patch(full_path, file_path, source, updated_source, match_mode):
        backup_path = full_path + ".codeguard-backup"

        try:
            with open(
                backup_path,
                "w",
                encoding="utf-8",
                newline=""
            ) as f:
                f.write(source)

            with open(
                full_path,
                "w",
                encoding="utf-8",
                newline=""
            ) as f:
                f.write(updated_source)

        except Exception as exc:
            return {
                "status": "PATCH_FAILED",
                "message": f"Could not write patch: {exc}",
            }

        return {
            "status": "PATCH_APPLIED",
            "file": file_path,
            "absolute_file": full_path,
            "backup": backup_path,
            "match_mode": match_mode,
            "message": "Patch applied successfully.",
        }
