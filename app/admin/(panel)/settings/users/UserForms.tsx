"use client";

import { useActionState } from "react";
import { changeRole, inviteUser, setActive } from "./actions";
import { idle } from "@/lib/form";
import { SelectField, TextField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

const ROLE_OPTIONS = [
  { value: "editor", label: "Editor" },
  { value: "admin", label: "Admin" },
];

export function InviteUserForm() {
  const [state, action] = useActionState(inviteUser, idle);
  return (
    <form action={action} className="space-y-4" noValidate>
      <StatusBanner state={state} labels={{ email: "Email", display_name: "Display name", role: "Role" }} />
      <div className="grid gap-4 md:grid-cols-[1fr_1fr_180px]">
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
      <div className="flex justify-end">
        <SubmitButton testId="invite-user">Invite user</SubmitButton>
      </div>
    </form>
  );
}

/** Row actions: visible buttons, no hover or "⋯" menus (rule A13). */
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
      <div className="flex flex-wrap items-center gap-2">
        <form action={roleAction} className="flex items-center gap-2">
          <input type="hidden" name="user_id" value={userId} />
          <label htmlFor={selectId} className="text-xs font-medium text-muted-foreground">
            Role<span className="sr-only"> for {displayName}</span>
          </label>
          <NativeSelect id={selectId} name="role" defaultValue={role} size="sm" className="w-28 [&>select]:h-8">
            {ROLE_OPTIONS.map((o) => (
              <NativeSelectOption key={o.value} value={o.value}>
                {o.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <SubmitButton variant="secondary" size="sm" testId={`change-role-${userId}`}>
            Change role
          </SubmitButton>
        </form>
        {!isSelf && (
          <form action={activeAction}>
            <input type="hidden" name="user_id" value={userId} />
            <input type="hidden" name="is_active" value={isActive ? "false" : "true"} />
            <SubmitButton
              variant={isActive ? "danger" : "secondary"}
              size="sm"
              testId={`${isActive ? "deactivate" : "reactivate"}-${userId}`}
            >
              {isActive ? "Deactivate" : "Reactivate"}
            </SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
