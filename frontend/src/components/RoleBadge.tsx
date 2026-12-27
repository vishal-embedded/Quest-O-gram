import { ShieldCheck, Users } from "lucide-react";
import type { GroupRole } from "../types";

/**
 * Strictly renders group-scoped membership roles: CREATOR or MEMBER.
 * Never displays permanent account labels like HOST or USER.
 */
export function RoleBadge({
  role,
  size = "sm",
}: {
  role: GroupRole;
  size?: "xs" | "sm";
}) {
  const isCreator = role === "CREATOR";
  const padding = size === "xs" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold uppercase tracking-wider ${padding} ${
        isCreator
          ? "border border-forest-200 bg-forest-50 text-forest-700"
          : "border border-cream-300 bg-cream-100 text-forest-600"
      }`}
      title={
        isCreator
          ? "CREATOR role in this group only"
          : "MEMBER role in this group only"
      }
    >
      {isCreator ? (
        <ShieldCheck className={size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5"} />
      ) : (
        <Users className={size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5"} />
      )}
      {role}
    </span>
  );
}
