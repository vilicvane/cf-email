import { Marked, type Tokens } from 'marked';

import type { Locale } from '../i18n';
import { translate } from '../i18n';
import type { DraftInlineImage } from '../types/mail';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase();

  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('#')
  );
}

function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim().toLowerCase();

  return (
    trimmed.startsWith('cid:') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  );
}

export function extractReferencedContentIds(markdown: string): Set<string> {
  const ids = new Set<string>();
  const cidRegex = /cid:([a-zA-Z0-9._@-]+)/g;

  let match: RegExpExecArray | null = cidRegex.exec(markdown);

  while (match !== null) {
    ids.add(match[1]);
    match = cidRegex.exec(markdown);
  }

  return ids;
}

function createEmailMarked(previewMap?: Map<string, string>, locale: Locale = 'en'): Marked {
  const instance = new Marked({
    gfm: true,
    breaks: true,
  });

  instance.use({
    renderer: {
      heading({ tokens, depth }: Tokens.Heading): string {
        const inner = this.parser.parseInline(tokens);
        const sizes: Record<number, string> = {
          1: '22px',
          2: '18px',
          3: '16px',
          4: '15px',
          5: '14px',
          6: '13px',
        };
        const size = sizes[depth] ?? '15px';

        return `<h${depth} style="margin:18px 0 10px;font-size:${size};line-height:1.35;font-weight:600;color:#1c1917;">${inner}</h${depth}>\n`;
      },

      paragraph({ tokens }: Tokens.Paragraph): string {
        const inner = this.parser.parseInline(tokens);

        return `<p style="margin:0 0 12px;line-height:1.65;color:#292524;">${inner}</p>\n`;
      },

      blockquote({ tokens }: Tokens.Blockquote): string {
        const inner = this.parser.parse(tokens);

        return `<blockquote style="margin:12px 0;padding:4px 0 4px 14px;border-left:3px solid #d6d3d1;color:#57534e;">${inner}</blockquote>\n`;
      },

      code({ text }: Tokens.Code): string {
        return `<pre style="margin:12px 0;padding:12px 14px;border-radius:6px;background-color:#f5f5f4;border:1px solid #e7e5e4;overflow-x:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:13px;line-height:1.5;color:#1c1917;"><code>${escapeHtml(text)}</code></pre>\n`;
      },

      codespan({ text }: Tokens.Codespan): string {
        return `<code style="padding:2px 5px;border-radius:4px;background-color:#f5f5f4;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:0.9em;color:#b45309;">${escapeHtml(text)}</code>`;
      },

      list({ items, ordered, start }: Tokens.List): string {
        const tag = ordered ? 'ol' : 'ul';
        const startAttr = ordered && start !== 1 && start !== '' ? ` start="${start}"` : '';
        const body = items.map((item) => this.listitem(item)).join('');

        return `<${tag}${startAttr} style="margin:0 0 12px;padding-left:22px;line-height:1.65;color:#292524;">${body}</${tag}>\n`;
      },

      listitem(item: Tokens.ListItem): string {
        const content = this.parser.parse(item.tokens);

        return `<li style="margin:4px 0;">${content}</li>\n`;
      },

      hr(): string {
        return `<hr style="margin:18px 0;border:0;border-top:1px solid #e7e5e4;" />\n`;
      },

      table(token: Tokens.Table): string {
        const headerCells = token.header
          .map((cell, idx) => {
            const align = token.align[idx] ? `text-align:${token.align[idx]};` : 'text-align:left;';

            return `<th style="padding:8px 10px;border:1px solid #e7e5e4;background-color:#fafaf9;font-weight:600;${align}">${this.parser.parseInline(cell.tokens)}</th>`;
          })
          .join('');

        const bodyRows = token.rows
          .map((row) => {
            const cells = row
              .map((cell, idx) => {
                const align = token.align[idx]
                  ? `text-align:${token.align[idx]};`
                  : 'text-align:left;';

                return `<td style="padding:8px 10px;border:1px solid #e7e5e4;${align}">${this.parser.parseInline(cell.tokens)}</td>`;
              })
              .join('');

            return `<tr>${cells}</tr>`;
          })
          .join('');

        return `<table style="margin:12px 0;border-collapse:collapse;width:100%;font-size:14px;"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>\n`;
      },

      link({ href, title, tokens }: Tokens.Link): string {
        const text = this.parser.parseInline(tokens);

        if (!isSafeHref(href)) {
          return text;
        }

        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';

        return `<a href="${escapeHtml(href)}"${titleAttr} style="color:#ea580c;text-decoration:underline;" target="_blank" rel="noopener noreferrer">${text}</a>`;
      },

      image({ href, title, text }: Tokens.Image): string {
        const rawSrc = href.trim();

        if (!isSafeImageSrc(rawSrc)) {
          return escapeHtml(text || rawSrc);
        }

        let resolvedSrc = rawSrc;

        if (previewMap && rawSrc.startsWith('cid:')) {
          const cid = rawSrc.slice(4);
          const dataUrl = previewMap.get(cid);

          if (dataUrl) {
            resolvedSrc = dataUrl;
          } else {
            const missingText = translate(locale, 'missingInlineImage', { cid });

            return `<span style="display:inline-block;padding:4px 8px;border-radius:4px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:12px;">${escapeHtml(missingText)}</span>`;
          }
        }

        const altAttr = escapeHtml(text || '');
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';

        return `<img src="${escapeHtml(resolvedSrc)}" alt="${altAttr}"${titleAttr} style="max-width:100%;height:auto;border-radius:6px;margin:8px 0;display:block;" />`;
      },

      // Escape raw HTML in user Markdown to prevent script injection in both preview and sent HTML.
      html({ text }: Tokens.HTML | Tokens.Tag): string {
        return escapeHtml(text);
      },
    },
  });

  return instance;
}

export function renderMarkdownToEmailHtml(markdown: string): string {
  const trimmed = markdown.trim();

  if (!trimmed) {
    return '';
  }

  const instance = createEmailMarked();
  const body = instance.parse(trimmed, { async: false });

  return [
    `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.65;color:#292524;max-width:680px;">`,
    body.trim(),
    `</div>`,
  ].join('\n');
}

export function renderMarkdownToPreviewHtml(
  markdown: string,
  inlineImages: DraftInlineImage[],
  locale: Locale = 'en',
): string {
  const trimmed = markdown.trim();

  if (!trimmed) {
    return '';
  }

  const previewMap = new Map<string, string>();

  for (const image of inlineImages) {
    previewMap.set(image.contentId, `data:${image.mimeType};base64,${image.dataBase64}`);
  }

  const instance = createEmailMarked(previewMap, locale);
  const body = instance.parse(trimmed, { async: false });

  return [
    `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.65;color:#292524;">`,
    body.trim(),
    `</div>`,
  ].join('\n');
}

export function markdownToPlainText(markdown: string, locale: Locale = 'en'): string {
  return markdown
    .replace(/\r\n/g, '\n')
    // Inline cid images -> readable placeholder
    .replace(/!\[([^\]]*)\]\(cid:[^)]+\)/g, (_, alt: string) =>
      alt.trim()
        ? translate(locale, 'plainImagePlaceholder', { alt: alt.trim() })
        : translate(locale, 'plainImageGeneric'),
    )
    // External images -> alt + url
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt: string, url: string) =>
      alt.trim()
        ? `${translate(locale, 'plainImagePlaceholder', { alt: alt.trim() })}(${url})`
        : url,
    )
    // Links -> text (url)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    // Strip code fence markers while preserving code contents
    .replace(/^```[^\n]*\n?/gm, '')
    .replace(/^```$/gm, '')
    // Strip inline emphasis & heading markers cleanly
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
