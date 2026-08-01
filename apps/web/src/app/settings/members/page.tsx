import { listMembers } from "@automon/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { addMemberAction, changeRoleAction, removeMemberAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function MembersPage() {
  const session = await requirePageOrganization();
  const { db } = getDb();
  const members = await listMembers(db, {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Add member</CardTitle>
          <CardDescription>
            Adds an existing local user by email. Email invitations are out of scope for Phase 6.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={addMemberAction} className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="role">Role</Label>
              <Select id="role" name="role" defaultValue="member">
                <option value="admin">Admin</option>
                <option value="member">Member</option>
                <option value="viewer">Viewer</option>
              </Select>
            </div>
            <Button type="submit">Add member</Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {members.map((member) => (
          <Card key={member.id}>
            <CardHeader>
              <CardTitle className="text-base">{member.name}</CardTitle>
              <CardDescription>
                {member.email} · {member.role}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <form
                action={changeRoleAction.bind(null, member.id)}
                className="flex items-center gap-2"
              >
                <Select
                  name="role"
                  defaultValue={member.role}
                  aria-label={`Role for ${member.email}`}
                >
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                  <option value="viewer">Viewer</option>
                </Select>
                <Button type="submit" variant="outline">
                  Update role
                </Button>
              </form>
              <form action={removeMemberAction.bind(null, member.id)}>
                <Button type="submit" variant="destructive">
                  Remove
                </Button>
              </form>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
