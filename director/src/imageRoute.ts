/*
 * ============================================================================================
 *  IMAGE ROUTE HOOK — DELIBERATELY NOT IMPLEMENTED
 * ============================================================================================
 *
 *  Placeholder for a later "route (a)": sending a cropped camera frame to an image-capable
 *  model for visually novel events. Nothing calls this today and it must stay unused until:
 *    1. the shared contract (shared/protocol.ts) gains a way to reference an image (it carries
 *       none now, by design: "events carry numbers and short labels only");
 *    2. the owner has agreed the privacy rules for sending frames off the Mac;
 *    3. it is wired through the same gating, UsageLedger limits and validation as text beats.
 *
 *  Until then the director is text-only and this function throws.
 * ============================================================================================
 */
import type { BeatStep, PerceptionEvent } from "./protocol.ts";

export const IMAGE_ROUTE_ENABLED = false;

export interface ImageRouteRequest {
  event: PerceptionEvent;
  // Future: a reference to a cropped frame held by the page. Not part of the contract yet.
}

export async function describeWithImage(_request: ImageRouteRequest): Promise<BeatStep[]> {
  throw new Error("image route is not implemented; the director is text-only");
}
