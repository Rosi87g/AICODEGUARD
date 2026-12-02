class ApprovalService:

    def approve(self, fix_result):

        if not fix_result:

            return {
                "approved": False,
                "reason": "No fix available."
            }

        if fix_result.get("status") != "PATCH_GENERATED":

            return {
                "approved": False,
                "reason": "No valid patch is available."
            }

        return {
            "approved": True,
            "reason": "Human approval granted."
        }