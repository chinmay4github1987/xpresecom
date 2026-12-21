import type { components } from "./schema";
import { request } from "./client";

export type ChatMessage = components["schemas"]["ChatMessage"];
export type ChatReply = components["schemas"]["ChatReply"];

/** The server keeps no chat state: send the conversation, alternating and starting and ending with the user. */
export const MAX_CHAT_MESSAGES = 21;

export function assistantChat(accessToken: string, messages: ChatMessage[], fetchImpl: typeof fetch = fetch): Promise<ChatReply> {
  return request<ChatReply>("POST", "/assistant/chat", { body: { messages }, accessToken, fetchImpl });
}

/** The most recent turns that fit the server's limit, still starting with a user message. */
export function recentTurns(messages: ChatMessage[]): ChatMessage[] {
  const recent = messages.slice(-MAX_CHAT_MESSAGES);
  return recent[0]?.role === "assistant" ? recent.slice(1) : recent;
}
