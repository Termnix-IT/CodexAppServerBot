const REDACTED = "[REDACTED]";

const SECRET_ASSIGNMENT_PATTERN =
  /\b([A-Z0-9_]*(?:API[_-]?KEY|TOKEN|SECRET|PASSWORD|PASSWD|PRIVATE[_-]?KEY|ACCESS[_-]?KEY)[A-Z0-9_]*)\s*([:=])\s*(['"]?)([^\s'"]{4,})(['"]?)/gi;

const SECRET_PATTERNS: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\bsk-[A-Za-z0-9_-]{12,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}/g,
  /\b(?:mfa\.)?[A-Za-z0-9_-]{23,28}\.[A-Za-z0-9_-]{6,7}\.[A-Za-z0-9_-]{27,}\b/g
];

export function redactSecrets(value: string): string {
  let redacted = value.replace(SECRET_ASSIGNMENT_PATTERN, (_match, key: string, separator: string, quote: string) => {
    const closingQuote = quote ? quote : "";
    return `${key}${separator}${quote}${REDACTED}${closingQuote}`;
  });

  for (const pattern of SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, REDACTED);
  }

  return redacted;
}

export function redactCommandResult<T extends { stdout: string; stderr: string }>(result: T): T {
  return {
    ...result,
    stdout: redactSecrets(result.stdout),
    stderr: redactSecrets(result.stderr)
  };
}
