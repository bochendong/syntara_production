import type { NotebookProblemImageAsset } from '../../../../lib/problem-bank/schema';

// Enable a drawing attachment only for an explicit graphical task. A reference
// to a graph, an optional hint or a probability draw is not an instruction.
export function answerDiagram(content: Record<string, unknown>) {
  if (
    (content.type !== 'short_answer' &&
      content.type !== 'proof' &&
      content.type !== 'calculation') ||
    typeof content.stem !== 'string'
  )
    return;
  const prompt = content.stem;
  if (
    !/实际图形|实际绘制|画出|绘制(?!了|图\s*\d).{0,30}(?:曲线|图|斜率场|结构|产物|机理)/.test(
      prompt,
    ) &&
    !/\bsketch (?:the |a |\$|or describe )|\bsubmit (?:the |an? )?(?:actual |completed |labelled |requested )*(?:diagram|graph|sketch|drawing)|\bclearly label(?:l)?ed [\w-]+ (?:diagram|graph)/i.test(
      prompt,
    ) &&
    !/\b(?:(?:give|construct(?: and describe)?) a graph of a function|draw (?:a function|a sign chart|the slope field))\b/i.test(
      prompt,
    ) &&
    !/\b(?:use (?:an? (?:appropriate )?)?(?:graph|diagram) to (?:show|illustrate)|(?:demonstrate|illustrate|show) graphically|give a graphical explanation|include a drawing|plot and (?:clearly )?label)\b/i.test(
      prompt,
    ) &&
    !/\b(?:provide a (?:step-by-step )?curved-arrow mechanism|complete the (?:object-based )?memory model diagram|modify figure \d+ to show the state of memory)\b/i.test(
      prompt,
    ) &&
    !/\bdraw[: ](?!\s*(?:with(?:out)? replacement|(?:a |any )?conclusions?\b|from\b))[^\n]{0,120}(?:graph|diagram|label|line-bond|resonance|mechanism|molecule|projection|product|structure|predominant|curve|constraint|budget|schedule|payoff|tree|binomial|stock-price|opportunit|demand|supply|intertemporal|model|market|XX|AA|IS-LM)/i.test(
      prompt,
    )
  )
    return;
  const assets = content.assets as { images?: NotebookProblemImageAsset[] } | undefined;
  const images = Array.isArray(assets?.images)
    ? assets.images.filter((image) => image?.role === 'question')
    : [];
  const image = images.length === 1 ? images[0] : undefined;
  // Never copy a solution, a remote resource or a figure used just for context.
  const background =
    image &&
    typeof image.src === 'string' &&
    /在(?:(?:该|此|原)图|图\s*\d+\s*)上.{0,10}(?:标|画|绘制)|保留初始曲线|(?:mark|shade|label).{0,50}on (?:the )?(?:given|provided) (?:graph|diagram)|\b(?:(?:draw|sketch) [^\n]{1,120} on figure \d+\b|modify figure 1 to show the state of memory|complete the (?:object-based )?memory model diagram in figure 1)/i.test(
      prompt,
    ) &&
    image.src.length <= 8_000_000 &&
    /^data:image\/(?:png|webp|jpeg);base64,/i.test(image.src)
      ? image.src
      : undefined;
  return { background };
}

// Same normalized rectangle in the original A4 editor, thumbnail and PNG.
export const diagramFrame = { x: 0.05, y: 0.1, width: 0.9, height: 0.86 };
