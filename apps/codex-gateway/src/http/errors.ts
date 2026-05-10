import type { FastifyReply } from "fastify";
import { ZodError } from "zod";
import { RepositoryError } from "../db/repository.js";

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
        message: error.message
      }
    });
  }

  const message = error instanceof Error ? error.message : "Unknown error";
  return reply.status(500).send({
    error: {
      code: "INTERNAL_ERROR",
      message
    }
  });
}
