import "server-only";
import { z } from "zod";
import type { Json } from "../supabase/database.types";
import type { createClient } from "../supabase/server";
import type { Citation } from "../types";
import { AiError } from "./errors";
import { MAX_CITATIONS } from "./excerpts";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** One saved message of the Tutor chat. `id` is the database's (oldest has the smallest). */
export interface StoredMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  /** The pages an answer cites. */
  citations?: Citation[];
}

const citationsSchema = z.array(z.object({ page: z.number().int().positive(), fileId: z.string().optional(), file: z.string().optional() })).min(1).max(MAX_CITATIONS);

/** How many saved messages the Tutor shows when it opens. */
export const TUTOR_HISTORY_SHOWN = 50;

/** A table that isn't there yet (the migration wasn't run) is a setup problem, not "something went wrong". */
function problem(error: { message: string }, what: string): AiError {
  console.error(`[tutor] couldn't ${what}`, error);
  return /tutor_messages|schema cache|relation .* does not exist/i.test(error.message)
    ? new AiError("not_configured", "The tutor's chat history needs a database update. Run supabase/migrations/add_tutor_messages.sql.")
    : new AiError("failed", `We couldn't ${what}. Please try again.`);
}

/** The last `limit` messages of this user's chat about the material, oldest first. */
export async function loadTutorMessages(supabase: Supabase, userId: string, materialId: string, limit: number): Promise<StoredMessage[]> {
  const read = (columns: string) =>
    supabase
      .from("tutor_messages")
      .select(columns)
      .eq("user_id", userId)
      .eq("material_id", materialId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
  let { data, error } = await read("id, role, content, citations");
  // Before add_tutor_retrieval.sql there is no citations column.
  if (error?.code === "42703") ({ data, error } = await read("id, role, content"));
  if (error) throw problem(error, "load your earlier chat");
  return (data as unknown as (Omit<StoredMessage, "citations"> & { citations?: unknown })[]).reverse().map(({ citations, ...message }) => {
    const cited = citationsSchema.safeParse(citations);
    return cited.success ? { ...message, citations: cited.data } : message;
  });
}

/**
 * Save an answered question: both messages, in one statement so one is never saved without the other.
 * When `replaceId` is given (Regenerate), the answer it names is replaced: the new one is added first,
 * so a failure never loses an answer, and then the old one is deleted. Throws AiError.
 */
export async function saveTutorExchange(
  supabase: Supabase,
  userId: string,
  materialId: string,
  exchange: { question: string | null; answer: string; replaceId?: number; citations?: Citation[] },
): Promise<void> {
  const rows = [
    ...(exchange.question === null ? [] : [{ user_id: userId, material_id: materialId, role: "user" as const, content: exchange.question }]),
    {
      user_id: userId,
      material_id: materialId,
      role: "assistant" as const,
      content: exchange.answer,
      ...(exchange.citations?.length ? { citations: exchange.citations as unknown as Json } : {}),
    },
  ];
  const { error } = await supabase.from("tutor_messages").insert(rows);
  if (error) throw problem(error, "save this chat");
  if (exchange.replaceId !== undefined) {
    const { error: removeError } = await supabase.from("tutor_messages").delete().eq("user_id", userId).eq("id", exchange.replaceId);
    if (removeError) throw problem(removeError, "replace the earlier answer");
  }
}

/** New chat: delete this user's messages for the material. */
export async function clearTutorMessages(supabase: Supabase, userId: string, materialId: string): Promise<void> {
  const { error } = await supabase.from("tutor_messages").delete().eq("user_id", userId).eq("material_id", materialId);
  if (error) throw problem(error, "clear your chat");
}
