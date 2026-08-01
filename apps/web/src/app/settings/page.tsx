import { getOrganizationSettings } from "@automon/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { updateSettingsAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function OrganizationSettingsPage() {
  const session = await requirePageOrganization();
  const { db } = getDb();
  const settings = await getOrganizationSettings(db, {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Organization</CardTitle>
        <CardDescription>Name, timezone, and run retention (7–3650 days).</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={updateSettingsAction} className="grid max-w-lg gap-4">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" defaultValue={settings.name} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="timezone">Timezone</Label>
            <Input id="timezone" name="timezone" defaultValue={settings.timezone} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="runRetentionDays">Run retention (days)</Label>
            <Input
              id="runRetentionDays"
              name="runRetentionDays"
              type="number"
              min={7}
              max={3650}
              defaultValue={settings.runRetentionDays}
              required
            />
          </div>
          <Button type="submit">Save settings</Button>
        </form>
      </CardContent>
    </Card>
  );
}
