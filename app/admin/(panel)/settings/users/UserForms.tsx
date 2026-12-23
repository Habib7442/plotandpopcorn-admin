"use client";

import { useActionState } from "react";
import { changeRole, inviteUser, setActive } from "./actions";
import { idle } from "@/lib/form";
import { SelectField, TextField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";

const ROLE_OPTIONS = [
  { value: "editor", label: "Editor" },
  { value: "admin", label: "Admin" },
];

export function InviteUserForm() {
  const [state, action] = useActionState(inviteUser, idle);
  return (
    <form action={action} className="space-y-4" noValidate>
      <StatusBanner state={state} labels={{ email: "Email", display_name: "Display name", role: "Role" }} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Email" name="email" type="email" required defaultValue={state.values?.email} error={state.fieldErrors?.email} />
        <TextField
          label="Display name"
          name="display_name"
          required
          maxLength={80}
          defaultValue={state.values?.display_name}
          error={state.fieldErrors?.display_name}
          hint="Shown in the audit log, for example “Claude (agent)”."
        />
        <SelectField
          label="Role"
          name="role"
          required
          defaultValue={state.values?.role ?? "editor"}
          options={ROLE_OPTIONS}
          error={state.fieldErrors?.role}
        />
      </div>
      <SubmitButton testId="invite-user">Invite user</SubmitButton>
    </form>
  );
}

/** Row actions: visible buttons, no hover menus (rule A13). */
export function UserRowActions({
  userId,
  displayName,
  role,
  isActive,
  isSelf,
}: {
  userId: string;
  displayName: string;
  role: "admin" | "editor";
  isActive: boolean;
  isSelf: boolean;
}) {
  const [roleState, roleAction] = useActionState(changeRole, idle);
  const [activeState, activeAction] = useActionState(setActive, idle);
  const selectId = `role-${userId}`;

  return (
    <div className="space-y-2">
      <StatusBanner state={roleState} />
      <StatusBanner state={activeState} />
      <div className="flex flex-wrap items-end gap-3">
        <form action={roleAction} className="flex items-end gap-2">
          <input type="hidden" name="user_id" value={userId} />
          <div>
            <label htmlFor={selectId} className="mb-1 block text-xs font-medium text-zinc-700">
              Role for {displayName}
            </label>
            <select id={selectId} name="role" defaultValue={role} className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm">
              {ROLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <SubmitButton variant="secondary" testId={`change-role-${userId}`}>
            Change role
          </SubmitButton>
        </form>
        {!isSelf && (
          <form action={activeAction}>
            <input type="hidden" name="user_id" value={userId} />
            <input type="hidden" name="is_active" value={isActive ? "false" : "true"} />
            <SubmitButton variant={isActive ? "danger" : "secondary"} testId={`${isActive ? "deactivate" : "reactivate"}-${userId}`}>
              {isActive ? "Deactivate" : "Reactivate"}
            </SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
