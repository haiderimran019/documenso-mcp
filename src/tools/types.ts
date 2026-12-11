import type { z } from 'zod';
import type { ToolContext, ToolResult } from './shared.js';

export interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

export interface ToolDefinition<S extends z.ZodObject = z.ZodObject> {
  name: string;
  title: string;
  description: string;
  inputSchema: S;
  annotations: ToolAnnotations;
  handler(ctx: ToolContext, input: z.infer<S>): Promise<ToolResult>;
}

/** Keeps the generic input type tied to the schema when declaring a tool. */
export function defineTool<S extends z.ZodObject>(tool: ToolDefinition<S>): ToolDefinition<S> {
  return tool;
}
