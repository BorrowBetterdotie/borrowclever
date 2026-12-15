import { test } from 'node:test';
import assert from 'node:assert/strict';
import { articleFilePath, renderArticle } from './article-template.js';

test('articleFilePath builds the expected news/ path', () => {
  assert.equal(articleFilePath('2026-09-08', 'ecb-rate-watch'), 'news/2026-09-08-ecb-rate-watch.html');
});

test('renderArticle embeds title, description, and body', () => {
  const html = renderArticle({
    title: 'ECB Rate Watch',
    metaDescription: "A roundup of this week's Irish financial news.",
    bodyHtml: '<h2>Test</h2><p>Body content.</p>',
    dateIso: '2026-09-08',
    slug: 'ecb-rate-watch',
  });

  assert.match(html, /<title>ECB Rate Watch \| BorrowClever<\/title>/);
  assert.match(html, /<meta name="description" content="A roundup of this week&#39;s Irish financial news\.">/);
  assert.match(html, /<h1>ECB Rate Watch<\/h1>/);
  assert.match(html, /<h2>Test<\/h2><p>Body content\.<\/p>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/borrowclever\.ie\/news\/2026-09-08-ecb-rate-watch\.html">/);
});

test('renderArticle marks roundups noindex so they stay out of search', () => {
  const html = renderArticle({
    title: 'Weekly Roundup',
    metaDescription: 'desc',
    bodyHtml: '<p>body</p>',
    dateIso: '2026-10-12',
    slug: 'weekly-roundup',
  });

  assert.match(html, /<meta name="robots" content="noindex, follow">/);
});

test('renderArticle escapes HTML-significant characters in title', () => {
  const html = renderArticle({
    title: 'Rates & "Terms" <Update>',
    metaDescription: 'desc',
    bodyHtml: '<p>body</p>',
    dateIso: '2026-09-08',
    slug: 'test',
  });

  assert.match(html, /<h1>Rates &amp; &quot;Terms&quot; &lt;Update&gt;<\/h1>/);
  assert.doesNotMatch(html, /<h1>Rates & "Terms" <Update><\/h1>/);
});

test('renderArticle includes valid JSON-LD', () => {
  const html = renderArticle({
    title: 'Test Article',
    metaDescription: 'desc',
    bodyHtml: '<p>body</p>',
    dateIso: '2026-09-08',
    slug: 'test-article',
  });

  const match = html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/);
  assert.ok(match, 'expected a JSON-LD script block');
  const jsonLd = JSON.parse(match[1]);
  assert.equal(jsonLd[1]['@type'], 'Article');
  assert.equal(jsonLd[1].headline, 'Test Article');
});

test('renderArticle includes keywords meta, JSON-LD keywords, and tag chips when tags are given', () => {
  const html = renderArticle({
    title: 'ECB Rate Watch',
    metaDescription: "A roundup of this week's Irish financial news.",
    bodyHtml: '<p>Body content.</p>',
    dateIso: '2026-09-08',
    slug: 'ecb-rate-watch',
    tags: ['ECB', 'Interest Rates'],
  });

  assert.match(html, /<meta name="keywords" content="ECB, Interest Rates">/);
  assert.match(html, /<div class="tag-list"><span class="tag-chip">ECB<\/span><span class="tag-chip">Interest Rates<\/span><\/div>/);

  const match = html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/);
  const jsonLd = JSON.parse(match[1]);
  assert.equal(jsonLd[1].keywords, 'ECB, Interest Rates');
});

test('renderArticle omits keywords meta and tag chips when no tags are given', () => {
  const html = renderArticle({
    title: 'ECB Rate Watch',
    metaDescription: "A roundup of this week's Irish financial news.",
    bodyHtml: '<p>Body content.</p>',
    dateIso: '2026-09-08',
    slug: 'ecb-rate-watch',
  });

  assert.doesNotMatch(html, /name="keywords"/);
  assert.doesNotMatch(html, /class="tag-list"/);
});

test('renderArticle rejects a non-kebab-case slug', () => {
  assert.throws(() => {
    renderArticle({
      title: 'Test',
      metaDescription: 'desc',
      bodyHtml: '<p>body</p>',
      dateIso: '2026-09-08',
      slug: '../evil',
    });
  }, /Invalid slug/);

  assert.throws(() => {
    renderArticle({
      title: 'Test',
      metaDescription: 'desc',
      bodyHtml: '<p>body</p>',
      dateIso: '2026-09-08',
      slug: 'Bad_Slug!',
    });
  }, /Invalid slug/);
});

test('articleFilePath rejects a non-kebab-case slug', () => {
  assert.throws(() => {
    articleFilePath('2026-09-08', '../evil');
  }, /Invalid slug/);

  assert.throws(() => {
    articleFilePath('2026-09-08', 'Bad_Slug!');
  }, /Invalid slug/);
});

test('renderArticle neutralizes </script> inside JSON-LD without breaking the JSON value', () => {
  const maliciousTitle = 'Rates</script><img src=x onerror=alert(1)>';
  const html = renderArticle({
    title: maliciousTitle,
    metaDescription: 'desc',
    bodyHtml: '<p>body</p>',
    dateIso: '2026-09-08',
    slug: 'test-article',
  });

  // The raw HTML must never contain the literal breakout sequence.
  assert.doesNotMatch(html, /<\/script><img/);

  const match = html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/);
  assert.ok(match, 'expected a JSON-LD script block');
  const jsonLd = JSON.parse(match[1]);
  assert.equal(jsonLd[1].headline, maliciousTitle);
});

test('renderArticle includes shared nav, social image, analytics and no company suffix', () => {
  const html = renderArticle({
    title: 'Shared Chrome',
    metaDescription: 'desc',
    bodyHtml: '<p>body</p>',
    dateIso: '2026-11-09',
    slug: 'shared-chrome',
  });

  for (const [href, label] of [
    ['/loans.html', 'Compare loans'], ['/cards.html', 'Compare cards'], ['/savings.html', 'Compare savings'],
    ['/rate-tracker/', 'Rate tracker'], ['/calculator/', 'Calculator'], ['/guides/', 'Guides'],
  ]) {
    assert.match(html, new RegExp(`<li><a href="${href}">${label}</a></li>`));
    assert.match(html, new RegExp(`\\n  <a href="${href}">${label}</a>`));
  }
  assert.doesNotMatch(html, /href="\/news\/"/, "News is no longer in the site nav");
  assert.match(html, /<meta property="og:image" content="https:\/\/borrowclever\.ie\/og-image\.png">/);
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta property="og:image:height" content="630">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/borrowclever\.ie\/og-image\.png">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /static\.cloudflareinsights\.com\/beacon\.min\.js[\s\S]*<\/body>/);
  assert.match(html, /© 2026 BorrowClever\./);
  assert.doesNotMatch(html, /Ireland Limited|legalName/);
});
