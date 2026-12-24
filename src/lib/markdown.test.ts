import { describe, expect, it } from 'vitest';

import {
  formatAddress,
  isValidEmailFormat,
  parseAddressList,
  sanitizeContentId,
} from './format';
import {
  extractReferencedContentIds,
  markdownToPlainText,
  renderMarkdownToEmailHtml,
  renderMarkdownToPreviewHtml,
} from './markdown';

describe('markdown email rendering', () => {
  it('renders email HTML preserving cid: inline images and escaping raw scripts', () => {
    const md = [
      '# Status Report',
      '',
      'See screenshot below:',
      '',
      '![Chart](cid:img-chart)',
      '',
      '<script>alert(1)</script>',
    ].join('\n');

    const html = renderMarkdownToEmailHtml(md);

    expect(html).toContain('<img src="cid:img-chart" alt="Chart"');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('resolves cid: inline images to data URLs in preview mode', () => {
    const md = 'Here: ![Logo](cid:img-logo) and ![Missing](cid:img-absent)';

    const preview = renderMarkdownToPreviewHtml(md, [
      {
        contentId: 'img-logo',
        filename: 'logo.png',
        mimeType: 'image/png',
        sizeBytes: 4,
        dataBase64: 'AAAA',
      },
    ]);

    expect(preview).toContain('src="data:image/png;base64,AAAA"');
    expect(preview).toContain('Inline image not found: img-absent');
  });

  it('extracts referenced content ids and builds readable plain text', () => {
    const md = [
      '## Hi **Alice**',
      '',
      'Check [Cloudflare](https://cloudflare.com) and ![Screen](cid:img-screen-1).',
    ].join('\n');

    expect(Array.from(extractReferencedContentIds(md))).toEqual(['img-screen-1']);

    const plainEn = markdownToPlainText(md, 'en');

    expect(plainEn).toContain('Hi Alice');
    expect(plainEn).toContain('Cloudflare (https://cloudflare.com)');
    expect(plainEn).toContain('[Image: Screen]');

    const plainZh = markdownToPlainText(md, 'zh-CN');
    expect(plainZh).toContain('[图片: Screen]');
  });
});

describe('address parsing and content id helpers', () => {
  it('parses mixed named, quoted, and bare addresses', () => {
    const parsed = parseAddressList(
      '"Doe, Jane" <jane@example.com>, Bob <bob@example.org>; raw@test.io',
    );

    expect(parsed).toEqual([
      { address: 'jane@example.com', name: 'Doe, Jane' },
      { address: 'bob@example.org', name: 'Bob' },
      { address: 'raw@test.io' },
    ]);

    expect(formatAddress(parsed[0])).toBe('"Doe, Jane" <jane@example.com>');
    expect(formatAddress(parsed[1])).toBe('Bob <bob@example.org>');
    expect(formatAddress(parsed[2])).toBe('raw@test.io');
  });

  it('generates deduplicated cid identifiers and validates email format', () => {
    const seen = new Set<string>(['img-screenshot']);

    expect(sanitizeContentId('Screenshot 2026.png', seen)).toBe('img-screenshot-2026');
    expect(sanitizeContentId('screenshot.png', seen)).toBe('img-screenshot-2');

    expect(isValidEmailFormat('user@example.com')).toBe(true);
    expect(isValidEmailFormat('bad address@example.com')).toBe(false);
    expect(isValidEmailFormat('missing-domain@')).toBe(false);
  });
});
