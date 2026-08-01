import { WEBHOOK_EVENT_TYPES } from "@automon/contracts";
import { listAlertRules, listNotificationChannels } from "@automon/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getDb } from "@/lib/db";
import { requirePageOrganization } from "@/lib/session";
import { createRuleAction, disableRuleAction } from "../actions";

export const dynamic = "force-dynamic";

const selectableEvents = WEBHOOK_EVENT_TYPES.filter((type) => type !== "channel.test");

export default async function AlertRulesPage() {
  const session = await requirePageOrganization();
  const actor = {
    userId: session.user.id,
    organizationId: session.organization!.id,
    role: session.organization!.role,
  };
  const { db } = getDb();
  const [rules, channels] = await Promise.all([
    listAlertRules(db, actor),
    listNotificationChannels(db, actor),
  ]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Create alert rule</CardTitle>
          <CardDescription>
            Match enabled webhook channels to monitoring events. Cooldown suppresses repeats for the
            same unresolved incident.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createRuleAction} className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="rule-name">Name</Label>
              <Input id="rule-name" name="name" required minLength={2} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rule-channel">Channel</Label>
              <Select id="rule-channel" name="channelId" required defaultValue="">
                <option value="" disabled>
                  Select channel
                </option>
                {channels.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.name}
                  </option>
                ))}
              </Select>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Event types</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {selectableEvents.map((type) => (
                  <label key={type} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="eventTypes" value={type} />
                    {type}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="cooldown">Cooldown (seconds)</Label>
                <Input id="cooldown" name="cooldownSeconds" type="number" defaultValue={3600} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="recovery">Send recovery</Label>
                <Select id="recovery" name="sendRecovery" defaultValue="true">
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </Select>
              </div>
            </div>
            <Button type="submit">Create rule</Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {rules.map((rule) => (
          <Card key={rule.id}>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardTitle>{rule.name}</CardTitle>
                <CardDescription>{rule.eventTypes.join(", ")}</CardDescription>
              </div>
              <Badge variant={rule.enabled ? "secondary" : "muted"}>
                {rule.enabled ? "Enabled" : "Disabled"}
              </Badge>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3 text-sm text-ink-500">
              <span>Cooldown {rule.cooldownSeconds}s</span>
              <span>Recovery {rule.sendRecovery ? "on" : "off"}</span>
              {rule.enabled ? (
                <form action={disableRuleAction.bind(null, rule.id)}>
                  <Button type="submit" variant="outline">
                    Disable
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
