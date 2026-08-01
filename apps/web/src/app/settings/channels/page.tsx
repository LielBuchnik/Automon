import { listNotificationChannels } from "@automon/domain";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { ChannelForms } from "./channel-forms";

export const dynamic = "force-dynamic";

export default async function ChannelsPage() {
  const session = await requirePageOrganization();
  const { db } = getDb();
  const channels = await listNotificationChannels(db, {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Create webhook channel</CardTitle>
          <CardDescription>
            Configuration and signing secret are encrypted at rest. The secret is shown once.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChannelForms mode="create" />
        </CardContent>
      </Card>

      <div className="space-y-3">
        {channels.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-ink-500">No channels yet.</CardContent>
          </Card>
        ) : (
          channels.map((channel) => (
            <Card key={channel.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle>{channel.name}</CardTitle>
                  <CardDescription>Webhook · created {channel.createdAt}</CardDescription>
                </div>
                <Badge variant={channel.enabled ? "secondary" : "muted"}>
                  {channel.enabled ? "Enabled" : "Disabled"}
                </Badge>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-ink-500">
                  Last test: {channel.lastTestStatus ?? "never"}
                  {channel.lastTestedAt ? ` · ${channel.lastTestedAt}` : ""}
                </p>
                <ChannelForms mode="manage" channelId={channel.id} />
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
