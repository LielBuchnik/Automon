"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AUTOMATION_CATEGORIES } from "@automon/contracts";
import { normalizeSlug } from "@automon/domain/validation";
import { createAutomationAction } from "@/app/automations/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatCategory, formatInterval } from "@/lib/format";

type FormOptions = {
  environments: { id: string; name: string; slug: string; isProduction: boolean }[];
  teams: { id: string; name: string; slug: string }[];
  owners: { id: string; name: string; email: string }[];
  existingTags: { id: string; name: string; slug: string }[];
  defaultOwnerId: string;
  defaultTimezone: string;
};

const STEPS = ["Basic info", "Environment & schedule", "Review"] as const;

export function CreateAutomationForm({ options }: { options: FormOptions }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(AUTOMATION_CATEGORIES[0]);
  const [primaryOwnerId, setPrimaryOwnerId] = useState(options.defaultOwnerId);
  const [teamId, setTeamId] = useState("");
  const [tags, setTags] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [environmentId, setEnvironmentId] = useState(options.environments[0]?.id ?? "");
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [intervalValue, setIntervalValue] = useState("60");
  const [intervalUnit, setIntervalUnit] = useState<"minutes" | "hours">("minutes");
  const [gracePeriodSeconds, setGracePeriodSeconds] = useState("300");
  const [timezone, setTimezone] = useState(options.defaultTimezone);
  const [monitoringStartsAt, setMonitoringStartsAt] = useState("");
  const [maxRuntimeSeconds, setMaxRuntimeSeconds] = useState("");

  const autoSlug = useMemo(() => normalizeSlug(name), [name]);
  const effectiveSlug = slugTouched ? slug : autoSlug;

  const intervalPreviewSeconds = useMemo(() => {
    const value = Number(intervalValue);
    if (!Number.isFinite(value) || value <= 0) return 0;
    return intervalUnit === "hours" ? value * 3600 : value * 60;
  }, [intervalValue, intervalUnit]);

  function onNameChange(value: string) {
    setName(value);
    if (!slugTouched) {
      setSlug(normalizeSlug(value));
    }
  }

  function onSlugChange(value: string) {
    setSlugTouched(true);
    setSlug(normalizeSlug(value));
  }

  function canAdvance(): boolean {
    if (step === 0) {
      return name.trim().length >= 2 && effectiveSlug.length >= 2 && Boolean(primaryOwnerId);
    }
    if (step === 1) {
      return Boolean(environmentId) && Number(intervalValue) > 0 && timezone.trim().length > 0;
    }
    return true;
  }

  function submit() {
    setError(null);
    const formData = new FormData();
    formData.set("name", name.trim());
    formData.set("slug", effectiveSlug);
    formData.set("description", description.trim());
    formData.set("category", category);
    formData.set("primaryOwnerId", primaryOwnerId);
    formData.set("teamId", teamId);
    formData.set("tags", tags);
    formData.set("enabled", String(enabled));
    formData.set("environmentId", environmentId);
    formData.set("monitoringEnabled", String(monitoringEnabled));
    formData.set("intervalValue", intervalValue);
    formData.set("intervalUnit", intervalUnit);
    formData.set("gracePeriodSeconds", gracePeriodSeconds);
    formData.set("timezone", timezone.trim());
    formData.set(
      "monitoringStartsAt",
      monitoringStartsAt ? new Date(monitoringStartsAt).toISOString() : "",
    );
    formData.set("maxRuntimeSeconds", maxRuntimeSeconds);

    startTransition(async () => {
      const result = await createAutomationAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/automations/${result.slug}`);
      router.refresh();
    });
  }

  const selectedEnvironment = options.environments.find((env) => env.id === environmentId);
  const selectedOwner = options.owners.find((owner) => owner.id === primaryOwnerId);
  const selectedTeam = options.teams.find((team) => team.id === teamId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {STEPS.map((label, index) => (
          <button
            key={label}
            type="button"
            onClick={() => index < step && setStep(index)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              index === step
                ? "bg-accent text-white"
                : index < step
                  ? "bg-accent-soft text-accent"
                  : "bg-ink-100 text-ink-500"
            }`}
          >
            {index + 1}. {label}
          </button>
        ))}
      </div>

      {step === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Basic information</CardTitle>
            <CardDescription>Name, ownership, and classification.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => onNameChange(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="slug">Slug</Label>
              <Input
                id="slug"
                value={effectiveSlug}
                onChange={(e) => onSlugChange(e.target.value)}
                pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
                required
              />
              <p className="text-xs text-ink-500">Auto-generated from name. Edit anytime.</p>
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              <Select id="category" value={category} onChange={(e) => setCategory(e.target.value)}>
                {AUTOMATION_CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {formatCategory(item)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="primaryOwnerId">Primary owner</Label>
              <Select
                id="primaryOwnerId"
                value={primaryOwnerId}
                onChange={(e) => setPrimaryOwnerId(e.target.value)}
              >
                {options.owners.map((owner) => (
                  <option key={owner.id} value={owner.id}>
                    {owner.name} ({owner.email})
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="teamId">Team (optional)</Label>
              <Select id="teamId" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                <option value="">No team</option>
                {options.teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tags">Tags (comma-separated)</Label>
              <Input
                id="tags"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="billing, nightly"
                list="existing-tags"
              />
              <datalist id="existing-tags">
                {options.existingTags.map((tag) => (
                  <option key={tag.id} value={tag.name} />
                ))}
              </datalist>
              <p className="text-xs text-ink-500">
                Autocomplete suggests existing organization tags; new names create tags on save.
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm text-ink-700 md:col-span-2">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="rounded border-[var(--border)]"
              />
              Enabled after creation
            </label>
          </CardContent>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Environment & schedule</CardTitle>
            <CardDescription>
              Where this automation runs and how often it should report.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="environmentId">Environment</Label>
              <Select
                id="environmentId"
                value={environmentId}
                onChange={(e) => setEnvironmentId(e.target.value)}
              >
                {options.environments.map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.name}
                    {env.isProduction ? " (production)" : ""}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="timezone">Timezone</Label>
              <Input id="timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="intervalValue">Interval</Label>
              <div className="flex gap-2">
                <Input
                  id="intervalValue"
                  type="number"
                  min={1}
                  value={intervalValue}
                  onChange={(e) => setIntervalValue(e.target.value)}
                />
                <Select
                  value={intervalUnit}
                  onChange={(e) => setIntervalUnit(e.target.value as "minutes" | "hours")}
                >
                  <option value="minutes">Minutes</option>
                  <option value="hours">Hours</option>
                </Select>
              </div>
              {intervalPreviewSeconds > 0 ? (
                <p className="text-xs text-ink-500">
                  Runs every {formatInterval(intervalPreviewSeconds)}
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="gracePeriodSeconds">Grace period (seconds)</Label>
              <Input
                id="gracePeriodSeconds"
                type="number"
                min={0}
                value={gracePeriodSeconds}
                onChange={(e) => setGracePeriodSeconds(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="monitoringStartsAt">Monitoring starts at (optional)</Label>
              <Input
                id="monitoringStartsAt"
                type="datetime-local"
                value={monitoringStartsAt}
                onChange={(e) => setMonitoringStartsAt(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="maxRuntimeSeconds">Max runtime (seconds, optional)</Label>
              <Input
                id="maxRuntimeSeconds"
                type="number"
                min={1}
                value={maxRuntimeSeconds}
                onChange={(e) => setMaxRuntimeSeconds(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-ink-700 md:col-span-2">
              <input
                type="checkbox"
                checked={monitoringEnabled}
                onChange={(e) => setMonitoringEnabled(e.target.checked)}
                className="rounded border-[var(--border)]"
              />
              Monitoring enabled
            </label>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card>
          <CardHeader>
            <CardTitle>Review</CardTitle>
            <CardDescription>Confirm settings before creating the automation.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Name</dt>
                <dd className="mt-1 font-medium">{name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Slug</dt>
                <dd className="mt-1 font-medium">{effectiveSlug}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Category
                </dt>
                <dd className="mt-1 font-medium">{formatCategory(category)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Owner
                </dt>
                <dd className="mt-1 font-medium">{selectedOwner?.name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Environment
                </dt>
                <dd className="mt-1 font-medium">{selectedEnvironment?.name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Schedule
                </dt>
                <dd className="mt-1 font-medium">
                  Every {formatInterval(intervalPreviewSeconds)} · {gracePeriodSeconds}s grace
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Team</dt>
                <dd className="mt-1 font-medium">{selectedTeam?.name ?? "None"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                  Status
                </dt>
                <dd className="mt-1 font-medium">
                  {enabled ? "Enabled" : "Disabled"} ·{" "}
                  {monitoringEnabled ? "Monitoring on" : "Monitoring off"}
                </dd>
              </div>
              {description ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Description
                  </dt>
                  <dd className="mt-1 text-sm text-ink-700">{description}</dd>
                </div>
              ) : null}
            </dl>
          </CardContent>
        </Card>
      ) : null}

      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={step === 0 || pending}
          onClick={() => setStep((current) => Math.max(0, current - 1))}
        >
          Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button
            type="button"
            disabled={!canAdvance() || pending}
            onClick={() => setStep((s) => s + 1)}
          >
            Continue
          </Button>
        ) : (
          <Button type="button" disabled={pending || !canAdvance()} onClick={submit}>
            {pending ? "Creating…" : "Create automation"}
          </Button>
        )}
      </div>
    </div>
  );
}
