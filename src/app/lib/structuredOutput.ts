import {
  ContentFilterFinishReasonError,
  LengthFinishReasonError,
} from "openai/error";
import { AnalysisValidationError } from "./analysisV2";

// Responses usage counts the same tokens the chat-completions recorder prices.
export function completionUsage(response: {
  model?: string;
  usage?: { input_tokens?: number; output_tokens?: number } | null;
}) {
  const usage = response.usage;
  return {
    model: response.model,
    usage:
      usage &&
      typeof usage.input_tokens === "number" &&
      typeof usage.output_tokens === "number"
        ? {
            prompt_tokens: usage.input_tokens,
            completion_tokens: usage.output_tokens,
          }
        : null,
  };
}

// Chat Completions raised these from finish_reason. Responses reports the same
// stops as incomplete_details and leaves output_parsed null.
export function takeParsed<T>(
  response: {
    status?: string | null;
    incomplete_details?: { reason?: string | null } | null;
    output_parsed: T | null;
  },
  empty: string,
): T {
  if (response.status === "incomplete") {
    const reason = response.incomplete_details?.reason;
    if (reason === "max_output_tokens") throw new LengthFinishReasonError();
    if (reason === "content_filter") throw new ContentFilterFinishReasonError();
  }
  if (response.output_parsed == null) throw new AnalysisValidationError(empty);
  return response.output_parsed;
}
