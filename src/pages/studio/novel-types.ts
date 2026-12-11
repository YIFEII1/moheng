import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../api/router";

type RouterOutputs = inferRouterOutputs<AppRouter>;

export type NovelDetail = RouterOutputs["novel"]["detail"];
export type NovelCharacter = NovelDetail["people"][number];
export type NovelChapter = NovelDetail["chapters"][number];
export type VisualAsset = NovelDetail["visuals"][number];
