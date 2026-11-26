(() => {
  'use strict';

  function markdownMath(md) {
    md.block.ruler.before('fence', 'math_block', (state, startLine, endLine, silent) => {
      const start = state.bMarks[startLine] + state.tShift[startLine];
      const firstLine = state.src.slice(start, state.eMarks[startLine]).trim();
      if (!firstLine.startsWith('$$')) return false;
      const sameLineEnd = firstLine.indexOf('$$', 2);
      let content = '';
      let nextLine = startLine + 1;
      if (sameLineEnd >= 2 && !firstLine.slice(sameLineEnd + 2).trim()) {
        content = firstLine.slice(2, sameLineEnd).trim();
      } else {
        const lines = [];
        let closed = false;
        for (let line = startLine + 1; line < endLine; line++) {
          const lineStart = state.bMarks[line] + state.tShift[line];
          const value = state.src.slice(lineStart, state.eMarks[line]).trim();
          const closeAt = value.indexOf('$$');
          if (closeAt >= 0 && !value.slice(closeAt + 2).trim()) {
            lines.push(value.slice(0, closeAt));
            nextLine = line + 1;
            closed = true;
            break;
          }
          lines.push(value);
        }
        if (!closed) return false;
        content = lines.join('\n');
      }
      if (silent) return true;
      const token = state.push('math_block', 'math', 0);
      token.block = true;
      token.content = content;
      token.map = [startLine, nextLine];
      token.markup = '$$';
      state.line = nextLine;
      return true;
    });

    md.inline.ruler.before('escape', 'math_inline', (state, silent) => {
      const source = state.src;
      const start = state.pos;
      if (source[start] !== '$' || source[start + 1] === '$') return false;
      if (start > 0 && !/\s/.test(source[start - 1]) && /[\d\w]/.test(source[start - 1])) return false;
      let end = start + 1;
      while ((end = source.indexOf('$', end)) >= 0) {
        let escapes = 0;
        for (let index = end - 1; index >= 0 && source[index] === '\\'; index--) escapes++;
        if (escapes % 2 === 0) break;
        end++;
      }
      if (end < 0 || end === start + 1 || /\s/.test(source[end - 1])) return false;
      if (silent) { state.pos = end + 1; return true; }
      const token = state.push('math_inline', '', 0);
      token.content = source.slice(start + 1, end).replace(/\\\$/g, '$');
      token.markup = '$';
      state.pos = end + 1;
      return true;
    });

    const renderMath = (content, displayMode) => window.katex.renderToString(content, {
      displayMode, output: 'htmlAndMathml', throwOnError: false, trust: false, strict: 'ignore'
    });
    md.renderer.rules.math_inline = (tokens, index) => renderMath(tokens[index].content, false);
    md.renderer.rules.math_block = (tokens, index) => `<div class="math-block">${renderMath(tokens[index].content, true)}</div>\n`;
  }

  window.createClassNoteMarkdown = () => {
    const markdown = window.markdownit({ html: false, linkify: false, breaks: true, typographer: false });
    markdown.use(markdownMath);
    const defaultLinkOpen = markdown.renderer.rules.link_open || ((tokens, index, options, env, self) => self.renderToken(tokens, index, options));
    markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
      tokens[index].attrSet('target', '_blank');
      tokens[index].attrSet('rel', 'noopener noreferrer');
      return defaultLinkOpen(tokens, index, options, env, self);
    };
    return markdown;
  };
})();
