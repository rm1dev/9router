import { getExecutor } from "../../executors/index.js";
import { createErrorResult } from "../../utils/error.js";

export async function resolveCopilotAuto({
  provider,
  model,
  body,
  credentials,
  sessionKey,
  log,
  proxyOptions,
  onCredentialsRefreshed,
}) {
  const executor = provider === "github" ? getExecutor(provider) : null;
  if (!executor?.isAutoModel?.(model)) {
    return { model, body, credentials };
  }

  const resolution = await executor.resolveAutoModel({
    body,
    credentials,
    sessionKey,
    log,
    proxyOptions,
    onCredentialsRefreshed,
  });
  if (!resolution.ok) {
    return {
      model,
      body,
      credentials,
      errorResult: createErrorResult(resolution.status, resolution.message),
    };
  }

  const resolvedModel = resolution.decision.model;
  return {
    model: resolvedModel,
    body: { ...body, model: resolvedModel },
    credentials: {
      ...resolution.credentials,
      copilotSessionToken: resolution.decision.sessionToken,
    },
  };
}
