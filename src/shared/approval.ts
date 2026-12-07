/** Account approval state. `pending` accounts may only reach their profile until an admin approves them. */
export const APPROVAL_STATUSES = ["pending", "approved"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** Error code of the 403 every feature route answers to a pending account. */
export const ACCOUNT_PENDING_CODE = "account_pending";

/** Stored status, or `approved` when the column is null/unknown (a legacy row: never lock anyone out by guessing). */
export const approvalOrApproved = (v: string | null | undefined): ApprovalStatus => (v === "pending" ? "pending" : "approved");
