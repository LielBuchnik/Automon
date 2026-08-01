import { listDeliveriesQuerySchema } from "@automon/contracts";
import { listNotificationDeliveries } from "@automon/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { retryDeliveryAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function DeliveriesPage() {
  const session = await requirePageOrganization();
  const query = listDeliveriesQuerySchema.parse({});
  const { db } = getDb();
  const result = await listNotificationDeliveries(
    db,
    {
      userId: session.user.id,
      organizationId: session.organization!.id,
      role: session.organization!.role,
    },
    query,
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Delivery history</CardTitle>
          <CardDescription>Webhook attempts for this organization.</CardDescription>
        </CardHeader>
      </Card>
      {result.items.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-ink-500">No deliveries yet.</CardContent>
        </Card>
      ) : (
        result.items.map((item) => (
          <Card key={item.id}>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardTitle className="text-base">{item.eventType}</CardTitle>
                <CardDescription>
                  {item.channelName ?? "Channel removed"} · attempts {item.attemptCount}
                </CardDescription>
              </div>
              <Badge variant="muted">{item.status}</Badge>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3 text-sm text-ink-500">
              <span>Created {item.createdAt}</span>
              {item.responseStatus != null ? <span>HTTP {item.responseStatus}</span> : null}
              {item.lastError ? <span className="text-red-700">{item.lastError}</span> : null}
              {item.status === "failed" && item.outboxEventId ? (
                <form action={retryDeliveryAction.bind(null, item.id)}>
                  <Button type="submit" variant="outline">
                    Retry
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
