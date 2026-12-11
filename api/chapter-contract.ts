import { z } from "zod";
import { chapterContractLimits } from "@contracts/chapter";

export { chapterContractLimits };

export const chapterPlanSchema = z.object({
  summary: z.string().trim().max(chapterContractLimits.summary),
  plan: z.string().trim().min(1).max(chapterContractLimits.plan),
  pov: z.string().trim().min(1).max(chapterContractLimits.pov),
  hook: z.string().trim().max(chapterContractLimits.hook),
});

export const chapterPlanLengthPrompt = `输出长度限制：summary 不超过 ${chapterContractLimits.summary} 字，plan 不超过 ${chapterContractLimits.plan} 字，pov 不超过 ${chapterContractLimits.pov} 字，hook 不超过 ${chapterContractLimits.hook} 字。pov 只写视角人物、叙述人称和必要知识边界，不要写创作说明或自我评价。`;
