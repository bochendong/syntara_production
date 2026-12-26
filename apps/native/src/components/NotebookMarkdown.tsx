import { code } from '@streamdown/code';
import { createMathPlugin } from '@streamdown/math';
import { Streamdown, type Components } from 'streamdown';
import { normalizeLectureMarkdownForRendering } from '../../../../lib/markdown/lecture-markdown';
import { lectureRehypePlugins, lectureUrlTransform } from '../../../../lib/markdown/lecture-images';

const math = createMathPlugin({ singleDollarTextMath: true });

export default function NotebookMarkdown({
  markdown,
  components,
}: {
  markdown: string;
  components: Components;
}) {
  return (
    <Streamdown
      className="local-markdown"
      mode="static"
      parseIncompleteMarkdown={false}
      normalizeHtmlIndentation
      plugins={{ code, math }}
      rehypePlugins={lectureRehypePlugins}
      urlTransform={lectureUrlTransform}
      controls={{ code: false, table: true }}
      components={components}
    >
      {normalizeLectureMarkdownForRendering(markdown)}
    </Streamdown>
  );
}
