CREATE TYPE "public"."automation_category" AS ENUM('data-validation', 'api-test', 'billing', 'etl', 'reconciliation', 'security', 'backup', 'reporting', 'synthetic-monitoring', 'other');--> statement-breakpoint
CREATE TYPE "public"."automation_health" AS ENUM('unknown', 'healthy', 'warning', 'failing', 'running', 'delayed', 'missing', 'stuck', 'maintenance', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."schedule_type" AS ENUM('interval', 'cron');--> statement-breakpoint
CREATE TABLE "automation_environments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"environment_id" uuid NOT NULL,
	"monitoring_enabled" boolean DEFAULT true NOT NULL,
	"schedule_type" "schedule_type" DEFAULT 'interval' NOT NULL,
	"interval_seconds" integer NOT NULL,
	"cron_expression" text,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"grace_period_seconds" integer DEFAULT 0 NOT NULL,
	"max_runtime_seconds" integer,
	"monitoring_starts_at" timestamp with time zone,
	"first_report_at" timestamp with time zone,
	"current_health" "automation_health" DEFAULT 'unknown' NOT NULL,
	"current_health_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_expected_at" timestamp with time zone,
	"missing_at" timestamp with time zone,
	"last_report_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_warning_at" timestamp with time zone,
	"last_failure_at" timestamp with time zone,
	"last_effective_run_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "automation_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "automations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" "automation_category" NOT NULL,
	"team_id" uuid,
	"primary_owner_id" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "environments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"is_production" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automation_environments" ADD CONSTRAINT "automation_environments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_environments" ADD CONSTRAINT "automation_environments_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_environments" ADD CONSTRAINT "automation_environments_environment_id_environments_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_tags" ADD CONSTRAINT "automation_tags_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_tags" ADD CONSTRAINT "automation_tags_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_tags" ADD CONSTRAINT "automation_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_primary_owner_id_user_id_fk" FOREIGN KEY ("primary_owner_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environments" ADD CONSTRAINT "environments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "automation_environments_org_auto_env_uidx" ON "automation_environments" USING btree ("organization_id","automation_id","environment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "automation_tags_org_auto_tag_uidx" ON "automation_tags" USING btree ("organization_id","automation_id","tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "automations_org_slug_uidx" ON "automations" USING btree ("organization_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "environments_org_slug_uidx" ON "environments" USING btree ("organization_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_org_slug_uidx" ON "tags" USING btree ("organization_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "teams_org_slug_uidx" ON "teams" USING btree ("organization_id","slug");