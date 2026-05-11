import type { FastifyReply } from "fastify";
import { ZodError } from "zod";
import { RepositoryError } from "../db/repository.js";
import { redactSecrets } from "../security/redactSecrets.js";
import { WorkspacePathError } from "../workspace/pathSafety.js";

export function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply.status(400).send({
      error: {
        code: "VALIDATION_ERROR",
        message: error.issues.map((issue) => issue.message).join("; ")
      }
    });
  }

  if (error instanceof RepositoryError) {
    const statusCode = error.code.endsWith("_NOT_FOUND") ? 404 : 409;
    return reply.status(statusCode).send({
      error: {
        code: error.code,
        message: redactSecrets(error.message)
      }
    });
  }

  if (error instanceof WorkspacePathError) {
    return reply.status(400).send({
      error: {
        code: "WORKSPACE_PATH_VIOLATION",
        message: redactSecrets(error.message)
      }
    });
  }

  const message = redactSecrets(error instanceof Error ? error.message : "Unknown error");
  return reply.status(500).send({
    error: {
      code: "INTERNAL_ERROR",
      message
    }
  });
}
