import { wordWatermarkRules } from '../word-relationships';
import { paintWordPictures } from '../word-picture';
import { useContext, useEffect, useId, useRef, useState, type RefObject } from 'react';
import type { PageMetricsSnapshot } from 'superdoc/ui';
import type { SuperDocInstance } from '@superdoc/react';
import { PaperParagraphMarks, readParagraphMarks, saveParagraphMarks } from './paragraph-marks';
import { alignDocumentCaret } from '../word-equation-edit';
import { bindWordZoom } from '../word-zoom';
import type { WordDocument } from './useWordDocument';

export function useWordView({
  instance,
  active,
  readOnly,
  answer,
  handout,
  editorFile,
  canvas,
  document: { fontState, source, copy },
}: {
  instance: SuperDocInstance | null;
  active: boolean;
  readOnly: boolean;
  answer: boolean;
  handout: boolean;
  canvas: RefObject<HTMLDivElement | null>;
  editorFile?: File;
  document: WordDocument;
}) {
  const paper = useContext(PaperParagraphMarks);
  const scope = answer ? 'answer' : handout ? 'handout' : 'document';
  const [layoutOptions] = useState(() => ({
    showFormattingMarks: paper?.visible ?? (!readOnly && readParagraphMarks(scope)),
  }));
  useEffect(() => {
    if (!instance || (!active && !paper)) return;
    // Document tabs stay mounted. Apply the latest view preference on return.
    instance.setShowFormattingMarks(paper?.visible ?? (!readOnly && readParagraphMarks(scope)));
    if (readOnly || !active) return;
    function remember({ showFormattingMarks }: { showFormattingMarks: boolean }) {
      if (paper) paper.setVisible(showFormattingMarks);
      else saveParagraphMarks(scope, showFormattingMarks);
    }
    instance.on('formatting-marks-change', remember);
    return () => {
      instance.off('formatting-marks-change', remember);
    };
  }, [active, instance, readOnly, scope, paper]);
  useEffect(() => {
    if (active && instance && canvas.current) return alignDocumentCaret(canvas.current, instance);
  }, [active, instance, canvas]);
  useEffect(() => {
    if (active && instance && canvas.current && !canvas.current.closest('.exam-word-flow'))
      return bindWordZoom(canvas.current, instance);
  }, [active, instance, canvas]);
  useEffect(() => {
    if (active && instance && canvas.current) return paintWordPictures(canvas.current, instance);
  }, [active, instance, canvas]);
  const [guides, setGuides] = useState(true);
  const guideId = useId();
  const watermarkRules = useRef<HTMLStyleElement>(null);
  useEffect(() => {
    // A prepared DOCX may be the same File on reopen. Wait for the
    // canvas to mount even when the file reference never changes.
    if (fontState !== 'ready' || (source && copy?.source !== source)) return;
    const sheet = watermarkRules.current;
    if (!sheet || !editorFile) return;
    let live = true;
    void wordWatermarkRules(editorFile, guideId)
      .then((css) => {
        if (live) sheet.textContent = css;
      })
      .catch(() => {
        /* An unsupported header should not block the editor. */
      });
    return () => {
      live = false;
      sheet.textContent = '';
    };
  }, [editorFile, guideId, fontState, source, copy]);
  const guideRules = useRef<HTMLStyleElement>(null);
  useEffect(() => {
    const sheet = guideRules.current;
    const metrics = instance?.activeEditor?.pageMetrics;
    if (!sheet || !metrics || !guides || !active) return;
    // The renderer replaces page elements even when geometry is unchanged.
    // Keep rules on the editor and use unzoomed margins in each page's local coordinates.
    const selector = `[data-word-guides="${guideId}"] .superdoc-page`;
    function update({ pages }: PageMetricsSnapshot) {
      if (!sheet) return;
      let common = '';
      let rules = '';
      for (const { pageIndex, base } of pages) {
        const margins = `--wr-left:${base.marginLeftPx}px;--wr-right:${base.marginRightPx}px;--wr-top:${base.marginTopPx}px;--wr-bottom:${base.marginBottomPx}px`;
        if (!common) {
          common = margins;
          rules = `${selector}{${common}}`;
        } else if (margins !== common) {
          rules += `${selector}[data-page-index="${pageIndex}"]{${margins}}`;
        }
      }
      if (sheet.textContent !== rules) sheet.textContent = rules;
    }
    update(metrics.getSnapshot());
    return metrics.subscribe(update);
  }, [active, guideId, guides, instance]);

  return { canvas, layoutOptions, guideId, guides, setGuides, watermarkRules, guideRules };
}
