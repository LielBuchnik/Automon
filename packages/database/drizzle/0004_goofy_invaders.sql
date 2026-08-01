CREATE INDEX "automation_environments_org_health_idx" ON "automation_environments" USING btree ("organization_id","current_health");--> statement-breakpoint
CREATE INDEX "run_metrics_org_name_created_idx" ON "run_metrics" USING btree ("organization_id","name","created_at");--> statement-breakpoint
CREATE INDEX "runs_org_received_idx" ON "runs" USING btree ("organization_id","received_at");--> statement-breakpoint
CREATE INDEX "runs_org_status_received_idx" ON "runs" USING btree ("organization_id","status","received_at");--> statement-breakpoint
CREATE INDEX "incident_events_org_type_created_idx" ON "incident_events" USING btree ("organization_id","event_type","created_at");
