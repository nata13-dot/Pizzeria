import { ApiError } from "../api/client";
import type { Approval } from "../api/types";

const APPROVAL_CODES = ["approval_required", "approval_invalid", "approval_forbidden"];

/**
 * Ejecuta una acción; si el servidor pide autorización de un administrador,
 * la solicita y reintenta. Devuelve null si la persona cancela.
 */
export async function withApproval<T>(ask: (why: string) => Promise<Approval | null>, run: (approval?: Approval) => Promise<T>): Promise<T | null> {
  let approval: Approval | undefined;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await run(approval);
    } catch (e) {
      if (!(e instanceof ApiError) || !APPROVAL_CODES.includes(e.code)) throw e;
      const answer = await ask(e.message);
      if (!answer) return null;
      approval = answer;
    }
  }
  return null;
}
