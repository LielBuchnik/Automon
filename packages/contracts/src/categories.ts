import { z } from "zod";

export const AUTOMATION_CATEGORIES = [
  "data-validation",
  "api-test",
  "billing",
  "etl",
  "reconciliation",
  "security",
  "backup",
  "reporting",
  "synthetic-monitoring",
  "other",
] as const;

export const automationCategorySchema = z.enum(AUTOMATION_CATEGORIES);
